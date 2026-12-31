package com.nodenote.app.engines

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.nodenote.app.R
import com.nodenote.app.kernel.NoteConnection
import com.nodenote.app.kernel.NoteNode
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin
import kotlin.random.Random

private data class ProjectedNode(
    val node: NoteNode,
    val sx: Float,
    val sy: Float,
    val depth: Float,
    val radius: Float,
    val scale: Float
)

private data class DustStar(val u: Float, val v: Float, val size: Float, val alpha: Float, val tint: Color)

private class HitState {
    var projected: List<ProjectedNode> = emptyList()
}

@Composable
fun StarfieldCanvas(
    nodes: List<NoteNode>,
    connections: List<NoteConnection>,
    sky: String,
    showLabels: Boolean,
    showLinks: Boolean,
    yaw: Float,
    pitch: Float,
    zoom: Float,
    connectSourceId: String?,
    highlightNodeId: String?,
    onOrbit: (dYaw: Float, dPitch: Float, dZoom: Float) -> Unit,
    onNodeTap: (NoteNode) -> Unit,
    onNodeLongPress: (NoteNode) -> Unit,
    modifier: Modifier = Modifier
) {
    val localDensity = LocalDensity.current
    val pxDensity = localDensity.density
    val milkyBitmap = ImageBitmap.imageResource(id = R.drawable.milky_way_2k)
    val hitState = remember { HitState() }

    val dustStars = remember {
        val rng = Random(42019)
        List(110) {
            val tint = when (rng.nextInt(10)) {
                0 -> Color(0xFFBAE6FD)
                1 -> Color(0xFFE9D5FF)
                else -> Color.White
            }
            DustStar(
                u = rng.nextFloat(),
                v = rng.nextFloat(),
                size = 0.7f + rng.nextFloat() * 1.4f,
                alpha = 0.16f + rng.nextFloat() * 0.5f,
                tint = tint
            )
        }
    }

    val labelPaint = remember(localDensity) {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
            textSize = with(localDensity) { 12.dp.toPx() }
            color = android.graphics.Color.argb(232, 241, 245, 249)
            setShadowLayer(with(localDensity) { 4.dp.toPx() }, 0f, with(localDensity) { 1.dp.toPx() }, 0xE603060B.toInt())
        }
    }

    val subLabelPaint = remember(localDensity) {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textSize = with(localDensity) { 12.5.dp.toPx() }
            color = android.graphics.Color.WHITE
            setShadowLayer(with(localDensity) { 6.dp.toPx() }, 0f, with(localDensity) { 1.dp.toPx() }, 0xFF03060B.toInt())
        }
    }

    val currentOnOrbit = rememberUpdatedState(onOrbit)
    val currentOnTap = rememberUpdatedState(onNodeTap)
    val currentOnLongPress = rememberUpdatedState(onNodeLongPress)
    val touchSlopPx = with(localDensity) { 10.dp.toPx() }
    val minHitRadiusPx = with(localDensity) { 26.dp.toPx() }
    val labelOffsetPx = with(localDensity) { 16.dp.toPx() }

    Canvas(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFF03060B))
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    val downPos = down.position
                    val downTime = System.currentTimeMillis()
                    var moved = false
                    var longPressTriggered = false
                    var isMultiTouch = false

                    while (true) {
                        val event = awaitPointerEvent()
                        val pressed = event.changes.filter { it.pressed }
                        if (pressed.isEmpty()) break

                        if (pressed.size >= 2) {
                            isMultiTouch = true
                            moved = true
                            val zoomChange = event.calculateZoom()
                            val panChange = event.calculatePan()
                            if (abs(zoomChange - 1f) > 0.002f || panChange != Offset.Zero) {
                                currentOnOrbit.value(
                                    panChange.x * 0.0045f,
                                    panChange.y * 0.0045f,
                                    zoomChange
                                )
                            }
                            event.changes.forEach { if (it.positionChanged()) it.consume() }
                        } else {
                            val change = pressed.first()
                            val distFromDown = hypot(
                                change.position.x - downPos.x,
                                change.position.y - downPos.y
                            )
                            if (distFromDown > touchSlopPx) moved = true

                            if (!moved && !longPressTriggered && System.currentTimeMillis() - downTime >= 520L) {
                                longPressTriggered = true
                                val hit = findHitNode(hitState.projected, downPos, minHitRadiusPx)
                                if (hit != null) {
                                    currentOnLongPress.value(hit.node)
                                    change.consume()
                                }
                            } else if (moved) {
                                val delta = change.position - change.previousPosition
                                if (delta != Offset.Zero) {
                                    currentOnOrbit.value(delta.x * 0.0052f, delta.y * 0.0048f, 1f)
                                    change.consume()
                                }
                            }
                        }
                    }

                    if (!moved && !isMultiTouch && !longPressTriggered) {
                        val hit = findHitNode(hitState.projected, downPos, minHitRadiusPx)
                        if (hit != null) currentOnTap.value(hit.node)
                    }
                }
            }
    ) {
        val w = size.width
        val h = size.height
        val cx = w * 0.5f
        val cy = h * 0.5f

        // 1. Sky Background (Milky Way parallax or pure Void)
        if (sky == "milky") {
            val scale = (h / milkyBitmap.height.toFloat()).coerceAtLeast(w / milkyBitmap.width.toFloat()) * 1.15f
            val drawW = (milkyBitmap.width * scale).toInt().coerceAtLeast(w.toInt())
            val drawH = (milkyBitmap.height * scale).toInt().coerceAtLeast(h.toInt())
            val yawNorm = (((yaw / (2f * PI.toFloat())) % 1f) + 1f) % 1f
            val offsetX = -(yawNorm * drawW).toInt()
            val offsetY = ((h - drawH) * 0.5f + pitch * 55f).toInt().coerceIn(h.toInt() - drawH, 0)

            drawImage(
                image = milkyBitmap,
                dstOffset = IntOffset(offsetX, offsetY),
                dstSize = IntSize(drawW, drawH),
                alpha = 0.62f
            )
            if (offsetX + drawW < w) {
                drawImage(
                    image = milkyBitmap,
                    dstOffset = IntOffset(offsetX + drawW, offsetY),
                    dstSize = IntSize(drawW, drawH),
                    alpha = 0.62f
                )
            }
            // Subtle dark vignette so stars and labels pop cleanly
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0x2803060B), Color(0x9903060B), Color(0xE603060B)),
                    center = Offset(cx, cy),
                    radius = hypot(w, h) * 0.58f
                ),
                size = Size(w, h)
            )
        } else {
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0xFF0A1224), Color(0xFF03060B)),
                    center = Offset(cx, cy),
                    radius = hypot(w, h) * 0.62f
                ),
                size = Size(w, h)
            )
        }

        // 2. Subtle Parallax Dust Stars
        val starShiftX = (((yaw * 0.16f) % 1f) + 1f) % 1f
        val starShiftY = (((pitch * 0.10f) % 1f) + 1f) % 1f
        for (star in dustStars) {
            val sx = ((star.u - starShiftX + 1f) % 1f) * w
            val sy = ((star.v + starShiftY + 1f) % 1f) * h
            drawCircle(
                color = star.tint.copy(alpha = star.alpha),
                radius = star.size * pxDensity,
                center = Offset(sx, sy)
            )
        }

        // 3. 3D Spherical Camera Projection
        val cosY = cos(yaw)
        val sinY = sin(yaw)
        val cosP = cos(pitch)
        val sinP = sin(pitch)
        val camDist = (980f / zoom.coerceIn(0.45f, 2.8f))
        val focal = (w.coerceAtMost(h) * 1.48f)

        val projectedMap = HashMap<String, ProjectedNode>(nodes.size)
        val projectedList = ArrayList<ProjectedNode>(nodes.size)
        for (node in nodes) {
            // Rotate around Y (yaw)
            val rx = node.x * cosY - node.z * sinY
            val rz1 = node.x * sinY + node.z * cosY
            // Rotate around X (pitch)
            val ry = node.y * cosP - rz1 * sinP
            val rz = node.y * sinP + rz1 * cosP

            val depth = camDist - rz
            if (depth <= 60f) continue
            val pScale = focal / depth
            val sx = cx + rx * pScale
            val sy = cy + ry * pScale
            val radius = (node.baseRadius * 0.56f * pScale).coerceIn(5.5f * pxDensity, 38f * pxDensity)
            val p = ProjectedNode(node, sx, sy, depth, radius, pScale)
            projectedList.add(p)
            projectedMap[node.id] = p
        }

        // Sort back-to-front (painter's algorithm)
        projectedList.sortByDescending { it.depth }
        hitState.projected = projectedList

        // 4. Curved Glowing Filaments
        if (showLinks) {
            for (conn in connections) {
                val a = projectedMap[conn.fromId] ?: continue
                val b = projectedMap[conn.toId] ?: continue
                val isHighlighted = highlightNodeId != null && (conn.fromId == highlightNodeId || conn.toId == highlightNodeId)
                val isConnectSrc = connectSourceId != null && (conn.fromId == connectSourceId || conn.toId == connectSourceId)
                val colorA = Color(a.node.nodeColor.hex)
                val colorB = Color(b.node.nodeColor.hex)
                val midX = (a.sx + b.sx) * 0.5f
                val midY = (a.sy + b.sy) * 0.5f
                val dx = b.sx - a.sx
                val dy = b.sy - a.sy
                val dist = hypot(dx, dy).coerceAtLeast(1f)
                val bend = (dist * 0.08f).coerceAtMost(28f * pxDensity)
                val ctrlX = midX - (dy / dist) * bend
                val ctrlY = midY + (dx / dist) * bend

                val path = Path().apply {
                    moveTo(a.sx, a.sy)
                    quadraticBezierTo(ctrlX, ctrlY, b.sx, b.sy)
                }
                val baseAlpha = when {
                    isHighlighted || isConnectSrc -> 0.58f
                    highlightNodeId != null -> 0.12f
                    else -> 0.25f
                }
                drawPath(
                    path = path,
                    brush = Brush.linearGradient(
                        colors = listOf(colorA.copy(alpha = baseAlpha), colorB.copy(alpha = baseAlpha)),
                        start = Offset(a.sx, a.sy),
                        end = Offset(b.sx, b.sy)
                    ),
                    style = Stroke(width = if (isHighlighted || isConnectSrc) 2.2f * pxDensity else 1.25f * pxDensity, cap = StrokeCap.Round)
                )
            }
        }

        // 5. Radial Star Nodes + Orbiting Arcs + Crisp Canvas Labels
        for (p in projectedList) {
            val baseColor = Color(p.node.nodeColor.hex)
            val isSource = p.node.id == connectSourceId
            val isHighlight = p.node.id == highlightNodeId
            val dim = highlightNodeId != null && !isHighlight && !isSource &&
                connections.none { (it.fromId == highlightNodeId && it.toId == p.node.id) || (it.toId == highlightNodeId && it.fromId == p.node.id) }
            val alphaMul = if (dim) 0.35f else 1f
            val center = Offset(p.sx, p.sy)

            // Outer soft halo
            val haloR = p.radius * 2.25f
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        baseColor.copy(alpha = (if (isHighlight || isSource) 0.52f else 0.30f) * alphaMul),
                        baseColor.copy(alpha = 0.08f * alphaMul),
                        Color.Transparent
                    ),
                    center = center,
                    radius = haloR
                ),
                radius = haloR,
                center = center
            )

            // Crisp orbiting arc
            val arcR = p.radius * 1.28f
            val arcTopLeft = Offset(p.sx - arcR, p.sy - arcR)
            val arcSize = Size(arcR * 2f, arcR * 2f)
            val baseAngle = (p.node.id.hashCode() and 0xFF).toFloat()
            drawArc(
                color = (if (isSource) Color(0xFF38BDF8) else baseColor).copy(alpha = (if (isSource || isHighlight) 0.90f else 0.42f) * alphaMul),
                startAngle = baseAngle,
                sweepAngle = if (isSource) 360f else 125f,
                useCenter = false,
                topLeft = arcTopLeft,
                size = arcSize,
                style = Stroke(width = (if (isSource) 2.2f else 1.15f) * pxDensity, cap = StrokeCap.Round)
            )
            if (p.node.isBookmarked) {
                drawArc(
                    color = Color(0xFFFDE68A).copy(alpha = 0.85f * alphaMul),
                    startAngle = baseAngle + 175f,
                    sweepAngle = 58f,
                    useCenter = false,
                    topLeft = arcTopLeft,
                    size = arcSize,
                    style = Stroke(width = 1.6f * pxDensity, cap = StrokeCap.Round)
                )
            }

            // Inner glowing core
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        Color.White.copy(alpha = 0.96f * alphaMul),
                        baseColor.copy(alpha = 0.86f * alphaMul),
                        baseColor.copy(alpha = 0.15f * alphaMul)
                    ),
                    center = center,
                    radius = p.radius * 0.86f
                ),
                radius = p.radius * 0.72f,
                center = center
            )

            // Shared badge ring dot
            if (!p.node.sharedId.isNullOrBlank()) {
                val bx = p.sx + p.radius * 0.85f
                val by = p.sy - p.radius * 0.85f
                drawCircle(color = Color(0xFF03060B), radius = 4.2f * pxDensity, center = Offset(bx, by))
                drawCircle(color = Color(0xFF38BDF8).copy(alpha = alphaMul), radius = 2.8f * pxDensity, center = Offset(bx, by))
            }

            // Label directly on Canvas (zero DOM/Compose explosion)
            if (showLabels || isHighlight || isSource) {
                val label = p.node.title.ifBlank { "Untitled" }.take(24)
                val paint = if (isHighlight || isSource) subLabelPaint else labelPaint
                paint.alpha = ((if (dim) 95 else 235) * alphaMul).toInt().coerceIn(0, 255)
                if (isSource) {
                    paint.color = Color(0xFF7DD3FC).toArgb()
                } else {
                    paint.color = Color(0xFFF1F5F9).copy(alpha = alphaMul * (if (dim) 0.45f else 0.92f)).toArgb()
                }
                val textY = p.sy + p.radius + labelOffsetPx
                drawContext.canvas.nativeCanvas.drawText(label, p.sx, textY, paint)
            }
        }
    }
}

private fun findHitNode(
    projected: List<ProjectedNode>,
    point: Offset,
    minHitRadiusPx: Float
): ProjectedNode? {
    // Iterate front-to-back (reverse of back-to-front draw order)
    for (i in projected.lastIndex downTo 0) {
        val p = projected[i]
        val hitR = maxOf(p.radius * 1.45f, minHitRadiusPx)
        val dist = hypot(point.x - p.sx, point.y - p.sy)
        if (dist <= hitR) return p
    }
    return null
}
