import * as THREE from 'three';

const normal = new THREE.Vector3();
const hit = new THREE.Vector3();
const pointer = new THREE.Vector2();
const ray = new THREE.Raycaster();
const plane = new THREE.Plane();

// Handles pointer, touch long-press, drag, wheel forwarding and double-click creation.
export function bindNodeInteractions(manager) {
  const stage = manager.container.parentElement;
  const scene = manager.sceneManager;
  const buttonAt = e => e.target.closest('.node-wrapper');

  const intersect = (e, source, begin) => {
    const { camera, width, height } = scene;
    pointer.set(2 * e.clientX / width - 1, 1 - 2 * e.clientY / height);
    ray.setFromCamera(pointer, camera);
    if (begin) plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(normal), hit.copy(source));
    return ray.ray.intersectPlane(plane, hit);
  };

  scene.canvas.addEventListener('pointermove', e => {
    if (manager.directPick && !e.buttons && e.pointerType !== 'touch' && !manager.drag && !scene.flight && !manager.arrangement && !manager.markdownModal?.activeNodeId) {
      manager.setHover(manager.pickLight(e)?.dataset.id ?? null);
    }
  });
  stage.addEventListener('pointerover', e => {
    if (e.pointerType !== 'touch' && !manager.drag && !scene.flight && !manager.arrangement && !manager.markdownModal?.activeNodeId && buttonAt(e)) {
      manager.setHover(buttonAt(e).dataset.id);
    }
  });
  stage.addEventListener('pointerout', e => {
    const button = buttonAt(e);
    if (button && !button.contains(e.relatedTarget)) manager.setHover(null);
  });
  stage.addEventListener('contextmenu', e => {
    e.preventDefault();
    const button = buttonAt(e) || manager.pickLight(e);
    if (!button || manager.drag?.moved) return;
    clearTimeout(manager.longPress);
    manager.drag = null;
    manager.openContextMenu(button.dataset.id, e.clientX, e.clientY);
  });
  manager.container.addEventListener('wheel', e => {
    e.preventDefault();
    scene.canvas.dispatchEvent(new WheelEvent('wheel', e));
  }, { passive: false });

  stage.addEventListener('pointerdown', e => {
    const button = buttonAt(e) || manager.pickLight(e);
    if (!button || manager.drag || manager.arrangement) return;
    if (e.target === scene.canvas) e.stopPropagation();
    const id = button.dataset.id;
    const links = manager.constellationManager;
    if (e.button === 1) {
      e.preventDefault();
      if (links.isConnectingMode) links.pick(id);
      else links.startConnecting(id);
      return;
    }
    if (e.button !== 0 && !(e.shiftKey && e.button === 2)) return;
    scene.flight = null;
    const node = manager.nodes.get(id);
    const p = intersect(e, node.position, true);
    if (!p) return;
    manager.setHover(null);
    manager.drag = {
      x: e.clientX, y: e.clientY, offset: new THREE.Vector3().subVectors(node.position, p),
      pointerId: e.pointerId, button, node
    };
    (e.target === scene.canvas ? scene.canvas : button).setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      manager.longPress = setTimeout(() => {
        manager.drag = null;
        manager.openContextMenu(id, e.clientX, e.clientY);
      }, 540);
    }
  }, true);

  stage.addEventListener('pointermove', e => {
    const drag = manager.drag;
    if (!drag || drag.pointerId !== e.pointerId || manager.constellationManager.isConnectingMode) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    clearTimeout(manager.longPress);
    const p = intersect(e);
    if (!p) return;
    p.add(drag.offset);
    drag.moved = true;
    drag.button.classList.add('dragging');
    manager.framed = false;
    Object.assign(drag.node.position, { x: p.x, y: p.y, z: p.z });
    drag.node.updatedAt = Date.now();
    scene.invalidate();
  });

  const release = e => {
    clearTimeout(manager.longPress);
    const drag = manager.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;
    manager.drag = null;
    drag.button.classList.remove('dragging');
    if (drag.moved) manager.onStateChanged();
    else if (e.type === 'pointerup' && e.button === 0) manager.openNode(drag.node.id);
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('lostpointercapture', release);
  stage.addEventListener('click', e => {
    if (e.detail === 0 && buttonAt(e)) manager.openNode(buttonAt(e).dataset.id);
  });
  scene.canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    manager.markdownModal.close();
    manager.selectNode(null);
  });
  scene.canvas.addEventListener('dblclick', e => {
    if (manager.constellationManager.isConnectingMode) return;
    const p = intersect(e, scene.controls.target, true);
    if (p) manager.newNote({ x: p.x, y: p.y, z: p.z });
  });
}
