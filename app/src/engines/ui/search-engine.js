import { icon } from '../../kernel/icons.js';
import { colors, foldText } from '../../kernel/atlas.js';
import { t } from '../../kernel/i18n.js';

export class SearchEngine {
  constructor(nodeManager, sceneManager, editor) {
    this.nodeManager = nodeManager;
    this.markdownModal = editor;
    this.inputEl = document.getElementById('universe-search-input');
    this.resultsEl = document.getElementById('search-results-list');
    this.wrapper = this.inputEl.closest('.search-input-wrapper');
    this.selectedIndex = -1;
    this.matchedNodes = [];
    this.isOpen = false;
    this.inputEl.addEventListener('focus', () => this.showResults());
    this.inputEl.addEventListener('input', () => this.showResults());
    this.inputEl.addEventListener('keydown', e => this.keydown(e));
    if (/mac|iphone|ipad/i.test(navigator.platform)) this.wrapper.querySelector('kbd').textContent = '⌘ K';
    this.resultsEl.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      const row = e.target.closest('[role=option]');
      if (row && Number(row.dataset.index) !== this.selectedIndex) this.select(Number(row.dataset.index), false);
    });
    this.resultsEl.addEventListener('click', e => {
      const row = e.target.closest('[role=option]');
      if (row) this.selectAndOpenNode(row.dataset.id);
    });
    this.wrapper.addEventListener('focusout', e => {
      if (e.relatedTarget && !this.wrapper.contains(e.relatedTarget)) this.hideResults();
    });
  }

  open() {
    this.wrapper.classList.add('open');
    this.inputEl.focus();
    this.inputEl.select();
    this.showResults();
  }

  keydown(e) {
    if (e.isComposing) return;
    const n = this.matchedNodes.length;
    if (!n) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      this.select((this.selectedIndex + (e.key === 'ArrowDown' ? 1 : -1) + n) % n, true);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      this.selectAndOpenNode(this.matchedNodes[this.selectedIndex].id);
    }
  }

  select(index, scroll) {
    this.resultsEl.children[this.selectedIndex]?.setAttribute('aria-selected', 'false');
    const next = this.resultsEl.children[index];
    if (!next) return;
    next.setAttribute('aria-selected', 'true');
    this.inputEl.setAttribute('aria-activedescendant', next.id);
    this.selectedIndex = index;
    if (scroll) next.scrollIntoView({ block: 'nearest' });
  }

  showResults() {
    const query = foldText(this.inputEl.value.trim());
    const result = [], other = [];
    if (!query) {
      for (const node of this.nodeManager.nodes.values()) {
        result.push(node);
        if (result.length === 30) break;
      }
    } else {
      for (const node of this.nodeManager.nodes.values()) {
        const view = node.view;
        const title = view.foldedTitle ??= foldText(node.title);
        if (title.includes(query)) result.push(node);
        else if (other.length < 30 && (view.foldedContent ??= foldText(node.content)).includes(query)) other.push(node);
        if (result.length === 30) break;
      }
    }
    this.matchedNodes = result.concat(other).slice(0, 30);
    const items = document.createDocumentFragment();
    this.matchedNodes.forEach((node, i) => {
      const row = document.createElement('button');
      row.setAttribute('role', 'option');
      row.tabIndex = -1;
      row.id = 'result-' + i;
      row.dataset.id = node.id;
      row.dataset.index = String(i);
      row.className = 'row search-result-item';
      row.style.setProperty('--node-color', colors[node.color].light);
      row.innerHTML = icon(node.glyph) + '<span></span>' + (node.isBookmarked ? icon('bookmark') : '');
      const content = row.querySelector('span');
      content.textContent = node.title || t('note.untitled');
      const snippet = node.content.slice(0, 400).replace(/!\[.*?\]\(.*?\)/g, '').replace(/[#*`_\[\]]/g, '').trim();
      if (snippet) {
        const detail = document.createElement('small');
        detail.textContent = snippet.slice(0, 120);
        content.append(detail);
      }
      items.append(row);
    });
    if (!this.matchedNodes.length) {
      const hint = document.createElement('p');
      hint.className = 'muted';
      hint.textContent = t(query ? 'app.searchNoMatch' : 'app.searchEmptyQuery');
      items.append(hint);
    }
    this.resultsEl.replaceChildren(items);
    this.inputEl.setAttribute('aria-expanded', 'true');
    this.inputEl.removeAttribute('aria-activedescendant');
    this.resultsEl.classList.remove('hidden');
    this.resultsEl.scrollTop = 0;
    this.isOpen = true;
    if (this.matchedNodes.length) this.select(0, false);
  }

  hideResults() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.wrapper.classList.remove('open');
    this.resultsEl.classList.add('hidden');
    this.inputEl.setAttribute('aria-expanded', 'false');
    this.inputEl.removeAttribute('aria-activedescendant');
    this.inputEl.blur();
  }

  selectAndOpenNode(id) {
    this.inputEl.value = '';
    this.hideResults();
    const manager = this.nodeManager;
    if (manager.constellationManager.isConnectingMode) return manager.constellationManager.pick(id);
    manager.clearTagFilter();
    this.markdownModal.open(id);
  }
}
