import { Mat4, PerspectiveCamera, Vec3, clamp } from '../../kernel/math3d.js';
import { OrbitControls } from './orbit-controls.js';
import { NodeRenderer } from './node-shader.js';
import { SkyDome, frontWidth } from './sky-engine.js';
import { Starfield } from './starfield.js';
import { Filaments } from './filament-shader.js';
import { CanvasAtlas } from './canvas-fallback.js';
import { placeExample } from '../../kernel/atlas.js';
import { isLowPower } from '../../kernel/perf.js';

const origin = new Vec3();
const min = new Vec3(), max = new Vec3();
const offset = new Vec3();
const field = Math.tan(22 * Math.PI / 180);

export class Scene3DManager {
  constructor(prefs) {
    this.prefs = prefs;
    this.camera = new PerspectiveCamera(44, 1, .5, 80000);
    this.camera.position.set(0, 0, 1000);
    this.homeDistance = 1000;
    this.homeTarget = new Vec3();
    this.canvas = document.createElement('canvas');
    document.querySelector('#webgl-container').append(this.canvas);
    this.zoomLabel = document.querySelector('#zoom-value');
    this.animate = this.animate.bind(this);
    this.wake = this.wake.bind(this);
    this.clock = 0;
    this.lastFrame = 0;
    this.frame = 0;
    this.projection = new Mat4();

    this.lite = isLowPower();
    const gl = this.canvas.getContext('webgl2', {
      antialias: !this.lite,
      alpha: false,
      powerPreference: this.lite ? 'low-power' : 'default'
    });
    if (gl) {
      this.gl = gl;
      this.renderer = { info: { render: { calls: 0 } } };
      gl.clearColor(3 / 255, 6 / 255, 11 / 255, 1);
      this.sky = new SkyDome(gl, this.wake, this.lite);
      this.stars = new Starfield(gl, this.lite);
      this.cores = new NodeRenderer(gl, this.lite);
      this.filaments = new Filaments(gl, this.lite);
      this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
      this.canvas.addEventListener('webglcontextrestored', () => {
        this.lost = false;
        this.invalidate();
      });
    } else {
      // Keep the same perspective camera, controls and note interactions.
      this.fallback = new CanvasAtlas(this.canvas, this.wake);
      this.sky = this.fallback.sky;
    }
    this.controls = new OrbitControls(this.camera, this.canvas);
    Object.assign(this.controls, {
      enableDamping: true, dampingFactor: .12,
      minDistance: 85, maxDistance: 30000, rotateSpeed: .61,
      autoRotateSpeed: .54, zoomSpeed: .89
    });
    this.controls.addEventListener('start', () => {
      this.flight = null;
      this.returnPose = null;
      this.wake();
    });
    this.controls.addEventListener('change', () => {
      this.moving = true;
      this.request();
    });
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stop();
      else this.wake();
    });
    this.resize();
  }

  resize() {
    // Skip expensive WebGL resize/focus while the fullscreen mobile editor is open (soft keyboard animation).
    if (this.lite && this.nodeManager?.markdownModal?.activeNodeId && this.nodeManager.markdownModal.mode === 'edit') {
      this.deferredResize = true;
      return;
    }
    this.deferredResize = false;
    const width = this.width = window.innerWidth;
    const height = this.height = window.innerHeight;
    const maxDpr = this.lite ? 1 : 2;
    const maxPx = this.lite ? 1100000 : 3700000;
    const ratio = Math.min(devicePixelRatio || 1, maxDpr, Math.sqrt(maxPx / (width * height)));
    this.camera.setViewOffset(width, height, 0, Math.round(height * .033), width, height);
    if (this.gl) {
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
      this.canvas.style.width = width + 'px';
      this.canvas.style.height = height + 'px';
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this.sky.uniforms.fieldWidth.value = frontWidth(this.camera.aspect);
      this.stars.material.uniforms.ratio.value = ratio;
      this.cores.uniforms.viewport.value.set(width, height);
      this.filaments.uniforms.viewport.value.set(width, height);
    } else {
      this.fallback.resize(width, height, ratio);
    }
    if (this.nodeManager) {
      const inOverview = this.controls.target.distanceTo(this.homeTarget) < 1 && Math.abs(this.controls.getDistance() - this.homeDistance) < 1;
      if (this.nodeManager.framed) placeExample(this.nodeManager.nodes, width, height);
      this.measureHome();
      if (this.nodeManager.markdownModal?.node) this.focus(this.nodeManager.markdownModal.node, 0);
      else if (inOverview) this.home(false);
      this.invalidate();
    }
  }

  measureHome() {
    const { nodes, framed } = this.nodeManager;
    const center = this.homeTarget.set(0, 0, 0);
    if (framed || !nodes.size) {
      this.homeDistance = 1000;
    } else {
      min.setScalar(Infinity);
      max.setScalar(-Infinity);
      for (const node of nodes.values()) {
        min.min(node.position);
        max.max(node.position);
      }
      center.addVectors(min, max).multiplyScalar(.5);
      let distance = 540;
      for (const node of nodes.values()) {
        const r = node.view.radius * 1.22;
        offset.subVectors(node.position, center);
        const dx = (Math.abs(offset.x) + r) / (field * this.camera.aspect * .75);
        const dy = (Math.abs(offset.y) + r) / (field * .61);
        distance = Math.max(distance, offset.z + Math.max(dx, dy));
      }
      this.homeDistance = distance;
    }
    this.controls.maxDistance = Math.max(30000, this.homeDistance * 2);
  }

  home(animate = true) {
    this.returnPose = null;
    this.measureHome();
    const target = this.homeTarget.clone();
    this.flyCameraTo(target.clone().add(new Vec3(0, 0, this.homeDistance)), target, animate ? 650 : 0);
  }

  flyCameraTo(position, target = origin, duration = 710) {
    this.flight = null;
    if (!duration || !this.prefs.motion) {
      this.controls.target.copy(target);
      this.camera.position.copy(position);
      this.controls.update();
    } else {
      this.flight = {
        from: this.camera.position.clone(), look: this.controls.target.clone(),
        to: position, target, start: performance.now(), duration
      };
    }
    this.wake();
  }

  zoom(factor) {
    const target = this.controls.target.clone();
    const ray = this.camera.position.clone().sub(target);
    const distance = this.flight?.to.distanceTo(this.flight.target) ?? ray.length();
    ray.setLength(clamp(distance * factor, this.controls.minDistance, this.controls.maxDistance));
    this.flyCameraTo(ray.add(target), target, 260);
  }

  focus(node, duration) {
    const inspecting = Boolean(this.nodeManager.markdownModal?.activeNodeId);
    const sheet = this.width <= 850;
    if (inspecting && !this.returnPose) {
      this.returnPose = {
        position: this.camera.position.clone(), target: this.controls.target.clone(),
        inOverview: this.controls.target.distanceTo(this.homeTarget) < 1 && Math.abs(this.controls.getDistance() - this.homeDistance) < 1
      };
    }
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const target = new Vec3().copy(node.position);
    let area = Math.min(this.width, this.height);
    let shift = 0;
    if (inspecting) {
      const panel = document.querySelector('#markdown-modal');
      if (sheet) {
        area = Math.max(96, this.height - panel.offsetHeight);
        shift = this.height * .467 - (area + 22) * .5;
      } else {
        area = Math.min(this.height, this.width - panel.offsetWidth - 36);
        shift = panel.offsetWidth * .5 + 9;
        this.readingWidth = this.width - panel.offsetWidth - 18;
        document.body.style.setProperty('--reading-width', this.readingWidth + 'px');
      }
    }
    const scale = area / this.height;
    // The phone drawer leaves a shallow strip. Use its height so opening a
    // well-connected note still enlarges it, with room for the outer arcs.
    const size = inspecting && sheet ? 3.75 : 9.2;
    const distance = Math.max(this.controls.minDistance, node.view.radius * size / scale);
    if (inspecting) {
      const axis = sheet ? 1 : 0;
      target.addScaledVector(offset.setFromMatrixColumn(this.camera.matrixWorld, axis),
        (sheet ? -1 : 1) * shift * 2 * field * distance / this.height);
    }
    this.flyCameraTo(dir.multiplyScalar(distance).add(target), target, duration);
  }

  returnFromNote() {
    const pose = this.returnPose;
    if (!pose) return;
    this.returnPose = null;
    if (pose.inOverview) this.home();
    else this.flyCameraTo(pose.position, pose.target, 540);
  }

  // On a stationary camera the GPU animates the materials. The CPU can skip
  // projections, DOM work, geometry uploads and minimap painting entirely.
  request() {
    if (!this.frame && !document.hidden && !this.lost) this.frame = requestAnimationFrame(this.animate);
  }

  wake() {
    this.moving = true;
    this.request();
  }

  invalidate() {
    this.dirty = true;
    this.wake();
  }

  stop() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.lastFrame = 0;
  }

  animate(now) {
    this.frame = 0;
    if (!this.nodeManager || document.hidden || this.lost) return;
    const delta = now - this.lastFrame;
    const nm = this.nodeManager;
    const motion = this.prefs.motion;
    this.controls.autoRotate = this.prefs.spin && motion && !this.flight && !nm.hoverId && !nm.markdownModal?.activeNodeId && !nm.drag;
    const active = this.moving || this.dirty || this.flight || nm.arrangement || nm.growing.size || this.controls.autoRotate;
    const idle = !this.lite && motion && nm.nodes.size > 0;
    const interval = this.fallback ? 48 : this.lite ? 60 : nm.nodes.size > 160 ? 30 : 15;
    if (!active && (!idle || delta < interval)) {
      if (idle) this.request();
      return;
    }

    const dt = Math.min(.1, delta * .001);
    if (motion) this.clock += dt;
    this.lastFrame = now;
    if (this.flight) {
      const f = this.flight;
      const t = motion ? Math.min(1, Math.max(0, (now - f.start) / f.duration)) : 1;
      const ease = t * t * (3 - 2 * t);
      this.camera.position.lerpVectors(f.from, f.to, ease);
      this.controls.target.lerpVectors(f.look, f.target, ease);
      if (t === 1) this.flight = null;
    }
    if (nm.arrangement) nm.advanceLayout(now);
    const changed = this.dirty || this.moving || this.flight || nm.growing.size;
    this.moving = false;
    if (active && !nm.drag) this.controls.update(dt);

    if (changed || this.moving) {
      this.camera.updateMatrixWorld();
      this.projection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
      const rebuild = this.dirty;
      if (rebuild) {
        nm.updateAppearance(now);
        this.filaments?.sync(nm.nodes, nm.constellationManager.connections, this.prefs.links);
        this.dirty = false;
      }
      if (rebuild || nm.growing.size) {
        nm.advanceGrowth(now);
        this.cores?.sync(nm.nodes);
      }
      nm.project(this.projection, this.width, this.height, field);
      this.minimap?.renderRadar(rebuild);
      const pct = Math.round(this.homeDistance / this.controls.getDistance() * 100);
      if (pct !== this.zoom) {
        this.zoomLabel.textContent = pct + '%';
        this.zoom = pct;
      }
      if (this.gl) this.sky.mesh.position.copy(this.camera.position);
    }
    if (this.gl) {
      this.stars.material.uniforms.time.value = this.clock;
      this.cores.uniforms.time.value = this.clock;
      this.filaments.uniforms.time.value = this.clock;
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this.gl.clear(this.gl.COLOR_BUFFER_BIT);
      let calls = 0;
      calls += this.sky.draw(this.gl, this.camera);
      calls += this.stars.draw(this.gl, this.camera, this.clock, this.stars.material.uniforms.ratio.value);
      calls += this.filaments.draw(this.gl, this.camera, this.clock, this.width, this.height);
      calls += this.cores.draw(this.gl, this.camera, this.clock, this.width, this.height);
      this.renderer.info.render.calls = calls;
    } else {
      this.fallback.draw(this);
    }
    if (this.moving || this.flight || nm.arrangement || nm.growing.size || idle || this.controls.autoRotate) this.request();
  }
}
