// Character-owned visual effects: cheap instanced glows used by signature
// weapons and specials so they look good regardless of the shared fx module.
// OWNER: characters agent.
//
//   VFX.seg(ax,ay,az, bx,by,bz, width, color, life)     glowing streak (additive box)
//   VFX.bolt(ax,ay,az, bx,by,bz, color, width, life, jag) jagged lightning made of segs
//   VFX.ring(x, z, r0, r1, color, life, y)              expanding flat glow ring
//   VFX.puff(x,y,z, vx,vy,vz, size, color, life, grow)  glowing particle
//   VFX.burst(x,y,z, n, color, speed, size, life, up)    n puffs in all directions
//   VFX.update(dt) (player.update calls it), VFX.clear() (player.dispose)
//   createBeam(colors) -> { show(ax,ay,az,bx,by,bz,width,pulse), hide(), dispose() }
// Three draw calls total for seg/ring/puff, no per-frame allocation.

import * as THREE from 'three';
import { G } from '../../../core/game.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color();
const X = new THREE.Vector3(1, 0, 0);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function addMat() {
  return new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
}

// A dense pool of short-lived instances (swap-remove), fields in typed arrays.
class Pool {
  constructor(geo, cap, fields) {
    this.cap = cap; this.n = 0; this.geo = geo; this.mesh = null;
    this.f = {};
    for (const k of fields) this.f[k] = new Float32Array(cap);
  }
  ensure() {
    if (this.mesh && this.mesh.parent === G.scene) return;
    if (!this.mesh) {
      this.mesh = new THREE.InstancedMesh(this.geo, addMat(), this.cap);
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 5;
      for (let i = 0; i < this.cap; i++) this.mesh.setColorAt(i, _c.setRGB(0, 0, 0));
      this.mesh.count = 0;
    }
    G.scene?.add(this.mesh);
  }
  add() {
    this.ensure();
    if (this.n >= this.cap) return -1;
    return this.n++;
  }
  kill(i) {
    const last = --this.n;
    if (i !== last) for (const k in this.f) this.f[k][i] = this.f[k][last];
  }
}

const segGeo = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0);
const ringGeo = new THREE.RingGeometry(0.86, 1, 40, 1).rotateX(-Math.PI / 2);
const puffGeo = new THREE.IcosahedronGeometry(1, 0);

const segs = new Pool(segGeo, 700, ['ax', 'ay', 'az', 'bx', 'by', 'bz', 'w', 'r', 'g', 'b', 'age', 'life']);
const rings = new Pool(ringGeo, 80, ['x', 'y', 'z', 'r0', 'r1', 'r', 'g', 'b', 'age', 'life']);
const puffs = new Pool(puffGeo, 500, ['x', 'y', 'z', 'vx', 'vy', 'vz', 's', 'r', 'g', 'b', 'age', 'life', 'grow']);

function setCol(pool, i, color) {
  _c.setHex(color);
  pool.f.r[i] = _c.r; pool.f.g[i] = _c.g; pool.f.b[i] = _c.b;
}

export const VFX = {
  seg(ax, ay, az, bx, by, bz, w = 0.3, color = 0xffffff, life = 0.15) {
    const i = segs.add(); if (i < 0) return;
    const f = segs.f;
    f.ax[i] = ax; f.ay[i] = ay; f.az[i] = az; f.bx[i] = bx; f.by[i] = by; f.bz[i] = bz;
    f.w[i] = w; f.age[i] = 0; f.life[i] = life; setCol(segs, i, color);
  },
  bolt(ax, ay, az, bx, by, bz, color = 0x9fe8ff, width = 0.35, life = 0.18, jag = 1.2, branches = 1) {
    const n = 7;
    let px = ax, py = ay, pz = az;
    const R = Math.random;
    for (let k = 1; k <= n; k++) {
      const t = k / n, j = k === n ? 0 : jag;
      const nx = ax + (bx - ax) * t + (R() - 0.5) * 2 * j;
      const ny = ay + (by - ay) * t + (R() - 0.5) * j;
      const nz = az + (bz - az) * t + (R() - 0.5) * 2 * j;
      VFX.seg(px, py, pz, nx, ny, nz, width * 2.4, color, life);
      VFX.seg(px, py, pz, nx, ny, nz, width * 0.8, 0xffffff, life * 0.8);
      if (branches > 0 && k === 3 && R() < 0.8) {
        VFX.seg(nx, ny, nz, nx + (R() - 0.5) * 4 * jag, ny - R() * 2 * jag, nz + (R() - 0.5) * 4 * jag, width, color, life * 0.7);
      }
      px = nx; py = ny; pz = nz;
    }
  },
  ring(x, z, r0, r1, color = 0xffffff, life = 0.4, y = 0.15) {
    const i = rings.add(); if (i < 0) return;
    const f = rings.f;
    f.x[i] = x; f.y[i] = y; f.z[i] = z; f.r0[i] = r0; f.r1[i] = r1; f.age[i] = 0; f.life[i] = life; setCol(rings, i, color);
  },
  puff(x, y, z, vx, vy, vz, size = 0.5, color = 0xffffff, life = 0.5, grow = 0) {
    const i = puffs.add(); if (i < 0) return;
    const f = puffs.f;
    f.x[i] = x; f.y[i] = y; f.z[i] = z; f.vx[i] = vx; f.vy[i] = vy; f.vz[i] = vz;
    f.s[i] = size; f.age[i] = 0; f.life[i] = life; f.grow[i] = grow; setCol(puffs, i, color);
  },
  burst(x, y, z, n, color, speed = 6, size = 0.4, life = 0.45, up = 0.5) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
      VFX.puff(x, y, z, Math.cos(a) * s, (Math.random() * 0.8 + up) * s * 0.6, Math.sin(a) * s, size * (0.6 + Math.random() * 0.6), color, life * (0.6 + Math.random() * 0.6));
    }
  },
  update(dt) {
    // streaks
    let f = segs.f, m = segs.mesh;
    for (let i = segs.n - 1; i >= 0; i--) { f.age[i] += dt; if (f.age[i] >= f.life[i]) segs.kill(i); }
    if (m) {
      for (let i = 0; i < segs.n; i++) {
        const k = 1 - f.age[i] / f.life[i];
        _a.set(f.ax[i], f.ay[i], f.az[i]); _b.set(f.bx[i], f.by[i], f.bz[i]);
        _d.subVectors(_b, _a); const len = _d.length() || 0.001; _d.divideScalar(len);
        _q.setFromUnitVectors(X, _d);
        const w = f.w[i] * (0.35 + 0.65 * k);
        _m.compose(_a, _q, _s.set(len, w, w));
        m.setMatrixAt(i, _m);
        m.setColorAt(i, _c.setRGB(f.r[i] * k, f.g[i] * k, f.b[i] * k));
      }
      m.count = segs.n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // rings
    f = rings.f; m = rings.mesh;
    for (let i = rings.n - 1; i >= 0; i--) { f.age[i] += dt; if (f.age[i] >= f.life[i]) rings.kill(i); }
    if (m) {
      for (let i = 0; i < rings.n; i++) {
        const t = f.age[i] / f.life[i], e = 1 - (1 - t) * (1 - t) * (1 - t), k = 1 - t;
        const r = f.r0[i] + (f.r1[i] - f.r0[i]) * e;
        _q.identity();
        _m.compose(_a.set(f.x[i], f.y[i], f.z[i]), _q, _s.set(r, 1, r));
        m.setMatrixAt(i, _m);
        m.setColorAt(i, _c.setRGB(f.r[i] * k, f.g[i] * k, f.b[i] * k));
      }
      m.count = rings.n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // puffs
    f = puffs.f; m = puffs.mesh;
    const drag = Math.exp(-3 * dt);
    for (let i = puffs.n - 1; i >= 0; i--) { f.age[i] += dt; if (f.age[i] >= f.life[i]) puffs.kill(i); }
    if (m) {
      for (let i = 0; i < puffs.n; i++) {
        f.vx[i] *= drag; f.vy[i] *= drag; f.vz[i] *= drag;
        f.x[i] += f.vx[i] * dt; f.y[i] += f.vy[i] * dt; f.z[i] += f.vz[i] * dt;
        const t = f.age[i] / f.life[i], k = 1 - t;
        const s = f.s[i] * (1 + f.grow[i] * t) * (0.4 + 0.6 * k);
        _q.identity();
        _m.compose(_a.set(f.x[i], f.y[i], f.z[i]), _q, _s.set(s, s, s));
        m.setMatrixAt(i, _m);
        m.setColorAt(i, _c.setRGB(f.r[i] * k, f.g[i] * k, f.b[i] * k));
      }
      m.count = puffs.n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  },
  clear() {
    segs.n = 0; rings.n = 0; puffs.n = 0;
    for (const p of [segs, rings, puffs]) if (p.mesh) p.mesh.count = 0;
  },
  counts() { return { segs: segs.n, rings: rings.n, puffs: puffs.n }; },
};

// A thick glowing beam made of three coaxial additive cylinders plus a muzzle
// glow and an impact glow. One per weapon; show() each frame while active.
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateZ(-Math.PI / 2).translate(0.5, 0, 0);
const ballGeo = new THREE.IcosahedronGeometry(1, 1);
export function createBeam(colors = [0xffffff, 0x9dff4a, 0x3aff60]) {
  const root = new THREE.Group();
  root.visible = false;
  const layers = colors.map((c, i) => {
    const mat = addMat(); mat.color.setHex(c); mat.opacity = [1, 0.7, 0.28][i] ?? 0.3;
    const mesh = new THREE.Mesh(beamGeo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 6;
    root.add(mesh);
    return mesh;
  });
  const muzzle = new THREE.Mesh(ballGeo, addMat()); muzzle.material.color.setHex(colors[1]); root.add(muzzle);
  const impact = new THREE.Mesh(ballGeo, addMat()); impact.material.color.setHex(colors[1]); root.add(impact);
  for (const m of [muzzle, impact]) { m.frustumCulled = false; m.renderOrder = 6; }
  const widths = [0.16, 0.36, 0.7];
  return {
    root,
    show(ax, ay, az, bx, by, bz, width = 1, pulse = 1) {
      if (root.parent !== G.scene) G.scene?.add(root);
      root.visible = true;
      _a.set(ax, ay, az); _b.set(bx, by, bz);
      _d.subVectors(_b, _a); const len = _d.length() || 0.001; _d.divideScalar(len);
      _q.setFromUnitVectors(X, _d);
      const wob = 1 + Math.sin(performance.now() / 30) * 0.08;
      for (let i = 0; i < layers.length; i++) {
        const L = layers[i];
        L.position.copy(_a); L.quaternion.copy(_q);
        const w = width * widths[i] * pulse * (i === 2 ? wob : 1);
        L.scale.set(len, w, w);
      }
      muzzle.position.copy(_a); muzzle.scale.setScalar(width * 0.6 * pulse * wob);
      impact.position.copy(_b); impact.scale.setScalar(width * 0.9 * pulse / wob);
    },
    hide() { root.visible = false; },
    dispose() { root.parent?.remove(root); for (const L of layers) L.material.dispose(); muzzle.material.dispose(); impact.material.dispose(); },
  };
}
