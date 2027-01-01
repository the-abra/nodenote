import { Vec2, ceilPowerOfTwo, srgbHexToRgb } from '../../kernel/math3d.js';
import { colors, hash } from '../../kernel/atlas.js';
import { compileProgram, getUniforms, getAttribs, createBuffer, bindAttrib } from './gl-context.js';

// Both rotations run at half the original speed. The camera, link pulses,
// stars and node growth each keep their own pace.
export const ARC_PERIOD = 1.4;
export const TUMBLE_PERIOD = 12;

// Two instanced draws render all the glowing cores and spinning arcs.
const common = `
  uniform mat4 projectionMatrix;
  uniform mat4 modelViewMatrix;
  uniform vec2 viewport;
  uniform float time;
  attribute vec3 position;
  attribute vec4 centreRadius;
  attribute vec3 tint;
  attribute vec3 state;
  varying vec3 ink;
  varying float opacity;

  vec4 nodeCenter() {
    ink = tint;
    opacity = state.y;
    return modelViewMatrix * vec4(centreRadius.xyz,1.);
  }
`;
const lightVertex = common + `
  varying vec2 delta;
  varying float radiusPx;
  varying float boost;
  void main() {
    vec4 p = nodeCenter();
    float px = viewport.y * projectionMatrix[1][1] * .5 / max(1., -p.z);
    radiusPx = max(4.,centreRadius.w*px);
    boost = state.z;
    delta = position.xy*3.2;
    p.xy += delta * radiusPx / px;
    gl_Position = projectionMatrix * p;
  }
`;
const lightFragment = `
  precision mediump float;
  varying vec3 ink;
  varying float opacity;
  varying vec2 delta;
  varying float radiusPx;
  varying float boost;
  void main() {
    float d2 = dot(delta, delta);
    if (d2 >= 2.4025) discard;
    float d = sqrt(d2);
    float r = max(.158,2.25/radiusPx);
    float edge = min(.12,.85/radiusPx);
    float core = 1.-smoothstep(r-edge,r+edge,d);
    float distance = max(0.,d-r);
    float glow = .61*exp(-distance*6.5) + .17*exp(-distance*2.45);
    glow *= 1.-smoothstep(.7,1.55,d);
    vec3 color = mix(ink,vec3(1.),.38*core);
    gl_FragColor = vec4(color, opacity * min(1.,core + glow*(1.+.5*boost)));
  }
`;

const arcsVertex = common + `
  attribute vec2 uv;
  attribute float axis;
  varying float distanceToLine;
  varying float width;
  const float PI = 3.14159265359;

  vec3 orient(vec2 p, float c, float s) {
    vec3 v = axis < .5 ? vec3(p,0.) : axis < 1.5 ? vec3(0.,p.y,p.x) : vec3(p.x,0.,-p.y);
    v.xz = mat2(c,-s,s,c) * v.xz;
    v.yz = mat2(c,s,-s,c) * v.yz;
    return v;
  }

  void main() {
    vec4 center = nodeCenter();
    float radius = centreRadius.w;
    float px = radius * viewport.y * projectionMatrix[1][1] * .5 / max(1.,-center.z);
    if (px <= 3. || center.z >= 0.) {
      gl_Position = vec4(2., 2., 2., 1.);
      return;
    }
    float phase = state.x;
    float spin = (time/${TUMBLE_PERIOD.toFixed(1)} + phase)*2.*PI;
    float c = cos(spin), s = sin(spin);
    float shift = axis < .5 ? 0. : axis < 1.5 ? .75 : .5;
    float angle = (uv.x-.25)*PI - (time/${ARC_PERIOD}+phase-shift)*2.*PI;
    vec2 point = vec2(cos(angle),sin(angle));
    vec3 p = orient(point,c,s);
    vec2 tangent = orient(vec2(-point.y,point.x),c,s).xy;
    vec2 normal = vec2(-tangent.y,tangent.x)/max(.001,length(tangent));
    width = clamp(px*.02,.47,1.26) + .1*state.z;
    distanceToLine = position.y * 2. * (width+1.5);
    gl_Position = projectionMatrix * center;
    gl_Position.xy += 2.*(px*p.xy + normal*distanceToLine)/viewport * gl_Position.w;
    opacity *= (.77 + .21*p.z) * smoothstep(3.,9.,px);
  }
`;
const arcsFragment = `
  precision mediump float;
  varying vec3 ink;
  varying float opacity;
  varying float distanceToLine;
  varying float width;
  void main() {
    float d = abs(distanceToLine);
    float intensity = 1.-smoothstep(max(0.,width-.52),width+.52,d);
    gl_FragColor = vec4(ink,opacity*(intensity+.09*exp(-d)));
  }
`;

const colorRgb = Object.fromEntries(
  Object.entries(colors).map(([k, v]) => [k, srgbHexToRgb(v.light)])
);

function buildRibbon(lite = false) {
  const positions = [], axes = [], uv = [], indices = [];
  const segments = lite ? 24 : 48;
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i <= segments; i++) {
      const a = axes.length;
      axes.push(k, k);
      positions.push(0, -.5, 0, 0, .5, 0);
      uv.push(i / segments, 0, i / segments, 1);
      if (i < segments) indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return {
    positions: new Float32Array(positions),
    axes: new Float32Array(axes),
    uv: new Float32Array(uv),
    indices: new Uint16Array(indices)
  };
}

const LIGHT_UNIFORMS = ['projectionMatrix', 'modelViewMatrix', 'viewport'];
const ARCS_UNIFORMS = ['projectionMatrix', 'modelViewMatrix', 'viewport', 'time'];
const SHARED_ATTRIBS = ['position', 'centreRadius', 'tint', 'state'];

export class NodeRenderer {
  constructor(gl, lite = false) {
    this.gl = gl;
    this.uniforms = { time: { value: 0 }, viewport: { value: new Vec2() } };
    this.light = { visible: false, geometry: { instanceCount: 0 } };
    this.arcs = { visible: false, geometry: { instanceCount: 0 } };
    this.capacity = 0;
    this.instanceCount = 0;

    this.lightProgram = compileProgram(gl, lightVertex, lightFragment);
    this.arcsProgram = compileProgram(gl, arcsVertex, arcsFragment);
    if (!this.lightProgram || !this.arcsProgram) return;

    this._lu = getUniforms(gl, this.lightProgram, LIGHT_UNIFORMS);
    this._au = getUniforms(gl, this.arcsProgram, ARCS_UNIFORMS);
    const la = getAttribs(gl, this.lightProgram, SHARED_ATTRIBS);
    const aa = getAttribs(gl, this.arcsProgram, [...SHARED_ATTRIBS, 'uv', 'axis']);

    this._bufs = {
      centreRadius: gl.createBuffer(),
      tint: gl.createBuffer(),
      state: gl.createBuffer()
    };

    const quadPos = new Float32Array([-0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 0]);
    const quadIdx = new Uint16Array([0, 2, 1, 2, 3, 1]);
    this.lightIndexCount = quadIdx.length;
    this.lightVao = gl.createVertexArray();
    gl.bindVertexArray(this.lightVao);
    bindAttrib(gl, la.position, createBuffer(gl, gl.ARRAY_BUFFER, quadPos), 3);
    createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, quadIdx);
    bindAttrib(gl, la.centreRadius, this._bufs.centreRadius, 4, 1);
    bindAttrib(gl, la.tint, this._bufs.tint, 3, 1);
    bindAttrib(gl, la.state, this._bufs.state, 3, 1);
    gl.bindVertexArray(null);

    const ribbon = buildRibbon(lite);
    this.arcsIndexCount = ribbon.indices.length;
    this.arcsVao = gl.createVertexArray();
    gl.bindVertexArray(this.arcsVao);
    bindAttrib(gl, aa.position, createBuffer(gl, gl.ARRAY_BUFFER, ribbon.positions), 3);
    bindAttrib(gl, aa.uv, createBuffer(gl, gl.ARRAY_BUFFER, ribbon.uv), 2);
    bindAttrib(gl, aa.axis, createBuffer(gl, gl.ARRAY_BUFFER, ribbon.axes), 1);
    createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, ribbon.indices);
    bindAttrib(gl, aa.centreRadius, this._bufs.centreRadius, 4, 1);
    bindAttrib(gl, aa.tint, this._bufs.tint, 3, 1);
    bindAttrib(gl, aa.state, this._bufs.state, 3, 1);
    gl.bindVertexArray(null);
  }

  allocate(size) {
    if (size <= this.capacity) return;
    this.capacity = ceilPowerOfTwo(Math.max(16, size));
    this._fullUpload = true;
    const gl = this.gl;
    this._arrays = {
      centreRadius: new Float32Array(this.capacity * 4),
      tint: new Float32Array(this.capacity * 3),
      state: new Float32Array(this.capacity * 3)
    };
    for (const [key, arr] of Object.entries(this._arrays)) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this._bufs[key]);
      gl.bufferData(gl.ARRAY_BUFFER, arr.byteLength, gl.DYNAMIC_DRAW);
    }
  }

  sync(nodes) {
    const visible = nodes.size > 0;
    this.light.visible = this.arcs.visible = visible;
    if (!visible) {
      this.instanceCount = this.light.geometry.instanceCount = this.arcs.geometry.instanceCount = 0;
      return;
    }
    this.allocate(nodes.size);
    const full = this._fullUpload || nodes.size !== this.instanceCount;
    const { centreRadius, tint, state } = this._arrays;
    let crFirst = Infinity, crLast = -1;
    let tFirst = Infinity, tLast = -1;
    let sFirst = Infinity, sLast = -1;
    const fround = Math.fround;
    let i = 0;
    for (const { position, view, color, id } of nodes.values()) {
      const rgb = colorRgb[color] || colorRgb.default;
      const o4 = i * 4, o3 = i * 3;
      const px = fround(position.x), py = fround(position.y), pz = fround(position.z), vr = fround(view.radius);
      view.radiusOffset = o4 + 3;
      if (full || centreRadius[o4] !== px || centreRadius[o4 + 1] !== py || centreRadius[o4 + 2] !== pz || centreRadius[o4 + 3] !== vr) {
        centreRadius[o4] = px; centreRadius[o4 + 1] = py; centreRadius[o4 + 2] = pz; centreRadius[o4 + 3] = vr;
        if (o4 < crFirst) crFirst = o4;
        if (o4 + 3 > crLast) crLast = o4 + 3;
      }
      const r = fround(rgb[0]), g = fround(rgb[1]), b = fround(rgb[2]);
      if (full || tint[o3] !== r || tint[o3 + 1] !== g || tint[o3 + 2] !== b) {
        tint[o3] = r; tint[o3 + 1] = g; tint[o3 + 2] = b;
        if (o3 < tFirst) tFirst = o3;
        if (o3 + 2 > tLast) tLast = o3 + 2;
      }
      const h = fround(view.hash ?? hash(id)), op = fround(view.opacity), act = Number(view.active);
      if (full || state[o3] !== h || state[o3 + 1] !== op || state[o3 + 2] !== act) {
        state[o3] = h; state[o3 + 1] = op; state[o3 + 2] = act;
        if (o3 < sFirst) sFirst = o3;
        if (o3 + 2 > sLast) sLast = o3 + 2;
      }
      i++;
    }
    this._fullUpload = false;
    this.instanceCount = this.light.geometry.instanceCount = this.arcs.geometry.instanceCount = i;
    const gl = this.gl;
    if (full) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this._bufs.centreRadius);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, centreRadius.subarray(0, i * 4));
      gl.bindBuffer(gl.ARRAY_BUFFER, this._bufs.tint);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, tint.subarray(0, i * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this._bufs.state);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, state.subarray(0, i * 3));
    } else {
      if (crFirst <= crLast) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this._bufs.centreRadius);
        gl.bufferSubData(gl.ARRAY_BUFFER, crFirst * 4, centreRadius, crFirst, crLast - crFirst + 1);
      }
      if (tFirst <= tLast) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this._bufs.tint);
        gl.bufferSubData(gl.ARRAY_BUFFER, tFirst * 4, tint, tFirst, tLast - tFirst + 1);
      }
      if (sFirst <= sLast) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this._bufs.state);
        gl.bufferSubData(gl.ARRAY_BUFFER, sFirst * 4, state, sFirst, sLast - sFirst + 1);
      }
    }
  }

  syncRadii(views) {
    if (!views.length || !this.instanceCount) return;
    const { centreRadius } = this._arrays;
    let first = centreRadius.length, last = 0;
    for (const view of views) {
      const offset = view.radiusOffset;
      first = Math.min(first, offset);
      last = Math.max(last, offset);
      centreRadius[offset] = view.radius;
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this._bufs.centreRadius);
    gl.bufferSubData(gl.ARRAY_BUFFER, first * 4, centreRadius, first, last - first + 1);
  }

  draw(gl, camera, time, width, height) {
    if (!this.light.visible || !this.instanceCount || !this.lightProgram || !this.arcsProgram) return 0;
    const proj = camera.projectionMatrix.elements;
    const mv = camera.matrixWorldInverse.elements;
    const lu = this._lu;
    gl.useProgram(this.lightProgram);
    gl.bindVertexArray(this.lightVao);
    gl.uniformMatrix4fv(lu.projectionMatrix, false, proj);
    gl.uniformMatrix4fv(lu.modelViewMatrix, false, mv);
    gl.uniform2f(lu.viewport, width, height);
    gl.drawElementsInstanced(gl.TRIANGLES, this.lightIndexCount, gl.UNSIGNED_SHORT, 0, this.instanceCount);

    const au = this._au;
    gl.useProgram(this.arcsProgram);
    gl.bindVertexArray(this.arcsVao);
    gl.uniformMatrix4fv(au.projectionMatrix, false, proj);
    gl.uniformMatrix4fv(au.modelViewMatrix, false, mv);
    gl.uniform2f(au.viewport, width, height);
    gl.uniform1f(au.time, time);
    gl.drawElementsInstanced(gl.TRIANGLES, this.arcsIndexCount, gl.UNSIGNED_SHORT, 0, this.instanceCount);

    gl.bindVertexArray(null);
    return 2;
  }
}
