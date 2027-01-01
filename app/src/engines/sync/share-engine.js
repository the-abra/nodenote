import { encryptJson, decryptJson, generateNoteKey, unwrapNoteKey, wrapNoteKey } from '../../kernel/crypto.js';
import { uid } from '../../kernel/atlas.js';
import { t } from '../../kernel/i18n.js';
import { prepareMedia } from './media-transfer.js';

const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;

// Encrypts/decrypts shared notes with per-note keys wrapped via ECDH P-256.
// Each collaborator keeps their own position, color, glyph and connections locally.
export async function resolveSharedKey(engine, sharedNote) {
  if (engine.sharedKeys.has(sharedNote.id)) return engine.sharedKeys.get(sharedNote.id);
  const wrapped = sharedNote.wrapped_key ?? engine.meta.sharedCache[sharedNote.id]?.wrappedKey;
  if (!wrapped) return null;
  const key = await unwrapNoteKey(wrapped, engine.privateKey);
  engine.sharedKeys.set(sharedNote.id, key);
  return key;
}

export async function buildDirtySharedUpdates(engine, graph) {
  const updates = [];
  for (const sid of engine.meta.dirtySharedIds) {
    const key = await resolveSharedKey(engine, { id: sid });
    const node = graph.nodes.find(n => n.sharedId === sid);
    if (!key || !node) continue;
    const encrypted = await encryptJson(key, {
      title: node.title ?? '',
      content: node.content ?? ''
    });
    updates.push({ id: sid, base_version: engine.meta.sharedCache[sid]?.version ?? 0, payload: encrypted });
  }
  return updates;
}

export async function applyIncomingSharedNotes(engine, incoming, targetGraph, pending, localGraph) {
  let updatedCount = 0;
  const localShared = new Map();
  if (localGraph !== targetGraph) {
    for (const n of localGraph.nodes) if (n.sharedId) localShared.set(n.sharedId, n);
  }
  const nodesByShared = new Map();
  for (const n of targetGraph.nodes) if (n.sharedId) nodesByShared.set(n.sharedId, n);

  for (const sn of incoming) {
    try {
      const cached = engine.meta.sharedCache[sn.id];
      const noteKey = await resolveSharedKey(engine, sn);
      if (sn.unchanged === true && cached) {
        if (sn.wrapped_key) cached.wrappedKey = sn.wrapped_key;
        const nextMembers = sn.members ?? cached.members ?? [];
        const membersChanged = JSON.stringify(cached.members ?? []) !== JSON.stringify(nextMembers);
        cached.owner = sn.owner_username ?? cached.owner;
        cached.members = nextMembers;
        const existing = nodesByShared.get(sn.id);
        if (existing) {
          // The personal vault can contain an older snapshot of an unchanged
          // shared note. Keep the last accepted text, including any removals.
          const local = localShared.get(sn.id);
          if (local) {
            existing.title = local.title;
            existing.content = local.content;
            existing.updatedAt = Math.max(local.updatedAt, existing.updatedAt || 0);
          }
          existing.sharedOwner = cached.owner;
          existing.sharedMembers = nextMembers;
        }
        if (membersChanged) updatedCount++;
        continue;
      }
      if (!noteKey || !sn.payload) continue;
      const payload = await decryptJson(noteKey, sn.payload);
      if (!payload) continue;

      const timestamp = Number(sn.updated_at ?? payload.updatedAt ?? Date.now());
      engine.meta.sharedCache[sn.id] = {
        version: Number(sn.version ?? 0),
        owner: sn.owner_username,
        members: sn.members ?? [],
        wrappedKey: sn.wrapped_key ?? cached?.wrappedKey
      };

      const existing = nodesByShared.get(sn.id);
      if (existing) {
        // A stale shared write may have been rejected. Only a newer server
        // revision should supersede a still-pending local edit.
        if (pending.has(sn.id) && Number(existing.updatedAt) >= timestamp) continue;
        pending.delete(sn.id);
        const changed = existing.title !== payload.title || existing.content !== payload.content ||
          JSON.stringify(existing.sharedMembers) !== JSON.stringify(sn.members);
        existing.title = payload.title ?? existing.title;
        existing.content = payload.content ?? existing.content;
        existing.sharedOwner = sn.owner_username;
        existing.sharedMembers = sn.members ?? [];
        existing.updatedAt = timestamp;
        if (changed) updatedCount++;
      } else {
        const angle = Math.random() * Math.PI * 2;
        targetGraph.nodes.push({
          id: uid('shared'),
          title: payload.title ?? t('note.untitled'),
          content: payload.content ?? '',
          color: 'blue',
          isBookmarked: false,
          status: 'in_progress',
          baseRadius: 31,
          position: { x: Math.cos(angle) * 260, y: Math.sin(angle) * 180, z: 0 },
          glyph: 'users',
          updatedAt: timestamp,
          sharedId: sn.id,
          sharedOwner: sn.owner_username,
          sharedMembers: sn.members ?? []
        });
        updatedCount++;
      }
    } catch { /* Skip unreadable shared note without halting sync. */ }
  }
  return updatedCount;
}

export async function shareNodeWithUser(engine, nodeId, collaboratorUsername) {
  if (!engine.isLoggedIn || !engine.isUnlocked) throw new Error(t('editor.shareLoginFirst'));
  if (engine.workspace.space !== 'personal') throw new Error(t('editor.sharePersonalOnly'));
  const node = engine.notes.nodes.get(nodeId);
  if (!node) throw new Error(t('editor.wikiNotFound'));

  const target = String(collaboratorUsername ?? '').trim().toLowerCase();
  if (!USERNAME_RE.test(target)) throw new Error(t('sync.errInvalidUsername'));
  if (target === engine.session.username) throw new Error(t('editor.shareSelf'));

  const lookup = await engine.client.post('lookup_user', { username: target }, engine.session.token);
  const recipient = lookup.user;

  let sharedId = node.sharedId;
  let noteKey = sharedId ? await resolveSharedKey(engine, { id: sharedId }) : null;
  if (sharedId && !noteKey) throw new Error(t('sync.shareConflict'));
  if (!sharedId) {
    sharedId = uid('sn');
    noteKey = await generateNoteKey();
    engine.sharedKeys.set(sharedId, noteKey);
  }

  const wrappedSelf = await wrapNoteKey(noteKey, engine.privateKey, engine.session.publicKey, engine.session.publicKey);
  const wrappedPeer = await wrapNoteKey(noteKey, engine.privateKey, recipient.public_key, engine.session.publicKey);
  const snapshot = { title: node.title ?? '', content: node.content ?? '' };
  const body = {
    shared_id: sharedId,
    base_version: engine.meta.sharedCache[sharedId]?.version ?? 0,
    recipient_id: recipient.id,
    owner_wrapped_key: wrappedSelf,
    recipient_wrapped_key: wrappedPeer,
    payload: await encryptJson(noteKey, snapshot)
  };
  const prepared = await prepareMedia(engine, { nodes: [{ sharedId, ...snapshot }] }, body);
  const res = await engine.client.post('share_note', body, engine.session.token);
  if (engine.notes.nodes.get(nodeId) !== node) return [];
  engine.meta.media = { ...engine.meta.media, ...res.media_state };
  const members = res.members ?? [engine.session.username, recipient.username];
  const glyph = node.glyph === 'note' ? 'users' : node.glyph;
  engine.meta.sharedCache[sharedId] = {
    version: Number(res.version ?? 1),
    owner: res.owner_username ?? engine.session.username,
    members,
    wrappedKey: wrappedSelf
  };
  engine.notes.updateNodeProperties(nodeId, {
    sharedId, sharedOwner: res.owner_username ?? engine.session.username, sharedMembers: members, glyph
  });
  if (prepared.deferred.size || node.title !== snapshot.title || node.content !== snapshot.content ||
      (prepared.refs.size && !res.media_state)) engine.markDirty(sharedId);
  engine.persistMeta();
  engine.notify(t('editor.shareSuccess', { user: recipient.username }));
  return members;
}

export async function unshareNodeUser(engine, nodeId, targetUsername) {
  if (!engine.isLoggedIn || !engine.isUnlocked) throw new Error(t('editor.shareLoginFirst'));
  const node = engine.notes.nodes.get(nodeId);
  if (!node?.sharedId) return;
  const res = await engine.client.post('unshare_note', {
    shared_id: node.sharedId, username: targetUsername
  }, engine.session.token);
  if (targetUsername === engine.session.username) {
    delete engine.meta.sharedCache[node.sharedId];
    engine.sharedKeys.delete(node.sharedId);
    delete node.sharedId;
    delete node.sharedOwner;
    delete node.sharedMembers;
    engine.notes.updateNodeProperties(nodeId, { title: node.title });
  } else {
    const members = res.members ?? [];
    node.sharedMembers = members;
    if (engine.meta.sharedCache[node.sharedId]) engine.meta.sharedCache[node.sharedId].members = members;
    engine.notes.updateNodeProperties(nodeId, { sharedMembers: members });
  }
  engine.persistMeta();
  engine.notify(t('editor.unshareDone'));
}
