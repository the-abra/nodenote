export class ExportImportManager {
  constructor(nodeManager, constellationManager) {
    this.nodeManager = nodeManager;
    this.constellationManager = constellationManager;

    this.initListeners();
    this.initDragAndDropListeners();
  }

  initListeners() {
    const exportBtn = document.getElementById('btn-export-quick');
    const importInput = document.getElementById('json-file-input');

    exportBtn?.addEventListener('click', () => this.exportJSON());

    importInput?.addEventListener('change', (e) => {
      if (e.target.files[0]) {
        this.importJSON(e.target.files[0]);
        e.target.value = '';
      }
    });
  }

  initDragAndDropListeners() {
    const overlay = document.getElementById('global-drag-drop-overlay');
    let dragCounter = 0;

    window.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragCounter++;
      if (overlay) overlay.classList.remove('hidden');
    });

    window.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    window.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        if (overlay) overlay.classList.add('hidden');
      }
    });

    window.addEventListener('drop', async (e) => {
      e.preventDefault();
      dragCounter = 0;
      if (overlay) overlay.classList.add('hidden');

      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length === 0) return;

      for (const file of files) {
        if (file.name.endsWith('.json')) {
          this.importJSON(file);
        } else if (file.name.endsWith('.md') || file.name.endsWith('.txt')) {
          const text = await file.text();
          const title = file.name.replace(/\.[^/.]+$/, '');
          this.nodeManager.createNode({
            title: title,
            content: text,
            position: {
              x: (Math.random() - 0.5) * 300,
              y: (Math.random() - 0.5) * 200,
              z: (Math.random() - 0.5) * 100
            }
          });
          this.showToast(`Imported "${title}" as 3D Card`);
        } else if (file.type.startsWith('image/')) {
          const reader = new FileReader();
          reader.onload = (event) => {
            const dataUrl = event.target.result;
            const title = file.name.replace(/\.[^/.]+$/, '');
            const content = `# ${title}\n![${file.name}](${dataUrl})`;
            this.nodeManager.createNode({
              title: title,
              content: content,
              position: {
                x: (Math.random() - 0.5) * 300,
                y: (Math.random() - 0.5) * 200,
                z: (Math.random() - 0.5) * 100
              }
            });
            this.showToast(`Created Image Card for "${file.name}"`);
          };
          reader.readAsDataURL(file);
        }
      }
    });
  }

  exportJSON() {
    const data = {
      version: '2.0.0',
      exportedAt: new Date().toISOString(),
      nodes: this.nodeManager.getAllNodes(),
      connections: this.constellationManager.getAllConnections()
    };

    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `mind_universe_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();

    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);

    this.showToast('Universe JSON Exported Successfully!');
  }

  exportStandaloneHTML() {
    const nodes = this.nodeManager.getAllNodes();
    const connections = this.constellationManager.getAllConnections();

    const dataJson = JSON.stringify({ nodes, connections });

    const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>3D Mind Universe Standalone Presentation</title>
  <style>
    body { margin: 0; background: #0b0b0e; color: #fff; font-family: sans-serif; padding: 24px; }
    h1 { color: #64d2ff; }
    .card { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; padding: 16px; margin-bottom: 16px; }
    .tag { background: rgba(100,210,255,0.15); color: #64d2ff; padding: 2px 8px; border-radius: 12px; font-size: 12px; }
  </style>
</head>
<body>
  <h1>🌌 3D Mind Universe Presentation</h1>
  <p>Exported on: ${new Date().toLocaleString()} | Total Nodes: ${nodes.length}</p>
  <hr style="border-color: rgba(255,255,255,0.1); margin-bottom: 24px;">

  <div id="nodes-container">
    ${nodes.map(n => `
      <div class="card">
        <h2>${n.title}</h2>
        <div>${n.content ? n.content.replace(/\n/g, '<br>') : '<em>No content</em>'}</div>
      </div>
    `).join('')}
  </div>

  <script>
    const UNIVERSE_DATA = ${dataJson};
    console.log("3D Universe Presentation Data Loaded:", UNIVERSE_DATA);
  </script>
</body>
</html>`;

    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `mind_universe_presentation_${Date.now()}.html`;
    document.body.appendChild(a);
    a.click();

    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);

    this.showToast('Standalone HTML Presentation Exported!');
  }


  exportMarkdownBundle() {
    const nodes = this.nodeManager.getAllNodes();
    const connections = this.constellationManager.getAllConnections();

    if (nodes.length === 0) {
      this.showToast('No nodes to export!', true);
      return;
    }

    let bundleContent = `# 3D Mind Universe Markdown Export\n\nExported on: ${new Date().toLocaleString()}\nTotal Nodes: ${nodes.length}\n\n---\n\n`;

    nodes.forEach((node) => {
      const nodeConnList = connections.filter(c => c.fromId === node.id || c.toId === node.id);
      const connectedNodeTitles = nodeConnList.map(c => {
        const otherId = c.fromId === node.id ? c.toId : c.fromId;
        const otherNode = this.nodeManager.nodes.get(otherId);
        return otherNode ? `[[${otherNode.title}]]` : null;
      }).filter(Boolean);

      bundleContent += `## ${node.title}\n\n`;
      bundleContent += `${node.content || '*Empty note content*'}\n\n`;
      if (connectedNodeTitles.length > 0) {
        bundleContent += `**Connected Notes:** ${connectedNodeTitles.join(', ')}\n\n`;
      }
      bundleContent += `---\n\n`;
    });

    const blob = new Blob([bundleContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `obsidian_mindmap_bundle_${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();

    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);

    this.showToast('Obsidian Markdown Bundle Exported!');
  }


  importJSON(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (data.nodes && Array.isArray(data.nodes)) {
          this.nodeManager.clearAll();
          this.constellationManager.clearAll();

          data.nodes.forEach(n => this.nodeManager.createNode(n));

          if (data.connections && Array.isArray(data.connections)) {
            data.connections.forEach(c => this.constellationManager.addConnection(c.fromId, c.toId));
          }

          this.showToast('Universe Imported Successfully!');
        } else {
          this.showToast('Invalid File Format!', true);
        }
      } catch (err) {
        console.error(err);
        this.showToast('JSON Parse Error!', true);
      }
    };
    reader.readAsText(file);
  }

  showToast(msg, isDanger = false) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${isDanger ? 'danger' : ''}`;
    toast.textContent = msg;

    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 250);
    }, 2500);
  }
}
