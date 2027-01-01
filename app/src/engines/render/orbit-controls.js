import { Vec2, Vec3, clamp } from '../../kernel/math3d.js';

const EPS = 1e-6;
const TWO_PI = Math.PI * 2;
const STATE = { NONE: -1, ROTATE: 0, DOLLY: 1, PAN: 2, TOUCH_ROTATE: 3, TOUCH_DOLLY_PAN: 4 };

export class OrbitControls {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;
    this.target = new Vec3();
    this.enableDamping = false;
    this.dampingFactor = 0.05;
    this.minDistance = 0;
    this.maxDistance = Infinity;
    this.minPolarAngle = 0;
    this.maxPolarAngle = Math.PI;
    this.rotateSpeed = 1;
    this.zoomSpeed = 1;
    this.panSpeed = 1;
    this.autoRotate = false;
    this.autoRotateSpeed = 2;

    this._listeners = {};
    this._state = STATE.NONE;
    this._pointers = [];
    this._pointerPositions = new Map();
    this._spherical = { radius: 1, phi: Math.PI * 0.5, theta: 0 };
    this._sphericalDelta = { phi: 0, theta: 0 };
    this._panOffset = new Vec3();
    this._scale = 1;
    this._offset = new Vec3();
    this._panVec = new Vec3();
    this._lastPosition = new Vec3(NaN, NaN, NaN);
    this._lastTarget = new Vec3(NaN, NaN, NaN);
    this._rotateStart = new Vec2();
    this._rotateEnd = new Vec2();
    this._rotateDelta = new Vec2();
    this._panStart = new Vec2();
    this._panEnd = new Vec2();
    this._panDelta = new Vec2();
    this._dollyStart = new Vec2();
    this._dollyEnd = new Vec2();
    this._syncSpherical();
    this._bindEvents();
  }

  addEventListener(type, fn) {
    (this._listeners[type] ||= []).push(fn);
  }

  _emit(type) {
    const list = this._listeners[type];
    if (list) for (const fn of list) fn();
  }

  getDistance() { return this.camera.position.distanceTo(this.target); }
  getAzimuthalAngle() { return this._spherical.theta; }
  getPolarAngle() { return this._spherical.phi; }

  _syncSpherical() {
    this._offset.subVectors(this.camera.position, this.target);
    const radius = this._offset.length();
    this._spherical.radius = radius;
    if (radius === 0) {
      this._spherical.theta = 0;
      this._spherical.phi = 0;
    } else {
      this._spherical.theta = Math.atan2(this._offset.x, this._offset.z);
      this._spherical.phi = Math.acos(clamp(this._offset.y / radius, -1, 1));
    }
  }

  _zoomScale(deltaY) {
    const factor = Math.pow(0.95, this.zoomSpeed);
    if (deltaY < 0) this._scale *= factor;
    else if (deltaY > 0) this._scale /= factor;
  }

  _rotateLeft(angle) { this._sphericalDelta.theta -= angle; }
  _rotateUp(angle) { this._sphericalDelta.phi -= angle; }

  _pan(deltaX, deltaY) {
    const el = this.domElement;
    const h = el.clientHeight || window.innerHeight || 1;
    const offset = this._offset.subVectors(this.camera.position, this.target);
    const targetDistance = offset.length() * Math.tan((this.camera.fov * 0.5) * Math.PI / 180);
    const scaleX = (2 * deltaX * targetDistance) / h;
    const scaleY = (2 * deltaY * targetDistance) / h;
    this._panVec.setFromMatrixColumn(this.camera.matrixWorld, 0).multiplyScalar(-scaleX);
    this._panOffset.add(this._panVec);
    this._panVec.setFromMatrixColumn(this.camera.matrixWorld, 1).multiplyScalar(scaleY);
    this._panOffset.add(this._panVec);
  }

  _trackPointer(e) {
    let p = this._pointerPositions.get(e.pointerId);
    if (!p) {
      p = new Vec2();
      this._pointerPositions.set(e.pointerId, p);
    }
    p.set(e.pageX, e.pageY);
  }

  _secondPointer(e) {
    const id = e.pointerId === this._pointers[0] ? this._pointers[1] : this._pointers[0];
    return this._pointerPositions.get(id);
  }

  _bindEvents() {
    const el = this.domElement;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      if (this._pointers.length === 0) {
        el.setPointerCapture?.(e.pointerId);
      }
      this._pointers.push(e.pointerId);
      this._trackPointer(e);
      if (this._pointers.length === 1) {
        if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
          this._state = STATE.PAN;
          this._panStart.set(e.clientX, e.clientY);
        } else if (e.button === 0 || e.button === 2) {
          this._state = STATE.ROTATE;
          this._rotateStart.set(e.clientX, e.clientY);
        }
      } else if (this._pointers.length === 2) {
        this._state = STATE.TOUCH_DOLLY_PAN;
        const other = this._secondPointer(e);
        const dx = e.pageX - other.x, dy = e.pageY - other.y;
        this._dollyStart.set(0, Math.hypot(dx, dy));
        this._panStart.set(0.5 * (e.pageX + other.x), 0.5 * (e.pageY + other.y));
      }
      if (this._state !== STATE.NONE) this._emit('start');
    });

    el.addEventListener('pointermove', e => {
      if (this._state === STATE.NONE || !this._pointerPositions.has(e.pointerId)) return;
      this._trackPointer(e);
      const h = el.clientHeight || window.innerHeight || 1;
      if (this._state === STATE.ROTATE) {
        this._rotateEnd.set(e.clientX, e.clientY);
        this._rotateDelta.subVectors(this._rotateEnd, this._rotateStart);
        this._rotateLeft((TWO_PI * this._rotateDelta.x / h) * this.rotateSpeed);
        this._rotateUp((TWO_PI * this._rotateDelta.y / h) * this.rotateSpeed);
        this._rotateStart.copy(this._rotateEnd);
        this._emit('input');
      } else if (this._state === STATE.PAN) {
        this._panEnd.set(e.clientX, e.clientY);
        this._panDelta.subVectors(this._panEnd, this._panStart);
        this._pan(this._panDelta.x * this.panSpeed, this._panDelta.y * this.panSpeed);
        this._panStart.copy(this._panEnd);
        this._emit('input');
      } else if (this._state === STATE.TOUCH_DOLLY_PAN && this._pointers.length >= 2) {
        const other = this._secondPointer(e);
        if (!other) return;
        const dx = e.pageX - other.x, dy = e.pageY - other.y;
        const dist = Math.hypot(dx, dy);
        this._dollyEnd.set(0, dist);
        if (this._dollyStart.y > 0) {
          this._scale *= Math.pow(this._dollyStart.y / Math.max(1, dist), this.zoomSpeed);
        }
        this._dollyStart.copy(this._dollyEnd);
        this._panEnd.set(0.5 * (e.pageX + other.x), 0.5 * (e.pageY + other.y));
        this._panDelta.subVectors(this._panEnd, this._panStart);
        this._pan(this._panDelta.x * this.panSpeed, this._panDelta.y * this.panSpeed);
        this._panStart.copy(this._panEnd);
        this._emit('input');
      }
    });

    const onUp = e => {
      this._pointerPositions.delete(e.pointerId);
      const idx = this._pointers.indexOf(e.pointerId);
      if (idx !== -1) this._pointers.splice(idx, 1);
      if (this._pointers.length === 0) {
        this._state = STATE.NONE;
        el.releasePointerCapture?.(e.pointerId);
      } else if (this._pointers.length === 1) {
        const rem = this._pointerPositions.get(this._pointers[0]);
        if (rem) {
          this._state = STATE.ROTATE;
          this._rotateStart.set(rem.x, rem.y);
        }
      }
    };
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('wheel', e => {
      e.preventDefault();
      this._zoomScale(e.deltaY);
      this._emit('start');
    }, { passive: false });
  }

  update(dt = 0) {
    const cam = this.camera;
    const externalMove = !this._lastPosition.equals(cam.position) || !this._lastTarget.equals(this.target);
    if (externalMove) {
      this._syncSpherical();
      if (!Number.isNaN(this._lastPosition.x)) {
        this._sphericalDelta.theta = 0;
        this._sphericalDelta.phi = 0;
        this._panOffset.set(0, 0, 0);
        this._scale = 1;
      }
    }

    if (this.autoRotate && this._state === STATE.NONE) {
      const step = dt > 0 ? dt : 1 / 60;
      this._rotateLeft((TWO_PI / 60) * this.autoRotateSpeed * step);
    }

    // Same easing in seconds at 30, 60 and high-refresh display rates.
    const damping = 1 - Math.pow(1 - this.dampingFactor, dt > 0 ? dt * 60 : 1);
    if (this.enableDamping) {
      this._spherical.theta += this._sphericalDelta.theta * damping;
      this._spherical.phi += this._sphericalDelta.phi * damping;
      this.target.addScaledVector(this._panOffset, damping);
    } else {
      this._spherical.theta += this._sphericalDelta.theta;
      this._spherical.phi += this._sphericalDelta.phi;
      this.target.add(this._panOffset);
    }

    this._spherical.phi = clamp(this._spherical.phi, Math.max(EPS, this.minPolarAngle), Math.min(Math.PI - EPS, this.maxPolarAngle));
    this._spherical.radius = clamp(this._spherical.radius * this._scale, this.minDistance, this.maxDistance);

    const sinPhiRadius = Math.sin(this._spherical.phi) * this._spherical.radius;
    this._offset.set(
      sinPhiRadius * Math.sin(this._spherical.theta),
      Math.cos(this._spherical.phi) * this._spherical.radius,
      sinPhiRadius * Math.cos(this._spherical.theta)
    );

    cam.position.addVectors(this.target, this._offset);
    cam.lookAt(this.target);

    if (this.enableDamping) {
      const keep = 1 - damping;
      this._sphericalDelta.theta *= keep;
      this._sphericalDelta.phi *= keep;
      this._panOffset.multiplyScalar(keep);
      if (Math.abs(this._sphericalDelta.theta) < EPS) this._sphericalDelta.theta = 0;
      if (Math.abs(this._sphericalDelta.phi) < EPS) this._sphericalDelta.phi = 0;
      if (this._panOffset.lengthSq() < EPS * EPS) this._panOffset.set(0, 0, 0);
    } else {
      this._sphericalDelta.theta = 0;
      this._sphericalDelta.phi = 0;
      this._panOffset.set(0, 0, 0);
    }
    this._scale = 1;

    // Orientation is determined entirely by eye + target. An angle test
    // against an unnormalised float32 quaternion can keep a still scene awake.
    const changed = Number.isNaN(this._lastPosition.x)
      || cam.position.distanceTo(this._lastPosition) > EPS
      || this.target.distanceTo(this._lastTarget) > EPS;
    this._lastPosition.copy(cam.position);
    this._lastTarget.copy(this.target);
    if (changed) this._emit('change');
    return changed;
  }
}
