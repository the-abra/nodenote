import { uid } from './atlas.js';
import { t } from './i18n.js';

// Validate before replacing the visible graph. Normalize legacy numeric IDs
// so DOM dataset strings, links and in-memory map keys always agree.
export function parseGraph(raw) {
  const data = JSON.parse(raw);
  const fail = () => { throw new Error(t('storage.invalidGraph')); };
  if (!Array.isArray(data?.nodes) || !Array.isArray(data.connections ?? [])) fail();
  data.connections ??= [];
  data.framed = data.framed === true;
  const ids = new Set();
  for (const n of data.nodes) {
    if (!n || typeof n !== 'object' || Array.isArray(n)) fail();
    if (n.id != null && !['string', 'number'].includes(typeof n.id)) fail();
    n.id = String(n.id ?? uid('node'));
    if (!n.id || ids.has(n.id)) fail();
    ids.add(n.id);
    for (const key of ['title', 'content', 'glyph', 'sharedId', 'sharedOwner']) {
      if (n[key] != null && typeof n[key] !== 'string') fail();
    }
    if (n.position != null && !['x', 'y', 'z'].every(k => Number.isFinite(n.position[k]))) fail();
    if (!Number.isFinite(n.baseRadius) || n.baseRadius <= 0) delete n.baseRadius;
    if (n.updatedAt != null && !Number.isFinite(Number(n.updatedAt))) n.updatedAt = 0;
  }
  for (const c of data.connections) {
    if (!c || c.fromId == null || c.toId == null) fail();
    c.fromId = String(c.fromId);
    c.toId = String(c.toId);
    if (!ids.has(c.fromId) || !ids.has(c.toId) || c.fromId === c.toId) fail();
    if (c.id != null) c.id = String(c.id);
  }
  return data;
}

// Per-node Last-Write-Wins merge preserving non-conflicting notes and links.
export function mergeGraphs(localData, serverData) {
  const nodesMap = new Map();
  for (const n of serverData?.nodes ?? []) {
    if (n?.id) nodesMap.set(String(n.id), { ...n, id: String(n.id) });
  }
  for (const n of localData?.nodes ?? []) {
    if (!n?.id) continue;
    const id = String(n.id);
    const existing = nodesMap.get(id);
    if (!existing) nodesMap.set(id, { ...n, id });
    else if (Number(n.updatedAt ?? 0) >= Number(existing.updatedAt ?? 0)) {
      nodesMap.set(id, { ...existing, ...n, id });
    }
  }
  const seen = new Set();
  const connections = [];
  for (const list of [serverData?.connections ?? [], localData?.connections ?? []]) {
    for (const c of list) {
      if (!c?.fromId || !c?.toId) continue;
      const fromId = String(c.fromId);
      const toId = String(c.toId);
      if (fromId === toId || !nodesMap.has(fromId) || !nodesMap.has(toId)) continue;
      const pair = fromId < toId ? `${fromId}|${toId}` : `${toId}|${fromId}`;
      if (seen.has(pair)) continue;
      seen.add(pair);
      connections.push({ id: c.id ? String(c.id) : uid('conn'), fromId, toId });
    }
  }
  return { nodes: [...nodesMap.values()], connections, framed: false };
}

export function sanitizeGraphForSync(graph) {
  return {
    nodes: (graph.nodes ?? []).map(n => ({
      id: n.id,
      title: n.title ?? '',
      content: n.content ?? '',
      color: n.color ?? 'default',
      isBookmarked: Boolean(n.isBookmarked),
      status: n.status ?? 'in_progress',
      baseRadius: n.baseRadius ?? 31,
      position: n.position ? { x: n.position.x, y: n.position.y, z: n.position.z } : { x: 0, y: 0, z: 0 },
      glyph: n.glyph ?? 'note',
      updatedAt: Number(n.updatedAt ?? Date.now()),
      ...(n.sharedId ? {
        sharedId: n.sharedId,
        sharedOwner: n.sharedOwner ?? '',
        sharedMembers: Array.isArray(n.sharedMembers) ? [...n.sharedMembers] : []
      } : {})
    })),
    connections: (graph.connections ?? []).map(c => ({ id: c.id, fromId: c.fromId, toId: c.toId })),
    framed: Boolean(graph.framed)
  };
}
