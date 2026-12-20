// Instanced models: hundreds of enemies, gems or debris in a handful of draw calls.
//
// const model = new InstancedModel(scene, [
//   { geo: new THREE.BoxGeometry(1,2,1), color: 0x557733, pos: [0,1,0] },
//   { geo: helmetGeo, color: 0x334422, pos: [0,2.1,0], rot: [0,0,0], scale: [1,1,1] },
// ], 400);
// const i = model.alloc();                 // slot index or -1 when full
// model.set(i, x, y, z, yaw, scale);       // yaw: rotation about Y (use yawOf())
// model.flash(i, 1);                       // 0..1 hit flash (whitens all parts)
// model.free(i);
// call model.commit() once per frame after all set() calls (enemies.js does this).
//
// Parts can be animated per instance with set(i, x,y,z,yaw,scale, bob) where
// bob lifts parts flagged {bob: true} (legs/wings), cheap but readable.

import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _local = new THREE.Matrix4();

const _white4 = new THREE.Color(4, 4, 4);
export class InstancedModel {
  constructor(scene, parts, capacity = 256, { castShadow = false, emissiveFlash = true } = {}) {
    this.capacity = capacity;
    this.parts = parts.map((p) => {
      const mat = p.material || new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, emissive: p.emissive ?? 0x000000 });
      const mesh = new THREE.InstancedMesh(p.geo, mat, capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = castShadow;
      const base = new THREE.Color(p.color ?? 0xffffff);
      for (let i = 0; i < capacity; i++) mesh.setColorAt(i, base);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(...(p.pos || [0, 0, 0])),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot || [0, 0, 0]))),
        new THREE.Vector3(...(p.scale || [1, 1, 1])));
      return { mesh, base, local, bob: !!p.bob, spin: p.spin || 0, outline: !!p.outline };
    });
    this.free_ = [];
    this.used = 0;      // high-water mark
    this.alive = new Uint8Array(capacity);
    this.flashes = new Float32Array(capacity);
    this.tints = new Array(capacity).fill(null);
    this.outlines = new Array(capacity).fill(null); // per-instance colour for parts flagged {outline: true}
    this.dirty = false;
  }
  alloc() {
    let i = this.free_.length ? this.free_.pop() : (this.used < this.capacity ? this.used++ : -1);
    if (i < 0) return -1;
    this.alive[i] = 1; this.tints[i] = null; this.outlines[i] = null; this.flash(i, 0);
    return i;
  }
  free(i) {
    if (i < 0 || !this.alive[i]) return;
    this.alive[i] = 0;
    _m.makeScale(0, 0, 0);
    for (const p of this.parts) p.mesh.setMatrixAt(i, _m);
    this.free_.push(i);
    this.dirty = true;
  }
  // tint: optional THREE.Color multiplier applied to every part (elite/boss variants)
  tint(i, color) { this.tints[i] = color ? new THREE.Color(color) : null; this.flash(i, this.flashes[i]); }
  // outline colour for this instance (parts flagged {outline: true}); null = the part's own colour
  outline(i, color) { this.outlines[i] = color != null ? new THREE.Color(color) : null; this.flash(i, this.flashes[i]); }
  set(i, x, y, z, yaw = 0, scale = 1, bob = 0, tilt = 0) {
    if (i < 0) return;
    _q.setFromEuler(_e.set(tilt, yaw, 0, 'YXZ'));
    _m.compose(_p.set(x, y, z), _q, _s.set(scale, scale, scale));
    for (const p of this.parts) {
      _local.copy(p.local);
      if (p.bob && bob) _local.elements[13] += bob;
      if (p.spin) { _local.multiply(new THREE.Matrix4().makeRotationY(p.spin * performance.now() / 1000)); }
      p.mesh.setMatrixAt(i, _local.premultiply(_m));
    }
    this.dirty = true;
  }
  flash(i, f) {
    this.flashes[i] = f;
    const t = this.tints[i];
    for (const p of this.parts) {
      if (p.outline) _c.copy(this.outlines[i] || p.base);
      else { _c.copy(p.base); if (t) _c.multiply(t); }
      if (f > 0) _c.lerp(_white4, Math.min(1, f));
      p.mesh.setColorAt(i, _c);
    }
    this.dirty = true;
  }
  commit() {
    if (!this.dirty) return;
    for (const p of this.parts) {
      p.mesh.count = this.used;
      p.mesh.instanceMatrix.needsUpdate = true;
      p.mesh.instanceColor.needsUpdate = true;
    }
    this.dirty = false;
  }
  dispose(scene) { for (const p of this.parts) { scene.remove(p.mesh); p.mesh.dispose(); } }
}
