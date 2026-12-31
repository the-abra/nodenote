package com.nodenote.app.kernel

import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import java.util.Locale
import java.util.UUID

enum class NodeColor(val key: String, val hex: Long) {
    DEFAULT("default", 0xFFFFFFFF),
    BLUE("blue", 0xFF38BDF8),
    GREEN("green", 0xFF4ADE80),
    RED("red", 0xFFF87171),
    PURPLE("purple", 0xFFC084FC);

    companion object {
        fun fromKey(key: String?): NodeColor =
            entries.firstOrNull { it.key == key } ?: DEFAULT
    }
}

enum class GraphLayout(val key: String) {
    CONSTELLATION("constellation"),
    SPHERE("sphere"),
    TREE("tree"),
    ORBIT("orbit"),
    NETWORK("network");

    companion object {
        fun fromKey(key: String?): GraphLayout =
            entries.firstOrNull { it.key == key } ?: CONSTELLATION
    }
}

enum class SyncStatusMode {
    LOCAL, GUEST, SYNCING, OFFLINE, ERROR, CHALLENGE, PENDING, SYNCED
}

data class SyncStatus(
    val mode: SyncStatusMode,
    val label: String,
    val remaining: String = ""
)

data class VoiceAttachment(
    val fileName: String,
    val durationSec: Int = 0,
    val bitrateKbps: Int = 40
)

data class NoteNode(
    val id: String,
    val title: String = "",
    val content: String = "",
    val color: String = "default",
    val isBookmarked: Boolean = false,
    val status: String = "in_progress",
    val baseRadius: Float = 31f,
    val x: Float = 0f,
    val y: Float = 0f,
    val z: Float = 0f,
    val glyph: String = "note",
    val updatedAt: Long = System.currentTimeMillis(),
    val sharedId: String? = null,
    val sharedOwner: String? = null,
    val sharedMembers: List<String> = emptyList()
) {
    val nodeColor: NodeColor get() = NodeColor.fromKey(color)

    fun toJson(includeEmptyShared: Boolean = false): JSONObject {
        val obj = JSONObject()
        obj.put("id", id)
        obj.put("title", title)
        obj.put("content", content)
        obj.put("color", color)
        obj.put("isBookmarked", isBookmarked)
        obj.put("status", status)
        obj.put("baseRadius", baseRadius.toDouble())
        obj.put(
            "position",
            JSONObject()
                .put("x", x.toDouble())
                .put("y", y.toDouble())
                .put("z", z.toDouble())
        )
        obj.put("glyph", glyph)
        obj.put("updatedAt", updatedAt)
        if (!sharedId.isNullOrBlank() || includeEmptyShared) {
            if (!sharedId.isNullOrBlank()) {
                obj.put("sharedId", sharedId)
                obj.put("sharedOwner", sharedOwner ?: "")
                obj.put("sharedMembers", JSONArray(sharedMembers))
            }
        }
        return obj
    }

    companion object {
        fun fromJson(obj: JSONObject): NoteNode {
            val pos = obj.optJSONObject("position")
            val membersArr = obj.optJSONArray("sharedMembers")
            val members = if (membersArr != null) {
                (0 until membersArr.length()).mapNotNull { i ->
                    membersArr.optString(i).takeIf { it.isNotBlank() }
                }
            } else emptyList()

            val rawId = obj.opt("id")?.toString()?.takeIf { it.isNotBlank() } ?: uid("node")
            val rawRadius = obj.optDouble("baseRadius", 31.0)
            val safeRadius = if (rawRadius.isFinite() && rawRadius > 0.0) rawRadius.toFloat() else 31f
            val sharedId = obj.optString("sharedId", "").takeIf { it.isNotBlank() && it != "null" }
            val sharedOwner = obj.optString("sharedOwner", "").takeIf { it.isNotBlank() && it != "null" }

            return NoteNode(
                id = rawId,
                title = obj.optString("title", ""),
                content = obj.optString("content", ""),
                color = obj.optString("color", "default").ifBlank { "default" },
                isBookmarked = obj.optBoolean("isBookmarked", false),
                status = obj.optString("status", "in_progress").ifBlank { "in_progress" },
                baseRadius = safeRadius,
                x = pos?.optDouble("x", 0.0)?.takeIf { it.isFinite() }?.toFloat() ?: 0f,
                y = pos?.optDouble("y", 0.0)?.takeIf { it.isFinite() }?.toFloat() ?: 0f,
                z = pos?.optDouble("z", 0.0)?.takeIf { it.isFinite() }?.toFloat() ?: 0f,
                glyph = obj.optString("glyph", "note").ifBlank { "note" },
                updatedAt = obj.optLong("updatedAt", 0L),
                sharedId = sharedId,
                sharedOwner = sharedOwner,
                sharedMembers = members
            )
        }
    }
}

data class NoteConnection(
    val id: String,
    val fromId: String,
    val toId: String
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("fromId", fromId)
        .put("toId", toId)

    companion object {
        fun fromJson(obj: JSONObject): NoteConnection? {
            val from = obj.opt("fromId")?.toString()?.takeIf { it.isNotBlank() } ?: return null
            val to = obj.opt("toId")?.toString()?.takeIf { it.isNotBlank() } ?: return null
            if (from == to) return null
            val id = obj.opt("id")?.toString()?.takeIf { it.isNotBlank() } ?: uid("conn")
            return NoteConnection(id = id, fromId = from, toId = to)
        }
    }
}

data class NoteGraph(
    val nodes: List<NoteNode> = emptyList(),
    val connections: List<NoteConnection> = emptyList(),
    val framed: Boolean = false
) {
    fun toJson(): JSONObject {
        val nodesArr = JSONArray()
        nodes.forEach { nodesArr.put(it.toJson()) }
        val connArr = JSONArray()
        connections.forEach { connArr.put(it.toJson()) }
        return JSONObject()
            .put("nodes", nodesArr)
            .put("connections", connArr)
            .put("framed", framed)
    }

    companion object {
        fun fromJson(raw: String): NoteGraph {
            val obj = JSONObject(raw)
            val nodesArr = obj.optJSONArray("nodes") ?: JSONArray()
            val seenIds = mutableSetOf<String>()
            val nodes = mutableListOf<NoteNode>()
            for (i in 0 until nodesArr.length()) {
                val nObj = nodesArr.optJSONObject(i) ?: continue
                val node = NoteNode.fromJson(nObj)
                if (seenIds.add(node.id)) nodes.add(node)
            }
            val connArr = obj.optJSONArray("connections") ?: JSONArray()
            val conns = mutableListOf<NoteConnection>()
            for (i in 0 until connArr.length()) {
                val cObj = connArr.optJSONObject(i) ?: continue
                val conn = NoteConnection.fromJson(cObj) ?: continue
                if (seenIds.contains(conn.fromId) && seenIds.contains(conn.toId)) {
                    conns.add(conn)
                }
            }
            return NoteGraph(nodes = nodes, connections = conns, framed = obj.optBoolean("framed", false))
        }
    }
}

data class SharedCacheEntry(
    val version: Int = 0,
    val owner: String = "",
    val members: List<String> = emptyList(),
    val title: String = "",
    val content: String = "",
    val updatedAt: Long = 0L,
    val updatedBy: String = ""
) {
    fun toJson(): JSONObject = JSONObject()
        .put("version", version)
        .put("owner", owner)
        .put("members", JSONArray(members))
        .put("title", title)
        .put("content", content)
        .put("updatedAt", updatedAt)
        .put("updatedBy", updatedBy)

    companion object {
        fun fromJson(obj: JSONObject): SharedCacheEntry {
            val arr = obj.optJSONArray("members")
            val members = if (arr != null) {
                (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { s -> s.isNotBlank() } }
            } else emptyList()
            return SharedCacheEntry(
                version = obj.optInt("version", 0),
                owner = obj.optString("owner", ""),
                members = members,
                title = obj.optString("title", ""),
                content = obj.optString("content", ""),
                updatedAt = obj.optLong("updatedAt", 0L),
                updatedBy = obj.optString("updatedBy", "")
            )
        }
    }
}

data class SyncMeta(
    val vaultVersion: Int = 0,
    val lastSyncAt: Long = 0L,
    val dirty: Boolean = false,
    val dirtyAt: Long = 0L,
    val nextSyncAt: Long = 0L,
    val dirtySharedIds: List<String> = emptyList(),
    val sharedCache: Map<String, SharedCacheEntry> = emptyMap()
) {
    fun toJson(): JSONObject {
        val cacheObj = JSONObject()
        sharedCache.forEach { (k, v) -> cacheObj.put(k, v.toJson()) }
        return JSONObject()
            .put("vaultVersion", vaultVersion)
            .put("lastSyncAt", lastSyncAt)
            .put("dirty", dirty)
            .put("dirtyAt", dirtyAt)
            .put("nextSyncAt", nextSyncAt)
            .put("dirtySharedIds", JSONArray(dirtySharedIds))
            .put("sharedCache", cacheObj)
    }

    companion object {
        fun fromJson(raw: String): SyncMeta {
            val obj = JSONObject(raw)
            val dirtyArr = obj.optJSONArray("dirtySharedIds")
            val dirtyIds = if (dirtyArr != null) {
                (0 until dirtyArr.length()).mapNotNull { dirtyArr.optString(it).takeIf { s -> s.isNotBlank() } }
            } else emptyList()
            val cacheObj = obj.optJSONObject("sharedCache")
            val cache = mutableMapOf<String, SharedCacheEntry>()
            if (cacheObj != null) {
                val keys = cacheObj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    cacheObj.optJSONObject(k)?.let { cache[k] = SharedCacheEntry.fromJson(it) }
                }
            }
            return SyncMeta(
                vaultVersion = obj.optInt("vaultVersion", 0),
                lastSyncAt = obj.optLong("lastSyncAt", 0L),
                dirty = obj.optBoolean("dirty", false),
                dirtyAt = obj.optLong("dirtyAt", 0L),
                nextSyncAt = obj.optLong("nextSyncAt", 0L),
                dirtySharedIds = dirtyIds,
                sharedCache = cache
            )
        }
    }
}

data class SyncSession(
    val token: String,
    val userId: String,
    val username: String,
    val encSalt: String,
    val publicKeyJwk: String,
    val encryptedPrivateKeyJson: String
) {
    fun toJson(): JSONObject = JSONObject()
        .put("token", token)
        .put("userId", userId)
        .put("username", username)
        .put("encSalt", encSalt)
        .put("publicKeyJwk", publicKeyJwk)
        .put("encryptedPrivateKeyJson", encryptedPrivateKeyJson)

    companion object {
        fun fromJson(raw: String): SyncSession? = try {
            val obj = JSONObject(raw)
            val token = obj.optString("token")
            val username = obj.optString("username")
            if (token.isBlank() || username.isBlank()) null
            else SyncSession(
                token = token,
                userId = obj.optString("userId", ""),
                username = username,
                encSalt = obj.optString("encSalt", ""),
                publicKeyJwk = obj.optString("publicKeyJwk", ""),
                encryptedPrivateKeyJson = obj.optString("encryptedPrivateKeyJson", "")
            )
        } catch (_: Exception) {
            null
        }
    }
}

data class AppPrefs(
    val labels: Boolean = true,
    val links: Boolean = true,
    val sky: String = "milky",
    val lang: String = if (Locale.getDefault().language == "tr") "tr" else "en",
    val space: String = "sample",
    val layout: String = GraphLayout.CONSTELLATION.key,
    val apiUrl: String = "",
    val voiceBitrateKbps: Int = 40
) {
    fun toJson(): JSONObject = JSONObject()
        .put("labels", labels)
        .put("links", links)
        .put("sky", sky)
        .put("lang", lang)
        .put("space", space)
        .put("layout", layout)
        .put("apiUrl", apiUrl)
        .put("voiceBitrateKbps", voiceBitrateKbps)

    companion object {
        fun fromJson(raw: String): AppPrefs {
            val obj = JSONObject(raw)
            val defaultLang = if (Locale.getDefault().language == "tr") "tr" else "en"
            val lang = obj.optString("lang", defaultLang).let { if (it == "tr" || it == "en") it else defaultLang }
            val sky = obj.optString("sky", "milky").let { if (it == "milky" || it == "void") it else "milky" }
            val bitrate = obj.optInt("voiceBitrateKbps", 40).let { if (it in listOf(32, 40, 48)) it else 40 }
            return AppPrefs(
                labels = obj.optBoolean("labels", true),
                links = obj.optBoolean("links", true),
                sky = sky,
                lang = lang,
                space = obj.optString("space", "sample").let { if (it == "personal" || it == "sample") it else "sample" },
                layout = obj.optString("layout", GraphLayout.CONSTELLATION.key),
                apiUrl = obj.optString("apiUrl", ""),
                voiceBitrateKbps = bitrate
            )
        }
    }
}

fun uid(prefix: String): String =
    "${prefix}_${UUID.randomUUID().toString().replace("-", "").take(16)}"

private val TAG_REGEX = Regex("""(?:^|\s)(#[\p{L}\p{M}\d_-]+)""")

fun extractTags(text: String): List<String> =
    TAG_REGEX.findAll(text).map { it.groupValues[1] }.distinct().toList()

private val COMBINING_MARKS = Regex("""\p{M}+""")
private val TR_LOCALE = Locale("tr", "TR")

fun foldText(value: String): String =
    Normalizer.normalize(value.lowercase(TR_LOCALE), Normalizer.Form.NFKD)
        .replace(COMBINING_MARKS, "")
        .replace('ı', 'i')
        .replace('İ', 'i')

fun mergeGraphs(localData: NoteGraph, serverData: NoteGraph): NoteGraph {
    val map = LinkedHashMap<String, NoteNode>()
    for (n in serverData.nodes) {
        map[n.id] = n
    }
    for (n in localData.nodes) {
        val existing = map[n.id]
        if (existing == null || n.updatedAt >= existing.updatedAt) {
            map[n.id] = n
        }
    }
    val seen = mutableSetOf<String>()
    val mergedConns = mutableListOf<NoteConnection>()
    for (list in listOf(serverData.connections, localData.connections)) {
        for (c in list) {
            if (c.fromId == c.toId || !map.containsKey(c.fromId) || !map.containsKey(c.toId)) continue
            val pair = if (c.fromId < c.toId) "${c.fromId}|${c.toId}" else "${c.toId}|${c.fromId}"
            if (seen.add(pair)) mergedConns.add(c)
        }
    }
    return NoteGraph(nodes = map.values.toList(), connections = mergedConns, framed = false)
}

fun sanitizeGraphForSync(graph: NoteGraph): JSONObject = graph.toJson()
