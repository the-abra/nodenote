import { Vec2, Vec3, ceilPowerOfTwo, srgbHexToRgb } from '../../kernel/math3d.js';
import { colors, hash } from '../../kernel/atlas.js';
import { compileProgram, getUniforms, getAttribs, createBuffer, bindAttrib } from './gl-context.js';

// One subdivided ribbon, instanced once per connection. The vertex shader
// gives the Bézier curve a CSS-pixel width independent of the camera.
const vertexShader = `
  attribute vec3 position;
  attribute vec2 uv;
  attribute vec3 start, finish, mid, colorA, colorB;
  attribute vec2 style;
  uniform mat4 projectionMatrix;
  uniform mat4 viewMatrix;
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

// Matches Three.js Color.set(hex).convertLinearToSRGB() round-trip back to sRGB 0..1.
const colorRgb = Object.fromEntries(
  Object.entries(colors).map(([k, v]) => [k, srgbHexToRgb(v.light)])
);

export function controlPoint(a, b, phase, point) {
  const bend = (phase > .5 ? 1 : -1) * (.12 + phase * .18);
  point.x = (a.x + b.x) * .5 + (b.y - a.y) * bend;
  point.y = (a.y + b.y) * .5 - (b.x - a.x) * bend;
  point.z = (a.z + b.z) * .5 + (phase - .5) * Math.hypot(b.y - a.y, b.x - a.x) * .42;
  return point;
}

function buildRibbon(segments) {
  const positions = [], uvs = [], indices = [];
  for (let iy = 0; iy <= 1; iy++) {
    const y = 0.5 - iy;
    const v = 1 - iy;
    for (let ix = 0; ix <= segments; ix++) {
      const u = ix / segments;
      positions.push(u - 0.5, y, 0);
      uvs.push(u, v);
    }
  }
  const stride = segments + 1;
  for (let ix = 0; ix < segments; ix++) {
    const a = ix, b = ix + stride, c = b + 1, d = ix + 1;
    indices.push(a, b, d, b, c, d);
  }
  return {
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices)
  };
}

const INSTANCE_FIELDS = [['start', 3], ['finish', 3], ['mid', 3], ['colorA', 3], ['colorB', 3], ['style', 2]];

export class Filaments {
  constructor(gl, lite = false) {
    this.gl = gl;
    this.lite = lite;
    this.uniforms = { viewport: { value: new Vec2() }, time: { value: 0 } };
    this.mesh = { visible: false, geometry: { instanceCount: 0 } };
    this.capacity = 0;
    this.instanceCount = 0;
    this.mid = new Vec3();

    this.program = compileProgram(gl, vertexShader, fragmentShader);
    if (!this.program) return;
    this._u = getUniforms(gl, this.program, ['projectionMatrix', 'viewMatrix', 'viewport', 'time']);
    const attribs = getAttribs(gl, this.program, ['position', 'uv', 'start', 'finish', 'mid', 'colorA', 'colorB', 'style']);

    const ribbon = buildRibbon(lite ? 24 : 48);
    this.indexCount = ribbon.indices.length;
    this._bufs = {};

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    bindAttrib(gl, attribs.position, createBuffer(gl, gl.ARRAY_BUFFER, ribbon.positions), 3);
    bindAttrib(gl, attribs.uv, createBuffer(gl, gl.ARRAY_BUFFER, ribbon.uvs), 2);
    createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, ribbon.indices);
    for (const [key, dim] of INSTANCE_FIELDS) {
      this._bufs[key] = gl.createBuffer();
      bindAttrib(gl, attribs[key], this._bufs[key], dim, 1);
    }
    gl.bindVertexArray(null);
  }

  allocate(count) {
    if (count <= this.capacity) return;
    this.capacity = ceilPowerOfTwo(Math.max(16, count));
    const gl = this.gl;
    this._arrays = {};
    for (const [key, dim] of INSTANCE_FIELDS) {
      const arr = new Float32Array(dim * this.capacity);
      this._arrays[key] = arr;
      gl.bindBuffer(gl.ARRAY_BUFFER, this._bufs[key]);
      gl.bufferData(gl.ARRAY_BUFFER, arr.byteLength, gl.DYNAMIC_DRAW);
    }
  }

  sync(nodes, connections, show) {
    this.mesh.visible = show && connections.size > 0;
    if (!this.mesh.visible) {
      this.instanceCount = this.mesh.geometry.instanceCount = 0;
      return;
    }
    this.allocate(connections.size);
    const { start, finish, mid, colorA, colorB, style } = this._arrays;
    let i = 0;
    const strength = Math.min(1, Math.sqrt(35 / connections.size));
    for (const link of connections.values()) {
      const a = nodes.get(link.fromId), b = nodes.get(link.toId);
      const p = a.position, q = b.position;
      const phase = hash(link.id);
      const m = controlPoint(p, q, phase, this.mid);
      const cA = colorRgb[a.color] || colorRgb.default;
      const cB = colorRgb[b.color] || colorRgb.default;
      const o3 = i * 3, o2 = i * 2;
      start[o3] = p.x; start[o3 + 1] = p.y; start[o3 + 2] = p.z;
      finish[o3] = q.x; finish[o3 + 1] = q.y; finish[o3 + 2] = q.z;
      mid[o3] = m.x; mid[o3 + 1] = m.y; mid[o3 + 2] = m.z;
      colorA[o3] = cA[0]; colorA[o3 + 1] = cA[1]; colorA[o3 + 2] = cA[2];
      colorB[o3] = cB[0]; colorB[o3 + 1] = cB[1]; colorB[o3 + 2] = cB[2];
      const opacity = Math.min(a.view.opacity, b.view.opacity);
      const active = a.view.active || b.view.active;
      style[o2] = phase;
      style[o2 + 1] = opacity * (active ? 1.65 : strength);
      i++;
    }
    this.instanceCount = this.mesh.geometry.instanceCount = i;
    const gl = this.gl;
    for (const [key, dim] of INSTANCE_FIELDS) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this._bufs[key]);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this._arrays[key].subarray(0, i * dim));
    }
  }

  draw(gl, camera, time, width, height) {
    if (!this.mesh.visible || !this.instanceCount || !this.program) return 0;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    gl.uniformMatrix4fv(this._u.projectionMatrix, false, camera.projectionMatrix.elements);
    gl.uniformMatrix4fv(this._u.viewMatrix, false, camera.matrixWorldInverse.elements);
    gl.uniform2f(this._u.viewport, width, height);
    gl.uniform1f(this._u.time, time);

    gl.drawElementsInstanced(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0, this.instanceCount);
    gl.bindVertexArray(null);
    return 1;
  }
}
