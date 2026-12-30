import * as THREE from 'three';

export function randomSequence(seed) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

export function createStars() {
  const random = randomSequence(2571);
  const count = 24500;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const phi = random() * 2 * Math.PI;
    const z = random() * 2 - 1;
    const rho = Math.sqrt(1 - z*z);
    const r = 4000 + 15000 * random();
    positions.set([Math.cos(phi)*rho*r, Math.sin(phi)*rho*r, r*z], i*3);
    seeds.set([random(), random()], i*2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 2));
  const material = new THREE.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, ratio: { value: 1 } },
    vertexShader: `
      attribute vec2 seed;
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
    `,
    fragmentShader: `
      varying vec3 light;
      varying float size, flare;
      void main() {
        vec2 p = abs(gl_PointCoord-.5) * size;
        float d = length(p);
        float intensity = exp(-d*d*(2.45-1.5*flare)) + .22*exp(-d*.76);
        intensity += flare*(.47*exp(-d*.49)+.58*exp(-min(p.x,p.y)*2.5-d*.32));
        gl_FragColor = vec4(light, intensity*(1.-smoothstep(.29,.5,d/size)));
      }
    `
  });
  const stars = new THREE.Points(geo, material);
  stars.renderOrder = -10;
  stars.frustumCulled = false;
  return stars;
}

