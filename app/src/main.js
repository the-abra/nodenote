import { Scene3DManager } from './engines/render/scene-engine.js';
import { NodeEngine } from './engines/graph/node-engine.js';
import { ConstellationManager } from './engines/graph/link-engine.js';
import { EditorEngine } from './engines/markdown/editor-engine.js';
import { SearchEngine } from './engines/ui/search-engine.js';
import { ExportEngine } from './engines/io/export-engine.js';
import { MinimapController } from './engines/render/minimap-engine.js';
import { CosmicAudioManager } from './engines/audio/sound-engine.js';
import { TourEngine } from './engines/ui/tour-engine.js';
import { MediaPlayerController } from './engines/audio/media-engine.js';
import { SyncEngine } from './engines/sync/sync-engine.js';
import { AuthModal } from './engines/ui/auth-modal.js';
import { populateColorSwatches, renderAnalytics, renderIndexList } from './engines/ui/panel-engine.js';
import { Workspace, keys, write, preferences } from './kernel/workspace.js';
import { icon, initIcons } from './kernel/icons.js';
import { colors } from './kernel/atlas.js';
import { $, ask, notify } from './kernel/dom.js';
import { onLangChange, setLang, t } from './kernel/i18n.js';
import { applyPerfClass, bindVisualViewport } from './kernel/perf.js';

applyPerfClass();
bindVisualViewport();
initIcons();
const prefs = preferences();
setLang(prefs.lang, false);

const scene = new Scene3DManager(prefs);
const audio = new CosmicAudioManager(prefs);
const changed = (debounce, sharedId, skipSync) => workspace.changed(debounce, sharedId, skipSync);
const notes = new NodeEngine(scene, changed, audio, notify);
const links = new ConstellationManager(scene, notes, changed);
scene.nodeManager = notes;
notes.constellationManager = links;
scene.minimap = new MinimapController(notes, scene);
window.nodeManager = notes;
window.constellationManager = links;
window.mediaPlayer = new MediaPlayerController(notify);

const workspace = new Workspace(notes, refresh);
const files = new ExportEngine(notes, links, workspace, notify, ask);
notes.exportImportManager = files;
const editor = new EditorEngine(notes, links, workspace, notify);
notes.markdownModal = editor;
const search = new SearchEngine(notes, scene, editor);
const guide = new TourEngine();
let authModal;
const syncEngine = new SyncEngine(workspace, notes, notify, ask, status => authModal?.updateHeaderChip(status));
authModal = new AuthModal(syncEngine, notify);
editor.syncEngine = syncEngine;
workspace.onSyncDirty = sharedId => syncEngine.markDirty(sharedId);
window.syncEngine = syncEngine;

let currentPanel = null, anchor = null, indexMode = 'all', contextId = null, undoTimer;
populateColorSwatches();
applyPrefs();
workspace.start();
authModal.updateHeaderChip(syncEngine.getStatus());

onLangChange(() => {
  populateColorSwatches();
  workspace.updateSpaceLabel();
  if (editor.activeNodeId) { editor.updateDocStats(); editor.renderRelationships(); editor.renderSharing(); }
  if (guide.active) guide.show();
  authModal.updateHeaderChip(syncEngine.getStatus());
  updateFullscreenButton();
  refresh();
});

function refresh() {
  $('empty-universe').classList.toggle('hidden', Boolean(notes.nodes.size));
  $('header-node-count').textContent = String(notes.nodes.size);
  $('header-link-count').textContent = String(links.connections.size);
  document.querySelector('#layout-panel [data-action="undoLayout"]').disabled = !notes.undo;
  if (!notes.undo) $('undo-layout').classList.add('hidden');
  if (currentPanel?.id === 'index-panel') renderIndexList(notes, indexMode);
}

function applyPrefs() {
  scene.sky.select(prefs.sky);
  document.body.classList.toggle('still', !prefs.motion);
  $('minimap-wrapper').hidden = !prefs.radar;
  for (const el of document.querySelectorAll('[data-pref]')) el.checked = prefs[el.dataset.pref];
  for (const el of document.querySelectorAll('button[data-sky]')) el.setAttribute('aria-pressed', String(el.dataset.sky === prefs.sky));
  scene.invalidate();
}

function closePanel(restore = false) {
  if (!currentPanel) return;
  currentPanel.classList.add('hidden');
  anchor?.setAttribute('aria-expanded', 'false');
  if (restore) anchor?.focus({ preventScroll: true });
  if (contextId) notes.selectNode(editor.activeNodeId);
  currentPanel = anchor = contextId = null;
}

function showPanel(id, trigger) {
  if (currentPanel?.id === id && anchor === trigger) return closePanel();
  closePanel();
  guide.finish();
  search.hideResults();
  notes.setHover(null);
  if (id !== 'node-context-menu') editor.close();
  currentPanel = $(id);
  anchor = trigger;
  anchor?.setAttribute('aria-expanded', 'true');
  currentPanel.classList.remove('hidden');
  if (id === 'index-panel') {
    indexMode = trigger?.hasAttribute('data-pins') ? 'pinned' : 'all';
    renderIndexList(notes, indexMode);
  }
  if (trigger?.matches(':focus-visible')) currentPanel.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
}

async function removeNote(id) {
  const node = notes.nodes.get(id);
  if (!node || !await ask(t('note.deleteConfirmTitle'), t('note.deleteConfirmBody', { title: node.title || t('note.untitled') }), t('note.deleteConfirmBtn'), true, t('app.cancel'))) return;
  notes.deleteNode(id);
  notify(t('note.deleted'));
}

notes.removeNote = removeNote;
notes.newNote = position => {
  closePanel(); guide.finish(); editor.close(); links.cancelConnecting(); notes.clearTagFilter();
  editor.open(notes.createNode({ position }).id, true);
};
const toggleBookmark = id => { const n = notes.nodes.get(id); if (n) notes.updateNodeProperties(id, { isBookmarked: !n.isBookmarked }); };

notes.openContextMenu = (id, x, y) => {
  const node = notes.nodes.get(id);
  if (!node) return;
  closePanel(); showPanel('node-context-menu'); contextId = id; notes.selectNode(id);
  $('context-title').textContent = node.title || t('note.untitled');
  $('ctx-bookmark').querySelector('span').textContent = t(node.isBookmarked ? 'ctx.unbookmark' : 'ctx.bookmark');
  $('ctx-bookmark').setAttribute('aria-pressed', String(node.isBookmarked));
  currentPanel.style.setProperty('--node-color', colors[node.color].light);
  for (const el of $('context-colors').children) el.setAttribute('aria-pressed', String(el.dataset.color === node.color));
  const { offsetWidth: w, offsetHeight: h } = currentPanel;
  currentPanel.style.left = Math.max(10, Math.min(x + 6, innerWidth - w - 10)) + 'px';
  currentPanel.style.top = Math.max(10, Math.min(y + 6, innerHeight - h - 10)) + 'px';
};

function handleContext(cmd) {
  const id = contextId;
  closePanel();
  if (cmd === 'open') editor.open(id);
  if (cmd === 'share') editor.open(id, false, 'settings');
  if (cmd === 'connect') { editor.close(); links.startConnecting(id); }
  if (cmd === 'focus') notes.focusNode(id);
  if (cmd === 'bookmark') toggleBookmark(id);
  if (cmd === 'delete') removeNote(id);
}

const connect = () => { if (links.isConnectingMode) links.cancelConnecting(); else { const id = editor.activeNodeId; editor.close(); links.startConnecting(id); } };
const switchSpace = space => { editor.close(); links.cancelConnecting(); workspace.open(space); };
const focusMode = () => { search.hideResults(); const on = document.body.classList.toggle('focus-mode'); document.querySelector('.exit-focus').classList.toggle('hidden', !on); };

const actions = {
  home: () => { editor.close(); notes.selectNode(null); scene.home(); },
  zoomIn: () => scene.zoom(.78), zoomOut: () => scene.zoom(1 / .78),
  closePanel, focusMode, connect, account: () => authModal.open(),
  clearFilter: () => notes.clearTagFilter(), create: () => notes.newNote(),
  search: () => {
    if (document.body.classList.contains('focus-mode')) focusMode();
    search.open();
  }, closeSearch: () => search.hideResults(),
  cancelConnect: () => links.cancelConnecting(),
  undoLayout: () => { $('undo-layout').classList.add('hidden'); notes.undoLayout(); },
  personal: () => switchSpace('personal'), sample: () => switchSpace('sample'),
  resetSample: async () => { if (await ask(t('space.resetConfirmTitle'), t('space.resetConfirmBody'), t('space.resetConfirmBtn'), true, t('app.cancel'))) workspace.open('sample', true); },
  clear: async () => {
    if (!notes.nodes.size) return notify(t('menu.alreadyEmpty'));
    if (await ask(t('menu.clearConfirmTitle'), t('menu.clearConfirmBody', { nodes: notes.nodes.size, links: links.connections.size }), t('menu.clearConfirmBtn'), true, t('app.cancel'))) {
      editor.close(); notes.clearAll(); scene.home(); notify(t('menu.cleared'));
    }
  },
  guide: () => guide.start(), shortcuts: () => $('shortcuts-modal').showModal(),
  analytics: () => renderAnalytics(notes, links), import: () => $('json-file-input').click(),
  md: () => files.exportMarkdownBundle(), json: () => files.exportJSON(), html: () => files.exportStandaloneHTML(),
  fullscreen: async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { notify(t('app.fullscreenBlocked')); }
  }
};

function updateFullscreenButton() {
  const on = Boolean(document.fullscreenElement);
  $('fullscreen').innerHTML = icon(on ? 'collapse' : 'expand');
  $('fullscreen').title = t(on ? 'app.exitFullscreen' : 'app.fullscreen');
  $('fullscreen').setAttribute('aria-label', $('fullscreen').title);
}
$('fullscreen').hidden = !document.fullscreenEnabled;
document.addEventListener('fullscreenchange', updateFullscreenButton);

for (const trigger of document.querySelectorAll('[data-panel]')) {
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', trigger.dataset.panel);
}

document.addEventListener('pointerdown', e => {
  if (currentPanel && !currentPanel.contains(e.target) && !anchor?.contains(e.target)) closePanel();
  if (!e.target.closest('.search-input-wrapper')) search.hideResults();
}, true);

document.addEventListener('click', e => {
  const btn = e.target.closest('button');
  if (e.target.matches('dialog') || btn?.hasAttribute('data-dismiss')) return e.target.closest('dialog')?.close();
  if (!btn) return;
  const data = btn.dataset;
  if (data.panel) return showPanel(data.panel, btn);
  if (data.lang) { prefs.lang = setLang(data.lang); write(keys.prefs, JSON.stringify(prefs)); return; }
  if (data.action) { closePanel(); actions[data.action]?.(); }
  else if (data.list) { indexMode = data.list; renderIndexList(notes, indexMode); }
  else if (data.open) { closePanel(); search.selectAndOpenNode(data.open); }
  else if (data.tag && btn.closest('#index-panel')) { closePanel(); notes.filterByTag(data.tag); }
  else if (data.layout) {
    closePanel(); if (!notes.nodes.size) return notify(t('layout.needNote'));
    notes.autoOrganizeConstellation(data.layout); $('undo-layout').classList.remove('hidden');
    clearTimeout(undoTimer); undoTimer = setTimeout(() => $('undo-layout').classList.add('hidden'), 5000);
  } else if (data.sky) { prefs.sky = data.sky; applyPrefs(); write(keys.prefs, JSON.stringify(prefs)); }
  else if (data.context) handleContext(data.context);
  else if (data.color) { notes.updateNodeProperties(contextId || editor.activeNodeId, { color: data.color }); closePanel(); }
});

document.addEventListener('change', e => {
  const pref = e.target.dataset.pref;
  if (!pref) return;
  prefs[pref] = e.target.checked;
  if (pref === 'spin' && prefs.spin) prefs.motion = true;
  if (pref === 'motion' && !prefs.motion) prefs.spin = false;
  applyPrefs(); write(keys.prefs, JSON.stringify(prefs));
});

window.addEventListener('keydown', e => {
  if (e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]')) return;
  const key = e.key.toLowerCase();
  if (key === 'escape') {
    if (search.isOpen) search.hideResults(); else if (currentPanel) closePanel(true); else if (guide.active) guide.finish();
    else if (editor.activeNodeId && editor.mode === 'edit') editor.setMode('preview');
    else if (editor.activeNodeId) editor.close(); else if (links.isConnectingMode) links.cancelConnecting();
    else if (document.body.classList.contains('focus-mode')) focusMode(); else if (notes.activeFilterTag) notes.clearTagFilter();
    else notes.selectNode(null);
    return;
  }
  if ((e.metaKey || e.ctrlKey) && key === 'k') { e.preventDefault(); closePanel(); if (document.body.classList.contains('focus-mode')) focusMode(); search.open(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.matches('input,textarea,[contenteditable]')) return;
  const ctx = { enter: 'open', c: 'connect', f: 'focus', b: 'bookmark', delete: 'delete' };
  if (contextId && key === 'enter' && currentPanel.contains(e.target)) return;
  if (contextId && Object.hasOwn(ctx, key)) { e.preventDefault(); handleContext(ctx[key]); return; }
  if (contextId && key.startsWith('arrow')) {
    const choices = [...currentPanel.querySelectorAll('button')];
    choices[(choices.indexOf(document.activeElement) + choices.length + (key === 'arrowdown' || key === 'arrowright' ? 1 : -1)) % choices.length].focus({ preventScroll: true });
    return e.preventDefault();
  }
  if (guide.active) return;
  const id = e.target.closest('.node-wrapper')?.dataset.id || notes.hoverId || notes.selectedNodeId;
  if (id && (key === 'f' || key === 'b' || key === 'c' || key === 'delete') && !editor.activeNodeId) {
    if (key === 'f') notes.focusNode(id); if (key === 'b') toggleBookmark(id);
    if (key === 'c') links.isConnectingMode ? links.pick(id) : links.startConnecting(id);
    if (key === 'delete') removeNote(id);
    return;
  }
  const shortcuts = { n: actions.create, c: connect, h: focusMode, '?': actions.shortcuts, '0': actions.home, '+': actions.zoomIn, '=': actions.zoomIn, '-': actions.zoomOut, '/': actions.search, o: () => showPanel('layout-panel', $('btn-auto-organize')) };
  if (Object.hasOwn(shortcuts, key)) { e.preventDefault(); if (key !== 'o') closePanel(); shortcuts[key](); }
});

if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => console.warn(t('storage.swUnavailable')));
  });
}
