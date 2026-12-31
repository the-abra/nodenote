package com.nodenote.app.engines

import com.nodenote.app.kernel.CryptoKernel
import com.nodenote.app.kernel.I18n
import com.nodenote.app.kernel.NoteGraph
import com.nodenote.app.kernel.NoteNode
import com.nodenote.app.kernel.SharedCacheEntry
import com.nodenote.app.kernel.uid
import org.json.JSONArray
import org.json.JSONObject
import javax.crypto.SecretKey
import kotlin.math.cos
import kotlin.math.sin

internal object ShareHelpers {
    private val USERNAME_RE = Regex("^[a-z0-9_.-]{3,32}$")

    fun resolveSharedKey(engine: SyncEngine, sn: JSONObject): SecretKey? {
        val sid = sn.optString("id")
        if (sid.isBlank()) return null
        engine.sharedKeys[sid]?.let { return it }
        val wrapped = sn.optJSONObject("wrapped_key") ?: return null
        val priv = engine.privateKey ?: return null
        return try {
            val key = CryptoKernel.unwrapNoteKey(wrapped, priv)
            engine.sharedKeys[sid] = key
            key
        } catch (_: Exception) {
            null
        }
    }

    fun buildDirtySharedUpdates(engine: SyncEngine, graph: NoteGraph): JSONArray {
        val arr = JSONArray()
        val username = engine.session?.username ?: return arr
        for (sid in engine.meta.dirtySharedIds) {
            val key = engine.sharedKeys[sid] ?: continue
            val node = graph.nodes.firstOrNull { it.sharedId == sid } ?: continue
            val body = JSONObject()
                .put("title", node.title)
                .put("content", node.content)
                .put("updatedAt", node.updatedAt)
                .put("updatedBy", username)
            val encrypted = CryptoKernel.encryptJson(key, body).toJson()
            val baseVer = engine.meta.sharedCache[sid]?.version ?: 0
            arr.put(
                JSONObject()
                    .put("id", sid)
                    .put("base_version", baseVer)
                    .put("payload", encrypted)
            )
        }
        return arr
    }

    fun applyIncomingSharedNotes(
        engine: SyncEngine,
        incoming: JSONArray?,
        graph: NoteGraph,
        lang: String
    ): Pair<NoteGraph, Int> {
        if (incoming == null || incoming.length() == 0) return graph to 0
        var updatedCount = 0
        val nodes = graph.nodes.toMutableList()
        val cache = engine.meta.sharedCache.toMutableMap()

        for (i in 0 until incoming.length()) {
            val sn = incoming.optJSONObject(i) ?: continue
            val sid = sn.optString("id")
            if (sid.isBlank()) continue
            try {
                val members = jsonArrayToList(sn.optJSONArray("members"))
                val owner = sn.optString("owner_username", "")
                val cached = cache[sid]
                if (sn.optBoolean("unchanged", false) && cached != null) {
                    val nextMembers = if (members.isNotEmpty()) members else cached.members
                    val membersChanged = cached.members != nextMembers
                    cache[sid] = cached.copy(
                        owner = owner.ifBlank { cached.owner },
                        members = nextMembers
                    )
                    val idx = nodes.indexOfFirst { it.sharedId == sid }
                    if (idx >= 0) {
                        nodes[idx] = nodes[idx].copy(
                            sharedOwner = cache[sid]!!.owner,
                            sharedMembers = nextMembers
                        )
                    }
                    if (membersChanged) updatedCount++
                    continue
                }

                val noteKey = resolveSharedKey(engine, sn) ?: continue
                val payloadObj = sn.optJSONObject("payload") ?: continue
                val payload = CryptoKernel.decryptJson(noteKey, payloadObj) ?: continue

                val version = sn.optInt("version", 0)
                val title = payload.optString("title", "")
                val content = payload.optString("content", "")
                val updatedAt = payload.optLong("updatedAt", System.currentTimeMillis())
                val updatedBy = payload.optString("updatedBy", owner)

                cache[sid] = SharedCacheEntry(
                    version = version,
                    owner = owner,
                    members = members,
                    title = title,
                    content = content,
                    updatedAt = updatedAt,
                    updatedBy = updatedBy
                )

                val idx = nodes.indexOfFirst { it.sharedId == sid }
                if (idx >= 0) {
                    val existing = nodes[idx]
                    val changed = existing.title != title || existing.content != content
                    nodes[idx] = existing.copy(
                        title = title,
                        content = content,
                        sharedOwner = owner,
                        sharedMembers = members,
                        updatedAt = updatedAt
                    )
                    if (changed || cached?.version != version) updatedCount++
                } else {
                    val angle = Math.random() * Math.PI * 2.0
                    nodes.add(
                        NoteNode(
                            id = uid("shared"),
                            title = title.ifBlank { I18n.t("note.untitled", lang) },
                            content = content,
                            color = "blue",
                            glyph = "users",
                            x = (cos(angle) * 240.0).toFloat(),
                            y = (sin(angle) * 180.0).toFloat(),
                            z = 0f,
                            updatedAt = updatedAt,
                            sharedId = sid,
                            sharedOwner = owner,
                            sharedMembers = members
                        )
                    )
                    updatedCount++
                }
            } catch (_: Exception) {
                // Skip unreadable shared note without halting sync
            }
        }

        engine.meta = engine.meta.copy(sharedCache = cache)
        return graph.copy(nodes = nodes) to updatedCount
    }

    suspend fun shareNodeWithUser(
        engine: SyncEngine,
        node: NoteNode,
        collaboratorUsername: String,
        space: String,
        lang: String
    ): NoteNode {
        val session = engine.session ?: error(I18n.t("sync.shareLoginFirst", lang))
        val priv = engine.privateKey ?: error(I18n.t("sync.shareLoginFirst", lang))
        if (space != "personal") error(I18n.t("sync.sharePersonalOnly", lang))

        val target = collaboratorUsername.trim().lowercase()
        if (!USERNAME_RE.matches(target)) error(I18n.t("sync.errInvalidUsername", lang))
        if (target == session.username) error(I18n.t("sync.shareSelf", lang))

        val lookup = engine.post("lookup_user", JSONObject().put("username", target), session.token)
        val recipient = lookup.getJSONObject("user")
        val recipientPub = recipient.getJSONObject("public_key")
        val senderPub = JSONObject(session.publicKeyJwk)

        var sharedId = node.sharedId
        var noteKey = sharedId?.let { engine.sharedKeys[it] }
        if (sharedId.isNullOrBlank() || noteKey == null) {
            sharedId = uid("sn")
            noteKey = CryptoKernel.generateNoteKey()
            engine.sharedKeys[sharedId] = noteKey
        }

        val wrappedSelf = CryptoKernel.wrapNoteKey(noteKey, priv, senderPub, senderPub)
        val wrappedPeer = CryptoKernel.wrapNoteKey(noteKey, priv, recipientPub, senderPub)
        val now = System.currentTimeMillis()
        val payload = CryptoKernel.encryptJson(
            noteKey,
            JSONObject()
                .put("title", node.title)
                .put("content", node.content)
                .put("updatedAt", now)
                .put("updatedBy", session.username)
        ).toJson()

        val res = engine.post(
            "share_note",
            JSONObject()
                .put("shared_id", sharedId)
                .put("recipient_id", recipient.get("id"))
                .put("owner_wrapped_key", wrappedSelf)
                .put("recipient_wrapped_key", wrappedPeer)
                .put("payload", payload),
            session.token
        )

        val members = jsonArrayToList(res.optJSONArray("members")).ifEmpty {
            listOf(session.username, recipient.optString("username", target))
        }
        val owner = res.optString("owner_username", session.username)
        val version = res.optInt("version", 1)
        val cache = engine.meta.sharedCache.toMutableMap()
        cache[sharedId] = SharedCacheEntry(version, owner, members, node.title, node.content, now, session.username)
        engine.meta = engine.meta.copy(sharedCache = cache)
        engine.persistMeta()

        return node.copy(
            sharedId = sharedId,
            sharedOwner = owner,
            sharedMembers = members,
            glyph = if (node.glyph == "note") "users" else node.glyph,
            updatedAt = now
        )
    }

    suspend fun unshareNodeUser(
        engine: SyncEngine,
        node: NoteNode,
        targetUsername: String,
        lang: String
    ): NoteNode {
        val session = engine.session ?: error(I18n.t("sync.shareLoginFirst", lang))
        val sid = node.sharedId ?: return node
        val res = engine.post(
            "unshare_note",
            JSONObject().put("shared_id", sid).put("username", targetUsername),
            session.token
        )
        return if (targetUsername == session.username) {
            val cache = engine.meta.sharedCache.toMutableMap()
            cache.remove(sid)
            engine.sharedKeys.remove(sid)
            engine.meta = engine.meta.copy(sharedCache = cache)
            engine.persistMeta()
            node.copy(sharedId = null, sharedOwner = null, sharedMembers = emptyList())
        } else {
            val members = jsonArrayToList(res.optJSONArray("members"))
            val cache = engine.meta.sharedCache.toMutableMap()
            cache[sid]?.let { cache[sid] = it.copy(members = members) }
            engine.meta = engine.meta.copy(sharedCache = cache)
            engine.persistMeta()
            node.copy(sharedMembers = members)
        }
    }

    private fun jsonArrayToList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        return (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { s -> s.isNotBlank() } }
    }
}
