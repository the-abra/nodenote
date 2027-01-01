import { Mat4, Vec3 } from '../../kernel/math3d.js';
import { compileProgram, getUniforms, getAttribs, createBuffer, bindAttrib, loadTexture } from './gl-context.js';
import frontUrl from '../../assets/cirrus.webp';
import panoramaUrl from '../../assets/cirrus-360.webp';
import milkyUrl from '../../assets/milky-way-4k.webp';
import milky2kUrl from '../../assets/milky-way-2k.webp';

export const skySources = {
  cirrus: panoramaUrl,
  front: frontUrl,
  milky: milkyUrl,
  milky2k: milky2kUrl
};

// Angles are fixed in world space. A high-resolution front field preserves
// the opening view; the complete 2:1 panorama extends around and above it.
export const FRONT_HEIGHT = .90;
export const OVERLAP = .12;
// On portrait screens keep both wisps in the first field of view. Once
// framed, this patch stays attached to the same longitude as the panorama.
export const frontWidth = aspect => Math.min(1.61, Math.max(.53, aspect * 1.16));

const vertexShader = `
  attribute vec3 position;
  attribute vec2 uv;
  uniform mat4 viewProjectionMatrix;
  varying vec3 direction;
  varying vec2 atlas;
  void main() {
    direction = position;
    atlas = vec2(1.-uv.x,uv.y);
    gl_Position = viewProjectionMatrix * vec4(position,1.);
    gl_Position.z = gl_Position.w;
  }
`;
const fragmentShader = `
  varying vec3 direction;
  varying vec2 atlas;
  uniform sampler2D panorama;
  uniform sampler2D front;
  uniform bool milkyWay;
  uniform float fieldWidth;
  const float overlap = ${OVERLAP};
  void main() {
    if (milkyWay) {
      gl_FragColor = vec4(texture2D(panorama,atlas).rgb * .68 + vec3(.004,.008,.015), 1.);
      return;
    }

    // Blend the longitudes on either side of the rear meridian. The
    // endpoints and their derivatives coincide, even for non-tiled art.
    float s = (atlas.x-.5)*(1.-overlap)+.5;
    vec3 sky = texture2D(panorama,vec2(s,atlas.y)).rgb;
    float longitude = min(s,1.-s);
    if (longitude < overlap) {
      float opposite = s + (s < .5 ? 1.-overlap : overlap-1.);
      vec3 other = texture2D(panorama,vec2(opposite,atlas.y)).rgb;
      sky = mix(sky,other,.5*(1.-smoothstep(overlap*.5,overlap,longitude)));
    }

    vec2 uv = .5 + (direction.xy/max(1.,-direction.z) + vec2(0.,.027)) / vec2(fieldWidth,${FRONT_HEIGHT});
    float edge = max(abs(uv.x-.5),abs(uv.y-.5));
    if (direction.z < 0. && edge < .5) {
      vec3 field = texture2D(front,uv).rgb;
      sky = mix(field,sky,smoothstep(.378,.5,edge));
    }
    float latitude = min(atlas.y,1.-atlas.y);
    sky = mix(vec3(.009,.016,.032),sky,smoothstep(.008,.085,latitude));
    gl_FragColor = vec4(sky + vec3(.003,.007,.016),1.);
  }
`;

function buildSphere(radius, wSeg, hSeg, phiStart) {
  const positions = [], uvs = [], indices = [];
  for (let iy = 0; iy <= hSeg; iy++) {
    const v = iy / hSeg;
    const uOffset = iy === 0 ? 0.5 / wSeg : iy === hSeg ? -0.5 / wSeg : 0;
    const theta = v * Math.PI;
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    for (let ix = 0; ix <= wSeg; ix++) {
      const u = ix / wSeg;
      const phi = phiStart + u * Math.PI * 2;
      positions.push(-radius * Math.cos(phi) * sinT, radius * cosT, radius * Math.sin(phi) * sinT);
      uvs.push(u + uOffset, 1 - v);
    }
  }
  for (let iy = 0; iy < hSeg; iy++) {
    for (let ix = 0; ix < wSeg; ix++) {
      const a = iy * (wSeg + 1) + ix + 1;
      const b = iy * (wSeg + 1) + ix;
      const c = (iy + 1) * (wSeg + 1) + ix;
      const d = (iy + 1) * (wSeg + 1) + ix + 1;
      if (iy !== 0) indices.push(a, b, d);
      if (iy !== hSeg - 1) indices.push(b, c, d);
    }
  }
  return {
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices)
  };
}

export class SkyDome {
  constructor(gl, wake, lite = false) {
    this.gl = gl;
    this.wake = wake;
    this.lite = lite;
    this.uniforms = { panorama: { value: null }, front: { value: null }, milkyWay: { value: false }, fieldWidth: { value: 1.61 } };
    this.maps = {};
    this.mesh = {
      visible: true,
      position: new Vec3(),
      geometry: { parameters: { phiLength: Math.PI * 2, thetaLength: Math.PI } }
    };
    this._mv = new Mat4();
    this._mvp = new Mat4();
    this._translate = new Mat4();

    this.program = compileProgram(gl, vertexShader, fragmentShader);
    if (!this.program) return;
    this._u = getUniforms(gl, this.program, ['viewProjectionMatrix', 'panorama', 'front', 'milkyWay', 'fieldWidth']);
    gl.useProgram(this.program);
    gl.uniform1i(this._u.panorama, 0);
    gl.uniform1i(this._u.front, 1);
    const attribs = getAttribs(gl, this.program, ['position', 'uv']);
    const geo = buildSphere(48000, lite ? 32 : 64, lite ? 16 : 32, Math.PI * 0.5);
    this.indexCount = geo.indices.length;

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const posBuf = createBuffer(gl, gl.ARRAY_BUFFER, geo.positions);
    const uvBuf = createBuffer(gl, gl.ARRAY_BUFFER, geo.uvs);
    createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, geo.indices);
    bindAttrib(gl, attribs.position, posBuf, 3);
    bindAttrib(gl, attribs.uv, uvBuf, 2);
    gl.bindVertexArray(null);
  }

  texture(name) {
    if (!this.maps[name]) {
      const src = this.lite && name === 'milky' ? skySources.milky2k : skySources[name];
      const wrapS = name === 'milky' ? this.gl.REPEAT : this.gl.CLAMP_TO_EDGE;
      this.maps[name] = loadTexture(this.gl, src, wrapS, this.wake);
    }
    return this.maps[name];
  }

  select(name) {
    this.mesh.visible = name !== 'void';
    this.uniforms.milkyWay.value = name === 'milky';
    this.uniforms.panorama.value = this.mesh.visible ? this.texture(name) : null;
    if (name === 'cirrus') this.uniforms.front.value = this.texture('front');
    if (name !== 'cirrus' && this.maps.front) {
      this.maps.front.dispose();
      delete this.maps.front;
      this.uniforms.front.value = null;
    }
    if (name !== 'cirrus' && this.maps.cirrus) {
      this.maps.cirrus.dispose();
      delete this.maps.cirrus;
    }
    if (name !== 'milky' && this.maps.milky) {
      this.maps.milky.dispose();
      delete this.maps.milky;
    }
  }

  draw(gl, camera) {
    if (!this.mesh.visible || !this.program || !this.uniforms.panorama.value) return 0;
    this._translate.identity().setPosition(this.mesh.position);
    this._mv.multiplyMatrices(camera.matrixWorldInverse, this._translate);
    this._mvp.multiplyMatrices(camera.projectionMatrix, this._mv);

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);

    gl.uniformMatrix4fv(this._u.viewProjectionMatrix, false, this._mvp.elements);
    gl.uniform1i(this._u.milkyWay, this.uniforms.milkyWay.value ? 1 : 0);
    gl.uniform1f(this._u.fieldWidth, this.uniforms.fieldWidth.value);

    const pano = this.uniforms.panorama.value;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, pano.handle);
    if (!this.uniforms.milkyWay.value) {
      const front = this.uniforms.front.value || pano;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, front.handle);
    }

    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    return 1;
  }
}
