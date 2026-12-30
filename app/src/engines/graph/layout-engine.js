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

// Local repulsion over a spatial grid, plus springs on real connections.
// Only nearby cells interact, keeping layout work bounded on large maps.
function relax(positions, links) {
  const cell = 220;
  const key = (x,y,z) => (x*16384+y)*16384+z;
  const points = Array.from(positions.values());
  const n = points.length;
  const passes = Math.min(56,Math.max(8,Math.ceil(18000/n)));
  const edges = links.map(l => [positions.get(l.fromId), positions.get(l.toId)]);
  for (let i=0; i<passes; i++) {
    const grid = new Map();
    const decay = 1-i/passes;
    for (const p of points) {
      const x = Math.floor(p.x/cell), y = Math.floor(p.y/cell), z = Math.floor(p.z/cell);
      for (let a=-1; a<=1; a++) for (let b=-1; b<=1; b++) for (let c=-1; c<=1; c++) {
        const nearby = grid.get(key(x+a,y+b,z+c));
        if (!nearby) continue;
        for (const q of nearby) {
          const dx=p.x-q.x,dy=p.y-q.y,dz=p.z-q.z;
          const distance = Math.hypot(dx,dy,dz);
          if (distance > cell) continue;
          const f = (cell-distance)/Math.max(1,distance)*.18*decay;
          p.x += dx*f; p.y += dy*f; p.z += dz*f;
          q.x -= dx*f; q.y -= dy*f; q.z -= dz*f;
        }
      }
      const k = key(x,y,z);
      if (!grid.has(k)) grid.set(k,[]);
      grid.get(k).push(p);
    }
    for (const [p,q] of edges) {
      const dx=p.x-q.x,dy=p.y-q.y,dz=p.z-q.z;
      const dist = Math.hypot(dx,dy,dz);
      const f = (dist-158)/Math.max(1,dist)*.065*decay;
      p.x -= dx*f; p.y -= dy*f; p.z -= dz*f;
      q.x += dx*f; q.y += dy*f; q.z += dz*f;
    }
  }
}

