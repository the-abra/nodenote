package com.nodenote.app.kernel

import android.content.Context
import java.io.File
import kotlin.math.tan

class StorageKernel(private val context: Context) {
    private val filesDir: File = context.filesDir
    private val personalFile = File(filesDir, "nodenote_personal.json")
    private val sampleFile = File(filesDir, "nodenote_sample.json")
    private val prefsFile = File(filesDir, "nodenote_prefs.json")
    private val syncMetaFile = File(filesDir, "nodenote_sync.json")
    private val sessionFile = File(filesDir, "nodenote_session.json")
    val mediaDir: File = File(filesDir, "nodenote_media").apply { mkdirs() }

    private fun atomicWrite(file: File, content: String) {
        val tmp = File(file.parentFile, "${file.name}.tmp")
        tmp.writeText(content, Charsets.UTF_8)
        if (!tmp.renameTo(file)) {
            file.writeText(content, Charsets.UTF_8)
            tmp.delete()
        }
    }

    private fun readOrNull(file: File): String? =
        if (file.exists()) try { file.readText(Charsets.UTF_8) } catch (_: Exception) { null } else null

    fun loadPrefs(): AppPrefs {
        val raw = readOrNull(prefsFile) ?: return AppPrefs()
        return try { AppPrefs.fromJson(raw) } catch (_: Exception) { AppPrefs() }
    }

    fun savePrefs(prefs: AppPrefs) = atomicWrite(prefsFile, prefs.toJson().toString())

    fun loadSyncMeta(): SyncMeta {
        val raw = readOrNull(syncMetaFile) ?: return SyncMeta()
        return try { SyncMeta.fromJson(raw) } catch (_: Exception) { SyncMeta() }
    }

    fun saveSyncMeta(meta: SyncMeta) = atomicWrite(syncMetaFile, meta.toJson().toString())

    fun loadSession(): SyncSession? = readOrNull(sessionFile)?.let { SyncSession.fromJson(it) }

    fun saveSession(session: SyncSession?) {
        if (session == null) sessionFile.delete()
        else atomicWrite(sessionFile, session.toJson().toString())
    }

    fun loadGraph(space: String, lang: String): NoteGraph {
        val file = if (space == "personal") personalFile else sampleFile
        val raw = readOrNull(file)
        if (!raw.isNullOrBlank()) {
            try { return NoteGraph.fromJson(raw) } catch (_: Exception) { /* fall through */ }
        }
        return if (space == "sample") {
            val seed = createExample(lang)
            saveGraph("sample", seed)
            seed
        } else {
            NoteGraph()
        }
    }

    fun saveGraph(space: String, graph: NoteGraph) {
        val file = if (space == "personal") personalFile else sampleFile
        atomicWrite(file, graph.toJson().toString())
    }

    fun resetSample(lang: String): NoteGraph {
        val seed = createExample(lang)
        saveGraph("sample", seed)
        return seed
    }

    fun mediaFile(name: String): File = File(mediaDir, name)

    companion object {
        private data class ChartPoint(
            val id: String,
            val mx: Float,
            val my: Float,
            val z: Float,
            val r: Float
        )

        private val chart = listOf(
            ChartPoint("atlas", 0f, -0.005f, 60f, 51f),
            ChartPoint("garden", -0.277f, -0.128f, -60f, 31f),
            ChartPoint("dream", -0.104f, -0.263f, -188f, 27f),
            ChartPoint("books", 0.234f, -0.202f, 38f, 31f),
            ChartPoint("sound", 0.328f, -0.055f, -134f, 23f),
            ChartPoint("studio", 0.27f, 0.112f, 129f, 31f),
            ChartPoint("journal", 0.08f, 0.274f, -105f, 22f),
            ChartPoint("project", -0.246f, 0.206f, 175f, 27f),
            ChartPoint("routes", -0.333f, 0.058f, -20f, 19f)
        )

        fun createExample(lang: String): NoteGraph {
            val unit = (2000.0 * tan(Math.toRadians(22.0))).toFloat()
            val posMap = chart.associate { pt ->
                val depth = unit * (1f - pt.z / 1000f)
                pt.id to Triple(pt.mx * depth * 0.72f, pt.my * depth * 1.1f, pt.z)
            }
            val radiusMap = chart.associate { it.id to it.r * 0.78f }

            val rawNodes = if (lang == "tr") {
                listOf(
                    NoteNode("atlas", "Zihin Atlası",
                        "Birbirinden uzak görünen fikirlerin buluştuğu yer.\n\nBu ayın sorusu **Bir mekân nasıl hatırlanır?**\n\n- Sesi için [[Ses Arşivi]]\n- Işığı için [[Rüya Günlüğü]]\n- Rotası için [[Keşifler]]\n\n> Aynı sokağı gündüz ve gece iki kez yürü. Nelerin yer değiştirdiğini yaz.\n\n#atlas #hafıza",
                        "default", true, glyph = "orbit", updatedAt = 0L),
                    NoteNode("garden", "Fikir Bahçesi",
                        "## Filizler\n\n- Bir mahallenin yalnızca seslerle çizilen haritası\n- Pencerelerdeki bitkilerden bir kent takvimi\n- Her gün aynı saatte çekilmiş 30 gökyüzü fotoğrafı\n\nİlk denemeyi [[Projeler]] içinde planla.\n\n#fikir #şehir",
                        "green", false, glyph = "spark", updatedAt = 0L),
                    NoteNode("dream", "Rüya Günlüğü",
                        "## Boş istasyon\n\nSaat yoktu. Tren yaklaşırken tavandaki ışıklar sırayla sönüyordu. Son vagonda çocukluğumun mutfağı vardı.\n\n**Renkler**  Gece mavisi, soluk sarı, pas.\n\n#hafıza #rüya",
                        "purple", false, glyph = "moon", updatedAt = 0L),
                    NoteNode("books", "Okuma Listesi",
                        "Mekân ile hafıza üzerine üç okuma.\n\n- [x] Görünmez Kentler — Italo Calvino\n- [ ] Mekânın Poetikası — Gaston Bachelard\n- [ ] Huzur — Ahmet Hamdi Tanpınar\n\nHer kitap için [[Günlük]] içinde tek bir imge sakla.\n\n#kitap #hafıza",
                        "default", true, glyph = "book", updatedAt = 0L),
                    NoteNode("sound", "Ses Arşivi",
                        "## Saha kayıtları\n\n**06.40 · İskele**  Halatın metal babaya sürtündüğü an. Arkada kanat sesleri.\n\n**17.20 · Pasaj**  Birbirine karışan ayak sesleri. Üst kattaki terzinin makinesi.\n\n#ses #şehir",
                        "default", false, glyph = "audio", updatedAt = 0L),
                    NoteNode("studio", "Tasarım Notları",
                        "## Gece baskısı\n\nZemin için mat lacivert kâğıt. Haritanın ana çizgileri, ışık değiştikçe beliren gümüş mürekkeple basılacak.\n\n- [ ] A5 prova al\n- [ ] İki farklı kâğıtta kontrastı karşılaştır\n\n#tasarım #baskı",
                        "blue", false, glyph = "layers", updatedAt = 0L),
                    NoteNode("journal", "Günlük",
                        "Vapurun camındaki yansımada iki şehir üst üste bindi. Birinde hava henüz aydınlıktı.\n\nBunu [[Tasarım Notları]] için iki katmanlı bir baskıya dönüştürmeyi dene.\n\n#günlük #fikir",
                        "purple", false, glyph = "pen", updatedAt = 0L),
                    NoteNode("project", "Projeler",
                        "## Sesli şehir atlası\n\nHer durak için otuz saniyelik bir kayıt ve bir cümle.\n\n- [x] İlk rotayı seç\n- [x] [[Ses Arşivi]] için iki deneme yap\n- [ ] Gece yürüyüşünü kaydet\n- [ ] Katlanır bir harita tasarla\n\n#proje #ses",
                        "red", false, glyph = "graph", updatedAt = 0L),
                    NoteNode("routes", "Keşifler",
                        "## Yürüyüş rotası\n\nKaraköy iskelesinden başla. Arka sokaklardan Galata'ya çık. Kalabalığın uğultusunun ilk kez kesildiği yeri işaretle.\n\n**Yanıma al**  Kayıt cihazı, kalem, küçük defter.\n\n#şehir #gezi",
                        "default", false, glyph = "compass", updatedAt = 0L)
                )
            } else {
                listOf(
                    NoteNode("atlas", "Mind Atlas",
                        "Where seemingly distant ideas meet.\n\nThis month's question: **How does a place stay in memory?**\n\n- For sound: [[Sound Archive]]\n- For light: [[Dream Journal]]\n- For route: [[Explorations]]\n\n> Walk the same street twice, once by day and once at night. Write down what shifts.\n\n#atlas #memory",
                        "default", true, glyph = "orbit", updatedAt = 0L),
                    NoteNode("garden", "Idea Garden",
                        "## Sprouts\n\n- A neighborhood map drawn purely from sounds\n- A city calendar built from windowsill plants\n- 30 sky photos taken at the exact same minute\n\nPlan the first sketch inside [[Projects]].\n\n#idea #city",
                        "green", false, glyph = "spark", updatedAt = 0L),
                    NoteNode("dream", "Dream Journal",
                        "## Empty station\n\nThere was no clock. As the train approached, ceiling lights dimmed one by one. In the last carriage was my childhood kitchen.\n\n**Colors**  Midnight blue, pale yellow, rust.\n\n#memory #dream",
                        "purple", false, glyph = "moon", updatedAt = 0L),
                    NoteNode("books", "Reading List",
                        "Three books on space and memory.\n\n- [x] Invisible Cities — Italo Calvino\n- [ ] The Poetics of Space — Gaston Bachelard\n- [ ] A Mind at Peace — Ahmet Hamdi Tanpınar\n\nSave a single image per book inside [[Journal]].\n\n#book #memory",
                        "default", true, glyph = "book", updatedAt = 0L),
                    NoteNode("sound", "Sound Archive",
                        "## Field recordings\n\n**06:40 · Pier**  Rope creaking against iron bollards. Wings overhead.\n\n**17:20 · Arcade**  Footsteps echoing together. A tailor's sewing machine upstairs.\n\n#sound #city",
                        "default", false, glyph = "audio", updatedAt = 0L),
                    NoteNode("studio", "Design Notes",
                        "## Night print\n\nMatte navy paper for the base. Main map lines printed in silver ink that catches shifting light.\n\n- [ ] Pull an A5 proof\n- [ ] Compare contrast on two stocks\n\n#design #print",
                        "blue", false, glyph = "layers", updatedAt = 0L),
                    NoteNode("journal", "Journal",
                        "Two cities overlapped in the ferry window reflection. In one of them the sky was still bright.\n\nTurn this into a two-layer print experiment for [[Design Notes]].\n\n#journal #idea",
                        "purple", false, glyph = "pen", updatedAt = 0L),
                    NoteNode("project", "Projects",
                        "## Audio city atlas\n\nThirty seconds of sound and one sentence per stop.\n\n- [x] Pick the first route\n- [x] Record two tests for [[Sound Archive]]\n- [ ] Capture the night walk\n- [ ] Design a folded map\n\n#project #sound",
                        "red", false, glyph = "graph", updatedAt = 0L),
                    NoteNode("routes", "Explorations",
                        "## Walking route\n\nStart at the pier. Climb through the quiet back streets toward the tower. Mark the exact corner where crowd noise drops away.\n\n**Pack**  Recorder, pen, pocket notebook.\n\n#city #walk",
                        "default", false, glyph = "compass", updatedAt = 0L)
                )
            }

            val nodes = rawNodes.map { node ->
                val (px, py, pz) = posMap[node.id] ?: Triple(0f, 0f, 0f)
                node.copy(x = px, y = py, z = pz, baseRadius = radiusMap[node.id] ?: 26f)
            }

            val pairs = listOf(
                0 to 1, 0 to 2, 0 to 3, 0 to 4, 0 to 5, 0 to 6, 0 to 7, 0 to 8,
                1 to 2, 1 to 8, 2 to 3, 3 to 4, 4 to 5, 5 to 6, 7 to 8
            )
            val connections = pairs.mapIndexed { i, (f, t) ->
                NoteConnection(id = "$i-orbit-${nodes[t].id}", fromId = nodes[f].id, toId = nodes[t].id)
            }
            return NoteGraph(nodes = nodes, connections = connections, framed = true)
        }
    }
}
