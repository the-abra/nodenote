package com.nodenote.app.kernel

import android.content.Context
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.interfaces.ECPrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPrivateKeySpec
import java.security.spec.ECPublicKeySpec
import java.util.Locale
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * 100% wire-compatible E2EE primitives matching Web `app/src/kernel/crypto.js`.
 */
object CryptoKernel {
    private const val PBKDF2_AUTH_ITERATIONS = 60_000
    private const val PBKDF2_MASTER_ITERATIONS = 120_000
    private const val KEY_BITS = 256
    private const val GCM_TAG_BITS = 128
    private const val GCM_IV_BYTES = 12
    private const val GZIP_THRESHOLD = 512
    private const val HKDF_INFO = "nodenote-share-v1"
    private const val KEY_PREFS = "nodenote_session_keys"

    private val secureRandom = SecureRandom()

    data class EncryptedPayload(val iv: String, val ct: String) {
        fun toJson(): JSONObject = JSONObject().put("iv", iv).put("ct", ct)
    }

    data class UserKeyPair(
        val publicKey: PublicKey,
        val privateKey: PrivateKey,
        val publicJwk: JSONObject,
        val privateJwk: JSONObject
    )

    fun b64Encode(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.NO_WRAP)

    fun b64Decode(str: String): ByteArray =
        Base64.decode(str, Base64.DEFAULT)

    private fun b64UrlEncode(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

    private fun b64UrlDecode(str: String): ByteArray =
        Base64.decode(str, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

    fun randomSalt(length: Int = 16): String {
        val out = ByteArray(length)
        secureRandom.nextBytes(out)
        return b64Encode(out)
    }

    fun deriveAuthSecret(password: String, username: String): String {
        val salt = "nodenote-auth-v1:${username.lowercase(Locale.ROOT)}".toByteArray(Charsets.UTF_8)
        val spec = PBEKeySpec(password.toCharArray(), salt, PBKDF2_AUTH_ITERATIONS, KEY_BITS)
        val bits = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        return b64Encode(bits)
    }

    fun deriveMasterKey(password: String, saltB64: String): SecretKey {
        val salt = b64Decode(saltB64)
        val spec = PBEKeySpec(password.toCharArray(), salt, PBKDF2_MASTER_ITERATIONS, KEY_BITS)
        val bits = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        return SecretKeySpec(bits, "AES")
    }

    fun generateNoteKey(): SecretKey {
        val raw = ByteArray(32)
        secureRandom.nextBytes(raw)
        return SecretKeySpec(raw, "AES")
    }

    fun exportRawKey(key: SecretKey): String = b64Encode(key.encoded)

    fun importNoteKey(rawB64: String): SecretKey = SecretKeySpec(b64Decode(rawB64), "AES")

    private fun maybeCompress(bytes: ByteArray): ByteArray {
        if (bytes.size <= GZIP_THRESHOLD) return bytes
        return try {
            val out = ByteArrayOutputStream()
            GZIPOutputStream(out).use { it.write(bytes) }
            val compressed = out.toByteArray()
            if (compressed.size < bytes.size) compressed else bytes
        } catch (_: Exception) {
            bytes
        }
    }

    private fun maybeDecompress(bytes: ByteArray): ByteArray {
        if (bytes.size < 2 || bytes[0] != 0x1F.toByte() || bytes[1] != 0x8B.toByte()) return bytes
        return GZIPInputStream(ByteArrayInputStream(bytes)).use { it.readBytes() }
    }

    fun encryptJson(key: SecretKey, json: JSONObject): EncryptedPayload {
        val iv = ByteArray(GCM_IV_BYTES)
        secureRandom.nextBytes(iv)
        val raw = maybeCompress(json.toString().toByteArray(Charsets.UTF_8))
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
        val ct = cipher.doFinal(raw)
        return EncryptedPayload(iv = b64Encode(iv), ct = b64Encode(ct))
    }

    fun decryptJson(key: SecretKey, ivB64: String, ctB64: String): JSONObject {
        val iv = b64Decode(ivB64)
        val ct = b64Decode(ctB64)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
        val pt = cipher.doFinal(ct)
        val text = maybeDecompress(pt).toString(Charsets.UTF_8)
        return JSONObject(text)
    }

    fun decryptJson(key: SecretKey, payload: JSONObject?): JSONObject? {
        if (payload == null) return null
        val iv = payload.optString("iv")
        val ct = payload.optString("ct")
        if (iv.isBlank() || ct.isBlank()) return null
        return decryptJson(key, iv, ct)
    }

    private fun p256Params(): ECParameterSpec {
        val params = AlgorithmParameters.getInstance("EC")
        params.init(ECGenParameterSpec("secp256r1"))
        return params.getParameterSpec(ECParameterSpec::class.java)
    }

    private fun toFixed32(value: BigInteger): ByteArray {
        val raw = value.toByteArray()
        return when {
            raw.size == 32 -> raw
            raw.size > 32 -> raw.copyOfRange(raw.size - 32, raw.size)
            else -> ByteArray(32 - raw.size) + raw
        }
    }

    fun generateUserKeyPair(): UserKeyPair {
        val kpg = KeyPairGenerator.getInstance("EC")
        kpg.initialize(ECGenParameterSpec("secp256r1"), secureRandom)
        val kp = kpg.generateKeyPair()
        val pub = kp.public as ECPublicKey
        val priv = kp.private as ECPrivateKey

        val x = b64UrlEncode(toFixed32(pub.w.affineX))
        val y = b64UrlEncode(toFixed32(pub.w.affineY))
        val d = b64UrlEncode(toFixed32(priv.s))

        val publicJwk = JSONObject()
            .put("kty", "EC")
            .put("crv", "P-256")
            .put("x", x)
            .put("y", y)
            .put("ext", true)

        val privateJwk = JSONObject()
            .put("kty", "EC")
            .put("crv", "P-256")
            .put("x", x)
            .put("y", y)
            .put("d", d)
            .put("ext", true)

        return UserKeyPair(pub, priv, publicJwk, privateJwk)
    }

    fun importPublicJwk(jwk: JSONObject): PublicKey {
        val x = BigInteger(1, b64UrlDecode(jwk.getString("x")))
        val y = BigInteger(1, b64UrlDecode(jwk.getString("y")))
        val spec = ECPublicKeySpec(ECPoint(x, y), p256Params())
        return KeyFactory.getInstance("EC").generatePublic(spec)
    }

    fun importPrivateJwk(jwk: JSONObject): PrivateKey {
        val d = BigInteger(1, b64UrlDecode(jwk.getString("d")))
        val spec = ECPrivateKeySpec(d, p256Params())
        return KeyFactory.getInstance("EC").generatePrivate(spec)
    }

    private fun hmacSha256(key: ByteArray, data: ByteArray): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key, "HmacSHA256"))
        return mac.doFinal(data)
    }

    private fun deriveWrapKey(myPrivateKey: PrivateKey, peerPublicKey: PublicKey, info: String = HKDF_INFO): SecretKey {
        val ka = KeyAgreement.getInstance("ECDH")
        ka.init(myPrivateKey)
        ka.doPhase(peerPublicKey, true)
        val sharedSecret = ka.generateSecret()
        // HKDF-SHA256 with 32 zero-byte salt and 1 expand block (32 bytes output)
        val prk = hmacSha256(ByteArray(32), sharedSecret)
        val infoBytes = info.toByteArray(Charsets.UTF_8)
        val expandInput = infoBytes + byteArrayOf(0x01)
        val okm = hmacSha256(prk, expandInput)
        return SecretKeySpec(okm, "AES")
    }

    fun wrapNoteKey(
        noteKey: SecretKey,
        myPrivateKey: PrivateKey,
        recipientPublicJwk: JSONObject,
        senderPublicJwk: JSONObject
    ): JSONObject {
        val wrapKey = deriveWrapKey(myPrivateKey, importPublicJwk(recipientPublicJwk))
        val wrapped = encryptJson(wrapKey, JSONObject().put("k", exportRawKey(noteKey)))
        return wrapped.toJson().put("senderPub", senderPublicJwk)
    }

    fun unwrapNoteKey(wrapped: JSONObject, myPrivateKey: PrivateKey): SecretKey {
        val senderPub = wrapped.optJSONObject("senderPub") ?: error("Missing senderPub")
        val wrapKey = deriveWrapKey(myPrivateKey, importPublicJwk(senderPub))
        val data = decryptJson(wrapKey, wrapped) ?: error("Failed to decrypt wrapped key")
        val k = data.optString("k")
        if (k.isBlank()) error("Missing unwrapped key")
        return importNoteKey(k)
    }

    fun encryptPrivateJwk(masterKey: SecretKey, privateJwk: JSONObject): JSONObject =
        encryptJson(masterKey, privateJwk).toJson()

    fun decryptPrivateJwk(masterKey: SecretKey, encryptedPrivateKey: JSONObject): PrivateKey {
        val jwk = decryptJson(masterKey, encryptedPrivateKey) ?: error("Invalid encrypted private key")
        return importPrivateJwk(jwk)
    }

    fun storeSessionKeys(context: Context, masterKey: SecretKey, privateKeyJwk: String) {
        val prefs = context.getSharedPreferences(KEY_PREFS, Context.MODE_PRIVATE)
        prefs.edit()
            .putString("masterKey", b64Encode(masterKey.encoded))
            .putString("privateJwk", privateKeyJwk)
            .apply()
    }

    fun loadSessionKeys(context: Context): Pair<SecretKey, PrivateKey>? {
        val prefs = context.getSharedPreferences(KEY_PREFS, Context.MODE_PRIVATE)
        val mkB64 = prefs.getString("masterKey", null) ?: return null
        val privJwk = prefs.getString("privateJwk", null) ?: return null
        return try {
            val mk = SecretKeySpec(b64Decode(mkB64), "AES")
            val pk = importPrivateJwk(JSONObject(privJwk))
            mk to pk
        } catch (_: Exception) {
            null
        }
    }

    fun clearSessionKeys(context: Context) {
        context.getSharedPreferences(KEY_PREFS, Context.MODE_PRIVATE).edit().clear().apply()
    }
}
