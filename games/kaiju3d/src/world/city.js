// The city. OWNER: city & fx agent.
// An endless night city streamed in 40 m blocks around the player.
// Interface used elsewhere:
//   update(dt)                         stream chunks around the player, animate falls, cars
//   resolveCircle(ent, r)              push a ground entity out of standing buildings (skips ent.air / ent.flying)
//   playerContact(p, dt)               player crashing into buildings (returns slow factor 0..1);
//                                      also pushes the player out (unless flying). If the player
//                                      module does not call it, city.update calls it itself.
//   blocksShot(x, z, y)                true if a standing building occupies this point (cover)
//   damageCircle(x, z, r, dmg, ox, oz) damage buildings in a circle (ox,oz = blow origin)
//   damageSegment(ax, az, bx, bz, w, dmg)
//   buildingsNear(x, z, r) -> []       standing buildings
//   reset(seed)
// Building objects: { x, z, hx, hz, size, height (= h), hp, maxHp, type, color, score, round }.
// Events: 'buildingHit' (b, amount, cause), 'buildingDown' (b, dir{x,z}, cause).
// Also tunes the scene fog / background / lights for the night look (renderer.js is lead-owned).
// Draw calls: ~17 (6 building archetypes, rubble, roof lights, signs, lamps x2, trees, parks, cars x2, ground).

import * as THREE from 'three';
import { G } from '../core/game.js';
import { hash2, RNG, segDist, yawOf } from '../core/math.js';
import { hitLine } from '../core/combat.js';
import {
  BLOCK, LOT0, LOT1, LAMP_D, LAMP_A, makeWindowAtlas, makeBuildingMaterial, makeGroundMaterial, archetypeGeometries,
  rubbleGeometry, treeGeometry, lampPoleGeometry, lampHeadGeometry, carGeometry, carLightGeometry,
} from './cityAssets.js';

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _ax = new THREE.Vector3(), _c = new THREE.Color(), _v = new THREE.Vector3();

// Instanced pool with alloc/release and optional custom per-instance attributes.
class Pool {
  constructor(scene, geo, mat, cap, attrs = {}) {
    this.cap = cap; this.used = 0; this.free = []; this.dirty = false;
    this.attrs = {};
    for (const k in attrs) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * attrs[k]), attrs[k]);
      a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); this.attrs[k] = a;
    }
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, _c.set(0xffffff));
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.count = 0; m.frustumCulled = false;
    scene.add(m);
    this.mesh = m;
  }
  alloc() { const i = this.free.length ? this.free.pop() : this.used < this.cap ? this.used++ : -1; return i; }
  release(i) { if (i < 0) return; this.mesh.setMatrixAt(i, ZERO); this.free.push(i); this.dirty = true; }
  matrix(i, m) { this.mesh.setMatrixAt(i, m); this.dirty = true; }
  place(i, x, y, z, yaw, sx, sy, sz) {
    _q.setFromAxisAngle(_v.set(0, 1, 0), yaw);
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    this.mesh.setMatrixAt(i, _m); this.dirty = true;
  }
  color(i, hex) { this.mesh.setColorAt(i, _c.set(hex)); this.dirty = true; }
  attr(name, i, a, b, c, d) {
    const at = this.attrs[name], s = at.itemSize, arr = at.array, o = i * s;
    arr[o] = a; if (s > 1) arr[o + 1] = b; if (s > 2) arr[o + 2] = c; if (s > 3) arr[o + 3] = d;
    at.needsUpdate = true;
  }
  commit() {
    if (!this.dirty) return;
    this.mesh.count = this.used;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
    this.dirty = false;
  }
  clear() { this.used = 0; this.free.length = 0; this.mesh.count = 0; this.dirty = false; }
}

// archetype -> window atlas row, palette
const ARCH = {
  tower: { row: 1, cols: [0x5a6c92, 0x62628a, 0x4c6e86, 0x6a7096, 0x585a7e] },
  round: { row: 1, cols: [0x4e6e90, 0x5a7898, 0x64648e] },
  office: { row: 0, cols: [0x767c96, 0x86788e, 0x6c788e, 0x8a8ea0, 0x7a8696] },
  apartment: { row: 2, cols: [0xa07e74, 0x7e889e, 0xa89080, 0x72868e, 0x92829c, 0xae7e6a] },
  warehouse: { row: 3, cols: [0x88887a, 0x968a78, 0x74828a, 0x9a8466] },
  gastank: { row: 3, cols: [0xc0c0c8, 0xc8b898, 0xa8b8bc] },
};
const SIGN_COLORS = [0xff3d8b, 0x3df2ff, 0xffd23d, 0x9d5cff, 0x4dff8a, 0xff6a2a];
const CAR_COLORS = [0xc0302a, 0x2a5ac0, 0xd0d0d4, 0x202024, 0xe0b030, 0x2a8a5a, 0x8a8a90, 0x602a80];

export function createCity() {
  const scene = G.scene;
  // ---- night look (renderer.js is lead-owned; tuned here) ----
  scene.background = new THREE.Color(0x0c0f24);
  if (scene.fog) { scene.fog.color.set(0x0c0f24); scene.fog.near = 62; scene.fog.far = 150; }
  else scene.fog = new THREE.Fog(0x0c0f24, 62, 150);
  if (G.lights) {
    G.lights.hemi.color.set(0x8a9cff); G.lights.hemi.groundColor.set(0x1c1226); G.lights.hemi.intensity = 0.85;
    G.lights.sun.color.set(0xb8c8ff); G.lights.sun.intensity = 0.8;
  }

  const uniforms = { uCut: { value: new THREE.Vector4(0, 0, 0, 0) }, uTime: { value: 0 } };
  const atlas = makeWindowAtlas();
  const bMat = makeBuildingMaterial(atlas, uniforms);
  const geos = archetypeGeometries();
  const bPools = {};
  for (const k in geos) bPools[k] = new Pool(scene, geos[k], bMat, k === 'gastank' ? 200 : 700, { aBld: 4, aSeed: 1 });
  const rubble = new Pool(scene, rubbleGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), 900);
  const roofLights = new Pool(scene, new THREE.OctahedronGeometry(0.45, 0), new THREE.MeshBasicMaterial({ color: 0xff2a2a }), 400);
  const signs = new Pool(scene, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 300);
  const lampPoles = new Pool(scene, lampPoleGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 700);
  const lampHeads = new Pool(scene, lampHeadGeometry(), new THREE.MeshBasicMaterial({ color: 0xffe0a8 }), 700);
  const trees = new Pool(scene, treeGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 900);
  const parks = new Pool(scene, new THREE.BoxGeometry(1, 0.12, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), 120);
  const cars = new Pool(scene, carGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), 80);
  const carLights = new Pool(scene, carLightGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 80);
  const allPools = [...Object.values(bPools), rubble, roofLights, signs, lampPoles, lampHeads, trees, parks, cars, carLights];

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), makeGroundMaterial());
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  let seed = 1;
  const chunks = new Map();     // key -> chunk
  const destroyed = new Map();  // building id -> rubble record (persists while the run lasts)
  const falling = [];           // toppling buildings
  const hot = [];               // buildings with a decaying hit flash
  const carList = [];
  let centerI = 1e9, centerJ = 1e9;
  let contactCalled = false;
  let fxBudget = 0;
  const ckey = (i, j) => (i + 32768) * 65536 + (j + 32768);

  // ---------------------------------------------------------------- generation
  function district(i, j) {
    const d = hash2(Math.floor((i + 1000) / 3), Math.floor((j + 1000) / 3), seed + 11);
    const r = hash2(i, j, seed + 3);
    if (r < 0.06) return 'park';
    if (r < 0.1) return 'plaza';
    if (d < 0.34) return 'downtown';
    if (d < 0.72) return 'residential';
    if (d < 0.86) return 'mixed';
    return 'industrial';
  }

  function genChunk(i, j) {
    const ox = i * BLOCK, oz = j * BLOCK;
    const rng = new RNG(((hash2(i, j, seed) * 4294967296) >>> 0) + 1);
    const c = { i, j, buildings: [], props: [], trees: [], rubble: [], ox, oz };
    let kind = district(i, j);
    if (i >= -1 && i <= 0 && j >= -1 && j <= 0) kind = ((i + j) & 1) ? 'park' : 'plaza'; // open spawn area
    c.kind = kind;
    const span = LOT1 - LOT0;
    let nb = 0;
    const add = (type, cx, cz, w, d, h) => addBuilding(c, nb++, type, ox + cx, oz + cz, w, d, h, rng);
    if (kind === 'downtown') {
      if (rng.chance(0.2)) {
        add(rng.chance(0.5) ? 'tower' : 'round', LOT0 + span / 2, LOT0 + span / 2, span - rng.range(3, 6), span - rng.range(3, 6), rng.range(27, 34));
      } else {
        const n = 2, s = span / n;
        for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
          if (rng.chance(0.08)) continue;
          const w = s - rng.range(1.5, 3.5), d = s - rng.range(1.5, 3.5);
          const t = rng.next();
          const type = t < 0.45 ? 'tower' : t < 0.58 ? 'round' : 'office';
          const h = type === 'office' ? rng.range(10, 17) : rng.range(15, 25);
          add(type, LOT0 + s * (a + 0.5) + rng.range(-0.6, 0.6), LOT0 + s * (b + 0.5) + rng.range(-0.6, 0.6), w, d, h);
        }
      }
    } else if (kind === 'residential' || kind === 'mixed') {
      const n = 3, s = span / n;
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        if ((a === 1 && b === 1 && rng.chance(0.5)) || rng.chance(0.08)) { if (rng.chance(0.6)) addTree(c, ox + LOT0 + s * (a + 0.5), oz + LOT0 + s * (b + 0.5), rng); continue; }
        const w = s - rng.range(1, 2.4), d = s - rng.range(1, 2.4);
        const office = kind === 'mixed' ? rng.chance(0.45) : rng.chance(0.12);
        add(office ? 'office' : 'apartment', LOT0 + s * (a + 0.5), LOT0 + s * (b + 0.5), w, d, office ? rng.range(9, 15) : rng.range(6, 12));
      }
    } else if (kind === 'industrial') {
      if (rng.chance(0.55)) {
        add('warehouse', LOT0 + span / 2, LOT0 + 5.5, span - 2, 9.5, rng.range(4.5, 6.5));
        const r = rng.range(3.2, 4.2);
        add('gastank', LOT0 + 5, LOT1 - 5.5, r * 2, r * 2, rng.range(6, 8));
        add('gastank', LOT1 - 5, LOT1 - 5.5, r * 2, r * 2, rng.range(6, 8));
      } else {
        add('warehouse', LOT0 + 5.5, LOT0 + span / 2, 9.5, span - 2, rng.range(4.5, 6.5));
        add('warehouse', LOT1 - 5.5, LOT0 + span / 2 - 3, 9, span - 8, rng.range(5, 7));
        if (rng.chance(0.6)) add('gastank', LOT1 - 5.5, LOT1 - 3, 5, 5, rng.range(6, 8));
      }
    } else { // park / plaza
      const p = parks.alloc();
      if (p >= 0) {
        parks.place(p, ox + BLOCK / 2, 0.06, oz + BLOCK / 2, 0, LOT1 - LOT0 + 0.6, 1, LOT1 - LOT0 + 0.6);
        parks.color(p, kind === 'park' ? 0x3f7048 : 0x6c6a7c);
        c.props.push([parks, p]);
      }
      if (kind === 'plaza') { // a glowing fountain pool in the middle
        const f = signs.alloc();
        if (f >= 0) { signs.place(f, ox + BLOCK / 2, 0.1, oz + BLOCK / 2, Math.PI / 4, 7, 0.2, 7); signs.color(f, 0x0e3a5a); c.props.push([signs, f]); }
      }
      const nt = kind === 'park' ? rng.int(8, 14) : rng.int(3, 6);
      for (let k = 0; k < nt; k++) {
        let tx = rng.range(LOT0 + 2, LOT1 - 2), tz = rng.range(LOT0 + 2, LOT1 - 2);
        if (kind === 'plaza') { const a = (k / nt) * Math.PI * 2; tx = BLOCK / 2 + Math.cos(a) * 8; tz = BLOCK / 2 + Math.sin(a) * 8; }
        addTree(c, ox + tx, oz + tz, rng);
      }
    }
    // street lamps on the four sidewalks (matching the ground glow pools)
    const L0 = LAMP_D, L1 = BLOCK - LAMP_D, A0 = LAMP_A, A1 = BLOCK - LAMP_A, H = Math.PI / 2;
    const lamps = [[L0, A0, Math.PI], [L0, A1, Math.PI], [L1, A0, 0], [L1, A1, 0], [A0, L0, H], [A1, L0, H], [A0, L1, -H], [A1, L1, -H]];
    for (const [lx, lz, yaw] of lamps) {
      const a = lampPoles.alloc(), b = lampHeads.alloc();
      const y = yaw; // arm points toward the nearer street centre
      if (a >= 0) { lampPoles.place(a, ox + lx, 0, oz + lz, y, 1, 1, 1); c.props.push([lampPoles, a]); }
      if (b >= 0) { lampHeads.place(b, ox + lx, 0, oz + lz, y, 1, 1, 1); c.props.push([lampHeads, b]); }
    }
    // sidewalk trees in leafy districts
    if (kind === 'residential' || kind === 'park' || kind === 'plaza') {
      for (const [lx, lz] of [[L0, BLOCK / 2], [L1, BLOCK / 2], [BLOCK / 2, L0], [BLOCK / 2, L1]]) if (rng.chance(0.7)) addTree(c, ox + lx, oz + lz, rng, 0.75);
    }
    return c;
  }

  function addTree(c, x, z, rng, s = 1) {
    const t = trees.alloc(); if (t < 0) return;
    const sc = s * rng.range(0.8, 1.25);
    trees.place(t, x, 0, z, rng.range(0, 6.28), sc, sc * rng.range(0.9, 1.2), sc);
    _c.setHSL(0.28 + rng.range(-0.05, 0.08), 0.5, 0.45 + rng.range(-0.1, 0.1));
    trees.mesh.setColorAt(t, _c);
    c.trees.push({ x, z, idx: t, alive: true });
  }

  function addBuilding(c, k, type, x, z, w, d, h, rng) {
    const id = c.i + ',' + c.j + ',' + k;
    const arch = ARCH[type];
    const color = arch.cols[rng.int(0, arch.cols.length - 1)];
    const round = type === 'round' || type === 'gastank';
    if (round) { const r = Math.min(w, d); w = r; d = r; }
    const signRoll = rng.next(), lightRoll = rng.next(), s1 = rng.next();
    const rec = destroyed.get(id);
    if (rec) { addRubble(c, rec.x, rec.z, rec.len, rec.wid, rec.yaw, rec.color, rec.hgt); return; }
    const vol = w * d * h;
    const maxHp = Math.round(40 + vol * (type === 'gastank' ? 0.05 : 0.08));
    const b = {
      id, chunk: c, type, x, z, hx: w / 2, hz: d / 2, rad: w / 2, round, size: Math.max(w, d), height: h, h,
      hp: maxHp, maxHp, color, score: Math.round(20 + maxHp * 0.3), state: 0, flash: 0, lastFx: 0,
      pool: bPools[type], idx: -1, light: -1, sign: -1, seed: s1, t: 0, dirX: 0, dirZ: 0, cause: null,
    };
    const P = b.pool, i = P.alloc();
    if (i < 0) return;
    b.idx = i;
    P.place(i, x, 0, z, 0, w, h, d);
    P.color(i, color);
    P.attr('aBld', i, type === 'gastank' ? 3 : Math.floor(s1 * 3.99), arch.row, 0, 0);
    P.attr('aSeed', i, s1);
    if (h > 17 && lightRoll < 0.85) {
      const l = roofLights.alloc();
      if (l >= 0) { roofLights.place(l, x, h + 0.5, z, 0, 1, 1, 1); b.light = l; }
    }
    if ((type === 'office' || type === 'tower' || type === 'apartment') && signRoll < (type === 'apartment' ? 0.12 : 0.3)) {
      const sg = signs.alloc();
      if (sg >= 0) {
        b.sign = sg;
        b.signCol = SIGN_COLORS[Math.floor(lightRoll * 977) % SIGN_COLORS.length];
        placeSign(b);
        signs.color(sg, b.signCol);
      }
    }
    c.buildings.push(b);
  }

  function placeSign(b) {
    // a neon billboard on the roof, facing the camera (+z side)
    const top = b.type === 'tower' ? b.height * 0.96 : b.height;
    const w = Math.min(b.hx * 2 * 0.7, 8);
    signs.place(b.sign, b.x, top + 1.0, b.z + b.hz * 0.4, 0, w, 1.6, 0.25);
  }

  function addRubble(c, x, z, len, wid, yaw, color, hgt) {
    let r = rubble.alloc();
    if (r < 0) return;
    rubble.place(r, x, 0, z, yaw, len, hgt, wid);
    _c.set(color).multiplyScalar(0.5);
    rubble.mesh.setColorAt(r, _c);
    c.rubble.push(r);
  }

  function freeChunk(c) {
    for (const b of c.buildings) {
      if (b.idx >= 0) { b.pool.release(b.idx); b.pool.attr('aBld', b.idx, 0, 0, 0, 0); }
      if (b.light >= 0) roofLights.release(b.light);
      if (b.sign >= 0) signs.release(b.sign);
      b.idx = -1; b.state = 3;
    }
    for (const [pool, i] of c.props) pool.release(i);
    for (const t of c.trees) if (t.alive) trees.release(t.idx);
    for (const r of c.rubble) rubble.release(r);
  }

  function stream(force) {
    const p = G.player;
    const px = p ? p.x : (G.cam?.x || 0), pz = p ? p.z : (G.cam?.z || 0);
    const ci = Math.floor(px / BLOCK), cj = Math.floor(pz / BLOCK);
    if (!force && ci === centerI && cj === centerJ) return;
    centerI = ci; centerJ = cj;
    const i0 = ci - 2, i1 = ci + 2, j0 = cj - 3, j1 = cj + 2;
    for (const [k, c] of chunks) {
      if (c.i < i0 - 1 || c.i > i1 + 1 || c.j < j0 - 1 || c.j > j1 + 1) { freeChunk(c); chunks.delete(k); }
    }
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = ckey(i, j);
      if (!chunks.has(k)) chunks.set(k, genChunk(i, j));
    }
  }

  // ---------------------------------------------------------------- queries
  // distance-based overlap: returns penetration depth (>0) and writes the push normal into _n
  const _n = { x: 0, z: 0 };
  function pen(b, x, z, r) {
    if (b.round) {
      const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz), rr = b.rad + r;
      if (d >= rr) return 0;
      if (d < 1e-4) { _n.x = 1; _n.z = 0; } else { _n.x = dx / d; _n.z = dz / d; }
      return rr - d;
    }
    const lx = x - b.x, lz = z - b.z;
    const cx = Math.max(-b.hx, Math.min(b.hx, lx)), cz = Math.max(-b.hz, Math.min(b.hz, lz));
    const dx = lx - cx, dz = lz - cz, d2 = dx * dx + dz * dz;
    if (d2 > 0) {
      if (d2 >= r * r) return 0;
      const d = Math.sqrt(d2); _n.x = dx / d; _n.z = dz / d; return r - d;
    }
    // centre inside the box: push out along the shallowest axis
    const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz);
    if (ex < ez) { _n.x = lx < 0 ? -1 : 1; _n.z = 0; return ex + r; }
    _n.x = 0; _n.z = lz < 0 ? -1 : 1; return ez + r;
  }
  function chunkAt(x, z) { return chunks.get(ckey(Math.floor(x / BLOCK), Math.floor(z / BLOCK))); }
  // true if a circle can touch the buildable interior of its own block (fast reject in streets)
  function nearLots(x, z, r) {
    const lx = x - Math.floor(x / BLOCK) * BLOCK, lz = z - Math.floor(z / BLOCK) * BLOCK;
    return lx > LOT0 - r && lx < LOT1 + r && lz > LOT0 - r && lz < LOT1 + r;
  }
  // visit standing buildings in chunks overlapping a box
  function eachIn(x0, z0, x1, z1, fn) {
    const i0 = Math.floor(x0 / BLOCK), i1 = Math.floor(x1 / BLOCK), j0 = Math.floor(z0 / BLOCK), j1 = Math.floor(z1 / BLOCK);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = chunks.get(ckey(i, j));
      if (!c) continue;
      const bl = c.buildings;
      for (let n = 0; n < bl.length; n++) if (bl[n].state === 0 && fn(bl[n]) === true) return;
    }
  }

  function resolveCircle(ent, r) {
    if (!ent || ent.air || ent.flying) return;
    if (r <= 6) {
      if (!nearLots(ent.x, ent.z, r)) return;
      const c = chunkAt(ent.x, ent.z);
      if (!c) return;
      const bl = c.buildings;
      for (let n = 0; n < bl.length; n++) {
        const b = bl[n];
        if (b.state !== 0) continue;
        const d = pen(b, ent.x, ent.z, r);
        if (d > 0) { ent.x += _n.x * d; ent.z += _n.z * d; }
      }
      return;
    }
    eachIn(ent.x - r, ent.z - r, ent.x + r, ent.z + r, (b) => {
      const d = pen(b, ent.x, ent.z, r);
      if (d > 0) { ent.x += _n.x * d; ent.z += _n.z * d; }
    });
  }

  function playerContact(p, dt) {
    contactCalled = true;
    if (!p || p.dead || p.flying || p.air || p.def?.flying) return 1;
    const size = p.stats?.size || 1, r = (p.r || 2) * Math.min(1.6, size);
    const speed = Math.hypot(p.vx || 0, p.vz || 0);
    const st = p.stats?.structure || 1;
    let slow = 1;
    eachIn(p.x - r - 1, p.z - r - 1, p.x + r + 1, p.z + r + 1, (b) => {
      const d = pen(b, p.x, p.z, r + 0.35);
      if (d <= 0) return;
      const nx = _n.x, nz = _n.z;
      const into = speed > 0.5 ? Math.max(0.25, -(p.vx * nx + p.vz * nz) / speed) : 0.25;
      const dmg = (55 + speed * 16) * st * size * into * dt;
      hitBuilding(b, dmg, p.x, p.z, 'player');
      if (b.state === 0) {
        slow = Math.min(slow, Math.max(0.3, Math.min(0.92, 1 - b.maxHp / 650)));
        const d2 = pen(b, p.x, p.z, r);
        if (d2 > 0) { p.x += _n.x * d2; p.z += _n.z * d2; }
        if (b.lastFx < G.time - 0.18) {
          b.lastFx = G.time;
          G.fx?.debris?.(p.x - nx * r, 2 + Math.random() * 4, p.z - nz * r, 2, b.color);
          G.fx?.dust?.(p.x - nx * r, p.z - nz * r, 2);
          G.fx?.shake?.(0.06);
        }
      }
    });
    // trees and cars are just trampled
    const c = chunkAt(p.x, p.z);
    if (c) for (const t of c.trees) {
      if (!t.alive) continue;
      const dx = t.x - p.x, dz = t.z - p.z;
      if (dx * dx + dz * dz < (r + 0.6) * (r + 0.6)) {
        t.alive = false; trees.release(t.idx);
        G.fx?.debris?.(t.x, 2, t.z, 4, 0x2f6a3a); G.fx?.dust?.(t.x, t.z, 1.5);
      }
    }
    for (const car of carList) {
      if (!car.alive) continue;
      const dx = car.x - p.x, dz = car.z - p.z;
      if (dx * dx + dz * dz < (r + 1.1) * (r + 1.1)) wreckCar(car, true);
    }
    return slow;
  }

  function blocksShot(x, z, y = 1) {
    if (!nearLots(x, z, 0.1)) return false;
    const c = chunkAt(x, z);
    if (!c) return false;
    for (const b of c.buildings) {
      if (b.state !== 0 || y > b.height) continue;
      if (b.round) { const dx = x - b.x, dz = z - b.z; if (dx * dx + dz * dz < b.rad * b.rad) return true; }
      else if (Math.abs(x - b.x) < b.hx && Math.abs(z - b.z) < b.hz) return true;
    }
    return false;
  }

  function buildingsNear(x, z, r) {
    const out = [];
    eachIn(x - r, z - r, x + r, z + r, (b) => { if (pen(b, x, z, r) > 0) out.push(b); });
    return out;
  }

  // ---------------------------------------------------------------- damage
  function hitBuilding(b, dmg, ox, oz, cause) {
    if (b.state !== 0 || !(dmg > 0)) return;
    b.hp -= dmg;
    if (b.flash < 0.05) hot.push(b);
    b.flash = Math.min(1, b.flash + (cause === 'player' ? 0.06 : 0.25 + Math.min(0.6, dmg / 40)));
    G.events.emit('buildingHit', b, dmg, cause);
    if (cause !== 'player' && b.lastFx < G.time - 0.12 && fxBudget-- > 0) {
      b.lastFx = G.time;
      // spark where the blow lands on the facade
      let hx = ox, hz = oz;
      if (!b.round) { hx = Math.max(b.x - b.hx, Math.min(b.x + b.hx, ox)); hz = Math.max(b.z - b.hz, Math.min(b.z + b.hz, oz)); }
      else { const dx = ox - b.x, dz = oz - b.z, l = Math.hypot(dx, dz) || 1; hx = b.x + dx / l * b.rad; hz = b.z + dz / l * b.rad; }
      const hy = Math.min(b.height * 0.8, 1 + Math.random() * 7);
      G.fx?.spark?.(hx, hy, hz, 3, 0xffc890);
      if (dmg > 8) G.fx?.debris?.(hx, hy, hz, 1 + Math.min(3, dmg / 30 | 0), b.color);
    }
    if (b.hp <= 0) topple(b, ox, oz, cause);
    else setDamageLook(b);
  }
  function setDamageLook(b) {
    if (b.idx < 0) return;
    const a = b.pool.attrs.aBld.array, o = b.idx * 4;
    a[o + 2] = Math.max(0, Math.min(1, 1 - b.hp / b.maxHp)); a[o + 3] = b.flash;
    b.pool.attrs.aBld.needsUpdate = true;
  }

  function damageCircle(x, z, r, dmg, ox, oz) {
    if (!(dmg > 0) || !(r > 0)) return;
    if (ox === undefined) { ox = x; oz = z; }
    eachIn(x - r, z - r, x + r, z + r, (b) => { if (pen(b, x, z, r) > 0) hitBuilding(b, dmg, ox, oz, 'blast'); });
    // cars caught in the blast cook off
    for (const car of carList) {
      if (!car.alive) continue;
      const dx = car.x - x, dz = car.z - z;
      if (dx * dx + dz * dz < (r + 1) * (r + 1) && dmg > 6) wreckCar(car, false);
    }
  }

  function damageSegment(ax, az, bx, bz, w, dmg, cause = 'beam', skip = null) {
    if (!(dmg > 0)) return;
    const pad = w + 12;
    eachIn(Math.min(ax, bx) - pad, Math.min(az, bz) - pad, Math.max(ax, bx) + pad, Math.max(az, bz) + pad, (b) => {
      if (b === skip) return;
      const ext = b.round ? b.rad : Math.min(b.hx, b.hz) + (Math.max(b.hx, b.hz) - Math.min(b.hx, b.hz)) * 0.5;
      if (segDist(b.x, b.z, ax, az, bx, bz) < w + ext) hitBuilding(b, dmg, ax, az, cause);
    });
  }

  function topple(b, ox, oz, cause) {
    b.state = 1; b.t = 0; b.cause = cause; b.hp = 0;
    let dx = b.x - ox, dz = b.z - oz, l = Math.hypot(dx, dz);
    if (l < 0.5) { const a = Math.random() * Math.PI * 2; dx = Math.cos(a); dz = Math.sin(a); l = 1; }
    dx /= l; dz /= l;
    // snap to the dominant axis a bit so rubble lines up with streets (reads better)
    b.dirX = dx; b.dirZ = dz;
    b.ext = b.round ? b.rad : b.hx * Math.abs(dx) + b.hz * Math.abs(dz);
    b.side = b.round ? b.rad * 2 : (Math.abs(dx) > Math.abs(dz) ? b.hz * 2 : b.hx * 2);
    b.dur = b.type === 'gastank' ? 0.35 : 0.75 + Math.min(0.35, b.height / 120);
    if (b.light >= 0) { roofLights.release(b.light); b.light = -1; }
    if (b.sign >= 0) { signs.release(b.sign); b.sign = -1; }
    falling.push(b);
    G.events.emit('buildingDown', b, { x: dx, z: dz }, cause);
    // loot
    const pk = G.pickups;
    if (pk?.drop) {
      const n = 1 + Math.min(5, Math.floor(b.maxHp / 110));
      for (let k = 0; k < n; k++) pk.drop('gold', b.x + (Math.random() - 0.5) * b.hx, b.z + (Math.random() - 0.5) * b.hz, 1 + (b.maxHp > 250 ? 1 : 0));
      if (Math.random() < 0.045) pk.drop('heal', b.x, b.z, 20);
    }
    G.fx?.shake?.(Math.min(0.25, 0.04 + b.height * 0.004) * falloff(b.x, b.z));
  }
  function falloff(x, z) { const p = G.player; return p ? Math.max(0.15, 1 - Math.hypot(p.x - x, p.z - z) / 70) : 1; }

  function animateFall(b, dt) {
    b.t += dt;
    const k = Math.min(1, b.t / b.dur);
    if (b.idx < 0) { b.state = 2; return true; }
    const P = b.pool;
    if (b.type === 'gastank') { // swells, then bursts
      const s = 1 + k * 0.12;
      P.place(b.idx, b.x, 0, b.z, 0, b.rad * 2 * s, b.height * (1 - k * 0.3), b.rad * 2 * s);
      b.flash = 1; setDamageLook(b);
      if (k >= 1) { burstTank(b); return true; }
      return false;
    }
    const ang = (Math.PI / 2) * (k * k * (1.2 - 0.2 * k));
    const px = b.x + b.dirX * b.ext, pz = b.z + b.dirZ * b.ext;
    _ax.set(b.dirZ, 0, -b.dirX);
    _q.setFromAxisAngle(_ax, ang);
    // M = T(pivot) R T(centre - pivot) S, with a little sink as it goes
    _m.compose(_p.set(0, 0, 0), _q, _s.set(1, 1, 1));
    _v.set(b.x - px, 0, b.z - pz).applyQuaternion(_q);
    const sink = k * Math.min(1.5, b.side * 0.2);
    _m2.compose(_p.set(px + _v.x, -sink, pz + _v.z), _q, _s.set(b.hx * 2, b.height, b.hz * 2));
    P.matrix(b.idx, _m2);
    if (k >= 1) { land(b, px, pz); return true; }
    return false;
  }

  function land(b, px, pz) {
    b.state = 2;
    const len = b.height, wid = b.side;
    const ex = px + b.dirX * len, ez = pz + b.dirZ * len;
    const cx = (px + ex) / 2, cz = (pz + ez) / 2;
    b.pool.release(b.idx); b.pool.attr('aBld', b.idx, 0, 0, 0, 0); b.idx = -1;
    const hgt = Math.min(1.5, 0.6 + wid * 0.08);
    const rec = { x: cx, z: cz, len: len * 0.95, wid: wid * 1.05, yaw: yawOf(b.dirX, b.dirZ), color: b.color, hgt };
    destroyed.set(b.id, rec);
    // footprint rubble too
    const c = b.chunk && chunks.get(ckey(b.chunk.i, b.chunk.j)) === b.chunk ? b.chunk : chunkAt(cx, cz);
    if (c) addRubble(c, rec.x, rec.z, rec.len, rec.wid, rec.yaw, rec.color, rec.hgt);
    // crush what's underneath (structures:false so it does not loop back into the city)
    const dmg = 30 + b.height * 2.5;
    if (G.enemies && G.player) hitLine(px, pz, ex, ez, wid / 2, dmg, { structures: false, knock: 1.6, ox: px, oz: pz, noCrit: true, crush: true });
    // dominoes: neighbours along the landing footprint take a heavy blow away from this building
    damageSegment(px, pz, ex, ez, wid / 2 - 0.5, 40 + b.height * 4.5, 'domino', b);
    for (const car of carList) if (car.alive && segDist(car.x, car.z, px, pz, ex, ez) < wid / 2 + 1) wreckCar(car, false);
    // impact juice
    const fx = G.fx;
    if (fx) {
      const steps = Math.min(6, 2 + Math.floor(len / 8));
      for (let s = 0; s <= steps; s++) fx.dust?.(px + (ex - px) * s / steps, pz + (ez - pz) * s / steps, Math.min(6, 2 + wid * 0.3));
      fx.debris?.(cx, 2, cz, Math.min(14, 4 + Math.floor(len / 4)), b.color);
      fx.ring?.(cx, cz, len * 0.7, 0xc8b8a0, 0.4);
      fx.shake?.(Math.min(0.45, 0.08 + len * 0.007) * falloff(cx, cz));
    }
  }

  function burstTank(b) {
    b.state = 2;
    b.pool.release(b.idx); b.pool.attr('aBld', b.idx, 0, 0, 0, 0); b.idx = -1;
    const rec = { x: b.x, z: b.z, len: b.rad * 2, wid: b.rad * 2, yaw: 0, color: 0x3a3634, hgt: 1.4 };
    destroyed.set(b.id, rec);
    const c = b.chunk && chunks.get(ckey(b.chunk.i, b.chunk.j)) === b.chunk ? b.chunk : chunkAt(b.x, b.z);
    if (c) addRubble(c, rec.x, rec.z, rec.len, rec.wid, rec.yaw, rec.color, rec.hgt);
    const R = b.rad * 2.6;
    G.fx?.explode?.(b.x, b.z, R * 0.8, 'player');
    G.fx?.explode?.(b.x + 2, b.z - 2, R * 0.5, 'player');
    if (G.enemies && G.player) hitLine(b.x - 0.01, b.z, b.x + 0.01, b.z, R, 45 + b.height * 3, { structures: false, knock: 2.5, ox: b.x, oz: b.z, noCrit: true });
    damageCircle(b.x, b.z, R, 90, b.x, b.z);
  }

  // ---------------------------------------------------------------- cars
  function spawnCar(car, near) {
    const p = G.player, px = p ? p.x : 0, pz = p ? p.z : 0;
    car.axis = Math.random() < 0.5 ? 0 : 1;
    const dir = Math.random() < 0.5 ? 1 : -1;
    car.dir = dir;
    car.speed = 7 + Math.random() * 7;
    // lane: right-hand traffic, 2.4 m from the centre line
    const road = Math.round(((car.axis === 0 ? pz : px) + (Math.random() - 0.5) * 140) / BLOCK) * BLOCK;
    const lane = road + (car.axis === 0 ? dir * 2.4 : -dir * 2.4);
    const along = (car.axis === 0 ? px : pz) + (near ? (Math.random() - 0.5) * 160 : -dir * (70 + Math.random() * 30));
    if (car.axis === 0) { car.x = along; car.z = lane; } else { car.x = lane; car.z = along; }
    car.alive = true;
  }
  function wreckCar(car, stomp) {
    if (!car.alive) return;
    car.alive = false; car.respawn = 2 + Math.random() * 4;
    cars.release(car.idx); carLights.release(car.li);
    G.fx?.explode?.(car.x, car.z, stomp ? 2.2 : 2.8, 'player');
    if (G.enemies && G.player) hitLine(car.x - 0.01, car.z, car.x + 0.01, car.z, 3.5, 14, { structures: false, ox: car.x, oz: car.z, noCrit: true });
    if (Math.random() < 0.5) G.pickups?.drop?.('gold', car.x, car.z, 1);
  }
  function initCars() {
    for (const c of carList) { if (c.alive) { cars.release(c.idx); carLights.release(c.li); } }
    carList.length = 0;
    for (let n = 0; n < 34; n++) {
      const car = { idx: -1, li: -1, alive: false, respawn: 0 };
      spawnCar(car, true);
      car.alive = false; car.respawn = 0;
      carList.push(car);
    }
  }
  function updateCars(dt) {
    const p = G.player, px = p ? p.x : 0, pz = p ? p.z : 0;
    for (const car of carList) {
      if (!car.alive) {
        car.respawn -= dt;
        if (car.respawn <= 0) {
          spawnCar(car, car.idx < 0 && car.li < 0 && !car.started);
          car.started = true;
          car.idx = cars.alloc(); car.li = carLights.alloc();
          if (car.idx < 0 || car.li < 0) { car.alive = false; car.respawn = 5; if (car.idx >= 0) cars.release(car.idx); if (car.li >= 0) carLights.release(car.li); car.idx = car.li = -1; continue; }
          cars.color(car.idx, CAR_COLORS[(Math.random() * CAR_COLORS.length) | 0]);
        } else continue;
      }
      const v = car.speed * car.dir * dt;
      if (car.axis === 0) car.x += v; else car.z += v;
      const dx = car.x - px, dz = car.z - pz;
      if (dx * dx + dz * dz > 125 * 125) { cars.release(car.idx); carLights.release(car.li); car.idx = car.li = -1; car.alive = false; car.respawn = Math.random() * 1.5; continue; }
      const yaw = car.axis === 0 ? (car.dir > 0 ? 0 : Math.PI) : (car.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
      cars.place(car.idx, car.x, 0, car.z, yaw, 1, 1, 1);
      carLights.place(car.li, car.x, 0, car.z, yaw, 1, 1, 1);
    }
  }

  // ---------------------------------------------------------------- per frame
  const _sv = new THREE.Vector3(), _db = new THREE.Vector2();
  function updateCutout() {
    const p = G.player, u = uniforms.uCut.value;
    if (!p || !G.camera || !G.renderer) { u.z = 0; return; }
    G.renderer.getDrawingBufferSize(_db);
    _sv.set(p.x, 3, p.z).applyMatrix4(G.camera.matrixWorldInverse);
    const depth = -_sv.z;
    _sv.set(p.x, 3, p.z).project(G.camera);
    u.x = (_sv.x * 0.5 + 0.5) * _db.x; u.y = (_sv.y * 0.5 + 0.5) * _db.y;
    u.z = _db.y * 0.13 * Math.max(1, (p.r || 2) / 2); u.w = depth - 3;
  }

  const city = {
    get chunks() { return chunks; },
    update(dt) {
      fxBudget = 10;
      uniforms.uTime.value += dt;
      stream(false);
      const p = G.player;
      if (p && !contactCalled && !p.dead) { // fallback when the player module does not call playerContact
        const s = playerContact(p, dt);
        if (s < 1) { p.x -= (p.vx || 0) * dt * (1 - s); p.z -= (p.vz || 0) * dt * (1 - s); }
      }
      contactCalled = false;
      for (let i = falling.length - 1; i >= 0; i--) if (animateFall(falling[i], dt)) falling.splice(i, 1);
      for (let i = hot.length - 1; i >= 0; i--) {
        const b = hot[i];
        b.flash = Math.max(0, b.flash - dt * 6);
        if (b.state === 0 || b.state === 1) setDamageLook(b);
        if (b.flash <= 0) hot.splice(i, 1);
      }
      updateCars(dt);
      // aviation lights blink together
      roofLights.mesh.material.color.setRGB(Math.sin(uniforms.uTime.value * 3) > 0.2 ? 1 : 0.18, 0.08, 0.06);
      if (p) ground.position.set(Math.round(p.x), 0, Math.round(p.z));
      updateCutout();
      for (const pl of allPools) pl.commit();
    },
    resolveCircle, playerContact, blocksShot, damageCircle,
    damageSegment(ax, az, bx, bz, w, dmg) { damageSegment(ax, az, bx, bz, w, dmg, 'beam', null); },
    buildingsNear,
    reset(s) {
      seed = (s ?? ((G.rng ? G.rng.next() : Math.random()) * 1e6)) | 0;
      for (const c of chunks.values()) freeChunk(c);
      chunks.clear(); destroyed.clear(); falling.length = 0; hot.length = 0;
      for (const pl of allPools) { pl.clear(); pl.mesh.count = 0; }
      for (const pool of Object.values(bPools)) pool.attrs.aBld.array.fill(0);
      carList.length = 0; initCars();
      centerI = centerJ = 1e9;
      stream(true);
      ground.position.set(0, 0, 0);
      for (const pl of allPools) { pl.dirty = true; pl.commit(); }
    },
    // debug / tests
    stats() {
      let standing = 0, total = 0;
      for (const c of chunks.values()) for (const b of c.buildings) { total++; if (b.state === 0) standing++; }
      return { chunks: chunks.size, buildings: total, standing, falling: falling.length, destroyed: destroyed.size, cars: carList.filter((c) => c.alive).length };
    },
  };
  G.city = city;
  city.reset(1);
  return city;
}
