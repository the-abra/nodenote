import { encryptJson, decryptJson, generateNoteKey, unwrapNoteKey, wrapNoteKey } from '../../kernel/crypto.js';
import { uid } from '../../kernel/atlas.js';
import { t } from '../../kernel/i18n.js';

const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;

// Encrypts/decrypts shared notes with per-note keys wrapped via ECDH P-256.
// Each collaborator keeps their own position, color, glyph and connections locally.
export async function resolveSharedKey(engine, sharedNote) {
  if (engine.sharedKeys.has(sharedNote.id)) return engine.sharedKeys.get(sharedNote.id);
  if (!sharedNote.wrapped_key) return null;
  const key = await unwrapNoteKey(sharedNote.wrapped_key, engine.privateKey);
  engine.sharedKeys.set(sharedNote.id, key);
  return key;
}

export async function buildDirtySharedUpdates(engine, graph) {
  const updates = [];
  for (const sid of engine.meta.dirtySharedIds) {
    const key = engine.sharedKeys.get(sid);
    const node = graph.nodes?.find(n => n.sharedId === sid)
      ?? engine.notes.getAllNodes().find(n => n.sharedId === sid);
    if (!key || !node) continue;
    const encrypted = await encryptJson(key, {
      title: node.title ?? '',
      content: node.content ?? '',
      updatedAt: Number(node.updatedAt ?? Date.now()),
      updatedBy: engine.session.username
    });
    updates.push({ id: sid, base_version: engine.meta.sharedCache[sid]?.version ?? 0, payload: encrypted });
  }
  return updates;
}

export async function applyIncomingSharedNotes(engine, incoming, targetGraph) {
  let updatedCount = 0;
  const nodesByShared = new Map();
  for (const n of targetGraph.nodes) if (n.sharedId) nodesByShared.set(n.sharedId, n);

  for (const sn of incoming) {
    try {
      const cached = engine.meta.sharedCache[sn.id];
      if (sn.unchanged === true && cached) {
        const nextMembers = sn.members ?? cached.members ?? [];
        const membersChanged = JSON.stringify(cached.members ?? []) !== JSON.stringify(nextMembers);
        cached.owner = sn.owner_username ?? cached.owner;
        cached.members = nextMembers;
        const existing = nodesByShared.get(sn.id);
        if (existing) {
          existing.sharedOwner = cached.owner;
          existing.sharedMembers = nextMembers;
        }
        if (membersChanged) updatedCount++;
        continue;
      }
      const noteKey = await resolveSharedKey(engine, sn);
      if (!noteKey || !sn.payload) continue;
      const payload = await decryptJson(noteKey, sn.payload);
      if (!payload) continue;

      const prev = cached;
      engine.meta.sharedCache[sn.id] = {
        version: Number(sn.version ?? 0),
        owner: sn.owner_username,
        members: sn.members ?? [],
        title: payload.title ?? '',
        content: payload.content ?? '',
        updatedAt: Number(payload.updatedAt ?? Date.now()),
        updatedBy: payload.updatedBy ?? sn.owner_username
      };

      const existing = nodesByShared.get(sn.id);
      if (existing) {
        const changed = existing.title !== payload.title || existing.content !== payload.content;
        existing.title = payload.title ?? existing.title;
        existing.content = payload.content ?? existing.content;
        existing.sharedOwner = sn.owner_username;
        existing.sharedMembers = sn.members ?? [];
        existing.updatedAt = Number(payload.updatedAt ?? existing.updatedAt ?? Date.now());
        if (changed || prev?.version !== sn.version) updatedCount++;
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
          updatedAt: Number(payload.updatedAt ?? Date.now()),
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
  let noteKey = sharedId ? engine.sharedKeys.get(sharedId) : null;
  if (!sharedId || !noteKey) {
    sharedId = uid('sn');
    noteKey = await generateNoteKey();
    engine.sharedKeys.set(sharedId, noteKey);
  }

  const wrappedSelf = await wrapNoteKey(noteKey, engine.privateKey, engine.session.publicKey, engine.session.publicKey);
  const wrappedPeer = await wrapNoteKey(noteKey, engine.privateKey, recipient.public_key, engine.session.publicKey);
  const payload = await encryptJson(noteKey, {
    title: node.title ?? '',
    content: node.content ?? '',
    updatedAt: Date.now(),
    updatedBy: engine.session.username
  });

  const res = await engine.client.post('share_note', {
    shared_id: sharedId,
    recipient_id: recipient.id,
    owner_wrapped_key: wrappedSelf,
    recipient_wrapped_key: wrappedPeer,
    payload
  }, engine.session.token);

  const members = res.members ?? [engine.session.username, recipient.username];
  const glyph = node.glyph === 'note' ? 'users' : node.glyph;
  engine.meta.sharedCache[sharedId] = {
    version: Number(res.version ?? 1),
    owner: res.owner_username ?? engine.session.username,
    members,
    title: node.title ?? '',
    content: node.content ?? '',
    updatedAt: Date.now(),
    updatedBy: engine.session.username
  };
  engine.notes.updateNodeProperties(nodeId, {
    sharedId, sharedOwner: res.owner_username ?? engine.session.username, sharedMembers: members, glyph
  });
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
