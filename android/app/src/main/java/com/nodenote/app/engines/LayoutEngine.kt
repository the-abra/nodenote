package com.nodenote.app.engines

import com.nodenote.app.kernel.GraphLayout
import com.nodenote.app.kernel.NoteConnection
import com.nodenote.app.kernel.NoteNode
import kotlin.math.PI
import kotlin.math.acos
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

object LayoutEngine {
    fun apply(
        layout: GraphLayout,
        nodes: List<NoteNode>,
        connections: List<NoteConnection>
    ): List<NoteNode> {
        if (nodes.isEmpty()) return nodes
        return when (layout) {
            GraphLayout.CONSTELLATION -> nodes
            GraphLayout.SPHERE -> sphere(nodes)
            GraphLayout.ORBIT -> orbit(nodes, connections)
            GraphLayout.TREE -> tree(nodes, connections)
            GraphLayout.NETWORK -> network(nodes, connections)
        }
    }

    private fun sphere(nodes: List<NoteNode>): List<NoteNode> {
        val radius = 290f + (nodes.size * 8f).coerceAtMost(180f)
        val n = nodes.size
        val golden = PI * (3.0 - sqrt(5.0))
        return nodes.mapIndexed { i, node ->
            val y = if (n == 1) 0.0 else 1.0 - (i.toDouble() / (n - 1).toDouble()) * 2.0
            val r = sqrt((1.0 - y * y).coerceAtLeast(0.0))
            val theta = golden * i
            node.copy(
                x = (cos(theta) * r * radius).toFloat(),
                y = (y * radius).toFloat(),
                z = (sin(theta) * r * radius).toFloat()
            )
        }
    }

    private fun orbit(nodes: List<NoteNode>, connections: List<NoteConnection>): List<NoteNode> {
        val degree = degreeMap(nodes, connections)
        val sorted = nodes.sortedByDescending { degree[it.id] ?: 0 }
        val positions = mutableMapOf<String, Triple<Float, Float, Float>>()
        sorted.forEachIndexed { idx, node ->
            if (idx == 0) {
                positions[node.id] = Triple(0f, 0f, 0f)
            } else {
                val ring = ((idx - 1) / 6) + 1
                val indexInRing = (idx - 1) % 6
                val ringCount = minOf(6, sorted.size - 1 - (ring - 1) * 6).coerceAtLeast(1)
                val angle = (2.0 * PI * indexInRing / ringCount) + ring * 0.4
                val r = ring * 185f
                val tilt = if (ring % 2 == 0) 0.35f else -0.25f
                positions[node.id] = Triple(
                    (cos(angle) * r).toFloat(),
                    (sin(angle) * r * tilt).toFloat(),
                    (sin(angle) * r).toFloat()
                )
            }
        }
        return nodes.map { node ->
            val (x, y, z) = positions[node.id] ?: Triple(0f, 0f, 0f)
            node.copy(x = x, y = y, z = z)
        }
    }

    private fun tree(nodes: List<NoteNode>, connections: List<NoteConnection>): List<NoteNode> {
        val adj = adjacency(nodes, connections)
        val degree = degreeMap(nodes, connections)
        val root = nodes.maxByOrNull { degree[it.id] ?: 0 } ?: return nodes

        val levels = mutableMapOf<String, Int>()
        val queue = ArrayDeque<String>()
        levels[root.id] = 0
        queue.add(root.id)
        while (queue.isNotEmpty()) {
            val cur = queue.removeFirst()
            val curLvl = levels[cur] ?: 0
            for (next in adj[cur].orEmpty()) {
                if (!levels.containsKey(next)) {
                    levels[next] = curLvl + 1
                    queue.add(next)
                }
            }
        }
        val maxConnected = levels.values.maxOrNull() ?: 0
        nodes.forEach { if (!levels.containsKey(it.id)) levels[it.id] = maxConnected + 1 }

        val grouped = nodes.groupBy { levels[it.id] ?: 0 }.toSortedMap()
        val totalLevels = grouped.size.coerceAtLeast(1)
        val positions = mutableMapOf<String, Triple<Float, Float, Float>>()
        grouped.entries.forEachIndexed { rowIdx, (_, rowNodes) ->
            val y = -((totalLevels - 1) * 140f) / 2f + rowIdx * 140f
            val count = rowNodes.size
            val span = (count - 1) * 150f
            rowNodes.forEachIndexed { colIdx, node ->
                val x = if (count == 1) 0f else -span / 2f + colIdx * 150f
                val z = sin(colIdx * 0.9 + rowIdx).toFloat() * 55f
                positions[node.id] = Triple(x, y, z)
            }
        }
        return nodes.map { node ->
            val (x, y, z) = positions[node.id] ?: Triple(0f, 0f, 0f)
            node.copy(x = x, y = y, z = z)
        }
    }

    private fun network(nodes: List<NoteNode>, connections: List<NoteConnection>): List<NoteNode> {
        val adj = adjacency(nodes, connections)
        val n = nodes.size
        val pos = Array(n) { i ->
            val phi = acos(1.0 - 2.0 * (i + 0.5) / n)
            val theta = PI * (1.0 + sqrt(5.0)) * i
            floatArrayOf(
                (sin(phi) * cos(theta) * 260).toFloat(),
                (cos(phi) * 220).toFloat(),
                (sin(phi) * sin(theta) * 260).toFloat()
            )
        }
        val idxById = nodes.mapIndexed { i, node -> node.id to i }.toMap()
        val disp = Array(n) { FloatArray(3) }

        repeat(42) {
            for (i in 0 until n) {
                disp[i][0] = 0f; disp[i][1] = 0f; disp[i][2] = 0f
            }
            for (i in 0 until n) {
                for (j in i + 1 until n) {
                    val dx = pos[i][0] - pos[j][0]
                    val dy = pos[i][1] - pos[j][1]
                    val dz = pos[i][2] - pos[j][2]
                    val d = sqrt(dx * dx + dy * dy + dz * dz).coerceAtLeast(12f)
                    val rep = 22000f / (d * d)
                    val fx = dx / d * rep
                    val fy = dy / d * rep
                    val fz = dz / d * rep
                    disp[i][0] += fx; disp[i][1] += fy; disp[i][2] += fz
                    disp[j][0] -= fx; disp[j][1] -= fy; disp[j][2] -= fz
                }
            }
            for (i in 0 until n) {
                val id = nodes[i].id
                for (peerId in adj[id].orEmpty()) {
                    val j = idxById[peerId] ?: continue
                    if (j <= i) continue
                    val dx = pos[i][0] - pos[j][0]
                    val dy = pos[i][1] - pos[j][1]
                    val dz = pos[i][2] - pos[j][2]
                    val d = sqrt(dx * dx + dy * dy + dz * dz).coerceAtLeast(1f)
                    val attr = (d - 165f) * 0.08f
                    val fx = dx / d * attr
                    val fy = dy / d * attr
                    val fz = dz / d * attr
                    disp[i][0] -= fx; disp[i][1] -= fy; disp[i][2] -= fz
                    disp[j][0] += fx; disp[j][1] += fy; disp[j][2] += fz
                }
            }
            for (i in 0 until n) {
                pos[i][0] = (pos[i][0] + disp[i][0].coerceIn(-38f, 38f)) * 0.985f
                pos[i][1] = (pos[i][1] + disp[i][1].coerceIn(-38f, 38f)) * 0.985f
                pos[i][2] = (pos[i][2] + disp[i][2].coerceIn(-38f, 38f)) * 0.985f
            }
        }

        return nodes.mapIndexed { i, node ->
            node.copy(x = pos[i][0], y = pos[i][1], z = pos[i][2])
        }
    }

    private fun degreeMap(nodes: List<NoteNode>, connections: List<NoteConnection>): Map<String, Int> {
        val map = nodes.associate { it.id to 0 }.toMutableMap()
        connections.forEach { c ->
            map[c.fromId] = (map[c.fromId] ?: 0) + 1
            map[c.toId] = (map[c.toId] ?: 0) + 1
        }
        return map
    }

    private fun adjacency(nodes: List<NoteNode>, connections: List<NoteConnection>): Map<String, Set<String>> {
        val map = nodes.associate { it.id to mutableSetOf<String>() }
        connections.forEach { c ->
            map[c.fromId]?.add(c.toId)
            map[c.toId]?.add(c.fromId)
        }
        return map
    }
}
