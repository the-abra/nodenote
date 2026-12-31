import { compileProgram, getUniforms, getAttribs, createBuffer, bindAttrib } from './gl-context.js';

export function randomSequence(seed) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

const vertexShader = `
  attribute vec3 position;
  attribute vec2 seed;
  uniform mat4 projectionMatrix;
  uniform mat4 viewMatrix;
  uniform vec3 cameraPosition;
  uniform float time, ratio;
  varying vec3 light;
  varying float size, flare;
  void main() {
    vec3 pos = position + cameraPosition * .88;
    gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.);
    flare = smoothstep(.977,1.,seed.x);
    size = (1.45 + 2.1*seed.x*seed.x + 15.*flare);
    gl_PointSize = size * ratio;
    float twinkle = .85 + .15*sin(seed.y*240.+time*(.4+seed.x));
    vec3 tint = mix(vec3(.51,.72,1.),vec3(.99,.95,.87),seed.y);
    light = tint * twinkle * (.26 + seed.x*.7 + flare*.43);
  }
`;

const fragmentShader = `
  varying vec3 light;
  varying float size, flare;
  void main() {
    vec2 p = abs(gl_PointCoord-.5) * size;
    float d = length(p);
    float intensity = exp(-d*d*(2.45-1.5*flare)) + .22*exp(-d*.76);
    intensity += flare*(.47*exp(-d*.49)+.58*exp(-min(p.x,p.y)*2.5-d*.32));
    gl_FragColor = vec4(light, intensity*(1.-smoothstep(.29,.5,d/size)));
  }
`;

export class Starfield {
  constructor(gl, lite = false) {
    const random = randomSequence(2571);
    this.count = lite ? 160 : 24500;
    const positions = new Float32Array(this.count * 3);
    const seeds = new Float32Array(this.count * 2);
    for (let i = 0; i < this.count; i++) {
      const phi = random() * 2 * Math.PI;
      const z = random() * 2 - 1;
      const rho = Math.sqrt(1 - z * z);
      const r = 4000 + 15000 * random();
      positions.set([Math.cos(phi) * rho * r, Math.sin(phi) * rho * r, r * z], i * 3);
      seeds.set([random(), random()], i * 2);
    }

    this.material = { uniforms: { time: { value: 0 }, ratio: { value: 1 } } };
    this.program = compileProgram(gl, vertexShader, fragmentShader);
    if (!this.program) return;
    this._u = getUniforms(gl, this.program, ['projectionMatrix', 'viewMatrix', 'cameraPosition', 'time', 'ratio']);
    const attribs = getAttribs(gl, this.program, ['position', 'seed']);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    bindAttrib(gl, attribs.position, createBuffer(gl, gl.ARRAY_BUFFER, positions), 3);
    bindAttrib(gl, attribs.seed, createBuffer(gl, gl.ARRAY_BUFFER, seeds), 2);
    gl.bindVertexArray(null);
  }

  draw(gl, camera, time, ratio) {
    if (!this.program) return 0;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    gl.uniformMatrix4fv(this._u.projectionMatrix, false, camera.projectionMatrix.elements);
    gl.uniformMatrix4fv(this._u.viewMatrix, false, camera.matrixWorldInverse.elements);
    gl.uniform3f(this._u.cameraPosition, camera.position.x, camera.position.y, camera.position.z);
    gl.uniform1f(this._u.time, time);
    gl.uniform1f(this._u.ratio, ratio);

    gl.drawArrays(gl.POINTS, 0, this.count);
    gl.bindVertexArray(null);
    return 1;
  }
}
