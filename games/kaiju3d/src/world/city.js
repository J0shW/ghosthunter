// The city. OWNER: city agent.
// An endless neon-Japan night city ("Shinhama"), streamed in 36 m blocks around the player,
// drawn like a 1997 PS1 game: boxy buildings whose detail lives in one shared pixel atlas.
// Interface used elsewhere:
//   update(dt)                         stream chunks around the player, animate falls, cars, train
//   resolveCircle(ent, r)              push a ground entity out of standing buildings (skips ent.air / ent.flying)
//   playerContact(p, dt)               player crashing into buildings (returns slow factor 0..1, 1 when flying);
//                                      also pushes the player out. If the player module does not call it,
//                                      city.update calls it itself.
//   blocksShot(x, z, y)                true if a standing building occupies this point (cover)
//   damageCircle(x, z, r, dmg, ox, oz) damage buildings in a circle (ox,oz = blow origin)
//   damageSegment(ax, az, bx, bz, w, dmg)
//   buildingsNear(x, z, r) -> []       standing buildings
//   reset(seed)
//   terrainAt(x, z) -> 'water' | 'land'   harbour basins (3x3-block groups) and canal rows are water
//   speedFactor(ent) -> 0.75 wading, 1.35 KRAKA swimming, 1 on land / airborne
//   landmarks                          live landmark list (see landmarks.js); landmarkBuffs {power, blessing} s left
//   debugSpawnLandmark(kind, x, z)     test hook; kinds: tower wheel power refinery cat pagoda stadium
// Water: ground units are pushed out of water by resolveCircle (the player is not); playerContact
// returns 0.75 for a wading kaiju. KRAKA's swim boost is a stats source 'terrain:water'
// {moveSpeed +35%, regen +3/s} added on entering water and removed on leaving (the player module
// clamps playerContact's return to <= 1). Emits 'playerWater' (inWater) on enter/exit.
// Landmarks are building records with b.lm set (type 'landmark'): they collide, give cover and take
// damage through the normal calls; body contact does 30% damage to them.
// Building objects: { x, z, hx, hz, size, height (= h), hp, maxHp, type, color, score, round }.
// Events: 'buildingHit' (b, amount, cause), 'buildingDown' (b, dir{x,z}, cause).
// Lighting / fog / background are set by look.js applyLighting() (lead); this file sets none.
// Draw calls: ~26 + 1-2 per landmark in view (4 building shapes, water, quay/pier slabs, boats, viaduct, foot bridges, rubble, signs, glows, roof kit,
// billboard frames, poles, wires, trees, shrines, vending, lanterns, cars x2, beams, train, ground).

import * as THREE from 'three';
import { G } from '../core/game.js';
import { hash2, RNG, segDist, yawOf } from '../core/math.js';
import { hitLine } from '../core/combat.js';
import { cityAtlas, vSignRect, hSignRect, billboardRect, rectUV, VSIGNS, HSIGNS, BILLBOARDS, PR, sw } from './cityAtlas.js';
import {
  BLOCK, LOT0, LOT1, POLE_A, TRAIN_Y, STYLE, BRIDGE_SPAN, setGrid, isAveX, isAveZ, isTrain, walkX, walkZ,
  makeBuildingMaterial, makeGroundMaterial, makePropMaterial, makeSignMaterial, makeGlowMaterial,
  buildingGeometries, viaductGeometry, pedBridgeGeometry, rubbleGeometry, roofKitGeometry, billboardFrameGeometry,
  poleGeometry, wireGeometry, vendingGeometry, lanternGeometry, treeGeometry, shrineGeometry,
  sedanGeometry, vanGeometry, carBeamGeometry, trainCarGeometry, signGeometry, glowGeometry,
  waterGeometry, makeWaterMaterial, unitBoxGeometry, boatGeometry,
} from './cityAssets.js';
import { createLandmarks, LANDMARK_IDS } from './landmarks.js';

const WATER_Y = 0.45;

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _F = new THREE.Matrix4(), _T = new THREE.Matrix4(), _q = new THREE.Quaternion();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _ax = new THREE.Vector3(), _c = new THREE.Color(), _v = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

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
    _c.set(0xffffff);
    for (let i = 0; i < cap; i++) m.setColorAt(i, _c);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.count = 0; m.frustumCulled = false;
    scene.add(m);
    this.mesh = m;
  }
  alloc() { const i = this.free.length ? this.free.pop() : this.used < this.cap ? this.used++ : -1; if (i >= 0) this.color(i, 0xffffff); return i; }
  release(i) { if (i < 0) return; this.mesh.setMatrixAt(i, ZERO); this.free.push(i); this.dirty = true; }
  matrix(i, m) { this.mesh.setMatrixAt(i, m); this.dirty = true; }
  place(i, x, y, z, yaw, sx, sy, sz) {
    _q.setFromAxisAngle(UP, yaw);
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    this.mesh.setMatrixAt(i, _m); this.dirty = true;
    return _m;
  }
  color(i, hex) { this.mesh.setColorAt(i, typeof hex === 'number' ? _c.set(hex) : hex); this.dirty = true; }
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

// facade tints (multiply the atlas): tile beige, grey, pale blue, sage, brick, white tile, dark
// (warm-leaning: the night lighting is strongly blue)
const TINTS = {
  shop: [0xe8d0a8, 0xc8bcb0, 0xb0b8c0, 0xc8d0a8, 0xd89878, 0xf0e8d8, 0xa8988c, 0xe0b0a8, 0xd8c890],
  office: [0xc0b8b0, 0xd0c4b0, 0xa8acb0, 0xd8d0c0, 0x9a948c],
  glass: [0xc8c8d8, 0xb8c0d0, 0xd0c8d8],
  house: [0xe8d8b8, 0xd8c4a0, 0xc8c4b8, 0xf0e0c8, 0xb8a888],
  ind: [0xb0b0a0, 0xc0a888, 0x98a8a0, 0xc8b890],
  tank: [0xf0ece0, 0xe8e8e8],
};
const CAR_SEDAN = [0, 0, 1, 1, 2, 2, 8], CAR_VAN = [3, 4, 5, 5, 6, 7];
// glow colour for each sign (dominant bright colour of the design)
const bright = (h) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255); };
const pickGlow = (bg, fg) => {
  const sat = (h) => { const n = parseInt(h.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return Math.max(r, g, b) - Math.min(r, g, b); };
  return parseInt((sat(bg) > sat(fg) && bright(bg) > 150 ? bg : sat(fg) > 60 ? fg : bg).slice(1), 16);
};
const VGLOW = VSIGNS.map(([, bg, fg]) => pickGlow(bg, fg));
const HGLOW = HSIGNS.map(([, bg, fg]) => pickGlow(bg, fg));
const BBGLOW = [0x1d3fbf, 0xffd400, 0x2ee6ff, 0xc81e28, 0xff2e88, 0xf4f1e8, 0xffae42, 0x1a6a3a, 0x2ee6ff, 0xe01b24, 0x6aff5a, 0xff2e88];
const VSIGN_IDS = [...VSIGNS.keys(), ...VSIGNS.map((_, k) => 32 + k)];
const HSIGN_IDS = [...HSIGNS.keys(), ...HSIGNS.map((_, k) => 16 + k)];

export function createCity() {
  const scene = G.scene;
  const uniforms = { uCut: { value: new THREE.Vector4(0, 0, 0, 0) }, uTime: { value: 0 }, uGrid: { value: new THREE.Vector4() } };
  const atlas = cityAtlas();
  const bMat = makeBuildingMaterial(atlas, uniforms);
  const propMat = makePropMaterial(atlas, false), propOff = makePropMaterial(atlas, true);
  const signMat = makeSignMaterial(atlas, uniforms), glowMat = makeGlowMaterial();
  const geos = buildingGeometries();
  const BA = { aBld: 4, aSeed: 1 };
  const bPools = {
    block: new Pool(scene, geos.block, bMat, 1700, BA),
    tower: new Pool(scene, geos.tower, bMat, 200, BA),
    house: new Pool(scene, geos.house, bMat, 900, BA),
    tank: new Pool(scene, geos.tank, bMat, 160, BA),
  };
  const viaducts = new Pool(scene, viaductGeometry(), bMat, 60, BA);
  const bridges = new Pool(scene, pedBridgeGeometry(), bMat, 60, BA);
  const rubble = new Pool(scene, rubbleGeometry(), propMat, 1500);
  const signs = new Pool(scene, signGeometry(), signMat, 5200, { aRect: 4, aFx: 2 });
  const glows = new Pool(scene, glowGeometry(), glowMat, 2000);
  const waters = new Pool(scene, waterGeometry(), makeWaterMaterial(uniforms), 80);
  const slabs = new Pool(scene, unitBoxGeometry(), propMat, 500);   // quay walls, piers, canal bridge rails
  const boats = new Pool(scene, boatGeometry(), propMat, 120);
  const roofKits = new Pool(scene, roofKitGeometry(), propMat, 500);
  const bbFrames = new Pool(scene, billboardFrameGeometry(), propMat, 300);
  const poles = new Pool(scene, poleGeometry(), propMat, 500);
  const wires = new Pool(scene, wireGeometry(), propMat, 500);
  const trees = new Pool(scene, treeGeometry(), propMat, 700);
  const shrines = new Pool(scene, shrineGeometry(), propMat, 40);
  const vending = new Pool(scene, vendingGeometry(), propOff, 400, { aOff: 2 });
  const lanterns = new Pool(scene, lanternGeometry(), propOff, 700, { aOff: 2 });
  const sedans = new Pool(scene, sedanGeometry(), propOff, 50, { aOff: 2 });
  const vans = new Pool(scene, vanGeometry(), propOff, 50, { aOff: 2 });
  const beams = new Pool(scene, carBeamGeometry(), glowMat, 100);
  const trainCars = new Pool(scene, trainCarGeometry(), propMat, 8);
  const allPools = [...Object.values(bPools), viaducts, bridges, rubble, signs, glows, roofKits, bbFrames, poles, wires, trees, shrines, vending, lanterns, sedans, vans, beams, trainCars, waters, slabs, boats];

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), makeGroundMaterial(atlas, uniforms));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  let seed = 1;
  const chunks = new Map();     // key -> chunk
  const destroyed = new Map();  // building id -> rubble record (persists while the run lasts)
  const falling = [];           // toppling buildings
  const hot = [];               // buildings with a decaying hit flash
  const carList = [];
  const train = { on: false, x: 0, z: 0, dir: 1, wait: 4, idx: [] };
  let centerI = 1e9, centerJ = 1e9;
  let contactCalled = false;
  let fxBudget = 0;
  const ckey = (i, j) => (i + 32768) * 65536 + (j + 32768);

  // ---------------------------------------------------------------- generation
  function district(i, j) {
    const d = hash2(Math.floor((i + 1000) / 3), Math.floor((j + 1000) / 3), seed + 11);
    const r = hash2(i, j, seed + 3);
    if (r < 0.02) return 'shrine';
    if (r < 0.035) return 'plaza';
    if (d < 0.3) return 'downtown';
    if (d < 0.6) return 'shopping';
    if (d < 0.88) return 'residential';
    return 'industrial';
  }

  // special regions: landmarks (one per 4x4-block cell, never near spawn), harbour basins
  // (3x3-block groups of water lots), canals (whole rows of blocks with a canal through the middle)
  const LMC = 4;
  const nearSpawn = (i, j, k) => Math.abs(i + 0.5) < k && Math.abs(j + 0.5) < k;
  function harborAt(i, j) {
    if (nearSpawn(i, j, 4)) return false;
    return hash2(Math.floor((i + 1001) / 3), Math.floor((j + 1001) / 3), seed + 201) < 0.11;
  }
  function canalRow(j) { return (j < -3 || j > 2) && hash2(3, j, seed + 211) < 0.09; }
  function landmarkAt(i, j) {
    if (nearSpawn(i, j, 3)) return null;
    const ci = Math.floor(i / LMC), cj = Math.floor(j / LMC);
    const near = Math.abs(ci + 0.5) < 1.5 && Math.abs(cj + 0.5) < 1.5;
    if (hash2(ci, cj, seed + 501) > (near ? 0.6 : 0.92)) return null;
    const li = 1 + Math.floor(hash2(ci, cj, seed + 502) * 2), lj = 1 + Math.floor(hash2(ci, cj, seed + 503) * 2);
    if (i !== ci * LMC + li || j !== cj * LMC + lj || harborAt(i, j)) return null;
    const n = LANDMARK_IDS.length; // neighbouring cells always get different kinds
    return LANDMARK_IDS[(((ci * 3 + cj * 5 + (seed % n)) % n) + n) % n];
  }
  function chunkKind(i, j) {
    if (i >= -1 && i <= 0 && j >= -1 && j <= 0) return ((i + j) & 1) ? 'shrine' : 'plaza'; // open spawn area
    if (landmarkAt(i, j)) return 'landmark';
    if (harborAt(i, j)) return hash2(i, j, seed + 202) < 0.22 ? 'industrial' : 'harbor';
    if (canalRow(j)) return 'canal';
    return district(i, j);
  }

  // water rectangle: collision rect (ground units stay out), the animated surface and quay walls
  function water(c, x0, x1, z0, z1, walls = 'nsew') {
    const r = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, round: false };
    c.water.push(r);
    prop(c, waters, r.x, WATER_Y, r.z, 0, x1 - x0, 1, z1 - z0);
    const H = WATER_Y + 0.55, T = 0.55;
    const wall = (x, z, w, d) => { const k = prop(c, slabs, x, 0, z, 0, w, H, d); if (k >= 0) slabs.color(k, 0x8a8690); };
    if (walls.includes('n')) wall(r.x, z0 + T / 2, x1 - x0, T);
    if (walls.includes('s')) wall(r.x, z1 - T / 2, x1 - x0, T);
    if (walls.includes('w')) wall(x0 + T / 2, r.z, T, z1 - z0);
    if (walls.includes('e')) wall(x1 - T / 2, r.z, T, z1 - z0);
    return r;
  }
  const BOAT_TINT = [0xffffff, 0xd8e4ff, 0xffe0d0, 0xe0ffe8, 0xfff0b0];
  function addBoat(c, x, z, yaw, rng, s = 1) {
    const k = boats.alloc(); if (k < 0) return;
    boats.place(k, x, WATER_Y - 0.05, z, yaw, s, s, s);
    boats.color(k, rng.pick(BOAT_TINT));
    c.boats.push({ x, z, idx: k, alive: true, s });
  }

  // static prop helper: alloc + place + remember on the chunk
  function prop(c, pool, x, y, z, yaw, sx = 1, sy = 1, sz = 1) {
    const i = pool.alloc(); if (i < 0) return -1;
    pool.place(i, x, y, z, yaw, sx, sy, sz);
    c.props.push(pool, i);
    return i;
  }
  function glow(list, x, z, w, len, colorHex, k, yaw = 0) {
    const i = glows.alloc(); if (i < 0) return;
    glows.place(i, x, 0, z, yaw, w, 1, len);
    _c.set(colorHex).multiplyScalar(k);
    glows.color(i, _c);
    list.push(glows, i);
  }

  // split [a, b] into frontages of width [wMin, wMax] separated by alley gaps
  function frontages(rng, a, b, wMin, wMax) {
    const out = [];
    let x = a;
    while (b - x > wMin * 0.7) {
      let w = rng.range(wMin, wMax);
      if (b - x - w < wMin * 0.8) w = b - x;
      out.push([x, x + w]);
      x += w + (rng.chance(0.18) ? rng.range(1.6, 2.4) : rng.range(0.4, 0.9));
    }
    return out;
  }

  function genChunk(i, j) {
    const ox = i * BLOCK, oz = j * BLOCK;
    const rng = new RNG(((hash2(i, j, seed) * 4294967296) >>> 0) + 1);
    const c = { i, j, buildings: [], props: [], trees: [], rubble: [], water: [], boats: [], landmarks: [], ox, oz, nb: 0 };
    const kind = chunkKind(i, j);
    c.kind = kind;
    const lx0 = ox + walkX(i), lx1 = ox + BLOCK - walkX(i + 1), lz0 = oz + walkZ(j), lz1 = oz + BLOCK - walkZ(j + 1);
    const add = (type, style, x0, x1, z0, z1, h, face) => addBuilding(c, type, style, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h, face, rng);

    if (kind === 'downtown' || kind === 'shopping' || kind === 'residential') {
      const dt = kind === 'downtown', sh = kind === 'shopping', rs = kind === 'residential';
      let tower = dt && rng.chance(0.3);
      const dMin = dt ? 8 : rs ? 7 : 7, dMax = dt ? 11 : rs ? 8.5 : 9.5;
      const wMin = dt ? 6 : rs ? 6 : 4.5, wMax = dt ? 11 : rs ? 8.5 : 8;
      const heightOf = (corner) => {
        if (rs) return rng.chance(0.25) ? ['block', STYLE.shopApt, rng.range(9.5, 13)] : ['house', STYLE.house, rng.range(6, 7.6)];
        if (dt) { const h = rng.range(11, 25) * (corner ? 1.08 : 1); return [h > 22 ? 'tower' : 'block', h > 22 ? STYLE.glass : rng.chance(0.6) ? STYLE.shopOffice : STYLE.shopApt, h]; }
        const h = rng.chance(0.15) ? rng.range(14, 19) : rng.range(6.6, 13.5);
        return ['block', rng.chance(0.7) ? STYLE.shopApt : STYLE.shopOffice, h];
      };
      const dS = rng.range(dMin, dMax), dN = rng.range(dMin, dMax);
      // south row (faces +z), north row (faces -z): full lot width
      for (const [a, b] of frontages(rng, lx0, lx1, wMin, wMax)) { const [t, s, h] = heightOf(a === lx0 || b === lx1); add(t, s, a, b, lz1 - dS * rng.range(0.85, 1), lz1, h, 'S'); }
      if (tower) {
        const tz0 = lz0 + 1.2, tz1 = lz1 - dS - 1.6;
        if (tz1 - tz0 > 8) add('tower', STYLE.glass, lx0 + 1.5, lx1 - 1.5, tz0, tz1, rng.range(24, 29), 'S');
        else tower = false;
      }
      if (!tower) {
        for (const [a, b] of frontages(rng, lx0, lx1, wMin, wMax)) { const [t, s, h] = heightOf(a === lx0 || b === lx1); add(t, s, a, b, lz0, lz0 + dN * rng.range(0.85, 1), h, 'N'); }
        const zA = lz0 + dN + 1.2, zB = lz1 - dS - 1.2;
        if (zB - zA > 4) {
          const dW = rng.range(dMin, dMax) * 0.9, dE = rng.range(dMin, dMax) * 0.9;
          for (const [a, b] of frontages(rng, zA, zB, wMin, wMax)) { const [t, s, h] = heightOf(false); add(t, s, lx0, lx0 + dW, a, b, h, 'W'); }
          for (const [a, b] of frontages(rng, zA, zB, wMin, wMax)) { const [t, s, h] = heightOf(false); add(t, s, lx1 - dE, lx1, a, b, h, 'E'); }
          // interior: a courtyard tree, a small building or nothing (parking)
          const ix0 = lx0 + dW + 1.4, ix1 = lx1 - dE - 1.4;
          if (ix1 - ix0 > 5 && zB - zA > 5) {
            if (rng.chance(rs ? 0.4 : 0.12)) addTree(c, (ix0 + ix1) / 2, (zA + zB) / 2, rng, 0.9);
            else { const [t, s, h] = heightOf(false); add(t === 'house' ? 'block' : t, s, ix0, ix1, zA, zB, Math.min(h, 16), 'S'); }
          }
        }
      }
      // vending machines against a south front, lanterns under izakaya eaves
      const front = c.buildings.filter((b) => b.face === 'S' && b.type !== 'tower');
      for (let n = rng.int(rs ? 1 : 0, rs ? 2 : 2); n > 0 && front.length; n--) {
        const b = rng.pick(front), k = rng.int(1, 3);
        let x = b.x - b.hx + 0.8 + rng.range(0, Math.max(0, b.hx * 2 - k * 1.05 - 1.2));
        for (let q = 0; q < k; q++, x += 1.05) {
          const v = prop(c, vending, x, 0, b.z + b.hz + 0.42, 0);
          if (v >= 0) vending.attr('aOff', v, (rng.int(0, 3) * 16) / 512, 0);
        }
        glow(c.props, x - k * 0.52, b.z + b.hz + 0.8, k * 1.2 + 0.8, 3.2, 0xbfe8ff, 0.22);
      }
      if (sh || dt) for (const b of front) {
        if (!rng.chance(sh ? 0.35 : 0.15) || b.hx < 2) continue;
        const n = Math.max(2, Math.floor(b.hx * 2 / 1.0)), v = rng.int(0, 2);
        for (let q = 0; q < n; q++) {
          const l = prop(c, lanterns, b.x - b.hx + 0.5 + q * ((b.hx * 2 - 1) / Math.max(1, n - 1)), 2.35, b.z + b.hz + 0.45, 0);
          if (l >= 0) lanterns.attr('aOff', l, (v * 16) / 512, 0);
        }
        glow(c.props, b.x, b.z + b.hz + 0.3, b.hx * 2 + 1, 4.5, v === 0 ? 0xff3b30 : 0xffae42, 0.26);
      }
    } else if (kind === 'landmark') {
      const cx = (lx0 + lx1) / 2, cz = (lz0 + lz1) / 2, id = i + ',' + j;
      const s = prop(c, bPools.block, cx, -0.02, cz, 0, lx1 - lx0 + 0.4, 0.14, lz1 - lz0 + 0.4);
      if (s >= 0) { bPools.block.attr('aBld', s, STYLE.paving, 0, 0, 0); bPools.block.attr('aSeed', s, 0.5); bPools.block.color(s, 0x8a8894); }
      if (LM.isDestroyed(id)) {
        for (let k = 0; k < 6; k++) addRubble(c, cx + rng.range(-6, 6), cz + rng.range(-6, 6), rng.range(7, 12), rng.range(4, 8), rng.range(0, 3), 0x8a8680, rng.range(1.4, 2.6));
      } else LM.spawn(c, landmarkAt(i, j), cx, cz, Math.min(lx1 - lx0, lz1 - lz0) / 2 - 0.3, id);
      for (const [x, z] of [[lx0 + 1.5, lz1 - 1.5], [lx1 - 1.5, lz1 - 1.5]]) addTree(c, x, z, rng, 0.9);
    } else if (kind === 'harbor') {
      water(c, lx0, lx1, lz0, lz1);
      const piers = [];
      for (let n = rng.int(1, 2); n > 0; n--) { // piers from the north quay
        const x = rng.range(lx0 + 4, lx1 - 4), L = rng.range(8, 14);
        const k = prop(c, slabs, x, WATER_Y + 0.1, lz0 + L / 2, 0, 2.4, 0.35, L); if (k >= 0) slabs.color(k, 0x7a6248);
        for (const zz of [lz0 + L * 0.5, lz0 + L - 0.4]) for (const sx of [-1, 1]) { const q = prop(c, slabs, x + sx * 1.05, 0, zz, 0, 0.3, WATER_Y + 0.5, 0.3); if (q >= 0) slabs.color(q, 0x4a3a2a); }
        piers.push(x);
        addBoat(c, x + rng.sign() * 3.2, lz0 + rng.range(5, L), rng.chance(0.5) ? Math.PI / 2 : -Math.PI / 2, rng, rng.range(0.8, 1.1));
      }
      for (let n = rng.int(1, 2); n > 0; n--) addBoat(c, rng.range(lx0 + 5, lx1 - 5), rng.range(lz1 - 9, lz1 - 4), rng.chance(0.5) ? 0 : Math.PI, rng, rng.range(0.9, 1.3));
      // harbour lights on the quay corners
      for (const [x, z] of [[lx0 + 0.6, lz1 - 0.6], [lx1 - 0.6, lz1 - 0.6]]) glow(c.props, x, z, 3, 3, 0x2ee6ff, 0.2);
    } else if (kind === 'canal') {
      const cz = (lz0 + lz1) / 2 + rng.range(-1, 1), hw = 4.2;
      water(c, lx0, lx1, cz - hw, cz + hw, 'ns');
      const hOf = () => (rng.chance(0.2) ? rng.range(13, 17) : rng.range(6.6, 12.5));
      for (const [a, b] of frontages(rng, lx0, lx1, 4.5, 8)) add('block', rng.chance(0.7) ? STYLE.shopApt : STYLE.shopOffice, a, b, lz0, Math.min(lz0 + rng.range(7, 8.5), cz - hw - 0.8), hOf(), 'N');
      for (const [a, b] of frontages(rng, lx0, lx1, 4.5, 8)) add('block', rng.chance(0.7) ? STYLE.shopApt : STYLE.shopOffice, a, b, Math.max(lz1 - rng.range(7, 8.5), cz + hw + 0.8), lz1, hOf(), 'S');
      if (rng.chance(0.7)) addBoat(c, rng.range(lx0 + 5, lx1 - 5), cz, rng.chance(0.5) ? 0 : Math.PI, rng, 0.75);
      // the street crossing at x = ox becomes a bridge: railings on both sides, water glints
      for (const z of [cz - hw - 0.1, cz + hw + 0.1]) { const k = prop(c, slabs, ox, 0, z, 0, 2 * walkX(i), 1.2, 0.35); if (k >= 0) slabs.color(k, 0x9a96a0); }
      // paper lanterns along the canal fronts
      for (const b of c.buildings) if (b.face === 'N' && rng.chance(0.35) && b.hx > 1.5) {
        const l = prop(c, lanterns, b.x, 2.4, b.z + b.hz + 0.45, 0); if (l >= 0) lanterns.attr('aOff', l, (rng.int(0, 2) * 16) / 512, 0);
        glow(c.props, b.x, cz - hw + 0.2, 3, 4, 0xffae42, 0.22);
      }
    } else if (kind === 'industrial') {
      const LX = lx1 - lx0, LZ = lz1 - lz0;
      if (rng.chance(0.55)) {
        add('block', STYLE.ind, lx0 + 0.5, lx1 - 0.5, lz0 + 0.5, lz0 + Math.min(11, LZ * 0.45), rng.range(6, 9), 'N');
        const D = rng.range(6.5, 8.5);
        for (const x of [lx0 + D / 2 + 1.5, lx1 - D / 2 - 1.5]) addTank(c, x, lz1 - D / 2 - 1.5, D, rng);
      } else {
        add('block', STYLE.ind, lx0 + 0.5, lx0 + LX * 0.45, lz0 + 1, lz1 - 1, rng.range(6, 9), 'W');
        add('block', STYLE.ind, lx1 - LX * 0.42, lx1 - 0.5, lz0 + 1, lz0 + LZ * 0.55, rng.range(6.5, 10), 'E');
        if (rng.chance(0.75)) { const D = rng.range(6, 7.5); addTank(c, lx1 - D / 2 - 1.5, lz1 - D / 2 - 1, D, rng); }
      }
    } else { // shrine / plaza: open ground
      const cx = (lx0 + lx1) / 2, cz = (lz0 + lz1) / 2;
      const s = prop(c, bPools.block, cx, -0.02, cz, 0, lx1 - lx0 + 0.4, 0.14, lz1 - lz0 + 0.4);
      if (s >= 0) { bPools.block.attr('aBld', s, kind === 'shrine' ? STYLE.gravel : STYLE.paving, 0, 0, 0); bPools.block.attr('aSeed', s, 0.5); bPools.block.color(s, kind === 'shrine' ? 0x9a9488 : 0x8a8894); }
      if (kind === 'shrine') {
        prop(c, shrines, cx, 0.1, cz - 1, 0);
        for (let k = 0; k < 7; k++) {
          const a = rng.range(0, Math.PI * 2), rr = rng.range(7, 10.5);
          const tx = cx + Math.cos(a) * rr, tz = cz - 2 + Math.sin(a) * rr * 0.8;
          if (Math.abs(tx - cx) < 2.6 && tz > cz) continue; // keep the approach open
          addTree(c, tx, tz, rng, rng.range(1.1, 1.5));
        }
        for (const x of [cx - 1.7, cx + 1.7]) {
          const l = prop(c, lanterns, x, 2.6, cz + 3.5, 0);
          if (l >= 0) lanterns.attr('aOff', l, 16 / 512, 0);
        }
        glow(c.props, cx, cz + 3.2, 5, 5, 0xffae42, 0.22);
      } else {
        for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + 0.3; addTree(c, cx + Math.cos(a) * 8.5, cz + Math.sin(a) * 8.5, rng, 0.9); }
        for (let q = 0; q < 2; q++) { const v = prop(c, vending, cx - 0.5 + q * 1.05, 0, cz - 4, 0); if (v >= 0) vending.attr('aOff', v, (q * 16) / 512, 0); }
        glow(c.props, cx, cz - 3.6, 3, 3, 0xbfe8ff, 0.25);
      }
    }

    // ---- street furniture on the two street lines this chunk owns (x = ox and z = oz)
    const bridgeX = !(i >= -1 && i <= 1 && j >= -1 && j <= 0) && hash2(i, j, seed + 71) < 0.1;
    const bridgeZ = !bridgeX && !isTrain(j) && !(i >= -1 && i <= 0 && j >= -1 && j <= 1) && hash2(i, j, seed + 73) < 0.1;
    // vertical street x = ox (runs along z); poles on its +x sidewalk
    if (!bridgeX) {
      const px = ox + walkX(i) - 0.45;
      for (const a of POLE_A) prop(c, poles, px, 0, oz + a, 0);
      if (!isAveX(i)) { prop(c, wires, px, 0, oz + POLE_A[0], -Math.PI / 2, POLE_A[1] - POLE_A[0], 1, 1); prop(c, wires, px, 0, oz + POLE_A[1], -Math.PI / 2, BLOCK + POLE_A[0] - POLE_A[1], 1, 1); }
    } else {
      const span = 2 * (walkX(i) - 0.9);
      const b = bridges.alloc();
      if (b >= 0) { bridges.place(b, ox, 0, oz + BLOCK / 2, 0, span / BRIDGE_SPAN, 1, 1); bridges.attr('aBld', b, STYLE.bridge, 0, 0, 0); bridges.attr('aSeed', b, 0.5); bridges.color(b, 0xffffff); c.props.push(bridges, b); }
    }
    // horizontal street z = oz (runs along x); poles on its +z sidewalk
    if (isTrain(j)) {
      const v = viaducts.alloc();
      if (v >= 0) { viaducts.place(v, ox + BLOCK / 2, 0, oz, 0, 1, 1, 1); viaducts.attr('aBld', v, STYLE.viaduct, 0, 0, 0); viaducts.attr('aSeed', v, 0.3); viaducts.color(v, 0xb8b4c0); c.props.push(viaducts, v); }
    } else if (!bridgeZ) {
      const pz = oz + walkZ(j) - 0.45;
      for (const a of POLE_A) prop(c, poles, ox + a, 0, pz, -Math.PI / 2);
      if (!isAveZ(j)) { prop(c, wires, ox + POLE_A[0], 0, pz, 0, POLE_A[1] - POLE_A[0], 1, 1); prop(c, wires, ox + POLE_A[1], 0, pz, 0, BLOCK + POLE_A[0] - POLE_A[1], 1, 1); }
    } else {
      const span = 2 * (walkZ(j) - 0.9);
      const b = bridges.alloc();
      if (b >= 0) { bridges.place(b, ox + BLOCK / 2, 0, oz, Math.PI / 2, span / BRIDGE_SPAN, 1, 1); bridges.attr('aBld', b, STYLE.bridge, 0, 0, 0); bridges.attr('aSeed', b, 0.5); c.props.push(bridges, b); }
    }
    return c;
  }

  function addTree(c, x, z, rng, s = 1) {
    const t = trees.alloc(); if (t < 0) return;
    const sc = s * rng.range(0.85, 1.2);
    trees.place(t, x, 0, z, rng.range(0, 6.28), sc, sc * rng.range(0.9, 1.15), sc);
    _c.setHSL(0.3 + rng.range(-0.04, 0.06), 0.35, 0.5 + rng.range(-0.08, 0.08));
    trees.color(t, _c);
    c.trees.push({ x, z, idx: t, alive: true });
  }

  function addTank(c, x, z, D, rng) {
    const b = addBuilding(c, 'gastank', STYLE.tank, x, z, D, D, D * 1.06, 'S', rng);
    if (b) b.pool.place(b.idx, x, 0, z, 0, D, D, D), b.rest.copy(_m);
  }

  function addBuilding(c, type, style, x, z, w, d, h, face, rng) {
    const id = c.i + ',' + c.j + ',' + (c.nb++);
    const round = type === 'gastank';
    if (round) { const r = Math.min(w, d); w = r; d = r; }
    const tints = style === STYLE.house ? TINTS.house : style === STYLE.glass ? TINTS.glass : style === STYLE.ind ? TINTS.ind : style === STYLE.tank ? TINTS.tank : style === STYLE.shopOffice ? TINTS.office : TINTS.shop;
    const color = tints[rng.int(0, tints.length - 1)];
    const s1 = rng.next(), r2 = rng.next(), r3 = rng.next(), r4 = rng.next();
    const rec = destroyed.get(id);
    if (rec) { addRubble(c, rec.x, rec.z, rec.len, rec.wid, rec.yaw, rec.color, rec.hgt); return null; }
    const vol = w * d * h;
    const maxHp = Math.round(40 + vol * (round ? 0.05 : 0.08));
    const poolKey = type === 'gastank' ? 'tank' : type === 'house' ? 'house' : type === 'tower' ? 'tower' : 'block';
    const btype = type === 'block' ? (style === STYLE.ind ? 'warehouse' : style === STYLE.shopOffice ? 'office' : h > 10 ? 'apartment' : 'shop') : type;
    const b = {
      id, chunk: c, type: btype, x, z, hx: w / 2, hz: d / 2, rad: w / 2, round, size: Math.max(w, d), height: h, h,
      hp: maxHp, maxHp, color, score: Math.round(20 + maxHp * 0.3), state: 0, flash: 0, lastFx: 0, face,
      pool: bPools[poolKey], idx: -1, seed: s1, t: 0, dirX: 0, dirZ: 0, cause: null,
      rest: new THREE.Matrix4(), att: [], glow: [],
    };
    const P = b.pool, i = P.alloc();
    if (i < 0) return null;
    b.idx = i;
    b.rest.copy(P.place(i, x, 0, z, 0, w, h, d));
    P.color(i, color);
    P.attr('aBld', i, style, face === 'E' || face === 'W' ? 1 : 0, 0, 0);
    P.attr('aSeed', i, s1);
    c.buildings.push(b);
    if (style <= STYLE.glass) dress(b, style, c.kind, r2, r3, r4, rng);
    return b;
  }

  // attach an instance to a building (moves with it when it topples)
  function attach(b, pool, i) { const m = new THREE.Matrix4(); pool.mesh.getMatrixAt(i, m); b.att.push(pool, i, m); }
  function sign(b, rect, x, y, z, w, h, d, yaw = 0, mode = 0) {
    const i = signs.alloc(); if (i < 0) return -1;
    signs.place(i, x, y, z, yaw, w, h, d);
    signs.attr('aRect', i, rect[0], rect[1], rect[2], rect[3]);
    signs.attr('aFx', i, Math.random(), mode);
    attach(b, signs, i);
    return i;
  }
  // signs, billboards, beacons and roof clutter for shop / office / tower buildings
  function dress(b, style, kind, r2, r3, r4, rng) {
    const neon = kind === 'shopping' || kind === 'canal' ? 1 : kind === 'downtown' ? 0.8 : 0.3;
    const x0 = b.x - b.hx, x1 = b.x + b.hx, z0 = b.z - b.hz, z1 = b.z + b.hz, h = b.height;
    const buzz = () => (rng.chance(0.12) ? 1 : 0);
    if (style !== STYLE.glass) {
      if (b.face === 'S') {
        if (r2 < 0.95 * neon && b.hx > 1.4) { // horizontal shop sign over the ground floor
          const k = rng.pick(HSIGN_IDS), w = Math.min(b.hx * 2 - 0.5, 6.4);
          sign(b, hSignRect(k), b.x, 2.95, z1 + 0.12, w, w / 4 * 0.62, 0.16, 0, buzz());
          glow(b.glow, b.x, z1 + 0.2, w + 1.5, 5.5, HGLOW[k % 16], 0.42);
        }
        if (h > 8.5 && r3 < 0.85 * neon) { // tall flush sign
          const k = rng.pick(VSIGN_IDS), side = rng.chance(0.5) ? -1 : 1;
          const sh = Math.min(h - 5.2, 7.5), sx = b.x + side * (b.hx - 0.85);
          sign(b, vSignRect(k), sx, 4.2, z1 + 0.14, 1.4, sh, 0.18, 0, buzz());
          glow(b.glow, sx, z1 + 0.2, 3, 8, VGLOW[k % 32], 0.45);
          // tenant sign stack on the other corner: one small box sign per upper floor
          if (h > 9.5 && rng.chance(0.6 * neon)) {
            const tx = b.x - side * (b.hx - 1.1);
            for (let y = 4.4; y < h - 1.6; y += 3.1) sign(b, hSignRect(rng.pick(HSIGN_IDS)), tx, y, z1 + 0.35, 1.9, 0.75, 0.5, 0, buzz());
          }
        }
      } else if ((b.face === 'E' || b.face === 'W') && h > 7 && r3 < 0.95 * neon) { // blade sign projecting into the street
        const k = rng.pick(VSIGN_IDS), sx = b.face === 'E' ? x1 + 0.8 : x0 - 0.8, sh = Math.min(h - 4.5, 7);
        sign(b, vSignRect(k), sx, 3.8, z1 - 0.7, 1.45, sh, 0.2, 0, buzz());
        glow(b.glow, sx, z1 - 0.6, 3, 7, VGLOW[k % 32], 0.42);
      } else if (b.face === 'N' && h > 7 && r3 < 0.7 * neon) {
        const k = rng.pick(VSIGN_IDS), sx = rng.chance(0.5) ? x0 - 0.8 : x1 + 0.8;
        sign(b, vSignRect(k), sx, 3.8, z0 + 0.7, 1.45, Math.min(h - 4.5, 6.5), 0.2, 0, buzz());
      }
      if (b.face !== 'S' && h > 9 && r4 < 0.35 * neon) { // flush sign high on the camera-facing wall
        const k = rng.pick(VSIGN_IDS);
        sign(b, vSignRect(k), b.x + (rng.chance(0.5) ? -1 : 1) * (b.hx - 0.85), h - 5.6, z1 + 0.14, 1.3, 4.6, 0.16, 0, buzz());
      }
    }
    // rooftop billboard on a steel frame
    if (h > 11 && r4 > 1 - 0.5 * neon && b.hx > 2.6) {
      const w = Math.min(b.hx * 2 * 0.85, 9.5), hh = w / 2, k = rng.int(0, BILLBOARDS - 1);
      const zf = style === STYLE.glass ? b.z : z1 - 1.6;
      const top = style === STYLE.glass ? h : h;
      sign(b, billboardRect(k), b.x, top + 1.5, zf, w, hh, 0.22, 0, buzz() && rng.chance(0.5) ? 1 : 0);
      const f = bbFrames.alloc();
      if (f >= 0) { bbFrames.place(f, b.x, top, zf, 0, w, 1, 1); attach(b, bbFrames, f); }
    } else if (style !== STYLE.glass && b.hx > 3.4 && b.hz > 3 && h > 7 && rng.chance(0.55)) {
      const sx = rng.chance(0.5) ? -1 : 1, sz = rng.chance(0.5) ? -1 : 1;
      const k = roofKits.alloc();
      if (k >= 0) { roofKits.place(k, b.x + sx * (b.hx - 3.3), h, b.z + sz * (b.hz - 2.9), rng.int(0, 1) * Math.PI, 1, 1, 1); attach(b, roofKits, k); }
    }
    if (h > 22) { // red aviation beacons on the corners
      const R = rectUV(...sw('emRed').map((v) => v * 512), 1, 1);
      const rr = [R[0], R[1], R[0], R[1]];
      const top = style === STYLE.glass ? h : h;
      const ins = style === STYLE.glass ? 0.36 : 0.5;
      for (const [sx, sz] of [[-1, -1], [1, 1]]) sign(b, rr, b.x + sx * b.hx * ins * 2 * 0.95, top, b.z + sz * b.hz * ins * 2 * 0.95, 0.45, 0.45, 0.45, 0, 2);
    }
  }

  function addRubble(c, x, z, len, wid, yaw, color, hgt) {
    const r = rubble.alloc();
    if (r < 0) return;
    rubble.place(r, x, 0, z, yaw, len, hgt, wid);
    _c.set(color).multiplyScalar(0.75);
    rubble.color(r, _c);
    c.rubble.push(r);
  }

  function releaseAtt(b) {
    for (let k = 0; k < b.att.length; k += 3) b.att[k].release(b.att[k + 1]);
    for (let k = 0; k < b.glow.length; k += 2) b.glow[k].release(b.glow[k + 1]);
    b.att.length = 0; b.glow.length = 0;
  }
  function freeChunk(c) {
    for (const b of c.buildings) {
      if (b.idx >= 0) { b.pool.release(b.idx); b.pool.attr('aBld', b.idx, 0, 0, 0, 0); }
      releaseAtt(b);
      b.idx = -1; b.state = 3;
    }
    for (let k = 0; k < c.props.length; k += 2) c.props[k].release(c.props[k + 1]);
    for (const t of c.trees) if (t.alive) trees.release(t.idx);
    for (const r of c.rubble) rubble.release(r);
    for (const bt of c.boats) if (bt.alive) boats.release(bt.idx);
    LM.free(c);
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
    const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz);
    if (ex < ez) { _n.x = lx < 0 ? -1 : 1; _n.z = 0; return ex + r; }
    _n.x = 0; _n.z = lz < 0 ? -1 : 1; return ez + r;
  }
  function chunkAt(x, z) { return chunks.get(ckey(Math.floor(x / BLOCK), Math.floor(z / BLOCK))); }
  function nearLots(x, z, r) {
    const lx = x - Math.floor(x / BLOCK) * BLOCK, lz = z - Math.floor(z / BLOCK) * BLOCK;
    return lx > LOT0 - r && lx < LOT1 + r && lz > LOT0 - r && lz < LOT1 + r;
  }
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
    const dry = ent !== G.player; // ground units cannot enter water; the kaiju wades
    if (r <= 5) {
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
      if (dry) for (const w of c.water) { const d = pen(w, ent.x, ent.z, r); if (d > 0) { ent.x += _n.x * d; ent.z += _n.z * d; } }
      return;
    }
    eachIn(ent.x - r, ent.z - r, ent.x + r, ent.z + r, (b) => {
      const d = pen(b, ent.x, ent.z, r);
      if (d > 0) { ent.x += _n.x * d; ent.z += _n.z * d; }
    });
    if (dry) {
      const i0 = Math.floor((ent.x - r) / BLOCK), i1 = Math.floor((ent.x + r) / BLOCK), j0 = Math.floor((ent.z - r) / BLOCK), j1 = Math.floor((ent.z + r) / BLOCK);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const c = chunks.get(ckey(i, j)); if (!c) continue;
        for (const w of c.water) { const d = pen(w, ent.x, ent.z, r); if (d > 0) { ent.x += _n.x * d; ent.z += _n.z * d; } }
      }
    }
  }

  // ---------------------------------------------------------------- water
  function terrainAt(x, z) {
    const c = chunkAt(x, z);
    if (!c || !c.water.length) return 'land';
    for (const w of c.water) if (Math.abs(x - w.x) < w.hx && Math.abs(z - w.z) < w.hz) return 'water';
    return 'land';
  }
  const isKraka = (ent) => ent?.def?.id === 'kraka' || ent?.character?.id === 'kraka';
  // movement multiplier the terrain applies to an entity (1 on land / in the air)
  function speedFactor(ent) {
    if (!ent || ent.air || ent.flying || ent.def?.flying) return 1;
    if (terrainAt(ent.x, ent.z) !== 'water') return 1;
    return isKraka(ent) ? 1.35 : 0.75;
  }
  // the kaiju entering / leaving water: KRAKA gets a stats source (speed + regen) while wet
  const wet = { p: null, on: false, fx: 0 };
  function setWet(p, on) {
    if (wet.p !== p) { wet.p = p; wet.on = false; }
    if (on === wet.on) return;
    wet.on = on;
    if (isKraka(p)) {
      if (on) p.stats?.addSource?.('terrain:water', { moveSpeed: 0.35, regen: 3 });
      else p.stats?.removeSource?.('terrain:water');
    }
    G.fx?.ring?.(p.x, p.z, (p.r || 2) * 2, 0x6ad8ff, 0.4);
    G.events.emit('playerWater', on);
  }

  function playerContact(p, dt) {
    contactCalled = true;
    if (!p || p.dead || p.flying || p.air || p.def?.flying) { if (p && wet.on) setWet(p, false); return 1; }
    const size = p.stats?.size || 1, r = (p.r || 2) * Math.min(1.6, size);
    const speed = Math.hypot(p.vx || 0, p.vz || 0);
    const st = p.stats?.structure || 1;
    let slow = 1;
    // water: normal kaiju wade at 0.75 speed; KRAKA swims (its boost is the 'terrain:water' stats
    // source, because the player module clamps this return value to <= 1)
    const inWater = terrainAt(p.x, p.z) === 'water';
    setWet(p, inWater);
    if (inWater) {
      if (!isKraka(p)) slow = 0.75;
      wet.fx -= dt;
      if (wet.fx <= 0 && speed > 1) {
        wet.fx = 0.22;
        G.fx?.ring?.(p.x, p.z, r * 1.3, 0x9fe8ff, 0.35);
        G.fx?.spark?.(p.x - (p.vx / speed) * r * 0.6, 0.8, p.z - (p.vz / speed) * r * 0.6, 4, 0xbff4ff);
      }
      const c = chunkAt(p.x, p.z);
      if (c) for (const bt of c.boats) {
        if (!bt.alive) continue;
        const dx = bt.x - p.x, dz = bt.z - p.z;
        if (dx * dx + dz * dz < (r + 2.2) * (r + 2.2)) {
          bt.alive = false; boats.release(bt.idx);
          G.fx?.explode?.(bt.x, bt.z, 2.5, 'player'); G.fx?.debris?.(bt.x, 1.5, bt.z, 6, 0xe0ddd4);
          G.pickups?.drop?.('gold', bt.x, bt.z, 2);
        }
      }
    }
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
        G.fx?.debris?.(t.x, 2, t.z, 4, 0x2c4a30); G.fx?.dust?.(t.x, t.z, 1.5);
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
    if (b.lm) { // landmarks: body-checking them barely scratches them, attacks do
      const d = cause === 'player' ? dmg * 0.3 : dmg;
      LM.hit(b.lm, d, ox, oz, cause);
      G.events.emit('buildingHit', b, d, cause);
      return;
    }
    b.hp -= dmg;
    if (b.flash < 0.05) hot.push(b);
    b.flash = Math.min(1, b.flash + (cause === 'player' ? 0.06 : 0.25 + Math.min(0.6, dmg / 40)));
    G.events.emit('buildingHit', b, dmg, cause);
    if (cause !== 'player' && b.lastFx < G.time - 0.12 && fxBudget-- > 0) {
      b.lastFx = G.time;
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
    b.dirX = dx; b.dirZ = dz;
    b.ext = b.round ? b.rad : b.hx * Math.abs(dx) + b.hz * Math.abs(dz);
    b.side = b.round ? b.rad * 2 : (Math.abs(dx) > Math.abs(dz) ? b.hz * 2 : b.hx * 2);
    b.dur = b.type === 'gastank' ? 0.35 : 0.75 + Math.min(0.35, b.height / 120);
    // signs die as the power goes; ground glows go out
    for (let k = 0; k < b.att.length; k += 3) if (b.att[k] === signs) signs.attr('aFx', b.att[k + 1], 0, 3);
    for (let k = 0; k < b.glow.length; k += 2) b.glow[k].release(b.glow[k + 1]);
    b.glow.length = 0;
    falling.push(b);
    G.events.emit('buildingDown', b, { x: dx, z: dz }, cause);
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
    if (b.idx < 0) { b.state = 2; releaseAtt(b); return true; }
    const P = b.pool;
    if (b.type === 'gastank') { // swells, then bursts
      const s = 1 + k * 0.12, D = b.rad * 2;
      P.place(b.idx, b.x, 0, b.z, 0, D * s, D * (1 - k * 0.3), D * s);
      b.flash = 1; setDamageLook(b);
      if (k >= 1) { burstTank(b); return true; }
      return false;
    }
    const ang = (Math.PI / 2) * (k * k * (1.2 - 0.2 * k));
    const px = b.x + b.dirX * b.ext, pz = b.z + b.dirZ * b.ext;
    _ax.set(b.dirZ, 0, -b.dirX);
    _q.setFromAxisAngle(_ax, ang);
    const sink = k * Math.min(1.5, b.side * 0.2);
    // F = T(pivot - sink) R T(-pivot); every attached instance = F * rest
    _F.makeTranslation(-px, 0, -pz);
    _T.makeRotationFromQuaternion(_q); _F.premultiply(_T);
    _T.makeTranslation(px, -sink, pz); _F.premultiply(_T);
    P.matrix(b.idx, _m2.multiplyMatrices(_F, b.rest));
    for (let n = 0; n < b.att.length; n += 3) b.att[n].matrix(b.att[n + 1], _m2.multiplyMatrices(_F, b.att[n + 2]));
    if (k >= 1) { land(b, px, pz); return true; }
    return false;
  }

  function land(b, px, pz) {
    b.state = 2;
    const len = b.height, wid = b.side;
    const ex = px + b.dirX * len, ez = pz + b.dirZ * len;
    const cx = (px + ex) / 2, cz = (pz + ez) / 2;
    b.pool.release(b.idx); b.pool.attr('aBld', b.idx, 0, 0, 0, 0); b.idx = -1;
    releaseAtt(b);
    const hgt = Math.min(1.6, 0.7 + wid * 0.08);
    const rec = { x: cx, z: cz, len: len * 0.95, wid: wid * 1.05, yaw: yawOf(b.dirX, b.dirZ), color: b.color, hgt };
    destroyed.set(b.id, rec);
    const c = b.chunk && chunks.get(ckey(b.chunk.i, b.chunk.j)) === b.chunk ? b.chunk : chunkAt(cx, cz);
    if (c) addRubble(c, rec.x, rec.z, rec.len, rec.wid, rec.yaw, rec.color, rec.hgt);
    const dmg = 30 + b.height * 2.5;
    if (G.enemies && G.player) hitLine(px, pz, ex, ez, wid / 2, dmg, { structures: false, knock: 1.6, ox: px, oz: pz, noCrit: true, crush: true });
    damageSegment(px, pz, ex, ez, wid / 2 - 0.5, 40 + b.height * 4.5, 'domino', b);
    for (const car of carList) if (car.alive && segDist(car.x, car.z, px, pz, ex, ez) < wid / 2 + 1) wreckCar(car, false);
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
    releaseAtt(b);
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

  // ---------------------------------------------------------------- cars (left-hand traffic)
  function spawnCar(car, near) {
    const p = G.player, px = p ? p.x : 0, pz = p ? p.z : 0;
    car.axis = Math.random() < 0.5 ? 0 : 1;
    const dir = Math.random() < 0.5 ? 1 : -1;
    car.dir = dir;
    car.speed = 7 + Math.random() * 6;
    const line = Math.round(((car.axis === 0 ? pz : px) + (Math.random() - 0.5) * 140) / BLOCK);
    const ave = car.axis === 0 ? isAveZ(line) : isAveX(line);
    const off = ave ? (Math.random() < 0.5 ? 1.95 : 4.0) : 1.8;
    const road = line * BLOCK;
    const lane = car.axis === 0 ? road - dir * off : road + dir * off;
    const along = (car.axis === 0 ? px : pz) + (near ? (Math.random() - 0.5) * 160 : -dir * (70 + Math.random() * 30));
    if (car.axis === 0) { car.x = along; car.z = lane; } else { car.x = lane; car.z = along; }
    car.alive = true;
  }
  function freeCar(car) {
    if (car.idx >= 0) car.pool.release(car.idx);
    if (car.li >= 0) beams.release(car.li);
    car.idx = car.li = -1;
  }
  function wreckCar(car, stomp) {
    if (!car.alive) return;
    car.alive = false; car.respawn = 2 + Math.random() * 4;
    freeCar(car);
    G.fx?.explode?.(car.x, car.z, stomp ? 2.2 : 2.8, 'player');
    if (G.enemies && G.player) hitLine(car.x - 0.01, car.z, car.x + 0.01, car.z, 3.5, 14, { structures: false, ox: car.x, oz: car.z, noCrit: true });
    if (Math.random() < 0.5) G.pickups?.drop?.('gold', car.x, car.z, 1);
  }
  function initCars() {
    for (const c of carList) freeCar(c);
    carList.length = 0;
    for (let n = 0; n < 30; n++) carList.push({ idx: -1, li: -1, alive: false, respawn: 0, started: false, pool: sedans, scale: 1 });
  }
  function updateCars(dt) {
    const p = G.player, px = p ? p.x : 0, pz = p ? p.z : 0;
    for (const car of carList) {
      if (!car.alive) {
        car.respawn -= dt;
        if (car.respawn > 0) continue;
        spawnCar(car, !car.started);
        car.started = true;
        const van = Math.random() < 0.4;
        car.pool = van ? vans : sedans;
        const v = van ? CAR_VAN[(Math.random() * CAR_VAN.length) | 0] : CAR_SEDAN[(Math.random() * CAR_SEDAN.length) | 0];
        car.scale = v === 3 || v === 4 || v === 7 ? 0.84 : 1;
        car.idx = car.pool.alloc(); car.li = beams.alloc();
        if (car.idx < 0 || car.li < 0) { freeCar(car); car.alive = false; car.respawn = 5; continue; }
        car.pool.attr('aOff', car.idx, ((v % 11) * 32) / 512, (Math.floor(v / 11) * 16) / 512);
      }
      const mv = car.speed * car.dir * dt;
      if (car.axis === 0) car.x += mv; else car.z += mv;
      const dx = car.x - px, dz = car.z - pz;
      if (dx * dx + dz * dz > 125 * 125) { freeCar(car); car.alive = false; car.respawn = Math.random() * 1.5; continue; }
      const yaw = car.axis === 0 ? (car.dir > 0 ? 0 : Math.PI) : (car.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
      car.pool.place(car.idx, car.x, 0, car.z, yaw, car.scale, car.scale, car.scale);
      beams.place(car.li, car.x, 0, car.z, yaw, 1, 1, 1);
    }
  }

  // ---------------------------------------------------------------- elevated train
  function updateTrain(dt) {
    const p = G.player; if (!p) return;
    if (!train.on) {
      train.wait -= dt;
      if (train.wait > 0) return;
      const j = Math.round(p.z / BLOCK);
      let line = null;
      for (let d = 0; d <= 3 && line === null; d++) for (const s of [1, -1]) if (line === null && isTrain(j + d * s)) line = j + d * s;
      if (line === null) { train.wait = 3; return; }
      train.on = true; train.dir = Math.random() < 0.5 ? 1 : -1;
      train.z = line * BLOCK + (train.dir > 0 ? 1.9 : -1.9);
      train.x = p.x - train.dir * 150;
      for (let k = 0; k < 4; k++) train.idx[k] = trainCars.alloc();
    }
    train.x += train.dir * 24 * dt;
    for (let k = 0; k < 4; k++) if (train.idx[k] >= 0) trainCars.place(train.idx[k], train.x - train.dir * k * 18.6, TRAIN_Y + 1.3, train.z, 0, 1, 1, 1);
    if ((train.x - p.x) * train.dir > 220) { endTrain(); train.wait = 8 + Math.random() * 12; }
  }
  function endTrain() { for (let k = 0; k < 4; k++) { if (train.idx[k] >= 0) trainCars.release(train.idx[k]); train.idx[k] = -1; } train.on = false; }

  // ---------------------------------------------------------------- per frame
  const _sv = new THREE.Vector3(), _db = new THREE.Vector2();
  function updateCutout() {
    const p = G.player, u = uniforms.uCut.value;
    if (!p || !G.camera || !G.renderer) { u.z = 0; return; }
    G.renderer.getDrawingBufferSize(_db);
    // the scene renders into look.js's low-res target, so gl_FragCoord is in low-res pixels
    const tw = G.look?.lowW || _db.x, th = G.look?.lowH || _db.y;
    _sv.set(p.x, 3, p.z).applyMatrix4(G.camera.matrixWorldInverse);
    const depth = -_sv.z;
    _sv.set(p.x, 3, p.z).project(G.camera);
    u.x = (_sv.x * 0.5 + 0.5) * tw; u.y = (_sv.y * 0.5 + 0.5) * th;
    u.z = th * 0.13 * Math.max(1, (p.r || 2) / 2); u.w = depth - 3;
  }

  function wreckCarsNear(x, z, r) {
    for (const car of carList) if (car.alive && (car.x - x) ** 2 + (car.z - z) ** 2 < r * r) wreckCar(car, false);
  }
  const LM = createLandmarks({
    scene, mat: propMat, addRubble,
    damageCircle: (x, z, r, dmg, ox, oz) => damageCircle(x, z, r, dmg, ox, oz),
    damageSegment: (ax, az, bx, bz, w, dmg, cause) => damageSegment(ax, az, bx, bz, w, dmg, cause || 'blast', null),
    chunkLive: (c) => chunks.get(ckey(c.i, c.j)) === c,
    wreckCarsNear,
  });
  let dbgN = 0;

  const city = {
    get chunks() { return chunks; },
    get landmarks() { return LM.list; },
    get landmarkBuffs() { return LM.buffs; },
    terrainAt, speedFactor,
    landmarkAt: (i, j) => landmarkAt(i, j),
    // test hook: drop a landmark at (x, z) (clears standing buildings under it)
    debugSpawnLandmark(kind = 'tower', x = (G.player?.x || 0) + 30, z = G.player?.z || 0) {
      const c = chunkAt(x, z);
      if (!c) return null;
      for (const b of buildingsNear(x, z, 12)) {
        if (b.lm) continue;
        if (b.idx >= 0) { b.pool.release(b.idx); b.pool.attr('aBld', b.idx, 0, 0, 0, 0); }
        releaseAtt(b); b.idx = -1; b.state = 2;
      }
      return LM.spawn(c, kind, x, z, 12, 'dbg' + (dbgN++));
    },
    update(dt) {
      fxBudget = 10;
      uniforms.uTime.value += dt;
      stream(false);
      const p = G.player;
      if (p && !contactCalled && !p.dead) {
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
      updateTrain(dt);
      LM.update(dt);
      if (p) ground.position.set(Math.round(p.x), 0, Math.round(p.z));
      updateCutout();
      for (const pl of allPools) pl.commit();
    },
    resolveCircle, playerContact, blocksShot, damageCircle,
    damageSegment(ax, az, bx, bz, w, dmg) { damageSegment(ax, az, bx, bz, w, dmg, 'beam', null); },
    buildingsNear,
    kindAt: (i, j) => chunkKind(i, j), // debug / tests
    isTrain,
    reset(s) {
      seed = (s ?? ((G.rng ? G.rng.next() : Math.random()) * 1e6)) | 0;
      setGrid(seed);
      const gq = uniforms.uGrid.value;
      gq.set(((seed % 3) + 3) % 3, (((seed >> 2) % 3) + 3) % 3, 0, 0);
      for (const c of chunks.values()) freeChunk(c);
      LM.reset();
      if (wet.p && wet.on && isKraka(wet.p)) wet.p.stats?.removeSource?.('terrain:water');
      wet.p = null; wet.on = false;
      chunks.clear(); destroyed.clear(); falling.length = 0; hot.length = 0;
      endTrain(); train.wait = 3;
      for (const pl of allPools) { pl.clear(); pl.mesh.count = 0; }
      for (const pool of [...Object.values(bPools), viaducts, bridges]) pool.attrs.aBld.array.fill(0);
      for (const c of carList) { c.idx = c.li = -1; }
      initCars();
      centerI = centerJ = 1e9;
      stream(true);
      ground.position.set(0, 0, 0);
      for (const pl of allPools) { pl.dirty = true; pl.commit(); }
    },
    stats() {
      let standing = 0, total = 0;
      for (const c of chunks.values()) for (const b of c.buildings) { total++; if (b.state === 0) standing++; }
      return { calls: allPools.filter((p) => p.mesh.count > 0).length + 1 + LM.list.reduce((a, l) => a + (l.mesh ? (l.part ? 2 : 1) : 0), 0), landmarks: LM.list.map((l) => l.kind + ':' + l.state + ':' + Math.round(l.hp)).join(','), chunks: chunks.size, buildings: total, standing, falling: falling.length, destroyed: destroyed.size, cars: carList.filter((c) => c.alive).length, train: train.on };
    },
  };
  G.city = city;
  city.reset(1);
  return city;
}
