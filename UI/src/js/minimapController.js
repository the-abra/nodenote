export class MinimapController {
  constructor(nodeManager, sceneManager, markdownModal) {
    this.nodeManager = nodeManager;
    this.sceneManager = sceneManager;
    this.markdownModal = markdownModal;

    this.canvasEl = document.getElementById('minimap-canvas');
    this.ctx = this.canvasEl ? this.canvasEl.getContext('2d') : null;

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
  }

  initLoop() {
    const updateTick = () => {
      requestAnimationFrame(updateTick);
      this.renderRadar();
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

    // Render Nodes as dots
    const statusColors = {
      todo: '#8e8e93',
      in_progress: '#ff9f0a',
      done: '#34c759',
      urgent: '#ff453a'
    };

    this.nodeManager.nodes.forEach(node => {
      const nx = cx + (node.position.x / 10);
      const nz = cy + (node.position.z / 10);

      const color = statusColors[node.status] || '#ffffff';
      this.ctx.fillStyle = color;

      this.ctx.beginPath();
      this.ctx.arc(Math.max(6, Math.min(w - 6, nx)), Math.max(6, Math.min(h - 6, nz)), 2.5, 0, Math.PI * 2);
      this.ctx.fill();
    });
  }
}
