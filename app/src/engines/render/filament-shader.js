import * as THREE from 'three';
import { colors, hash } from '../../kernel/atlas.js';

// One subdivided ribbon, instanced once per connection. The vertex shader
// gives the Bézier curve a CSS-pixel width independent of the camera.
const vertexShader = `
  attribute vec3 start, finish, mid, colorA, colorB;
  attribute vec2 style;
  uniform vec2 viewport;
  varying vec3 tint;
  varying vec4 path;
  varying float intensity;

  void main() {
    mat4 mvp = projectionMatrix * viewMatrix;
    float t = uv.x;
    vec4 a = mvp * vec4(start, 1.);
    vec4 b = mvp * vec4(finish, 1.);
    vec4 c = mvp * vec4(mid, 1.);
    vec4 n = mix(a,c,t), m = mix(c,b,t);
    vec4 center = mix(n, m, t);
    vec2 dir = (m.xy*n.w - n.xy*m.w) * viewport;
    vec2 normal = vec2(-dir.y,dir.x) / max(.00001, length(dir));
    float width = position.y * 12.;
    center.xy += normal * (2.*width / viewport) * center.w;
    gl_Position = center;
    tint = mix(colorA, colorB, t);
    path = vec4(t, width, length((a.xy/max(a.w,1.)-b.xy/max(b.w,1.))*viewport)*.5, style.x);
    intensity = style.y;
  }
`;
const fragmentShader = `
  uniform float time;
  varying vec3 tint;
  varying vec4 path;
  varying float intensity;

  void main() {
    float x = path.x, d = abs(path.y), lengthPx = path.z;
    float phase = fract(time*(.062+path.w*.06)+path.w*5.);
    float p = (x-phase)*lengthPx;
    float spark = exp(-.58*(p*p+d*d));
    float glow = exp(-length(vec2(p,path.y))*.6);
    float tail = exp(-abs(p)*(.076+.2*step(0.,p)));
    float line = 1.-smoothstep(.13,.96,d);
    float a = line*(.47+.37*tail)+.12*exp(-d*.54) + spark + .46*glow;
    gl_FragColor = vec4(mix(tint,vec3(.98,1.,1.), .13 + .7*tail), a*intensity);
  }
`;

const tint = new THREE.Color();
function setTint(attr, i, node) {
  tint.set(colors[node.color].light).convertLinearToSRGB();
  attr.setXYZ(i, tint.r, tint.g, tint.b);
}

export function controlPoint(a, b, phase, point) {
  const bend = (phase > .5 ? 1 : -1) * (.12 + phase * .18);
  point.x = (a.x+b.x)*.5 + (b.y-a.y)*bend;
  point.y = (a.y+b.y)*.5 - (b.x-a.x)*bend;
  point.z = (a.z+b.z)*.5 + (phase-.5)*Math.hypot(b.y-a.y,b.x-a.x)*.42;
  return point;
}

export class Filaments {
  constructor(scene) {
    this.uniforms = { viewport: {value: new THREE.Vector2()}, time: {value: 0} };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader, fragmentShader, transparent: true,
      depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.AdditiveBlending
    });
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -2;
    this.mesh.visible = false;
    this.capacity = 0;
    this.mid = new THREE.Vector3();
    scene.add(this.mesh);
  }

  allocate(count) {
    if (count <= this.capacity) return;
    this.capacity = THREE.MathUtils.ceilPowerOfTwo(Math.max(16, count));
    this.mesh.geometry.dispose();
    const ribbon = new THREE.PlaneGeometry(1, 1, 48, 1);
    const geo = this.mesh.geometry = new THREE.InstancedBufferGeometry();
    geo.setIndex(ribbon.index);
    geo.setAttribute('position', ribbon.attributes.position);
    geo.setAttribute('uv', ribbon.attributes.uv);
    for (const key of ['start', 'finish', 'mid', 'colorA', 'colorB', 'style']) {
      const n = key === 'style' ? 2 : 3;
      geo.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(n*this.capacity), n).setUsage(THREE.DynamicDrawUsage));
    }
  }

  sync(nodes, connections, show) {
    this.mesh.visible = show && connections.size > 0;
    if (!this.mesh.visible) return;
    this.allocate(connections.size);
    const geo = this.mesh.geometry;
    const {start, finish, mid, colorA, colorB, style} = geo.attributes;
    let i = 0;
    const strength = Math.min(1, Math.sqrt(35 / connections.size));
    for (const link of connections.values()) {
      const a = nodes.get(link.fromId), b = nodes.get(link.toId);
      const p = a.position, q = b.position;
      const phase = hash(link.id);
      const m = controlPoint(p, q, phase, this.mid);
      start.setXYZ(i, p.x, p.y, p.z);
      finish.setXYZ(i, q.x, q.y, q.z);
      mid.setXYZ(i, m.x, m.y, m.z);
      setTint(colorA, i, a);
      setTint(colorB, i, b);
      const opacity = Math.min(a.view.opacity, b.view.opacity);
      const active = a.view.active || b.view.active;
      style.setXY(i, phase, opacity * (active ? 1.65 : strength));
      i++;
    }
    geo.instanceCount = i;
    for (const attr of [start, finish, mid, colorA, colorB, style]) attr.needsUpdate = true;
  }
}

