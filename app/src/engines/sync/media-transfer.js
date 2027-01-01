import { t } from '../../kernel/i18n.js';
import { mediaHandle, openPart, PART_BYTES, sealPart } from '../../kernel/media-crypto.js';
import {
  legacyMedia, mediaInventory, mediaKeys, readMedia, readPartial, savePartial, storeMedia, validBlob
} from '../../kernel/storage.js';

const REQUEST_BYTES = 4 * 1024 * 1024 - 16384; // Reserve room for the auth envelope.
const complete = state => state && state[0] === state[1];

async function references(engine, nodes) {
  const groups = new Map();
  for (const node of nodes) {
    const scope = node.sharedId || '';
    for (const id of mediaKeys(node.content || '')) {
      if (!groups.has(scope)) groups.set(scope, new Set());
      groups.get(scope).add(id);
    }
  }
  const refs = new Map();
  for (const [scope, ids] of groups) {
    const name = scope ? 'shared/' + scope : 'vault/' + engine.session.userId;
    const key = scope ? engine.sharedKeys.get(scope) : engine.masterKey;
    for (const local of ids) refs.set(await mediaHandle(name, local), { local, key, scope });
  }
  return refs;
}

async function inventory(refs) {
  const known = {};
  if (!refs.size) return known;
  const keys = await mediaInventory();
  for (const [id, { local }] of refs) {
    if (keys.has(local) || legacyMedia(local)) known[id] = -1;
    else if (keys.has('partial:' + local)) {
      const partial = await readPartial(local);
      if (partial?.id === id) known[id] = partial.next;
    }
  }
  return known;
}

// Attach a complete reference list to the same versioned write as the
// encrypted text. Only unacknowledged binary chunks consume request space.
export async function prepareMedia(engine, graph, request) {
  const refs = await references(engine, graph.nodes);
  const known = await inventory(refs);
  const writes = new Map();
  if (request.shared_id) writes.set(request.shared_id, request);
  else {
    // A hidden or locally removed shared note may still exist for its
    // collaborators. Skip its bytes so they cannot block wanted downloads.
    for (const id of Object.keys(engine.meta.media ?? {})) if (!refs.has(id)) known[id] = -1;
    request.known_media = known;
    if (request.vault.payload) writes.set('', request.vault);
    for (const update of request.shared_updates) writes.set(update.id, update);
  }
  for (const target of writes.values()) target.media = { keep: [], put: [] };
  for (const [id, { scope }] of refs) writes.get(scope)?.media.keep.push(id);

  let budget = REQUEST_BYTES - new TextEncoder().encode(JSON.stringify(request)).length;
  if (budget < 0) throw new Error(t('sync.tooLarge'));
  const deferred = new Set();
  let uploaded = 0;
  for (const [id, { key, local, scope }] of refs) {
    const target = writes.get(scope);
    const state = engine.meta.media?.[id];
    if (!target || !key || known[id] !== -1 || complete(state)) continue;
    const blob = await readMedia(local);
    if (!blob) continue;
    const count = Math.ceil(blob.size / PART_BYTES);
    if (count > 65535) throw new Error(t('sync.tooLarge'));
    for (let index = state?.[1] ?? 0; index < count; index++) {
      const cost = Math.ceil(Math.min(PART_BYTES, blob.size - index * PART_BYTES) * 4 / 3) + 640;
      if (cost > budget) {
        if (!uploaded) throw new Error(t('sync.tooLarge'));
        deferred.add(scope);
        break;
      }
      target.media.put.push(await sealPart(key, id, blob, index, count));
      budget -= cost;
      uploaded++;
    }
  }
  return { refs, deferred, required: Boolean(refs.size || Object.keys(engine.meta.media || {}).length) };
}

async function receive(local, key, parts, stillCurrent) {
  const { id, count } = parts[0];
  const prefix = parts[0].index > 0 ? await readPartial(local) : null;
  const blocks = [];
  let next = 0;
  if (prefix?.id === id && prefix.count === count) {
    blocks.push(prefix.blob);
    next = prefix.next;
  }
  for (const part of parts) {
    if (part.index !== next || part.count !== count) throw new Error(t('storage.invalidMedia'));
    const blob = await openPart(key, part);
    if (!validBlob(local, blob) || (blocks.length && blob.type !== blocks[0].type)) {
      throw new Error(t('storage.invalidMedia'));
    }
    blocks.push(blob);
    next++;
  }
  if (!stillCurrent()) return false;
  const blob = new Blob(blocks, { type: blocks[0].type });
  if (next === count) await storeMedia(local, blob, Boolean(prefix));
  else await savePartial(local, { id, next, count, blob });
  return next === count;
}

// Ignore chunks no longer referenced by the accepted document. This also
// prevents an unrelated response from overwriting an existing local file.
export async function acceptMedia(engine, graph, result, prepared, stillCurrent) {
  const refs = await references(engine, graph.nodes);
  if (!result?.state && (prepared.required || refs.size)) throw new Error(t('sync.mediaUpgrade'));
  const state = result?.state ?? {};
  const known = await inventory(refs);
  const incoming = new Map();
  const pending = new Set();
  let received = 0, missing = 0;
  for (const part of result?.chunks ?? []) {
    const ref = refs.get(part.id);
    if (!ref?.key || known[part.id] === -1) continue;
    if (!incoming.has(part.id)) incoming.set(part.id, []);
    incoming.get(part.id).push(part);
  }
  for (const [id, parts] of incoming) {
    const { local, key } = refs.get(id);
    if (await receive(local, key, parts, stillCurrent)) {
      known[id] = -1;
      received++;
    }
  }
  let pulling = false, waiting = false;
  const retries = engine.meta.waitForUpload || 0;
  for (const [id, { scope, key }] of refs) {
    if (known[id] === -1) {
      if (complete(state[id])) continue;
      // A collaborator must not silently publish an arbitrary private
      // attachment referenced in a newly received shared Markdown string.
      if (!scope || prepared.deferred.has(scope) || engine.meta.dirtySharedIds.includes(scope)) pending.add(scope);
    } else if (complete(state[id])) {
      pulling = true;
      if (!key && scope) pending.add(scope);
    } else if (state[id] && retries < 2) {
      // The source device has only uploaded part of this file. Allow two
      // regular follow-up batches but never poll a disconnected peer forever.
      waiting = true;
    } else missing++;
  }
  return { state, pending, pulling: pulling || waiting, received, missing, waitForUpload: waiting ? retries + 1 : 0 };
}

