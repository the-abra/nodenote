import { loadSpace, mediaJournal, saveSpace } from './note-db.js';
import { graphMediaKeys, isMediaKey, removeImage } from './storage.js';

export const keys = {
  personal: '3d_mind_universe_markdown_state',
  sample: 'nodenote.example.v1',
  space: 'nodenote.space',
  prefs: 'nodenote.preferences'
};

export function read(key) {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

export function write(key, value) {
  try { localStorage.setItem(key, value); return true; }
  catch { return false; }
}

const journal = 'nodenote.media.removed';

function readJournal() {
  try { return new Set(JSON.parse(read(journal) || '[]').filter(isMediaKey)); }
  catch { return new Set(); }
}

function updateJournal(add, remove = []) {
  const pending = readJournal();
  for (const id of add) pending.add(id);
  for (const id of remove) pending.delete(id);
  if (pending.size) write(journal, JSON.stringify([...pending]));
  else try { localStorage.removeItem(journal); } catch { /* IndexedDB journal still applies. */ }
}

const LOCAL_SOFT_LIMIT = 2_000_000;

export class WorkspaceStore {
  constructor(workspace) {
    this.workspace = workspace;
    this.writing = new Map();
    this.oversized = new Set();
    this.generation = 0;
    this.discarded = readJournal();
    this.ready = mediaJournal().then(ids => {
      for (const id of ids) if (isMediaKey(id)) this.discarded.add(id);
      return this.clean();
    });
  }

  immediate(key) {
    return this.writing.get(key)?.raw ?? read(key);
  }

  async load(key) {
    return this.immediate(key) ?? await loadSpace(key);
  }

  save(key, graph, before) {
    const raw = JSON.stringify(graph);
    const next = graphMediaKeys(graph);
    const removed = [...before].filter(id => !next.has(id));
    if (removed.length) updateJournal(removed);
    for (const id of removed) this.discarded.add(id);
    const previous = read(key);
    let local = false;
    if (raw.length <= LOCAL_SOFT_LIMIT && (!this.oversized.has(key) || raw.length < LOCAL_SOFT_LIMIT * 0.75)) {
      local = write(key, raw);
      if (local) this.oversized.delete(key);
      else this.oversized.add(key);
    } else {
      this.oversized.add(key);
    }
    const entry = { raw, local, next };
    this.writing.set(key, entry);
    this.generation++;
    entry.done = saveSpace(key, raw, removed).then(mirror => {
      if (this.writing.get(key) === entry) {
        this.writing.delete(key);
        // A quota failure must not leave a smaller, stale local copy taking
        // precedence over the new durable IndexedDB version on next load.
        if (!local && mirror && read(key) === previous) {
          try { localStorage.removeItem(key); } catch { /* unavailable */ }
        }
      }
      const saved = local || mirror;
      if (saved) void this.clean();
      return saved;
    });
    return entry;
  }

  async clean() {
    const busy = () => this.workspace.pending || this.writing.size;
    if (busy() || !this.discarded.size) return;
    const generation = this.generation;
    const candidates = [...this.discarded];
    const spaces = [keys.personal, keys.sample];
    const mirrors = await Promise.all(spaces.map(key => loadSpace(key, true))).catch(() => null);
    if (!mirrors) return;
    if (busy() || generation !== this.generation) return;
    const inUse = new Set(this.workspace.references);
    // localStorage wins on startup. An older mirror can survive an abrupt
    // close between the synchronous save and the asynchronous transaction.
    try {
      for (const [i, space] of spaces.entries()) {
        const raw = localStorage.getItem(space) ?? mirrors[i];
        if (raw) graphMediaKeys(JSON.parse(raw), inUse);
      }
    } catch { return; } // Never collect against a corrupt or inaccessible graph.
    const done = [];
    for (const key of candidates) {
      if (busy() || generation !== this.generation) break;
      if (inUse.has(key) || await removeImage(key)) done.push(key);
    }
    if (!done.length || generation !== this.generation) return;
    for (const key of done) this.discarded.delete(key);
    updateJournal([], done);
    await mediaJournal(done);
  }
}

