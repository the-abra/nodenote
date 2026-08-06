import * as THREE from 'three';
import { CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';

// Shared Geometries & Materials for 200+ Node High Performance
const SHARED_CORE_GEO = new THREE.SphereGeometry(6, 20, 20);
const SHARED_CORE_MAT = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.95
});

let SHARED_HALO_TEXTURE = null;

function getSharedHaloTexture() {
  if (!SHARED_HALO_TEXTURE) {
    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 512;
    haloCanvas.height = 512;
    const ctx = haloCanvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);

    const grad = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.3, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(0.65, 'rgba(255, 255, 255, 0.25)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(256, 256, 256, 0, Math.PI * 2);
    ctx.fill();

    SHARED_HALO_TEXTURE = new THREE.CanvasTexture(haloCanvas);
    SHARED_HALO_TEXTURE.generateMipmaps = true;
    SHARED_HALO_TEXTURE.minFilter = THREE.LinearMipmapLinearFilter;
    SHARED_HALO_TEXTURE.magFilter = THREE.LinearFilter;
  }
  return SHARED_HALO_TEXTURE;
}

const COLOR_HEX_MAP = {
  default: 0xffffff,
  blue: 0x64d2ff,
  green: 0x30d158,
  red: 0xff453a,
  purple: 0xbf5af2
};

function createRoundedBoxGeometry(width, height, depth, radius = 14) {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(radius, width / 2, height / 2);

  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + r);
  shape.lineTo(x + width, y + height - r);
  shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  shape.lineTo(x + r, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);

  const extrudeSettings = {
    depth: depth,
    bevelEnabled: false,
    steps: 1
  };

  const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  geometry.center();
  return geometry;
}

export class NodeManager {


  constructor(sceneManager, onStateChanged, markdownModal, constellationManager) {
    this.sceneManager = sceneManager;
    this.onStateChanged = onStateChanged;
    this.markdownModal = markdownModal;
    this.constellationManager = constellationManager;

    this.nodes = new Map(); // id -> nodeData
    this.meshObjects = new Map(); // id -> THREE.Group
    this.cssLabels = new Map(); // id -> CSS3DObject
    this.selectedNodeId = null;

    // Raycasting & Dragging
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();

    this.isDragging = false;
    this.isShiftRightDragging = false;
    this.draggedNodeId = null;
    this.dragPlane = new THREE.Plane();
    this.planeIntersect = new THREE.Vector3();
    this.dragOffset = new THREE.Vector3();

    this.viewMode = localStorage.getItem('3d_canvas_view_mode') || 'cards';

    this.initRenderLoop();
    this.initInteractionListeners();
    this.initKeyboardShortcuts();
  }

  setNodeDisplayMode(id, displayType) {
    const cssObj = this.cssLabels.get(id);
    if (cssObj && cssObj.element) {
      cssObj.element.classList.remove('view-mode-card', 'view-mode-sphere');
      cssObj.element.classList.add(displayType === 'card' ? 'view-mode-card' : 'view-mode-sphere');
    }
    const meshGroup = this.meshObjects.get(id);
    if (meshGroup) {
      const isSphere = displayType === 'sphere';
      meshGroup.visible = true;
      meshGroup.children.forEach(child => {
        if (child.name === 'coreMesh' || child.name === 'haloSprite') {
          child.visible = isSphere;
        }
        if (child.name === 'cardBackingMesh') {
          child.visible = !isSphere;
        }
      });
    }
    if (this.constellationManager) {
      this.constellationManager.updateConnectionsForNode(id);
    }
  }

  setViewMode(mode) {
    this.viewMode = mode;
    localStorage.setItem('3d_canvas_view_mode', mode);

    const displayType = mode === 'cards' ? 'card' : 'sphere';
    this.nodes.forEach((_, id) => {
      this.setNodeDisplayMode(id, displayType);
    });
  }

  setConstellationManager(mgr) {
    this.constellationManager = mgr;
  }

  setMarkdownModal(modal) {
    this.markdownModal = modal;
  }

  incrementConnectionsCount(id) {
    const node = this.nodes.get(id);
    if (node) {
      node.connectionsCount = (node.connectionsCount || 0) + 1;
    }
  }

  createNode(data = {}) {
    const id = data.id || 'node_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const content = data.content || '# New Note\nWrite your notes in Markdown format.';

    let title = data.title;
    if (!title || title === 'New Node' || title === 'Yeni Node') {
      const headingMatch = content.match(/^#+\s+(.*$)/m);
      if (headingMatch && headingMatch[1].trim()) {
        title = headingMatch[1].trim();
      } else {
        title = 'New Node';
      }
    }

    const nodeData = {
      id,
      title,
      content,
      level: data.level || 1,
      status: data.status || 'in_progress',
      baseRadius: data.baseRadius || 34,
      position: data.position || { x: (Math.random() - 0.5) * 400, y: (Math.random() - 0.5) * 200, z: (Math.random() - 0.5) * 200 },
      mediaFiles: data.mediaFiles || [],
      connectionsCount: data.connectionsCount || 0
    };

    this.nodes.set(id, nodeData);

    // Build WebGL hit target for 3D dragging
    const nodeMesh = this.buildNodeMesh(nodeData);
    nodeMesh.visible = this.viewMode === 'spheres';
    this.sceneManager.scene.add(nodeMesh);
    this.meshObjects.set(id, nodeMesh);

    // Build HTML element (Loader + Spatial Card)
    const loaderEl = this.buildSpinning3DLoaderElement(nodeData);
    const cssObject = new CSS3DObject(loaderEl);
    cssObject.position.set(nodeData.position.x, nodeData.position.y, nodeData.position.z);

    this.sceneManager.cssScene.add(cssObject);
    this.cssLabels.set(id, cssObject);

    if (this.onStateChanged) this.onStateChanged();
    return nodeData;
  }

  getEffectiveRadius(node) {
    const lvlMultiplier = 1 + ((node.level || 1) - 1) * 0.2;
    const growthFactor = Math.pow(1.01, node.connectionsCount || 0);
    return node.baseRadius * lvlMultiplier * growthFactor;
  }

  renderCardBodyHTML(markdownText) {
    if (!markdownText || !markdownText.trim()) {
      return '<em style="color: var(--text-muted);">Empty note... Double click to write.</em>';
    }

    let html = markdownText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
    html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
    html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');

    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');

    let checkboxIdx = 0;
    html = html.replace(/^- \[x\] (.*$)/gim, (match, text) => {
      const el = `<li class="done"><input type="checkbox" class="spatial-card-checkbox" data-idx="${checkboxIdx}" checked /> ${text}</li>`;
      checkboxIdx++;
      return el;
    });
    html = html.replace(/^- \[ \] (.*$)/gim, (match, text) => {
      const el = `<li><input type="checkbox" class="spatial-card-checkbox" data-idx="${checkboxIdx}" /> ${text}</li>`;
      checkboxIdx++;
      return el;
    });

    html = html.replace(/^- (.*$)/gim, '<li>• $1</li>');
    html = html.replace(/(\n\n)/g, '<br/>');

    return html;
  }

  toggleMarkdownCheckbox(nodeId, targetIdx, isChecked) {
    const node = this.nodes.get(nodeId);
    if (!node) return;

    let currentIdx = 0;
    const newContent = (node.content || '').replace(/^- \[[ x]\] (.*$)/gim, (match, taskText) => {
      if (currentIdx === targetIdx) {
        currentIdx++;
        return isChecked ? `- [x] ${taskText}` : `- [ ] ${taskText}`;
      }
      currentIdx++;
      return match;
    });

    this.updateNodeProperties(nodeId, { content: newContent });
  }

  buildSpatialCardElement(node) {
    const card = document.createElement('div');
    card.className = `spatial-card ${node.color && node.color !== 'default' ? 'color-' + node.color : ''}`;
    if (this.selectedNodeId === node.id) card.classList.add('selected');

    const accentBar = document.createElement('div');
    accentBar.className = 'spatial-card-accent-bar';
    card.appendChild(accentBar);

    // Left and Right connection ports
    const portLeft = document.createElement('div');
    portLeft.className = 'spatial-card-port port-left';
    portLeft.title = 'Click to connect';
    portLeft.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.constellationManager) {
        if (this.constellationManager.isConnectingMode) {
          const sourceId = this.constellationManager.sourceNodeId;
          if (sourceId && sourceId !== node.id) {
            this.constellationManager.addConnection(sourceId, node.id);
            this.constellationManager.cancelConnecting();
          }
        } else {
          this.constellationManager.startConnecting(node.id);
        }
      }
    });

    const portRight = document.createElement('div');
    portRight.className = 'spatial-card-port port-right';
    portRight.title = 'Click to connect';
    portRight.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.constellationManager) {
        if (this.constellationManager.isConnectingMode) {
          const sourceId = this.constellationManager.sourceNodeId;
          if (sourceId && sourceId !== node.id) {
            this.constellationManager.addConnection(sourceId, node.id);
            this.constellationManager.cancelConnecting();
          }
        } else {
          this.constellationManager.startConnecting(node.id);
        }
      }
    });

    card.appendChild(portLeft);
    card.appendChild(portRight);

    // Header Bar
    const header = document.createElement('div');
    header.className = 'spatial-card-header';

    // Dragging from card header
    header.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        e.stopPropagation();
        this.isDragging = true;
        this.startDragNode(node.id, e);
      }
    });

    const dot = document.createElement('div');
    dot.className = 'spatial-card-dot';

    const titleInput = document.createElement('input');
    titleInput.className = 'spatial-card-title';
    titleInput.value = node.title || 'Untitled Note';
    titleInput.placeholder = 'Note Title...';

    titleInput.addEventListener('mousedown', (e) => e.stopPropagation());
    titleInput.addEventListener('click', (e) => e.stopPropagation());
    titleInput.addEventListener('input', (e) => {
      this.updateNodeProperties(node.id, { title: e.target.value });
    });

    const actions = document.createElement('div');
    actions.className = 'spatial-card-actions';

    const bmBtn = document.createElement('button');
    bmBtn.className = `spatial-card-btn ${node.isBookmarked ? 'active' : ''}`;
    bmBtn.innerHTML = node.isBookmarked ? '★' : '☆';
    bmBtn.title = 'Toggle Bookmark';
    bmBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.updateNodeProperties(node.id, { isBookmarked: !node.isBookmarked });
    });

    const expandBtn = document.createElement('button');
    expandBtn.className = 'spatial-card-btn';
    expandBtn.innerHTML = '⤢';
    expandBtn.title = 'Open Full Drawer';
    expandBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.markdownModal) this.markdownModal.open(node.id);
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'spatial-card-btn';
    delBtn.innerHTML = '×';
    delBtn.title = 'Delete Node';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.deleteNode(node.id);
    });

    actions.appendChild(bmBtn);
    actions.appendChild(expandBtn);
    actions.appendChild(delBtn);

    header.appendChild(dot);
    header.appendChild(titleInput);
    header.appendChild(actions);
    card.appendChild(header);

    // Body
    const body = document.createElement('div');
    body.className = 'spatial-card-body';
    body.innerHTML = this.renderCardBodyHTML(node.content || '');

    body.addEventListener('mousedown', (e) => e.stopPropagation());
    body.addEventListener('wheel', (e) => e.stopPropagation());

    body.querySelectorAll('.spatial-card-checkbox').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        e.stopPropagation();
        const targetIdx = parseInt(cb.dataset.idx, 10);
        this.toggleMarkdownCheckbox(node.id, targetIdx, cb.checked);
      });
    });

    card.appendChild(body);

    // Footer Bar
    const footer = document.createElement('div');
    footer.className = 'spatial-card-footer';

    const wordCount = (node.content || '').split(/\s+/).filter(Boolean).length;
    const infoText = document.createElement('span');
    infoText.textContent = `${wordCount} ${wordCount === 1 ? 'word' : 'words'}`;

    const connectBtn = document.createElement('button');
    connectBtn.className = 'spatial-card-connect-btn';
    connectBtn.textContent = '+ Connect';
    connectBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.constellationManager) {
        if (this.constellationManager.isConnectingMode) {
          const sourceId = this.constellationManager.sourceNodeId;
          if (sourceId && sourceId !== node.id) {
            this.constellationManager.addConnection(sourceId, node.id);
            this.constellationManager.cancelConnecting();
          }
        } else {
          this.constellationManager.startConnecting(node.id);
        }
      }
    });

    footer.appendChild(infoText);
    footer.appendChild(connectBtn);
    card.appendChild(footer);

    return card;
  }

  // BUILD HTML SPINNING 3D LOADER ELEMENT (Separating 3D Loader Rings from Text Label)
  buildSpinning3DLoaderElement(node) {
    const wrapper = document.createElement('div');
    wrapper.className = `node-wrapper ${this.viewMode === 'cards' ? 'view-mode-card' : 'view-mode-sphere'}`;
    wrapper.dataset.id = node.id;

    const thingContainer = document.createElement('div');
    thingContainer.className = 'thing';
    if (node.color && node.color !== 'default') {
      thingContainer.classList.add(`color-${node.color}`);
    }


    const ring1 = document.createElement('div');
    ring1.className = 'ring ring--1';

    const ring2 = document.createElement('div');
    ring2.className = 'ring ring--2';

    const ring3 = document.createElement('div');
    ring3.className = 'ring ring--3';

    thingContainer.appendChild(ring1);
    thingContainer.appendChild(ring2);
    thingContainer.appendChild(ring3);

    // Title label OUTSIDE .thing so it NEVER spins upsidedown or sideways!
    const titleLabel = document.createElement('div');
    titleLabel.className = 'thing-title-label';
    titleLabel.textContent = node.title;

    wrapper.appendChild(thingContainer);
    wrapper.appendChild(titleLabel);

    const spatialCard = this.buildSpatialCardElement(node);
    wrapper.appendChild(spatialCard);

    let clickStartX = 0;
    let clickStartY = 0;

    wrapper.addEventListener('mousedown', (e) => {
      if (e.button === 1) { // Middle Mouse Wheel Click
        e.preventDefault();
        e.stopPropagation();

        if (this.constellationManager) {
          if (this.constellationManager.isConnectingMode) {
            const sourceId = this.constellationManager.sourceNodeId;
            if (sourceId && sourceId !== node.id) {
              this.constellationManager.addConnection(sourceId, node.id);
              this.constellationManager.cancelConnecting();
            }
          } else {
            this.constellationManager.startConnecting(node.id);
          }
        }
        return;
      }

      if (e.button === 0) {
        e.stopPropagation();

        if (this.constellationManager && this.constellationManager.isConnectingMode) {
          if (this.constellationManager.sourceNodeId !== node.id) {
            this.constellationManager.addConnection(this.constellationManager.sourceNodeId, node.id);
            this.constellationManager.cancelConnecting();
          }
          return;
        }

        clickStartX = e.clientX;
        clickStartY = e.clientY;
        this.isDragging = true;
        this.startDragNode(node.id, e);
      }
    });

    wrapper.addEventListener('auxclick', (e) => {
      if (e.button === 1) { // Middle Mouse Wheel Click
        e.preventDefault();
        e.stopPropagation();

        if (this.constellationManager) {
          if (this.constellationManager.isConnectingMode) {
            const sourceId = this.constellationManager.sourceNodeId;
            if (sourceId && sourceId !== node.id) {
              this.constellationManager.addConnection(sourceId, node.id);
              this.constellationManager.cancelConnecting();
            }
          } else {
            this.constellationManager.startConnecting(node.id);
          }
        }
      }
    });


    // Touch Events for Mobile Screen Dragging & Tapping
    wrapper.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) {
        e.stopPropagation();
        const touch = e.touches[0];
        clickStartX = touch.clientX;
        clickStartY = touch.clientY;
        this.isDragging = true;
        this.startDragNode(node.id, touch);
      }
    }, { passive: false });

    wrapper.addEventListener('touchend', (e) => {
      e.stopPropagation();
      const touch = e.changedTouches[0];
      if (touch) {
        const distMoved = Math.hypot(touch.clientX - clickStartX, touch.clientY - clickStartY);
        if (distMoved < 8 && this.markdownModal) {
          this.markdownModal.open(node.id);
        }
      }
      this.isDragging = false;
      this.draggedNodeId = null;
      this.sceneManager.controls.enabled = true;
    });

    wrapper.addEventListener('click', (e) => {
      e.stopPropagation();
      const distMoved = Math.hypot(e.clientX - clickStartX, e.clientY - clickStartY);
      if (distMoved < 6 && this.markdownModal) {
        this.markdownModal.open(node.id);
      }
    });

    return wrapper;
  }

  updateCardBackingGeometry(nodeId) {
    const cssObj = this.cssLabels.get(nodeId);
    const meshGroup = this.meshObjects.get(nodeId);
    if (!cssObj || !meshGroup) return;

    const cardEl = cssObj.element.querySelector('.spatial-card');
    if (!cardEl) return;

    const cardWidth = cardEl.offsetWidth > 0 ? cardEl.offsetWidth : 300;
    const cardHeight = cardEl.offsetHeight > 0 ? cardEl.offsetHeight : 140;

    let cardBackingMesh = meshGroup.getObjectByName('cardBackingMesh');
    if (!cardBackingMesh) return;

    if (cardBackingMesh.userData.currentHeight !== cardHeight || cardBackingMesh.userData.currentWidth !== cardWidth) {
      cardBackingMesh.userData.currentWidth = cardWidth;
      cardBackingMesh.userData.currentHeight = cardHeight;

      if (cardBackingMesh.geometry) cardBackingMesh.geometry.dispose();

      cardBackingMesh.geometry = createRoundedBoxGeometry(cardWidth, cardHeight, 10, 14);

      const cardEdgesMesh = cardBackingMesh.getObjectByName('cardEdgesMesh');
      if (cardEdgesMesh) {
        if (cardEdgesMesh.geometry) cardEdgesMesh.geometry.dispose();
        cardEdgesMesh.geometry = new THREE.EdgesGeometry(cardBackingMesh.geometry);
      }
    }
  }

  buildNodeMesh(node) {
    const group = new THREE.Group();
    group.position.set(node.position.x, node.position.y, node.position.z);
    group.userData = { id: node.id };

    const effectiveRadius = this.getEffectiveRadius(node);
    const colorHex = COLOR_HEX_MAP[node.color || 'default'] || 0xffffff;

    // 3D WebGL Glowing Core Sphere Mesh (Color-accented center nucleus)
    const coreMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95
    });
    const coreMesh = new THREE.Mesh(SHARED_CORE_GEO, coreMat);
    coreMesh.name = 'coreMesh';
    group.add(coreMesh);

    // Camera-Facing 3D Glowing Star Halo Sprite (Color-accented halo glow)
    const haloMat = new THREE.SpriteMaterial({
      map: getSharedHaloTexture(),
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.name = 'haloSprite';
    haloSprite.scale.set(40, 40, 1);
    group.add(haloSprite);


    // Invisible sphere hit target for raycasting
    const hitGeo = new THREE.SphereGeometry(effectiveRadius * 1.4, 12, 12);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.userData = { id: node.id };
    group.add(hitMesh);

    // 3D WebGL 10px Z-depth Backing Slab matching Card color surface & 14px rounded corners
    const initialWidth = 300;
    const initialHeight = 220;
    const cardBackingGeo = createRoundedBoxGeometry(initialWidth, initialHeight, 10, 14);
    const cardBackingMat = new THREE.MeshStandardMaterial({
      color: 0x1e1e28,
      roughness: 0.3,
      metalness: 0.2,
      transparent: true,
      opacity: 0.95
    });
    const cardBackingMesh = new THREE.Mesh(cardBackingGeo, cardBackingMat);
    cardBackingMesh.name = 'cardBackingMesh';
    cardBackingMesh.position.set(0, 0, -6);
    cardBackingMesh.userData = { currentWidth: initialWidth, currentHeight: initialHeight };

    const edgesGeo = new THREE.EdgesGeometry(cardBackingGeo);
    const edgesMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.6
    });
    const cardEdgesMesh = new THREE.LineSegments(edgesGeo, edgesMat);
    cardEdgesMesh.name = 'cardEdgesMesh';
    cardBackingMesh.add(cardEdgesMesh);

    group.add(cardBackingMesh);

    const isSphere = this.viewMode === 'spheres';
    coreMesh.visible = isSphere;
    haloSprite.visible = isSphere;
    cardBackingMesh.visible = !isSphere;

    return group;
  }



  startDragNode(id, e) {
    this.selectNode(id);

    this.draggedNodeId = id;
    this.sceneManager.controls.enabled = false;

    const cssObj = this.cssLabels.get(id);
    if (cssObj && cssObj.element) {
      const card = cssObj.element.querySelector('.spatial-card');
      if (card) card.classList.add('dragging');
    }

    const camera = this.sceneManager.camera;
    const normal = camera.getWorldDirection(new THREE.Vector3()).negate();
    const meshGroup = this.meshObjects.get(id);

    if (meshGroup) {
      this.dragPlane.setFromNormalAndCoplanarPoint(normal, meshGroup.position);

      const canvasEl = this.sceneManager.renderer.domElement;
      const rect = canvasEl.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.mouse, camera);

      if (this.raycaster.ray.intersectPlane(this.dragPlane, this.planeIntersect)) {
        this.dragOffset.copy(meshGroup.position).sub(this.planeIntersect);
      }
    }
  }

  autoOrganizeConstellation(layoutType = 'sphere') {
    const nodes = Array.from(this.nodes.values());
    if (nodes.length === 0) return;

    const count = nodes.length;
    const startPositions = new Map();
    const targetPositions = new Map();

    nodes.forEach((node) => {
      startPositions.set(node.id, new THREE.Vector3(node.position.x, node.position.y, node.position.z));
    });

    if (layoutType === 'tree') {
      // 3D Hierarchical Pyramid Tree Layout
      const levels = new Map();
      nodes.forEach((node, idx) => {
        const lvl = Math.floor(idx / 3);
        if (!levels.has(lvl)) levels.set(lvl, []);
        levels.get(lvl).push(node);
      });

      levels.forEach((lvlNodes, lvlIndex) => {
        const y = -lvlIndex * 220;
        const rowCount = lvlNodes.length;
        const spacing = 260;
        lvlNodes.forEach((node, itemIdx) => {
          const x = (itemIdx - (rowCount - 1) / 2) * spacing;
          const z = (Math.random() - 0.5) * 80;
          targetPositions.set(node.id, new THREE.Vector3(x, y, z));
        });
      });
    } else if (layoutType === 'clusters') {
      // 3D Orbital Cluster Bubbles Layout
      const numClusters = Math.max(1, Math.ceil(count / 4));
      nodes.forEach((node, idx) => {
        const clusterIdx = idx % numClusters;
        const clusterAngle = (clusterIdx / numClusters) * Math.PI * 2;
        const clusterRadius = 450;
        const cx = Math.cos(clusterAngle) * clusterRadius;
        const cz = Math.sin(clusterAngle) * clusterRadius;

        const subAngle = Math.random() * Math.PI * 2;
        const subDist = 80 + Math.random() * 120;
        const tx = cx + Math.cos(subAngle) * subDist;
        const ty = (Math.random() - 0.5) * 150;
        const tz = cz + Math.sin(subAngle) * subDist;

      targetPositions.set(node.id, new THREE.Vector3(tx, ty, tz));
      });
    } else if (layoutType === 'force') {
      // 3D Force-Directed Spring-Physics Layout Simulation
      const posMap = new Map();
      nodes.forEach(n => posMap.set(n.id, new THREE.Vector3(n.position.x, n.position.y, n.position.z)));

      const connections = this.constellationManager?.getAllConnections() || [];

      // 50 Simulation iterations
      for (let iter = 0; iter < 50; iter++) {
        // Repulsion forces between all node pairs
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const p1 = posMap.get(nodes[i].id);
            const p2 = posMap.get(nodes[j].id);
            const delta = new THREE.Vector3().subVectors(p1, p2);
            let dist = delta.length();
            if (dist < 1) dist = 1;
            if (dist < 600) {
              const force = (300 * 300) / dist;
              delta.normalize().multiplyScalar(force * 0.05);
              p1.add(delta);
              p2.sub(delta);
            }
          }
        }

        // Spring attraction forces along connected links
        connections.forEach(c => {
          const p1 = posMap.get(c.fromId);
          const p2 = posMap.get(c.toId);
          if (p1 && p2) {
            const delta = new THREE.Vector3().subVectors(p2, p1);
            const dist = delta.length();
            const force = (dist - 140) * 0.08;
            delta.normalize().multiplyScalar(force);
            p1.add(delta);
            p2.sub(delta);
          }
        });
      }

      nodes.forEach(node => {
        targetPositions.set(node.id, posMap.get(node.id));
      });
    } else {

      // Default: Fibonacci Sphere Galaxy Layout
      const radiusStep = 220;
      nodes.forEach((node, idx) => {
        const phi = Math.acos(-1 + (2 * idx) / count);
        const theta = Math.sqrt(count * Math.PI) * phi;
        const r = radiusStep * Math.sqrt(idx + 1);
        const tx = r * Math.cos(theta) * Math.sin(phi);
        const ty = r * Math.sin(theta) * Math.sin(phi) * 0.5;
        const tz = r * Math.cos(phi);
        targetPositions.set(node.id, new THREE.Vector3(tx, ty, tz));
      });
    }

    // Hide all CSS3D elements during animation to prevent massive layout thrashing
    if (this.sceneManager.css3dContainer) {
      this.sceneManager.css3dContainer.style.display = 'none';
    }

    const startTime = performance.now();
    const duration = 1200;

    const animStep = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);

      nodes.forEach((node) => {
        const startPos = startPositions.get(node.id);
        const targetPos = targetPositions.get(node.id);
        if (startPos && targetPos) {
          const currentPos = new THREE.Vector3().lerpVectors(startPos, targetPos, ease);
          node.position = { x: currentPos.x, y: currentPos.y, z: currentPos.z };

          const meshGroup = this.meshObjects.get(node.id);
          const cssObj = this.cssLabels.get(node.id);

          if (meshGroup) meshGroup.position.copy(currentPos);
          if (cssObj) cssObj.position.copy(currentPos);
          
          if (this.constellationManager) {
            this.constellationManager.updateConnectionsForNode(node.id);
          }
        }
      });

      if (progress < 1) {
        requestAnimationFrame(animStep);
      } else {
        if (this.sceneManager.css3dContainer) {
          this.sceneManager.css3dContainer.style.display = 'block';
        }
        if (this.onStateChanged) this.onStateChanged();
      }
    };

    requestAnimationFrame(animStep);
  }


  updateNodeProperties(id, props) {
    const node = this.nodes.get(id);
    if (!node) return;

    Object.assign(node, props);

    const cssObj = this.cssLabels.get(id);
    if (cssObj) {
      const label = cssObj.element.querySelector('.thing-title-label');
      if (label) label.textContent = node.title;

      const cardTitleInput = cssObj.element.querySelector('.spatial-card-title');
      if (cardTitleInput && props.title !== undefined && cardTitleInput.value !== props.title) {
        cardTitleInput.value = props.title;
      }

      const cardBody = cssObj.element.querySelector('.spatial-card-body');
      if (cardBody && props.content !== undefined) {
        cardBody.innerHTML = this.renderCardBodyHTML(node.content || '');
        cardBody.querySelectorAll('.spatial-card-checkbox').forEach((cb) => {
          cb.addEventListener('change', (e) => {
            e.stopPropagation();
            const targetIdx = parseInt(cb.dataset.idx, 10);
            this.toggleMarkdownCheckbox(id, targetIdx, cb.checked);
          });
        });
      }

      const cardBmBtn = cssObj.element.querySelector('.spatial-card-actions .spatial-card-btn');
      if (cardBmBtn && props.isBookmarked !== undefined) {
        cardBmBtn.innerHTML = node.isBookmarked ? '★' : '☆';
        cardBmBtn.classList.toggle('active', !!node.isBookmarked);
      }

      const cardEl = cssObj.element.querySelector('.spatial-card');
      if (cardEl && props.color !== undefined) {
        cardEl.className = `spatial-card ${node.color && node.color !== 'default' ? 'color-' + node.color : ''}`;
        if (this.selectedNodeId === id) cardEl.classList.add('selected');
      }
    }

    // Update 3D WebGL Center Core Sphere & Halo Sprite Color
    const meshGroup = this.meshObjects.get(id);
    if (meshGroup) {
      const colorHex = COLOR_HEX_MAP[node.color || 'default'] || 0xffffff;
      meshGroup.children.forEach(child => {
        if (child.name === 'coreMesh' && child.material) {
          child.material.color.setHex(colorHex);
        }
        if (child.name === 'cardBackingMesh') {
          child.children.forEach(edge => {
            if (edge.name === 'cardEdgesMesh' && edge.material) {
              edge.material.color.setHex(colorHex);
            }
          });
        }
      });
      this.updateCardBackingGeometry(id);
    }

    // Update live active markdown modal if this node is currently open!
    if (this.markdownModal && this.markdownModal.activeNodeId === id) {
      const titleInput = document.getElementById('modal-node-title');
      const textarea = document.getElementById('markdown-textarea');
      if (props.title !== undefined && titleInput && titleInput.value !== props.title) {
        titleInput.value = props.title;
      }
      if (props.content !== undefined && textarea && textarea.value !== props.content) {
        textarea.value = props.content;
        this.markdownModal.renderPreview();
      }
    }

    if (this.onStateChanged) this.onStateChanged();
  }




  selectNode(id) {
    this.selectedNodeId = id;
    if (this.onStateChanged) this.onStateChanged();
  }

  focusNode(id) {
    const node = this.nodes.get(id);
    const meshGroup = this.meshObjects.get(id);
    if (!node || !meshGroup) return;

    const effRadius = this.getEffectiveRadius(node);
    const targetPos = new THREE.Vector3(node.position.x, node.position.y, node.position.z);
    const cameraPos = targetPos.clone().add(new THREE.Vector3(0, 20, effRadius * 5 + 160));
    this.sceneManager.flyCameraTo(cameraPos, targetPos);
    this.selectNode(id);
  }

  deleteNode(id) {
    if (this.constellationManager) {
      this.constellationManager.removeConnectionsForNode(id);
    }

    const meshGroup = this.meshObjects.get(id);
    if (meshGroup) {
      this.sceneManager.scene.remove(meshGroup);
      this.meshObjects.delete(id);
    }

    const cssObj = this.cssLabels.get(id);
    if (cssObj) {
      this.sceneManager.cssScene.remove(cssObj);
      this.cssLabels.delete(id);
    }

    this.nodes.delete(id);
    if (this.selectedNodeId === id) this.selectedNodeId = null;

    if (this.onStateChanged) this.onStateChanged();
  }

  initKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedNodeId) {
        this.deleteNode(this.selectedNodeId);
        if (this.markdownModal) this.markdownModal.close();
      }

      if (e.key.toLowerCase() === 'n') {
        const target = this.sceneManager.controls.target;
        const newNode = this.createNode({
          title: 'New Node',
          position: { x: target.x + (Math.random() - 0.5) * 40, y: target.y + (Math.random() - 0.5) * 40, z: target.z }
        });
        if (this.markdownModal) this.markdownModal.open(newNode.id);
      }

      if (e.key === 'Escape') {
        if (this.markdownModal) this.markdownModal.close();
        if (this.constellationManager) this.constellationManager.cancelConnecting();
      }
    });
  }

  initRenderLoop() {
    const targetPos = new THREE.Vector3();

    const updateTick = () => {
      requestAnimationFrame(updateTick);

      const camera = this.sceneManager.camera;

      this.nodes.forEach((node, id) => {
        const cssObj = this.cssLabels.get(id);
        const meshGroup = this.meshObjects.get(id);

        if (cssObj) {
          if (this.viewMode === 'cards') {
            // Stand 100% vertically upright, rotate only on horizontal Y-axis to face camera
            targetPos.set(camera.position.x, cssObj.position.y, camera.position.z);
            cssObj.lookAt(targetPos);

            if (meshGroup) {
              meshGroup.quaternion.copy(cssObj.quaternion);
              this.updateCardBackingGeometry(id);
            }
          } else {
            cssObj.quaternion.copy(camera.quaternion);
            if (meshGroup) {
              meshGroup.quaternion.identity();
            }
          }
        }
      });
    };

    requestAnimationFrame(updateTick);
  }

  initInteractionListeners() {
    const canvasEl = this.sceneManager.renderer.domElement;

    const getRaycastHits = (e) => {
      const rect = canvasEl.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.mouse, this.sceneManager.camera);

      const allSubMeshes = [];
      this.meshObjects.forEach(group => {
        allSubMeshes.push(group);
        group.children.forEach(c => allSubMeshes.push(c));
      });

      return this.raycaster.intersectObjects(allSubMeshes, true);
    };

    const getHitNodeId = (intersects) => {
      if (intersects.length === 0) return null;
      for (const hit of intersects) {
        let obj = hit.object;
        while (obj) {
          if (obj.userData && obj.userData.id) {
            return obj.userData.id;
          }
          obj = obj.parent;
        }
      }
      return null;
    };

    const onMouseDown = (e) => {
      if (e.button === 0) {
        const intersects = getRaycastHits(e);
        const id = getHitNodeId(intersects);

        if (id) {
          if (this.constellationManager && this.constellationManager.isConnectingMode) {
            if (this.constellationManager.sourceNodeId !== id) {
              this.constellationManager.addConnection(this.constellationManager.sourceNodeId, id);
              this.constellationManager.cancelConnecting();
            }
            return;
          }

          this.isDragging = true;
          this.startDragNode(id, e);
        } else {
          // Auto-dismiss floating right drawer when clicking empty 3D space
          if (this.markdownModal) {
            this.markdownModal.close();
          }
        }

      }

      if (e.button === 2 && e.shiftKey) {
        const intersects = getRaycastHits(e);
        const id = getHitNodeId(intersects);
        if (id) {
          e.preventDefault();
          e.stopPropagation();
          this.isShiftRightDragging = true;
          this.startDragNode(id, e);
        }
      }
    };

    const onMouseMove = (e) => {
      if ((!this.isDragging && !this.isShiftRightDragging) || !this.draggedNodeId) return;

      const rect = canvasEl.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.mouse, this.sceneManager.camera);

      if (this.raycaster.ray.intersectPlane(this.dragPlane, this.planeIntersect)) {
        const newPos = this.planeIntersect.clone().add(this.dragOffset);
        const node = this.nodes.get(this.draggedNodeId);
        const meshGroup = this.meshObjects.get(this.draggedNodeId);
        const cssObj = this.cssLabels.get(this.draggedNodeId);

        if (node && meshGroup) {
          node.position = { x: newPos.x, y: newPos.y, z: newPos.z };
          meshGroup.position.copy(newPos);
          if (cssObj) cssObj.position.copy(newPos);

          if (this.constellationManager) {
            this.constellationManager.updateConnectionsForNode(this.draggedNodeId);
          }

          if (this.onStateChanged) this.onStateChanged();
        }
      }
    };

    const onMouseUp = () => {
      if (this.isDragging || this.isShiftRightDragging) {
        if (this.draggedNodeId) {
          const cssObj = this.cssLabels.get(this.draggedNodeId);
          if (cssObj && cssObj.element) {
            const card = cssObj.element.querySelector('.spatial-card');
            if (card) card.classList.remove('dragging');
          }
        }
        this.isDragging = false;
        this.isShiftRightDragging = false;
        this.draggedNodeId = null;
        this.sceneManager.controls.enabled = true;
      }
    };

    canvasEl.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  clearAll() {
    this.meshObjects.forEach((meshGroup) => {
      this.sceneManager.scene.remove(meshGroup);
    });
    this.meshObjects.clear();

    this.cssLabels.forEach((cssObj) => {
      this.sceneManager.cssScene.remove(cssObj);
    });
    this.cssLabels.clear();

    this.nodes.clear();
    this.selectedNodeId = null;
    if (this.onStateChanged) this.onStateChanged();
  }

  getAllNodes() {
    return Array.from(this.nodes.values());
  }
}
