import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS3DRenderer } from 'three/examples/jsm/renderers/CSS3DRenderer.js';

export class Scene3DManager {
  constructor(webglContainer, css3dContainer) {
    this.webglContainer = webglContainer;
    this.css3dContainer = css3dContainer;

    this.scene = new THREE.Scene();
    this.cssScene = new THREE.Scene();

    this.scene.background = null;

    // Pre-allocated math objects to avoid per-frame GC pauses
    this.frustum = new THREE.Frustum();
    this.projScreenMatrix = new THREE.Matrix4();
    this.camPos = new THREE.Vector3();

    this.nodeManager = null;
    this.constellationManager = null;
    this.cameraAnimation = null;

    this.initCamera();
    this.initRenderers();
    this.initControls();
    this.initLights();
    this.initBackgroundWallpaper();
    this.initDynamic3DStarfield();

    window.addEventListener('resize', () => this.onWindowResize());

    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  initCamera() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(45, width / height, 1, 50000);
    this.camera.position.set(0, 250, 850);
  }

  initRenderers() {
    const width = window.innerWidth;
    const height = window.innerHeight;

    // APU/Low-VRAM safe WebGL Renderer (Clamped pixel ratio to prevent massive framebuffer VRAM overhead)
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.webglContainer.appendChild(this.renderer.domElement);

    // CSS3D Renderer
    this.cssRenderer = new CSS3DRenderer();
    this.cssRenderer.setSize(width, height);
    this.css3dContainer.appendChild(this.cssRenderer.domElement);
  }

  initControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;

    this.controls.maxDistance = 12000;
    this.controls.minDistance = 30;

    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.NONE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE
    };
  }

  initLights() {
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
    this.scene.add(ambientLight);

    const mainLight = new THREE.DirectionalLight(0xffffff, 1.4);
    mainLight.position.set(500, 800, 600);
    this.scene.add(mainLight);

    const rimLight = new THREE.DirectionalLight(0x64d2ff, 0.7);
    rimLight.position.set(-500, -300, -600);
    this.scene.add(rimLight);
  }

  // ORIGINAL HIGH-RESOLUTION COSMIC SPACE SKYBOX
  initBackgroundWallpaper() {
    const textureLoader = new THREE.TextureLoader();
    const bgGeo = new THREE.SphereGeometry(25000, 64, 64);
    
    // Initial high-grade dark space material
    const bgMat = new THREE.MeshBasicMaterial({
      color: 0x05050c,
      side: THREE.BackSide,
      depthWrite: false
    });
    
    this.bgSphere = new THREE.Mesh(bgGeo, bgMat);
    this.scene.add(this.bgSphere);

    // Load original 8K Milky Way texture
    textureLoader.load(
      './texture_pack/8k_stars_milky_way.jpg',
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        bgMat.color.setHex(0xffffff);
        bgMat.map = texture;
        bgMat.needsUpdate = true;
      },
      undefined,
      (err) => {
        console.warn('8K texture load fallback:', err);
      }
    );
  }


  // ULTRA LIGHTWEIGHT 3D STARFIELD (64x64 texture, 1000 points = ~16 KB VRAM)
  initDynamic3DStarfield() {
    const starCount = 1000;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);

    const colorPalette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xa0d8ff),
      new THREE.Color(0xffe4b5),
      new THREE.Color(0xd8b4fe)
    ];

    for (let i = 0; i < starCount; i++) {
      const r = 800 + Math.random() * 15200;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);

      const color = colorPalette[Math.floor(Math.random() * colorPalette.length)];
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      sizes[i] = Math.random() * 2.0 + 0.6;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.7)');
    grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.15)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(32, 32, 32, 0, Math.PI * 2);
    ctx.fill();

    const starTexture = new THREE.CanvasTexture(canvas);
    starTexture.generateMipmaps = false;
    starTexture.minFilter = THREE.LinearFilter;
    starTexture.magFilter = THREE.LinearFilter;

    const material = new THREE.PointsMaterial({
      size: 2.2,
      vertexColors: true,
      map: starTexture,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    this.starfield = new THREE.Points(geometry, material);
    this.scene.add(this.starfield);
  }

  flyCameraTo(targetPosition, lookAtPosition, duration = 1200) {
    const startCamPos = this.camera.position.clone();
    const startTarget = this.controls.target.clone();
    const startTime = performance.now();

    this.cameraAnimation = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);

      this.camera.position.lerpVectors(startCamPos, targetPosition, ease);
      this.controls.target.lerpVectors(startTarget, lookAtPosition, ease);
      this.controls.update();

      if (progress < 1) {
        requestAnimationFrame(this.cameraAnimation);
      } else {
        this.cameraAnimation = null;
      }
    };

    requestAnimationFrame(this.cameraAnimation);
  }

  onWindowResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height);
    this.cssRenderer.setSize(width, height);
  }

  setNodeManager(nodeManager) {
    this.nodeManager = nodeManager;
  }

  setConstellationManager(constellationManager) {
    this.constellationManager = constellationManager;
  }

  animate(time = 0) {
    requestAnimationFrame(this.animate);

    // Universe bounds clamp
    if (this.controls && this.controls.target.length() > 8000) {
      this.controls.target.setLength(8000);
    }

    // Starfield & background drift
    if (this.starfield) {
      this.starfield.rotation.y += 0.00008;
      this.starfield.rotation.x += 0.00003;
    }

    if (this.bgSphere) {
      this.bgSphere.rotation.y += 0.00002;
    }

    this.controls.update();

    // Prepare Frustum & Camera Matrix once per frame for LOD & culling
    this.projScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);
    this.camPos.copy(this.camera.position);

    // Unified node updates (orientation + culling in single pass, zero forced reflows)
    if (this.nodeManager) {
      this.nodeManager.update(this.camera, this.frustum, this.camPos);
    }

    // Unified constellation pulse update (1 draw call instanced mesh)
    if (this.constellationManager) {
      this.constellationManager.update(time);
    }

    this.renderer.render(this.scene, this.camera);
    this.cssRenderer.render(this.cssScene, this.camera);
  }
}

