// Character-owned visual effects used by signature weapons and specials, PS1 style:
// chunky pixel sprites, 6-sided prisms with hard colour bands, 14-segment rings,
// colours fading in 4 hard steps, widths flickering between two values.
// OWNER: characters agent.
//
//   VFX.seg(ax,ay,az, bx,by,bz, width, color, life)     glowing streak (additive prism)
//   VFX.bolt(ax,ay,az, bx,by,bz, color, width, life, jag) jagged lightning made of segs
//   VFX.ring(x, z, r0, r1, color, life, y)              expanding flat ring (stepped)
//   VFX.puff(x,y,z, vx,vy,vz, size, color, life, grow)  billboarded pixel sprite with velocity
//   VFX.burst(x,y,z, n, color, speed, size, life, up)    n sprites in all directions
//   VFX.update(dt) (player.update calls it), VFX.clear() (player.dispose)
//   createBeam(colors) -> { show(ax,ay,az,bx,by,bz,width,pulse), hide(), dispose() }
// Three draw calls total for seg/ring/puff, no per-frame allocation.

import * as THREE from 'three';
import { G } from '../../../core/game.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color();
const X = new THREE.Vector3(1, 0, 0);
const step4 = (k) => Math.ceil(k * 4) / 4; // 4-step fades

function pixTex(size, draw) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d'); draw(ctx, size);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// 8x8 chunky star/blob for puffs: white core, grey rim (tinted by instance colour)
let spriteTex = null, bandTex = null, ringTex = null;
function textures() {
  if (spriteTex) return;
  const S = ['..#..#..', '.##..##.', '########', '.######.', '.######.', '########', '.##..##.', '..#..#..'];
  const C = ['........', '........', '..####..', '..####..', '..####..', '..####..', '........', '........'];
  spriteTex = pixTex(8, (c) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { if (C[y][x] === '#') { c.fillStyle = '#fff'; c.fillRect(x, y, 1, 1); } else if (S[y][x] === '#') { c.fillStyle = '#8a8a8a'; c.fillRect(x, y, 1, 1); } } });
  // beam skin: lengthwise hard bands with dashed energy packets
  bandTex = pixTex(16, (c) => { c.fillStyle = '#9a9a9a'; c.fillRect(0, 0, 16, 16); for (let y = 0; y < 16; y += 4) { c.fillStyle = '#ffffff'; c.fillRect(0, y, 16, 2); } c.fillStyle = '#505050'; c.fillRect(7, 0, 2, 16); });
  bandTex.wrapS = bandTex.wrapT = THREE.RepeatWrapping;
  ringTex = pixTex(16, (c) => { c.fillStyle = '#707070'; c.fillRect(0, 0, 16, 16); for (let x = 0; x < 16; x += 4) { c.fillStyle = '#ffffff'; c.fillRect(x, 0, 2, 16); } });
  ringTex.wrapS = THREE.RepeatWrapping;
}
function addMat(map = null) {
  return new THREE.MeshBasicMaterial({ color: 0xffffff, map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
}

// A dense pool of short-lived instances (swap-remove), fields in typed arrays.
class Pool {
  constructor(geo, cap, fields, mapName) {
    this.cap = cap; this.n = 0; this.geo = geo; this.mesh = null; this.mapName = mapName;
    this.f = {};
    for (const k of fields) this.f[k] = new Float32Array(cap);
  }
  ensure() {
    if (this.mesh && this.mesh.parent === G.scene) return;
    if (!this.mesh) {
      textures();
      const map = this.mapName === 'sprite' ? spriteTex : this.mapName === 'ring' ? ringTex : null;
      this.mesh = new THREE.InstancedMesh(this.geo, addMat(map), this.cap);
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

const segGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1).rotateZ(-Math.PI / 2).translate(0.5, 0, 0);
const ringGeo = new THREE.RingGeometry(0.84, 1, 14, 1).rotateX(-Math.PI / 2);
{ // ring uv: dashes run around the ring
  const p = ringGeo.attributes.position, uv = ringGeo.attributes.uv;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); uv.setXY(i, (a / (Math.PI * 2) + 0.5) * 14, Math.hypot(p.getX(i), p.getZ(i)) > 0.92 ? 1 : 0); }
}
const puffGeo = new THREE.PlaneGeometry(1, 1);

const segs = new Pool(segGeo, 700, ['ax', 'ay', 'az', 'bx', 'by', 'bz', 'w', 'r', 'g', 'b', 'age', 'life']);
const rings = new Pool(ringGeo, 80, ['x', 'y', 'z', 'r0', 'r1', 'r', 'g', 'b', 'age', 'life'], 'ring');
const puffs = new Pool(puffGeo, 500, ['x', 'y', 'z', 'vx', 'vy', 'vz', 's', 'r', 'g', 'b', 'age', 'life', 'grow'], 'sprite');

function setCol(pool, i, color) {
  _c.setHex(color);
  pool.f.r[i] = _c.r; pool.f.g[i] = _c.g; pool.f.b[i] = _c.b;
}
let frameT = 0, tick = 0;

export const VFX = {
  seg(ax, ay, az, bx, by, bz, w = 0.3, color = 0xffffff, life = 0.15) {
    const i = segs.add(); if (i < 0) return;
    const f = segs.f;
    f.ax[i] = ax; f.ay[i] = ay; f.az[i] = az; f.bx[i] = bx; f.by[i] = by; f.bz[i] = bz;
    f.w[i] = w; f.age[i] = 0; f.life[i] = life; setCol(segs, i, color);
  },
  bolt(ax, ay, az, bx, by, bz, color = 0x9fe8ff, width = 0.35, life = 0.18, jag = 1.2, branches = 1) {
    const n = 6;
    let px = ax, py = ay, pz = az;
    const R = Math.random;
    for (let k = 1; k <= n; k++) {
      const t = k / n, j = k === n ? 0 : jag;
      const nx = ax + (bx - ax) * t + (R() - 0.5) * 2 * j;
      const ny = ay + (by - ay) * t + (R() - 0.5) * j;
      const nz = az + (bz - az) * t + (R() - 0.5) * 2 * j;
      VFX.seg(px, py, pz, nx, ny, nz, width * 2.2, color, life);
      VFX.seg(px, py, pz, nx, ny, nz, width * 0.7, 0xffffff, life * 0.75);
      if (branches > 0 && k === 3 && R() < 0.8) {
        VFX.seg(nx, ny, nz, nx + (R() - 0.5) * 4 * jag, ny - R() * 2 * jag, nz + (R() - 0.5) * 4 * jag, width, color, life * 0.7);
      }
      px = nx; py = ny; pz = nz;
    }
    G.fx?.glow?.(bx, by + 0.3, bz, 1.6 + width * 2, color, 0.12);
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
    f.s[i] = size * 2.2; f.age[i] = 0; f.life[i] = life; f.grow[i] = grow; setCol(puffs, i, color);
  },
  burst(x, y, z, n, color, speed = 6, size = 0.4, life = 0.45, up = 0.5) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
      VFX.puff(x, y, z, Math.cos(a) * s, (Math.random() * 0.8 + up) * s * 0.6, Math.sin(a) * s, size * (0.6 + Math.random() * 0.6), color, life * (0.6 + Math.random() * 0.6));
    }
  },
  update(dt) {
    frameT += dt; if (frameT > 1 / 15) { frameT = 0; tick++; }
    // streaks: width flickers between two values, colour fades in 4 steps
    let f = segs.f, m = segs.mesh;
    for (let i = segs.n - 1; i >= 0; i--) { f.age[i] += dt; if (f.age[i] >= f.life[i]) segs.kill(i); }
    if (m) {
      for (let i = 0; i < segs.n; i++) {
        const k = step4(1 - f.age[i] / f.life[i]);
        _a.set(f.ax[i], f.ay[i], f.az[i]); _b.set(f.bx[i], f.by[i], f.bz[i]);
        _d.subVectors(_b, _a); const len = _d.length() || 0.001; _d.divideScalar(len);
        _q.setFromUnitVectors(X, _d);
        const w = f.w[i] * ((tick + i) % 2 ? 1 : 0.7) * (k > 0.5 ? 1 : 0.6);
        _m.compose(_a, _q, _s.set(len, w, w));
        m.setMatrixAt(i, _m);
        m.setColorAt(i, _c.setRGB(f.r[i] * k, f.g[i] * k, f.b[i] * k));
      }
      m.count = segs.n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // rings: radius advances in held steps
    f = rings.f; m = rings.mesh;
    for (let i = rings.n - 1; i >= 0; i--) { f.age[i] += dt; if (f.age[i] >= f.life[i]) rings.kill(i); }
    if (m) {
      for (let i = 0; i < rings.n; i++) {
        const t = Math.min(1, Math.ceil((f.age[i] / f.life[i]) * 6) / 6), e = 1 - (1 - t) * (1 - t) * (1 - t), k = step4(1 - f.age[i] / f.life[i]);
        const r = f.r0[i] + (f.r1[i] - f.r0[i]) * e;
        _q.identity();
        _m.compose(_a.set(f.x[i], f.y[i], f.z[i]), _q, _s.set(r, 1, r));
        m.setMatrixAt(i, _m);
        m.setColorAt(i, _c.setRGB(f.r[i] * k, f.g[i] * k, f.b[i] * k));
      }
      m.count = rings.n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // puffs: camera-facing pixel sprites, size in 3 held steps
    f = puffs.f; m = puffs.mesh;
    const drag = Math.exp(-3 * dt);
    for (let i = puffs.n - 1; i >= 0; i--) { f.age[i] += dt; if (f.age[i] >= f.life[i]) puffs.kill(i); }
    if (m) {
      if (G.camera) _q.copy(G.camera.quaternion); else _q.identity();
      for (let i = 0; i < puffs.n; i++) {
        f.vx[i] *= drag; f.vy[i] *= drag; f.vz[i] *= drag;
        f.x[i] += f.vx[i] * dt; f.y[i] += f.vy[i] * dt; f.z[i] += f.vz[i] * dt;
        const t = f.age[i] / f.life[i], k = step4(1 - t), ts = Math.floor(t * 3) / 3;
        const s = f.s[i] * (1 + f.grow[i] * ts) * (1 - ts * 0.45);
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

// A thick beam: three coaxial 6-sided prisms in hard colour bands (white core, element
// colour, dark-edged outer skin with scrolling energy dashes). Width flickers between
// two values at 15 fps; muzzle and impact use the fx module's flipbook flashes.
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateZ(-Math.PI / 2).translate(0.5, 0, 0);
export function createBeam(colors = [0xffffff, 0x9dff4a, 0x3aff60]) {
  textures();
  const root = new THREE.Group();
  root.visible = false;
  const skin = bandTex.clone(); skin.needsUpdate = true;
  const layers = colors.map((c, i) => {
    const mat = addMat(i === 2 ? skin : null); mat.color.setHex(c); mat.opacity = [1, 0.85, 0.7][i] ?? 0.6;
    const mesh = new THREE.Mesh(beamGeo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 6;
    root.add(mesh);
    return mesh;
  });
  const widths = [0.2, 0.42, 0.72];
  let f = 0, lastTick = -1;
  return {
    root,
    show(ax, ay, az, bx, by, bz, width = 1, pulse = 1) {
      if (root.parent !== G.scene) G.scene?.add(root);
      root.visible = true;
      _a.set(ax, ay, az); _b.set(bx, by, bz);
      _d.subVectors(_b, _a); const len = _d.length() || 0.001; _d.divideScalar(len);
      _q.setFromUnitVectors(X, _d);
      const now = Math.floor(performance.now() / 66);
      if (now !== lastTick) {
        lastTick = now; f++;
        skin.offset.y = (f % 4) * 0.0625; skin.repeat.set(1, Math.max(1, Math.round(len / 3)));
        if (f % 2 === 0) { G.fx?.muzzle?.(ax, ay, az, width * 2.2, colors[1]); G.fx?.glow?.(bx, by + 0.4, bz, width * 3, colors[1], 0.1); }
      }
      const flick = f % 2 ? 1 : 0.78;
      for (let i = 0; i < layers.length; i++) {
        const L = layers[i];
        L.position.copy(_a); L.quaternion.copy(_q);
        const w = width * widths[i] * pulse * (i ? flick : 1);
        L.scale.set(len, w, w);
      }
    },
    hide() { root.visible = false; },
    dispose() { root.parent?.remove(root); for (const L of layers) L.material.dispose(); skin.dispose(); },
  };
}
