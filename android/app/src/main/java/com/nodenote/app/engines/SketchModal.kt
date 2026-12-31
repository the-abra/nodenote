package com.nodenote.app.engines

import android.graphics.Bitmap
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Paint as AndroidPaint
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Undo
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.nodenote.app.kernel.I18n
import java.io.File
import java.io.FileOutputStream

private data class SketchStroke(val points: List<Offset>, val color: Color, val width: Float)

@Composable
fun SketchModal(
    mediaDir: File,
    lang: String,
    onSaved: (fileName: String) -> Unit,
    onDismiss: () -> Unit
) {
    val strokes = remember { mutableStateListOf<SketchStroke>() }
    var activePoints by remember { mutableStateOf<List<Offset>>(emptyList()) }
    var activeColor by remember { mutableStateOf(Color.White) }
    var canvasSize by remember { mutableStateOf(IntSize(800, 600)) }
    var drawTick by remember { mutableIntStateOf(0) }

    val palette = listOf(
        Color.White,
        Color(0xFF38BDF8),
        Color(0xFF4ADE80),
        Color(0xFFF87171),
        Color(0xFFC084FC),
        Color(0xFFFBBF24)
    )

    fun saveAndDismiss() {
        if (strokes.isEmpty()) {
            onDismiss()
            return
        }
        val w = canvasSize.width.coerceAtLeast(320)
        val h = canvasSize.height.coerceAtLeast(320)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = AndroidCanvas(bmp)
        c.drawColor(0xFF0A101D.toInt())
        val paint = AndroidPaint(AndroidPaint.ANTI_ALIAS_FLAG).apply {
            style = AndroidPaint.Style.STROKE
            strokeCap = AndroidPaint.Cap.ROUND
            strokeJoin = AndroidPaint.Join.ROUND
        }
        for (stroke in strokes) {
            if (stroke.points.size < 2) continue
            paint.color = stroke.color.toArgb()
            paint.strokeWidth = stroke.width
            val p = android.graphics.Path()
            p.moveTo(stroke.points.first().x, stroke.points.first().y)
            for (i in 1 until stroke.points.size) {
                p.lineTo(stroke.points[i].x, stroke.points[i].y)
            }
            c.drawPath(p, paint)
        }
        mediaDir.mkdirs()
        val fileName = "sketch_${System.currentTimeMillis()}.png"
        val outFile = File(mediaDir, fileName)
        FileOutputStream(outFile).use { bmp.compress(Bitmap.CompressFormat.PNG, 92, it) }
        bmp.recycle()
        onSaved(fileName)
    }

    Dialog(
        onDismissRequest = { saveAndDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xFF050912))
                .padding(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = { onDismiss() }) {
                    Icon(Icons.Rounded.Close, contentDescription = null, tint = Color.White)
                }
                Text(
                    I18n.t("sketch.title", lang),
                    color = Color.White,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f)
                )
                IconButton(
                    enabled = strokes.isNotEmpty(),
                    onClick = { if (strokes.isNotEmpty()) strokes.removeLast() }
                ) {
                    Icon(Icons.Rounded.Undo, contentDescription = I18n.t("sketch.undo", lang), tint = Color(0xFFCBD5E1))
                }
                IconButton(
                    enabled = strokes.isNotEmpty(),
                    onClick = { strokes.clear() }
                ) {
                    Icon(Icons.Rounded.DeleteOutline, contentDescription = I18n.t("sketch.clear", lang), tint = Color(0xFFCBD5E1))
                }
            }

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color(0xFF0A101D))
                    .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(16.dp))
                    .onSizeChanged { canvasSize = it }
            ) {
                Canvas(
                    modifier = Modifier
                        .fillMaxSize()
                        .pointerInput(activeColor) {
                            detectDragGestures(
                                onDragStart = { start ->
                                    activePoints = listOf(start)
                                    drawTick++
                                },
                                onDrag = { change, _ ->
                                    change.consume()
                                    activePoints = activePoints + change.position
                                    drawTick++
                                },
                                onDragEnd = {
                                    if (activePoints.size >= 2) {
                                        strokes.add(SketchStroke(activePoints, activeColor, 6f))
                                    }
                                    activePoints = emptyList()
                                    drawTick++
                                },
                                onDragCancel = {
                                    activePoints = emptyList()
                                    drawTick++
                                }
                            )
                        }
                ) {
                    // Consume tick so Compose invalidates cleanly during drag
                    val ignored = drawTick
                    if (ignored >= 0) {
                        for (s in strokes) {
                            drawStrokePath(s.points, s.color, s.width)
                        }
                        if (activePoints.size >= 2) {
                            drawStrokePath(activePoints, activeColor, 6f)
                        }
                    }
                }
            }

            Spacer(Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    palette.forEach { c ->
                        Box(
                            modifier = Modifier
                                .size(30.dp)
                                .clip(CircleShape)
                                .background(c)
                                .border(
                                    width = if (activeColor == c) 3.dp else 1.dp,
                                    color = if (activeColor == c) Color(0xFF38BDF8) else Color(0x55FFFFFF),
                                    shape = CircleShape
                                )
                                .clickable { activeColor = c }
                        )
                    }
                }
                Spacer(Modifier.width(8.dp))
                Button(
                    onClick = { saveAndDismiss() },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF38BDF8),
                        contentColor = Color(0xFF03060B)
                    )
                ) {
                    Text(I18n.t("sketch.save", lang), fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawStrokePath(
    points: List<Offset>,
    color: Color,
    width: Float
) {
    if (points.size < 2) return
    val path = Path().apply {
        moveTo(points.first().x, points.first().y)
        for (i in 1 until points.size) lineTo(points[i].x, points[i].y)
    }
    drawPath(path, color = color, style = Stroke(width = width, cap = StrokeCap.Round, join = StrokeJoin.Round))
}
