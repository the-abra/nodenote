import { colors } from '../../kernel/atlas.js';
import { t } from '../../kernel/i18n.js';

export class MinimapController {
  constructor(manager, scene) {
    this.manager = manager;
    this.scene = scene;
    this.canvas = document.querySelector('#minimap-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.chart = document.createElement('canvas');
    this.chart.width = this.canvas.width;
    this.chart.height = this.canvas.height;
    this.dial = document.createElement('canvas');
    this.dial.width = this.canvas.width;
    this.dial.height = this.canvas.height;
    this.paintDial();
    this.sectorGrad = this.ctx.createLinearGradient(0, 0, 0, 62);
    this.sectorGrad.addColorStop(0, 'rgba(255,255,255,.28)');
    this.sectorGrad.addColorStop(1, 'rgba(255,255,255,.01)');
    this.points = new Map();
    this.canvas.parentElement.addEventListener('click',e => {
      const near = e.detail && this.hit(e);
      if (near) manager.focusNode(near.id);
      else scene.home();
    });
    this.canvas.addEventListener('pointermove',e => {
      const node = this.hit(e);
      if (node === this.hover) return;
      this.hover = node;
      this.canvas.title = node?.title || t('app.recenter');
      this.renderRadar(true);
    });
    this.canvas.addEventListener('pointerleave',() => {
      this.hover = null;
      this.renderRadar(true);
    });
  }

  hit(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (e.clientX-rect.left)*150/rect.width;
    const y = (e.clientY-rect.top)*150/rect.height;
    let near = null, bestSq = 100;
    for (const [id,p] of this.points) {
      const dx = x-p.x, dy = y-p.y;
      const d2 = dx*dx + dy*dy;
      if (d2 < bestSq) {
        bestSq = d2;
        near = this.manager.nodes.get(id);
      }
    }
    return near;
  }

  renderRadar(rebuild = false) {
    if (!this.scene.prefs.radar || this.canvas.parentElement.offsetParent === null) return;
    const c = this.ctx;
    const angle = this.scene.controls.getAzimuthalAngle();
    if (rebuild || !this.center?.equals(this.scene.homeTarget)) {
      this.center = this.scene.homeTarget.clone();
      this.paintChart();
    } else if (Math.abs(angle - this.angle) < .002) return;
    this.angle = angle;
    c.setTransform(1,0,0,1,0,0);
    c.clearRect(0,0,this.canvas.width,this.canvas.height);
    c.drawImage(this.chart,0,0);
    c.setTransform(2,0,0,2,150,150);
    c.rotate(-angle);
    c.fillStyle = this.sectorGrad;
    c.beginPath();
    c.moveTo(0,0);
    c.arc(0,0,62,Math.PI*.33,Math.PI*.67);
    c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(0,53);
    c.lineTo(-4,61);
    c.lineTo(4,61);
    c.fill();
  }

  paintDial() {
    const c = this.dial.getContext('2d');
    const tau = 2*Math.PI;
    c.setTransform(2,0,0,2,0,0);
    const circle = (x,y,r,color,stroke=false) => {
      c.beginPath();
      c.arc(x,y,r,0,tau);
      if (stroke) { c.strokeStyle=color; c.stroke(); }
      else { c.fillStyle=color; c.fill(); }
    };
    c.lineWidth = .7;
    circle(75,75,62,'rgba(14,14,22,.56)');
    circle(75,75,62,'rgba(255,255,255,.47)',true);
    circle(75,75,43,'rgba(247,247,255,.22)',true);
    circle(75,75,22,'rgba(247,247,255,.22)',true);
    c.save();
    c.translate(75,75);
    for (let i=0;i<96;i++) {
      c.rotate(tau/96);
      c.fillStyle = i%8 === 7 ? '#ededf5' : '#d3d3de80';
      c.fillRect(-.5,65,1,i%8 === 7 ? 5 : 2);
    }
    c.fillStyle = '#ffffff38';
    c.fillRect(-62,-.4,124,.8);
    c.fillRect(-.4,-62,.8,124);
    c.restore();
  }

  // Only the viewing sector turns with the camera. Keep the projected map,
  // its connections and the tick marks until the data actually changes.
  paintChart() {
    const c = this.chart.getContext('2d');
    const tau = 2*Math.PI;
    c.setTransform(1,0,0,1,0,0);
    c.clearRect(0,0,this.chart.width,this.chart.height);
    c.drawImage(this.dial,0,0);
    c.setTransform(2,0,0,2,0,0);
    const circle = (x,y,r,color,stroke=false) => {
      c.beginPath();
      c.arc(x,y,r,0,tau);
      if (stroke) { c.strokeStyle=color; c.stroke(); }
      else { c.fillStyle=color; c.fill(); }
    };
    c.lineWidth = .7;

    const {nodes,constellationManager} = this.manager;
    const center = this.scene.homeTarget;
    let radius = 170;
    for (const {position:p} of nodes.values()) {
      const dx = p.x-center.x, dy = p.y-center.y;
      radius = Math.max(radius, Math.sqrt(dx*dx + dy*dy));
    }
    this.points.clear();
    for (const n of nodes.values()) this.points.set(n.id,{
      x:75+(n.position.x-center.x)*49/radius,
      y:75-(n.position.y-center.y)*49/radius
    });
    if (this.scene.prefs.links) {
      c.strokeStyle = '#eeeef560';
      c.beginPath();
      for (const edge of constellationManager.connections.values()) {
        const a = this.points.get(edge.fromId);
        const b = this.points.get(edge.toId);
        c.moveTo(a.x,a.y);
        c.lineTo(b.x,b.y);
      }
      c.stroke();
    }
    for (const node of nodes.values()) {
      const {x,y} = this.points.get(node.id);
      const color = colors[node.color].light;
      const r = nodes.size>60 ? 1.15 : node.view.radius>42 ? 3.2 : 2;
      if (this.hover === node || node.view.active) circle(x,y,r+3,'white',true);
      circle(x,y,r+2,color+'20');
      circle(x,y,r,color);
    }
  }
}

