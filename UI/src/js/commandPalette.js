export class CommandPaletteController {
  constructor(nodeManager, sceneManager, markdownModal, exportImportManager, audioManager) {
    this.nodeManager = nodeManager;
    this.sceneManager = sceneManager;
    this.markdownModal = markdownModal;
    this.exportImportManager = exportImportManager;
    this.audioManager = audioManager;

    this.paletteOverlay = document.getElementById('command-palette-overlay');
    this.inputEl = document.getElementById('cmd-palette-input');
    this.listEl = document.getElementById('cmd-palette-list');

    this.selectedIndex = 0;
    this.filteredItems = [];

    this.initListeners();
  }

  initListeners() {
    // Global Keyboard Shortcut Ctrl + K or Cmd + K
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.toggle();
      }

      if (e.key === 'Escape' && !this.paletteOverlay?.classList.contains('hidden')) {
        this.close();
      }
    });

    // Close on overlay backdrop click
    this.paletteOverlay?.addEventListener('click', (e) => {
      if (e.target === this.paletteOverlay) {
        this.close();
      }
    });

    // Real-time input filtering
    this.inputEl?.addEventListener('input', (e) => {
      this.filter(e.target.value.toLowerCase().trim());
    });

    // Keyboard navigation inside input
    this.inputEl?.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.navigate(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.navigate(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.executeSelected();
      }
    });
  }

  toggle() {
    if (this.paletteOverlay?.classList.contains('hidden')) {
      this.open();
    } else {
      this.close();
    }
  }

  open() {
    if (!this.paletteOverlay) return;

    this.paletteOverlay.classList.remove('hidden');
    if (this.inputEl) {
      this.inputEl.value = '';
      this.inputEl.focus();
    }

    this.filter('');
  }

  close() {
    this.paletteOverlay?.classList.add('hidden');
    this.selectedIndex = 0;
  }

  getSystemCommands() {
    return [
      {
        id: 'cmd_new_node',
        category: 'Actions',
        icon: '<svg class="lucide-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
        title: 'New Node',
        subtitle: 'Create a new node at current camera view',
        action: () => {
          const target = this.sceneManager.controls.target;
          const newNode = this.nodeManager.createNode({
            title: 'New Node',
            position: { x: target.x + (Math.random() - 0.5) * 40, y: target.y + (Math.random() - 0.5) * 40, z: target.z }
          });
          if (this.markdownModal) this.markdownModal.open(newNode.id);
        }
      },
      {
        id: 'cmd_organize_sphere',
        category: 'Layouts',
        icon: '<svg class="lucide-icon text-green" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>',
        title: 'Layout: Fibonacci Sphere Galaxy',
        subtitle: 'Arrange all nodes in a 3D Fibonacci spiral',
        action: () => {
          this.nodeManager.autoOrganizeConstellation('sphere');
          if (this.exportImportManager) this.exportImportManager.showToast('3D Sphere Galaxy Organized!');
        }
      },
      {
        id: 'cmd_organize_tree',
        category: 'Layouts',
        icon: '<svg class="lucide-icon text-blue" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>',
        title: 'Layout: 3D Hierarchical Tree',
        subtitle: 'Arrange nodes in a 3D pyramid hierarchy',
        action: () => {
          this.nodeManager.autoOrganizeConstellation('tree');
          if (this.exportImportManager) this.exportImportManager.showToast('3D Tree Layout Organized!');
        }
      },
      {
        id: 'cmd_organize_clusters',
        category: 'Layouts',
        icon: '<svg class="lucide-icon text-purple" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="12" cy="18" r="3"/></svg>',
        title: 'Layout: 3D Orbital Clusters',
        subtitle: 'Group connected nodes into orbital sub-galaxies',
        action: () => {
          this.nodeManager.autoOrganizeConstellation('clusters');
          if (this.exportImportManager) this.exportImportManager.showToast('3D Orbital Clusters Organized!');
        }
      },
      {
        id: 'cmd_export_md_bundle',
        category: 'Actions',
        icon: '<svg class="lucide-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
        title: 'Export Obsidian Markdown Bundle',
        subtitle: 'Download raw .md notes with [[WikiLinks]]',
        action: () => {
          if (this.exportImportManager) this.exportImportManager.exportMarkdownBundle();
        }
      },
      {
        id: 'cmd_analytics',
        category: 'Analytics',
        icon: '<svg class="lucide-icon text-purple" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
        title: 'Open Universe Analytics',
        subtitle: 'View word count, 3D connection density, and task stats',
        action: () => {
          document.getElementById('btn-analytics')?.click();
        }
      },
      {
        id: 'cmd_export_json',

        category: 'Actions',
        icon: '<svg class="lucide-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
        title: 'Export Universe JSON',
        subtitle: 'Download complete 3D universe data file',
        action: () => {
          if (this.exportImportManager) this.exportImportManager.exportJSON();
        }
      },
      {
        id: 'cmd_clean_universe',
        category: 'Danger Zone',
        icon: '<svg class="lucide-icon text-red" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>',
        title: 'Clean Universe',
        subtitle: 'Wipe all nodes, connections, and local data',
        action: () => {
          if (confirm('Are you sure you want to clean the entire universe? This will delete all nodes and connections.')) {
            this.nodeManager.clearAll();
            this.nodeManager.constellationManager?.clearAll();
            localStorage.removeItem('3d_mind_universe_markdown_state');
            if (this.exportImportManager) this.exportImportManager.showToast('Universe Cleaned Successfully!', true);
          }
        }
      },


      {
        id: 'cmd_toggle_sound',
        category: 'Actions',
        icon: '<svg class="lucide-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
        title: 'Toggle Cosmic Soundscape',
        subtitle: 'Turn ambient soundscape audio on or off',
        action: () => {
          if (this.audioManager) {
            const isPlaying = this.audioManager.toggleSound();
            const soundLabel = document.getElementById('sound-toggle-label');
            if (soundLabel) soundLabel.textContent = isPlaying ? 'On' : 'Off';
          }
        }
      }
    ];
  }

  filter(query) {
    const sysCmds = this.getSystemCommands();

    // Map all 3D nodes into command items
    const nodeCmds = this.nodeManager.getAllNodes().map(n => ({
      id: `node_${n.id}`,
      category: 'Nodes',
      icon: '<svg class="lucide-icon text-blue" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
      title: n.title,
      subtitle: n.content ? n.content.substring(0, 50).replace(/[#*`]/g, '') : 'Empty note',
      action: () => {
        this.nodeManager.selectNode(n.id);
        this.nodeManager.focusNode(n.id);
        if (this.markdownModal) this.markdownModal.open(n.id);
      }
    }));

    const all = [...sysCmds, ...nodeCmds];

    if (!query) {
      this.filteredItems = all;
    } else {
      this.filteredItems = all.filter(item =>
        item.title.toLowerCase().includes(query) ||
        item.subtitle.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query)
      );
    }

    this.selectedIndex = 0;
    this.render();
  }

  navigate(direction) {
    if (this.filteredItems.length === 0) return;

    this.selectedIndex += direction;
    if (this.selectedIndex < 0) this.selectedIndex = this.filteredItems.length - 1;
    if (this.selectedIndex >= this.filteredItems.length) this.selectedIndex = 0;

    this.updateActiveItem();
  }

  updateActiveItem() {
    if (!this.listEl) return;

    const items = this.listEl.querySelectorAll('.cmd-palette-item');
    items.forEach((item, idx) => {
      if (idx === this.selectedIndex) {
        item.classList.add('active');
        item.scrollIntoView({ block: 'nearest' });
      } else {
        item.classList.remove('active');
      }
    });
  }

  executeSelected() {
    if (this.filteredItems.length === 0 || this.selectedIndex < 0) return;

    const selected = this.filteredItems[this.selectedIndex];
    if (selected && selected.action) {
      this.close();
      selected.action();
    }
  }

  render() {
    if (!this.listEl) return;

    if (this.filteredItems.length === 0) {
      this.listEl.innerHTML = '<div class="cmd-palette-empty">No matching commands or nodes found</div>';
      return;
    }

    this.listEl.innerHTML = this.filteredItems.map((item, idx) => `
      <div class="cmd-palette-item ${idx === this.selectedIndex ? 'active' : ''}" data-idx="${idx}">
        <div class="cmd-item-icon">${item.icon}</div>
        <div class="cmd-item-text">
          <div class="cmd-item-title">${item.title}</div>
          <div class="cmd-item-sub">${item.subtitle}</div>
        </div>
        <div class="cmd-item-badge">${item.category}</div>
      </div>
    `).join('');

    this.listEl.querySelectorAll('.cmd-palette-item').forEach(item => {
      item.addEventListener('click', () => {
        const idx = parseInt(item.dataset.idx, 10);
        this.selectedIndex = idx;
        this.executeSelected();
      });
    });
  }
}
