import * as THREE from 'three';

// Shared geometry and material for high-performance glowing pulse dots
const PULSE_GEO = new THREE.SphereGeometry(3, 8, 8);
const PULSE_MAT = new THREE.MeshBasicMaterial({
  color: 0x64d2ff,
  transparent: true,
  opacity: 0.95,
  depthWrite: false,
  blending: THREE.AdditiveBlending
});

export class ConstellationManager {
  constructor(sceneManager, nodeManager, onStateChanged) {
    this.sceneManager = sceneManager;
    this.nodeManager = nodeManager;
    this.onStateChanged = onStateChanged;

    this.connections = new Map(); // id -> { id, fromId, toId }
    this.lineMeshes = new Map(); // id -> THREE.Line
    this.curves = new Map(); // id -> THREE.Curve

    this.isConnectingMode = false;
    this.sourceNodeId = null;

    // High performance InstancedMesh: 1 single draw call for all 500+ glowing pulses!
    this.maxPulses = 500;
    this.pulseInstancedMesh = new THREE.InstancedMesh(PULSE_GEO, PULSE_MAT, this.maxPulses);
    this.pulseInstancedMesh.count = 0;
    this.pulseInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sceneManager.scene.add(this.pulseInstancedMesh);

    this.dummyObject = new THREE.Object3D();

    this.initListeners();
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
      if (mesh.material) mesh.material.dispose();
      this.lineMeshes.delete(id);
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

    const dist = start.distanceTo(end);
    const midPoint = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    midPoint.y += Math.min(dist * 0.08, 35);
    const curve = new THREE.QuadraticBezierCurve3(start, midPoint, end);
    this.curves.set(id, curve);

    const points = curve.getPoints(32);


    let lineMesh = this.lineMeshes.get(id);
    if (!lineMesh) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = new THREE.LineDashedMaterial({
        color: 0x38bdf8,
        dashSize: 8,
        gapSize: 5,
        scale: 1,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      lineMesh = new THREE.Line(geometry, material);
      lineMesh.computeLineDistances();
      lineMesh.userData = { connectionId: id };
      this.sceneManager.scene.add(lineMesh);
      this.lineMeshes.set(id, lineMesh);
    } else {
      lineMesh.geometry.setFromPoints(points);
      lineMesh.computeLineDistances();
    }
  }


  // Unified animation tick called by Scene3DManager master loop (0 extra RAFs, 1 draw call!)
  update(time) {
    if (this.curves.size === 0) {
      if (this.pulseInstancedMesh.count !== 0) {
        this.pulseInstancedMesh.count = 0;
        this.pulseInstancedMesh.instanceMatrix.needsUpdate = true;
      }
      return;
    }

    let idx = 0;
    const speed = 0.0006;
    const dummy = this.dummyObject;

    this.curves.forEach((curve, id) => {
      if (idx < this.maxPulses) {
        const connIdx = parseInt(id.replace(/\D/g, ''), 10) || idx;
        const progress = (time * speed + connIdx * 0.2) % 1;
        const pos = curve.getPoint(progress);

        if (pos) {
          dummy.position.copy(pos);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          this.pulseInstancedMesh.setMatrixAt(idx, dummy.matrix);
          idx++;
        }
      }
    });

    this.pulseInstancedMesh.count = idx;
    this.pulseInstancedMesh.instanceMatrix.needsUpdate = true;
  }

  highlightConnectionsForNode(nodeId) {
    if (!nodeId) {
      this.clearHighlight();
      return;
    }

    this.connections.forEach((conn, id) => {
      const lineMesh = this.lineMeshes.get(id);
      if (lineMesh && lineMesh.material) {
        const isConnected = (conn.fromId === nodeId || conn.toId === nodeId);
        if (isConnected) {
          lineMesh.material.opacity = 1.0;
          lineMesh.material.color.setHex(0x64d2ff);
        } else {
          lineMesh.material.opacity = 0.35;
          lineMesh.material.color.setHex(0x1d4ed8);
        }
      }
    });
  }

  clearHighlight() {
    this.connections.forEach((_, id) => {
      const lineMesh = this.lineMeshes.get(id);
      if (lineMesh && lineMesh.material) {
        lineMesh.material.opacity = 0.85;
        lineMesh.material.color.setHex(0x38bdf8);
      }
    });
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

    if (this.pulseInstancedMesh) {
      this.pulseInstancedMesh.count = 0;
      this.pulseInstancedMesh.instanceMatrix.needsUpdate = true;
    }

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

