package com.nodenote.app.engines

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Brush
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.LinkOff
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.nodenote.app.kernel.I18n
import com.nodenote.app.kernel.NodeColor
import com.nodenote.app.kernel.NoteConnection
import com.nodenote.app.kernel.NoteNode
import kotlinx.coroutines.launch
import java.io.File

private enum class EditorTab { PREVIEW, EDIT, LINKS }

@Composable
fun NoteEditorSheet(
    node: NoteNode,
    isNewNote: Boolean,
    allNodes: List<NoteNode>,
    connections: List<NoteConnection>,
    mediaDir: File,
    voiceEngine: VoiceEngine,
    syncEngine: SyncEngine,
    space: String,
    lang: String,
    voiceBitrateKbps: Int,
    onBitrateChange: (Int) -> Unit,
    onSave: (NoteNode) -> Unit,
    onDelete: (String) -> Unit,
    onConnect: (fromId: String, toId: String) -> Unit,
    onDisconnect: (fromId: String, toId: String) -> Unit,
    onOpenNote: (NoteNode) -> Unit,
    onTagClick: (String) -> Unit,
    onNotify: (String) -> Unit,
    onClose: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var tab by remember(node.id) { mutableStateOf(if (isNewNote) EditorTab.EDIT else EditorTab.PREVIEW) }
    var title by remember(node.id) { mutableStateOf(node.title) }
    var bodyField by remember(node.id) {
        mutableStateOf(TextFieldValue(node.content, TextRange(node.content.length)))
    }
    var colorKey by remember(node.id) { mutableStateOf(node.color) }
    var isBookmarked by remember(node.id) { mutableStateOf(node.isBookmarked) }
    var sharedId by remember(node.id) { mutableStateOf(node.sharedId) }
    var sharedOwner by remember(node.id) { mutableStateOf(node.sharedOwner) }
    var sharedMembers by remember(node.id) { mutableStateOf(node.sharedMembers) }

    var showVoiceDialog by remember { mutableStateOf(false) }
    var showSketchDialog by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }
    var shareUsername by remember { mutableStateOf("") }
    var shareBusy by remember { mutableStateOf(false) }

    fun currentSnapshot(): NoteNode = node.copy(
        title = title.trim(),
        content = bodyField.text,
        color = colorKey,
        isBookmarked = isBookmarked,
        sharedId = sharedId,
        sharedOwner = sharedOwner,
        sharedMembers = sharedMembers,
        updatedAt = System.currentTimeMillis()
    )

    fun flushSave() {
        onSave(currentSnapshot())
    }

    fun insertSnippet(snippet: String) {
        val t = bodyField.text
        val start = bodyField.selection.start.coerceIn(0, t.length)
        val end = bodyField.selection.end.coerceIn(start, t.length)
        val updated = t.replaceRange(start, end, snippet)
        bodyField = TextFieldValue(updated, TextRange(start + snippet.length))
        flushSave()
    }

    val micPermLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) showVoiceDialog = true
        else onNotify(I18n.t("voice.permDenied", lang))
    }

    fun openVoiceRecorder() {
        val granted = ContextCompat.checkSelfPermission(
            context, Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) showVoiceDialog = true
        else micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
    }

    val connectedIds = remember(connections, node.id) {
        connections.mapNotNull {
            when {
                it.fromId == node.id -> it.toId
                it.toId == node.id -> it.fromId
                else -> null
            }
        }.toSet()
    }
    val connectedNodes = allNodes.filter { it.id in connectedIds }
    val unconnectedNodes = allNodes.filter { it.id != node.id && it.id !in connectedIds }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF060B15))
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
    ) {
        // Header bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = {
                flushSave()
                onClose()
            }) {
                Icon(Icons.Rounded.Close, contentDescription = I18n.t("note.close", lang), tint = Color.White)
            }
            Box(
                modifier = Modifier
                    .size(10.dp)
                    .clip(CircleShape)
                    .background(Color(NodeColor.fromKey(colorKey).hex))
            )
            Spacer(Modifier.width(8.dp))
            Text(
                title.ifBlank { I18n.t("note.untitled", lang) },
                color = Color.White,
                fontSize = 15.5.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                modifier = Modifier.weight(1f)
            )
            IconButton(onClick = {
                isBookmarked = !isBookmarked
                flushSave()
            }) {
                Icon(
                    if (isBookmarked) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                    contentDescription = I18n.t(if (isBookmarked) "note.unpin" else "note.pin", lang),
                    tint = if (isBookmarked) Color(0xFFFDE68A) else Color(0xFF94A3B8)
                )
            }
            IconButton(onClick = { showDeleteConfirm = true }) {
                Icon(Icons.Rounded.DeleteOutline, contentDescription = I18n.t("note.delete", lang), tint = Color(0xFFF87171))
            }
        }

        // Compact 3-tab strip
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            EditorTabChip(
                label = I18n.t("note.preview", lang),
                icon = Icons.Rounded.Visibility,
                selected = tab == EditorTab.PREVIEW,
                onClick = {
                    if (tab == EditorTab.EDIT) flushSave()
                    tab = EditorTab.PREVIEW
                },
                modifier = Modifier.weight(1f)
            )
            EditorTabChip(
                label = I18n.t("note.edit", lang),
                icon = Icons.Rounded.Edit,
                selected = tab == EditorTab.EDIT,
                onClick = { tab = EditorTab.EDIT },
                modifier = Modifier.weight(1f)
            )
            EditorTabChip(
                label = I18n.t("note.linksTab", lang),
                icon = Icons.Rounded.Link,
                selected = tab == EditorTab.LINKS,
                onClick = {
                    if (tab == EditorTab.EDIT) flushSave()
                    tab = EditorTab.LINKS
                },
                modifier = Modifier.weight(1f)
            )
        }

        HorizontalDivider(color = Color(0x1EFFFFFF), modifier = Modifier.padding(top = 6.dp))

        when (tab) {
            EditorTab.PREVIEW -> {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .pointerInput(Unit) {
                            detectTapGestures(onDoubleTap = { tab = EditorTab.EDIT })
                        }
                        .padding(horizontal = 18.dp, vertical = 14.dp)
                ) {
                    Text(
                        title.ifBlank { I18n.t("note.untitled", lang) },
                        color = Color.White,
                        fontSize = 23.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(12.dp))
                    if (bodyField.text.isBlank()) {
                        Text(
                            I18n.t("note.emptyPreview", lang),
                            color = Color(0xFF64748B),
                            fontSize = 14.5.sp
                        )
                    } else {
                        MarkdownRenderer(
                            content = bodyField.text,
                            mediaDir = mediaDir,
                            voiceEngine = voiceEngine,
                            onToggleCheckbox = { lineIdx ->
                                val lines = bodyField.text.split("\n").toMutableList()
                                if (lineIdx in lines.indices) {
                                    val l = lines[lineIdx]
                                    lines[lineIdx] = when {
                                        l.contains("[ ]") -> l.replaceFirst("[ ]", "[x]")
                                        l.contains("[x]") -> l.replaceFirst("[x]", "[ ]")
                                        l.contains("[X]") -> l.replaceFirst("[X]", "[ ]")
                                        else -> l
                                    }
                                    val updated = lines.joinToString("\n")
                                    bodyField = TextFieldValue(updated, TextRange(updated.length))
                                    flushSave()
                                }
                            },
                            onWikiClick = { targetTitle ->
                                val match = allNodes.firstOrNull {
                                    it.title.equals(targetTitle, ignoreCase = true)
                                }
                                if (match != null) {
                                    flushSave()
                                    onOpenNote(match)
                                } else {
                                    onNotify(targetTitle)
                                }
                            },
                            onTagClick = { tag ->
                                flushSave()
                                onTagClick(tag)
                            }
                        )
                    }
                    Spacer(Modifier.height(64.dp))
                }

                // Bottom quick-action strip in preview
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xFF0A101D))
                        .border(1.dp, Color(0x1EFFFFFF))
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    QuickActionPill(Icons.Rounded.Mic, I18n.t("note.voice", lang)) { openVoiceRecorder() }
                    QuickActionPill(Icons.Rounded.Brush, I18n.t("note.sketch", lang)) { showSketchDialog = true }
                    Spacer(Modifier.weight(1f))
                    Button(
                        onClick = { tab = EditorTab.EDIT },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0x2838BDF8),
                            contentColor = Color(0xFF7DD3FC)
                        )
                    ) {
                        Icon(Icons.Rounded.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(I18n.t("note.edit", lang), fontSize = 13.sp)
                    }
                }
            }

            EditorTab.EDIT -> {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 18.dp, vertical = 12.dp)
                ) {
                    BasicTextField(
                        value = title,
                        onValueChange = { title = it },
                        singleLine = true,
                        cursorBrush = SolidColor(Color(0xFF38BDF8)),
                        textStyle = TextStyle(color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold),
                        decorationBox = { inner ->
                            if (title.isEmpty()) Text(I18n.t("note.titlePlaceholder", lang), color = Color(0xFF475569), fontSize = 22.sp, fontWeight = FontWeight.Bold)
                            inner()
                        },
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(Modifier.height(12.dp))
                    BasicTextField(
                        value = bodyField,
                        onValueChange = { bodyField = it },
                        cursorBrush = SolidColor(Color(0xFF38BDF8)),
                        textStyle = TextStyle(color = Color(0xFFE2E8F0), fontSize = 15.5.sp, lineHeight = 23.sp),
                        decorationBox = { inner ->
                            if (bodyField.text.isEmpty()) Text(I18n.t("note.contentPlaceholder", lang), color = Color(0xFF475569), fontSize = 15.5.sp)
                            inner()
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(420.dp)
                    )
                }

                // Compact horizontally scrollable formatting toolbar docked above soft keyboard
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xFF0B1220))
                        .border(1.dp, Color(0x22FFFFFF))
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 8.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    ToolbarChip("##") { insertSnippet("\n## ") }
                    ToolbarChip("B") { insertSnippet("**bold**") }
                    ToolbarChip("I") { insertSnippet("*italic*") }
                    ToolbarChip("•") { insertSnippet("\n- ") }
                    ToolbarChip("[ ]") { insertSnippet("\n- [ ] ") }
                    ToolbarChip(">") { insertSnippet("\n> ") }
                    ToolbarChip("#") { insertSnippet("#") }
                    ToolbarChip("[[]]") { insertSnippet("[[]]") }
                    ToolbarIconChip(Icons.Rounded.Mic) { openVoiceRecorder() }
                    ToolbarIconChip(Icons.Rounded.Brush) { showSketchDialog = true }
                    Button(
                        onClick = {
                            flushSave()
                            tab = EditorTab.PREVIEW
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF38BDF8),
                            contentColor = Color(0xFF03060B)
                        ),
                        modifier = Modifier.height(34.dp)
                    ) {
                        Text(I18n.t("note.save", lang), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            EditorTab.LINKS -> {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    // 5 Colors
                    Text(I18n.t("note.color", lang), color = Color(0xFF94A3B8), fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        NodeColor.entries.forEach { nc ->
                            val selected = colorKey == nc.key
                            Box(
                                modifier = Modifier
                                    .size(34.dp)
                                    .clip(CircleShape)
                                    .background(Color(nc.hex))
                                    .border(
                                        width = if (selected) 3.dp else 1.dp,
                                        color = if (selected) Color(0xFF38BDF8) else Color(0x44FFFFFF),
                                        shape = CircleShape
                                    )
                                    .clickable {
                                        colorKey = nc.key
                                        flushSave()
                                    }
                            )
                        }
                    }

                    HorizontalDivider(color = Color(0x1EFFFFFF))

                    // Connected Notes
                    Text(I18n.t("note.connected", lang), color = Color(0xFF94A3B8), fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    if (connectedNodes.isEmpty()) {
                        Text(I18n.t("notes.empty", lang), color = Color(0xFF64748B), fontSize = 13.5.sp)
                    } else {
                        connectedNodes.forEach { peer ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0xFF0E1729))
                                    .clickable {
                                        flushSave()
                                        onOpenNote(peer)
                                    }
                                    .padding(horizontal = 12.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(Modifier.size(8.dp).clip(CircleShape).background(Color(peer.nodeColor.hex)))
                                Spacer(Modifier.width(10.dp))
                                Text(peer.title.ifBlank { I18n.t("note.untitled", lang) }, color = Color.White, fontSize = 14.sp, modifier = Modifier.weight(1f))
                                IconButton(onClick = { onDisconnect(node.id, peer.id) }, modifier = Modifier.size(32.dp)) {
                                    Icon(Icons.Rounded.LinkOff, contentDescription = I18n.t("note.unlink", lang), tint = Color(0xFF94A3B8), modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }

                    if (unconnectedNodes.isNotEmpty()) {
                        Text(I18n.t("note.addLink", lang), color = Color(0xFF94A3B8), fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        unconnectedNodes.take(12).forEach { target ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0x14FFFFFF))
                                    .clickable { onConnect(node.id, target.id) }
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(Modifier.size(8.dp).clip(CircleShape).background(Color(target.nodeColor.hex)))
                                Spacer(Modifier.width(10.dp))
                                Text(target.title.ifBlank { I18n.t("note.untitled", lang) }, color = Color(0xFFCBD5E1), fontSize = 14.sp, modifier = Modifier.weight(1f))
                                Icon(Icons.Rounded.Link, contentDescription = null, tint = Color(0xFF38BDF8), modifier = Modifier.size(18.dp))
                            }
                        }
                    }

                    HorizontalDivider(color = Color(0x1EFFFFFF))

                    // Encrypted Sharing
                    Text(I18n.t("note.share", lang), color = Color(0xFF94A3B8), fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    if (!syncEngine.isLoggedIn || !syncEngine.isUnlocked || space != "personal") {
                        Text(
                            I18n.t(if (space != "personal") "sync.sharePersonalOnly" else "sync.shareLoginFirst", lang),
                            color = Color(0xFF64748B),
                            fontSize = 13.sp
                        )
                    } else {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = shareUsername,
                                onValueChange = { shareUsername = it },
                                placeholder = { Text(I18n.t("note.shareHint", lang), fontSize = 13.sp) },
                                singleLine = true,
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedTextColor = Color.White,
                                    unfocusedTextColor = Color.White,
                                    focusedBorderColor = Color(0xFF38BDF8),
                                    unfocusedBorderColor = Color(0x33FFFFFF)
                                ),
                                modifier = Modifier.weight(1f)
                            )
                            Spacer(Modifier.width(8.dp))
                            Button(
                                enabled = !shareBusy && shareUsername.isNotBlank(),
                                onClick = {
                                    shareBusy = true
                                    scope.launch {
                                        try {
                                            val updated = syncEngine.shareNode(currentSnapshot(), shareUsername, space)
                                            sharedId = updated.sharedId
                                            sharedOwner = updated.sharedOwner
                                            sharedMembers = updated.sharedMembers
                                            onSave(updated)
                                            onNotify(I18n.t("sync.shareSuccess", lang, mapOf("user" to shareUsername.trim().lowercase())))
                                            shareUsername = ""
                                        } catch (e: Exception) {
                                            onNotify(e.message ?: I18n.t("sync.errNetwork", lang))
                                        } finally {
                                            shareBusy = false
                                        }
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Color(0xFF38BDF8),
                                    contentColor = Color(0xFF03060B)
                                )
                            ) {
                                Icon(Icons.Rounded.PersonAdd, contentDescription = null, modifier = Modifier.size(16.dp))
                            }
                        }

                        if (sharedMembers.isNotEmpty()) {
                            Text(I18n.t("note.sharedWith", lang), color = Color(0xFF94A3B8), fontSize = 12.sp)
                            sharedMembers.forEach { member ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(0x1838BDF8))
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        if (member == sharedOwner) "$member (owner)" else member,
                                        color = Color(0xFFBAE6FD),
                                        fontSize = 13.sp,
                                        modifier = Modifier.weight(1f)
                                    )
                                    TextButton(onClick = {
                                        scope.launch {
                                            try {
                                                val updated = syncEngine.unshareNode(currentSnapshot(), member)
                                                sharedId = updated.sharedId
                                                sharedOwner = updated.sharedOwner
                                                sharedMembers = updated.sharedMembers
                                                onSave(updated)
                                                onNotify(I18n.t("sync.unshareDone", lang))
                                            } catch (e: Exception) {
                                                onNotify(e.message ?: I18n.t("sync.errNetwork", lang))
                                            }
                                        }
                                    }) {
                                        Text(I18n.t("note.removeMember", lang), color = Color(0xFFF87171), fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showVoiceDialog) {
        VoiceRecorderDialog(
            voiceEngine = voiceEngine,
            lang = lang,
            initialBitrateKbps = voiceBitrateKbps,
            onBitrateChange = onBitrateChange,
            onInsert = { file, sec, kbps ->
                val label = "${I18n.t("note.voice", lang)} (${sec}s · ${kbps}k)"
                insertSnippet("\n[$label](voice://${file.name})\n")
                onNotify(I18n.t("voice.saved", lang))
                showVoiceDialog = false
            },
            onDismiss = { showVoiceDialog = false }
        )
    }

    if (showSketchDialog) {
        SketchModal(
            mediaDir = mediaDir,
            lang = lang,
            onSaved = { fileName ->
                insertSnippet("\n![${I18n.t("sketch.title", lang)}](sketch://$fileName)\n")
                showSketchDialog = false
            },
            onDismiss = { showSketchDialog = false }
        )
    }

    if (showDeleteConfirm) {
        AlertDialog(
            containerColor = Color(0xFF0E1627),
            title = { Text(I18n.t("note.delete", lang), color = Color.White) },
            text = { Text(I18n.t("note.deleteConfirm", lang), color = Color(0xFFCBD5E1)) },
            confirmButton = {
                TextButton(onClick = {
                    showDeleteConfirm = false
                    onDelete(node.id)
                }) {
                    Text(I18n.t("note.delete", lang), color = Color(0xFFF87171))
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteConfirm = false }) {
                    Text(I18n.t("note.cancel", lang), color = Color(0xFF94A3B8))
                }
            },
            onDismissRequest = { showDeleteConfirm = false }
        )
    }
}

@Composable
private fun EditorTabChip(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) Color(0x2A38BDF8) else Color(0x10FFFFFF))
            .border(1.dp, if (selected) Color(0xFF38BDF8) else Color(0x1EFFFFFF), RoundedCornerShape(10.dp))
            .clickable { onClick() }
            .padding(vertical = 8.dp, horizontal = 6.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = if (selected) Color(0xFF7DD3FC) else Color(0xFF94A3B8), modifier = Modifier.size(15.dp))
        Spacer(Modifier.width(4.dp))
        Text(
            label,
            color = if (selected) Color(0xFF7DD3FC) else Color(0xFFCBD5E1),
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1
        )
    }
}

@Composable
private fun ToolbarChip(label: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .height(34.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(Color(0x18FFFFFF))
            .clickable { onClick() }
            .padding(horizontal = 11.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(label, color = Color(0xFFE2E8F0), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun ToolbarIconChip(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .size(34.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(Color(0x2238BDF8))
            .clickable { onClick() },
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, contentDescription = null, tint = Color(0xFF7DD3FC), modifier = Modifier.size(18.dp))
    }
}

@Composable
private fun QuickActionPill(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(Color(0x18FFFFFF))
            .clickable { onClick() }
            .padding(horizontal = 12.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = Color(0xFF7DD3FC), modifier = Modifier.size(17.dp))
        Spacer(Modifier.width(5.dp))
        Text(label, color = Color(0xFFE2E8F0), fontSize = 12.5.sp)
    }
}
