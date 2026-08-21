const NODE_COLOR_HEX = {
  default: '#ffffff',
  blue: '#64d2ff',
  green: '#30d158',
  red: '#ff453a',
  purple: '#bf5af2'
};

export class MinimapController {
  constructor(nodeManager, sceneManager, markdownModal) {
    this.nodeManager = nodeManager;
    this.sceneManager = sceneManager;
    this.markdownModal = markdownModal;

    this.canvasEl = document.getElementById('minimap-canvas');
    this.ctx = this.canvasEl ? this.canvasEl.getContext('2d') : null;
    this.hoverNode = null;

    if (this.canvasEl) {
      this.canvasEl.width = 140;
      this.canvasEl.height = 140;
    }

    this.initLoop();
    this.initListeners();
  }

  initListeners() {
    this.canvasEl?.addEventListener('click', (e) => {
      const rect = this.canvasEl.getBoundingClientRect();
      const clickX = e.clientX - rect.left - 70;
      const clickY = e.clientY - rect.top - 70;

      // Scale radar click to 3D space
      const spaceX = clickX * 10;
      const spaceZ = clickY * 10;

      this.sceneManager.flyCameraTo(
        new THREE.Vector3(spaceX, 250, spaceZ + 600),
        new THREE.Vector3(spaceX, 0, spaceZ)
      );
    });

    this.canvasEl?.addEventListener('mousemove', (e) => {
      const rect = this.canvasEl.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const cx = this.canvasEl.width / 2;
      const cy = this.canvasEl.height / 2;

      let found = null;
      this.nodeManager.nodes.forEach(node => {
        const nx = cx + (node.position.x / 10);
        const nz = cy + (node.position.z / 10);
        const dist = Math.hypot(mouseX - nx, mouseY - nz);
        if (dist < 6) {
          found = node;
        }
      });
      this.hoverNode = found;
      this.canvasEl.style.cursor = found ? 'pointer' : 'crosshair';
    });

    this.canvasEl?.addEventListener('mouseleave', () => {
      this.hoverNode = null;
    });
  }

  initLoop() {
    let lastTime = 0;
    const interval = 1000 / 20; // 20 FPS throttle for radar

    const updateTick = (now) => {
      requestAnimationFrame(updateTick);
      if (now - lastTime >= interval) {
        lastTime = now;
        this.renderRadar();
      }
    };
    requestAnimationFrame(updateTick);
  }

  renderRadar() {
    if (!this.ctx || !this.canvasEl) return;

    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const cx = w / 2;
    const cy = h / 2;

    this.ctx.clearRect(0, 0, w, h);

    // Radar background grid & circles
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    this.ctx.lineWidth = 1;

    this.ctx.beginPath();
    this.ctx.arc(cx, cy, 60, 0, Math.PI * 2);
    this.ctx.stroke();

    this.ctx.beginPath();
    this.ctx.arc(cx, cy, 35, 0, Math.PI * 2);
    this.ctx.stroke();

    // Crosshairs
    this.ctx.beginPath();
    this.ctx.moveTo(cx - 65, cy);
    this.ctx.lineTo(cx + 65, cy);
    this.ctx.moveTo(cx, cy - 65);
    this.ctx.lineTo(cx, cy + 65);
    this.ctx.stroke();

    // Render Camera position & frustum target
    const cam = this.sceneManager.camera;
    const camX = cx + (cam.position.x / 10);
    const camZ = cy + (cam.position.z / 10);

    this.ctx.fillStyle = '#64d2ff';
    this.ctx.beginPath();
    this.ctx.arc(Math.max(10, Math.min(w - 10, camX)), Math.max(10, Math.min(h - 10, camZ)), 3, 0, Math.PI * 2);
    this.ctx.fill();

    // Render Nodes as dots with their customized category glow colors
    this.nodeManager.nodes.forEach(node => {
      const nx = cx + (node.position.x / 10);
      const nz = cy + (node.position.z / 10);

      const color = NODE_COLOR_HEX[node.color || 'default'] || '#ffffff';
      this.ctx.fillStyle = color;

      this.ctx.beginPath();
      this.ctx.arc(Math.max(6, Math.min(w - 6, nx)), Math.max(6, Math.min(h - 6, nz)), 2.8, 0, Math.PI * 2);
      this.ctx.fill();
    });

    // Render hover tooltip on radar
    if (this.hoverNode) {
      const hx = Math.max(10, Math.min(w - 60, cx + (this.hoverNode.position.x / 10)));
      const hy = Math.max(15, Math.min(h - 15, cy + (this.hoverNode.position.z / 10) - 8));

      this.ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
      this.ctx.fillRect(hx - 4, hy - 12, 65, 14);
      this.ctx.fillStyle = '#ffffff';
      this.ctx.font = '9px sans-serif';
      this.ctx.fillText((this.hoverNode.title || 'Note').substring(0, 10), hx, hy - 2);
    }
  }
}

