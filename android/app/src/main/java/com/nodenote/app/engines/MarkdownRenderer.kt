package com.nodenote.app.engines

import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.ClickableText
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckBox
import androidx.compose.material.icons.rounded.CheckBoxOutlineBlank
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.io.File

private val INLINE_TOKEN_RE = Regex(
    """(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[\[[^\]]+\]\]|(?:^|\s)#[a-zA-Z0-9_\u00C0-\u024F-]+)"""
)
private val CHECKBOX_RE = Regex("""^\s*-\s+\[([ xX])\]\s+(.*)$""")
private val VOICE_RE = Regex("""^!?\[([^\]]*)\]\(voice://([^)]+)\)$""")
private val SKETCH_RE = Regex("""^!?\[([^\]]*)\]\(sketch://([^)]+)\)$""")

@Composable
fun MarkdownRenderer(
    content: String,
    mediaDir: File,
    voiceEngine: VoiceEngine,
    onToggleCheckbox: (lineIndex: Int) -> Unit,
    onWikiClick: (title: String) -> Unit,
    onTagClick: (tag: String) -> Unit,
    modifier: Modifier = Modifier
) {
    val lines = remember(content) { content.split("\n") }
    val playingFile by voiceEngine.playingFile.collectAsState()
    val playProgress by voiceEngine.playProgress.collectAsState()
    val playPosMs by voiceEngine.playPositionMs.collectAsState()
    val playDurMs by voiceEngine.playDurationMs.collectAsState()

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        lines.forEachIndexed { idx, rawLine ->
            val trimmed = rawLine.trim()
            if (trimmed.isEmpty()) {
                Spacer(Modifier.height(4.dp))
                return@forEachIndexed
            }

            // Voice attachment card
            VOICE_RE.matchEntire(trimmed)?.let { match ->
                val label = match.groupValues[1].ifBlank { "Voice Note" }
                val fileName = match.groupValues[2]
                val isPlaying = playingFile == fileName
                VoiceCard(
                    label = label,
                    fileName = fileName,
                    exists = File(mediaDir, fileName).exists(),
                    isPlaying = isPlaying,
                    progress = if (isPlaying) playProgress else 0f,
                    timeText = if (isPlaying) {
                        "${VoiceEngine.formatDuration(playPosMs.toLong())} / ${VoiceEngine.formatDuration(playDurMs.toLong())}"
                    } else fileName.substringBeforeLast('.'),
                    onToggle = { voiceEngine.togglePlayback(fileName) },
                    onSeek = { voiceEngine.seekPlayback(fileName, it) }
                )
                return@forEachIndexed
            }

            // Sketch image card
            SKETCH_RE.matchEntire(trimmed)?.let { match ->
                val fileName = match.groupValues[2]
                val file = remember(fileName) { File(mediaDir, fileName) }
                val bitmap = remember(fileName, file.lastModified()) {
                    if (file.exists()) BitmapFactory.decodeFile(file.absolutePath)?.asImageBitmap() else null
                }
                if (bitmap != null) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color(0xFF0B111E))
                            .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(12.dp))
                            .padding(6.dp)
                    ) {
                        Image(
                            bitmap = bitmap,
                            contentDescription = match.groupValues[1],
                            contentScale = ContentScale.FillWidth,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                        )
                    }
                }
                return@forEachIndexed
            }

            // Interactive checkbox
            CHECKBOX_RE.matchEntire(rawLine)?.let { match ->
                val checked = match.groupValues[1].equals("x", ignoreCase = true)
                val body = match.groupValues[2]
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { onToggleCheckbox(idx) }
                        .padding(vertical = 3.dp, horizontal = 2.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = if (checked) Icons.Rounded.CheckBox else Icons.Rounded.CheckBoxOutlineBlank,
                        contentDescription = null,
                        tint = if (checked) Color(0xFF38BDF8) else Color(0xFF94A3B8),
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(Modifier.width(8.dp))
                    InlineRichText(
                        text = body,
                        baseStyle = TextStyle(
                            color = if (checked) Color(0xFF94A3B8) else Color(0xFFE2E8F0),
                            fontSize = 15.sp,
                            lineHeight = 22.sp,
                            textDecoration = if (checked) TextDecoration.LineThrough else TextDecoration.None
                        ),
                        onWikiClick = onWikiClick,
                        onTagClick = onTagClick
                    )
                }
                return@forEachIndexed
            }

            // Headings
            when {
                trimmed.startsWith("### ") -> {
                    InlineRichText(
                        text = trimmed.removePrefix("### "),
                        baseStyle = TextStyle(color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, lineHeight = 24.sp),
                        onWikiClick = onWikiClick,
                        onTagClick = onTagClick
                    )
                }
                trimmed.startsWith("## ") -> {
                    InlineRichText(
                        text = trimmed.removePrefix("## "),
                        baseStyle = TextStyle(color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, lineHeight = 26.sp),
                        onWikiClick = onWikiClick,
                        onTagClick = onTagClick
                    )
                }
                trimmed.startsWith("# ") -> {
                    InlineRichText(
                        text = trimmed.removePrefix("# "),
                        baseStyle = TextStyle(color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold, lineHeight = 30.sp),
                        onWikiClick = onWikiClick,
                        onTagClick = onTagClick
                    )
                }
                trimmed.startsWith("> ") -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Color(0x1638BDF8), RoundedCornerShape(8.dp))
                            .border(1.dp, Color(0x2838BDF8), RoundedCornerShape(8.dp))
                            .padding(horizontal = 12.dp, vertical = 8.dp)
                    ) {
                        InlineRichText(
                            text = trimmed.removePrefix("> "),
                            baseStyle = TextStyle(
                                color = Color(0xFFCBD5E1),
                                fontSize = 14.5.sp,
                                fontStyle = FontStyle.Italic,
                                lineHeight = 21.sp
                            ),
                            onWikiClick = onWikiClick,
                            onTagClick = onTagClick
                        )
                    }
                }
                trimmed.startsWith("- ") || trimmed.startsWith("* ") -> {
                    Row(modifier = Modifier.fillMaxWidth().padding(start = 6.dp)) {
                        Text("•", color = Color(0xFF38BDF8), fontSize = 16.sp, modifier = Modifier.padding(end = 8.dp))
                        InlineRichText(
                            text = trimmed.drop(2),
                            baseStyle = TextStyle(color = Color(0xFFE2E8F0), fontSize = 15.sp, lineHeight = 22.sp),
                            onWikiClick = onWikiClick,
                            onTagClick = onTagClick
                        )
                    }
                }
                else -> {
                    InlineRichText(
                        text = rawLine,
                        baseStyle = TextStyle(color = Color(0xFFE2E8F0), fontSize = 15.sp, lineHeight = 22.sp),
                        onWikiClick = onWikiClick,
                        onTagClick = onTagClick
                    )
                }
            }
        }
    }
}

@Composable
private fun InlineRichText(
    text: String,
    baseStyle: TextStyle,
    onWikiClick: (String) -> Unit,
    onTagClick: (String) -> Unit
) {
    val annotated = remember(text) { buildInlineAnnotated(text) }
    ClickableText(
        text = annotated,
        style = baseStyle,
        onClick = { offset ->
            annotated.getStringAnnotations(tag = "WIKI", start = offset, end = offset).firstOrNull()?.let {
                onWikiClick(it.item)
                return@ClickableText
            }
            annotated.getStringAnnotations(tag = "TAG", start = offset, end = offset).firstOrNull()?.let {
                onTagClick(it.item)
            }
        }
    )
}

private fun buildInlineAnnotated(text: String): AnnotatedString = buildAnnotatedString {
    var cursor = 0
    for (match in INLINE_TOKEN_RE.findAll(text)) {
        if (match.range.first > cursor) {
            append(text.substring(cursor, match.range.first))
        }
        val token = match.value
        when {
            token.startsWith("**") && token.endsWith("**") -> {
                pushStyle(SpanStyle(fontWeight = FontWeight.Bold, color = Color.White))
                append(token.removeSurrounding("**"))
                pop()
            }
            token.startsWith("*") && token.endsWith("*") -> {
                pushStyle(SpanStyle(fontStyle = FontStyle.Italic))
                append(token.removeSurrounding("*"))
                pop()
            }
            token.startsWith("`") && token.endsWith("`") -> {
                pushStyle(SpanStyle(background = Color(0x2894A3B8), color = Color(0xFF7DD3FC)))
                append(" ${token.removeSurrounding("`")} ")
                pop()
            }
            token.startsWith("[[") && token.endsWith("]]") -> {
                val target = token.removeSurrounding("[[", "]]")
                pushStringAnnotation(tag = "WIKI", annotation = target)
                pushStyle(SpanStyle(color = Color(0xFF38BDF8), fontWeight = FontWeight.Medium))
                append(target)
                pop()
                pop()
            }
            else -> {
                val leadSpace = if (token.startsWith(" ")) " " else ""
                val tag = token.trim()
                append(leadSpace)
                pushStringAnnotation(tag = "TAG", annotation = tag)
                pushStyle(SpanStyle(color = Color(0xFFC084FC), fontWeight = FontWeight.Medium))
                append(tag)
                pop()
                pop()
            }
        }
        cursor = match.range.last + 1
    }
    if (cursor < text.length) append(text.substring(cursor))
}

@Composable
private fun VoiceCard(
    label: String,
    fileName: String,
    exists: Boolean,
    isPlaying: Boolean,
    progress: Float,
    timeText: String,
    onToggle: () -> Unit,
    onSeek: (Float) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Color(0xFF0E1729))
            .border(1.dp, if (isPlaying) Color(0xFF38BDF8) else Color(0x2EFFFFFF), RoundedCornerShape(14.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(if (exists) Color(0xFF38BDF8).copy(alpha = 0.22f) else Color(0x22FFFFFF))
                .clickable(enabled = exists) { onToggle() },
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                contentDescription = label,
                tint = if (exists) Color(0xFF7DD3FC) else Color(0xFF64748B)
            )
        }
        Spacer(Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.GraphicEq, contentDescription = null, tint = Color(0xFF38BDF8), modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(5.dp))
                Text(label, color = Color.White, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
            }
            if (isPlaying) {
                Slider(
                    value = progress,
                    onValueChange = onSeek,
                    colors = SliderDefaults.colors(
                        thumbColor = Color(0xFF38BDF8),
                        activeTrackColor = Color(0xFF38BDF8),
                        inactiveTrackColor = Color(0x33FFFFFF)
                    ),
                    modifier = Modifier.height(22.dp)
                )
            }
            Text(
                if (exists) timeText else "$fileName (missing)",
                color = Color(0xFF94A3B8),
                fontSize = 11.sp
            )
        }
    }
}
