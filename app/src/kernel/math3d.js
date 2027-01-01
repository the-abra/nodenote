const DEG2RAD = Math.PI / 180;

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function ceilPowerOfTwo(value) {
  return Math.pow(2, Math.ceil(Math.log2(Math.max(1, value))));
}

/** Parse `#rrggbb`, `#rgb`, or `0xrrggbb` into normalized sRGB `[r, g, b]` in 0..1. */
export function srgbHexToRgb(hex) {
  let num = hex;
  if (typeof hex === 'string') {
    const clean = hex.startsWith('#') ? hex.slice(1) : hex;
    const full = clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean;
    num = parseInt(full, 16);
  }
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

const toLinear = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Parse hex color into linear-space `[r, g, b]` in 0..1. */
export function srgbToLinearRgb(hex) {
  const [r, g, b] = srgbHexToRgb(hex);
  return [toLinear(r), toLinear(g), toLinear(b)];
}

export class Vec2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
  copy(v) { this.x = v.x; this.y = v.y; return this; }
  clone() { return new Vec2(this.x, this.y); }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; return this; }
  length() { return Math.sqrt(this.x * this.x + this.y * this.y); }
  distanceTo(v) { const dx = this.x - v.x, dy = this.y - v.y; return Math.sqrt(dx * dx + dy * dy); }
}

export class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vec3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  addVectors(a, b) { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length() { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); }
  distanceTo(v) { const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z; return Math.sqrt(dx * dx + dy * dy + dz * dz); }
  normalize() { return this.divideScalar(this.length() || 1); }
  setLength(len) { return this.normalize().multiplyScalar(len); }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  equals(v) { return this.x === v.x && this.y === v.y && this.z === v.z; }
  min(v) {
    this.x = Math.min(this.x, v.x);
    this.y = Math.min(this.y, v.y);
    this.z = Math.min(this.z, v.z);
    return this;
  }
  max(v) {
    this.x = Math.max(this.x, v.x);
    this.y = Math.max(this.y, v.y);
    this.z = Math.max(this.z, v.z);
    return this;
  }
  crossVectors(a, b) {
    const ax = a.x, ay = a.y, az = a.z;
    const bx = b.x, by = b.y, bz = b.z;
    this.x = ay * bz - az * by;
    this.y = az * bx - ax * bz;
    this.z = ax * by - ay * bx;
    return this;
  }
  lerpVectors(v1, v2, alpha) {
    this.x = v1.x + (v2.x - v1.x) * alpha;
    this.y = v1.y + (v2.y - v1.y) * alpha;
    this.z = v1.z + (v2.z - v1.z) * alpha;
    return this;
  }
  applyMatrix4(m) {
    const x = this.x, y = this.y, z = this.z, e = m.elements;
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
    this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
    this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
    return this;
  }
  setFromMatrixColumn(m, index) {
    const e = m.elements, i = index * 4;
    this.x = e[i]; this.y = e[i + 1]; this.z = e[i + 2];
    return this;
  }
  project(camera) {
    return this.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  }
}

export class Vec4 {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  applyMatrix4(m) {
    const x = this.x, y = this.y, z = this.z, w = this.w, e = m.elements;
    this.x = e[0] * x + e[4] * y + e[8] * z + e[12] * w;
    this.y = e[1] * x + e[5] * y + e[9] * z + e[13] * w;
    this.z = e[2] * x + e[6] * y + e[10] * z + e[14] * w;
    this.w = e[3] * x + e[7] * y + e[11] * z + e[15] * w;
    return this;
  }
}

export class Quat {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  clone() { return new Quat(this.x, this.y, this.z, this.w); }
  dot(q) { return this.x * q.x + this.y * q.y + this.z * q.z + this.w * q.w; }
  angleTo(q) { return 2 * Math.acos(Math.abs(clamp(this.dot(q), -1, 1))); }
  setFromRotationMatrix(m) {
    const te = m.elements;
    const m11 = te[0], m12 = te[4], m13 = te[8];
    const m21 = te[1], m22 = te[5], m23 = te[9];
    const m31 = te[2], m32 = te[6], m33 = te[10];
    const trace = m11 + m22 + m33;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1);
      this.w = 0.25 / s;
      this.x = (m32 - m23) * s;
      this.y = (m13 - m31) * s;
      this.z = (m21 - m12) * s;
    } else if (m11 > m22 && m11 > m33) {
      const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
      this.w = (m32 - m23) / s;
      this.x = 0.25 * s;
      this.y = (m12 + m21) / s;
      this.z = (m13 + m31) / s;
    } else if (m22 > m33) {
      const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
      this.w = (m13 - m31) / s;
      this.x = (m12 + m21) / s;
      this.y = 0.25 * s;
      this.z = (m23 + m32) / s;
    } else {
      const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
      this.w = (m21 - m12) / s;
      this.x = (m13 + m31) / s;
      this.y = (m23 + m32) / s;
      this.z = 0.25 * s;
    }
    const length = Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w);
    this.x /= length; this.y /= length; this.z /= length; this.w /= length;
    return this;
  }
}

const _lx = new Vec3(), _ly = new Vec3(), _lz = new Vec3();

export class Mat4 {
  constructor() {
    this.elements = new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);
  }
  identity() {
    const e = this.elements;
    e[0] = 1; e[4] = 0; e[8] = 0;  e[12] = 0;
    e[1] = 0; e[5] = 1; e[9] = 0;  e[13] = 0;
    e[2] = 0; e[6] = 0; e[10] = 1; e[14] = 0;
    e[3] = 0; e[7] = 0; e[11] = 0; e[15] = 1;
    return this;
  }
  copy(m) { this.elements.set(m.elements); return this; }
  setPosition(v) {
    const e = this.elements;
    e[12] = v.x; e[13] = v.y; e[14] = v.z;
    return this;
  }
  makeRotationFromQuaternion(q) {
    const e = this.elements;
    const { x, y, z, w } = q;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    e[0] = 1 - (yy + zz); e[4] = xy - wz;       e[8] = xz + wy;
    e[1] = xy + wz;       e[5] = 1 - (xx + zz); e[9] = yz - wx;
    e[2] = xz - wy;       e[6] = yz + wx;       e[10] = 1 - (xx + yy);
    e[3] = 0; e[7] = 0; e[11] = 0; e[15] = 1;
    return this;
  }
  multiplyMatrices(a, b) {
    const ae = a.elements, be = b.elements, te = this.elements;
    const a11 = ae[0], a12 = ae[4], a13 = ae[8],  a14 = ae[12];
    const a21 = ae[1], a22 = ae[5], a23 = ae[9],  a24 = ae[13];
    const a31 = ae[2], a32 = ae[6], a33 = ae[10], a34 = ae[14];
    const a41 = ae[3], a42 = ae[7], a43 = ae[11], a44 = ae[15];
    for (let col = 0; col < 16; col += 4) {
      const b1 = be[col], b2 = be[col + 1], b3 = be[col + 2], b4 = be[col + 3];
      te[col]     = a11 * b1 + a12 * b2 + a13 * b3 + a14 * b4;
      te[col + 1] = a21 * b1 + a22 * b2 + a23 * b3 + a24 * b4;
      te[col + 2] = a31 * b1 + a32 * b2 + a33 * b3 + a34 * b4;
      te[col + 3] = a41 * b1 + a42 * b2 + a43 * b3 + a44 * b4;
    }
    return this;
  }
  makePerspective(left, right, top, bottom, near, far) {
    const e = this.elements;
    const x = 2 * near / (right - left);
    const y = 2 * near / (top - bottom);
    const a = (right + left) / (right - left);
    const b = (top + bottom) / (top - bottom);
    const c = -(far + near) / (far - near);
    const d = -2 * far * near / (far - near);
    e[0] = x; e[4] = 0; e[8] = a;   e[12] = 0;
    e[1] = 0; e[5] = y; e[9] = b;   e[13] = 0;
    e[2] = 0; e[6] = 0; e[10] = c;  e[14] = d;
    e[3] = 0; e[7] = 0; e[11] = -1; e[15] = 0;
    return this;
  }
  lookAt(eye, target, up) {
    const te = this.elements;
    _lz.subVectors(eye, target);
    if (_lz.lengthSq() === 0) _lz.z = 1;
    _lz.normalize();
    _lx.crossVectors(up, _lz);
    if (_lx.lengthSq() === 0) {
      if (Math.abs(up.z) === 1) _lz.x += 0.0001;
      else _lz.z += 0.0001;
      _lz.normalize();
      _lx.crossVectors(up, _lz);
    }
    _lx.normalize();
    _ly.crossVectors(_lz, _lx);
    te[0] = _lx.x; te[4] = _ly.x; te[8] = _lz.x;
    te[1] = _lx.y; te[5] = _ly.y; te[9] = _lz.y;
    te[2] = _lx.z; te[6] = _ly.z; te[10] = _lz.z;
    return this;
  }
  invert() {
    const te = this.elements;
    const n11 = te[0], n21 = te[1], n31 = te[2], n41 = te[3];
    const n12 = te[4], n22 = te[5], n32 = te[6], n42 = te[7];
    const n13 = te[8], n23 = te[9], n33 = te[10], n43 = te[11];
    const n14 = te[12], n24 = te[13], n34 = te[14], n44 = te[15];
    const t11 = n23 * n34 * n42 - n24 * n33 * n42 + n24 * n32 * n43 - n22 * n34 * n43 - n23 * n32 * n44 + n22 * n33 * n44;
    const t12 = n14 * n33 * n42 - n13 * n34 * n42 - n14 * n32 * n43 + n12 * n34 * n43 + n13 * n32 * n44 - n12 * n33 * n44;
    const t13 = n13 * n24 * n42 - n14 * n23 * n42 + n14 * n22 * n43 - n12 * n24 * n43 - n13 * n22 * n44 + n12 * n23 * n44;
    const t14 = n14 * n23 * n32 - n13 * n24 * n32 - n14 * n22 * n33 + n12 * n24 * n33 + n13 * n22 * n34 - n12 * n23 * n34;
    const det = n11 * t11 + n21 * t12 + n31 * t13 + n41 * t14;
    if (det === 0) {
      te.fill(0);
      return this;
    }
    const detInv = 1 / det;
    te[0] = t11 * detInv;
    te[1] = (n24 * n33 * n41 - n23 * n34 * n41 - n24 * n31 * n43 + n21 * n34 * n43 + n23 * n31 * n44 - n21 * n33 * n44) * detInv;
    te[2] = (n22 * n34 * n41 - n24 * n32 * n41 + n24 * n31 * n42 - n21 * n34 * n42 - n22 * n31 * n44 + n21 * n32 * n44) * detInv;
    te[3] = (n23 * n32 * n41 - n22 * n33 * n41 - n23 * n31 * n42 + n21 * n33 * n42 + n22 * n31 * n43 - n21 * n32 * n43) * detInv;
    te[4] = t12 * detInv;
    te[5] = (n13 * n34 * n41 - n14 * n33 * n41 + n14 * n31 * n43 - n11 * n34 * n43 - n13 * n31 * n44 + n11 * n33 * n44) * detInv;
    te[6] = (n14 * n32 * n41 - n12 * n34 * n41 - n14 * n31 * n42 + n11 * n34 * n42 + n12 * n31 * n44 - n11 * n32 * n44) * detInv;
    te[7] = (n12 * n33 * n41 - n13 * n32 * n41 + n13 * n31 * n42 - n11 * n33 * n42 - n12 * n31 * n43 + n11 * n32 * n43) * detInv;
    te[8] = t13 * detInv;
    te[9] = (n14 * n23 * n41 - n13 * n24 * n41 - n14 * n21 * n43 + n11 * n24 * n43 + n13 * n21 * n44 - n11 * n23 * n44) * detInv;
    te[10] = (n12 * n24 * n41 - n14 * n22 * n41 + n14 * n21 * n42 - n11 * n24 * n42 - n12 * n21 * n44 + n11 * n22 * n44) * detInv;
    te[11] = (n13 * n22 * n41 - n12 * n23 * n41 - n13 * n21 * n42 + n11 * n23 * n42 + n12 * n21 * n43 - n11 * n22 * n43) * detInv;
    te[12] = t14 * detInv;
    te[13] = (n13 * n24 * n31 - n14 * n23 * n31 + n14 * n21 * n33 - n11 * n24 * n33 - n13 * n21 * n34 + n11 * n23 * n34) * detInv;
    te[14] = (n14 * n22 * n31 - n12 * n24 * n31 - n14 * n21 * n32 + n11 * n24 * n32 + n12 * n21 * n34 - n11 * n22 * n34) * detInv;
    te[15] = (n12 * n23 * n31 - n13 * n22 * n31 + n13 * n21 * n32 - n11 * n23 * n32 - n12 * n21 * n33 + n11 * n22 * n33) * detInv;
    return this;
  }
}

export class Plane {
  constructor(normal = new Vec3(1, 0, 0), constant = 0) {
    this.normal = normal;
    this.constant = constant;
  }
  setFromNormalAndCoplanarPoint(normal, point) {
    this.normal.copy(normal);
    this.constant = -point.dot(this.normal);
    return this;
  }
}

const _invProj = new Mat4();
const _rayTarget = new Vec3();
const _lookTarget = new Vec3();

export class Ray {
  constructor() {
    this.origin = new Vec3();
    this.direction = new Vec3(0, 0, -1);
  }
  intersectPlane(plane, target) {
    const denom = plane.normal.dot(this.direction);
    if (denom === 0) {
      if (this.origin.dot(plane.normal) + plane.constant === 0) return target.copy(this.origin);
      return null;
    }
    const t = -(this.origin.dot(plane.normal) + plane.constant) / denom;
    if (t < 0) return null;
    return target.copy(this.direction).multiplyScalar(t).add(this.origin);
  }
}

export class Raycaster {
  constructor() { this.ray = new Ray(); }
  setFromCamera(coords, camera) {
    this.ray.origin.setFromMatrixColumn(camera.matrixWorld, 3);
    _invProj.copy(camera.projectionMatrix).invert();
    _rayTarget.set(coords.x, coords.y, 0.5).applyMatrix4(_invProj).applyMatrix4(camera.matrixWorld);
    this.ray.direction.copy(_rayTarget).sub(this.ray.origin).normalize();
    return this;
  }
}

export class PerspectiveCamera {
  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) {
    this.fov = fov;
    this.aspect = aspect;
    this.near = near;
    this.far = far;
    this.zoom = 1;
    this.view = null;
    this.position = new Vec3();
    this.up = new Vec3(0, 1, 0);
    this.quaternion = new Quat();
    this.matrixWorld = new Mat4();
    this.matrixWorldInverse = new Mat4();
    this.projectionMatrix = new Mat4();
    this.updateProjectionMatrix();
  }
  setViewOffset(fullWidth, fullHeight, x, y, width, height) {
    this.aspect = fullWidth / fullHeight;
    this.view = { enabled: true, fullWidth, fullHeight, offsetX: x, offsetY: y, width, height };
    this.updateProjectionMatrix();
  }
  updateProjectionMatrix() {
    const near = this.near;
    let top = near * Math.tan(DEG2RAD * 0.5 * this.fov) / this.zoom;
    let height = 2 * top;
    let width = this.aspect * height;
    let left = -0.5 * width;
    const view = this.view;
    if (view && view.enabled) {
      left += view.offsetX * width / view.fullWidth;
      top -= view.offsetY * height / view.fullHeight;
      width *= view.width / view.fullWidth;
      height *= view.height / view.fullHeight;
    }
    this.projectionMatrix.makePerspective(left, left + width, top, top - height, near, this.far);
  }
  lookAt(target, y, z) {
    if (typeof target === 'number') _lookTarget.set(target, y, z);
    else _lookTarget.copy(target);
    this.matrixWorld.lookAt(this.position, _lookTarget, this.up);
    this.matrixWorld.setPosition(this.position);
    this.quaternion.setFromRotationMatrix(this.matrixWorld);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }
  updateMatrixWorld() {
    this.matrixWorld.makeRotationFromQuaternion(this.quaternion);
    this.matrixWorld.setPosition(this.position);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }
  getWorldDirection(out) {
    const e = this.matrixWorld.elements;
    return out.set(-e[8], -e[9], -e[10]).normalize();
  }
}
