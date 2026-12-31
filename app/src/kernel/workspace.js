import { createExample } from './atlas.js';
import { mediaKeys, removeImage } from './storage.js';
import { parseGraph } from './graph-schema.js';
import { detectBrowserLang, getLang, t } from './i18n.js';
import { loadSpace, saveSpace } from './note-db.js';

const deferIdle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1000 }) : setTimeout(fn, 0));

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

export function preferences() {
  const prefs = {
    labels: true,
    links: true,
    radar: true,
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    spin: false,
    sounds: false,
    sky: 'milky', // Default background: Milky Way galaxy
    lang: detectBrowserLang()
  };
  try {
    const saved = JSON.parse(read(keys.prefs));
    for (const key in prefs) {
      if (typeof saved?.[key] === 'boolean' && key !== 'sky' && key !== 'lang') prefs[key] = saved[key];
    }
    if (['void', 'milky', 'cirrus'].includes(saved?.sky)) prefs.sky = saved.sky;
    if (['tr', 'en'].includes(saved?.lang)) prefs.lang = saved.lang;
  } catch { /* Invalid preference must not prevent loading notes. */ }
  return prefs;
}

export class Workspace {
  constructor(manager, refresh) {
    this.manager = manager;
    this.refresh = refresh;
    this.badge = document.querySelector('#auto-save-badge');
    this.warning = document.querySelector('.storage-warning');
    this.pending = false;
    this.references = new Set();
    this.discarded = new Set();
    this.saveSeq = 0;
    this.loadSeq = 0;
    this.onSyncDirty = null;
    window.addEventListener('pagehide', () => this.flush());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
  }

  start() {
    const preferred = read(keys.space);
    const personal = read(keys.personal);
    const usePersonal = preferred === 'personal' || (preferred !== 'sample' && personal && !/^\{"nodes":\[\],"connections":\[\]\}$/.test(personal));
    this.open(usePersonal ? 'personal' : 'sample');
  }

  open(space, reset = false) {
    if (!this.flush()) return false;
    const raw = read(keys[space]);
    let data;
    try {
      data = raw && !reset ? parseGraph(raw) : space === 'sample' ? createExample(getLang()) : { nodes: [] };
    } catch {
      this.showWarning(t('storage.readError'));
      if (!this.space) this.manager.load({ nodes: [] });
      return false;
    }
    if (this.space) write(keys.space, space);
    this.space = space;
    const loadSeq = ++this.loadSeq;
    this.references = mediaKeys(raw ?? '');
    this.manager.load(data);
    this.warning.classList.add('hidden');
    this.updateSpaceLabel();
    for (const btn of document.querySelectorAll('[data-space]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.space === space));
    }
    document.querySelector('#reset-sample').hidden = space !== 'sample';
    this.refresh();
    if (reset) this.changed(false, null, true);
    else if (!raw) {
      void loadSpace(keys[space]).then(idbRaw => {
        if (!idbRaw || this.loadSeq !== loadSeq || this.space !== space || this.pending || this.manager.getAllNodes().length > 0) return;
        try {
          const idbData = parseGraph(idbRaw);
          if (!idbData.nodes.length && !idbData.connections?.length && !idbData.framed) return;
          this.references = mediaKeys(idbRaw);
          this.manager.load(idbData);
          this.warning.classList.add('hidden');
          this.refresh();
        } catch { /* Corrupt IndexedDB copy must not disrupt the open space. */ }
      });
    }
    return true;
  }

  updateSpaceLabel() {
    const nameEl = document.querySelector('#space-name');
    if (nameEl) nameEl.textContent = this.space === 'sample' ? t('app.spaceSample') : t('app.spacePersonal');
  }

  current() {
    return {
      nodes: this.manager.getAllNodes(),
      connections: this.manager.constellationManager.getAllConnections(),
      framed: this.manager.framed
    };
  }

  replace(data, skipSync = false) {
    if (!this.space || !this.flush()) return false;
    this.loadSeq++;
    const raw = JSON.stringify({ nodes: data.nodes, connections: data.connections ?? [], framed: Boolean(data.framed) });
    this.persist(keys[this.space], raw, false);
    const references = mediaKeys(raw);
    for (const key of this.references) if (!references.has(key)) this.discarded.add(key);
    this.references = references;
    this.manager.load(JSON.parse(raw));
    this.refresh();
    deferIdle(() => this.cleanMedia());
    if (!skipSync && this.space === 'personal') this.onSyncDirty?.(null);
    return true;
  }

  persist(key, raw, isFlush = false) {
    const seq = ++this.saveSeq;
    const savedSpace = this.space;
    const idbSave = saveSpace(key, raw);
    if (write(key, raw)) {
      if (isFlush) {
        if (this.badge) this.badge.textContent = t('editor.saved');
        this.warning.classList.add('hidden');
      }
      return true;
    }
    // localStorage failed (e.g. ~5 MB quota on huge vaults); rely on IndexedDB fallback.
    void idbSave.then(ok => {
      if (seq !== this.saveSeq) return;
      if (ok) {
        if (this.badge) this.badge.textContent = t('editor.saved');
        this.warning.classList.add('hidden');
      } else {
        if (isFlush && this.space === savedSpace) this.pending = true;
        this.showWarning(t('storage.writeError'));
      }
    });
    return true;
  }

  changed(debounce = false, sharedId = null, skipSync = false) {
    this.pending = true;
    this.refresh();
    this.manager.sceneManager.invalidate();
    clearTimeout(this.timer);
    if (debounce) {
      if (this.badge) this.badge.textContent = t('editor.saving');
      this.timer = setTimeout(() => this.flush(), 260);
    } else this.flush();
    if (!skipSync && this.space === 'personal') this.onSyncDirty?.(sharedId);
  }

  flush() {
    if (!this.pending) return true;
    clearTimeout(this.timer);
    if (!this.space) {
      this.showWarning(t('storage.writeError'));
      return false;
    }
    const raw = JSON.stringify(this.current());
    this.persist(keys[this.space], raw, true);
    const references = mediaKeys(raw);
    for (const key of this.references) if (!references.has(key)) this.discarded.add(key);
    this.references = references;
    this.pending = false;
    if (!this.manager.markdownModal?.activeNodeId) deferIdle(() => this.cleanMedia());
    return true;
  }

  cleanMedia() {
    if (!this.discarded.size || this.pending) return;
    const inUse = mediaKeys((read(keys.personal) ?? '') + (read(keys.sample) ?? ''));
    for (const key of this.references) inUse.add(key);
    for (const key of this.discarded) if (!inUse.has(key)) removeImage(key);
    this.discarded.clear();
  }

  showWarning(text) {
    if (this.badge) this.badge.textContent = t('editor.saveFailed');
    this.warning.textContent = text;
    this.warning.classList.remove('hidden');
  }
}
