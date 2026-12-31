package com.nodenote.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Cloud
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.List
import androidx.compose.material.icons.rounded.Menu
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nodenote.app.engines.LayoutEngine
import com.nodenote.app.engines.NoteEditorSheet
import com.nodenote.app.engines.StarfieldCanvas
import com.nodenote.app.engines.SyncEngine
import com.nodenote.app.engines.VoiceEngine
import com.nodenote.app.kernel.AppPrefs
import com.nodenote.app.kernel.GraphLayout
import com.nodenote.app.kernel.I18n
import com.nodenote.app.kernel.NoteConnection
import com.nodenote.app.kernel.NoteGraph
import com.nodenote.app.kernel.NoteNode
import com.nodenote.app.kernel.StorageKernel
import com.nodenote.app.kernel.SyncStatus
import com.nodenote.app.kernel.SyncStatusMode
import com.nodenote.app.kernel.uid
import kotlinx.coroutines.delay
import kotlin.math.cos
import kotlin.math.sin

private enum class ActiveSheet { NONE, NOTES, VIEW, MENU, LAYOUT, CONTEXT }

@Composable
fun NodenoteApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val storage = remember { StorageKernel(context) }

    var prefs by remember { mutableStateOf(storage.loadPrefs()) }
    var graph by remember { mutableStateOf(storage.loadGraph(prefs.space, prefs.lang)) }
    var syncStatus by remember {
        mutableStateOf(SyncStatus(SyncStatusMode.LOCAL, I18n.t("sync.statusNoBackend", prefs.lang)))
    }
    var toastMsg by remember { mutableStateOf<String?>(null) }

    val voiceEngine = remember { VoiceEngine(context, storage.mediaDir, scope) }
    val syncEngine = remember {
        SyncEngine(
            context = context,
            storage = storage,
            scope = scope,
            getLang = { prefs.lang },
            getApiUrl = { prefs.apiUrl },
            onStatusChange = { syncStatus = it },
            onMessage = { toastMsg = it },
            onGraphUpdated = { updated ->
                if (prefs.space == "personal") graph = updated
            }
        )
    }

    DisposableEffect(Unit) {
        onDispose { voiceEngine.dispose() }
    }

    LaunchedEffect(toastMsg) {
        if (toastMsg != null) {
            delay(2400L)
            toastMsg = null
        }
    }

    // Camera state (pure float states → 0 FPS idle sleep!)
    var yaw by remember { mutableFloatStateOf(0f) }
    var pitch by remember { mutableFloatStateOf(0f) }
    var zoom by remember { mutableFloatStateOf(1f) }

    // UI overlay state
    var activeSheet by remember { mutableStateOf(ActiveSheet.NONE) }
    var showAccountDialog by remember { mutableStateOf(false) }
    var showSearch by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    var initialTagFilter by remember { mutableStateOf<String?>(null) }
    var showClearConfirm by remember { mutableStateOf(false) }

    // Connect mode & active note editor
    var connectMode by remember { mutableStateOf(false) }
    var connectSourceId by remember { mutableStateOf<String?>(null) }
    var contextNode by remember { mutableStateOf<NoteNode?>(null) }
    var editingNode by remember { mutableStateOf<NoteNode?>(null) }
    var editingIsNew by remember { mutableStateOf(false) }

    fun updatePrefs(next: AppPrefs) {
        prefs = next
        storage.savePrefs(next)
    }

    fun persistGraph(next: NoteGraph, sharedId: String? = null) {
        graph = next
        storage.saveGraph(prefs.space, next)
        if (prefs.space == "personal") syncEngine.markDirty(sharedId)
    }

    fun createNewNote() {
        val angle = (graph.nodes.size * 1.618) * 2.0 * Math.PI
        val dist = 160f + (graph.nodes.size % 5) * 45f
        val newNode = NoteNode(
            id = uid("node"),
            title = "",
            content = "",
            color = "default",
            x = (cos(angle) * dist).toFloat(),
            y = (sin(angle) * dist * 0.7f).toFloat(),
            z = ((graph.nodes.size % 3) - 1) * 70f,
            updatedAt = System.currentTimeMillis()
        )
        persistGraph(graph.copy(nodes = graph.nodes + newNode))
        editingIsNew = true
        editingNode = newNode
    }

    fun connectNodes(fromId: String, toId: String) {
        if (fromId == toId) return
        val exists = graph.connections.any {
            (it.fromId == fromId && it.toId == toId) || (it.fromId == toId && it.toId == fromId)
        }
        if (exists) {
            toastMsg = I18n.t("connect.exists", prefs.lang)
            return
        }
        val conn = NoteConnection(id = uid("conn"), fromId = fromId, toId = toId)
        persistGraph(graph.copy(connections = graph.connections + conn))
        toastMsg = I18n.t("connect.done", prefs.lang)
    }

    fun disconnectNodes(fromId: String, toId: String) {
        val next = graph.connections.filterNot {
            (it.fromId == fromId && it.toId == toId) || (it.fromId == toId && it.toId == fromId)
        }
        persistGraph(graph.copy(connections = next))
        toastMsg = I18n.t("connect.removed", prefs.lang)
    }

    fun deleteNode(nodeId: String) {
        val nextNodes = graph.nodes.filterNot { it.id == nodeId }
        val nextConns = graph.connections.filterNot { it.fromId == nodeId || it.toId == nodeId }
        persistGraph(graph.copy(nodes = nextNodes, connections = nextConns))
        if (editingNode?.id == nodeId) editingNode = null
    }

    val statusDotColor = when (syncStatus.mode) {
        SyncStatusMode.SYNCED -> AccentGreen
        SyncStatusMode.SYNCING -> AccentCyan
        SyncStatusMode.PENDING -> AccentAmber
        SyncStatusMode.ERROR, SyncStatusMode.CHALLENGE -> AccentRed
        else -> Color(0xFF64748B)
    }

    Box(modifier = Modifier.fillMaxSize().background(SpaceBg)) {
        // Layer 1: Native Hardware-Accelerated Starfield Canvas (0 FPS idle sleep)
        StarfieldCanvas(
            nodes = graph.nodes,
            connections = graph.connections,
            sky = prefs.sky,
            showLabels = prefs.labels,
            showLinks = prefs.links,
            yaw = yaw,
            pitch = pitch,
            zoom = zoom,
            connectSourceId = connectSourceId,
            highlightNodeId = contextNode?.id,
            onOrbit = { dYaw, dPitch, dZoom ->
                yaw += dYaw
                pitch = (pitch + dPitch).coerceIn(-1.25f, 1.25f)
                zoom = (zoom * dZoom).coerceIn(0.45f, 2.8f)
            },
            onNodeTap = { node ->
                if (activeSheet != ActiveSheet.NONE) {
                    activeSheet = ActiveSheet.NONE
                    return@StarfieldCanvas
                }
                if (connectMode) {
                    val src = connectSourceId
                    if (src == null) {
                        connectSourceId = node.id
                        toastMsg = I18n.t("connect.hint", prefs.lang)
                    } else if (src != node.id) {
                        connectNodes(src, node.id)
                        connectSourceId = null
                        connectMode = false
                    } else {
                        connectSourceId = null
                    }
                } else {
                    editingIsNew = false
                    editingNode = node
                }
            },
            onNodeLongPress = { node ->
                contextNode = node
                activeSheet = ActiveSheet.CONTEXT
            }
        )

        // Tap-away scrim when a bottom sheet is open
        if (activeSheet != ActiveSheet.NONE) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0x4003060B))
                    .clickable { activeSheet = ActiveSheet.NONE }
            )
        }

        // Zone 1: Top-left `Nodenote` (tap to recenter)
        Row(
            modifier = Modifier
                .align(Alignment.TopStart)
                .statusBarsPadding()
                .padding(start = 16.dp, top = 12.dp)
                .clip(RoundedCornerShape(14.dp))
                .clickable {
                    yaw = 0f
                    pitch = 0f
                    zoom = 1f
                    toastMsg = I18n.t("nav.recenter", prefs.lang)
                }
                .padding(horizontal = 6.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                "Nodenote",
                color = Color(0xE8FFFFFF),
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.2.sp
            )
        }

        // Zone 2: Top-right circular Cloud sync button
        Box(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .statusBarsPadding()
                .padding(end = 14.dp, top = 10.dp)
                .size(42.dp)
                .clip(CircleShape)
                .background(GlassSurface)
                .border(1.dp, GlassBorder, CircleShape)
                .clickable { showAccountDialog = true },
            contentAlignment = Alignment.Center
        ) {
            Icon(
                Icons.Rounded.Cloud,
                contentDescription = I18n.t("menu.account", prefs.lang),
                tint = Color(0xFFE2E8F0),
                modifier = Modifier.size(20.dp)
            )
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(7.dp)
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(statusDotColor)
                    .border(1.dp, SpaceBg, CircleShape)
            )
        }

        // Search overlay (when opened from Menu)
        if (showSearch) {
            SearchOverlay(
                query = searchQuery,
                nodes = graph.nodes,
                lang = prefs.lang,
                onQueryChange = { searchQuery = it },
                onSelect = { node ->
                    showSearch = false
                    editingIsNew = false
                    editingNode = node
                },
                onClose = { showSearch = false },
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
                    .padding(top = 60.dp)
            )
        }

        // Connect mode banner or transient toast
        val banner = when {
            toastMsg != null -> toastMsg
            connectMode && connectSourceId == null -> I18n.t("connect.sourceHint", prefs.lang)
            connectMode -> I18n.t("connect.hint", prefs.lang)
            else -> null
        }
        if (banner != null) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(bottom = 86.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0xE00C1322))
                    .border(1.dp, Color(0x4438BDF8), RoundedCornerShape(14.dp))
                    .padding(horizontal = 14.dp, vertical = 8.dp)
            ) {
                Text(banner, color = Color(0xFFE2E8F0), fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
            }
        }

        // Single bottom-center sheet slot
        if (activeSheet != ActiveSheet.NONE) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(bottom = 78.dp)
                    .fillMaxWidth()
            ) {
                when (activeSheet) {
                    ActiveSheet.MENU -> MenuSheet(
                        prefs = prefs,
                        onSearch = {
                            activeSheet = ActiveSheet.NONE
                            showSearch = true
                        },
                        onSelectSpace = { space ->
                            updatePrefs(prefs.copy(space = space))
                            graph = storage.loadGraph(space, prefs.lang)
                            yaw = 0f; pitch = 0f; zoom = 1f
                            activeSheet = ActiveSheet.NONE
                        },
                        onOpenLayout = { activeSheet = ActiveSheet.LAYOUT },
                        onOpenAccount = {
                            activeSheet = ActiveSheet.NONE
                            showAccountDialog = true
                        },
                        onToggleLang = {
                            val nextLang = if (prefs.lang == "tr") "en" else "tr"
                            updatePrefs(prefs.copy(lang = nextLang))
                            if (prefs.space == "sample") {
                                graph = storage.resetSample(nextLang)
                            }
                            syncEngine.emitStatus()
                        },
                        onResetSample = {
                            graph = storage.resetSample(prefs.lang)
                            activeSheet = ActiveSheet.NONE
                        },
                        onClearUniverse = {
                            activeSheet = ActiveSheet.NONE
                            showClearConfirm = true
                        },
                        onClose = { activeSheet = ActiveSheet.NONE }
                    )

                    ActiveSheet.NOTES -> NotesIndexSheet(
                        nodes = graph.nodes,
                        lang = prefs.lang,
                        initialTagFilter = initialTagFilter,
                        onOpenNote = { node ->
                            activeSheet = ActiveSheet.NONE
                            initialTagFilter = null
                            editingIsNew = false
                            editingNode = node
                        },
                        onClose = {
                            activeSheet = ActiveSheet.NONE
                            initialTagFilter = null
                        }
                    )

                    ActiveSheet.VIEW -> ViewSheet(
                        prefs = prefs,
                        onSkyChange = { updatePrefs(prefs.copy(sky = it)) },
                        onLabelsChange = { updatePrefs(prefs.copy(labels = it)) },
                        onLinksChange = { updatePrefs(prefs.copy(links = it)) },
                        onClose = { activeSheet = ActiveSheet.NONE }
                    )

                    ActiveSheet.LAYOUT -> LayoutSheet(
                        currentLayout = prefs.layout,
                        lang = prefs.lang,
                        onSelect = { layout ->
                            updatePrefs(prefs.copy(layout = layout.key))
                            if (layout == GraphLayout.CONSTELLATION && prefs.space == "sample") {
                                graph = storage.resetSample(prefs.lang)
                            } else {
                                persistGraph(graph.copy(nodes = LayoutEngine.apply(layout, graph.nodes, graph.connections)))
                            }
                            yaw = 0f; pitch = 0f; zoom = 1f
                            activeSheet = ActiveSheet.NONE
                        },
                        onClose = { activeSheet = ActiveSheet.NONE }
                    )

                    ActiveSheet.CONTEXT -> contextNode?.let { node ->
                        NodeContextSheet(
                            node = node,
                            lang = prefs.lang,
                            onOpen = {
                                activeSheet = ActiveSheet.NONE
                                editingIsNew = false
                                editingNode = node
                            },
                            onConnectFrom = {
                                activeSheet = ActiveSheet.NONE
                                connectMode = true
                                connectSourceId = node.id
                                toastMsg = I18n.t("connect.hint", prefs.lang)
                            },
                            onTogglePin = {
                                val nextNodes = graph.nodes.map {
                                    if (it.id == node.id) it.copy(isBookmarked = !it.isBookmarked, updatedAt = System.currentTimeMillis())
                                    else it
                                }
                                persistGraph(graph.copy(nodes = nextNodes), node.sharedId)
                                activeSheet = ActiveSheet.NONE
                            },
                            onDelete = {
                                deleteNode(node.id)
                                activeSheet = ActiveSheet.NONE
                            },
                            onClose = { activeSheet = ActiveSheet.NONE }
                        )
                    }

                    ActiveSheet.NONE -> {}
                }
            }
        }

        // Zone 3: Compact 5-icon bottom-center pill sized cleanly for 360dp width
        Row(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 14.dp)
                .clip(RoundedCornerShape(28.dp))
                .background(GlassSurface)
                .border(1.dp, GlassBorder, RoundedCornerShape(28.dp))
                .padding(horizontal = 8.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            DockIcon(
                icon = Icons.Rounded.List,
                label = I18n.t("nav.notes", prefs.lang),
                active = activeSheet == ActiveSheet.NOTES
            ) {
                initialTagFilter = null
                activeSheet = if (activeSheet == ActiveSheet.NOTES) ActiveSheet.NONE else ActiveSheet.NOTES
            }
            DockIcon(
                icon = Icons.Rounded.Link,
                label = I18n.t("nav.connect", prefs.lang),
                active = connectMode
            ) {
                connectMode = !connectMode
                connectSourceId = null
                activeSheet = ActiveSheet.NONE
                if (connectMode) toastMsg = I18n.t("connect.sourceHint", prefs.lang)
            }
            // Center primary `+` button
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .background(AccentCyan)
                    .clickable {
                        activeSheet = ActiveSheet.NONE
                        createNewNote()
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Rounded.Add,
                    contentDescription = I18n.t("nav.add", prefs.lang),
                    tint = SpaceBg,
                    modifier = Modifier.size(24.dp)
                )
            }
            DockIcon(
                icon = Icons.Rounded.Visibility,
                label = I18n.t("nav.view", prefs.lang),
                active = activeSheet == ActiveSheet.VIEW
            ) {
                activeSheet = if (activeSheet == ActiveSheet.VIEW) ActiveSheet.NONE else ActiveSheet.VIEW
            }
            DockIcon(
                icon = Icons.Rounded.Menu,
                label = I18n.t("nav.menu", prefs.lang),
                active = activeSheet == ActiveSheet.MENU || activeSheet == ActiveSheet.LAYOUT
            ) {
                activeSheet = if (activeSheet == ActiveSheet.MENU) ActiveSheet.NONE else ActiveSheet.MENU
            }
        }

        // Fullscreen Unified Note Surface (Preview / Edit / Links)
        editingNode?.let { node ->
            NoteEditorSheet(
                node = node,
                isNewNote = editingIsNew,
                allNodes = graph.nodes,
                connections = graph.connections,
                mediaDir = storage.mediaDir,
                voiceEngine = voiceEngine,
                syncEngine = syncEngine,
                space = prefs.space,
                lang = prefs.lang,
                voiceBitrateKbps = prefs.voiceBitrateKbps,
                onBitrateChange = { updatePrefs(prefs.copy(voiceBitrateKbps = it)) },
                onSave = { updated ->
                    val nextNodes = graph.nodes.map { if (it.id == updated.id) updated else it }
                    persistGraph(graph.copy(nodes = nextNodes), updated.sharedId)
                    editingNode = updated
                },
                onDelete = { deleteNode(it) },
                onConnect = { from, to -> connectNodes(from, to) },
                onDisconnect = { from, to -> disconnectNodes(from, to) },
                onOpenNote = { peer ->
                    editingIsNew = false
                    editingNode = peer
                },
                onTagClick = { tag ->
                    editingNode = null
                    initialTagFilter = tag
                    activeSheet = ActiveSheet.NOTES
                },
                onNotify = { toastMsg = it },
                onClose = { editingNode = null }
            )
        }
    }

    if (showAccountDialog) {
        val localPersonal = remember(prefs.space, graph) {
            if (prefs.space == "personal") graph else storage.loadGraph("personal", prefs.lang)
        }
        AccountDialog(
            syncEngine = syncEngine,
            status = syncStatus,
            apiUrl = prefs.apiUrl,
            lang = prefs.lang,
            localPersonalGraph = localPersonal,
            onApiUrlSave = { updatePrefs(prefs.copy(apiUrl = it)) },
            onNotify = { toastMsg = it },
            onDismiss = { showAccountDialog = false }
        )
    }

    if (showClearConfirm) {
        AlertDialog(
            containerColor = Color(0xFF0E1627),
            title = { Text(I18n.t("menu.clear", prefs.lang), color = Color.White) },
            text = { Text(I18n.t("note.clearConfirm", prefs.lang), color = Color(0xFFCBD5E1)) },
            confirmButton = {
                TextButton(onClick = {
                    showClearConfirm = false
                    persistGraph(NoteGraph())
                }) {
                    Text(I18n.t("note.confirm", prefs.lang), color = AccentRed)
                }
            },
            dismissButton = {
                TextButton(onClick = { showClearConfirm = false }) {
                    Text(I18n.t("note.cancel", prefs.lang), color = Color(0xFF94A3B8))
                }
            },
            onDismissRequest = { showClearConfirm = false }
        )
    }
}

@Composable
private fun DockIcon(
    icon: ImageVector,
    label: String,
    active: Boolean,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(if (active) Color(0x2E38BDF8) else Color.Transparent)
            .clickable { onClick() },
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = if (active) AccentCyan else Color(0xFFD5DEE9),
            modifier = Modifier.size(21.dp)
        )
    }
}
