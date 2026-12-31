package com.nodenote.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Cloud
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nodenote.app.kernel.AppPrefs
import com.nodenote.app.kernel.GraphLayout
import com.nodenote.app.kernel.I18n
import com.nodenote.app.kernel.NoteNode
import com.nodenote.app.kernel.extractTags
import com.nodenote.app.kernel.foldText

@Composable
fun GlassSheetContainer(
    title: String,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(Color(0xEE0B1220))
            .border(1.dp, GlassBorder, RoundedCornerShape(22.dp))
            .padding(horizontal = 16.dp, vertical = 14.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                title,
                color = Color.White,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f)
            )
            IconButton(onClick = onClose, modifier = Modifier.size(30.dp)) {
                Icon(Icons.Rounded.Close, contentDescription = null, tint = Color(0xFF94A3B8), modifier = Modifier.size(20.dp))
            }
        }
        Spacer(Modifier.height(8.dp))
        content()
    }
}

@Composable
fun MenuSheet(
    prefs: AppPrefs,
    onSearch: () -> Unit,
    onSelectSpace: (String) -> Unit,
    onOpenLayout: () -> Unit,
    onOpenAccount: () -> Unit,
    onToggleLang: () -> Unit,
    onResetSample: () -> Unit,
    onClearUniverse: () -> Unit,
    onClose: () -> Unit
) {
    val lang = prefs.lang
    GlassSheetContainer(title = I18n.t("nav.menu", lang), onClose = onClose) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            MenuRow(Icons.Rounded.Search, I18n.t("menu.search", lang)) { onSearch() }
            HorizontalDivider(color = Color(0x14FFFFFF), modifier = Modifier.padding(vertical = 4.dp))
            Text(I18n.t("menu.universes", lang), color = Color(0xFF64748B), fontSize = 11.5.sp, modifier = Modifier.padding(horizontal = 8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                PillChoice(
                    I18n.t("app.spaceSample", lang),
                    selected = prefs.space == "sample",
                    onClick = { onSelectSpace("sample") },
                    modifier = Modifier.weight(1f)
                )
                PillChoice(
                    I18n.t("app.spacePersonal", lang),
                    selected = prefs.space == "personal",
                    onClick = { onSelectSpace("personal") },
                    modifier = Modifier.weight(1f)
                )
            }
            MenuRow(Icons.Rounded.GridView, I18n.t("menu.layout", lang)) { onOpenLayout() }
            MenuRow(Icons.Rounded.Cloud, I18n.t("menu.account", lang)) { onOpenAccount() }
            MenuRow(Icons.Rounded.Language, "${I18n.t("menu.language", lang)}: ${if (lang == "tr") "TR | EN" else "EN | TR"}") { onToggleLang() }
            if (prefs.space == "sample") {
                MenuRow(Icons.Rounded.Refresh, I18n.t("menu.resetSample", lang)) { onResetSample() }
            }
            MenuRow(Icons.Rounded.DeleteOutline, I18n.t("menu.clear", lang), tint = AccentRed) { onClearUniverse() }
        }
    }
}

@Composable
fun NotesIndexSheet(
    nodes: List<NoteNode>,
    lang: String,
    initialTagFilter: String?,
    onOpenNote: (NoteNode) -> Unit,
    onClose: () -> Unit
) {
    var mode by remember(initialTagFilter) { mutableStateOf(if (initialTagFilter != null) "tags" else "all") }
    var selectedTag by remember(initialTagFilter) { mutableStateOf(initialTagFilter) }
    val allTags = remember(nodes) {
        nodes.flatMap { extractTags(it.content) }.distinct().sorted()
    }
    val filtered = remember(nodes, mode, selectedTag) {
        when (mode) {
            "pinned" -> nodes.filter { it.isBookmarked }
            "tags" -> if (selectedTag != null) nodes.filter { extractTags(it.content).contains(selectedTag) } else nodes
            else -> nodes
        }.sortedByDescending { it.isBookmarked }
    }

    GlassSheetContainer(title = I18n.t("notes.title", lang), onClose = onClose) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PillChoice(I18n.t("notes.all", lang), mode == "all", { mode = "all"; selectedTag = null }, Modifier.weight(1f))
            PillChoice(I18n.t("notes.pinned", lang), mode == "pinned", { mode = "pinned"; selectedTag = null }, Modifier.weight(1f))
            PillChoice(I18n.t("notes.tags", lang), mode == "tags", { mode = "tags" }, Modifier.weight(1f))
        }
        if (mode == "tags" && allTags.isNotEmpty()) {
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                allTags.forEach { tag ->
                    val sel = selectedTag == tag
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (sel) Color(0x33C084FC) else Color(0x14FFFFFF))
                            .clickable { selectedTag = if (sel) null else tag }
                            .padding(horizontal = 10.dp, vertical = 5.dp)
                    ) {
                        Text(tag, color = if (sel) Color(0xFFE9D5FF) else Color(0xFFCBD5E1), fontSize = 12.sp)
                    }
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        if (filtered.isEmpty()) {
            Text(I18n.t("notes.empty", lang), color = Color(0xFF64748B), fontSize = 13.5.sp, modifier = Modifier.padding(vertical = 12.dp))
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxWidth().heightIn(max = 260.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                items(filtered, key = { it.id }) { node ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color(0x14FFFFFF))
                            .clickable { onOpenNote(node) }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(Modifier.size(9.dp).clip(CircleShape).background(Color(node.nodeColor.hex)))
                        Spacer(Modifier.width(10.dp))
                        Text(
                            node.title.ifBlank { I18n.t("note.untitled", lang) },
                            color = Color.White,
                            fontSize = 14.sp,
                            maxLines = 1,
                            modifier = Modifier.weight(1f)
                        )
                        if (node.isBookmarked) {
                            Icon(Icons.Rounded.Bookmark, contentDescription = null, tint = Color(0xFFFDE68A), modifier = Modifier.size(16.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ViewSheet(
    prefs: AppPrefs,
    onSkyChange: (String) -> Unit,
    onLabelsChange: (Boolean) -> Unit,
    onLinksChange: (Boolean) -> Unit,
    onClose: () -> Unit
) {
    val lang = prefs.lang
    GlassSheetContainer(title = I18n.t("view.title", lang), onClose = onClose) {
        Text(I18n.t("view.sky", lang), color = Color(0xFF94A3B8), fontSize = 12.5.sp)
        Spacer(Modifier.height(6.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PillChoice(I18n.t("view.milky", lang), prefs.sky == "milky", { onSkyChange("milky") }, Modifier.weight(1f))
            PillChoice(I18n.t("view.void", lang), prefs.sky == "void", { onSkyChange("void") }, Modifier.weight(1f))
        }
        Spacer(Modifier.height(12.dp))
        ToggleRow(I18n.t("view.labels", lang), prefs.labels, onLabelsChange)
        ToggleRow(I18n.t("view.links", lang), prefs.links, onLinksChange)
    }
}

@Composable
fun LayoutSheet(
    currentLayout: String,
    lang: String,
    onSelect: (GraphLayout) -> Unit,
    onClose: () -> Unit
) {
    GlassSheetContainer(title = I18n.t("layout.title", lang), onClose = onClose) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            GraphLayout.entries.forEach { layout ->
                val selected = currentLayout == layout.key
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (selected) Color(0x2838BDF8) else Color(0x12FFFFFF))
                        .border(1.dp, if (selected) AccentCyan else Color.Transparent, RoundedCornerShape(12.dp))
                        .clickable { onSelect(layout) }
                        .padding(horizontal = 14.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.Public, contentDescription = null, tint = if (selected) AccentCyan else Color(0xFF94A3B8), modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(10.dp))
                    Text(
                        I18n.t("layout.${layout.key}", lang),
                        color = if (selected) Color.White else Color(0xFFCBD5E1),
                        fontSize = 14.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal
                    )
                }
            }
        }
    }
}

@Composable
fun NodeContextSheet(
    node: NoteNode,
    lang: String,
    onOpen: () -> Unit,
    onConnectFrom: () -> Unit,
    onTogglePin: () -> Unit,
    onDelete: () -> Unit,
    onClose: () -> Unit
) {
    GlassSheetContainer(title = node.title.ifBlank { I18n.t("note.untitled", lang) }, onClose = onClose) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            MenuRow(Icons.Rounded.OpenInNew, I18n.t("note.open", lang)) { onOpen() }
            MenuRow(Icons.Rounded.Link, I18n.t("note.connectFrom", lang)) { onConnectFrom() }
            MenuRow(Icons.Rounded.Bookmark, I18n.t(if (node.isBookmarked) "note.unpin" else "note.pin", lang)) { onTogglePin() }
            MenuRow(Icons.Rounded.DeleteOutline, I18n.t("note.delete", lang), tint = AccentRed) { onDelete() }
        }
    }
}

@Composable
fun SearchOverlay(
    query: String,
    nodes: List<NoteNode>,
    lang: String,
    onQueryChange: (String) -> Unit,
    onSelect: (NoteNode) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier
) {
    val folded = foldText(query.trim())
    val matches = remember(query, nodes) {
        if (folded.isBlank()) nodes.take(8)
        else nodes.filter {
            foldText(it.title).contains(folded) || foldText(it.content).contains(folded)
        }.take(12)
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(Color(0xF00B1220))
            .border(1.dp, GlassBorder, RoundedCornerShape(18.dp))
            .padding(12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = query,
                onValueChange = onQueryChange,
                placeholder = { Text(I18n.t("search.placeholder", lang), fontSize = 13.5.sp) },
                singleLine = true,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = Color.White,
                    unfocusedTextColor = Color.White,
                    focusedBorderColor = AccentCyan,
                    unfocusedBorderColor = Color(0x33FFFFFF)
                ),
                modifier = Modifier.weight(1f)
            )
            IconButton(onClick = onClose) {
                Icon(Icons.Rounded.Close, contentDescription = null, tint = Color(0xFF94A3B8))
            }
        }
        Spacer(Modifier.height(8.dp))
        if (matches.isEmpty()) {
            Text(I18n.t("search.empty", lang), color = Color(0xFF64748B), fontSize = 13.sp, modifier = Modifier.padding(6.dp))
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                matches.forEach { n ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { onSelect(n) }
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(Modifier.size(8.dp).clip(CircleShape).background(Color(n.nodeColor.hex)))
                        Spacer(Modifier.width(10.dp))
                        Text(n.title.ifBlank { I18n.t("note.untitled", lang) }, color = Color.White, fontSize = 14.sp, maxLines = 1)
                    }
                }
            }
        }
    }
}

@Composable
private fun MenuRow(
    icon: ImageVector,
    label: String,
    tint: Color = Color(0xFFE2E8F0),
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(horizontal = 10.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(19.dp))
        Spacer(Modifier.width(12.dp))
        Text(label, color = tint, fontSize = 14.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun PillChoice(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) Color(0x2D38BDF8) else Color(0x14FFFFFF))
            .border(1.dp, if (selected) AccentCyan else Color(0x1AFFFFFF), RoundedCornerShape(10.dp))
            .clickable { onClick() }
            .padding(vertical = 9.dp, horizontal = 8.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            label,
            color = if (selected) Color(0xFF7DD3FC) else Color(0xFFCBD5E1),
            fontSize = 12.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1
        )
    }
}

@Composable
private fun ToggleRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, color = Color(0xFFE2E8F0), fontSize = 14.sp, modifier = Modifier.weight(1f))
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = SpaceBg,
                checkedTrackColor = AccentCyan
            )
        )
    }
}
