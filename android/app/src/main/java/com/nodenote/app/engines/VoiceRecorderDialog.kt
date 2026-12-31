package com.nodenote.app.engines

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.nodenote.app.kernel.I18n
import java.io.File

@Composable
fun VoiceRecorderDialog(
    voiceEngine: VoiceEngine,
    lang: String,
    initialBitrateKbps: Int,
    onBitrateChange: (Int) -> Unit,
    onInsert: (file: File, durationSec: Int, bitrateKbps: Int) -> Unit,
    onDismiss: () -> Unit
) {
    val isRecording by voiceEngine.isRecording.collectAsState()
    val elapsedMs by voiceEngine.elapsedMs.collectAsState()
    val amplitude by voiceEngine.amplitude.collectAsState()
    var bitrate by remember { mutableStateOf(initialBitrateKbps) }
    var recordedFile by remember { mutableStateOf<File?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            if (voiceEngine.isRecording.value) voiceEngine.cancelRecording()
        }
    }

    Dialog(onDismissRequest = {
        voiceEngine.cancelRecording()
        onDismiss()
    }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(22.dp))
                .background(Color(0xFF0C1220))
                .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(22.dp))
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                I18n.t("voice.title", lang),
                color = Color.White,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold
            )
            Spacer(Modifier.height(4.dp))
            Text(
                I18n.t("voice.quality", lang),
                color = Color(0xFF94A3B8),
                fontSize = 12.sp
            )

            Spacer(Modifier.height(14.dp))
            // Bitrate selector: 32k / 40k / 48k
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(32, 40, 48).forEach { kbps ->
                    val selected = bitrate == kbps
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) Color(0x3338BDF8) else Color(0x14FFFFFF))
                            .border(
                                1.dp,
                                if (selected) Color(0xFF38BDF8) else Color(0x22FFFFFF),
                                RoundedCornerShape(10.dp)
                            )
                            .clickable(enabled = !isRecording) {
                                bitrate = kbps
                                onBitrateChange(kbps)
                            }
                            .padding(horizontal = 14.dp, vertical = 7.dp)
                    ) {
                        Text(
                            "${kbps}k",
                            color = if (selected) Color(0xFF7DD3FC) else Color(0xFFCBD5E1),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium
                        )
                    }
                }
            }

            Spacer(Modifier.height(18.dp))
            Text(
                VoiceEngine.formatDuration(elapsedMs),
                color = if (isRecording) Color(0xFFF87171) else Color.White,
                fontSize = 28.sp,
                fontWeight = FontWeight.Bold
            )

            Spacer(Modifier.height(10.dp))
            // Live amplitude meter
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(10.dp)
                    .clip(RoundedCornerShape(5.dp))
                    .background(Color(0x1FFFFFFF))
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(if (isRecording) amplitude.coerceIn(0.06f, 1f) else 0f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(5.dp))
                        .background(Color(0xFF38BDF8))
                )
            }

            Spacer(Modifier.height(20.dp))
            Box(
                modifier = Modifier
                    .size(64.dp)
                    .clip(CircleShape)
                    .background(if (isRecording) Color(0xFFEF4444) else Color(0xFF38BDF8))
                    .clickable {
                        if (isRecording) {
                            recordedFile = voiceEngine.stopRecording()
                        } else {
                            recordedFile = null
                            voiceEngine.startRecording(bitrate)
                        }
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (isRecording) Icons.Rounded.Stop else Icons.Rounded.Mic,
                    contentDescription = I18n.t(if (isRecording) "voice.stop" else "voice.record", lang),
                    tint = Color(0xFF03060B),
                    modifier = Modifier.size(30.dp)
                )
            }

            Spacer(Modifier.height(16.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End
            ) {
                TextButton(onClick = {
                    voiceEngine.cancelRecording()
                    onDismiss()
                }) {
                    Text(I18n.t("voice.discard", lang), color = Color(0xFF94A3B8))
                }
                Spacer(Modifier.width(8.dp))
                Button(
                    enabled = !isRecording && recordedFile != null,
                    onClick = {
                        val file = recordedFile ?: return@Button
                        val sec = ((elapsedMs + 500L) / 1000L).toInt().coerceAtLeast(1)
                        onInsert(file, sec, bitrate)
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF38BDF8),
                        contentColor = Color(0xFF03060B)
                    )
                ) {
                    Text(I18n.t("voice.insert", lang), fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
