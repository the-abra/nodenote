package com.nodenote.app.engines

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.nodenote.app.kernel.CryptoKernel
import com.nodenote.app.kernel.I18n
import com.nodenote.app.kernel.NoteGraph
import com.nodenote.app.kernel.NoteNode
import com.nodenote.app.kernel.StorageKernel
import com.nodenote.app.kernel.SyncMeta
import com.nodenote.app.kernel.SyncSession
import com.nodenote.app.kernel.SyncStatus
import com.nodenote.app.kernel.SyncStatusMode
import com.nodenote.app.kernel.mergeGraphs
import com.nodenote.app.kernel.sanitizeGraphForSync
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.PrivateKey
import java.util.concurrent.ConcurrentHashMap
import javax.crypto.SecretKey

class SyncError(message: String, val code: String = "sync_error", val status: Int = 0) : Exception(message)

class SyncEngine(
    private val context: Context,
    private val storage: StorageKernel,
    private val scope: CoroutineScope,
    private val getLang: () -> String,
    private val getApiUrl: () -> String,
    private val onStatusChange: (SyncStatus) -> Unit,
    private val onMessage: (String) -> Unit,
    private val onGraphUpdated: (NoteGraph) -> Unit
) {
    companion object {
        const val SYNC_DEBOUNCE_MS = 3L * 60L * 1000L // 3-minute batch window for free-tier backend
        private val USERNAME_RE = Regex("^[a-z0-9_.-]{3,32}$")
        private val CHALLENGE_RE = Regex(
            """(__test|slowaes|/aes\.js|cookies to continue|javascript.*enabled)""",
            RegexOption.IGNORE_CASE
        )
        private val HTML_START_RE = Regex("""^\s*(<!doctype\s+html|<html)""", RegexOption.IGNORE_CASE)
    }

    @Volatile var session: SyncSession? = storage.loadSession()
    @Volatile var meta: SyncMeta = storage.loadSyncMeta()
    @Volatile var masterKey: SecretKey? = null
    @Volatile var privateKey: PrivateKey? = null
    val sharedKeys = ConcurrentHashMap<String, SecretKey>()

    @Volatile var syncing: Boolean = false
    @Volatile var lastError: String = ""
    @Volatile var lastErrorCode: String = ""

    private var debounceJob: Job? = null
    private var tickJob: Job? = null

    val isLoggedIn: Boolean get() = session != null && session!!.token.isNotBlank()
    val isUnlocked: Boolean get() = masterKey != null && privateKey != null
    val hasBackend: Boolean get() = normalizeApiUrl(getApiUrl()).isNotBlank()

    init {
        if (session != null) {
            CryptoKernel.loadSessionKeys(context)?.let { (mk, pk) ->
                masterKey = mk
                privateKey = pk
            }
        }
        emitStatus()
        if (isLoggedIn && isUnlocked && isOnline() && meta.dirty) {
            val remaining = (meta.nextSyncAt - System.currentTimeMillis()).coerceAtLeast(2500L)
            scheduleTimer(remaining)
        }
    }

    private fun normalizeApiUrl(raw: String): String {
        val trimmed = raw.trim()
        if (trimmed.isBlank()) return ""
        return if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) trimmed else ""
    }

    fun isOnline(): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun isChallengeResponse(contentType: String, body: String): Boolean {
        val ct = contentType.lowercase()
        val sample = body.take(2000)
        if (CHALLENGE_RE.containsMatchIn(sample)) return true
        if (ct.contains("text/html") && sample.contains("<html", ignoreCase = true)) return true
        if (HTML_START_RE.containsMatchIn(sample)) return true
        return false
    }

    fun getStatus(): SyncStatus {
        val lang = getLang()
        return when {
            !isLoggedIn && !hasBackend -> SyncStatus(SyncStatusMode.LOCAL, I18n.t("sync.statusNoBackend", lang))
            !isLoggedIn -> SyncStatus(SyncStatusMode.GUEST, I18n.t("sync.statusGuest", lang))
            syncing -> SyncStatus(SyncStatusMode.SYNCING, I18n.t("sync.statusSyncing", lang))
            !isOnline() || !isUnlocked -> SyncStatus(SyncStatusMode.OFFLINE, I18n.t("sync.statusOffline", lang))
            lastErrorCode == "session_challenge" -> SyncStatus(SyncStatusMode.CHALLENGE, I18n.t("sync.statusChallenge", lang))
            lastError.isNotBlank() -> SyncStatus(SyncStatusMode.ERROR, I18n.t("sync.statusError", lang))
            meta.dirty -> {
                val sec = ((meta.nextSyncAt - System.currentTimeMillis()) / 1000L).coerceAtLeast(0L)
                val rem = "%d:%02d".format(sec / 60, sec % 60)
                SyncStatus(SyncStatusMode.PENDING, "${I18n.t("sync.statusPending", lang)} ($rem)", rem)
            }
            else -> SyncStatus(SyncStatusMode.SYNCED, I18n.t("sync.statusSynced", lang))
        }
    }

    fun emitStatus() = onStatusChange(getStatus())

    fun persistMeta() = storage.saveSyncMeta(meta)

    fun persistSession() = storage.saveSession(session)

    fun markDirty(sharedId: String? = null) {
        if (!isLoggedIn) return
        val dirtyShared = if (!sharedId.isNullOrBlank() && !meta.dirtySharedIds.contains(sharedId)) {
            meta.dirtySharedIds + sharedId
        } else meta.dirtySharedIds
        meta = meta.copy(dirty = true, dirtyAt = System.currentTimeMillis(), dirtySharedIds = dirtyShared)
        lastError = ""
        lastErrorCode = ""
        scheduleTimer(SYNC_DEBOUNCE_MS)
    }

    private fun scheduleTimer(delayMs: Long) {
        debounceJob?.cancel()
        tickJob?.cancel()
        if (!isLoggedIn) return
        meta = meta.copy(nextSyncAt = System.currentTimeMillis() + delayMs)
        persistMeta()
        emitStatus()
        debounceJob = scope.launch {
            delay(delayMs)
            if (isOnline() && isLoggedIn && isUnlocked) syncNow(silent = true)
            else emitStatus()
        }
        tickJob = scope.launch {
            while (meta.dirty && isLoggedIn) {
                emitStatus()
                delay(1000L)
            }
        }
    }

    private fun validateCreds(usernameInput: String, password: String): String {
        val lang = getLang()
        val clean = usernameInput.trim().lowercase()
        if (!USERNAME_RE.matches(clean)) throw SyncError(I18n.t("sync.errInvalidUsername", lang), "invalid_username")
        if (password.length < 4) throw SyncError(I18n.t("sync.errShortPassword", lang), "short_password")
        return clean
    }

    internal suspend fun post(action: String, body: JSONObject, token: String? = null): JSONObject =
        withContext(Dispatchers.IO) {
            val lang = getLang()
            val base = normalizeApiUrl(getApiUrl())
            if (base.isBlank()) throw SyncError(I18n.t("sync.errBackendMissing", lang), "backend_missing")
            val sep = if (base.contains("?")) "&" else "?"
            val url = URL("$base${sep}action=${URLEncoder.encode(action, "UTF-8")}")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 15_000
                readTimeout = 20_000
                doOutput = true
                useCaches = false
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("Accept", "application/json")
                if (!token.isNullOrBlank()) {
                    setRequestProperty("Authorization", "Bearer $token")
                    setRequestProperty("X-Auth-Token", token)
                }
            }

            try {
                val payload = JSONObject(body.toString())
                if (!token.isNullOrBlank()) payload.put("token", token)
                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                    writer.write(payload.toString())
                    writer.flush()
                }
                val code = conn.responseCode
                val contentType = conn.contentType ?: ""
                val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
                val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""

                if (isChallengeResponse(contentType, text)) {
                    throw SyncError(I18n.t("sync.errHtmlChallenge", lang), "session_challenge", code)
                }

                val json = try {
                    JSONObject(text)
                } catch (_: Exception) {
                    throw SyncError(I18n.t("sync.errNetwork", lang), "invalid_json", code)
                }

                if (code !in 200..299 || !json.optBoolean("ok", true)) {
                    val errCode = json.optString("error", "http_error")
                    val msgKey = when (errCode) {
                        "invalid_credentials", "unauthorized" -> "sync.errInvalidCreds"
                        "username_taken" -> "sync.errUserExists"
                        "user_not_found" -> "sync.errUserNotFound"
                        else -> null
                    }
                    val message = if (msgKey != null) I18n.t(msgKey, lang)
                    else json.optString("message", errCode).ifBlank { I18n.t("sync.errNetwork", lang) }
                    throw SyncError(message, errCode, code)
                }
                json
            } catch (se: SyncError) {
                throw se
            } catch (_: Exception) {
                throw SyncError(I18n.t("sync.errNetwork", lang), "network")
            } finally {
                conn.disconnect()
            }
        }

    suspend fun register(usernameInput: String, password: String, localGraph: NoteGraph, mergeLocal: Boolean) {
        val lang = getLang()
        val username = validateCreds(usernameInput, password)
        val encSalt = CryptoKernel.randomSalt(16)
        val authSecret = withContext(Dispatchers.Default) { CryptoKernel.deriveAuthSecret(password, username) }
        val mk = withContext(Dispatchers.Default) { CryptoKernel.deriveMasterKey(password, encSalt) }
        val pair = withContext(Dispatchers.Default) { CryptoKernel.generateUserKeyPair() }
        val encPriv = withContext(Dispatchers.Default) { CryptoKernel.encryptPrivateJwk(mk, pair.privateJwk) }

        val res = post(
            "register",
            JSONObject()
                .put("username", username)
                .put("auth_secret", authSecret)
                .put("enc_salt", encSalt)
                .put("public_key", pair.publicJwk)
                .put("encrypted_private_key", encPriv)
        )
        val user = res.getJSONObject("user")
        session = SyncSession(
            token = res.getString("token"),
            userId = user.get("id").toString(),
            username = user.getString("username"),
            encSalt = encSalt,
            publicKeyJwk = pair.publicJwk.toString(),
            encryptedPrivateKeyJson = encPriv.toString()
        )
        masterKey = mk
        privateKey = pair.privateKey
        sharedKeys.clear()
        meta = SyncMeta(dirty = mergeLocal, dirtyAt = if (mergeLocal) System.currentTimeMillis() else 0L)
        persistSession()
        persistMeta()
        CryptoKernel.storeSessionKeys(context, mk, pair.privateJwk.toString())
        lastError = ""
        lastErrorCode = ""
        onMessage(I18n.t("sync.registered", lang))
        emitStatus()
        if (mergeLocal) {
            syncNow(silent = true, mergeLocalGraph = localGraph)
        } else {
            val empty = NoteGraph()
            storage.saveGraph("personal", empty)
            onGraphUpdated(empty)
        }
    }

    suspend fun login(usernameInput: String, password: String, localGraph: NoteGraph, mergeLocal: Boolean) {
        val lang = getLang()
        val username = validateCreds(usernameInput, password)
        val saltRes = post("salt", JSONObject().put("username", username))
        val encSalt = saltRes.getString("enc_salt")
        val authSecret = withContext(Dispatchers.Default) { CryptoKernel.deriveAuthSecret(password, username) }
        val mk = withContext(Dispatchers.Default) { CryptoKernel.deriveMasterKey(password, encSalt) }
        val res = post("login", JSONObject().put("username", username).put("auth_secret", authSecret))
        val user = res.getJSONObject("user")
        val encPrivObj = user.getJSONObject("encrypted_private_key")
        val privJwk = try {
            withContext(Dispatchers.Default) {
                CryptoKernel.decryptJson(mk, encPrivObj) ?: error("bad")
            }
        } catch (_: Exception) {
            throw SyncError(I18n.t("sync.errWrongPassword", lang), "wrong_password")
        }
        val pk = CryptoKernel.importPrivateJwk(privJwk)

        session = SyncSession(
            token = res.getString("token"),
            userId = user.get("id").toString(),
            username = user.getString("username"),
            encSalt = encSalt,
            publicKeyJwk = user.getJSONObject("public_key").toString(),
            encryptedPrivateKeyJson = encPrivObj.toString()
        )
        masterKey = mk
        privateKey = pk
        sharedKeys.clear()
        meta = SyncMeta(dirty = mergeLocal, dirtyAt = if (mergeLocal) System.currentTimeMillis() else 0L)
        persistSession()
        persistMeta()
        CryptoKernel.storeSessionKeys(context, mk, privJwk.toString())
        lastError = ""
        lastErrorCode = ""
        onMessage(I18n.t("sync.loggedIn", lang))
        emitStatus()
        syncNow(
            silent = true,
            mergeLocalGraph = if (mergeLocal) localGraph else null,
            replaceIfDeclined = localGraph.nodes.isNotEmpty() && !mergeLocal
        )
    }

    suspend fun unlock(password: String) {
        val lang = getLang()
        val s = session ?: return
        val mk = withContext(Dispatchers.Default) { CryptoKernel.deriveMasterKey(password, s.encSalt) }
        val privJwk = try {
            withContext(Dispatchers.Default) {
                CryptoKernel.decryptJson(mk, JSONObject(s.encryptedPrivateKeyJson)) ?: error("bad")
            }
        } catch (_: Exception) {
            throw SyncError(I18n.t("sync.errWrongPassword", lang), "wrong_password")
        }
        masterKey = mk
        privateKey = CryptoKernel.importPrivateJwk(privJwk)
        CryptoKernel.storeSessionKeys(context, mk, privJwk.toString())
        emitStatus()
        if (isOnline()) syncNow(silent = true)
    }

    suspend fun logout() {
        debounceJob?.cancel()
        tickJob?.cancel()
        val token = session?.token
        if (hasBackend && !token.isNullOrBlank() && isOnline()) {
            try { post("logout", JSONObject(), token) } catch (_: Exception) { /* ignore */ }
        }
        session = null
        masterKey = null
        privateKey = null
        sharedKeys.clear()
        lastError = ""
        lastErrorCode = ""
        meta = SyncMeta()
        persistSession()
        persistMeta()
        CryptoKernel.clearSessionKeys(context)
        onMessage(I18n.t("sync.loggedOut", getLang()))
        emitStatus()
    }

    suspend fun syncNow(
        silent: Boolean = false,
        mergeLocalGraph: NoteGraph? = null,
        replaceIfDeclined: Boolean = false
    ): Boolean {
        val lang = getLang()
        val s = session ?: return false
        val mk = masterKey ?: return false
        if (!hasBackend || syncing || !isOnline()) return false

        debounceJob?.cancel()
        tickJob?.cancel()
        syncing = true
        lastError = ""
        lastErrorCode = ""
        emitStatus()

        return try {
            val current = mergeLocalGraph ?: storage.loadGraph("personal", lang)
            val push = meta.dirty || mergeLocalGraph != null
            val vaultObj = JSONObject().put("base_version", meta.vaultVersion)
            if (push) {
                val enc = withContext(Dispatchers.Default) {
                    CryptoKernel.encryptJson(mk, sanitizeGraphForSync(current)).toJson()
                }
                vaultObj.put("payload", enc)
            }
            val sharedUpdates = withContext(Dispatchers.Default) {
                ShareHelpers.buildDirtySharedUpdates(this@SyncEngine, current)
            }
            val knownShared = JSONObject()
            meta.sharedCache.forEach { (id, entry) -> knownShared.put(id, entry.version) }

            val res = post(
                "sync",
                JSONObject()
                    .put("vault", vaultObj)
                    .put("shared_updates", sharedUpdates)
                    .put("known_vault_version", meta.vaultVersion)
                    .put("known_shared_versions", knownShared),
                s.token
            )

            var merged: NoteGraph? = null
            var vaultVer = meta.vaultVersion
            var conflict = false
            val resVault = res.optJSONObject("vault")
            if (resVault != null) {
                conflict = resVault.optBoolean("conflict", false)
                vaultVer = resVault.optInt("version", vaultVer)
                val payload = resVault.optJSONObject("payload")
                if (payload != null) {
                    val serverJson = withContext(Dispatchers.Default) {
                        CryptoKernel.decryptJson(mk, payload)
                    }
                    if (serverJson != null) {
                        val serverGraph = NoteGraph.fromJson(serverJson.toString())
                        merged = when {
                            replaceIfDeclined -> serverGraph
                            conflict || push -> mergeGraphs(current, serverGraph)
                            else -> serverGraph
                        }
                    }
                }
            }

            val incomingShared: JSONArray? = res.optJSONArray("shared_notes")
            val (targetGraph, sharedUpdated) = ShareHelpers.applyIncomingSharedNotes(
                this,
                incomingShared,
                merged ?: current,
                lang
            )
            if (merged != null || sharedUpdated > 0) {
                storage.saveGraph("personal", targetGraph)
                onGraphUpdated(targetGraph)
            }

            meta = meta.copy(
                vaultVersion = vaultVer,
                dirty = conflict,
                dirtySharedIds = emptyList(),
                nextSyncAt = 0L,
                lastSyncAt = System.currentTimeMillis()
            )
            persistMeta()

            if (conflict) scheduleTimer(1500L)
            if (!silent || sharedUpdated > 0) {
                onMessage(
                    if (sharedUpdated > 0) I18n.t("sync.sharedUpdated", lang, mapOf("count" to sharedUpdated.toString()))
                    else I18n.t("sync.done", lang)
                )
            }
            true
        } catch (err: SyncError) {
            lastError = err.message ?: I18n.t("sync.errNetwork", lang)
            lastErrorCode = err.code
            if (!silent) onMessage(lastError)
            false
        } catch (_: Exception) {
            lastError = I18n.t("sync.errNetwork", lang)
            lastErrorCode = "sync_error"
            if (!silent) onMessage(lastError)
            false
        } finally {
            syncing = false
            emitStatus()
        }
    }

    suspend fun shareNode(node: NoteNode, username: String, space: String): NoteNode =
        ShareHelpers.shareNodeWithUser(this, node, username, space, getLang())

    suspend fun unshareNode(node: NoteNode, username: String): NoteNode =
        ShareHelpers.unshareNodeUser(this, node, username, getLang())
}
