import * as THREE from 'three';
import frontUrl from '../../assets/cirrus.webp';
import panoramaUrl from '../../assets/cirrus-360.webp';
import milkyUrl from '../../assets/milky-way-4k.webp';

export const skySources = {
  cirrus: panoramaUrl,
  front: frontUrl,
  milky: milkyUrl
};

// Angles are fixed in world space. A high-resolution front field preserves
// the opening view; the complete 2:1 panorama extends around and above it.
export const FRONT_HEIGHT = .90;
export const OVERLAP = .12;
// On portrait screens keep both wisps in the first field of view. Once
// framed, this patch stays attached to the same longitude as the panorama.
export const frontWidth = aspect => Math.min(1.61, Math.max(.53, aspect * 1.16));

const vertexShader = `
  varying vec3 direction;
  varying vec2 atlas;
  void main() {
    direction = position;
    atlas = vec2(1.-uv.x,uv.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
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

export class SkyDome {
  constructor(scene, wake) {
    this.wake = wake;
    this.uniforms = {panorama:{value:null},front:{value:null},milkyWay:{value:false},fieldWidth:{value:1.61}};
    this.loader = new THREE.TextureLoader();
    this.maps = {};
    // phiStart places the rear join at +Z. The camera starts facing -Z.
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(48000,128,64,Math.PI*.5),
      new THREE.ShaderMaterial({
        vertexShader, fragmentShader, uniforms:this.uniforms,
        side:THREE.BackSide, depthWrite:false, depthTest:false
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -100;
    scene.add(this.mesh);
  }

  texture(name) {
    if (!this.maps[name]) {
      const map = this.loader.load(skySources[name],this.wake);
      map.wrapS = name === 'milky' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      this.maps[name] = map;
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
    }
    if (name !== 'cirrus' && this.maps.cirrus) {
      this.maps.cirrus.dispose();
      delete this.maps.cirrus;
    }
  }
}

