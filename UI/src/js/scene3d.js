import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS3DRenderer } from 'three/examples/jsm/renderers/CSS3DRenderer.js';

export class Scene3DManager {
  constructor(webglContainer, css3dContainer) {
    this.webglContainer = webglContainer;
    this.css3dContainer = css3dContainer;

    this.scene = new THREE.Scene();
    this.cssScene = new THREE.Scene();

    // Transparent Deep Cosmic Background (Blending with Webpage Background Image)
    this.scene.background = null;

    this.initCamera();
    this.initRenderers();
    this.initControls();
    this.initLights();
    this.initBackgroundWallpaper();
    this.initDynamic3DStarfield();

    this.targetMeshToFollow = null;
    this.cameraAnimation = null;

    window.addEventListener('resize', () => this.onWindowResize());

    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  initCamera() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    // Vast infinite perspective horizon up to 50,000 units
    this.camera = new THREE.PerspectiveCamera(45, width / height, 1, 50000);
    this.camera.position.set(0, 250, 850);
  }

  initRenderers() {
    const width = window.innerWidth;
    const height = window.innerHeight;

    // High Performance WebGL Renderer with Alpha Transparency
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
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

    // Expanded Infinite Universe Bounds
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

  // MASSIVE 8K STARS MILKY WAY BACKGROUND WALLPAPER SPHERE (25,000 RADIUS)
  initBackgroundWallpaper() {
    const textureLoader = new THREE.TextureLoader();
    textureLoader.load('/texture_pack/8k_stars_milky_way.jpg', (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      const bgGeo = new THREE.SphereGeometry(25000, 64, 64);
      const bgMat = new THREE.MeshBasicMaterial({
        map: texture,
        side: THREE.BackSide,
        depthWrite: false
      });
      this.bgSphere = new THREE.Mesh(bgGeo, bgMat);
      this.scene.add(this.bgSphere);
    }, undefined, (err) => {
      console.error('Failed to load background wallpaper:', err);
    });
  }

  // MASSIVE EXPANDED 3D STARFIELD (15,000 RADIUS)
  initDynamic3DStarfield() {
    const starCount = 1800;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);

    const colorPalette = [
      new THREE.Color(0xffffff), // Pure Crisp White
      new THREE.Color(0xa0d8ff), // Icy Blue Star
      new THREE.Color(0xffe4b5), // Soft Warm Amber Star
      new THREE.Color(0xd8b4fe)  // Cosmic Violet Star
    ];

    for (let i = 0; i < starCount; i++) {
      // Random 3D distribution in vast sphere shell (800px to 16,000px radius)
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

      sizes[i] = Math.random() * 2.2 + 0.6;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    // Circular Glowing Star Canvas Texture (256x256 HD Texture)
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.3, 'rgba(255, 255, 255, 0.7)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.2)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(128, 128, 128, 0, Math.PI * 2);
    ctx.fill();

    const starTexture = new THREE.CanvasTexture(canvas);
    starTexture.generateMipmaps = true;
    starTexture.minFilter = THREE.LinearMipmapLinearFilter;
    starTexture.magFilter = THREE.LinearFilter;


    const material = new THREE.PointsMaterial({
      size: 2.5,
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

      // Smooth Cubic Easing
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

  animate() {
    requestAnimationFrame(this.animate);

    // Boundless universe clamp (8,000px radius)
    if (this.controls && this.controls.target.length() > 8000) {
      this.controls.target.setLength(8000);
    }

    // Continuous ultra-slow cosmic starfield drift
    if (this.starfield) {
      this.starfield.rotation.y += 0.00008;
      this.starfield.rotation.x += 0.00003;
    }

    if (this.bgSphere) {
      this.bgSphere.rotation.y += 0.00002;
    }

    // High-Performance Frustum Culling & Distance LOD for 200+ Nodes
    if (this.nodeManager && this.nodeManager.cssLabels.size > 0) {
      const frustum = new THREE.Frustum();
      const projScreenMatrix = new THREE.Matrix4();
      projScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreenMatrix);

      const camPos = this.camera.position;
      const maxLODDist = 3000; // Hide HTML labels beyond 3,000px distance

      this.nodeManager.nodes.forEach((node) => {
        const cssObj = this.nodeManager.cssLabels.get(node.id);
        if (cssObj) {
          const nodePos = new THREE.Vector3(node.position.x, node.position.y, node.position.z);
          const dist = camPos.distanceTo(nodePos);
          const inFrustum = frustum.containsPoint(nodePos);

          if (!inFrustum || dist > maxLODDist) {
            if (cssObj.element.style.display !== 'none') {
              cssObj.element.style.display = 'none';
            }
          } else {
            if (cssObj.element.style.display !== 'block') {
              cssObj.element.style.display = 'block';
            }
          }
        }
      });
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.cssRenderer.render(this.cssScene, this.camera);
  }

}
