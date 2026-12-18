// Shared toolkit for military units and bosses. OWNER: enemies & bosses agent.
//
// - Geometry: build(partList) merges many primitives into ONE vertex-coloured
//   BufferGeometry (with a per-vertex "glow" channel) so a whole unit draws in
//   one instanced draw call. unitMaterial() / bossMaterial() understand glow.
// - Hazards: telegraphed attacks that resolve later (strike, lineStrike,
//   ringWave, sweep, mines, later(fn)). kit.update(dt) is driven by the
//   director every play frame; kit.reset() on new runs.
// - Shots: aimed(), lob() wrappers over G.shots.fire with enemy looks.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G } from '../../../core/game.js';
import { hurtPlayer } from '../../../core/combat.js';
import { segDist } from '../../../core/math.js';
import { InstancedModel } from '../../../core/instancing.js';
import { registerLook } from '../../../entities/shots.js';

// ---------------------------------------------------------------- geometry
const GEO_CACHE = {};
export const geo = {
  box: (w, h, d) => GEO_CACHE[`b${w},${h},${d}`] || (GEO_CACHE[`b${w},${h},${d}`] = new THREE.BoxGeometry(w, h, d)),
  cyl: (rt, rb, h, s = 8) => GEO_CACHE[`c${rt},${rb},${h},${s}`] || (GEO_CACHE[`c${rt},${rb},${h},${s}`] = new THREE.CylinderGeometry(rt, rb, h, s)),
  sph: (r, w = 8, h = 6) => GEO_CACHE[`s${r},${w},${h}`] || (GEO_CACHE[`s${r},${w},${h}`] = new THREE.SphereGeometry(r, w, h)),
  cone: (r, h, s = 8) => GEO_CACHE[`k${r},${h},${s}`] || (GEO_CACHE[`k${r},${h},${s}`] = new THREE.ConeGeometry(r, h, s)),
  ico: (r, d = 0) => GEO_CACHE[`i${r},${d}`] || (GEO_CACHE[`i${r},${d}`] = new THREE.IcosahedronGeometry(r, d)),
  oct: (r) => GEO_CACHE[`o${r}`] || (GEO_CACHE[`o${r}`] = new THREE.OctahedronGeometry(r, 0)),
  tor: (r, t, rs = 6, ts = 12) => GEO_CACHE[`t${r},${t},${rs},${ts}`] || (GEO_CACHE[`t${r},${t},${rs},${ts}`] = new THREE.TorusGeometry(r, t, rs, ts)),
};

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _eu = new THREE.Euler();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _col = new THREE.Color();

// part: [geometry, color, pos?, rot?, scale?, glow?]  (glow 0..2: emissive strength)
export function build(parts) {
  const list = parts.filter(Boolean).map(([g, c, p, r, s, glow]) => {
    const out = (g.index ? g.toNonIndexed() : g.clone());
    for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal') out.deleteAttribute(k);
    _m4.compose(_v1.set(...(p || [0, 0, 0])), _q.setFromEuler(_eu.set(...(r || [0, 0, 0]))),
      _v2.set(...(typeof s === 'number' ? [s, s, s] : (s || [1, 1, 1]))));
    out.applyMatrix4(_m4);
    const n = out.attributes.position.count;
    const col = new Float32Array(n * 3), gl = new Float32Array(n);
    _col.set(c);
    for (let i = 0; i < n; i++) { col[i * 3] = _col.r; col[i * 3 + 1] = _col.g; col[i * 3 + 2] = _col.b; gl[i] = glow || 0; }
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setAttribute('glow', new THREE.BufferAttribute(gl, 1));
    return out;
  });
  const m = mergeGeometries(list);
  for (const g of list) g.dispose();
  m.computeBoundingSphere();
  return m;
}

function glowPatch(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vGlow;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;');
}
export function makeGlowMaterial(opts = {}) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true, emissive: 0x000000, ...opts });
  m.onBeforeCompile = glowPatch;
  return m;
}
let _unitMat = null;
export const unitMaterial = () => _unitMat || (_unitMat = makeGlowMaterial());
// bosses get their own material (hit flash edits emissive per boss)
export const bossMaterial = (opts) => makeGlowMaterial(opts);
// mesh from parts with a material
export function mesh(parts, mat, pos, parent) {
  const m = new THREE.Mesh(Array.isArray(parts) ? build(parts) : parts, mat);
  if (pos) m.position.set(...pos);
  if (parent) parent.add(m);
  return m;
}

// ---------------------------------------------------------------- palette
export const C = {
  olive: 0x6b7d45, oliveD: 0x3f4a2a, khaki: 0xa89668, sand: 0xc2a36b, steel: 0x7d8796, steelD: 0x464d58,
  navy: 0x3b4a6b, black: 0x1d2026, skin: 0xd9a77c, white: 0xe8e8e0, red: 0xd03a2a, orange: 0xff7a20,
  glowR: 0xff3a20, glowA: 0xffb030, glowC: 0x40e0ff, glowG: 0x60ff70, glowP: 0xd060ff, hazard: 0xe8c020,
};

// ---------------------------------------------------------------- shot looks
const bulletMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
registerLook('ebullet', [{ geo: new THREE.BoxGeometry(0.8, 0.22, 0.22), material: bulletMat, color: 0xff6a3a }], 500);
registerLook('erocket', [
  { geo: build([[geo.cyl(0.16, 0.16, 1.1, 6), C.steel, [0, 0, 0], [0, 0, Math.PI / 2]], [geo.cone(0.18, 0.4, 6), C.red, [0.72, 0, 0], [0, 0, -Math.PI / 2]], [geo.cone(0.2, 0.6, 6), C.glowA, [-0.8, 0, 0], [0, 0, Math.PI / 2], 1, 2]]), material: unitMaterial(), color: 0xffffff },
], 120);
registerLook('eshell', [{ geo: new THREE.SphereGeometry(0.42, 6, 4), material: bulletMat, color: 0xffa040 }], 200);
registerLook('eflame', [{ geo: new THREE.IcosahedronGeometry(0.55, 0), material: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }), color: 0xff8a20 }], 300);
registerLook('eplasma', [{ geo: new THREE.IcosahedronGeometry(0.6, 0), material: bulletMat, color: 0xff40c0 }], 300);
registerLook('erail', [{ geo: new THREE.BoxGeometry(2.4, 0.3, 0.3), material: bulletMat, color: 0x80f0ff }], 60);

// ---------------------------------------------------------------- scaling
export const dmg = (x) => x * (G.director?.dmgScale?.() || 1);
export const P = () => G.player;
export function distP(e) { const p = G.player; return p ? Math.hypot(p.x - e.x, p.z - e.z) : 999; }
export function dirP(e) { const p = G.player; const dx = p.x - e.x, dz = p.z - e.z, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l, l]; }
export function face(e, dx, dz) { e.data.faceX = dx; e.data.faceZ = dz; }
export function unface(e) { e.data.faceX = undefined; e.data.faceZ = undefined; }

// ---------------------------------------------------------------- shots
// aimed straight shot from entity e toward (tx,tz)
export function aimed(e, tx, tz, o = {}) {
  const dx = tx - e.x, dz = tz - e.z, l = Math.hypot(dx, dz) || 1, sp = o.speed || 16;
  const spread = o.spread || 0, a = Math.atan2(dz, dx) + (spread ? (G.rng.next() - 0.5) * spread : 0) + (o.angle || 0);
  const off = o.off ?? e.r;
  return G.shots.fire({
    team: 'enemy', x: e.x + Math.cos(a) * off, z: e.z + Math.sin(a) * off, y: o.y ?? (e.air ? e.y : 1.3),
    vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, r: o.r || 0.45, damage: dmg(o.damage || 3), life: o.life || 3,
    look: o.look || 'ebullet', scale: o.scale || 1, blocked: o.blocked ?? !e.air, homing: o.homing || 0,
    explode: o.explode ? { r: o.explode.r, damage: dmg(o.explode.damage), structures: o.explode.structures } : undefined,
  });
}
// lobbed shell that lands at (tx,tz) after T seconds, with a filling telegraph circle there
export function lob(x, z, tx, tz, T, r, damage, o = {}) {
  const g = 30, y0 = o.y ?? 2.5;
  if (!o.noTele) G.fx?.telegraph?.(tx, tz, r, T, o.color ?? 0xff3020);
  return G.shots.fire({
    team: 'enemy', x, z, y: y0, vx: (tx - x) / T, vz: (tz - z) / T, vy: (g * T * T / 2 - y0) / T, gravity: g,
    r: 0.5, damage: 0, life: T + 0.5, look: o.look || 'eshell', scale: o.scale || 1, blocked: false,
    explode: { r, damage: dmg(damage), structures: o.structures },
  });
}

// ---------------------------------------------------------------- hazards
const hz = []; // active hazards
let mineModel = null;
const mineParts = () => [{ geo: build([[geo.cyl(0.6, 0.7, 0.3, 8), C.steelD], [geo.sph(0.22, 6, 4), C.glowR, [0, 0.25, 0], 0, 1, 2]]), material: unitMaterial(), color: 0xffffff }];

function push(h) { hz.push(h); return h; }
export function later(delay, fn) { return push({ type: 'fn', t: delay, fn }); }

// circle that explodes after delay (telegraphed)
export function strike(x, z, r, damage, delay, o = {}) {
  if (!o.noTele) G.fx?.telegraph?.(x, z, r, delay, o.color ?? 0xff3020);
  return push({ type: 'circle', t: delay, x, z, r, damage: dmg(damage), o });
}
// line that fires after delay (telegraphed)
export function lineStrike(ax, az, bx, bz, w, damage, delay, o = {}) {
  if (!o.noTele) G.fx?.telegraphLine?.(ax, az, bx, bz, w, delay, o.color ?? 0xff3020);
  return push({ type: 'line', t: delay, ax, az, bx, bz, w, damage: dmg(damage), o });
}
// expanding shockwave ring from (x,z) to maxR at speed; hits once when the front passes
export function ringWave(x, z, maxR, speed, damage, o = {}) {
  G.fx?.ring?.(x, z, maxR, o.color ?? 0xff8040, maxR / speed);
  return push({ type: 'ring', t: maxR / speed, x, z, r: 0, maxR, speed, w: o.w || 1.4, damage: dmg(damage), hit: false, o });
}
// rotating beam anchored on an entity (or fixed point): angle a0 -> a1 over dur
export function sweep(src, a0, a1, len, w, damage, dur, o = {}) {
  return push({ type: 'sweep', t: dur, dur, src, a0, a1, len, w, damage: dmg(damage), fxT: 0, o });
}
// beam between two live entities for dur seconds (twin bosses)
export function tether(a, b, w, damage, dur, color = 0xff40c0) {
  return push({ type: 'tether', t: dur, a, b, w, damage: dmg(damage), fxT: 0, color });
}
// proximity mine at (x,z), arms after armT
export function mine(x, z, damage, armT = 0.8, life = 22) {
  if (!mineModel) mineModel = new InstancedModel(G.scene, mineParts(), 60);
  const idx = mineModel.alloc();
  if (idx < 0) return null;
  mineModel.set(idx, x, 0.15, z, 0, 1);
  return push({ type: 'mine', t: life, x, z, damage: dmg(damage), arm: armT, fuse: -1, idx });
}

export function inCircle(x, z, r) { const p = G.player; return p && !p.dead && Math.hypot(p.x - x, p.z - z) < r + p.r * 0.6; }

export function update(dt) {
  const p = G.player;
  for (let i = hz.length - 1; i >= 0; i--) {
    const h = hz[i];
    h.t -= dt;
    let done = h.t <= 0;
    switch (h.type) {
      case 'fn': if (done) h.fn(); break;
      case 'circle':
        if (done) {
          if (inCircle(h.x, h.z, h.r)) hurtPlayer(h.damage, h);
          if (!h.o.quiet) G.fx?.explode?.(h.x, h.z, h.r, 'enemy');
          if (h.o.structures !== false) G.city?.damageCircle?.(h.x, h.z, h.r * 0.8, h.damage * 2, h.x, h.z);
          h.o.onEnd?.(h);
        }
        break;
      case 'line':
        if (done) {
          if (p && !p.dead && segDist(p.x, p.z, h.ax, h.az, h.bx, h.bz) < h.w + p.r * 0.6) hurtPlayer(h.damage, h);
          G.fx?.beam?.(h.ax, h.o.y ?? 2, h.az, h.bx, h.o.y ?? 2, h.bz, h.o.beamColor ?? 0xff5040, h.w * 2, 0.35);
          if (h.o.structures !== false) G.city?.damageSegment?.(h.ax, h.az, h.bx, h.bz, h.w, h.damage * 3);
          h.o.onEnd?.(h);
        }
        break;
      case 'ring': {
        h.r = Math.min(h.maxR, h.r + h.speed * dt);
        if (!h.hit && p && !p.dead) {
          const d = Math.hypot(p.x - h.x, p.z - h.z);
          if (Math.abs(d - h.r) < h.w + p.r * 0.5) { h.hit = true; hurtPlayer(h.damage, h); }
        }
        break;
      }
      case 'sweep': {
        const s = h.src;
        if (s && s.dead) { done = true; break; }
        const k = 1 - Math.max(0, h.t) / h.dur, a = h.a0 + (h.a1 - h.a0) * k;
        const ox = s ? s.x + (h.o.ox || 0) : h.o.x, oz = s ? s.z + (h.o.oz || 0) : h.o.z;
        const bx = ox + Math.cos(a) * h.len, bz = oz + Math.sin(a) * h.len;
        h.fxT -= dt;
        if (h.fxT <= 0) {
          h.fxT = 0.05;
          G.fx?.beam?.(ox, h.o.y ?? 4, oz, bx, 0.5, bz, h.o.color ?? 0xff3060, h.w * 2, 0.08);
          G.city?.damageSegment?.(ox, oz, bx, bz, h.w, h.damage);
        }
        if (p && !p.dead && segDist(p.x, p.z, ox, oz, bx, bz) < h.w + p.r * 0.5) hurtPlayer(h.damage, h);
        break;
      }
      case 'tether': {
        const a = h.a, b = h.b;
        if (a.dead || b.dead) { done = true; break; }
        h.fxT -= dt;
        if (h.fxT <= 0) { h.fxT = 0.05; G.fx?.beam?.(a.x, 3, a.z, b.x, 3, b.z, h.color, h.w * 2, 0.08); }
        if (p && !p.dead && segDist(p.x, p.z, a.x, a.z, b.x, b.z) < h.w + p.r * 0.5) hurtPlayer(h.damage, h);
        break;
      }
      case 'mine': {
        if (h.arm > 0) { h.arm -= dt; break; }
        if (h.fuse < 0 && (inCircle(h.x, h.z, 2) || done)) { h.fuse = 0.4; h.t = Math.max(h.t, 0.5); done = false; }
        if (h.fuse >= 0) {
          h.fuse -= dt;
          mineModel.flash(h.idx, Math.sin(h.fuse * 60) > 0 ? 1 : 0);
          if (h.fuse <= 0) {
            if (inCircle(h.x, h.z, 2.6)) hurtPlayer(h.damage, h);
            G.fx?.explode?.(h.x, h.z, 2.6, 'enemy');
            done = true;
          } else done = false;
        }
        if (done) mineModel.free(h.idx);
        break;
      }
    }
    if (done) { hz.splice(i, 1); }
  }
  mineModel?.commit();
}
export function reset() {
  for (const h of hz) if (h.type === 'mine') mineModel.free(h.idx);
  hz.length = 0;
  mineModel?.commit();
}
export const hazardCount = () => hz.length;

// ---------------------------------------------------------------- boss helpers
// dramatic multi-explosion death; drops a chest unless o.noChest
export function bossDeath(e, o = {}) {
  const x = e.x, z = e.z, R = o.r || e.r * 1.5;
  G.fx?.flash?.(0xffffff, 0.6);
  G.fx?.shake?.(0.8);
  G.fx?.hitstop?.(0.12);
  G.fx?.slowmo?.(0.35, 0.8);
  for (let i = 0; i < (o.n || 8); i++) {
    later(i * 0.12, () => {
      const a = Math.random() * Math.PI * 2, d = Math.random() * R;
      G.fx?.explode?.(x + Math.cos(a) * d, z + Math.sin(a) * d, 3 + Math.random() * 3, 'enemy');
      G.fx?.debris?.(x, 3, z, 6, 0x555a60);
    });
  }
  later((o.n || 8) * 0.12, () => { G.fx?.explode?.(x, z, R * 1.6, 'enemy'); G.fx?.ring?.(x, z, R * 3, 0xffc060, 0.6); G.fx?.shake?.(1); });
  if (!o.noChest) G.pickups?.drop?.('chest', x, z);
  G.pickups?.dropXp?.(x, z, o.xp || 60);
  for (let i = 0; i < (o.gold || 8); i++) G.pickups?.drop?.('gold', x, z, 5);
  G.fx?.text?.(x, 10, z, o.text || 'DESTROYED', 0xffd040);
}
// dispose cloned materials of a boss mesh
export function disposeMesh(e) {
  e.mesh?.traverse((o) => { if (o.material && o.material !== _unitMat) o.material.dispose?.(); });
}
// the angle from e to the player
export const angP = (e) => { const p = G.player; return Math.atan2(p.z - e.z, p.x - e.x); };
// shoot n bullets in a ring
export function bulletRing(e, n, o = {}) {
  const off = o.angle || 0;
  for (let i = 0; i < n; i++) aimed(e, e.x + Math.cos(off + (i / n) * Math.PI * 2), e.z + Math.sin(off + (i / n) * Math.PI * 2), o);
}
// crush buildings under a big walker
export function plow(e, r, dmgv) { G.city?.damageCircle?.(e.x, e.z, r, dmgv, e.x - e.vx, e.z - e.vz); }
