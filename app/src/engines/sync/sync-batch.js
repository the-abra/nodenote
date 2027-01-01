import { decryptJson, encryptJson } from '../../kernel/crypto.js';
import { mergeGraphs, parseGraph, sanitizeGraphForSync } from '../../kernel/graph-schema.js';
import { t } from '../../kernel/i18n.js';
import { applyIncomingSharedNotes, buildDirtySharedUpdates } from './share-engine.js';
import { acceptMedia, prepareMedia } from './media-transfer.js';

function takeSnapshot(engine) {
  return {
    session: engine.session,
    masterKey: engine.masterKey,
    privateKey: engine.privateKey,
    sharedKeys: new Map(engine.sharedKeys),
    meta: {
      ...engine.meta,
      dirtySharedIds: [...engine.meta.dirtySharedIds],
      sharedCache: Object.fromEntries(Object.entries(engine.meta.sharedCache).map(([id, note]) => [id, { ...note }]))
    }
  };
}

async function makeRequest(snapshot, graph, push) {
  const { meta, masterKey, sharedKeys } = snapshot;
  const vault = { base_version: meta.vaultVersion || 0 };
  if (push) vault.payload = await encryptJson(masterKey, graph);
  const sharedUpdates = await buildDirtySharedUpdates(snapshot, graph);
  const versions = Object.entries(meta.sharedCache).map(([id, entry]) => [id, Number(entry.version || 0)]);
  const request = {
    vault, shared_updates: sharedUpdates,
    known_vault_version: vault.base_version,
    known_shared_versions: Object.fromEntries(versions),
    want_shared_keys: versions.map(([id]) => id).filter(id => !sharedKeys.has(id))
  };
  const media = await prepareMedia(snapshot, graph, request);
  return { request, media };
}

// Work on a detached revision: an edit or account switch while encryption,
// transport or decryption is in flight must never be acknowledged as saved.
export async function syncBatch(engine, { mergeLocal, replaceIfDeclined }) {
  const empty = { nodes: [], connections: [] };
  const { revision, session } = engine;
  const valid = () => engine.session === session && engine.revision === revision;
  const local = replaceIfDeclined ? empty : mergeLocal ?? await engine.workspace.personalGraph();
  if (!valid()) return null;
  const current = sanitizeGraphForSync(local);
  const snapshot = takeSnapshot(engine);
  const { meta } = snapshot;
  const push = Boolean((meta.dirty && !meta.pullOnly) || mergeLocal);
  const { request, media } = await makeRequest(snapshot, current, push);
  if (!valid()) return null;
  const result = await engine.client.post('sync', request, session.token);
  const vault = result.vault;
  const conflict = Boolean(vault?.conflict);
  if (!vault || !Number.isInteger(vault.version)) throw new Error(t('sync.errNetwork'));
  if (!valid()) {
    if (push && !conflict && engine.session === session) {
      engine.meta.vaultVersion = vault.version;
      engine.persistMeta();
    }
    return null;
  }

  let target = current;
  if (vault.payload) {
    const server = parseGraph(JSON.stringify(await decryptJson(snapshot.masterKey, vault.payload)));
    target = conflict || push ? mergeGraphs(current, server) : server;
  }
  const incoming = Array.isArray(result.shared_notes) ? result.shared_notes : [];
  const applied = new Set(result.applied_shared ?? request.shared_updates.map(item => item.id));
  const pending = new Set(meta.dirtySharedIds.filter(id =>
    !applied.has(id) && incoming.some(note => note.id === id) && current.nodes.some(n => n.sharedId === id)));
  const updated = await applyIncomingSharedNotes(snapshot, incoming, target, pending, current);
  if (!valid()) return null;

  const replace = Boolean(vault.payload || updated || replaceIfDeclined);
  if (replace && !await engine.workspace.replacePersonal(target)) throw new Error(t('storage.writeError'));
  if (!valid()) return null;
  const transfer = await acceptMedia(snapshot, target, result.media, media, valid);
  if (!valid()) return null;
  for (const scope of transfer.pending) if (scope) pending.add(scope);
  const willPush = conflict || pending.size > 0 || transfer.pending.has('');
  engine.sharedKeys = snapshot.sharedKeys;
  engine.meta = {
    ...meta, media: transfer.state, waitForUpload: transfer.waitForUpload,
    vaultVersion: vault.version, dirtySharedIds: [...pending],
    dirty: willPush || transfer.pulling, pullOnly: transfer.pulling && !willPush,
    nextSyncAt: 0, lastSyncAt: Date.now()
  };
  engine.persistMeta();
  if (transfer.received && engine.workspace.space === 'personal') engine.notes.markdownModal?.renderPreview();
  return { updated, conflict, missing: transfer.missing };
}

