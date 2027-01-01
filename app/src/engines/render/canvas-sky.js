import { skySources, frontWidth, FRONT_HEIGHT, OVERLAP } from './sky-engine.js';
import { randomSequence } from './starfield.js';

const tau = Math.PI * 2;
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t);
const pixel = (map,u,v) => 4 * (Math.min(map.width-1, u*map.width|0) + map.width*Math.min(map.height-1,v*map.height|0));

// A ray through each point of a small offscreen buffer samples the same
// spherical sky as WebGL. Translation, zoom and idle motion reuse the buffer.
export class CanvasSky {
  constructor(invalidate) {
    this.invalidate = invalidate;
    this.maps = {};
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', {alpha:false});
    const rand = randomSequence(2571);
    this.stars = new Float32Array(3600 * 4);
    for (let i=0; i<this.stars.length; i+=4) {
      const a = rand()*tau, z = rand()*2-1, r = Math.sqrt(1-z*z);
      this.stars.set([Math.cos(a)*r,Math.sin(a)*r,z,rand()],i);
    }
  }

  resize(width,height) {
    const scale = Math.min(1, Math.sqrt(210000/(width*height)));
    this.canvas.width = Math.ceil(width*scale);
    this.canvas.height = Math.ceil(height*scale);
    this.buffer = this.ctx.createImageData(this.canvas.width,this.canvas.height);
    this.rotation = null;
  }

  select(name) {
    if (this.name === name) return;
    this.name = name;
    this.rotation = null;
    if (name === 'void') return;
    for (const id of name === 'cirrus' ? ['cirrus','front'] : [name]) {
      if (this.maps[id]) continue;
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(image.naturalWidth,2048);
        canvas.height = Math.round(canvas.width*image.naturalHeight/image.naturalWidth);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        this.maps[id] = ctx.getImageData(0,0,canvas.width,canvas.height);
        this.rotation = null;
        this.invalidate();
      };
      image.src = id === 'milky' ? skySources.milky2k : skySources[id];
    }
  }

  draw(ctx, camera, width, height) {
    const m = camera.matrixWorld.elements;
    const p = camera.projectionMatrix.elements;
    if (!this.rotation || this.rotation.angleTo(camera.quaternion) > .0001) {
      this.rotation = camera.quaternion.clone();
      const map = this.maps[this.name];
      if (map) this.project(m,p,camera.aspect,map);
      else {
        this.ctx.fillStyle = '#03060b';
        this.ctx.fillRect(0,0,this.canvas.width,this.canvas.height);
      }
      const stars = this.stars, c = this.ctx;
      c.fillStyle = '#e3efff';
      for (let i=0; i<stars.length; i+=4) {
        const x = stars[i], y = stars[i+1], z = stars[i+2], brightness = stars[i+3];
        const d = -(m[8]*x+m[9]*y+m[10]*z);
        if (d <= 0) continue;
        const u = (m[0]*x+m[1]*y+m[2]*z)*p[0]/d-p[8];
        const v = (m[4]*x+m[5]*y+m[6]*z)*p[5]/d-p[9];
        if (Math.abs(u)>1 || Math.abs(v)>1) continue;
        c.globalAlpha = .1 + brightness**3*.6;
        const size = .45 + brightness**8*.85;
        c.fillRect((1+u)*this.canvas.width*.5,(1-v)*this.canvas.height*.5,size,size);
      }
      c.globalAlpha = 1;
    }
    ctx.drawImage(this.canvas,0,0,width,height);
  }

  project(m,p,aspect,map) {
    const { width,height,data } = this.buffer;
    const front = this.name === 'cirrus' && this.maps.front;
    const fw = frontWidth(aspect);
    const milky = this.name === 'milky';
    for (let y=0, i=0; y<height; y++) {
      const ry = (1-(y+.5)*2/height+p[9])/p[5];
      for (let x=0; x<width; x++,i+=4) {
        const rx = ((x+.5)*2/width-1+p[8])/p[0];
        const dx = m[0]*rx+m[4]*ry-m[8];
        const dy = m[1]*rx+m[5]*ry-m[9];
        const dz = m[2]*rx+m[6]*ry-m[10];
        let u = .5 + Math.atan2(dx,-dz)/tau;
        const v = .5 - Math.atan2(dy,Math.sqrt(dx*dx+dz*dz))/Math.PI;
        if (!milky) u = (u-.5)*(1-OVERLAP)+.5;
        const a = pixel(map,u,v);
        let other = map, b = a, mix = 0;
        if (!milky && Math.min(u,1-u) < OVERLAP) {
          b = pixel(map,u+(u<.5 ? 1-OVERLAP : OVERLAP-1),v);
          mix = .5*(1-smooth(2*Math.min(u,1-u)/OVERLAP-1));
        } else if (front && dz<0) {
          const fx = dx/(-dz*fw), fy = (dy/(-dz)+.027)/FRONT_HEIGHT;
          const edge = Math.max(Math.abs(fx),Math.abs(fy));
          if (edge < .5) {
            other = front;
            b = pixel(front,.5+fx,.5-fy);
            mix = 1-smooth((edge-.378)/.122);
          }
        }
        const weight = milky ? .68 : smooth((Math.min(v,1-v)-.008)/.077);
        for (let k=0; k<3; k++) {
          data[i+k] = (map.data[a+k]*(1-mix)+other.data[b+k]*mix)*weight+(1<<k);
        }
        data[i+3] = 255;
      }
    }
    this.ctx.putImageData(this.buffer,0,0);
  }
}

