import { colors, foldText } from '../../kernel/atlas.js';
import { icon } from '../../kernel/icons.js';
import { t } from '../../kernel/i18n.js';
import { $ } from '../../kernel/dom.js';
import { SketchModal } from './sketch-modal.js';
import { VoiceRecorderModal } from '../audio/voice-recorder.js';
import { renderRelationships, renderSharing } from './note-meta.js';
import { renderMarkdown } from './md-renderer.js';
import { attachImagePromise, attachMediaTools, attachMobileDrawer, attachSurfaceGestures, attachVoiceDictation } from './editor-tools.js';

const heading = text => text.match(/^#{1,6}[ \t]+(.+?)\s*$/m)?.[1].trim();

export class EditorEngine {
  constructor(nodeManager, linkEngine, workspace, notify) {
    this.nodeManager = nodeManager;
    this.constellationManager = linkEngine;
    this.workspace = workspace;
    this.notify = notify;
    this.syncEngine = null;
    this.modalEl = $('markdown-modal');
    this.titleInput = $('modal-node-title');
    this.textarea = $('markdown-textarea');
    this.surface = $('note-surface');
    this.editRegion = $('note-edit-region');
    this.previewOutput = $('markdown-preview-output');
    this.sketchModal = new SketchModal();
    this.voiceModal = new VoiceRecorderModal();
    this.activeNodeId = null;
    this.mode = 'preview';
    this.openTab = 'note';
    this.versions = new WeakMap();
    this.initUI();
    for (const btn of this.modalEl.querySelectorAll('[data-md]')) {
      btn.addEventListener('click', () => this.insert(btn.dataset.md, btn.dataset.end));
    }
    attachMediaTools(this);
    attachVoiceDictation(this);
    attachMobileDrawer(this);
    attachSurfaceGestures(this);
  }

  get node() { return this.nodeManager.nodes.get(this.activeNodeId); }
  attach(keyPromise, name) { return attachImagePromise(this, keyPromise, name); }

  initUI() {
    $('btn-close-modal').addEventListener('click', () => this.close());
    $('btn-voice-record').addEventListener('click', () => this.voiceModal.open(this));
    $('btn-toggle-edit').addEventListener('click', () => {
      if (this.openTab !== 'note') this.tab('note');
      this.setMode(this.mode === 'edit' ? 'preview' : 'edit');
    });
    $('modal-btn-save').addEventListener('click', () => {
      if (!this.workspace.flush()) return;
      if (this.mode === 'edit') this.setMode('preview');
      else this.close();
    });
    $('modal-btn-delete').addEventListener('click', () => this.nodeManager.removeNote(this.activeNodeId));
    $('btn-bookmark-node').addEventListener('click', () => {
      this.nodeManager.updateNodeProperties(this.activeNodeId, { isBookmarked: !this.node.isBookmarked });
    });
    $('modal-btn-connect').addEventListener('click', () => {
      if (this.nodeManager.nodes.size < 2) return this.notify(t('connect.needTwo'));
      const id = this.activeNodeId;
      this.close();
      this.constellationManager.startConnecting(id);
    });
    $('modal-btn-focus-cam').addEventListener('click', () => this.nodeManager.focusNode(this.activeNodeId));
    this.titleInput.addEventListener('input', () => {
      this.autoTitle = !this.titleInput.value;
      this.nodeManager.updateNodeProperties(this.activeNodeId, { title: this.titleInput.value }, true);
    });
    this.titleInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); this.setMode('edit'); }
    });
    this.textarea.addEventListener('input', () => {
      if (!this.node) return;
      const content = this.textarea.value;
      const title = heading(content);
      const patch = { content };
      if (title && this.autoTitle) patch.title = title;
      this.nodeManager.updateNodeProperties(this.activeNodeId, patch, true);
      clearTimeout(this._statsTimer);
      this._statsTimer = setTimeout(() => this.updateDocStats(), 180);
    });

    // Auto-flush and switch back to preview when focus leaves the inline edit region.
    this.editRegion.addEventListener('focusout', e => {
      const nextTarget = e.relatedTarget;
      if (nextTarget === $('btn-toggle-edit') || nextTarget === $('modal-btn-save')) return;
      requestAnimationFrame(() => {
        if (!this.activeNodeId || this.mode !== 'edit' || this.sketchModal.isOpen || this.voiceModal.isOpen || this.dictation) return;
        const active = document.activeElement;
        if (this.editRegion.contains(active) || active === this.titleInput) return;
        if (active === $('btn-toggle-edit') || active === $('modal-btn-save')) return;
        if (active === document.body || !this.modalEl.contains(active) || this.surface.contains(active) || active?.closest?.('.modal-tabs,.editor-head')) {
          this.setMode('preview');
        }
      });
    });

    for (const btn of this.modalEl.querySelectorAll('[data-tab]')) {
      btn.addEventListener('click', () => this.tab(btn.dataset.tab));
    }
    this.initPreviewEvents();
    this.initShareEvents();
    const follow = e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.unlink) {
        this.constellationManager.removeConnection(btn.dataset.unlink);
        this.renderRelationships();
      } else if (btn.dataset.related) this.open(btn.dataset.related);
    };
    $('relationship-inspector').addEventListener('click', follow);
    $('path-list').addEventListener('click', follow);
    this.modalEl.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.workspace.flush();
        if (this.mode === 'edit') this.setMode('preview');
      }
    });
  }

  initPreviewEvents() {
    this.previewOutput.addEventListener('click', e => {
      const tag = e.target.dataset.tag;
      const wiki = e.target.dataset.wiki;
      if (tag) { this.close(); this.nodeManager.filterByTag(tag); }
      else if (wiki) {
        const dest = this.nodeManager.getAllNodes().find(n => foldText(n.title) === foldText(wiki));
        if (dest) this.open(dest.id);
        else this.notify(t('editor.wikiNotFound'));
      } else if (e.target.matches('img')) {
        $('lightbox-img').src = e.target.src;
        $('lightbox-img').alt = e.target.alt;
        $('image-lightbox-overlay').showModal();
      }
    });
    this.previewOutput.addEventListener('change', e => {
      const idx = e.target.dataset.line;
      if (idx == null) return;
      const lines = this.textarea.value.split('\n');
      lines[idx] = lines[idx].replace(/\[[xX ]\]/, e.target.checked ? '[x]' : '[ ]');
      this.textarea.value = lines.join('\n');
      this.textarea.dispatchEvent(new Event('input'));
      this.workspace.flush();
      e.target.closest('li')?.classList.toggle('done', e.target.checked);
    });
  }

  initShareEvents() {
    $('share-note-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const input = $('share-username-input');
      if (!this.syncEngine || !this.activeNodeId || !input.value.trim()) return;
      try {
        await this.syncEngine.shareNode(this.activeNodeId, input.value.trim());
        input.value = '';
        this.renderSharing();
      } catch (err) { this.notify(err.message); }
    });
    $('share-members-list')?.addEventListener('click', async e => {
      const btn = e.target.closest('[data-unshare]');
      if (!btn || !this.syncEngine || !this.activeNodeId) return;
      try {
        await this.syncEngine.unshareNode(this.activeNodeId, btn.dataset.unshare);
        this.renderSharing();
      } catch (err) { this.notify(err.message); }
    });
  }

  open(nodeId, create = false, initialTab = 'note') {
    const node = this.nodeManager.nodes.get(nodeId);
    if (!node) return;
    if (this.activeNodeId !== nodeId) this.stopDictation();
    this.nodeManager.setHover(null);
    this.nodeManager.selectNode(nodeId);
    this.activeNodeId = nodeId;
    this.modalEl.classList.remove('hidden');
    document.body.classList.add('editing');
    this.titleInput.value = node.title;
    this.textarea.value = node.content;
    this.autoTitle = !node.title || node.title === 'Yeni not' || node.title === 'New note' || heading(node.content) === node.title;
    this.sync(node, node);
    this.updateDocStats();
    this.tab(initialTab, false);
    this.renderRelationships();
    this.renderSharing();
    this.nodeManager.sceneManager.focus(node, create ? 540 : 670);
    this.textarea.scrollTop = 0;
    this.surface.scrollTop = 0;
    if (create) this.setMode('edit', { focusTitle: true });
    else this.setMode('preview');
  }

  setMode(nextMode, { focusTitle = false } = {}) {
    this.mode = nextMode === 'edit' ? 'edit' : 'preview';
    this.modalEl.dataset.mode = this.mode;
    const toggleBtn = $('btn-toggle-edit');
    toggleBtn.innerHTML = icon(this.mode === 'edit' ? 'eye' : 'pen');
    toggleBtn.title = t(this.mode === 'edit' ? 'editor.previewMode' : 'editor.editMode');
    toggleBtn.setAttribute('aria-label', toggleBtn.title);
    toggleBtn.setAttribute('aria-pressed', String(this.mode === 'edit'));

    if (this.mode === 'edit') {
      if (focusTitle) { this.titleInput.focus({ preventScroll: true }); this.titleInput.select(); }
      else this.textarea.focus({ preventScroll: true });
    } else {
      this.stopDictation();
      this.workspace.flush();
      this.renderPreview();
      if (this.nodeManager.sceneManager.deferredResize) this.nodeManager.sceneManager.resize();
    }
  }

  sync(node, changed) {
    if ('title' in changed && this.titleInput.value !== node.title) this.titleInput.value = node.title;
    if ('content' in changed && this.textarea.value !== node.content) this.textarea.value = node.content;
    if ('isBookmarked' in changed) $('btn-bookmark-node').setAttribute('aria-pressed', String(node.isBookmarked));
    if ('color' in changed) {
      this.modalEl.style.setProperty('--node-color', colors[node.color].light);
      for (const btn of $('node-color-picker').children) btn.setAttribute('aria-pressed', String(btn.dataset.color === node.color));
    }
    if ('sharedMembers' in changed || 'sharedId' in changed) this.renderSharing();
  }

  close() {
    if (!this.activeNodeId) return;
    if (this.sketchModal.isOpen) this.sketchModal.finish(true);
    if (this.voiceModal.isOpen) this.voiceModal.cancel();
    this.stopDictation();
    this.workspace.flush();
    this.mode = 'preview';
    this.modalEl.dataset.mode = 'preview';
    this.activeNodeId = null;
    this.nodeManager.selectNode(null);
    this.modalEl.classList.add('hidden');
    document.body.classList.remove('editing');
    this.nodeManager.sceneManager.returnFromNote();
    if (this.nodeManager.sceneManager.deferredResize) this.nodeManager.sceneManager.resize();
    this.workspace.cleanMedia();
  }

  tab(name, render = true) {
    this.openTab = name;
    for (const btn of this.modalEl.querySelectorAll('.tab-btn')) {
      btn.classList.toggle('active', btn.dataset.tab === name);
      btn.setAttribute('aria-pressed', String(btn.dataset.tab === name));
    }
    for (const pane of this.modalEl.querySelectorAll('.tab-content')) pane.classList.toggle('active', pane.id === 'tab-' + name);
    if (name === 'settings') {
      if (this.mode === 'edit') this.setMode('preview');
      this.renderRelationships();
      this.renderSharing();
    } else if (render && this.mode === 'preview') this.renderPreview();
  }

  updateDocStats() {
    const text = this.textarea.value;
    const words = text.replace(/!\[.*?\]\(.*?\)/g, '').match(/[\p{L}\d]+/gu)?.length || 0;
    $('stat-doc-words').textContent = t('editor.words', { count: words });
    $('stat-doc-chars').textContent = t('editor.chars', { count: text.length });
    $('stat-doc-readtime').textContent = t('editor.readTime', { count: Math.max(1, Math.ceil(words / 200)) });
  }

  renderRelationships() { return renderRelationships(this); }
  renderSharing() { return renderSharing(this); }

  async renderPreview() {
    const output = this.previewOutput;
    const version = (this.versions.get(output) ?? 0) + 1;
    this.versions.set(output, version);
    const text = this.textarea.value;
    if (!text.trim()) {
      output.innerHTML = `<p class="empty-preview-hint">${t('editor.emptyPreviewHint')}</p>`;
      return;
    }
    try {
      const html = await renderMarkdown(text);
      if (this.versions.get(output) === version && text === this.textarea.value) output.innerHTML = html;
    } catch {
      output.textContent = text;
      this.notify(t('editor.previewFailed'));
    }
  }

  insert(prefix, suffix = '') {
    if (this.mode !== 'edit') this.setMode('edit');
    const area = this.textarea;
    const start = area.selectionStart, end = area.selectionEnd;
    area.setRangeText(prefix + area.value.slice(start, end) + suffix, start, end, 'end');
    area.setSelectionRange(start + prefix.length, end + prefix.length);
    area.focus({ preventScroll: true });
    area.dispatchEvent(new Event('input'));
  }

  stopDictation() {
    const recognition = this.dictation;
    this.dictation = null;
    recognition?.abort();
    $('btn-voice-dictate').setAttribute('aria-pressed', 'false');
  }
}
