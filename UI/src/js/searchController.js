export class SearchController {
  constructor(nodeManager, sceneManager, markdownModal) {
    this.nodeManager = nodeManager;
    this.sceneManager = sceneManager;
    this.markdownModal = markdownModal;

    this.inputEl = document.getElementById('universe-search-input');
    this.resultsEl = document.getElementById('search-results-list');
    this.selectedIndex = 0;
    this.matchedNodes = [];

    this.initListeners();
  }

  initListeners() {
    // Keyboard shortcut Ctrl + K or / to focus search
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.inputEl?.focus();
        this.inputEl?.select();
        this.showResults();
      }

      if (e.key === 'Escape' && document.activeElement === this.inputEl) {
        this.hideResults();
        this.inputEl?.blur();
      }
    });

    this.inputEl?.addEventListener('focus', () => {
      this.showResults();
    });

    this.inputEl?.addEventListener('input', (e) => {
      this.search(e.target.value);
    });

    this.inputEl?.addEventListener('keydown', (e) => {
      if (this.matchedNodes.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.selectedIndex = (this.selectedIndex + 1) % this.matchedNodes.length;
        this.updateSelectionHighlight();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.selectedIndex = (this.selectedIndex - 1 + this.matchedNodes.length) % this.matchedNodes.length;
        this.updateSelectionHighlight();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (this.matchedNodes[this.selectedIndex]) {
          this.selectAndOpenNode(this.matchedNodes[this.selectedIndex].id);
        }
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-input-wrapper')) {
        this.hideResults();
      }
    });
  }

  search(query) {
    const q = (query || '').toLowerCase().trim();
    const allNodes = Array.from(this.nodeManager.nodes.values());

    if (!q) {
      this.matchedNodes = allNodes.slice(0, 10);
    } else {
      this.matchedNodes = allNodes.filter(node => {
        const titleMatch = (node.title || '').toLowerCase().includes(q);
        const contentMatch = (node.content || '').toLowerCase().includes(q);
        return titleMatch || contentMatch;
      }).slice(0, 12);
    }

    this.selectedIndex = 0;
    this.renderResults(q);
  }

  showResults() {
    this.search(this.inputEl?.value || '');
  }

  hideResults() {
    this.resultsEl?.classList.add('hidden');
  }

  renderResults(query) {
    if (!this.resultsEl) return;

    if (this.matchedNodes.length === 0) {
      this.resultsEl.innerHTML = `<div class="search-result-item empty">No notes found matching "${query}"</div>`;
      this.resultsEl.classList.remove('hidden');
      return;
    }

    this.resultsEl.innerHTML = this.matchedNodes.map((n, idx) => {
      const isSelected = idx === this.selectedIndex;
      const snippet = (n.content || '').replace(/[#*`_~\[\]]/g, '').trim().substring(0, 50);
      const isBookmarked = n.isBookmarked ? '★ ' : '';

      return `
        <div class="search-result-item ${isSelected ? 'selected' : ''}" data-id="${n.id}" data-idx="${idx}">
          <div class="res-title-row">
            <span class="res-dot color-${n.color || 'default'}"></span>
            <span class="res-title">${isBookmarked}${n.title || 'Untitled Node'}</span>
          </div>
          ${snippet ? `<span class="res-snippet">${snippet}...</span>` : ''}
        </div>
      `;
    }).join('');

    this.resultsEl.classList.remove('hidden');

    // Click handler for result items
    this.resultsEl.querySelectorAll('.search-result-item[data-id]').forEach(item => {
      item.addEventListener('click', () => {
        const id = item.dataset.id;
        this.selectAndOpenNode(id);
      });
      item.addEventListener('mouseenter', () => {
        const idx = parseInt(item.dataset.idx, 10);
        if (!isNaN(idx)) {
          this.selectedIndex = idx;
          this.updateSelectionHighlight();
        }
      });
    });
  }

  updateSelectionHighlight() {
    if (!this.resultsEl) return;
    const items = this.resultsEl.querySelectorAll('.search-result-item');
    items.forEach((item, idx) => {
      item.classList.toggle('selected', idx === this.selectedIndex);
      if (idx === this.selectedIndex) {
        item.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  selectAndOpenNode(id) {
    if (!id) return;
    this.nodeManager.selectNode(id);
    this.nodeManager.focusNode(id);
    this.markdownModal.open(id);
    this.hideResults();
    if (this.inputEl) {
      this.inputEl.value = '';
      this.inputEl.blur();
    }
  }
}

