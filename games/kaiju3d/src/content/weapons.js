// Weapon content. OWNER: weapons & items agent.
//
// 17 base weapons (every character can find them) + 8 evolutions.
// Each weapon is declared with weapon({...}) below:
//   base: numbers at level 1, ups: [[text, deltas], ...] for levels 2..8 (deltas are summed)
//   def.stats(level) -> summed numbers; W.* helpers apply the player's area/amount/cooldown/speed/duration.
// Visuals: the weapon's own pooled, instanced meshes (WFX below + InstancedModel / shot looks),
// plus optional calls to G.fx (?.) so the fx agent's effects layer on top.
// Damage always goes through core/combat.js.
//
// Exports: WFX (instanced additive effects: ring/disc/arc/beam/puff/spike/shard, bolt()),
//          tickWeaponFx(dt) (called by progression.update), clearWeaponFx() (called on run reset).

import * as THREE from 'three';
import { registerWeapon, W, WEAPON_DEFS } from '../systems/arsenal.js';
import { registerLook } from '../entities/shots.js';
import { G } from '../core/game.js';
import { hitEnemy, hitCircle, hitLine } from '../core/combat.js';
import { InstancedModel } from '../core/instancing.js';
import { yawOf, clamp } from '../core/math.js';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// WFX: tiny instanced effect system (one draw call per kind)
// ---------------------------------------------------------------------------
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const MODE_FADE = 0, MODE_POP = 1, MODE_SOLID = 2;

class FxKind {
  constructor(geo, cap = 128, { additive = true, color = 0xffffff, emissive = 0x000000 } = {}) {
    this.geo = geo; this.cap = cap; this.additive = additive; this.baseColor = color; this.emissive = emissive;
    this.mesh = null; this.used = 0; this.freeList = [];
    const F = () => new Float32Array(cap);
    this.x = F(); this.y = F(); this.z = F(); this.vx = F(); this.vy = F(); this.vz = F();
    this.yaw = F(); this.vyaw = F(); this.pitch = F();
    this.sx0 = F(); this.sy0 = F(); this.sz0 = F(); this.sx1 = F(); this.sy1 = F(); this.sz1 = F();
    this.r = F(); this.g = F(); this.b = F(); this.t = F(); this.dur = F(); this.grav = F();
    this.mode = new Uint8Array(cap); this.alive = new Uint8Array(cap);
    this.live = 0;
  }
  ensure() {
    if (this.mesh || !G.scene) return !!this.mesh;
    const mat = this.additive
      ? new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
      : new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, emissive: this.emissive });
    const m = new THREE.InstancedMesh(this.geo, mat, this.cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.count = 0; m.renderOrder = this.additive ? 5 : 0;
    _c.set(0xffffff);
    for (let i = 0; i < this.cap; i++) m.setColorAt(i, _c);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    G.scene.add(m);
    this.mesh = m;
    return true;
  }
  // scale animates from (sx0,sy0,sz0) to (sx1,sy1,sz1) with ease-out; colour fades to black (additive => invisible)
  spawn(x, y, z, yaw, sx0, sy0, sz0, sx1, sy1, sz1, color, dur, mode = MODE_FADE) {
    if (!this.ensure()) return -1;
    let i = this.freeList.length ? this.freeList.pop() : (this.used < this.cap ? this.used++ : -1);
    if (i < 0) return -1;
    this.alive[i] = 1; this.live++;
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.yaw[i] = yaw; this.pitch[i] = 0;
    this.vx[i] = 0; this.vy[i] = 0; this.vz[i] = 0; this.vyaw[i] = 0; this.grav[i] = 0;
    this.sx0[i] = sx0; this.sy0[i] = sy0; this.sz0[i] = sz0; this.sx1[i] = sx1; this.sy1[i] = sy1; this.sz1[i] = sz1;
    _c.set(color); this.r[i] = _c.r; this.g[i] = _c.g; this.b[i] = _c.b;
    this.t[i] = 0; this.dur[i] = Math.max(0.01, dur); this.mode[i] = mode;
    if (!this.additive) this.mesh.setColorAt(i, _c);
    return i;
  }
  vel(i, vx, vy, vz, vyaw = 0, grav = 0) { if (i < 0) return i; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz; this.vyaw[i] = vyaw; this.grav[i] = grav; return i; }
  delay(i, d) { if (i >= 0) this.t[i] = -d; return i; }
  tilt(i, p) { if (i >= 0) this.pitch[i] = p; return i; }
  update(dt) {
    if (!this.mesh) return;
    const m = this.mesh;
    if (this.live === 0) { if (m.count) { m.count = 0; } return; }
    for (let i = 0; i < this.used; i++) {
      if (!this.alive[i]) continue;
      let t = (this.t[i] += dt);
      if (t >= this.dur[i]) { this.kill(i); continue; }
      if (t < 0) { _m4.makeScale(0, 0, 0); m.setMatrixAt(i, _m4); continue; }
      this.vy[i] -= this.grav[i] * dt;
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
      this.yaw[i] += this.vyaw[i] * dt;
      const k = t / this.dur[i];
      const md = this.mode[i];
      const kq = Math.ceil(k * 4) / 4; // PS1 style: grow and fade in 4 hard steps
      let e = 1 - (1 - kq) * (1 - kq) * (1 - kq), f = 1;
      if (md === MODE_POP) { e = k < 0.15 ? 1 - (1 - k / 0.15) ** 3 : k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1; }
      if (md === MODE_FADE) f = Math.ceil((1 - k) * 4) / 4;
      const sx = md === MODE_POP ? this.sx1[i] * e : this.sx0[i] + (this.sx1[i] - this.sx0[i]) * e;
      const sy = md === MODE_POP ? this.sy1[i] * e : this.sy0[i] + (this.sy1[i] - this.sy0[i]) * e;
      const sz = md === MODE_POP ? this.sz1[i] * e : this.sz0[i] + (this.sz1[i] - this.sz0[i]) * e;
      _q.setFromEuler(_e.set(0, this.yaw[i], this.pitch[i], 'YZX'));
      _m4.compose(_p.set(this.x[i], this.y[i], this.z[i]), _q, _s.set(sx || 1e-4, sy || 1e-4, sz || 1e-4));
      m.setMatrixAt(i, _m4);
      if (this.additive) { _c.setRGB(this.r[i] * f, this.g[i] * f, this.b[i] * f); m.setColorAt(i, _c); }
    }
    m.count = this.used;
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
  }
  kill(i) {
    if (!this.alive[i]) return;
    this.alive[i] = 0; this.live--;
    _m4.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, _m4);
    this.freeList.push(i);
  }
  clear() { if (!this.mesh) return; for (let i = 0; i < this.used; i++) if (this.alive[i]) this.kill(i); this.mesh.instanceMatrix.needsUpdate = true; }
}

const flat = (g) => g.rotateX(-Math.PI / 2);
const KINDS = [];
const kind = (geo, cap, o) => { const k = new FxKind(geo, cap, o); KINDS.push(k); return k; };
const arcCache = new Map();

export const WFX = {
  ring: kind(flat(new THREE.RingGeometry(0.86, 1, 14)), 160),
  thick: kind(flat(new THREE.RingGeometry(0.6, 1, 14)), 80),
  disc: kind(flat(new THREE.CircleGeometry(1, 12)), 120),
  beam: kind(new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0), 220),
  puff: kind(new THREE.IcosahedronGeometry(1, 0), 400),
  spike: kind(new THREE.ConeGeometry(0.7, 1, 5).translate(0, 0.5, 0), 160, { additive: false, emissive: 0x401800 }),
  shard: kind(new THREE.OctahedronGeometry(0.8, 0).scale(0.6, 1.6, 0.6), 160, { additive: false, emissive: 0x3070a0 }),
  // sector of a ring centred on +X; spread radians, inner radius fraction
  arc(spread, inner = 0.55) {
    const key = Math.round(spread * 20) + ':' + Math.round(inner * 20);
    let k = arcCache.get(key);
    if (!k) { k = kind(flat(new THREE.RingGeometry(inner, 1, 10, 1, -spread / 2, spread)), 64); arcCache.set(key, k); }
    return k;
  },
  // jagged lightning bolt made of beam segments
  bolt(ax, ay, az, bx, by, bz, color = 0x9fdcff, width = 0.35, dur = 0.18, segs = 6) {
    let px = ax, py = ay, pz = az;
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
    for (let i = 1; i <= segs; i++) {
      const k = i / segs, j = i === segs ? 0 : (G.rng.next() - 0.5) * Math.min(3, L * 0.25);
      const qx = ax + dx * k + nx * j, qy = ay + (by - ay) * k + (i === segs ? 0 : (G.rng.next() - 0.5)), qz = az + dz * k + nz * j;
      WFX.line(px, py, pz, qx, qy, qz, color, width, dur);
      px = qx; py = qy; pz = qz;
    }
  },
  line(ax, ay, az, bx, by, bz, color, width, dur, endWidth = 0) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, h = Math.hypot(dx, dz), len = Math.hypot(h, dy);
    const i = WFX.beam.spawn(ax, ay, az, yawOf(dx, dz), len, width, width, len, endWidth, endWidth, color, dur);
    WFX.beam.tilt(i, Math.atan2(dy, h));
    return i;
  },
  burst(x, y, z, n, color, speed = 8, size = 0.4, dur = 0.45) {
    for (let k = 0; k < n; k++) {
      const a = G.rng.next() * TAU, s = speed * (0.4 + G.rng.next() * 0.8);
      const i = WFX.puff.spawn(x, y, z, a, size, size, size, size * 0.2, size * 0.2, size * 0.2, color, dur * (0.7 + G.rng.next() * 0.6));
      WFX.puff.vel(i, Math.cos(a) * s, G.rng.next() * s * 0.8, Math.sin(a) * s, 0, speed * 1.5);
    }
  },
  shock(x, z, r, color, dur = 0.35) { // ground shock: fast ring + soft disc
    WFX.ring.spawn(x, 0.15, z, 0, r * 0.2, 1, r * 0.2, r, 1, r, color, dur);
    WFX.disc.spawn(x, 0.1, z, 0, r * 0.3, 1, r * 0.3, r * 0.9, 1, r * 0.9, dim(color, 0.35), dur * 0.8);
  },
};
const _dc = new THREE.Color();
// perceptual dimming (colours are linear inside three, so scale by f^2.2)
function dim(color, f) { _dc.set(color).multiplyScalar(Math.pow(f, 2.2)); return _dc.getHex(); }

// shared instanced meshes for weapons with persistent objects
const MODELS = [];
function lazyModel(parts, cap) {
  const o = { m: null, get() { if (!o.m && G.scene) { o.m = new InstancedModel(G.scene, parts, cap); MODELS.push(o.m); } return o.m; } };
  return o;
}

let trailT = 0;
export function tickWeaponFx(dt) {
  // trails for player shots that ask for one (s.trail = colour)
  trailT -= dt;
  if (trailT <= 0 && G.shots) {
    trailT = 0.04;
    for (const s of G.shots.list) {
      if (!s.trail || s.dead) continue;
      const sz = (s.trailSize || 0.45) * s.scale;
      const i = WFX.puff.spawn(s.x, s.y, s.z, G.rng.next() * 6, sz, sz, sz, 0.05, 0.05, 0.05, s.trail, 0.3);
      WFX.puff.vel(i, (G.rng.next() - 0.5) * 2, 0.6, (G.rng.next() - 0.5) * 2);
    }
  }
  for (const k of KINDS) k.update(dt);
  for (const m of MODELS) m.commit();
}
export function clearWeaponFx() { for (const k of KINDS) k.clear(); trailT = 0; }

// ---------------------------------------------------------------------------
// shot looks
// ---------------------------------------------------------------------------
registerLook('plasma', [
  { geo: new THREE.IcosahedronGeometry(0.55, 0), color: 0xb8ffd0, emissive: 0x40ff80 },
  { geo: new THREE.IcosahedronGeometry(0.85, 0), color: 0x30c060, emissive: 0x108030, scale: [1.3, 0.8, 0.8] },
], 200);
registerLook('nova', [
  { geo: new THREE.IcosahedronGeometry(0.8, 0), color: 0xfff0ff, emissive: 0xff60ff },
  { geo: new THREE.IcosahedronGeometry(1.2, 0), color: 0x9040ff, emissive: 0x6020c0, scale: [1.4, 0.9, 0.9] },
], 200);
registerLook('spine', [{ geo: new THREE.ConeGeometry(0.16, 1.5, 4).rotateZ(-Math.PI / 2), color: 0xfff2d0, emissive: 0x806040 }], 400);
registerLook('quill', [{ geo: new THREE.ConeGeometry(0.2, 2, 4).rotateZ(-Math.PI / 2), color: 0xffe080, emissive: 0xd06020 }], 500);
registerLook('boulder', [
  { geo: new THREE.DodecahedronGeometry(0.9, 0), color: 0x9a8f80 },
  { geo: new THREE.DodecahedronGeometry(0.55, 0), color: 0xff8030, emissive: 0xc04010, pos: [0.25, 0.3, 0] },
], 80);
registerLook('meteor', [
  { geo: new THREE.DodecahedronGeometry(1.1, 0), color: 0x5a4030, emissive: 0x401000 },
  { geo: new THREE.IcosahedronGeometry(1.35, 0), color: 0xffa040, emissive: 0xff5010, scale: [1, 1, 1] },
], 80);
registerLook('car', [
  { geo: new THREE.BoxGeometry(2.2, 0.7, 1.1), color: 0xd03030, pos: [0, 0, 0] },
  { geo: new THREE.BoxGeometry(1.1, 0.5, 0.95), color: 0x9fd8ff, emissive: 0x204060, pos: [-0.1, 0.55, 0] },
  { geo: new THREE.BoxGeometry(0.1, 0.22, 0.9), color: 0xfff6c0, emissive: 0xffe080, pos: [1.12, 0, 0] },
], 60);
registerLook('bolt', [{ geo: new THREE.BoxGeometry(1.1, 0.18, 0.18), color: 0xbff4ff, emissive: 0x40d0ff }], 300);
registerLook('crescent', [{ geo: new THREE.TorusGeometry(1.6, 0.18, 3, 14, Math.PI).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), color: 0xffe8f0, emissive: 0xff3060 }], 60);
registerLook('shardshot', [{ geo: new THREE.OctahedronGeometry(0.45, 0).scale(1.6, 0.6, 0.6), color: 0x9a8f80, emissive: 0x302010 }], 200);

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function weapon(def) {
  const base = def.base || {}, ups = def.ups || [];
  const cache = [];
  const stats = (lv) => {
    lv = clamp(lv | 0, 1, ups.length + 1);
    if (cache[lv]) return cache[lv];
    const s = { ...base };
    for (let i = 0; i < lv - 1; i++) { const d = ups[i][1]; for (const k in d) s[k] = (s[k] || 0) + d[k]; }
    return (cache[lv] = s);
  };
  return registerWeapon({ ...def, maxLevel: def.evolved ? 1 : ups.length + 1, levels: ups.map((u) => u[0]), stats });
}

const _aim = { x: 1, z: 0, t: null, d: 0 };
// direction to nearest enemy within range, else facing. Returns _aim (reused).
function aim(range) {
  const p = G.player;
  const t = G.enemies.nearest(p.x, p.z, range);
  if (t) { const dx = t.x - p.x, dz = t.z - p.z, l = Math.hypot(dx, dz) || 1; _aim.x = dx / l; _aim.z = dz / l; _aim.t = t; _aim.d = l; }
  else { _aim.x = p.facingX; _aim.z = p.facingZ; _aim.t = null; _aim.d = range; }
  return _aim;
}
function randomEnemy(x, z, range) {
  const l = G.enemies.within(x, z, range);
  for (let tries = 0; tries < 4 && l.length; tries++) { const e = l[(G.rng.next() * l.length) | 0]; if (!e.dead) return e; }
  return null;
}
// per-enemy hit cooldown per key (orbit chunks, auras)
function ready(e, key, t) {
  const m = e._wt || (e._wt = {});
  const now = G.run.time;
  if ((m[key] || -1) > now) return false;
  m[key] = now + t;
  return true;
}
// melee cone/arc around (x,z) facing (dx,dz)
function hitArc(x, z, dx, dz, r, spread, dmg, opts) {
  const cosH = Math.cos(Math.min(Math.PI, spread / 2));
  const list = G.enemies.within(x, z, r);
  let n = 0;
  for (const e of list) {
    if (e.dead) continue;
    if (opts.air === false && e.air) continue;
    const ex = e.x - x, ez = e.z - z, d = Math.hypot(ex, ez);
    if (d > e.r + 0.8 && (ex * dx + ez * dz) / d < cosH) continue;
    hitEnemy(e, dmg, { ox: x, oz: z, ...opts });
    opts.each?.(e);
    n++;
  }
  if (opts.structures !== false && G.city) G.city.damageCircle(x + dx * r * 0.55, z + dz * r * 0.55, r * 0.5, dmg * (opts.structureMult || 1) * G.player.stats.structure, x, z);
  return n;
}
const sfx = (n) => G.audio?.sfx?.(n);
const shake = (a) => { if (G.fx?.shake) G.fx.shake(a); else G.cam?.shake?.(a); };
function fireShot(o) { return G.shots.fire({ team: 'player', ...o }); }
function vecAt(a, sp) { return [Math.cos(a) * sp, Math.sin(a) * sp]; }

// ---------------------------------------------------------------------------
// 1. Claw Swipe (melee)
// ---------------------------------------------------------------------------
function clawSwipe(w, s, side, cx, cz, dx, dz, r, color) {
  const yaw = yawOf(dx, dz);
  const crit = s.critCh ? G.rng.next() < s.critCh : false;
  hitArc(cx, cz, dx, dz, r, s.spread, s.dmg, { weapon: w.id, knock: s.knock, crit, structureMult: 1.2, status: s.bleed ? { burn: s.bleed, burnTime: 2 } : undefined });
  const a1 = WFX.arc(s.spread, 0.82), a2 = WFX.arc(s.spread * 0.8, 0.5);
  let i = a1.spawn(cx, 1.4, cz, yaw - side * 0.5, r * 0.7, 1, r * 0.7, r, 1, r, color, 0.22); a1.vel(i, 0, 0, 0, side * 5);
  i = a2.spawn(cx, 1.2, cz, yaw - side * 0.4, r * 0.6, 1, r * 0.6, r * 0.95, 1, r * 0.95, dim(color, 0.3), 0.18); a2.vel(i, 0, 0, 0, side * 4);
  G.fx?.spark?.(cx + dx * r * 0.7, 1.5, cz + dz * r * 0.7, 3, color);
}
weapon({
  id: 'claw', name: 'Claw Swipe', icon: '🦖', color: 0xfff0c0, tags: ['melee'],
  desc: 'Rake the nearest foe with a wide claw arc, alternating sides.',
  base: { dmg: 16, cd: 0.95, r: 5.8, spread: 2.3, amount: 1, knock: 1.2, critCh: 0 },
  ups: [
    ['Damage +6', { dmg: 6 }],
    ['+1 swipe per attack', { amount: 1 }],
    ['Arc reach +20%', { r: 1.2 }],
    ['Damage +8, heavier knockback', { dmg: 8, knock: 0.5 }],
    ['Cooldown -15%', { cd: -0.15 }],
    ['+1 swipe per attack', { amount: 1 }],
    ['Damage +10, swipes crit 25% more often', { dmg: 10, critCh: 0.25 }],
  ],
  evolve: { needs: 'whetstone', into: 'rend' },
  update(w, dt) {
    const s = w.def.stats(w.level), st = w.state;
    st.t = (st.t || 0) - dt;
    if (st.q > 0 && st.t <= 0) {
      const p = G.player, a = aim(11), r = W.area(s.r);
      st.side = -(st.side || 1);
      clawSwipe(w, s, st.side, p.x + a.x * 1.4, p.z + a.z * 1.4, a.x, a.z, r, 0xfff0c0);
      st.q--; st.t = 0.12; sfx('claw');
    }
    w.cd -= dt;
    if (w.cd <= 0) { w.cd = W.cooldown(s.cd); st.q = W.amount(s.amount); }
  },
});

// ---------------------------------------------------------------------------
// 2. Tail Sweep (melee, area): 360 spin, big knockback
// ---------------------------------------------------------------------------
weapon({
  id: 'tail', name: 'Tail Sweep', icon: '🐊', color: 0xffc070, tags: ['melee', 'area'],
  desc: 'A full-circle tail sweep that hurls everything around you away.',
  base: { dmg: 20, cd: 2.6, r: 6.5, knock: 2.6, spins: 1, stun: 0 },
  ups: [
    ['Damage +8', { dmg: 8 }],
    ['Sweep radius +15%', { r: 1 }],
    ['Stuns for 0.4s', { stun: 0.4 }],
    ['Cooldown -0.4s', { cd: -0.4 }],
    ['Sweeps twice', { spins: 1 }],
    ['Damage +12', { dmg: 12 }],
    ['Radius +20%, stun 0.8s, flattens buildings', { r: 1.4, stun: 0.4, smash: 1 }],
  ],
  update(w, dt) {
    const s = w.def.stats(w.level), st = w.state;
    st.t = (st.t || 0) - dt;
    if (st.q > 0 && st.t <= 0) {
      const p = G.player, r = W.area(s.r);
      hitCircle(p.x, p.z, r, s.dmg, { weapon: w.id, knock: s.knock, status: s.stun ? { stun: s.stun } : undefined, structureMult: s.smash ? 3 : 1.4 });
      st.dir = -(st.dir || 1);
      const k = WFX.arc(3.6, 0.72), k2 = WFX.arc(1.1, 0.84);
      const y0 = G.rng.next() * TAU;
      let i = k.spawn(p.x, 1.2, p.z, y0, r * 0.7, 1, r * 0.7, r, 1, r, dim(0xffb060, 0.55), 0.3); k.vel(i, 0, 0, 0, st.dir * 16);
      i = k2.spawn(p.x, 1.3, p.z, y0, r, 1, r, r, 1, r, 0xfff0d0, 0.28); k2.vel(i, 0, 0, 0, st.dir * 20);
      WFX.ring.spawn(p.x, 0.2, p.z, 0, r * 0.5, 1, r * 0.5, r * 1.1, 1, r * 1.1, dim(0xffa040, 0.6), 0.35);
      G.fx?.dust?.(p.x, p.z, r);
      shake(0.08); sfx('tail');
      st.q--; st.t = 0.38;
    }
    w.cd -= dt;
    if (w.cd <= 0) { w.cd = W.cooldown(s.cd); st.q = s.spins; }
  },
});

// ---------------------------------------------------------------------------
// 3. Stomp Shockwave (area): expanding ground wave
// ---------------------------------------------------------------------------
function stompWave(w, x, z, R, dmg, slow, stun, color = 0xffa040, speed = 0.45) {
  (w.state.waves || (w.state.waves = [])).push({ x, z, R, rad: 0.5, dmg, slow, stun, set: new Set(), sp: R / speed });
  WFX.ring.spawn(x, 0.2, z, 0, 0.5, 1, 0.5, R, 1, R, color, speed * 1.2);
  WFX.thick.spawn(x, 0.15, z, 0, 0.5, 1, 0.5, R * 0.85, 1, R * 0.85, dim(color, 0.3), speed);
  WFX.disc.spawn(x, 0.1, z, 0, 1, 1, 1, R * 0.4, 1, R * 0.4, dim(color, 0.25), 0.25);
  G.city?.damageCircle(x, z, R * 0.55, dmg * 1.8 * G.player.stats.structure, x, z);
  G.fx?.dust?.(x, z, R * 0.6);
  shake(0.12); sfx('stomp');
}
function updateWaves(w, dt) {
  const ws = w.state.waves; if (!ws) return;
  for (let i = ws.length - 1; i >= 0; i--) {
    const v = ws[i];
    const prev = v.rad;
    v.rad = Math.min(v.R, v.rad + v.sp * dt);
    const list = G.enemies.within(v.x, v.z, v.rad);
    for (const e of list) {
      if (e.dead || e.air || v.set.has(e)) continue;
      if (Math.hypot(e.x - v.x, e.z - v.z) < prev - e.r - 1.5) continue;
      v.set.add(e);
      hitEnemy(e, v.dmg, { weapon: w.id, ox: v.x, oz: v.z, knock: 1.3, status: { slow: v.slow, slowTime: 1.5, stun: v.stun } });
    }
    if (v.rad >= v.R) ws.splice(i, 1);
  }
}
weapon({
  id: 'stomp', name: 'Stomp Shockwave', icon: '🦶', color: 0xffa040, tags: ['area'],
  desc: 'Slam the ground: a shockwave rolls out, slowing all ground units.',
  base: { dmg: 18, cd: 3.0, r: 7.5, slow: 0.3, waves: 1, stun: 0 },
  ups: [
    ['Wave radius +20%', { r: 1.5 }],
    ['Damage +8', { dmg: 8 }],
    ['Aftershock: a second wave follows', { waves: 1 }],
    ['Cooldown -0.5s', { cd: -0.5 }],
    ['Damage +10, waves stun 0.5s', { dmg: 10, stun: 0.5 }],
    ['Wave radius +25%', { r: 2 }],
    ['A third wave, damage +10', { waves: 1, dmg: 10 }],
  ],
  update(w, dt) {
    const s = w.def.stats(w.level), st = w.state;
    updateWaves(w, dt);
    st.t = (st.t || 0) - dt;
    if (st.q > 0 && st.t <= 0) { const p = G.player; stompWave(w, p.x, p.z, W.area(s.r) * (1 + 0.12 * (s.waves - st.q)), s.dmg, s.slow, s.stun); st.q--; st.t = 0.45; }
    w.cd -= dt;
    if (w.cd <= 0) { w.cd = W.cooldown(s.cd); st.q = s.waves; }
  },
  dispose(w) { w.state.waves = null; },
});

// ---------------------------------------------------------------------------
// 4. Plasma Spit (projectile, fire)
// ---------------------------------------------------------------------------
function plasmaPop(s) {
  const r = s.explode?.r || 2;
  WFX.shock(s.x, s.z, r * 1.1, s.popColor || 0x60ff90, 0.35);
  WFX.burst(s.x, 1, s.z, 5, s.popColor || 0x60ff90, 7, 0.5, 0.4);
}
weapon({
  id: 'plasma', name: 'Plasma Spit', icon: '🟢', color: 0x60ff90, tags: ['projectile', 'fire', 'explosive'],
  desc: 'Spit globs of plasma that burst on impact.',
  base: { dmg: 14, cd: 1.05, amount: 1, speed: 26, ex: 2.6, burn: 0 },
  ups: [
    ['+1 glob', { amount: 1 }],
    ['Damage +6', { dmg: 6 }],
    ['Burst radius +30%', { ex: 0.8 }],
    ['Globs ignite: burn 6/s', { burn: 6 }],
    ['+1 glob', { amount: 1 }],
    ['Cooldown -0.2s', { cd: -0.2 }],
    ['Damage +10, burn +6/s', { dmg: 10, burn: 6 }],
  ],
  evolve: { needs: 'reactor', into: 'nova' },
  update(w, dt) {
    w.cd -= dt; if (w.cd > 0) return;
    const s = w.def.stats(w.level), p = G.player;
    const a = aim(28); if (!a.t) { w.cd = 0.2; return; }
    w.cd = W.cooldown(s.cd);
    const n = W.amount(s.amount), base = Math.atan2(a.z, a.x), sp = W.speed(s.speed);
    for (let k = 0; k < n; k++) {
      const ang = base + (k - (n - 1) / 2) * 0.22;
      const [vx, vz] = vecAt(ang, sp);
      fireShot({ x: p.x + Math.cos(ang) * 2, z: p.z + Math.sin(ang) * 2, y: 3.5, vx, vz, r: 0.7, damage: 0, life: 1.4, look: 'plasma', weapon: w.id,
        explode: { r: W.area(s.ex), damage: s.dmg }, status: s.burn ? { burn: s.burn, burnTime: 3 } : undefined, trail: 0x30a050, onEnd: plasmaPop, knock: 0.8 });
    }
    sfx('plasma');
  },
});

// ---------------------------------------------------------------------------
// 5. Spine Volley (projectile)
// ---------------------------------------------------------------------------
weapon({
  id: 'spines', name: 'Spine Volley', icon: '🦔', color: 0xfff2d0, tags: ['projectile'],
  desc: 'Launch a fan of piercing back spines at the nearest enemy.',
  base: { dmg: 9, cd: 1.3, amount: 3, pierce: 1, speed: 32, spread: 0.45 },
  ups: [
    ['+1 spine', { amount: 1 }],
    ['Pierce +1', { pierce: 1 }],
    ['Damage +4', { dmg: 4 }],
    ['+2 spines, wider fan', { amount: 2, spread: 0.2 }],
    ['Cooldown -0.25s', { cd: -0.25 }],
    ['Pierce +2', { pierce: 2 }],
    ['Damage +6, faster spines', { dmg: 6, speed: 8 }],
  ],
  evolve: { needs: 'quill', into: 'quillstorm' },
  update(w, dt) {
    w.cd -= dt; if (w.cd > 0) return;
    const s = w.def.stats(w.level), p = G.player, a = aim(30);
    if (!a.t) { w.cd = 0.2; return; }
    w.cd = W.cooldown(s.cd);
    const n = W.amount(s.amount), base = Math.atan2(a.z, a.x), sp = W.speed(s.speed), spread = s.spread * Math.min(1.6, 0.6 + n * 0.12);
    for (let k = 0; k < n; k++) {
      const ang = base + (n === 1 ? 0 : (k / (n - 1) - 0.5) * spread) + (G.rng.next() - 0.5) * 0.05;
      const [vx, vz] = vecAt(ang, sp * (0.92 + G.rng.next() * 0.16));
      fireShot({ x: p.x, z: p.z, y: 3.2, vx, vz, r: 0.5, damage: s.dmg, life: 1.1, look: 'spine', weapon: w.id, pierce: s.pierce, knock: 0.6 });
    }
    sfx('spines');
  },
});

// ---------------------------------------------------------------------------
// 6. Boulder Toss (projectile, explosive): lobbed, crushes buildings
// ---------------------------------------------------------------------------
function boulderLand(s) {
  const r = s.ex;
  hitCircle(s.x, s.z, r, s.dmgBig, { weapon: s.weapon, knock: 2, structureMult: s.structMul || 3, status: s.status });
  WFX.shock(s.x, s.z, r * 1.2, s.popColor || 0xffa060, 0.45);
  WFX.burst(s.x, 0.8, s.z, 6, 0x9a8f80, 9, 0.6, 0.6);
  G.fx?.debris?.(s.x, 1, s.z, 6, 0x9a8f80);
  G.fx?.dust?.(s.x, s.z, r);
  shake(0.1 * (s.shakeMul || 1)); sfx('boulder');
  if (s.shards) {
    for (let k = 0; k < s.shards; k++) {
      const a = (k / s.shards) * TAU + G.rng.next() * 0.5, [vx, vz] = vecAt(a, 22);
      fireShot({ x: s.x, z: s.z, y: 1.2, vx, vz, r: 0.5, damage: s.dmgBig * 0.35, life: 0.45, look: 'shardshot', weapon: s.weapon, pierce: 2, blocked: false });
    }
  }
  if (s.firePool) firePool(s.x, s.z, r * 0.9, s.firePool, s.weapon);
}
// burning ground (meteor craters)
const pools = [];
function firePool(x, z, r, dps, weaponId, dur = 3, color = 0xff6020) {
  pools.push({ x, z, r, dps, weapon: weaponId, t: dur, tick: 0, color });
  WFX.disc.spawn(x, 0.08, z, 0, r, 1, r, r * 1.05, 1, r * 1.05, dim(color, 0.35), dur);
}
function updatePools(dt) {
  for (let i = pools.length - 1; i >= 0; i--) {
    const q = pools[i];
    q.t -= dt; q.tick -= dt;
    if (q.tick <= 0) {
      q.tick = 0.5;
      hitCircle(q.x, q.z, q.r, q.dps * 0.5, { weapon: q.weapon, knock: 0, structures: false, noCrit: true, status: q.slow ? { slow: q.slow, slowTime: 1 } : undefined });
      if (G.rng.next() < 0.7) { const i2 = WFX.puff.spawn(q.x + (G.rng.next() - 0.5) * q.r, 0.4, q.z + (G.rng.next() - 0.5) * q.r, 0, 0.4, 0.4, 0.4, 0.1, 0.1, 0.1, dim(q.color, 0.6), 0.6); WFX.puff.vel(i2, 0, 3, 0); }
    }
    if (q.t <= 0) pools.splice(i, 1);
  }
}
function poisonPool(x, z, r, dps, weaponId, dur, slow) {
  pools.push({ x, z, r, dps, weapon: weaponId, t: dur, tick: 0.25, color: 0x70ff40, slow });
  WFX.disc.spawn(x, 0.09, z, 0, r * 0.6, 1, r * 0.6, r, 1, r, dim(0x70ff40, 0.22), dur);
  WFX.ring.spawn(x, 0.1, z, 0, r, 1, r, r, 1, r, dim(0x90ff40, 0.4), dur);
}

function lob(w, tx, tz, o) {
  const p = G.player, sx = p.x, sz = p.z, y0 = 4.5, g = 42;
  const dx = tx - sx, dz = tz - sz, d = Math.hypot(dx, dz) || 1;
  const vxz = W.speed(o.speed || 18), T = clamp(d / vxz, 0.45, 1.6);
  const vy = (g * T * T / 2 - y0) / T;
  return fireShot({ x: sx, z: sz, y: y0, vx: dx / T, vz: dz / T, vy, gravity: g, r: 0.9, damage: 0, life: T + 0.5, blocked: false, onEnd: boulderLand, ...o });
}
weapon({
  id: 'boulder', name: 'Boulder Toss', icon: '🪨', color: 0x9a8f80, tags: ['projectile', 'explosive'],
  desc: 'Hurl a boulder that crushes enemies and buildings where it lands.',
  base: { dmg: 34, cd: 2.6, amount: 1, ex: 3.6, shards: 0 },
  ups: [
    ['Damage +12', { dmg: 12 }],
    ['Impact radius +25%', { ex: 0.9 }],
    ['+1 boulder', { amount: 1 }],
    ['Cooldown -0.4s', { cd: -0.4 }],
    ['Boulders shatter into 5 shards', { shards: 5 }],
    ['+1 boulder', { amount: 1 }],
    ['Damage +20, impact +25%', { dmg: 20, ex: 0.9 }],
  ],
  evolve: { needs: 'gravity', into: 'meteor' },
  update(w, dt) {
    w.cd -= dt; if (w.cd > 0) return;
    const s = w.def.stats(w.level), p = G.player;
    w.cd = W.cooldown(s.cd);
    const n = W.amount(s.amount);
    for (let k = 0; k < n; k++) {
      const e = randomEnemy(p.x, p.z, 24);
      let tx, tz;
      if (e) { tx = e.x + e.vx * 0.5; tz = e.z + e.vz * 0.5; } else { const a = G.rng.next() * TAU; tx = p.x + Math.cos(a) * 12; tz = p.z + Math.sin(a) * 12; }
      lob(w, tx, tz, { look: 'boulder', scale: 1.4, weapon: w.id, ex: W.area(s.ex), dmgBig: s.dmg, shards: s.shards, structMul: 4 });
    }
    sfx('throw');
  },
});

// ---------------------------------------------------------------------------
// 7. Orbiting Debris (orbit)
// ---------------------------------------------------------------------------
const debrisModel = lazyModel([
  { geo: new THREE.DodecahedronGeometry(0.9, 0), color: 0x8c8478 },
  { geo: new THREE.BoxGeometry(1.8, 0.25, 0.25), color: 0xff8a30, emissive: 0xa04008, pos: [0, 0.3, 0], rot: [0.4, 0, 0.3] },
  { geo: new THREE.BoxGeometry(0.5, 0.5, 0.5), color: 0x5a5a66, pos: [0.4, -0.4, 0.3] },
], 64);
function orbitUpdate(w, dt, rings, s) {
  const p = G.player, m = debrisModel.get(); if (!m) return;
  const st = w.state;
  st.ang = (st.ang || 0) + dt * W.speed(1);
  st.bt = (st.bt || 0) - dt;
  const doBld = st.bt <= 0; if (doBld) st.bt = 0.3;
  if (!st.idx) st.idx = [];
  let used = 0;
  for (const ring of rings) {
    for (let k = 0; k < ring.n; k++) {
      const a = st.ang * ring.spin + (k / ring.n) * TAU;
      const cx = p.x + Math.cos(a) * ring.r, cz = p.z + Math.sin(a) * ring.r;
      if (st.idx[used] === undefined) st.idx[used] = m.alloc();
      const id = st.idx[used++];
      m.set(id, cx, 2.2 + Math.sin(a * 2) * 0.4, cz, a * 3, ring.size, 0, a * 2);
      const hr = 1.1 * ring.size;
      G.enemies.hash.query(cx, cz, hr + 2, (e) => {
        if (e.dead) return;
        const dx = e.x - cx, dz = e.z - cz, rr = e.r + hr;
        if (dx * dx + dz * dz > rr * rr || !ready(e, w.id, 0.45)) return;
        hitEnemy(e, s.dmg, { weapon: w.id, ox: p.x, oz: p.z, knock: 1.4, status: s.shock ? { stun: 0.2 } : undefined });
        if (G.rng.next() < 0.3) G.fx?.spark?.(cx, 2, cz, 3, 0xffc080);
      });
      if (doBld) G.city?.damageCircle(cx, cz, hr, s.dmg * 0.8 * G.player.stats.structure, p.x, p.z);
    }
  }
  while (st.idx.length > used) m.free(st.idx.pop());
}
function orbitDispose(w) { const m = debrisModel.get(); if (m && w.state.idx) for (const i of w.state.idx) m.free(i); w.state.idx = null; }
weapon({
  id: 'orbit', name: 'Orbiting Debris', icon: '🌀', color: 0xff8a30, tags: ['orbit'],
  desc: 'Chunks of rubble whirl around you, smashing whatever they touch.',
  base: { dmg: 10, n: 2, r: 5.2, spin: 2.6, size: 1 },
  ups: [
    ['+1 chunk', { n: 1 }],
    ['Damage +5', { dmg: 5 }],
    ['Orbit radius +20%', { r: 1 }],
    ['+1 chunk', { n: 1 }],
    ['Spins 30% faster', { spin: 0.8 }],
    ['Damage +7, bigger chunks', { dmg: 7, size: 0.3 }],
    ['+2 chunks', { n: 2 }],
  ],
  evolve: { needs: 'lodestone', into: 'hurricane' },
  update(w, dt) {
    const s = w.def.stats(w.level);
    const r = W.area(s.r);
    (w.state.rings || (w.state.rings = [{}]))[0] = { n: W.amount(s.n), r, spin: s.spin, size: s.size * Math.sqrt(W.area(1)) };
    orbitUpdate(w, dt, w.state.rings, s);
  },
  dispose: orbitDispose,
});

// ---------------------------------------------------------------------------
// 8. Radiation Aura (area, poison)
// ---------------------------------------------------------------------------
function makeAura(w, color) {
  if (!G.scene) return;
  const g = new THREE.Group();
  const mk = (geo, c) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  const disc = mk(flat(new THREE.CircleGeometry(1, 40)), dim(color, 0.22));
  const ring = mk(flat(new THREE.RingGeometry(0.95, 1, 48)), dim(color, 0.8));
  const ring2 = mk(flat(new THREE.RingGeometry(0.5, 0.56, 40)), dim(color, 0.5));
  disc.position.y = 0.12; ring.position.y = 0.16; ring2.position.y = 0.14;
  disc.renderOrder = ring.renderOrder = ring2.renderOrder = 4;
  g.add(disc, ring, ring2);
  G.scene.add(g);
  w.state.aura = { g, disc, ring, ring2, color: new THREE.Color(color) };
}
function auraDispose(w) {
  const a = w.state.aura; if (!a) return;
  G.scene?.remove(a.g);
  a.g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  w.state.aura = null;
}
function auraDraw(w, r, t) {
  const a = w.state.aura; if (!a) return;
  const p = G.player;
  a.g.position.set(p.x, 0, p.z);
  a.g.scale.set(r, 1, r);
  a.ring.rotation.y = t * 0.6;
  a.ring2.scale.setScalar(1 + ((t * 0.8) % 1) * 0.8);
  a.ring2.material.color.copy(a.color).multiplyScalar(0.25 * (1 - ((t * 0.8) % 1)) ** 2);
  a.disc.material.color.copy(a.color).multiplyScalar(0.03 + Math.sin(t * 5) * 0.012);
}
weapon({
  id: 'aura', name: 'Radiation Aura', icon: '☢️', color: 0x80ff40, tags: ['area', 'poison'],
  desc: 'Leak radiation: enemies near you take damage over time.',
  base: { dmg: 5, tick: 0.5, r: 4.6, burn: 0, slow: 0 },
  ups: [
    ['Radius +20%', { r: 0.9 }],
    ['Damage +3', { dmg: 3 }],
    ['Ticks 25% faster', { tick: -0.12 }],
    ['Slows enemies 20%', { slow: 0.2 }],
    ['Radius +20%', { r: 1 }],
    ['Damage +4, inflicts radiation burn', { dmg: 4, burn: 5 }],
    ['Radius +25%, damage +4', { r: 1.3, dmg: 4 }],
  ],
  evolve: { needs: 'isotope', into: 'meltdown' },
  init(w) { makeAura(w, 0x80ff40); },
  update(w, dt) {
    const s = w.def.stats(w.level), st = w.state, p = G.player;
    st.time = (st.time || 0) + dt;
    const r = W.area(s.r);
    auraDraw(w, r, st.time);
    w.cd -= dt; if (w.cd > 0) return;
    w.cd = W.cooldown(s.tick);
    const status = s.burn || s.slow ? { burn: s.burn, burnTime: 2, slow: s.slow, slowTime: 0.8 } : undefined;
    hitCircle(p.x, p.z, r, s.dmg, { weapon: w.id, knock: 0.1, structureMult: 0.5, status, noCrit: false });
  },
  dispose: auraDispose,
});

// ---------------------------------------------------------------------------
// 9. Laser Eyes (beam, fire)
// ---------------------------------------------------------------------------
function laser(w, p, dx, dz, len, width, dmg, color, opts) {
  const ax = p.x + dx * 1.6, az = p.z + dz * 1.6, bx = ax + dx * len, bz = az + dz * len;
  hitLine(ax, az, bx, bz, width, dmg, { weapon: w.id, knock: 0.5, ...opts });
  WFX.line(ax, 5, az, bx, 1, bz, color, width * 1.6, 0.25, width * 0.5);
  WFX.line(ax, 5, az, bx, 1, bz, 0xffffff, width * 0.5, 0.18, width * 0.15);
  WFX.ring.spawn(bx, 0.3, bz, 0, 0.3, 1, 0.3, width * 2.5, 1, width * 2.5, color, 0.25);
}
weapon({
  id: 'laser', name: 'Laser Eyes', icon: '👁️', color: 0xff3040, tags: ['beam', 'fire'],
  desc: 'Searing eye beams that pierce everything in a line.',
  base: { dmg: 17, cd: 1.6, amount: 1, len: 22, width: 0.6 },
  ups: [
    ['Damage +6', { dmg: 6 }],
    ['+1 beam', { amount: 1 }],
    ['Beam length +25%', { len: 5.5 }],
    ['Beam width +50%', { width: 0.3 }],
    ['Cooldown -0.3s', { cd: -0.3 }],
    ['+1 beam', { amount: 1 }],
    ['Damage +12', { dmg: 12 }],
  ],
  evolve: { needs: 'prism', into: 'prismbeam' },
  update(w, dt) {
    w.cd -= dt; if (w.cd > 0) return;
    const s = w.def.stats(w.level), p = G.player;
    const len = W.area(s.len), a = aim(len);
    if (!a.t) { w.cd = 0.2; return; }
    w.cd = W.cooldown(s.cd);
    const n = W.amount(s.amount);
    laser(w, p, a.x, a.z, len, W.area(s.width), s.dmg, 0xff3040);
    for (let k = 1; k < n; k++) {
      const e = randomEnemy(p.x, p.z, len);
      let dx, dz;
      if (e) { const l = Math.hypot(e.x - p.x, e.z - p.z) || 1; dx = (e.x - p.x) / l; dz = (e.z - p.z) / l; } else { const ang = Math.atan2(a.z, a.x) + (k % 2 ? 1 : -1) * 0.4 * Math.ceil(k / 2); dx = Math.cos(ang); dz = Math.sin(ang); }
      laser(w, p, dx, dz, len, W.area(s.width), s.dmg, 0xff3040);
    }
    sfx('laser');
  },
});

// ---------------------------------------------------------------------------
// 10. Sonic Roar (area cone, stun)
// ---------------------------------------------------------------------------
function roarWave(w, s, mult = 1) {
  const p = G.player, a = aim(W.area(s.len) + 2), len = W.area(s.len);
  hitArc(p.x, p.z, a.x, a.z, len, s.spread, s.dmg * mult, { weapon: w.id, knock: s.knock, status: { stun: s.stun }, structureMult: 0.8 });
  const yaw = yawOf(a.x, a.z), k = WFX.arc(s.spread, 0.9), k2 = WFX.arc(s.spread, 0.2);
  for (let j = 0; j < 3; j++) k.delay(k.spawn(p.x, 1 + j * 0.3, p.z, yaw, 1.5, 1, 1.5, len, 1, len, 0xc0a0ff, 0.4), j * 0.08);
  k2.spawn(p.x, 0.6, p.z, yaw, 1, 1, 1, len, 1, len, 0x302050, 0.35);
  shake(0.06); sfx('roar');
}
weapon({
  id: 'roar', name: 'Sonic Roar', icon: '📢', color: 0xc0a0ff, tags: ['area'],
  desc: 'A deafening roar cone that stuns and blasts enemies back.',
  base: { dmg: 11, cd: 3.4, len: 10, spread: 1.2, knock: 3, stun: 0.4, echo: 0 },
  ups: [
    ['Damage +5', { dmg: 5 }],
    ['Wider cone', { spread: 0.45 }],
    ['Range +25%', { len: 2.5 }],
    ['Stun +0.4s', { stun: 0.4 }],
    ['Cooldown -0.5s', { cd: -0.5 }],
    ['Echo: roars twice', { echo: 1 }],
    ['Damage +10, range +25%, near-full circle', { dmg: 10, len: 2.5, spread: 1.4 }],
  ],
  update(w, dt) {
    const s = w.def.stats(w.level), st = w.state;
    if (st.echoT > 0) { st.echoT -= dt; if (st.echoT <= 0) roarWave(w, s, 0.7); }
    w.cd -= dt; if (w.cd > 0) return;
    const p = G.player;
    if (!G.enemies.nearest(p.x, p.z, W.area(s.len) + 2)) { w.cd = 0.25; return; }
    w.cd = W.cooldown(s.cd);
    roarWave(w, s);
    if (s.echo) st.echoT = 0.4;
  },
});

// ---------------------------------------------------------------------------
// 11. Spore Mines (area, poison)
// ---------------------------------------------------------------------------
const mineModel = lazyModel([
  { geo: new THREE.SphereGeometry(0.55, 5, 3), color: 0x9050c0, emissive: 0x401060 },
  { geo: new THREE.IcosahedronGeometry(0.75, 0).scale(1, 0.5, 1), color: 0xd0ff60, emissive: 0x70a020, pos: [0, -0.1, 0] },
], 80);
weapon({
  id: 'spores', name: 'Spore Mines', icon: '🍄', color: 0xb070ff, tags: ['area', 'poison', 'explosive'],
  desc: 'Seed the ground with fungal mines that burst when enemies step near.',
  base: { dmg: 22, cd: 2.2, amount: 1, r: 3.2, cloud: 0, cloudDps: 0 },
  ups: [
    ['+1 mine', { amount: 1 }],
    ['Damage +8', { dmg: 8 }],
    ['Blast radius +25%', { r: 0.8 }],
    ['Leaves a toxic cloud (10 dps, 3s)', { cloud: 3, cloudDps: 10 }],
    ['+1 mine', { amount: 1 }],
    ['Damage +10, clouds last 2s longer', { dmg: 10, cloud: 2, cloudDps: 4 }],
    ['+2 mines', { amount: 2 }],
  ],
  update(w, dt) {
    const s = w.def.stats(w.level), st = w.state, p = G.player, m = mineModel.get();
    if (!m) return;
    const mines = st.mines || (st.mines = []);
    for (let i = mines.length - 1; i >= 0; i--) {
      const mi = mines[i];
      mi.t += dt;
      const pop = Math.min(1, mi.t / 0.25);
      m.set(mi.idx, mi.x, 0.5 + Math.abs(Math.sin(mi.t * 3)) * 0.15, mi.z, mi.t, pop * (1 + Math.sin(mi.t * 8) * 0.06));
      const armed = mi.t > 0.6;
      if ((armed && G.enemies.nearest(mi.x, mi.z, 2.2)) || mi.t > 10) {
        const r = W.area(s.r);
        hitCircle(mi.x, mi.z, r, s.dmg, { weapon: w.id, knock: 1.2, status: { burn: 3, burnTime: 2 } });
        WFX.shock(mi.x, mi.z, r * 1.1, 0xc080ff, 0.35);
        WFX.burst(mi.x, 0.8, mi.z, 6, 0xd0ff60, 6, 0.5, 0.5);
        if (s.cloud) poisonPool(mi.x, mi.z, r * 1.1, s.cloudDps, w.id, W.duration(s.cloud), 0.2);
        m.free(mi.idx); mines.splice(i, 1); sfx('mine');
      }
    }
    w.cd -= dt; if (w.cd > 0) return;
    w.cd = W.cooldown(s.cd);
    const n = W.amount(s.amount);
    for (let k = 0; k < n && mines.length < 30; k++) {
      const e = randomEnemy(p.x, p.z, 14);
      let x, z;
      if (e) { x = (e.x + p.x) / 2 + (G.rng.next() - 0.5) * 4; z = (e.z + p.z) / 2 + (G.rng.next() - 0.5) * 4; }
      else { const a = G.rng.next() * TAU, d = 3 + G.rng.next() * 6; x = p.x + Math.cos(a) * d; z = p.z + Math.sin(a) * d; }
      const idx = m.alloc(); if (idx < 0) break;
      mines.push({ x, z, t: 0, idx });
      WFX.ring.spawn(x, 0.2, z, 0, 0.3, 1, 0.3, 1.6, 1, 1.6, 0xb070ff, 0.3);
    }
  },
  dispose(w) { const m = mineModel.get(); if (m && w.state.mines) for (const mi of w.state.mines) m.free(mi.idx); w.state.mines = null; },
});

// ---------------------------------------------------------------------------
// 12. Car Throw (projectile, explosive)
// ---------------------------------------------------------------------------
function carEnd(s) {
  if (s.ex > 0) {
    hitCircle(s.x, s.z, s.ex, s.dmgBig, { weapon: s.weapon, knock: 2, status: { burn: 6, burnTime: 2 } });
    WFX.shock(s.x, s.z, s.ex * 1.2, 0xff8030, 0.4);
    WFX.burst(s.x, 1, s.z, 8, 0xffa040, 9, 0.6, 0.5);
    G.fx?.explode?.(s.x, s.z, s.ex, 'player');
    sfx('carboom');
  } else WFX.burst(s.x, 1, s.z, 4, 0xd03030, 6, 0.4, 0.4);
}
weapon({
  id: 'car', name: 'Car Throw', icon: '🚗', color: 0xd03030, tags: ['projectile', 'explosive'],
  desc: 'Grab a car and fling it. It ploughs through enemies in a line.',
  base: { dmg: 24, cd: 2.1, amount: 1, pierce: 2, speed: 20, ex: 0 },
  ups: [
    ['Damage +8', { dmg: 8 }],
    ['Pierce +2', { pierce: 2 }],
    ['+1 car', { amount: 1 }],
    ['Cars explode at the end (r 3)', { ex: 3 }],
    ['Cooldown -0.35s', { cd: -0.35 }],
    ['Explosion +30%, damage +10', { ex: 1, dmg: 10 }],
    ['+1 car', { amount: 1 }],
  ],
  update(w, dt) {
    w.cd -= dt; if (w.cd > 0) return;
    const s = w.def.stats(w.level), p = G.player, a = aim(26);
    if (!a.t) { w.cd = 0.25; return; }
    w.cd = W.cooldown(s.cd);
    const n = W.amount(s.amount), base = Math.atan2(a.z, a.x), sp = W.speed(s.speed);
    for (let k = 0; k < n; k++) {
      const ang = base + (k - (n - 1) / 2) * 0.35, [vx, vz] = vecAt(ang, sp);
      fireShot({ x: p.x + vx * 0.08, z: p.z + vz * 0.08, y: 2.2, vx, vz, r: 1.3, damage: s.dmg, life: 1.2, look: 'car', weapon: w.id, pierce: s.pierce, knock: 3,
        blocked: false, ex: W.area(s.ex), dmgBig: s.dmg * 0.8, onEnd: carEnd, scale: 1.1 });
    }
    sfx('throw');
  },
});

// ---------------------------------------------------------------------------
// 13. Acid Rain (area, poison)
// ---------------------------------------------------------------------------
weapon({
  id: 'acid', name: 'Acid Rain', icon: '🌧️', color: 0x90ff30, tags: ['area', 'poison'],
  desc: 'Call down caustic drops that splash and leave slowing puddles.',
  base: { dmg: 11, cd: 2.6, amount: 3, r: 2.6, pool: 2.5, poolDps: 8, slow: 0.25 },
  ups: [
    ['+1 drop', { amount: 1 }],
    ['Damage +5', { dmg: 5 }],
    ['Splash radius +25%', { r: 0.65 }],
    ['+2 drops', { amount: 2 }],
    ['Puddles last 1.5s longer, +6 dps', { pool: 1.5, poolDps: 6 }],
    ['Cooldown -0.4s', { cd: -0.4 }],
    ['+3 drops, damage +8', { amount: 3, dmg: 8 }],
  ],
  update(w, dt) {
    const s = w.def.stats(w.level), st = w.state, p = G.player;
    const drops = st.drops || (st.drops = []);
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.t -= dt;
      if (d.t > 0) continue;
      const r = W.area(s.r);
      hitCircle(d.x, d.z, r, s.dmg, { weapon: w.id, knock: 0.4, status: { slow: s.slow, slowTime: 1.5 }, structureMult: 0.6 });
      WFX.line(d.x, 30, d.z, d.x, 0, d.z, 0xb0ff60, 0.35, 0.18, 0.1);
      WFX.ring.spawn(d.x, 0.2, d.z, 0, 0.3, 1, 0.3, r * 1.1, 1, r * 1.1, 0xb0ff60, 0.3);
      WFX.burst(d.x, 0.5, d.z, 3, 0x90ff30, 6, 0.3, 0.4);
      poisonPool(d.x, d.z, r * 0.9, s.poolDps, w.id, W.duration(s.pool), s.slow);
      drops.splice(i, 1);
    }
    w.cd -= dt; if (w.cd > 0) return;
    w.cd = W.cooldown(s.cd);
    const n = W.amount(s.amount);
    for (let k = 0; k < n; k++) {
      const e = randomEnemy(p.x, p.z, 17);
      let x, z;
      if (e) { x = e.x + (G.rng.next() - 0.5) * 2; z = e.z + (G.rng.next() - 0.5) * 2; }
      else { const a = G.rng.next() * TAU, d = 4 + G.rng.next() * 10; x = p.x + Math.cos(a) * d; z = p.z + Math.sin(a) * d; }
      drops.push({ x, z, t: k * 0.09 + G.rng.next() * 0.1 });
    }
    sfx('acid');
  },
  dispose(w) { w.state.drops = null; },
});

// ---------------------------------------------------------------------------
// 14. Magnet Field (shock, area): pull, then zap
// ---------------------------------------------------------------------------
weapon({
  id: 'magnet', name: 'Magnet Field', icon: '🧲', color: 0x70a0ff, tags: ['area', 'shock'],
  desc: 'Pull enemies and loot toward you, then discharge a stunning zap.',
  base: { dmg: 14, cd: 3.2, r: 11, pull: 16, zap: 4.8, stun: 0.5, chain: 0 },
  ups: [
    ['Pull radius +20%', { r: 2.2 }],
    ['Damage +6', { dmg: 6 }],
    ['Zap radius +25%', { zap: 1.2 }],
    ['Cooldown -0.5s', { cd: -0.5 }],
    ['Stronger pull', { pull: 8 }],
    ['Damage +10', { dmg: 10 }],
    ['Zap arcs to 5 more enemies', { chain: 5 }],
  ],
  update(w, dt) {
    const s = w.def.stats(w.level), st = w.state, p = G.player;
    if (st.zapT > 0) {
      st.zapT -= dt;
      if (st.zapT <= 0) {
        const zr = W.area(s.zap);
        const hits = hitCircle(p.x, p.z, zr, s.dmg, { weapon: w.id, knock: 1, status: { stun: s.stun } });
        WFX.shock(p.x, p.z, zr, 0x80b0ff, 0.3);
        for (let k = 0; k < Math.min(6, hits.length); k++) WFX.bolt(p.x, 4, p.z, hits[k].x, 1, hits[k].z, 0xb0d0ff, 0.3, 0.2, 4);
        if (s.chain) {
          const far = G.enemies.within(p.x, p.z, W.area(s.r));
          for (let k = 0; k < s.chain && far.length; k++) {
            const e = far[(G.rng.next() * far.length) | 0]; if (e.dead) continue;
            hitEnemy(e, s.dmg, { weapon: w.id, status: { stun: s.stun } });
            WFX.bolt(p.x, 4, p.z, e.x, 1, e.z, 0x80c0ff, 0.35, 0.22, 7);
          }
        }
        sfx('zap');
      }
    }
    w.cd -= dt; if (w.cd > 0) return;
    w.cd = W.cooldown(s.cd);
    const R = W.area(s.r);
    for (const e of G.enemies.within(p.x, p.z, R)) {
      if (e.dead || e.boss) continue;
      const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || 1;
      const f = s.pull / (e.def.mass || 1);
      e.kx += (dx / d) * f; e.kz += (dz / d) * f;
    }
    if (G.pickups) for (const q of G.pickups.list) if ((q.kind === 'xp' || q.kind === 'gold') && Math.hypot(q.x - p.x, q.z - p.z) < R * 1.3) q.pull = true;
    WFX.ring.spawn(p.x, 0.3, p.z, 0, R, 1, R, 1, 1, 1, 0x5070ff, 0.45);
    WFX.thick.spawn(p.x, 0.25, p.z, 0, R * 0.8, 1, R * 0.8, 1, 1, 1, 0x203070, 0.45);
    st.zapT = 0.4;
  },
});

// ---------------------------------------------------------------------------
// 15. Drone Buddies (summon, projectile, shock)
// ---------------------------------------------------------------------------
const droneModel = lazyModel([
  { geo: new THREE.OctahedronGeometry(0.6, 0).scale(1.3, 0.6, 1), color: 0x505868 },
  { geo: new THREE.BoxGeometry(0.2, 0.08, 2.2), color: 0x303540, pos: [0, 0.25, 0] },
  { geo: new THREE.SphereGeometry(0.22, 6, 4), color: 0x9ff4ff, emissive: 0x40e0ff, pos: [0.6, 0, 0] },
], 24);
weapon({
  id: 'drones', name: 'Drone Buddies', icon: '🛸', color: 0x40e0ff, tags: ['summon', 'projectile', 'shock'],
  desc: 'Salvaged drones hover around you and zap nearby enemies.',
  base: { dmg: 7, n: 1, fire: 0.85, pierce: 0, range: 20 },
  ups: [
    ['+1 drone', { n: 1 }],
    ['Damage +3', { dmg: 3 }],
    ['Fire rate +25%', { fire: -0.18 }],
    ['+1 drone', { n: 1 }],
    ['Bolts pierce +1', { pierce: 1 }],
    ['Damage +5', { dmg: 5 }],
    ['+2 drones', { n: 2 }],
  ],
  update(w, dt) {
    const s = w.def.stats(w.level), st = w.state, p = G.player, m = droneModel.get();
    if (!m) return;
    const n = W.amount(s.n);
    const ds = st.d || (st.d = []);
    while (ds.length < n) { const idx = m.alloc(); if (idx < 0) break; ds.push({ idx, t: G.rng.next() * 0.5, x: p.x, z: p.z }); }
    while (ds.length > n) m.free(ds.pop().idx);
    st.time = (st.time || 0) + dt;
    for (let k = 0; k < ds.length; k++) {
      const d = ds[k];
      const a = st.time * 1.1 + (k / ds.length) * TAU, rr = 3.6 + Math.sin(st.time * 2 + k) * 0.4;
      const tx = p.x + Math.cos(a) * rr, tz = p.z + Math.sin(a) * rr;
      d.x += (tx - d.x) * Math.min(1, dt * 6); d.z += (tz - d.z) * Math.min(1, dt * 6);
      const y = 5.2 + Math.sin(st.time * 3 + k * 2) * 0.3;
      d.t -= dt;
      let yaw = a + Math.PI / 2;
      const e = G.enemies.nearest(d.x, d.z, s.range);
      if (e) {
        yaw = -Math.atan2(e.z - d.z, e.x - d.x);
        if (d.t <= 0) {
          d.t = W.cooldown(s.fire);
          const dx = e.x - d.x, dz = e.z - d.z, l = Math.hypot(dx, dz) || 1, sp = W.speed(34);
          fireShot({ x: d.x, z: d.z, y: y - 0.5, vx: dx / l * sp, vz: dz / l * sp, r: 0.45, damage: s.dmg, life: 0.9, look: 'bolt', weapon: w.id, pierce: s.pierce, knock: 0.3, blocked: false, trail: 0x2080a0, trailSize: 0.25 });
          WFX.puff.spawn(d.x + dx / l * 0.6, y, d.z + dz / l * 0.6, 0, 0.5, 0.5, 0.5, 0.1, 0.1, 0.1, 0x80f0ff, 0.12);
        }
      }
      m.set(d.idx, d.x, y, d.z, yaw, 1);
    }
  },
  dispose(w) { const m = droneModel.get(); if (m && w.state.d) for (const d of w.state.d) m.free(d.idx); w.state.d = null; },
});

// ---------------------------------------------------------------------------
// 16. Frost Breath (cold, area): sustained cone that slows and freezes
// ---------------------------------------------------------------------------
function frostPuffs(x, z, dx, dz, len, spread, n, color = 0x4a7890) {
  const base = Math.atan2(dz, dx);
  for (let k = 0; k < n; k++) {
    const a = base + (G.rng.next() - 0.5) * spread, sp = len * (1.6 + G.rng.next() * 0.8), sz = 0.25 + G.rng.next() * 0.2;
    const i = WFX.puff.spawn(x + dx * 1.5, 3.2, z + dz * 1.5, G.rng.next() * 6, sz, sz, sz, sz * 2.6, sz * 1.6, sz * 2.6, color, 0.5);
    WFX.puff.vel(i, Math.cos(a) * sp, -2.5, Math.sin(a) * sp, 3);
  }
}
weapon({
  id: 'frost', name: 'Frost Breath', icon: '❄️', color: 0xa0e0ff, tags: ['area', 'cold'],
  desc: 'Exhale a freezing gale that slows enemies and can freeze them solid.',
  base: { dmg: 4, cd: 3.2, dur: 1.3, len: 9, spread: 0.9, slow: 0.45, freeze: 0.06 },
  ups: [
    ['Damage +2', { dmg: 2 }],
    ['Range +20%', { len: 1.8 }],
    ['Breath lasts 0.5s longer', { dur: 0.5 }],
    ['Wider cone', { spread: 0.35 }],
    ['Freeze chance +6%', { freeze: 0.06 }],
    ['Cooldown -0.5s', { cd: -0.5 }],
    ['Damage +3, slow 65%', { dmg: 3, slow: 0.2 }],
  ],
  evolve: { needs: 'cryo', into: 'zero' },
  update(w, dt) {
    const s = w.def.stats(w.level), st = w.state, p = G.player;
    if (st.on > 0) {
      st.on -= dt; st.tick = (st.tick || 0) - dt;
      if (st.tick <= 0) {
        st.tick = 0.12;
        const len = W.area(s.len), a = aim(len + 3);
        st.dx = st.dx === undefined ? a.x : st.dx * 0.6 + a.x * 0.4; st.dz = st.dz === undefined ? a.z : st.dz * 0.6 + a.z * 0.4;
        const l = Math.hypot(st.dx, st.dz) || 1; st.dx /= l; st.dz /= l;
        const fz = s.freeze;
        hitArc(p.x, p.z, st.dx, st.dz, len, s.spread, s.dmg, { weapon: w.id, knock: 0.15, structures: false, noCrit: false,
          status: { slow: s.slow, slowTime: 2 }, each: (e) => { if (G.rng.next() < fz && !e.boss) { e.status.freeze = Math.max(e.status.freeze, 1.2); WFX.shard.spawn(e.x, 0, e.z, G.rng.next() * 6, 1, 1, 1, 1.2, 1.4, 1.2, 0xd8f4ff, 1.2, MODE_POP); } } });
        frostPuffs(p.x, p.z, st.dx, st.dz, len, s.spread, 4);
      }
    }
    w.cd -= dt; if (w.cd > 0) return;
    if (!G.enemies.nearest(p.x, p.z, W.area(s.len) + 3)) { w.cd = 0.25; return; }
    w.cd = W.cooldown(s.cd) + W.duration(s.dur);
    st.on = W.duration(s.dur); st.dx = undefined; sfx('frost');
  },
});

// ---------------------------------------------------------------------------
// 17. Seismic Fissure (area line)
// ---------------------------------------------------------------------------
function crackUpdate(w, dt, s, color = 0xff7020) {
  const cr = w.state.cracks; if (!cr) return;
  for (let i = cr.length - 1; i >= 0; i--) {
    const c = cr[i];
    c.t -= dt;
    while (c.t <= 0 && c.d < c.len) {
      c.t += 0.028;
      const d0 = c.d, d1 = Math.min(c.len, c.d + 1.6);
      const ax = c.x + c.dx * d0, az = c.z + c.dz * d0, bx = c.x + c.dx * d1, bz = c.z + c.dz * d1;
      hitLine(ax, az, bx, bz, c.w, c.dmg, { weapon: w.id, knock: 1.6, structures: false, status: c.stun ? { stun: c.stun } : undefined });
      G.city?.damageSegment(ax, az, bx, bz, c.w, c.dmg * 1.5 * G.player.stats.structure);
      const side = (G.rng.next() - 0.5) * c.w * 1.2;
      const h = 1.6 + G.rng.next() * 2.2 * c.size;
      WFX.spike.spawn(bx - c.dz * side, -0.2, bz + c.dx * side, G.rng.next() * 6, 1, 1, 1, c.size * (0.8 + G.rng.next() * 0.6), h, c.size * (0.8 + G.rng.next() * 0.6), 0x6a5a50, 0.9, MODE_POP);
      WFX.line(ax, 0.12, az, bx, 0.12, bz, color, 0.45, 1.1, 0.1);
      if (G.rng.next() < 0.5) WFX.burst(bx, 0.5, bz, 2, 0x9a8a7a, 5, 0.4, 0.4);
      c.d = d1;
    }
    if (c.d >= c.len) cr.splice(i, 1);
  }
}
function crack(w, x, z, dx, dz, len, width, dmg, stun, size = 1) {
  (w.state.cracks || (w.state.cracks = [])).push({ x, z, dx, dz, len, w: width, dmg, stun, size, d: 0, t: 0 });
}
weapon({
  id: 'fissure', name: 'Seismic Fissure', icon: '⛰️', color: 0xff7020, tags: ['area'],
  desc: 'Split the earth in a line: rock spikes erupt and topple buildings.',
  base: { dmg: 26, cd: 3.4, len: 15, width: 1.4, amount: 1, stun: 0.3 },
  ups: [
    ['Damage +10', { dmg: 10 }],
    ['Length +25%', { len: 4 }],
    ['+1 fissure', { amount: 1 }],
    ['Stun +0.4s', { stun: 0.4 }],
    ['Cooldown -0.5s', { cd: -0.5 }],
    ['+1 fissure', { amount: 1 }],
    ['Damage +16, width +50%', { dmg: 16, width: 0.7 }],
  ],
  update(w, dt) {
    const s = w.def.stats(w.level), p = G.player;
    crackUpdate(w, dt, s);
    w.cd -= dt; if (w.cd > 0) return;
    const len = W.area(s.len), a = aim(len);
    if (!a.t) { w.cd = 0.25; return; }
    w.cd = W.cooldown(s.cd);
    const n = W.amount(s.amount), base = Math.atan2(a.z, a.x);
    for (let k = 0; k < n; k++) {
      const ang = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.6;
      crack(w, p.x + Math.cos(ang) * 1.5, p.z + Math.sin(ang) * 1.5, Math.cos(ang), Math.sin(ang), len, W.area(s.width), s.dmg, s.stun);
    }
    shake(0.1); sfx('fissure');
  },
  dispose(w) { w.state.cracks = null; },
});

// ===========================================================================
// EVOLUTIONS (evolved: true, maxLevel 1)
// ===========================================================================

// Cyclone Rend = Claw Swipe + Obsidian Whetstone
weapon({
  id: 'rend', name: 'Cyclone Rend', icon: '🌪️', color: 0xff4070, tags: ['melee', 'area'], evolved: true,
  desc: 'EVOLVED. Whirl of four claws around you that bleed enemies, flinging razor crescents.',
  base: { dmg: 34, cd: 0.6, r: 7.5, spread: 1.7, knock: 1.4, bleed: 12, critCh: 0.2 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    w.cd -= dt; if (w.cd > 0) return;
    w.cd = W.cooldown(s.cd);
    st.rot = (st.rot || 0) + 0.8;
    st.side = -(st.side || 1);
    const r = W.area(s.r);
    for (let k = 0; k < 4; k++) {
      const a = st.rot + k * Math.PI / 2, dx = Math.cos(a), dz = Math.sin(a);
      clawSwipe(w, s, st.side, p.x, p.z, dx, dz, r, 0xff5080);
    }
    st.n = (st.n || 0) + 1;
    if (st.n % 2 === 0) {
      const a = aim(30), base = Math.atan2(a.z, a.x), sp = W.speed(26);
      for (let k = 0; k < 2 + Math.floor(G.player.stats.amount); k++) {
        const ang = base + k * TAU / (2 + Math.floor(G.player.stats.amount)), [vx, vz] = vecAt(ang, sp);
        fireShot({ x: p.x, z: p.z, y: 2, vx, vz, r: 1.6, damage: s.dmg * 0.7, life: 0.9, look: 'crescent', weapon: w.id, pierce: 99, knock: 1, blocked: false, trail: 0xa02040, status: { burn: s.bleed, burnTime: 2 } });
      }
    }
    sfx('claw');
  },
});

// Plasma Nova = Plasma Spit + Reactor Core
function novaPop(s) {
  plasmaPop(s);
  if (s.child) return;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + G.rng.next() * 0.3, [vx, vz] = vecAt(a, 16);
    fireShot({ x: s.x, z: s.z, y: 2, vx, vz, r: 0.6, damage: 0, life: 0.45, look: 'plasma', scale: 0.6, weapon: s.weapon, child: true, popColor: 0xff80ff,
      explode: { r: 1.8, damage: s.explode.damage * 0.4 }, status: s.status, onEnd: plasmaPop, blocked: false });
  }
}
weapon({
  id: 'nova', name: 'Plasma Nova', icon: '💜', color: 0xff60ff, tags: ['projectile', 'fire', 'explosive'], evolved: true,
  desc: 'EVOLVED. Homing star-plasma that detonates into a ring of secondary bursts.',
  base: { dmg: 30, cd: 0.9, amount: 3, speed: 22, ex: 3.6, burn: 14 },
  update(w, dt) {
    w.cd -= dt; if (w.cd > 0) return;
    const s = w.def.stats(1), p = G.player, a = aim(32);
    if (!a.t) { w.cd = 0.2; return; }
    w.cd = W.cooldown(s.cd);
    const n = W.amount(s.amount), base = Math.atan2(a.z, a.x), sp = W.speed(s.speed);
    for (let k = 0; k < n; k++) {
      const ang = base + (k - (n - 1) / 2) * 0.5, [vx, vz] = vecAt(ang, sp);
      fireShot({ x: p.x, z: p.z, y: 3.8, vx, vz, r: 0.9, damage: 0, life: 1.8, look: 'nova', weapon: w.id, homing: 4, popColor: 0xff70ff,
        explode: { r: W.area(s.ex), damage: s.dmg }, status: { burn: s.burn, burnTime: 3 }, trail: 0x9030c0, trailSize: 0.7, onEnd: novaPop });
    }
    sfx('plasma');
  },
});

// Porcupine Storm = Spine Volley + Quill Gland
weapon({
  id: 'quillstorm', name: 'Porcupine Storm', icon: '✴️', color: 0xffc040, tags: ['projectile'], evolved: true,
  desc: 'EVOLVED. Erupt in rings of golden quills in every direction, plus an aimed barrage.',
  base: { dmg: 15, cd: 0.95, ring: 18, pierce: 5, speed: 34 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    st.t = (st.t || 0) - dt;
    if (st.q > 0 && st.t <= 0) {
      st.q--; st.t = 0.12;
      const n = s.ring + Math.floor(G.player.stats.amount) * 2, sp = W.speed(s.speed), off = G.rng.next() * TAU;
      for (let k = 0; k < n; k++) { const [vx, vz] = vecAt(off + (k / n) * TAU, sp); fireShot({ x: p.x, z: p.z, y: 3, vx, vz, r: 0.55, damage: s.dmg, life: 0.8, look: 'quill', weapon: w.id, pierce: s.pierce, knock: 0.7 }); }
      const a = aim(30), base = Math.atan2(a.z, a.x);
      for (let k = 0; k < 5; k++) { const [vx, vz] = vecAt(base + (k - 2) * 0.12, sp * 1.2); fireShot({ x: p.x, z: p.z, y: 3, vx, vz, r: 0.55, damage: s.dmg, life: 1, look: 'quill', weapon: w.id, pierce: s.pierce, knock: 0.7 }); }
      WFX.ring.spawn(p.x, 2.5, p.z, 0, 1, 1, 1, 6, 1, 6, 0xffc040, 0.25);
      sfx('spines');
    }
    w.cd -= dt;
    if (w.cd <= 0) { w.cd = W.cooldown(s.cd); st.q = 2; }
  },
});

// Meteor Shower = Boulder Toss + Gravity Stone
weapon({
  id: 'meteor', name: 'Meteor Shower', icon: '☄️', color: 0xff6020, tags: ['projectile', 'explosive', 'fire'], evolved: true,
  desc: 'EVOLVED. Drag burning meteors from orbit. Craters keep burning.',
  base: { dmg: 60, cd: 1.7, amount: 4, ex: 5, burn: 18 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    const q = st.q || (st.q = []);
    for (let i = q.length - 1; i >= 0; i--) {
      const m = q[i]; m.t -= dt;
      if (m.t > 0) continue;
      const T = 0.65, H = 42;
      fireShot({ x: m.x - 8, z: m.z - 4, y: H, vx: 8 / T, vz: 4 / T, vy: -H / T, gravity: 0.001, r: 1.2, damage: 0, life: T + 0.3, look: 'meteor', scale: 1.5, blocked: false,
        weapon: w.id, ex: W.area(s.ex), dmgBig: s.dmg, structMul: 5, status: { burn: s.burn, burnTime: 3 }, onEnd: boulderLand, trail: 0xff5010, trailSize: 1.1,
        firePool: s.burn, popColor: 0xff7030, shakeMul: 1.8 });
      q.splice(i, 1);
    }
    w.cd -= dt; if (w.cd > 0) return;
    w.cd = W.cooldown(s.cd);
    const n = W.amount(s.amount);
    for (let k = 0; k < n; k++) {
      const e = randomEnemy(p.x, p.z, 26);
      let x, z;
      if (e) { x = e.x; z = e.z; } else { const a = G.rng.next() * TAU, d = 5 + G.rng.next() * 14; x = p.x + Math.cos(a) * d; z = p.z + Math.sin(a) * d; }
      const r = W.area(s.ex);
      WFX.ring.spawn(x, 0.2, z, 0, r, 1, r, r * 0.95, 1, r * 0.95, dim(0xff4020, 0.7), 0.65 + k * 0.15);
      q.push({ x, z, t: k * 0.15 });
    }
    sfx('meteor');
  },
  dispose(w) { w.state.q = null; },
});

// Debris Hurricane = Orbiting Debris + Lodestone
weapon({
  id: 'hurricane', name: 'Debris Hurricane', icon: '🌪', color: 0xffa040, tags: ['orbit', 'area'], evolved: true,
  desc: 'EVOLVED. Two counter-rotating rings of wreckage and a vortex that drags enemies in.',
  base: { dmg: 24 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    const a = W.area(1), am = Math.floor(G.player.stats.amount);
    st.rings = st.rings || [{}, {}];
    st.rings[0] = { n: 5 + am, r: 5 * a, spin: 3.2, size: 1.2 * Math.sqrt(a) };
    st.rings[1] = { n: 8 + am, r: 9.5 * a, spin: -2.1, size: 1.5 * Math.sqrt(a) };
    orbitUpdate(w, dt, st.rings, s);
    st.v = (st.v || 0) - dt;
    if (st.v <= 0) {
      st.v = 0.25;
      const R = 13 * a;
      for (const e of G.enemies.within(p.x, p.z, R)) {
        if (e.dead || e.boss) continue;
        const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || 1;
        e.kx += (dx / d) * 2.5 - (dz / d) * 3; e.kz += (dz / d) * 2.5 + (dx / d) * 3; // inward + swirl
      }
      const i = WFX.arc(1.5, 0.92).spawn(p.x, 0.3, p.z, G.rng.next() * 6, R, 1, R, R * 0.7, 1, R * 0.7, 0x704020, 0.5);
      WFX.arc(1.5, 0.92).vel(i, 0, 0, 0, 5);
    }
  },
  dispose: orbitDispose,
});

// Meltdown Field = Radiation Aura + Isotope Heart
weapon({
  id: 'meltdown', name: 'Meltdown Field', icon: '☣️', color: 0xc0ff20, tags: ['area', 'poison', 'fire'], evolved: true,
  desc: 'EVOLVED. A vast reactor-core aura that melts enemies; periodic critical pulses blast them away and heal you.',
  base: { dmg: 12, tick: 0.35, r: 8, burn: 12, slow: 0.3, pulse: 3, pulseDmg: 45 },
  init(w) { makeAura(w, 0xd0ff20); },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    st.time = (st.time || 0) + dt;
    const r = W.area(s.r);
    auraDraw(w, r, st.time * 1.5);
    st.pt = (st.pt || s.pulse) - dt;
    if (st.pt <= 0) {
      st.pt = W.cooldown(s.pulse);
      const R = r * 1.5;
      const hits = hitCircle(p.x, p.z, R, s.pulseDmg, { weapon: w.id, knock: 2.5, structureMult: 1.5 });
      WFX.shock(p.x, p.z, R, 0xd0ff40, 0.5);
      WFX.ring.spawn(p.x, 2, p.z, 0, 1, 1, 1, R * 0.8, 1, R * 0.8, 0xffffff, 0.3);
      if (hits.length) p.heal(Math.min(6, 1 + hits.length * 0.25));
      shake(0.1); sfx('pulse');
    }
    w.cd -= dt; if (w.cd > 0) return;
    w.cd = W.cooldown(s.tick);
    hitCircle(p.x, p.z, r, s.dmg, { weapon: w.id, knock: 0.15, structureMult: 0.6, status: { burn: s.burn, burnTime: 2, slow: s.slow, slowTime: 0.6 } });
  },
  dispose: auraDispose,
});

// Prism Cannon = Laser Eyes + Prism Lens
weapon({
  id: 'prismbeam', name: 'Prism Cannon', icon: '🔆', color: 0xff80ff, tags: ['beam', 'fire'], evolved: true,
  desc: 'EVOLVED. A sweeping beam split into three rainbow rays that slice everything in reach.',
  base: { dmg: 9, cd: 2.4, dur: 1.6, len: 30, width: 1.3, critCh: 0.25 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    const COLORS = [0xff4060, 0x60ff80, 0x6080ff];
    if (st.on > 0) {
      st.on -= dt;
      const k = 1 - st.on / st.total;
      const ang = st.base + (k - 0.5) * 1.8 * st.dir;
      st.tick = (st.tick || 0) - dt;
      const doHit = st.tick <= 0; if (doHit) st.tick = 0.1;
      const len = W.area(s.len), width = W.area(s.width);
      for (let j = -1; j <= 1; j++) {
        const a = ang + j * 0.32, dx = Math.cos(a), dz = Math.sin(a);
        const ax = p.x + dx * 1.6, az = p.z + dz * 1.6, bx = ax + dx * len, bz = az + dz * len;
        if (doHit) hitLine(ax, az, bx, bz, width, s.dmg, { weapon: w.id, knock: 0.3, crit: G.rng.next() < s.critCh, status: { burn: 6, burnTime: 1 } });
        if (doHit) {
          WFX.line(ax, 5, az, bx, 1, bz, dim(COLORS[j + 1], 0.8), width, 0.1, width * 0.8);
          WFX.line(ax, 5, az, bx, 1, bz, dim(0xffffff, 0.7), width * 0.22, 0.1, width * 0.2);
        }
        if (doHit) WFX.burst(bx, 1, bz, 1, COLORS[j + 1], 5, 0.4, 0.3);
      }
      return;
    }
    w.cd -= dt; if (w.cd > 0) return;
    const a = aim(W.area(s.len)); if (!a.t) { w.cd = 0.2; return; }
    w.cd = W.cooldown(s.cd);
    st.total = st.on = W.duration(s.dur); st.base = Math.atan2(a.z, a.x); st.dir = G.rng.sign();
    sfx('laser');
  },
});

// Absolute Zero = Frost Breath + Cryo Gland
weapon({
  id: 'zero', name: 'Absolute Zero', icon: '🧊', color: 0xd0f4ff, tags: ['area', 'cold'], evolved: true,
  desc: 'EVOLVED. A permanent blizzard around you. Periodic flash-freezes shatter frozen enemies.',
  base: { dmg: 7, tick: 0.25, r: 8.5, slow: 0.6, burst: 2.6, shatter: 50 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    const r = W.area(s.r);
    st.snow = (st.snow || 0) - dt;
    if (st.snow <= 0) {
      st.snow = 0.05;
      for (let k = 0; k < 2; k++) {
        const a = G.rng.next() * TAU, d = Math.sqrt(G.rng.next()) * r, sz = 0.2 + G.rng.next() * 0.25;
        const i = WFX.puff.spawn(p.x + Math.cos(a) * d, 6, p.z + Math.sin(a) * d, a, sz, sz, sz, sz, sz, sz, 0xe0f8ff, 0.9);
        WFX.puff.vel(i, -Math.sin(a) * 6, -6, Math.cos(a) * 6);
      }
    }
    st.bt = (st.bt === undefined ? 1 : st.bt) - dt;
    if (st.bt <= 0) {
      st.bt = W.cooldown(s.burst);
      for (const e of G.enemies.within(p.x, p.z, r)) {
        if (e.dead) continue;
        if (e.status.freeze > 0) { // shatter
          hitEnemy(e, s.shatter, { weapon: w.id, knock: 1.5, ox: p.x, oz: p.z });
          WFX.burst(e.x, 1, e.z, 3, 0xd8f4ff, 7, 0.45, 0.5);
        }
        if (!e.dead && !e.boss) { e.status.freeze = Math.max(e.status.freeze, W.duration(1.3)); WFX.shard.spawn(e.x, 0, e.z, G.rng.next() * 6, 1, 1, 1, 1.3, 1.6, 1.3, 0xd8f4ff, W.duration(1.3), MODE_POP); }
      }
      WFX.shock(p.x, p.z, r, 0xc0ecff, 0.45);
      sfx('frost');
    }
    w.cd -= dt; if (w.cd > 0) return;
    w.cd = W.cooldown(s.tick);
    hitCircle(p.x, p.z, r, s.dmg, { weapon: w.id, knock: 0.05, structures: false, status: { slow: s.slow, slowTime: 0.6 } });
    WFX.ring.spawn(p.x, 0.2, p.z, 0, r, 1, r, r * 0.97, 1, r * 0.97, dim(0x6090b0, 0.55), 0.26);
  },
});


// ===========================================================================
// SIGNATURE EVOLUTIONS (signature weapons live in content/signature.js; we attach
// evolve:{needs, into} to them here, guarded in case a signature weapon is missing)
// ===========================================================================
const SIGNATURE_EVOS = {
  atomic_breath: { needs: 'glands', into: 'gamma_torrent' },
  fist_slam: { needs: 'horns', into: 'tectonic_fists' },
  scale_dust: { needs: 'shiny', into: 'aurora_veil' },
  missile_pods: { needs: 'adrenal', into: 'hellstorm' },
  tentacle_lash: { needs: 'leech', into: 'maelstrom' },
  chain_lightning: { needs: 'eye', into: 'tempest' },
};
export function linkSignatureEvolutions() {
  for (const id in SIGNATURE_EVOS) { const d = WEAPON_DEFS[id]; if (d && !d.evolve) d.evolve = SIGNATURE_EVOS[id]; }
}
linkSignatureEvolutions();
G.events.on('runStart', linkSignatureEvolutions);

// Gamma Torrent = Atomic Breath + Pressure Glands (rex)
weapon({
  id: 'gamma_torrent', name: 'Gamma Torrent', icon: '☢️', color: 0xb6ff3a, tags: ['beam', 'fire'], evolved: true, character: 'rex',
  desc: 'EVOLVED. A colossal sweeping atomic beam whose impact point keeps erupting.',
  base: { dmg: 14, cd: 1.9, dur: 2.2, len: 26, width: 2, burn: 16, blast: 32 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    if (st.on > 0) {
      st.on -= dt;
      const k = 1 - st.on / st.total, ang = st.base + Math.sin(k * Math.PI * 2) * 0.6 * st.dir;
      const len = W.area(s.len), width = W.area(s.width), dx = Math.cos(ang), dz = Math.sin(ang);
      const ax = p.x + dx * 2, az = p.z + dz * 2, bx = ax + dx * len, bz = az + dz * len;
      st.tick = (st.tick || 0) - dt;
      if (st.tick <= 0) {
        st.tick = 0.1;
        hitLine(ax, az, bx, bz, width, s.dmg, { weapon: w.id, knock: 0.4, status: { burn: s.burn, burnTime: 2 } });
        WFX.line(ax, 5.5, az, bx, 1, bz, dim(0x50ff40, 0.75), width * 1.3, 0.1, width);
        WFX.line(ax, 5.5, az, bx, 1, bz, dim(0xeaffc0, 0.8), width * 0.35, 0.1, width * 0.3);
      }
      st.bt = (st.bt || 0) - dt;
      if (st.bt <= 0) {
        st.bt = 0.25;
        const t = G.enemies.nearest(bx, bz, len * 0.5), ex = t ? t.x : bx, ez = t ? t.z : bz, r = W.area(3.5);
        hitCircle(ex, ez, r, s.blast, { weapon: w.id, knock: 1.5, structureMult: 2, status: { burn: s.burn, burnTime: 2 } });
        WFX.shock(ex, ez, r, 0x80ff40, 0.35); WFX.burst(ex, 1, ez, 4, 0xc8ff50, 8, 0.5, 0.4);
      }
      return;
    }
    w.cd -= dt; if (w.cd > 0) return;
    const a = aim(W.area(s.len)); if (!a.t) { w.cd = 0.2; return; }
    w.cd = W.cooldown(s.cd);
    st.total = st.on = W.duration(s.dur); st.base = Math.atan2(a.z, a.x); st.dir = G.rng.sign(); st.bt = 0;
    shake(0.1); sfx('beam');
  },
});

// Tectonic Fists = Fist Slam + Battering Horns (brutus)
weapon({
  id: 'tectonic_fists', name: 'Tectonic Fists', icon: '🌋', color: 0xff7a30, tags: ['melee', 'area'], evolved: true, character: 'brutus',
  desc: 'EVOLVED. Every slam is a shockwave that splits the earth in four directions.',
  base: { dmg: 46, cd: 0.85, r: 6.5, crack: 30, len: 12 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    updateWaves(w, dt); crackUpdate(w, dt, s, 0xff5010);
    w.cd -= dt; if (w.cd > 0) return;
    const a = aim(14); if (!a.t) { w.cd = 0.2; return; }
    w.cd = W.cooldown(s.cd);
    const x = p.x + a.x * 3, z = p.z + a.z * 3;
    hitCircle(x, z, W.area(3.5), s.dmg, { weapon: w.id, knock: 2.2, structureMult: 3, status: { stun: 0.4 } });
    stompWave(w, x, z, W.area(s.r), s.dmg * 0.5, 0.35, 0.3, 0xff7a30, 0.35);
    st.n = (st.n || 0) + 1;
    const base = Math.atan2(a.z, a.x) + (st.n % 2) * Math.PI / 4;
    for (let k = 0; k < 4; k++) { const ang = base + k * Math.PI / 2; crack(w, x, z, Math.cos(ang), Math.sin(ang), W.area(s.len), W.area(1.5), s.crack, 0.4, 1.1); }
    shake(0.15); sfx('slam');
  },
  dispose(w) { w.state.waves = null; w.state.cracks = null; },
});

// Aurora Veil = Scale Dust + Iridescent Scale (lumen)
weapon({
  id: 'aurora_veil', name: 'Aurora Veil', icon: '🌈', color: 0x80fff0, tags: ['projectile', 'area'], evolved: true, character: 'lumen',
  desc: 'EVOLVED. Endless streams of seeking prism-scales, and a dazzling aurora that blinds all nearby.',
  base: { dmg: 16, cd: 0.35, amount: 3, pierce: 2, pulse: 2.2, pulseR: 10, pulseDmg: 24 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    st.pt = (st.pt === undefined ? 1 : st.pt) - dt;
    if (st.pt <= 0) {
      st.pt = W.cooldown(s.pulse);
      const R = W.area(s.pulseR);
      hitCircle(p.x, p.z, R, s.pulseDmg, { weapon: w.id, knock: 0.6, structures: false, status: { stun: 0.6, slow: 0.4, slowTime: 2, mark: 3 } });
      const C = [0xff60c0, 0x60ffe0, 0xa080ff];
      for (let k = 0; k < 3; k++) WFX.ring.delay(WFX.ring.spawn(p.x, 1 + k, p.z, 0, 1, 1, 1, R, 1, R, C[k], 0.5), k * 0.08);
      sfx('dust');
    }
    w.cd -= dt; if (w.cd > 0) return;
    if (!G.enemies.nearest(p.x, p.z, 30)) { w.cd = 0.2; return; }
    w.cd = W.cooldown(s.cd);
    st.a = (st.a || 0) + 2.4;
    const n = W.amount(s.amount), sp = W.speed(20);
    for (let k = 0; k < n; k++) {
      const ang = st.a + (k / n) * TAU, [vx, vz] = vecAt(ang, sp);
      fireShot({ x: p.x, z: p.z, y: 5, vx, vz, r: 0.6, damage: s.dmg, life: 1.8, look: 'mote', weapon: w.id, homing: 7, pierce: s.pierce, knock: 0.3, blocked: false,
        status: { slow: 0.3, slowTime: 1.5 }, trail: k % 2 ? 0x30a0a0 : 0xa03090, trailSize: 0.35 });
    }
  },
});

// Hellstorm Battery = Missile Pods + Adrenal Gland (titan)
function microPop(s) { WFX.shock(s.x, s.z, (s.explode?.r || 2) * 1.1, 0xffa040, 0.3); WFX.burst(s.x, 1, s.z, 3, 0xffc060, 6, 0.4, 0.35); }
weapon({
  id: 'hellstorm', name: 'Hellstorm Battery', icon: '🎆', color: 0xf08a20, tags: ['projectile', 'explosive'], evolved: true, character: 'titan',
  desc: 'EVOLVED. Every pod fires at once: a ripple of homing missiles that carpets the street.',
  base: { dmg: 22, cd: 1.1, amount: 10, ex: 2.6 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    st.t = (st.t || 0) - dt;
    if (st.q > 0 && st.t <= 0) {
      st.q--; st.t = 0.035;
      const side = st.q % 2 ? 1 : -1, fx = p.facingX, fz = p.facingZ;
      const ang = Math.atan2(fz, fx) + side * (1.2 + G.rng.next() * 0.9) + Math.PI * (G.rng.next() < 0.3 ? 1 : 0), sp = W.speed(24);
      const [vx, vz] = vecAt(ang, sp);
      fireShot({ x: p.x - fz * side * 1.5, z: p.z + fx * side * 1.5, y: 6, vx, vz, r: 0.6, damage: 0, life: 2, look: 'micro', weapon: w.id, homing: 5.5, blocked: false,
        explode: { r: W.area(s.ex), damage: s.dmg }, onEnd: microPop, trail: 0x806040, trailSize: 0.35, knock: 0.8 });
    }
    w.cd -= dt; if (w.cd > 0) return;
    if (!G.enemies.nearest(p.x, p.z, 32)) { w.cd = 0.2; return; }
    w.cd = W.cooldown(s.cd); st.q = W.amount(s.amount); sfx('missile');
  },
});

// Abyssal Maelstrom = Tentacle Lash + Leech Tongue (kraka)
weapon({
  id: 'maelstrom', name: 'Abyssal Maelstrom', icon: '🌊', color: 0x50ffe0, tags: ['melee', 'area'], evolved: true, character: 'kraka',
  desc: 'EVOLVED. Eight whirling tentacles lash all around while a whirlpool drags enemies in. Lashes heal you.',
  base: { dmg: 28, cd: 0.7, n: 8, len: 11 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    st.v = (st.v || 0) - dt;
    if (st.v <= 0) {
      st.v = 0.25;
      const R = W.area(15);
      for (const e of G.enemies.within(p.x, p.z, R)) {
        if (e.dead || e.boss) continue;
        const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || 1;
        if (d < 4) continue;
        e.kx += (dx / d) * 2.2 + (dz / d) * 2.5; e.kz += (dz / d) * 2.2 - (dx / d) * 2.5;
      }
      const i = WFX.arc(2, 0.9).spawn(p.x, 0.3, p.z, G.rng.next() * 6, R, 1, R, R * 0.6, 1, R * 0.6, dim(0x50ffe0, 0.4), 0.5); WFX.arc(2, 0.9).vel(i, 0, 0, 0, -4);
    }
    w.cd -= dt; if (w.cd > 0) return;
    w.cd = W.cooldown(s.cd);
    st.rot = (st.rot || 0) + 0.4;
    const len = W.area(s.len), n = s.n + Math.floor(G.player.stats.amount) * 2;
    let hits = 0;
    for (let k = 0; k < n; k++) {
      const a = st.rot + (k / n) * TAU, dx = Math.cos(a), dz = Math.sin(a);
      const ax = p.x + dx * 1.5, az = p.z + dz * 1.5, bx = ax + dx * len, bz = az + dz * len;
      hits += hitLine(ax, az, bx, bz, 1.1, s.dmg, { weapon: w.id, knock: 1.2, status: { slow: 0.4, slowTime: 1.5 } }).length;
      // curled tentacle: two segments
      const mx = ax + dx * len * 0.55 - dz * 1.4, mz = az + dz * len * 0.55 + dx * 1.4;
      WFX.line(ax, 1.6, az, mx, 1.2, mz, dim(0x30c0a8, 0.7), 0.9, 0.25, 0.5);
      WFX.line(mx, 1.2, mz, bx, 0.8, bz, dim(0x60ffe0, 0.75), 0.6, 0.25, 0.1);
    }
    if (hits) p.heal(Math.min(4, hits * 0.2));
    sfx('lash');
  },
});

// Tempest Crown = Chain Lightning + Hunter's Eye (volta)
weapon({
  id: 'tempest', name: 'Tempest Crown', icon: '🌩️', color: 0xfff060, tags: ['shock', 'area'], evolved: true, character: 'volta',
  desc: 'EVOLVED. Lightning leaps through a dozen enemies at once, and the sky answers with thunderbolts.',
  base: { dmg: 26, cd: 0.5, chain: 10, skyCd: 1.8, sky: 5, skyDmg: 48 },
  update(w, dt) {
    const s = w.def.stats(1), st = w.state, p = G.player;
    st.sk = (st.sk === undefined ? 1 : st.sk) - dt;
    if (st.sk <= 0) {
      st.sk = W.cooldown(s.skyCd);
      for (let k = 0; k < s.sky + Math.floor(G.player.stats.amount); k++) {
        const e = randomEnemy(p.x, p.z, 26); if (!e) break;
        const r = W.area(3);
        WFX.bolt(e.x + 3, 34, e.z - 3, e.x, 0.3, e.z, 0xfff6a0, 0.6, 0.25, 7);
        hitCircle(e.x, e.z, r, s.skyDmg, { weapon: w.id, knock: 1.2, status: { stun: 0.4 } });
        WFX.shock(e.x, e.z, r, 0xfff060, 0.3);
      }
      shake(0.08); sfx('thunder');
    }
    w.cd -= dt; if (w.cd > 0) return;
    let cur = G.enemies.nearest(p.x, p.z, 16);
    if (!cur) { w.cd = 0.15; return; }
    w.cd = W.cooldown(s.cd);
    const seen = st.seen || (st.seen = new Set()); seen.clear();
    let x = p.x, y = 6, z = p.z;
    for (let k = 0; k < s.chain && cur; k++) {
      seen.add(cur);
      WFX.bolt(x, y, z, cur.x, 1.2, cur.z, k ? 0xfff080 : 0xffffff, 0.35, 0.18, 5);
      hitEnemy(cur, s.dmg, { weapon: w.id, knock: 0.4, ox: x, oz: z, status: { stun: 0.25 } });
      x = cur.x; y = 1.2; z = cur.z;
      cur = G.enemies.nearest(x, z, 9, (e) => !seen.has(e));
    }
    sfx('zap');
  },
});

// pools (fire craters, poison puddles) need ticking; hooked into tickWeaponFx via progression
export function tickWeapons(dt) { updatePools(dt); tickWeaponFx(dt); }
export function clearWeapons() { pools.length = 0; clearWeaponFx(); }
