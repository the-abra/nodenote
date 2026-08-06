import * as THREE from 'three';

// Shared geometry and material for high-performance glowing pulse dots
const PULSE_GEO = new THREE.SphereGeometry(3.5, 12, 12);
const PULSE_MAT = new THREE.MeshBasicMaterial({
  color: 0x64d2ff,
  transparent: true,
  opacity: 0.95
});

export class ConstellationManager {
  constructor(sceneManager, nodeManager, onStateChanged) {
    this.sceneManager = sceneManager;
    this.nodeManager = nodeManager;
    this.onStateChanged = onStateChanged;

    this.connections = new Map(); // id -> { id, fromId, toId }
    this.lineMeshes = new Map(); // id -> THREE.Line
    this.pulseMeshes = new Map(); // id -> THREE.Mesh
    this.curves = new Map(); // id -> THREE.Curve

    this.isConnectingMode = false;
    this.sourceNodeId = null;

    // Authentic n8n Connector Material (Electric Cyan Vector Line)
    this.sharedLineMaterial = new THREE.LineDashedMaterial({
      color: 0x38bdf8,
      dashSize: 8,
      gapSize: 6,
      transparent: true,
      opacity: 0.85
    });

    this.initListeners();
    this.initAnimationLoop();
  }

  addConnection(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return null;

    const existing = Array.from(this.connections.values()).find(
      c => (c.fromId === fromId && c.toId === toId) || (c.fromId === toId && c.toId === fromId)
    );
    if (existing) return existing;

    const id = 'conn_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const connData = { id, fromId, toId };

    this.connections.set(id, connData);

    this.nodeManager.incrementConnectionsCount(toId);
    this.nodeManager.incrementConnectionsCount(fromId);

    this.updateConnectionMesh(id);

    if (this.onStateChanged) this.onStateChanged();
    return connData;
  }

  removeConnection(id) {
    const mesh = this.lineMeshes.get(id);
    if (mesh) {
      this.sceneManager.scene.remove(mesh);
      mesh.geometry.dispose();
      this.lineMeshes.delete(id);
    }

    const pulse = this.pulseMeshes.get(id);
    if (pulse) {
      this.sceneManager.scene.remove(pulse);
      this.pulseMeshes.delete(id);
    }

    this.curves.delete(id);
    this.connections.delete(id);

    if (this.onStateChanged) this.onStateChanged();
  }

  removeConnectionsForNode(nodeId) {
    const toRemove = [];
    this.connections.forEach((conn, id) => {
      if (conn.fromId === nodeId || conn.toId === nodeId) {
        toRemove.push(id);
      }
    });
    toRemove.forEach(id => this.removeConnection(id));
  }

  updateConnectionMesh(id) {
    const conn = this.connections.get(id);
    if (!conn) return;

    const nodeA = this.nodeManager.nodes.get(conn.fromId);
    const nodeB = this.nodeManager.nodes.get(conn.toId);

    if (!nodeA || !nodeB) {
      this.removeConnection(id);
      return;
    }

    const start = new THREE.Vector3(nodeA.position.x, nodeA.position.y, nodeA.position.z);
    const end = new THREE.Vector3(nodeB.position.x, nodeB.position.y, nodeB.position.z);

    let curve;
    if (this.nodeManager && this.nodeManager.viewMode === 'cards') {
      const cardHalfWidth = 150;
      const isAleftOfB = nodeA.position.x <= nodeB.position.x;

      if (isAleftOfB) {
        start.x += cardHalfWidth;
        end.x -= cardHalfWidth;
      } else {
        start.x -= cardHalfWidth;
        end.x += cardHalfWidth;
      }

      // n8n Orthogonal S-Curve Cubic Bezier Calculation
      const dx = Math.abs(end.x - start.x);
      const offset = Math.max(dx * 0.5, 70);

      const v1 = start.clone().add(new THREE.Vector3(isAleftOfB ? offset : -offset, 0, 0));
      const v2 = end.clone().add(new THREE.Vector3(isAleftOfB ? -offset : offset, 0, 0));

      curve = new THREE.CubicBezierCurve3(start, v1, v2, end);
    } else {
      const dist = start.distanceTo(end);
      const midPoint = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
      midPoint.y += Math.min(dist * 0.15, 50);
      curve = new THREE.QuadraticBezierCurve3(start, midPoint, end);
    }

    this.curves.set(id, curve);

    const points = curve.getPoints(24);

    let lineMesh = this.lineMeshes.get(id);
    if (!lineMesh) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      lineMesh = new THREE.Line(geometry, this.sharedLineMaterial);
      lineMesh.computeLineDistances();
      lineMesh.userData = { connectionId: id };
      this.sceneManager.scene.add(lineMesh);
      this.lineMeshes.set(id, lineMesh);
    } else {
      lineMesh.geometry.setFromPoints(points);
      lineMesh.computeLineDistances();
    }

    // Animated n8n Data Flow Pulse Dot
    let pulseMesh = this.pulseMeshes.get(id);
    if (!pulseMesh) {
      pulseMesh = new THREE.Mesh(PULSE_GEO, PULSE_MAT);
      this.sceneManager.scene.add(pulseMesh);
      this.pulseMeshes.set(id, pulseMesh);
    }
  }

  initAnimationLoop() {
    const animate = (time) => {
      requestAnimationFrame(animate);

      // Animate flowing data pulses along n8n connector curves
      this.curves.forEach((curve, id) => {
        const pulse = this.pulseMeshes.get(id);
        if (pulse && curve) {
          const speed = 0.0006;
          const connIdx = parseInt(id.replace(/\D/g, ''), 10) || 0;
          const progress = (time * speed + connIdx * 0.2) % 1;
          const pos = curve.getPoint(progress);
          if (pos) pulse.position.copy(pos);
        }
      });
    };
    requestAnimationFrame(animate);
  }

  updateConnectionsForNode(nodeId) {
    this.connections.forEach((conn, id) => {
      if (conn.fromId === nodeId || conn.toId === nodeId) {
        this.updateConnectionMesh(id);
      }
    });
  }

  startConnecting(sourceId) {
    this.isConnectingMode = true;
    this.sourceNodeId = sourceId;

    const banner = document.getElementById('connection-banner');
    const bannerText = document.getElementById('banner-text');

    if (banner && bannerText) {
      const sourceNode = this.nodeManager.nodes.get(sourceId);
      bannerText.textContent = `Click target node to connect with "${sourceNode ? sourceNode.title : 'Node'}"...`;
      banner.classList.remove('hidden');
    }
  }

  cancelConnecting() {
    this.isConnectingMode = false;
    this.sourceNodeId = null;

    const banner = document.getElementById('connection-banner');
    if (banner) banner.classList.add('hidden');
  }

  initListeners() {
    const cancelBtn = document.getElementById('btn-cancel-connection');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => this.cancelConnecting());
    }
  }

  clearAll() {
    this.lineMeshes.forEach((mesh) => {
      this.sceneManager.scene.remove(mesh);
      mesh.geometry.dispose();
    });
    this.lineMeshes.clear();

    this.pulseMeshes.forEach((pulse) => {
      this.sceneManager.scene.remove(pulse);
    });
    this.pulseMeshes.clear();

    this.curves.clear();
    this.connections.clear();
    this.cancelConnecting();
    if (this.onStateChanged) this.onStateChanged();
  }

  updateRubberBand(startPos, endPos) {
    if (!startPos || !endPos) return;

    const curve = new THREE.LineCurve3(
      new THREE.Vector3(startPos.x, startPos.y, startPos.z),
      new THREE.Vector3(endPos.x, endPos.y, endPos.z)
    );
    const points = curve.getPoints(2);

    if (!this.rubberBandMesh) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      this.rubberBandMesh = new THREE.Line(geometry, new THREE.LineDashedMaterial({
        color: 0x38bdf8,
        dashSize: 6,
        gapSize: 4,
        transparent: true,
        opacity: 0.9
      }));
      this.rubberBandMesh.computeLineDistances();
      this.sceneManager.scene.add(this.rubberBandMesh);
    } else {
      this.rubberBandMesh.geometry.setFromPoints(points);
      this.rubberBandMesh.computeLineDistances();
    }
  }

  removeRubberBand() {
    if (this.rubberBandMesh) {
      this.sceneManager.scene.remove(this.rubberBandMesh);
      this.rubberBandMesh.geometry.dispose();
      if (this.rubberBandMesh.material) this.rubberBandMesh.material.dispose();
      this.rubberBandMesh = null;
    }
  }

  getAllConnections() {
    return Array.from(this.connections.values());
  }
}
