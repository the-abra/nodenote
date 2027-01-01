import { Vec3 } from '../../kernel/math3d.js';
import { colors, hash } from '../../kernel/atlas.js';
import { controlPoint } from './filament-shader.js';
import { CanvasSky } from './canvas-sky.js';
import { ARC_PERIOD, TUMBLE_PERIOD } from './node-shader.js';

const tau = Math.PI * 2;
const shift = [0, .75, .5];
const mid = new Vec3();

// WebGL2 is optional. Picking, labels and the perspective camera are shared.
export class CanvasAtlas {
  constructor(canvas, invalidate) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', {alpha:false});
    this.sky = new CanvasSky(invalidate);
  }

  resize(width, height, ratio) {
    this.canvas.width = width * ratio;
    this.canvas.height = height * ratio;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.sky.resize(width,height);
  }

  draw({camera, width, height, nodeManager, prefs, clock}) {
    const c = this.ctx;
    const { nodes, constellationManager } = nodeManager;
    this.sky.draw(c,camera,width,height);
    c.globalCompositeOperation = 'lighter';
    c.lineWidth = 1;
    if (prefs.links) {
      const strength = Math.min(1,Math.sqrt(35/constellationManager.connections.size));
      for (const link of constellationManager.connections.values()) {
        const from = nodes.get(link.fromId), to = nodes.get(link.toId);
        const a = from.view, b = to.view;
        if (a.z < .5 || b.z < .5) continue;
        const seed = link._phase ?? hash(link.id);
        controlPoint(from.position,to.position,seed,mid).project(camera);
        const x = (mid.x+1)*width*.5, y = (1-mid.y)*height*.5;
        if (!Number.isFinite(x+y)) continue;
        const stroke = c.createLinearGradient(a.x,a.y,b.x,b.y);
        stroke.addColorStop(0,colors[from.color].light);
        stroke.addColorStop(1,colors[to.color].light);
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.quadraticCurveTo(x,y,b.x,b.y);
        c.strokeStyle = stroke;
        const opacity = Math.min(a.opacity,b.opacity);
        c.globalAlpha = opacity * (a.active || b.active ? .78 : .48*strength);
        c.stroke();
        const t = (clock*(.062+seed*.06)+seed*5)%1, u = 1-t;
        c.fillStyle = 'white';
        c.globalAlpha = opacity * strength;
        c.beginPath();
        c.arc(a.x*u*u+2*t*u*x+b.x*t*t, a.y*u*u+2*t*u*y+b.y*t*t, 1.25,0,tau);
        c.fill();
      }
    }
    for (const node of nodes.values()) if (node.view.visible) this.drawNode(node,clock);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  drawNode({id, color, view}, clock) {
    const c = this.ctx;
    const { x,y,r,opacity } = view;
    const { light } = colors[color];
    const dot = Math.max(2.25,.158*r);
    const size = Math.max(6,r*1.55);
    const halo = c.createRadialGradient(x,y,0,x,y,size);
    halo.addColorStop(0,'white');
    halo.addColorStop(dot/size,light);
    halo.addColorStop(dot/size+.09,light+'66');
    halo.addColorStop(.55,light+'16');
    halo.addColorStop(1,light+'00');
    c.fillStyle = halo;
    c.globalAlpha = opacity;
    c.fillRect(x-size,y-size,size*2,size*2);
    if (r < 3) return;

    const phase = view.hash ?? hash(id), spin = tau*(clock/TUMBLE_PERIOD+phase);
    const ca = Math.cos(spin), sa = Math.sin(spin);
    c.lineWidth = Math.min(2.52,Math.max(1,r*.04));
    c.globalAlpha = .87 * opacity;
    c.strokeStyle = light;
    for (let k=0; k<3; k++) {
      c.beginPath();
      for (let i=0; i<=32; i++) {
        const a = (i/32-.25)*Math.PI - (clock/ARC_PERIOD+phase-shift[k])*tau;
        const u = Math.cos(a), v = Math.sin(a);
        const px = k===1 ? 0 : u, py = k===2 ? 0 : v, pz = k===1 ? u : k===2 ? -v : 0;
        c.lineTo(x+r*(ca*px+sa*pz), y-r*(ca*py-sa*(ca*pz-sa*px)));
      }
      c.stroke();
    }
  }
}

