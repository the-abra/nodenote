export class SearchController {
  constructor(nodeManager, sceneManager, markdownModal) {
    this.nodeManager = nodeManager;
    this.sceneManager = sceneManager;
    this.markdownModal = markdownModal;

    this.containerEl = document.getElementById('search-container');
    this.inputEl = document.getElementById('universe-search-input');
    this.resultsEl = document.getElementById('search-results-list');

    this.initListeners();
  }

  initListeners() {
    // Keyboard shortcut Ctrl + K or / to focus search
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.inputEl?.focus();
      }
    });

    this.inputEl?.addEventListener('input', (e) => {
      const query = e.target.value.toLowerCase().trim();
      this.filterUniverse(query);
    });

    this.inputEl?.addEventListener('focus', () => {
      if (this.inputEl.value.trim()) {
        this.resultsEl?.classList.remove('hidden');
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#search-container')) {
        this.resultsEl?.classList.add('hidden');
      }
    });
  }

  filterUniverse(query) {
    if (!query) {
      this.resultsEl?.classList.add('hidden');
      // Reset opacity and scale for all nodes
      this.nodeManager.nodes.forEach((_, id) => {
        const mesh = this.nodeManager.meshObjects.get(id);
        const cssObj = this.nodeManager.cssLabels.get(id);
        if (mesh) mesh.visible = true;
        if (cssObj) cssObj.element.style.opacity = '1';
      });
      return;
    }

    const matches = [];
    this.nodeManager.nodes.forEach((node, id) => {
      const titleMatch = node.title.toLowerCase().includes(query);
      const contentMatch = node.content.toLowerCase().includes(query);
      const isMatched = titleMatch || contentMatch;

      const mesh = this.nodeManager.meshObjects.get(id);
      const cssObj = this.nodeManager.cssLabels.get(id);

      if (isMatched) {
        matches.push(node);
        if (mesh) mesh.visible = true;
        if (cssObj) cssObj.element.style.opacity = '1';
      } else {
        if (mesh) mesh.visible = true; // Stay visible but dimmed
        if (cssObj) cssObj.element.style.opacity = '0.2';
      }
    });

    this.renderSearchResults(matches, query);
  }

  renderSearchResults(matches, query) {
    if (!this.resultsEl) return;

    if (matches.length === 0) {
      this.resultsEl.innerHTML = `<div class="search-result-item empty">No nodes matching "${query}"</div>`;
      this.resultsEl.classList.remove('hidden');
      return;
    }

    this.resultsEl.innerHTML = matches.map(n => `
      <div class="search-result-item" data-id="${n.id}">
        <span class="res-title">${n.title}</span>
        <span class="res-snippet">${n.content.substring(0, 40)}...</span>
      </div>
    `).join('');

    this.resultsEl.classList.remove('hidden');

    this.resultsEl.querySelectorAll('.search-result-item[data-id]').forEach(item => {
      item.addEventListener('click', () => {
        const id = item.dataset.id;
        this.nodeManager.selectNode(id);
        this.nodeManager.focusNode(id);
        this.markdownModal.open(id);
        this.resultsEl.classList.add('hidden');
      });
    });
  }
}
