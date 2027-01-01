const tau = Math.PI * 2;

export function layoutPositions(type, nodes, links, aspect) {
  const count = nodes.length;
  const result = new Map();
  if (count === 1) return result.set(nodes[0].id,{x:0,y:0,z:0});
  const byDegree = [...nodes].sort((a,b) => b.connectionsCount - a.connectionsCount);
  const stretch = Math.max(.6,Math.min(1.75,aspect));

  if (type === 'tree') {
    // Use graph breadth, preserving stable ordering for disconnected notes.
    const neighbors = new Map(nodes.map(n => [n.id,[]]));
    for (const edge of links) {
      neighbors.get(edge.fromId).push(edge.toId);
      neighbors.get(edge.toId).push(edge.fromId);
    }
    const levels = [];
    const seen = new Set();
    for (const root of byDegree) {
      if (seen.has(root.id)) continue;
      let row = [root.id];
      seen.add(root.id);
      let depth = 0;
      while (row.length) {
        const next = [];
        (levels[depth] ??= []).push(...row);
        for (const id of row) for (const n of neighbors.get(id)) {
          if (seen.has(n)) continue;
          seen.add(n);
          next.push(n);
        }
        row = next;
        depth++;
      }
    }
    const maxWidth = Math.max(3, Math.ceil(Math.sqrt(count*stretch*1.6)));
    let layer = 0;
    for (const level of levels) {
      for (let i=0; i<level.length; i+=maxWidth) {
        const row = level.slice(i,i+maxWidth);
        row.forEach((id,j) => result.set(id,{
          x:(j-(row.length-1)*.5)*183, y:-layer*138, z:Math.cos(layer*.86)*64
        }));
        layer++;
      }
    }
  } else if (type === 'clusters') {
    result.set(byDegree[0].id,{x:0,y:0,z:0});
    let n = 1;
    for (let ring = 1; n < count; ring++) {
      const size = Math.min(count-n,ring*7);
      for (let j = 0; j < size; j++) {
        const phi = tau*j/size + ring*.44;
        result.set(byDegree[n++].id,{
          x: Math.cos(phi)*ring*187*stretch, y:Math.sin(phi)*ring*171, z:Math.cos(2*phi)*ring*95
        });
      }
    }
  } else {
    const radius = 116*Math.sqrt(count);
    nodes.forEach((node,i) => {
      const t = (i+.5)/count;
      const z = 1-2*t;
      const phi = i * 2.39996323;
      const r = radius*Math.sqrt(1-z*z);
      result.set(node.id, {
        x: r*Math.cos(phi)*Math.sqrt(stretch), y:r*Math.sin(phi), z:z*radius*.7
      });
    });
    if (type === 'force') relax(result, links);
  }
  return result;
}

// Local repulsion over a zero-GC typed-array spatial hash, plus springs on
// real connections. Only nearby cells interact, keeping layout bounded on large maps.
function relax(positions, links) {
  const cell = 220;
  const cellSq = cell * cell;
  const points = Array.from(positions.values());
  const n = points.length;
  const idIndex = new Map();
  let idx = 0;
  const px = new Float64Array(n), py = new Float64Array(n), pz = new Float64Array(n);
  for (const [id, pt] of positions) {
    idIndex.set(id, idx);
    px[idx] = pt.x; py[idx] = pt.y; pz[idx] = pt.z;
    idx++;
  }
  const edgeCount = links.length;
  const edgeA = new Int32Array(edgeCount), edgeB = new Int32Array(edgeCount);
  for (let e = 0; e < edgeCount; e++) {
    edgeA[e] = idIndex.get(links[e].fromId);
    edgeB[e] = idIndex.get(links[e].toId);
  }
  let tableSize = 64;
  while (tableSize < n * 4) tableSize <<= 1;
  const mask = tableSize - 1;
  const head = new Int32Array(tableSize);
  const next = new Int32Array(n);
  const cellX = new Int32Array(n), cellY = new Int32Array(n), cellZ = new Int32Array(n);
  const passes = Math.min(56, Math.max(8, Math.ceil(18000 / n)));
  for (let i = 0; i < passes; i++) {
    head.fill(-1);
    const decay = 1 - i / passes;
    for (let p = 0; p < n; p++) {
      const ppx = px[p], ppy = py[p], ppz = pz[p];
      const x = Math.floor(ppx / cell), y = Math.floor(ppy / cell), z = Math.floor(ppz / cell);
      for (let a = -1; a <= 1; a++) {
        const cx = x + a;
        const hx = Math.imul(cx, 73856093);
        for (let b = -1; b <= 1; b++) {
          const cy = y + b;
          const hxy = hx ^ Math.imul(cy, 19349663);
          for (let c = -1; c <= 1; c++) {
            const cz = z + c;
            const h = (hxy ^ Math.imul(cz, 83492791)) & mask;
            for (let q = head[h]; q !== -1; q = next[q]) {
              if (cellX[q] !== cx || cellY[q] !== cy || cellZ[q] !== cz) continue;
              const dx = px[p] - px[q], dy = py[p] - py[q], dz = pz[p] - pz[q];
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 > cellSq) continue;
              const dist = Math.sqrt(d2);
              const f = (cell - dist) / (dist > 1 ? dist : 1) * .18 * decay;
              const fx = dx * f, fy = dy * f, fz = dz * f;
              px[p] += fx; py[p] += fy; pz[p] += fz;
              px[q] -= fx; py[q] -= fy; pz[q] -= fz;
            }
          }
        }
      }
      const h0 = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
      cellX[p] = x; cellY[p] = y; cellZ[p] = z;
      next[p] = head[h0];
      head[h0] = p;
    }
    for (let e = 0; e < edgeCount; e++) {
      const p = edgeA[e], q = edgeB[e];
      const dx = px[p] - px[q], dy = py[p] - py[q], dz = pz[p] - pz[q];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const f = (dist - 158) / (dist > 1 ? dist : 1) * .065 * decay;
      const fx = dx * f, fy = dy * f, fz = dz * f;
      px[p] -= fx; py[p] -= fy; pz[p] -= fz;
      px[q] += fx; py[q] += fy; pz[q] += fz;
    }
  }
  for (let i = 0; i < n; i++) {
    points[i].x = px[i]; points[i].y = py[i]; points[i].z = pz[i];
  }
}

