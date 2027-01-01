import { createExample } from './atlas.js';
import { graphMediaKeys } from './storage.js';
import { parseGraph } from './graph-schema.js';
import { detectBrowserLang, getLang, t } from './i18n.js';
import { keys, read, write, WorkspaceStore } from './workspace-store.js';

export { keys, read, write };

export function preferences() {
  const prefs = {
    labels: true,
    links: true,
    radar: true,
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    spin: false,
    pauseIdle: false,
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
    this.store = new WorkspaceStore(this);
    this.saved = Promise.resolve(true);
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
    const raw = this.store.immediate(keys[space]);
    let data;
    try {
      data = raw && !reset ? parseGraph(raw) : space === 'sample' ? createExample(getLang()) : { nodes: [] };
    } catch {
      this.showWarning(t('storage.readError'));
      if (!this.space) this.manager.load({ nodes: [] });
      return false;
    }
    if (!reset) this.references = graphMediaKeys(data);
    else if (this.space !== space) {
      try { this.references = raw ? graphMediaKeys(parseGraph(raw)) : new Set(); }
      catch { this.references = new Set(); }
    }
    if (this.space) write(keys.space, space);
    this.space = space;
    const loadSeq = ++this.loadSeq;
    const saveSeq = this.saveSeq;
    this.loading = Promise.resolve();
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
      this.loading = this.store.load(keys[space]).then(idbRaw => {
        if (!idbRaw || this.loadSeq !== loadSeq || this.space !== space || this.pending || this.saveSeq !== saveSeq) return;
        try {
          const idbData = parseGraph(idbRaw);
          this.references = graphMediaKeys(idbData);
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
    const raw = this.persist(keys[this.space], {
      nodes: data.nodes, connections: data.connections ?? [], framed: Boolean(data.framed)
    });
    const editor = this.manager.markdownModal;
    if (editor?.activeNodeId && !data.nodes.some(n => n.id === editor.activeNodeId)) editor.close();
    this.manager.load(JSON.parse(raw));
    if (editor?.node) {
      editor.sync(editor.node, editor.node);
      editor.updateDocStats();
      editor.renderRelationships();
      editor.renderPreview();
      this.manager.selectNode(editor.activeNodeId);
      this.manager.sceneManager.focus(editor.node, 0);
    }
    this.refresh();
    if (!skipSync && this.space === 'personal') this.onSyncDirty?.(null);
    return true;
  }

  persist(key, graph, isFlush = false) {
    const seq = ++this.saveSeq;
    const savedSpace = this.space;
    const entry = this.store.save(key, graph, this.references);
    this.references = entry.next;
    const report = ok => {
      if (seq !== this.saveSeq || this.space !== savedSpace) return;
      if (!ok) {
        this.pending = true;
        this.showWarning(t('storage.writeError'));
      } else {
        if (isFlush && this.badge) this.badge.textContent = t('editor.saved');
        this.warning.classList.add('hidden');
        if (!entry.local && read(keys.space) !== savedSpace) write(keys.space, savedSpace);
      }
    };
    this.saved = entry.done;
    if (entry.local) report(true);
    else this.saved.then(report);
    return entry.raw;
  }

  async personalGraph() {
    if (this.space === 'personal') {
      await this.loading;
      if (!this.flush() || !await this.saved) throw new Error(t('storage.writeError'));
      if (this.space === 'personal') return this.current();
    }
    const raw = await this.store.load(keys.personal);
    return raw ? parseGraph(raw) : { nodes: [], connections: [], framed: false };
  }

  async replacePersonal(graph) {
    if (this.space === 'personal') {
      if (!this.replace(graph, true)) return false;
      return this.saved;
    }
    const raw = await this.store.load(keys.personal);
    const before = raw ? graphMediaKeys(parseGraph(raw)) : new Set();
    return this.store.save(keys.personal, graph, before).done;
  }

  changed(debounce = false, sharedId = null, skipSync = false, visual = true) {
    this.pending = true;
    if (visual) {
      this.refresh();
      this.manager.sceneManager.invalidate();
    }
    clearTimeout(this.timer);
    if (debounce) {
      if (this.badge) this.badge.textContent = t('editor.saving');
      this.timer = setTimeout(() => this.flush(), 260);
    } else this.flush();
    if (!skipSync && this.space === 'personal') this.onSyncDirty?.(sharedId, debounce);
  }

  flush() {
    if (!this.pending) return true;
    clearTimeout(this.timer);
    if (!this.space) {
      this.showWarning(t('storage.writeError'));
      return false;
    }
    this.persist(keys[this.space], this.current(), true);
    this.pending = false;
    return true;
  }

  showWarning(text) {
    if (this.badge) this.badge.textContent = t('editor.saveFailed');
    this.warning.textContent = text;
    this.warning.classList.remove('hidden');
  }
}
