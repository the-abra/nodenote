import * as THREE from 'three';
import { colors, hash } from '../../kernel/atlas.js';

// Both rotations run at half the original speed. The camera, link pulses,
// stars and node growth each keep their own pace.
export const ARC_PERIOD = 1.4;
export const TUMBLE_PERIOD = 12;

// Two instanced draws render all the glowing cores and spinning arcs.
const common = `
  uniform vec2 viewport;
  uniform float time;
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
  varying vec3 ink;
  varying float opacity;
  varying vec2 delta;
  varying float radiusPx;
  varying float boost;
  void main() {
    float d = length(delta);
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

function ribbon() {
  const positions = [], axes = [], uv = [], indices = [];
  const segments = 48;
  for (let k=0; k<3; k++) {
    for (let i=0; i<=segments; i++) {
      const a = axes.length;
      axes.push(k,k);
      positions.push(0,-.5,0,0,.5,0);
      uv.push(i/segments,0,i/segments,1);
      if (i < segments) indices.push(a,a+1,a+2, a+1,a+3,a+2);
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('axis',new THREE.Float32BufferAttribute(axes,1));
  return geo;
}

export class NodeRenderer {
  constructor(scene) {
    this.uniforms = {time:{value:0},viewport:{value:new THREE.Vector2()}};
    const layer = (geo,vertexShader,fragmentShader) => {
      const mat = new THREE.ShaderMaterial({
        uniforms:this.uniforms, vertexShader, fragmentShader, transparent:true,
        blending:THREE.AdditiveBlending, depthWrite:false,
        side:THREE.DoubleSide, forceSinglePass:true
      });
      const mesh = new THREE.Mesh(geo,mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    const quad = new THREE.PlaneGeometry();
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(quad.index);
    geo.setAttribute('position',quad.attributes.position);
    this.light = layer(geo, lightVertex, lightFragment);
    this.arcs = layer(ribbon(), arcsVertex, arcsFragment);
    this.capacity = 0;
  }

  allocate(size) {
    if (size <= this.capacity) return;
    this.capacity = THREE.MathUtils.ceilPowerOfTwo(Math.max(16,size));
    this.light.geometry.dispose();
    this.arcs.geometry.dispose();
    for (const [key,dim] of [['centreRadius',4],['tint',3],['state',3]]) {
      const buffer = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity*dim),dim);
      buffer.setUsage(THREE.DynamicDrawUsage);
      this.light.geometry.setAttribute(key,buffer);
      this.arcs.geometry.setAttribute(key,buffer);
    }
  }

  sync(nodes) {
    this.light.visible = this.arcs.visible = nodes.size > 0;
    if (!nodes.size) return;
    this.allocate(nodes.size);
    const { centreRadius, tint, state } = this.light.geometry.attributes;
    let i = 0;
    for (const {position,view,color,id} of nodes.values()) {
      const hex = parseInt(colors[color].light.substring(1),16);
      centreRadius.setXYZW(i,position.x,position.y,position.z,view.radius);
      tint.setXYZ(i,(hex>>16)/255,((hex>>8)&255)/255,(hex&255)/255);
      state.setXYZ(i,hash(id),view.opacity,Number(view.active));
      i++;
    }
    this.light.geometry.instanceCount = this.arcs.geometry.instanceCount = i;
    centreRadius.needsUpdate = tint.needsUpdate = state.needsUpdate = true;
  }
}

