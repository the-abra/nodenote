import { Scene3DManager } from './scene3d.js';
import { NodeManager } from './nodeManager.js';
import { ConstellationManager } from './constellationManager.js';
import { MarkdownModalController } from './markdownEditor.js';
import { SearchController } from './searchController.js';
import { ExportImportManager } from './exportImportManager.js';
import { MinimapController } from './minimapController.js';
import { CosmicAudioManager } from './audioManager.js';
import { SciFiLoadingScreen } from './loadingScreen.js';
import { CommandPaletteController } from './commandPalette.js';
import { InteractiveTourController } from './interactiveTour.js';



document.addEventListener('DOMContentLoaded', () => {
  const webglContainer = document.getElementById('webgl-container');
  const css3dContainer = document.getElementById('css3d-container');

  if (!webglContainer || !css3dContainer) {
    console.error('Canvas containers not found!');
    return;
  }

  // 1. Start Sci-Fi Loading Screen
  new SciFiLoadingScreen(() => {
    console.log('3D Mind Universe preloader complete!');
  });

  // 2. Initialize 3D Scene Engine
  const sceneManager = new Scene3DManager(webglContainer, css3dContainer);

  const updateHeaderNodeCount = () => {
    const countEl = document.getElementById('header-node-count');
    if (countEl && nodeManager) {
      const count = nodeManager.getAllNodes().length;
      countEl.textContent = `${count} ${count === 1 ? 'Node' : 'Nodes'}`;
    }
  };

  // PWA Service Worker Registration
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(err => console.log('SW registration failed:', err));
  }

  // 3. Strict LocalStorage Saver
  const saveToLocalStorage = () => {
    const data = {
      nodes: nodeManager.getAllNodes(),
      connections: constellationManager.getAllConnections()
    };
    localStorage.setItem('3d_mind_universe_markdown_state', JSON.stringify(data));
    updateHeaderNodeCount();
  };



  // 4. Initialize Core Managers
  const nodeManager = new NodeManager(sceneManager, saveToLocalStorage);
  sceneManager.setNodeManager(nodeManager);
  const constellationManager = new ConstellationManager(sceneManager, nodeManager, saveToLocalStorage);
  nodeManager.setConstellationManager(constellationManager);

  window.nodeManager = nodeManager;
  window.constellationManager = constellationManager;



  // 5. Export/Import Manager
  const exportImportManager = new ExportImportManager(nodeManager, constellationManager);
  nodeManager.exportImportManager = exportImportManager;

  // 6. Audio Manager
  const audioManager = new CosmicAudioManager();
  const soundLabel = document.getElementById('sound-toggle-label');
  document.getElementById('btn-toggle-sound')?.addEventListener('click', () => {
    const isPlaying = audioManager.toggleSound();
    if (soundLabel) soundLabel.textContent = isPlaying ? 'On' : 'Off';
  });

  // 7. Initialize Markdown Right Panel Modal
  const markdownModal = new MarkdownModalController(nodeManager, constellationManager);
  nodeManager.setMarkdownModal(markdownModal);

  // 8. Initialize Raycast/Linear Style Command Palette
  const commandPalette = new CommandPaletteController(
    nodeManager,
    sceneManager,
    markdownModal,
    exportImportManager,
    audioManager
  );

  // 9. Initialize 3D Minimap Radar
  const minimapController = new MinimapController(nodeManager, sceneManager, markdownModal);

  // 10. Initialize Search Controller (Ctrl + K)
  const searchController = new SearchController(nodeManager, sceneManager, markdownModal);

  // 11. Initialize Interactive Usage Teacher / Onboarding Tour
  const interactiveTour = new InteractiveTourController(nodeManager, sceneManager, markdownModal);
  interactiveTour.autoStartIfFirstTime();



  // 11. Top Bar: Create New Node Button
  document.getElementById('btn-add-node')?.addEventListener('click', () => {
    const target = sceneManager.controls.target;
    const newNode = nodeManager.createNode({
      title: 'New Node',
      position: { x: target.x + (Math.random() - 0.5) * 40, y: target.y + (Math.random() - 0.5) * 40, z: target.z }
    });
    if (markdownModal) markdownModal.open(newNode.id);
    saveToLocalStorage();
  });

  // Export Obsidian Markdown Bundle Button
  document.getElementById('btn-export-md')?.addEventListener('click', () => {
    exportImportManager.exportMarkdownBundle();
  });

  // 12. 3D Auto-Organize Galaxy Button
  document.getElementById('btn-auto-organize')?.addEventListener('click', () => {
    nodeManager.autoOrganizeConstellation('sphere');
    exportImportManager.showToast('3D Galaxy Auto-Organized!');
  });

  // View Mode Switcher Button (Cards vs Spheres)
  const viewModeLabel = document.getElementById('view-mode-toggle-label');
  const updateViewModeLabel = () => {
    if (viewModeLabel && nodeManager) {
      viewModeLabel.textContent = nodeManager.viewMode === 'cards' ? 'View: Cards' : 'View: Spheres';
    }
  };
  updateViewModeLabel();

  document.getElementById('btn-toggle-view-mode')?.addEventListener('click', () => {
    const nextMode = nodeManager.viewMode === 'cards' ? 'spheres' : 'cards';
    nodeManager.setViewMode(nextMode);
    updateViewModeLabel();
    exportImportManager.showToast(`Switched to 3D ${nextMode === 'cards' ? 'Spatial Cards' : 'Cosmic Spheres'} Mode`);
  });

  // Clean Universe Button
  document.getElementById('btn-clean-universe')?.addEventListener('click', () => {
    if (confirm('Are you sure you want to clean the entire universe? This will wipe all nodes, connections, and local data.')) {
      nodeManager.clearAll();
      constellationManager.clearAll();
      localStorage.removeItem('3d_mind_universe_markdown_state');
      exportImportManager.showToast('Universe Cleaned Successfully!', true);
    }
  });


  // Mobile Bottom Dock Action Buttons
  document.getElementById('dock-btn-add')?.addEventListener('click', () => {
    document.getElementById('btn-add-node')?.click();
  });

  document.getElementById('dock-btn-organize')?.addEventListener('click', () => {
    nodeManager.autoOrganizeConstellation('sphere');
    exportImportManager.showToast('3D Galaxy Auto-Organized!');
  });

  document.getElementById('dock-btn-search')?.addEventListener('click', () => {
    commandPalette.open();
  });

  // Bookmarks Bar Renderer
  const renderBookmarksBar = () => {
    const bar = document.getElementById('bookmarks-bar');
    const container = document.getElementById('bookmarks-list');
    if (!bar || !container) return;

    const bookmarkedNodes = nodeManager.getAllNodes().filter(n => n.isBookmarked);
    if (bookmarkedNodes.length === 0) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    container.innerHTML = bookmarkedNodes.map(n => `
      <button class="bm-chip" data-id="${n.id}">Bookmark: ${n.title}</button>
    `).join('');

    container.querySelectorAll('.bm-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const id = chip.dataset.id;
        nodeManager.focusNode(id);
        markdownModal.open(id);
      });
    });
  };

  // Analytics Dashboard Modal Controller
  const analyticsModal = document.getElementById('analytics-modal');
  const openAnalyticsModal = () => {
    const nodes = nodeManager.getAllNodes();
    const conns = constellationManager.getAllConnections();

    let totalWords = 0;
    let completedTasks = 0;
    let totalTasks = 0;

    nodes.forEach(n => {
      const content = n.content || '';
      totalWords += content.trim() ? content.trim().split(/\s+/).length : 0;

      const doneMatches = content.match(/^- \[x\]/gim);
      const totalMatches = content.match(/^- \[[ x]\]/gim);

      if (doneMatches) completedTasks += doneMatches.length;
      if (totalMatches) totalTasks += totalMatches.length;
    });

    document.getElementById('stat-total-nodes').textContent = nodes.length;
    document.getElementById('stat-total-conns').textContent = conns.length;
    document.getElementById('stat-total-words').textContent = totalWords.toLocaleString();
    document.getElementById('stat-tasks-done').textContent = `${completedTasks}/${totalTasks}`;

    analyticsModal?.classList.remove('hidden');
  };

  document.getElementById('btn-analytics')?.addEventListener('click', openAnalyticsModal);
  document.getElementById('btn-close-analytics')?.addEventListener('click', () => {
    analyticsModal?.classList.add('hidden');
  });

  // Keyboard Shortcuts Modal Helpers
  const shortcutsModal = document.getElementById('shortcuts-modal');
  const closeShortcutsBtn = document.getElementById('btn-close-shortcuts');
  closeShortcutsBtn?.addEventListener('click', () => shortcutsModal?.classList.add('hidden'));

  // Global Keyboard Shortcuts (N, O, ?, Esc)
  window.addEventListener('keydown', (e) => {
    // Ignore if typing inside input/textarea
    if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;

    if (e.key === '?') {
      shortcutsModal?.classList.toggle('hidden');
    } else if (e.key === 'n' || e.key === 'N') {
      document.getElementById('btn-add-node')?.click();
    } else if (e.key === 'o' || e.key === 'O') {
      document.getElementById('btn-auto-organize')?.click();
    } else if (e.key === 'g' || e.key === 'G') {
      exportImportManager.showToast('Generating 200 nodes for performance testing...');
      setTimeout(() => {
        const newNodes = [];
        for (let i = 0; i < 200; i++) {
          const n = nodeManager.createNode({
            title: `Perf Node ${i}`,
            position: { x: (Math.random() - 0.5) * 1000, y: (Math.random() - 0.5) * 1000, z: (Math.random() - 0.5) * 1000 }
          });
          newNodes.push(n);
        }
        for (let i = 0; i < 200; i++) {
          const from = newNodes[i].id;
          const to = newNodes[Math.floor(Math.random() * 200)].id;
          if (from !== to) constellationManager.addConnection(from, to);
        }
      }, 100);
    } else if (e.key === 'Escape') {
      shortcutsModal?.classList.add('hidden');
      analyticsModal?.classList.add('hidden');
      markdownModal?.close();
    }
  });

  // Re-render Bookmarks Bar whenever node state updates

  nodeManager.onStateChanged = () => {
    updateHeaderNodeCount();
    renderBookmarksBar();
    saveToLocalStorage();
  };





  // 13. Strict LocalStorage Loader
  const loadFromLocalStorage = () => {
    const json = localStorage.getItem('3d_mind_universe_markdown_state');
    if (json) {
      try {
        const data = JSON.parse(json);
        if (data && data.nodes && Array.isArray(data.nodes)) {
          nodeManager.clearAll();
          constellationManager.clearAll();

          data.nodes.forEach(n => nodeManager.createNode(n));
          if (data.connections && Array.isArray(data.connections)) {
            data.connections.forEach(c => constellationManager.addConnection(c.fromId, c.toId));
          }
          updateHeaderNodeCount();
          return;
        }
      } catch (err) {
        console.error('LocalStorage load error', err);
      }
    }

    // Default: Empty universe, only load user's LocalStorage data
    nodeManager.clearAll();
    constellationManager.clearAll();
    updateHeaderNodeCount();
  };

  loadFromLocalStorage();
});
