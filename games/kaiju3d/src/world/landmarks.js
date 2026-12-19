// Landmarks: one-off giant set pieces of Shinhama (all original designs). OWNER: city agent.
// Each occupies one whole block, is far tougher than any building (sustained attack: ~20-40 s
// mid-run), shows a world-space HP bar and crack stages (explosions, lean, smoke), and pays out
// big when it falls: a spray of XP gems, biomass, score and a unique effect.
//
// Kinds (id: effect when destroyed):
//   tower    KTV 8 broadcast tower: topples across several blocks crushing everything under it,
//            cuts the broadcast (event 'broadcastCut' (lm)) and drops a chest
//   wheel    giant Ferris wheel: the wheel breaks loose and ROLLS ~6 s down the city, flattening
//            enemies and buildings in its path
//   power    substation: chain of electrical explosions, then the kaiju is SUPERCHARGED for 20 s
//            (stats source 'landmark:power' {might +50%, cooldown -25%})
//   refinery LPG refinery: a spreading chain reaction of tank explosions (enemies + buildings)
//   cat      giant lucky cat: biomass shower and +25% luck for the rest of the run ('landmark:luck')
//   pagoda   five-storey pagoda: heal to full + 6 s blessing (stats source 'landmark:blessing', armor)
//   stadium  ballpark: 10 s fireworks barrage on nearby enemies
//
// Events emitted: 'landmarkDown' (lm), 'waveEvent' ('LANDMARK DESTROYED: NAME', {ja}),
//   'buildingDown' (rec, dir, 'landmark') (so score/combo/feats count it), 'broadcastCut' (lm),
//   'landmarkSpotted' (lm) once when the player first comes within ~45 m,
//   'landmarkBuff' (id, seconds) when a timed buff starts ('power' | 'blessing').
// lm objects: { id, kind, name, ja, x, z, hp, maxHp, state: 'up'|'dying'|'dead', rec, mesh }.
// Draw calls: one mesh per standing landmark (+1 for the wheel / cat paw), one for all HP bars.

import * as THREE from 'three';
import { G } from '../core/game.js';
import { hitCircle, hitLine } from '../core/combat.js';
import { yawOf } from '../core/math.js';
import { bx, cyl, paint, M } from './cityAssets.js';
import { lmSignPx, PR } from './cityAtlas.js';

const WIN = (k) => [PR.lmWin[0] + k * 16, PR.lmWin[1], 16, 16];
const R2 = Math.SQRT2;

// a box from (x0,0,z0) to (x1,y1,z1) (legs, struts)
function strut(x0, y0, z0, x1, y1, z1, w, s) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz);
  const g = bx(w, L, w, 0, 0, 0, s);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / L, dy / L, dz / L)));
  g.translate(x0, y0, z0);
  return g;
}
function ball(r, x, y, z, s, sx = 1, sy = 1, sz = 1) {
  const g = new THREE.SphereGeometry(r, 8, 6); g.scale(sx, sy, sz); g.translate(x, y, z);
  return paint(g, s);
}
const sq = (g) => { g.rotateY(Math.PI / 4); return g; }; // 4-sided cylinders -> axis-aligned squares
const plate = (k, w, x, y, z, yaw = 0) => { const g = bx(w, w / 4, 0.3, 0, 0, 0, { pz: lmSignPx(k), nz: lmSignPx(k), rest: 'black' }); g.rotateY(yaw); g.translate(x, y, z); return g; };

// ---------------------------------------------------------------- geometries (origin = base centre, front +z)
const GEO = {
  tower() {
    const P = [bx(13, 0.6, 13, 0, 0, 0, 'concrete')];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      P.push(strut(sx * 5.6, 0.5, sz * 5.6, sx * 2.5, 9, sz * 2.5, 1.1, 'lmRed'));
      P.push(strut(sx * 5.6, 0.5, sz * 5.6, sx * 2.5, 9, -sz * 2.5, 0.5, 'steelD'));
    }
    P.push(bx(6, 0.8, 6, 0, 4.5, 0, 'lmWhite'));
    for (let k = 0; k < 4; k++) { const y = 8 + k * 4.5, r0 = 3.9 - k * 0.5; P.push(sq(cyl(r0 - 0.5, r0, 4.5, 4, 0, y, 0, k % 2 ? 'lmWhite' : 'lmRed'))); }
    P.push(cyl(5.4, 5.4, 1.0, 8, 0, 13, 0, 'concreteD'), cyl(5.7, 5.7, 1.5, 8, 0, 14, 0, 'emCyan'), cyl(6.0, 5.7, 0.7, 8, 0, 15.5, 0, 'steel'));
    P.push(cyl(3.0, 3.0, 1.1, 8, 0, 22.5, 0, 'emWhite'), cyl(3.2, 3.0, 0.5, 8, 0, 23.6, 0, 'steel'));
    P.push(cyl(0.3, 0.7, 11, 6, 0, 26, 0, 'lmWhite'), cyl(0.75, 0.75, 1.0, 6, 0, 28.5, 0, 'lmRed'), cyl(0.55, 0.55, 1.0, 6, 0, 32, 0, 'lmRed'));
    P.push(bx(0.9, 0.9, 0.9, 0, 37, 0, 'emRed'), bx(0.7, 0.7, 0.7, 0, 31, 0.8, 'emRed'));
    P.push(plate(0, 8, 0, 14.4, 6.1), plate(7, 5, 0, 9.5, 3.0), plate(7, 4, 0, 20, 2.1));
    return { main: M(P), H: 38, fp: [6, 6], tint: 0xc8281e };
  },
  wheel() {
    const P = [bx(17, 0.8, 9, 0, 0, 0, 'concrete')];
    for (const z of [-2.4, 2.4]) {
      P.push(strut(-6.5, 0.8, z, 0, 12.5, z * 0.4, 1.0, 'lmWhite'), strut(6.5, 0.8, z, 0, 12.5, z * 0.4, 1.0, 'lmWhite'));
      P.push(bx(9, 0.5, 0.5, 0, 5.5, z * 0.8, 'steelD'));
    }
    P.push(cyl(0.9, 0.9, 6, 8, 0, -3, 0, 'steel').rotateX(Math.PI / 2).translate(0, 12.5, 0));
    P.push(bx(4.5, 3, 3, -4, 0.8, 2.5, { rest: 'boatBlue', pz: WIN(2) }), bx(5, 0.4, 3.6, -4, 3.8, 2.5, 'lmRed'));
    P.push(bx(0.3, 4.5, 0.3, 3.2, 0.8, 4.2, 'steelD'), bx(0.3, 4.5, 0.3, 8.8, 0.8, 4.2, 'steelD'), plate(1, 6.4, 6, 4.4, 4.3));
    // the wheel (origin at the axle, in the XY plane)
    const W = [], R = 10.5;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, L = (2 * Math.PI * R) / 16 * 1.04;
      for (const z of [-0.9, 0.9]) {
        const g = bx(L, 0.55, 0.55, 0, -0.27, 0, z > 0 ? (k % 2 ? 'emPink' : 'emCyan') : 'steel');
        g.rotateZ(a + Math.PI / 2); g.translate(Math.cos(a) * R, Math.sin(a) * R, z); W.push(g);
      }
      const gx = Math.cos(a + 0.2) * (R + 0.2), gy = Math.sin(a + 0.2) * (R + 0.2);
      W.push(bx(1.7, 1.7, 1.9, gx, gy - 0.85, 0, { rest: ['boatRed', 'boatBlue', 'gold', 'catWhite'][k % 4], pz: WIN(k % 4), nz: WIN(k % 4) }));
    }
    for (let k = 0; k < 8; k++) { const g = bx(0.35, 2 * R, 0.35, 0, -R, 0, k % 2 ? 'steel' : 'lmWhite'); g.rotateZ((k / 8) * Math.PI); W.push(g); }
    W.push(cyl(1.6, 1.6, 2.4, 8, 0, -1.2, 0, 'emWhite').rotateX(Math.PI / 2));
    return { main: M(P), part: M(W), partY: 12.5, R, H: 24, fp: [8.5, 4.6], tint: 0xe4e0d8 };
  },
  power() {
    const P = [bx(22, 0.3, 17, 0, 0, 0, 'concrete')];
    P.push(bx(8, 6, 6, -6, 0.3, -4.5, { rest: 'concreteL', pz: WIN(1), py: 'concreteD' }), plate(2, 7, -6, 4.6, -1.35));
    for (const x of [-6, 0, 6]) {
      P.push(bx(4, 4, 3, x, 0.3, 4.5, 'steelD'), bx(4.4, 3, 0.3, x, 0.6, 6.1, 'steel'), bx(4.1, 0.4, 3.1, x, 2.2, 4.5, 'emYellow'));
      for (let k = -1; k <= 1; k++) P.push(cyl(0.22, 0.3, 2.4, 6, x + k * 1.2, 4.3, 4.5, 'insulator'));
    }
    for (const x of [-9, 9]) {
      P.push(sq(cyl(0.4, 2.2, 18, 4, x, 0.3, -6, 'steel')));
      for (const [y, w] of [[12.5, 8], [16, 6]]) {
        P.push(bx(w, 0.45, 0.45, x, y, -6, 'steelD'));
        for (const s of [-1, 1]) P.push(cyl(0.18, 0.18, 1.4, 6, x + s * w * 0.42, y - 1.4, -6, 'insulator'));
      }
    }
    P.push(cyl(0.9, 1.2, 12, 8, 3, 0.3, -3, 'steelD'));
    for (const y of [3.5, 6, 8.5, 11]) P.push(cyl(2.3, 2.3, 0.45, 8, 3, y, -3, 'emCyan'));
    P.push(ball(1.5, 3, 13.4, -3, 'emBlue'));
    return { main: M(P), H: 18, fp: [10.5, 8], tint: 0x9aa0a8 };
  },
  refinery() {
    const P = [bx(23, 0.3, 23, 0, 0, 0, 'concrete')];
    for (const [x, z] of [[-6, 5.5], [-6, -5.5], [3.5, -6.5]]) {
      P.push(cyl(4, 4, 7, 8, x, 0.3, z, 'tankWhite', 'rust'), cyl(4.05, 4.05, 0.7, 8, x, 5, z, 'rust'));
      P.push(cyl(2.4, 4, 1.2, 8, x, 7.3, z, 'tankWhite'));
    }
    P.push(plate(3, 6.5, -6, 2.6, 9.6));
    for (const [x, z, h] of [[4, 4, 18], [7.5, 6.5, 14]]) {
      P.push(cyl(1.4, 1.4, h, 8, x, 0.3, z, 'steel'));
      for (let y = 6; y < h; y += 6) P.push(cyl(2.2, 2.2, 0.3, 8, x, y, z, 'rust'));
      P.push(bx(0.4, 0.4, 0.4, x, h + 0.3, z, 'emRed'));
    }
    P.push(cyl(0.6, 0.9, 21, 6, 9.5, 0.3, -9.5, 'rust'), bx(1.3, 3.2, 1.3, 9.5, 21.3, -9.5, 'emOrange'), bx(0.7, 1.6, 0.7, 9.5, 24.3, -9.5, 'emYellow'));
    P.push(bx(20, 0.6, 0.6, 0, 4.2, 0.2, 'pipe'), bx(0.6, 0.6, 18, 0.4, 3.4, 0, 'pipe'), bx(0.5, 0.5, 14, -1.2, 5.4, 0, 'emYellow'));
    for (const x of [-8, -2, 4]) P.push(bx(0.4, 4.2, 0.4, x, 0.3, 0.2, 'steelD'));
    return { main: M(P), H: 25, fp: [11, 11], tint: 0xd0d0cc };
  },
  cat() {
    const P = [bx(11, 3, 11, 0, 0, 0, { rest: 'catRed', py: 'gold' }), plate(4, 7.5, 0, 0.7, 5.55)];
    P.push(cyl(3.7, 4.7, 7, 8, 0, 3, 0, 'catWhite'));
    P.push(ball(1.4, -2.4, 6, 3.6, 'catWhite'), cyl(2, 2, 0.5, 8, 0, -0.25, 0, 'emGold').rotateX(Math.PI / 2).translate(-0.9, 6.6, 4.3));
    P.push(bx(1.6, 1.0, 0.3, -0.9, 6.1, 4.6, 'black'));
    P.push(cyl(4.0, 4.1, 1.0, 8, 0, 9.4, 0, 'catRed'), ball(0.9, 0, 9.4, 4.1, 'emGold'));
    P.push(ball(4.4, 0, 14.2, 0, 'catWhite', 1.15, 0.9, 1));
    for (const s of [-1, 1]) {
      const ear = cyl(0.05, 1.7, 3, 4, 0, 0, 0, 'catWhite'); ear.rotateZ(-s * 0.35); ear.translate(s * 3.0, 16.6, 0); P.push(ear);
      const inner = cyl(0.05, 1.0, 2, 4, 0, 0, 0, 'catPink'); inner.rotateZ(-s * 0.35); inner.translate(s * 3.0, 16.8, 0.7); P.push(inner);
      P.push(bx(1.4, 0.4, 0.3, s * 1.8, 14.8, 3.95, 'black'), bx(1.2, 0.5, 0.25, s * 2.8, 13.2, 3.7, 'catPink'));
      for (const d of [-0.35, 0.35]) { const w = bx(2.8, 0.14, 0.14, 0, 0, 0, 'black'); w.rotateZ(s * d); w.translate(s * 4.4, 13.3 + d, 3.2); P.push(w); }
    }
    P.push(bx(0.8, 0.5, 0.3, 0, 13.7, 4.25, 'catPink'), bx(1.4, 0.2, 0.2, 0, 13.0, 4.1, 'black'));
    P.push(strut(-2, 3.5, -3.6, -4.2, 6, -5.5, 1.2, 'catWhite'));
    // raised beckoning paw (origin at the shoulder)
    const A = [cyl(1.1, 1.35, 5.2, 8, 0, 0, 0, 'catWhite'), ball(1.6, 0, 5.8, 0, 'catWhite'), bx(1.3, 1.1, 0.3, 0, 5.3, 1.45, 'catPink')];
    return { main: M(P), part: M(A), partPos: [3.4, 9.6, 1.2], H: 20, fp: [5.5, 5.5], tint: 0xf2eee6 };
  },
  pagoda() {
    const P = [bx(12, 1.5, 12, 0, 0, 0, 'stone'), bx(4, 0.8, 3.5, 0, 0, 7.2, 'stoneD'), plate(5, 5.5, 0, 0.25, 6.05)];
    let y = 1.5;
    for (let k = 0; k < 5; k++) {
      const w = 6.8 - k * 0.6, h = 2.9 - k * 0.12;
      P.push(bx(w, h, w, 0, y, 0, { rest: 'pagoda', pz: WIN(1), nz: WIN(1), py: 'woodD' }));
      const rb = (w / 2 + 2.1) * R2;
      P.push(sq(cyl(rb * 0.45, rb, 1.2, 4, 0, y + h, 0, 'roofTeal')), sq(cyl(rb * 1.02, rb * 1.02, 0.25, 4, 0, y + h - 0.1, 0, 'black')));
      const c = w / 2 + 1.9;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.push(bx(0.45, 0.7, 0.45, sx * c, y + h - 0.85, sz * c, 'lampAmber'));
      y += h + 1.2;
    }
    P.push(cyl(0.25, 0.35, 6, 6, 0, y - 0.5, 0, 'gold'));
    for (let k = 0; k < 5; k++) P.push(cyl(0.9 - k * 0.08, 0.9 - k * 0.08, 0.22, 6, 0, y + 0.6 + k * 0.9, 0, 'gold'));
    P.push(ball(0.6, 0, y + 5.8, 0, 'emGold'));
    for (const x of [-4.8, 4.8]) P.push(bx(0.7, 1.6, 0.7, x, 1.5, 4.8, 'stoneD'), bx(0.6, 0.6, 0.6, x, 3.1, 4.8, 'lampAmber'));
    return { main: M(P), H: y + 6.5, fp: [6, 6], tint: 0xa8301c };
  },
  stadium() {
    const P = [], R = 11.5, N = 14;
    P.push(cyl(9, 9, 0.3, 10, 0, 0.05, 0, 'grass'));
    P.push(bx(3.2, 0.06, 3.2, 0, 0.36, 2, 'sandbox').rotateY(Math.PI / 4));
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, L = (2 * Math.PI * R) / N * 1.06;
      const w = bx(L, 7, 1.2, 0, 0, 0, { rest: 'concreteL', pz: WIN(k % 2 ? 0 : 2) });
      w.rotateY(-a - Math.PI / 2); w.translate(Math.cos(a) * R, 0, Math.sin(a) * R); P.push(w);
      const s = bx(L * 0.82, 0.5, 4.6, 0, 0, 0, k % 3 ? 'seat' : 'boatRed');
      s.rotateX(0.55); s.rotateY(-a - Math.PI / 2); s.translate(Math.cos(a) * (R - 2.6), 3.2, Math.sin(a) * (R - 2.6)); P.push(s);
    }
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4, x = Math.cos(a) * (R + 0.6), z = Math.sin(a) * (R + 0.6);
      P.push(bx(0.7, 19, 0.7, x, 0, z, 'steelD'));
      const l = bx(3.4, 2.2, 0.6, 0, 0, 0, 'emWhite'); l.rotateY(-a - Math.PI / 2); l.translate(x, 19, z); P.push(l);
    }
    P.push(bx(0.5, 8, 0.5, -4, 0, -R - 1.2, 'steelD'), bx(0.5, 8, 0.5, 4, 0, -R - 1.2, 'steelD'));
    P.push(bx(10, 2.5, 0.8, 0, 8, -R - 1.2, { pz: lmSignPx(6), rest: 'black' }), bx(10, 2, 0.8, 0, 10.5, -R - 1.2, { pz: WIN(3), rest: 'black' }));
    return { main: M(P), H: 21, fp: [12, 12], round: true, tint: 0xa8a6aa };
  },
};

export const LANDMARK_KINDS = {
  tower: { name: 'KTV 8 TOWER', ja: 'KTV8タワー', hp: 1.25 },
  wheel: { name: 'BIG WHEEL', ja: '大観覧車', hp: 1.0 },
  power: { name: 'SUBSTATION', ja: '新浜変電所', hp: 0.9 },
  refinery: { name: 'REFINERY', ja: '新浜石油コンビナート', hp: 1.1 },
  cat: { name: 'LUCKY CAT', ja: '招き猫', hp: 0.85 },
  pagoda: { name: 'PAGODA', ja: '五重塔', hp: 0.9 },
  stadium: { name: 'STADIUM', ja: '新浜スタジアム', hp: 1.2 },
};
export const LANDMARK_IDS = Object.keys(LANDMARK_KINDS);
const geoCache = {};
const geoOf = (k) => geoCache[k] || (geoCache[k] = GEO[k]());

// HP of a landmark created now: sustained attack mid-run (~20-40 s), grows with run time
export function landmarkHp(kind) {
  const t = G.run?.time || 0, lv = G.run?.level || 1;
  // measured mid-run building DPS: ~60/s at L10 (3 min), 130-300/s at L18 (7 min)
  return Math.round((400 + lv * lv * 17 + t * 2) * (LANDMARK_KINDS[kind]?.hp || 1));
}
const xpFor = (L) => Math.round(5 + (L - 1) * 4.5 + Math.pow(Math.max(0, L - 1), 2) * 0.12);

// ctx: { scene, mat, addRubble(c, x, z, len, wid, yaw, color, hgt), damageCircle(x,z,r,dmg,ox,oz),
//        damageSegment(ax,az,bx,bz,w,dmg,cause), chunkLive(c) -> bool, wreckCarsNear(x,z,r) }
export function createLandmarks(ctx) {
  const list = [];             // standing or dying landmarks
  const destroyed = new Set(); // ids gone for this run
  const hpLeft = new Map();    // id -> hp fraction when streamed out damaged
  const seqs = [];             // running death sequences / buffs
  const timers = { power: 0, bless: 0, player: null };
  const _q = new THREE.Quaternion(), _ax = new THREE.Vector3();

  // HP bars: back plate + fill, unlit, one instanced mesh for all
  const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), barMat, 32);
  bars.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bars.frustumCulled = false; bars.count = 0;
  bars.setColorAt(0, new THREE.Color(0)); bars.instanceColor.setUsage(THREE.DynamicDrawUsage);
  ctx.scene.add(bars);
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _qi = new THREE.Quaternion();

  function spawn(c, kind, x, z, maxHalf, id) {
    if (!GEO[kind]) return null;
    id = id || (c.i + ',' + c.j);
    const def = LANDMARK_KINDS[kind], g = geoOf(kind);
    const sc = Math.min(1, maxHalf / Math.max(g.fp[0], g.fp[1]));
    const mesh = new THREE.Mesh(g.main, ctx.mat);
    mesh.position.set(x, 0, z); mesh.scale.setScalar(sc);
    ctx.scene.add(mesh);
    let part = null;
    if (g.part) {
      part = new THREE.Mesh(g.part, ctx.mat);
      if (g.partY) part.position.set(0, g.partY, 0); else part.position.set(...g.partPos);
      mesh.add(part);
    }
    const maxHp = landmarkHp(kind);
    const hp = Math.max(1, Math.round(maxHp * (hpLeft.get(id) ?? 1)));
    const lm = {
      id, kind, name: def.name, ja: def.ja, x, z, hp, maxHp, state: 'up', chunk: c, mesh, part, sc,
      H: g.H * sc, hx: g.fp[0] * sc, hz: g.fp[1] * sc, stage: 0, lean: 0, leanX: Math.random() - 0.5, leanZ: Math.random() - 0.5,
      hitT: 0, showT: 0, spotted: false, fxT: 0, t: Math.random() * 10, bar: -1,
    };
    lm.stage = Math.floor((1 - hp / maxHp) * 4);
    lm.lean = lm.stage * 0.02;
    const rec = {
      id: 'lm:' + id, chunk: c, type: 'landmark', lm, x, z, hx: lm.hx, hz: lm.hz, rad: lm.hx, round: !!g.round, size: lm.hx * 2,
      height: Math.min(18, lm.H), h: Math.min(18, lm.H), hp, maxHp, color: g.tint, score: 2500, state: 0, flash: 0, lastFx: 0, face: 'S',
      pool: null, idx: -1, seed: 0.5, t: 0, att: [], glow: [], rest: null,
    };
    lm.rec = rec;
    c.buildings.push(rec);
    c.landmarks = c.landmarks || [];
    c.landmarks.push(lm);
    list.push(lm);
    return lm;
  }

  function removeMesh(lm) {
    if (lm.mesh) { ctx.scene.remove(lm.mesh); lm.mesh = null; lm.part = null; }
    const i = list.indexOf(lm); if (i >= 0) list.splice(i, 1);
  }
  // chunk streamed out: standing landmarks vanish (remembering damage); dying ones finish their show
  function free(c) {
    if (!c.landmarks) return;
    for (const lm of c.landmarks) {
      if (lm.state === 'up') { if (lm.hp < lm.maxHp) hpLeft.set(lm.id, lm.hp / lm.maxHp); removeMesh(lm); lm.state = 'gone'; }
      else if (lm.state === 'dead') removeMesh(lm);
      lm.chunk = null;
    }
    c.landmarks.length = 0;
  }

  // ---------------------------------------------------------------- damage
  function hit(lm, dmg, ox, oz, cause) {
    if (lm.state !== 'up' || !(dmg > 0)) return;
    lm.hp -= dmg; lm.rec.hp = lm.hp;
    lm.hitT = 0.12; lm.showT = 5;
    if (cause !== 'player' && lm.fxT <= 0) {
      lm.fxT = 0.09;
      const dx = ox - lm.x, dz = oz - lm.z, l = Math.hypot(dx, dz) || 1;
      const hx = lm.x + dx / l * Math.min(l, lm.hx), hz = lm.z + dz / l * Math.min(l, lm.hz);
      G.fx?.spark?.(hx, 1 + Math.random() * Math.min(10, lm.H * 0.4), hz, 4, 0xffc890);
      if (dmg > 20 && Math.random() < 0.4) G.fx?.debris?.(hx, 3, hz, 2, lm.rec.color);
    }
    const st = Math.floor((1 - Math.max(0, lm.hp) / lm.maxHp) * 4);
    while (lm.stage < Math.min(3, st)) { lm.stage++; crack(lm); }
    if (lm.hp <= 0) destroy(lm, ox, oz);
  }
  function crack(lm) {
    lm.lean += 0.022;
    const a = Math.random() * Math.PI * 2;
    const x = lm.x + Math.cos(a) * lm.hx * 0.6, z = lm.z + Math.sin(a) * lm.hz * 0.6;
    G.fx?.explode?.(x, z, 4 + lm.stage, 'player');
    G.fx?.debris?.(x, lm.H * 0.5, z, 10, lm.rec.color);
    G.fx?.dust?.(lm.x, lm.z, lm.hx);
    G.fx?.shake?.(0.18 * falloff(lm.x, lm.z));
    G.fx?.text?.(lm.x, Math.min(lm.H, 16), lm.z, ['', 'CRACKING', 'BUCKLING', 'FAILING'][lm.stage] || '', 0xffd400, 1.2);
    G.audio?.sfx?.('explosion', { size: 1.5 });
  }
  const falloff = (x, z) => { const p = G.player; return p ? Math.max(0.2, 1 - Math.hypot(p.x - x, p.z - z) / 90) : 1; };

  function destroy(lm, ox, oz) {
    lm.state = 'dying'; lm.hp = 0; lm.rec.hp = 0; lm.rec.state = 2;
    destroyed.add(lm.id); hpLeft.delete(lm.id);
    let dx = lm.x - ox, dz = lm.z - oz, l = Math.hypot(dx, dz);
    if (l < 0.5) { const a = Math.random() * Math.PI * 2; dx = Math.cos(a); dz = Math.sin(a); l = 1; }
    lm.dirX = dx / l; lm.dirZ = dz / l;
    // the camera looks north: never fall / roll up the screen (out of view); go sideways instead
    if (lm.dirZ < -0.35) { const sx = Math.sign(lm.dirX) || (Math.random() < 0.5 ? -1 : 1); lm.dirX = sx * 0.98; lm.dirZ = 0.2; }
    // payoff common to every landmark
    const r = G.run;
    if (r) r.landmarks = (r.landmarks || 0) + 1;
    const L = r?.level || 1;
    let xp = Math.round(3 * xpFor(L) + 20);
    const pk = G.pickups;
    if (pk?.drop) {
      while (xp > 0) {
        const v = xp >= 25 ? 25 : xp >= 5 ? 5 : 1; xp -= v;
        const a = Math.random() * Math.PI * 2, d = Math.random();
        pk.drop('xp', lm.x + Math.cos(a) * lm.hx * d, lm.z + Math.sin(a) * lm.hz * d, v, { burst: 8 + Math.random() * 10 });
      }
      for (let k = 0; k < 10; k++) pk.drop('gold', lm.x + (Math.random() - 0.5) * lm.hx * 2, lm.z + (Math.random() - 0.5) * lm.hz * 2, 2, { burst: 9 });
    }
    G.fx?.flash?.(0xfff4e0, 0.55, 2);
    G.fx?.slowmo?.(0.35, 0.7);
    G.fx?.shake?.(0.6 * falloff(lm.x, lm.z));
    G.fx?.explode?.(lm.x, lm.z, lm.hx * 1.2, 'player');
    G.fx?.ring?.(lm.x, lm.z, lm.hx * 3, 0xffd400, 0.6);
    G.fx?.text?.(lm.x, Math.min(lm.H, 18), lm.z, 'LANDMARK DOWN', 0xffd400, 1.6);
    G.events.emit('buildingDown', lm.rec, { x: lm.dirX, z: lm.dirZ }, 'landmark');
    G.events.emit('landmarkDown', lm);
    G.events.emit('waveEvent', 'LANDMARK DESTROYED: ' + lm.name, { ja: lm.ja + ' 崩壊' });
    const seq = SEQ[lm.kind] || SEQ.collapse;
    seqs.push({ lm, t: 0, run: seq, s: {} });
  }

  // ---------------------------------------------------------------- death sequences
  // each returns true when done; s = scratch state
  function sink(lm, k, dur = 1.6) { // shaking collapse into a dust cloud
    if (!lm.mesh) return;
    const e = Math.min(1, k / dur);
    lm.mesh.position.set(lm.x + (Math.random() - 0.5) * 0.6 * (1 - e), -lm.H * 0.75 * e * e, lm.z + (Math.random() - 0.5) * 0.6 * (1 - e));
    _ax.set(lm.dirZ, 0, -lm.dirX); _q.setFromAxisAngle(_ax, 0.25 * e);
    lm.mesh.quaternion.copy(_q);
  }
  function ruins(lm, n = 6) {
    const c = lm.chunk;
    if (c && ctx.chunkLive(c)) for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random(), d = Math.random() * 0.6;
      ctx.addRubble(c, lm.x + Math.cos(a) * lm.hx * d, lm.z + Math.sin(a) * lm.hz * d, lm.hx * (0.8 + Math.random() * 0.6), lm.hz * (0.5 + Math.random() * 0.4), Math.random() * 3, lm.rec.color, 1.4 + Math.random() * 1.2);
    }
    G.fx?.scorch?.(lm.x, lm.z, lm.hx);
  }
  function finish(lm) { lm.state = 'dead'; removeMesh(lm); if (lm.chunk) { const i = lm.chunk.landmarks?.indexOf(lm); if (i >= 0) lm.chunk.landmarks.splice(i, 1); } }
  function boom(x, z, r, dmg, bdmg, ox, oz) {
    G.fx?.explode?.(x, z, r * 0.8, 'player');
    if (G.enemies && G.player) hitCircle(x, z, r, dmg, { structures: false, knock: 2.5, noCrit: true, element: 'fire' });
    ctx.damageCircle(x, z, r, bdmg, ox ?? x, oz ?? z);
  }
  const collapse = (lm, s, t, dt) => {
    if (!s.d) { s.d = 1; s.dt = 0; }
    sink(lm, t);
    s.dt -= dt;
    if (s.dt <= 0 && t < 1.6) { s.dt = 0.18; G.fx?.dust?.(lm.x + (Math.random() - 0.5) * lm.hx * 2, lm.z + (Math.random() - 0.5) * lm.hz * 2, 4); G.fx?.debris?.(lm.x, lm.H * (0.6 - t * 0.3), lm.z, 4, lm.rec.color); }
    if (t >= 1.6) { ruins(lm); finish(lm); return true; }
    return false;
  };
  const SEQ = {
    collapse,
    tower(lm, s, t, dt) { // topples across several blocks
      const D = 2.2;
      const k = Math.min(1, t / D), ang = (Math.PI / 2) * k * k * k;
      if (lm.mesh) {
        _ax.set(lm.dirZ, 0, -lm.dirX); _q.setFromAxisAngle(_ax, ang);
        lm.mesh.quaternion.copy(_q);
        lm.mesh.position.set(lm.x, -k * 2, lm.z);
      }
      if (k >= 1 && !s.landed) {
        s.landed = 1;
        const ex = lm.x + lm.dirX * lm.H, ez = lm.z + lm.dirZ * lm.H;
        if (G.enemies && G.player) hitLine(lm.x, lm.z, ex, ez, 6, 400, { structures: false, knock: 3, noCrit: true, crush: true, ox: lm.x, oz: lm.z });
        ctx.damageSegment(lm.x, lm.z, ex, ez, 6, 3000, 'domino');
        ctx.wreckCarsNear?.((lm.x + ex) / 2, (lm.z + ez) / 2, lm.H / 2);
        for (let q = 0; q <= 6; q++) { const x = lm.x + (ex - lm.x) * q / 6, z = lm.z + (ez - lm.z) * q / 6; G.fx?.explode?.(x, z, 4, 'player'); G.fx?.dust?.(x, z, 6); }
        G.fx?.shake?.(0.9 * falloff(lm.x, lm.z));
        G.fx?.flash?.(0xffffff, 0.35, 3);
        G.pickups?.drop?.('chest', lm.x + lm.dirX * 6, lm.z + lm.dirZ * 6, 1);
        G.events.emit('broadcastCut', lm);
        const c = lm.chunk;
        if (c && ctx.chunkLive(c)) for (let q = 0; q < 5; q++) ctx.addRubble(c, lm.x + lm.dirX * lm.H * (q + 0.5) / 5, lm.z + lm.dirZ * lm.H * (q + 0.5) / 5, lm.H / 5 * 1.1, 6, yawOf(lm.dirX, lm.dirZ), q % 2 ? 0xe4e0d8 : 0xc8281e, 1.8);
        finish(lm);
        return true;
      }
      return false;
    },
    wheel(lm, s, t, dt) { // the wheel breaks loose and rolls
      if (!s.init) {
        s.init = 1;
        // roll along the street axis closest to the blow direction
        if (Math.abs(lm.dirX) > 0.3 || lm.dirZ < 0) { s.dx = Math.sign(lm.dirX) || 1; s.dz = 0; } else { s.dx = 0; s.dz = 1; }
        s.R = 10.5 * lm.sc + 0.9; s.x = lm.x; s.z = lm.z; s.y = 12.5 * lm.sc; s.ang = 0; s.tick = 0; s.dust = 0;
        const w = lm.part;
        if (w && lm.mesh) {
          lm.mesh.remove(w); ctx.scene.add(w); w.scale.setScalar(lm.sc);
          w.rotation.order = 'YXZ';
          s.wheel = w;
        }
        s.base = lm.mesh; lm.mesh = null; lm.part = null;
        if (s.base) ctx.scene.add(s.base);
      }
      const ROLL = 6.2, sp = 15;
      // base crumbles
      if (s.base) {
        const e = Math.min(1, t / 1.4);
        s.base.position.set(lm.x + (Math.random() - 0.5) * 0.4, -6 * e * e, lm.z);
        if (e >= 1) { ctx.scene.remove(s.base); s.base = null; ruins(lm, 4); }
      }
      const w = s.wheel;
      if (t < 0.5) { s.y = Math.max(s.R, s.y - dt * 12); }
      else if (t < 0.5 + ROLL) {
        s.y = s.R;
        const v = sp * Math.min(1, (t - 0.5) * 1.5);
        s.x += s.dx * v * dt; s.z += s.dz * v * dt; s.ang += v * dt / s.R;
        s.tick -= dt; s.dust -= dt;
        if (s.tick <= 0) {
          s.tick = 0.1;
          if (G.enemies && G.player) hitCircle(s.x + s.dx * 3, s.z + s.dz * 3, s.R * 0.6, 150, { structures: false, knock: 4, noCrit: true, crush: true, kx: s.dx, kz: s.dz });
          ctx.damageCircle(s.x + s.dx * 4, s.z + s.dz * 4, s.R * 0.6, 1500, s.x - s.dx * 6, s.z - s.dz * 6);
          ctx.wreckCarsNear?.(s.x, s.z, s.R * 0.7);
        }
        if (s.dust <= 0) { s.dust = 0.12; G.fx?.dust?.(s.x - s.dx * 2, s.z - s.dz * 2, 3); G.fx?.spark?.(s.x, 0.5, s.z, 4, 0xffd080); G.fx?.shake?.(0.05 * falloff(s.x, s.z)); }
      } else {
        const e = Math.min(1, (t - 0.5 - ROLL) / 0.8);
        if (e >= 1 && !s.done) {
          s.done = 1;
          for (let q = 0; q < 4; q++) boom(s.x + (Math.random() - 0.5) * 10, s.z + (Math.random() - 0.5) * 10, 9, 120, 600);
          G.fx?.shake?.(0.5 * falloff(s.x, s.z));
          if (w) ctx.scene.remove(w);
          s.wheel = null;
        }
        if (w && !s.done) { w.position.y = s.R * (1 - e) + 0.6 * e; w.rotation.set(0, yawOf(s.dx, s.dz), -s.ang, 'YXZ'); _ax.set(s.dx, 0, s.dz); w.rotateOnWorldAxis(_ax, e * Math.PI / 2); }
        if (s.done && !s.base) { finish(lm); return true; }
        return false;
      }
      if (w) { w.position.set(s.x, s.y, s.z); w.rotation.set(0, yawOf(s.dx, s.dz), -s.ang, 'YXZ'); }
      return false;
    },
    power(lm, s, t, dt) {
      if (!s.n) { s.n = 0; s.next = 0; }
      s.next -= dt;
      if (s.n < 10 && s.next <= 0) {
        s.n++; s.next = 0.2;
        const x = lm.x + (Math.random() - 0.5) * lm.hx * 2, z = lm.z + (Math.random() - 0.5) * lm.hz * 2;
        boom(x, z, 7, 70, 300);
        G.fx?.glow?.(x, 6, z, 9, 0x2ee6ff, 0.3);
        G.fx?.spark?.(x, 8, z, 10, 0x9fe8ff);
      }
      sink(lm, Math.max(0, t - 0.6));
      if (t > 2.2 && !s.charged) {
        s.charged = 1;
        const p = G.player;
        if (p && !p.dead) {
          G.fx?.beam?.(lm.x, 12, lm.z, p.x, 4, p.z, 0x6ae8ff, 1.6, 0.5);
          p.stats?.addSource?.('landmark:power', { might: 0.5, cooldown: -0.25 });
          timers.power = 20; timers.player = p;
          G.fx?.text?.(p.x, 9, p.z, 'SUPERCHARGED!', 0x6ae8ff, 1.5);
          G.fx?.ring?.(p.x, p.z, 14, 0x2ee6ff, 0.5);
          G.events.emit('landmarkBuff', 'power', 20);
        }
      }
      if (t > 2.3) { ruins(lm); finish(lm); return true; }
      return false;
    },
    refinery(lm, s, t, dt) { // spreading chain reaction
      if (!s.list) {
        s.list = [];
        for (let k = 0; k < 18; k++) {
          const a = Math.random() * Math.PI * 2, d = 2 + k * 1.7;
          s.list.push({ t: 0.1 + k * 0.17 + Math.random() * 0.1, x: lm.x + Math.cos(a) * d, z: lm.z + Math.sin(a) * d });
        }
      }
      for (const e of s.list) if (!e.done && t >= e.t) {
        e.done = 1;
        boom(e.x, e.z, 9, 110, 700, lm.x, lm.z);
        G.fx?.scorch?.(e.x, e.z, 4);
        G.fx?.shake?.(0.22 * falloff(e.x, e.z));
      }
      sink(lm, t, 1.2);
      if (t > 3.4) { ruins(lm); finish(lm); return true; }
      return false;
    },
    cat(lm, s, t, dt) { // biomass shower + permanent luck
      if (!s.n) {
        s.n = 1;
        const p = G.player;
        if (p?.stats?.stack) { p.stats.stack('landmark:luck', { luck: 0.25 }); G.fx?.text?.(p.x, 9, p.z, 'LUCK UP!', 0xffd040, 1.5); }
        s.k = 0;
      }
      if (s.k < 45 && t > s.k * 0.03) {
        s.k++;
        G.pickups?.drop?.('gold', lm.x + (Math.random() - 0.5) * 6, lm.z + (Math.random() - 0.5) * 6, 2, { burst: 8 + Math.random() * 12 });
        if (s.k % 6 === 0) G.fx?.glow?.(lm.x, 10, lm.z, 8, 0xffd040, 0.25);
      }
      return collapse(lm, s, t, dt);
    },
    pagoda(lm, s, t, dt) { // heal + blessing
      if (!s.n) {
        s.n = 1;
        const p = G.player;
        if (p && !p.dead) {
          p.heal(p.stats.maxHp);
          p.stats.addSource('landmark:blessing', { armor: 400 });
          timers.bless = 6; timers.player = p;
          G.fx?.text?.(p.x, 9, p.z, 'BLESSED', 0xffe060, 1.5);
          G.fx?.ring?.(p.x, p.z, 12, 0xffe060, 0.7);
          G.events.emit('landmarkBuff', 'blessing', 6);
        }
      }
      return collapse(lm, s, t, dt);
    },
    stadium(lm, s, t, dt) { // fireworks barrage
      if (s.next === undefined) s.next = 0.3;
      s.next -= dt;
      const p = G.player;
      if (t < 10 && s.next <= 0 && p) {
        s.next = 0.16;
        const near = G.enemies?.within?.(p.x, p.z, 38) || [];
        let tx, tz;
        if (near.length) { const e = near[(Math.random() * near.length) | 0]; tx = e.x; tz = e.z; }
        else { const a = Math.random() * Math.PI * 2, d = 8 + Math.random() * 22; tx = p.x + Math.cos(a) * d; tz = p.z + Math.sin(a) * d; }
        const col = [0xff2e88, 0x2ee6ff, 0xffd400, 0x6aff5a, 0xffffff][(Math.random() * 5) | 0];
        G.fx?.beam?.(lm.x, 3, lm.z, tx, 16, tz, col, 0.5, 0.12);
        G.fx?.glow?.(tx, 14, tz, 7, col, 0.35);
        G.fx?.spark?.(tx, 13, tz, 14, col);
        G.fx?.ring?.(tx, tz, 4.5, col, 0.25);
        if (G.enemies && G.player) hitCircle(tx, tz, 4.5, 55, { structures: false, noCrit: true, knock: 1.5, element: 'fire' });
      }
      if (lm.mesh) collapse(lm, s, t, dt);
      return t >= 10;
    },
  };

  // ---------------------------------------------------------------- per frame
  function update(dt) {
    const p = G.player;
    let nb = 0;
    for (const lm of list) {
      lm.t += dt;
      if (lm.state !== 'up' || !lm.mesh) continue;
      lm.fxT -= dt; lm.hitT -= dt; lm.showT -= dt;
      // stepped (12 fps) jolt on hits, lean from crack stages
      const j = lm.hitT > 0 ? 0.25 : 0;
      const st = Math.floor(lm.t * 12) / 12;
      lm.mesh.position.set(lm.x + (j ? Math.sin(st * 97) * j : 0), 0, lm.z + (j ? Math.cos(st * 89) * j : 0));
      if (lm.lean > 0) { lm.mesh.rotation.set(lm.leanZ * lm.lean, 0, -lm.leanX * lm.lean); }
      if (lm.part) {
        if (lm.kind === 'wheel') lm.part.rotation.z = -st * 0.12;
        else if (lm.kind === 'cat') lm.part.rotation.z = -0.15 - Math.abs(Math.sin(st * 2.6)) * 0.5;
      }
      if (lm.stage >= 2 && Math.random() < dt * 3) G.fx?.puff?.(lm.x + (Math.random() - 0.5) * lm.hx, lm.H * (0.3 + Math.random() * 0.4), lm.z + (Math.random() - 0.5) * lm.hz, 3, 0x3a3440, 2);
      const d = p ? Math.hypot(p.x - lm.x, p.z - lm.z) : 1e9;
      if (!lm.spotted && d < 45) { lm.spotted = true; G.events.emit('landmarkSpotted', lm); }
      // HP bar: over the front of the block, while near or recently hit
      if ((d < 60 || lm.showT > 0) && nb < 15) {
        const f = Math.max(0, lm.hp / lm.maxHp), W = 14, y = 5.5, z = lm.z + lm.hz + 1.5;
        _qi.identity();
        _m.compose(_p.set(lm.x, y, z), _qi, _s.set(W + 0.8, 1.5, 0.3)); bars.setMatrixAt(nb, _m); bars.setColorAt(nb, _c.set(0x0c0a14)); nb++;
        _m.compose(_p.set(lm.x - W / 2 + (W * f) / 2, y, z + 0.2), _qi, _s.set(Math.max(0.01, W * f), 0.9, 0.3)); bars.setMatrixAt(nb, _m);
        bars.setColorAt(nb, _c.set(lm.hitT > 0 ? 0xffffff : f < 0.3 ? 0xe01b24 : 0xffd400)); nb++;
      }
    }
    bars.count = nb;
    bars.instanceMatrix.needsUpdate = true;
    if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
    for (let i = seqs.length - 1; i >= 0; i--) {
      const q = seqs[i];
      q.t += dt;
      if (q.run(q.lm, q.s, q.t, dt)) seqs.splice(i, 1);
    }
    // timed buffs
    const tp = timers.player;
    if (timers.power > 0) {
      timers.power -= dt;
      if (tp === p && p && !p.dead && Math.random() < dt * 6) G.fx?.spark?.(p.x + (Math.random() - 0.5) * 4, 2 + Math.random() * 5, p.z + (Math.random() - 0.5) * 4, 3, 0x6ae8ff);
      if (timers.power <= 0) tp?.stats?.removeSource?.('landmark:power');
    }
    if (timers.bless > 0) {
      timers.bless -= dt;
      if (tp === p && p && Math.random() < dt * 5) G.fx?.glow?.(p.x, 3, p.z, 6, 0xffe060, 0.2);
      if (timers.bless <= 0) tp?.stats?.removeSource?.('landmark:blessing');
    }
  }

  function reset() {
    for (const q of seqs) { if (q.s.wheel) ctx.scene.remove(q.s.wheel); if (q.s.base) ctx.scene.remove(q.s.base); }
    seqs.length = 0;
    for (const lm of list.slice()) removeMesh(lm);
    list.length = 0; destroyed.clear(); hpLeft.clear();
    const tp = timers.player;
    if (tp) { tp.stats?.removeSource?.('landmark:power'); tp.stats?.removeSource?.('landmark:blessing'); }
    timers.power = timers.bless = 0; timers.player = null;
    bars.count = 0;
  }

  return { list, spawn, free, hit, update, reset, isDestroyed: (id) => destroyed.has(id), destroy, get buffs() { return { power: Math.max(0, timers.power), blessing: Math.max(0, timers.bless) }; } };
}
