// Effects. OWNER: city & fx agent.
// Interface (all optional to call; keep them cheap):
//   update(dt, real)
//   explode(x, z, r, team)        fireball + smoke + scorch + shockwave + shake scaled by r
//   spark(x, y, z, n, color)      small hit sparks
//   ring(x, z, r, color, dur)     expanding ground ring (shockwaves)
//   telegraph(x, z, r, dur, color) -> handle {cancel(), done, t, dur, progress}
//                                 ground warning circle that fills up over dur
//   telegraphLine(ax, az, bx, bz, w, dur, color) -> handle  (w = half width)
//   beam(ax, ay, az, bx, by, bz, color, width, dur) -> handle {cancel(), set(ax..bz)}
//   debris(x, y, z, n, color)     building chunks with gravity
//   dust(x, z, r)                 ground dust puff
//   number(x, y, z, amount, crit) floating damage number (respects settings.damageNumbers)
//   text(x, y, z, str, color, scale)  floating text
//   shake(a), hitstop(s), flash(color, alpha), slowmo(scale, dur)
//   nuke(x, z)                    screen-clearing bomb pickup
//   shadow(obj, r) -> handle {remove()}  blob shadow following obj.x/obj.z (drops when obj.dead)
//   glow(x, y, z, size, color, life)     one soft additive flash
//   scorch(x, z, r)               ground burn decal
//   reset()
// Listens to events: enemyHit (numbers + sparks), enemyKilled (burst),
// bossKilled (explosion chain), buildingDown (debris + dust), runStart (player shadow),
// bossSpawned (boss shadow).
// Draw calls: 4 (additive sprites, alpha sprites, overlay glyphs, debris boxes).

import * as THREE from 'three';
import { G } from '../core/game.js';
import { hitEnemy } from '../core/combat.js';
import { SpriteLayer, T, getAtlas } from './sprites.js';

const _c = new THREE.Color();
function rgb(color) { _c.set(color ?? 0xffffff); return _c; }

// ---- particle pool (struct of arrays) -------------------------------------
const F = { x: 0, y: 1, z: 2, vx: 3, vy: 4, vz: 5, age: 6, life: 7, s0: 8, s1: 9, r: 10, g: 11, b: 12, r2: 13, g2: 14, b2: 15, a: 16, tile: 17, grav: 18, drag: 19, mode: 20, rot: 21, rotV: 22, fade: 23 };
const PF = 24;
class Particles {
  constructor(layer, cap) { this.layer = layer; this.cap = cap; this.n = 0; this.d = new Float32Array(cap * PF); }
  // mode: 0 billboard, 1 ground, 2 streak (along velocity)
  spawn(x, y, z, vx, vy, vz, life, s0, s1, color, alpha, tile, grav = 0, drag = 0, mode = 0, color2 = null, rot = 0, rotV = 0, fade = 1) {
    if (this.n >= this.cap) return -1;
    const d = this.d, o = this.n++ * PF;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz;
    d[o + 6] = 0; d[o + 7] = life; d[o + 8] = s0; d[o + 9] = s1;
    const c = rgb(color); d[o + 10] = c.r; d[o + 11] = c.g; d[o + 12] = c.b;
    if (color2 !== null) rgb(color2);
    d[o + 13] = _c.r; d[o + 14] = _c.g; d[o + 15] = _c.b;
    d[o + 16] = alpha; d[o + 17] = tile; d[o + 18] = grav; d[o + 19] = drag; d[o + 20] = mode;
    d[o + 21] = rot; d[o + 22] = rotV; d[o + 23] = fade;
    return o;
  }
  update(dt) {
    const d = this.d, L = this.layer;
    for (let i = this.n - 1; i >= 0; i--) {
      const o = i * PF;
      d[o + 6] += dt;
      if (d[o + 6] >= d[o + 7]) { // swap-remove
        const last = --this.n * PF;
        if (o !== last) d.copyWithin(o, last, last + PF);
        continue;
      }
      if (dt > 0) {
        const dr = Math.exp(-d[o + 19] * dt);
        d[o + 3] *= dr; d[o + 5] *= dr; d[o + 4] = d[o + 4] * dr - d[o + 18] * dt;
        d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
        if (d[o + 1] < 0.05 && d[o + 18] > 0) { d[o + 1] = 0.05; d[o + 4] *= -0.35; d[o + 3] *= 0.6; d[o + 5] *= 0.6; }
        d[o + 21] += d[o + 22] * dt;
      }
    }
    for (let i = 0; i < this.n; i++) {
      const o = i * PF, t = d[o + 6] / d[o + 7];
      const size = d[o + 8] + (d[o + 9] - d[o + 8]) * t;
      const fp = d[o + 23];
      const a = d[o + 16] * Math.min(1, t * 12) * (fp === 1 ? 1 - t : Math.pow(1 - t, fp));
      const r = d[o + 10] + (d[o + 13] - d[o + 10]) * t, g = d[o + 11] + (d[o + 14] - d[o + 11]) * t, b = d[o + 12] + (d[o + 15] - d[o + 12]) * t;
      const mode = d[o + 20];
      if (mode === 2) {
        const k = 0.045;
        L.push(d[o], d[o + 1], d[o + 2], size * 0.6, size, 0, 2, r, g, b, a, d[o + 17], d[o] - d[o + 3] * k, d[o + 1] - d[o + 4] * k, d[o + 2] - d[o + 5] * k);
      } else L.push(d[o], d[o + 1], d[o + 2], size, size, d[o + 21], mode, r, g, b, a, d[o + 17]);
    }
  }
  clear() { this.n = 0; }
}

// ---- debris: lit instanced boxes with gravity -------------------------------
class Debris {
  constructor(scene, cap) {
    this.cap = cap; this.n = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.setColorAt(0, _c.set(0xffffff));
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    this.d = new Float32Array(cap * 14); // x y z vx vy vz rx ry rz wx wy age life size
    this.col = new Float32Array(cap * 3);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3();
  }
  spawn(x, y, z, vx, vy, vz, size, color, life) {
    if (this.n >= this.cap) return;
    const i = this.n++, o = i * 14, d = this.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz;
    d[o + 6] = Math.random() * 6; d[o + 7] = Math.random() * 6; d[o + 8] = Math.random() * 6;
    d[o + 9] = (Math.random() - 0.5) * 14; d[o + 10] = (Math.random() - 0.5) * 14;
    d[o + 11] = 0; d[o + 12] = life; d[o + 13] = size;
    const c = rgb(color); this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
  }
  update(dt) {
    const d = this.d, col = this.col;
    for (let i = this.n - 1; i >= 0; i--) {
      const o = i * 14;
      d[o + 11] += dt;
      if (d[o + 11] >= d[o + 12]) {
        const last = --this.n;
        if (i !== last) { d.copyWithin(o, last * 14, last * 14 + 14); col.copyWithin(i * 3, last * 3, last * 3 + 3); }
        continue;
      }
      if (dt <= 0) continue;
      d[o + 4] -= 30 * dt;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      d[o + 6] += d[o + 9] * dt; d[o + 7] += d[o + 10] * dt;
      const hs = d[o + 13] * 0.4;
      if (d[o + 1] < hs) {
        d[o + 1] = hs;
        if (d[o + 4] < -3) { d[o + 4] *= -0.3; d[o + 3] *= 0.5; d[o + 5] *= 0.5; d[o + 9] *= 0.5; d[o + 10] *= 0.5; }
        else { d[o + 4] = 0; d[o + 3] *= 0.85; d[o + 5] *= 0.85; d[o + 9] *= 0.8; d[o + 10] *= 0.8; }
      }
    }
    const mesh = this.mesh;
    for (let i = 0; i < this.n; i++) {
      const o = i * 14, t = d[o + 11] / d[o + 12];
      const sc = d[o + 13] * (t > 0.75 ? (1 - t) * 4 : 1);
      this.q.setFromEuler(this.e.set(d[o + 6], d[o + 7], d[o + 8]));
      this.m.compose(this.p.set(d[o], d[o + 1], d[o + 2]), this.q, this.s.set(sc, sc * 0.7, sc * 0.9));
      mesh.setMatrixAt(i, this.m);
      mesh.setColorAt(i, _c.setRGB(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]));
    }
    mesh.count = this.n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.n = 0; this.mesh.count = 0; }
}

export function createFX() {
  const scene = G.scene;
  getAtlas();
  const addL = new SpriteLayer(scene, 3200, { additive: true, renderOrder: 5 });
  const alphaL = new SpriteLayer(scene, 1800, { additive: false, renderOrder: 4 });
  const topL = new SpriteLayer(scene, 700, { additive: false, depthTest: false, renderOrder: 20 });
  const add = new Particles(addL, 2600);
  const smoke = new Particles(alphaL, 1300);
  const debris = new Debris(scene, 450);
  const atlas = getAtlas();

  const telegraphs = [], beams = [], numbers = [], shadows = [], timers = [];
  let flashEl = null, flashA = 0, flashDecay = 3;
  let slow = null; // { scale, left }
  let suppressNumbers = 0;
  let kTick = 0; // per-frame budget for event bursts
  let hitSparkBudget = 0;

  const shakeMul = () => { const s = G.save?.settings?.shake; return s === false ? 0 : s === true || s === undefined ? 1 : +s; };
  const distToPlayer = (x, z) => (G.player ? Math.hypot(G.player.x - x, G.player.z - z) : 0);
  const load = () => add.n / add.cap; // 0..1 how busy

  function ensureFlash() {
    if (flashEl || typeof document === 'undefined') return;
    flashEl = document.createElement('div');
    flashEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;z-index:5;mix-blend-mode:screen';
    document.body.appendChild(flashEl);
  }

  const fx = {
    update(dt, real) {
      if (real === undefined) real = dt;
      kTick = 0; hitSparkBudget = 14;
      // timers (explosion chains) run on game time
      for (let i = timers.length - 1; i >= 0; i--) {
        const t = timers[i]; t.t -= dt;
        if (t.t <= 0) { timers.splice(i, 1); t.fn(); }
      }
      // slow motion runs on real time
      if (slow) {
        slow.left -= real;
        if (slow.left <= 0) { slow = null; G.timeScale = 1; } else G.timeScale = slow.left < 0.25 ? slow.scale + (1 - slow.scale) * (1 - slow.left / 0.25) : slow.scale;
      }
      if (flashEl && flashA > 0) {
        flashA = Math.max(0, flashA - real * flashDecay);
        flashEl.style.opacity = flashA.toFixed(3);
      }
      addL.begin(); alphaL.begin(); topL.begin();
      // shadows first (under everything)
      for (let i = shadows.length - 1; i >= 0; i--) {
        const s = shadows[i], o = s.obj;
        if (s.removed || !o || o.dead) { shadows.splice(i, 1); continue; }
        const lift = Math.max(0, (o.y || 0));
        const k = 1 / (1 + lift * 0.06);
        alphaL.push(o.x, 0.07, o.z, s.r * 2.2 * (0.8 + 0.2 * k), s.r * 2.2 * (0.8 + 0.2 * k), 0, 1, 0, 0, 0, 0.55 * k, T.shadow);
      }
      add.update(dt); smoke.update(dt); debris.update(dt);
      // telegraphs
      for (let i = telegraphs.length - 1; i >= 0; i--) {
        const h = telegraphs[i];
        if (h.done) { telegraphs.splice(i, 1); continue; }
        h.t += dt;
        const p = Math.min(1, h.t / h.dur); h.progress = p;
        const pulse = 0.75 + 0.25 * Math.sin(G.time * 18);
        const c = rgb(h.color);
        if (h.line) {
          const { ax, az, bx, bz, w } = h;
          const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 0.01, rot = Math.atan2(dz, dx);
          alphaL.push((ax + bx) / 2, 0.09, (az + bz) / 2, L, w * 2, rot, 1, c.r, c.g, c.b, 0.85 * pulse, T.teleRect);
          const fl = L * p;
          addL.push(ax + dx / L * fl / 2, 0.1, az + dz / L * fl / 2, fl, w * 2, rot, 1, c.r, c.g * 0.6, c.b * 0.6, 0.32, T.square);
        } else {
          alphaL.push(h.x, 0.09, h.z, h.r * 2, h.r * 2, 0, 1, c.r, c.g, c.b, 0.9 * pulse, T.teleRing);
          addL.push(h.x, 0.1, h.z, h.r * 2 * p, h.r * 2 * p, 0, 1, c.r, c.g * 0.5, c.b * 0.5, 0.38, T.disc);
        }
        if (h.t >= h.dur) { h.done = true; }
      }
      // beams
      for (let i = beams.length - 1; i >= 0; i--) {
        const b = beams[i];
        b.t += dt;
        if (b.done || b.t >= b.dur) { beams.splice(i, 1); b.done = true; continue; }
        const k = b.t / b.dur, a = k > 0.6 ? (1 - k) / 0.4 : 1;
        const jit = 1 + Math.sin(G.time * 60 + i) * 0.12;
        const c = rgb(b.color);
        const w = b.width * jit * (k > 0.6 ? 0.5 + 0.5 * a : 1);
        addL.push(b.ax, b.ay, b.az, w * 1.2, w * 3.2, 0, 2, c.r, c.g, c.b, 0.55 * a, T.beam, b.bx, b.by, b.bz);
        addL.push(b.ax, b.ay, b.az, w * 0.4, w * 1.0, 0, 2, 1, 1, 1, 0.95 * a, T.beam, b.bx, b.by, b.bz);
        addL.push(b.bx, b.by, b.bz, w * 4, w * 4, G.time * 3, 0, c.r, c.g, c.b, 0.8 * a, T.flare);
        addL.push(b.ax, b.ay, b.az, w * 2.5, w * 2.5, 0, 0, 1, 1, 1, 0.6 * a, T.glow);
      }
      // floating numbers and text
      for (let i = numbers.length - 1; i >= 0; i--) {
        const n = numbers[i];
        n.t += dt > 0 ? dt : (G.state === 'play' ? 0 : real * 0);
        if (n.t >= n.life) { numbers.splice(i, 1); continue; }
        const k = n.t / n.life;
        n.y += n.vy * dt; n.vy *= Math.exp(-3 * dt);
        const pop = n.t < 0.1 ? 0.6 + (n.t / 0.1) * 0.7 : n.t < 0.2 ? 1.3 - (n.t - 0.1) * 3 : 1;
        const a = k > 0.7 ? (1 - k) / 0.3 : 1;
        drawString(n.str, n.x, n.y, n.z, n.size * pop, n.r, n.g, n.b, a);
      }
      const fog = G.scene.fog;
      addL.end(fog); alphaL.end(fog); topL.end(null);
    },

    glow(x, y, z, size, color = 0xffffff, life = 0.2) { add.spawn(x, y, z, 0, 0, 0, life, size, size * 1.3, color, 1, T.glow); },
    scorch(x, z, r) { smoke.spawn(x, 0.06, z, 0, 0, 0, 7, r * 2.2, r * 2.3, 0xffffff, 0.9, T.scorch, 0, 0, 1, null, Math.random() * 6, 0, 0.35); },

    explode(x, z, r = 3, team = 'player') {
      r = Math.max(0.6, r);
      const busy = load() > 0.7 ? 0.4 : 1;
      const enemy = team === 'enemy';
      const hot = enemy ? 0xffb070 : 0xfff0b0, mid = enemy ? 0xff6020 : 0xff8a20, dark = enemy ? 0x801000 : 0xa02000;
      add.spawn(x, r * 0.5, z, 0, 0, 0, 0.16, r * 2.2, r * 3.6, 0xffffff, 1, T.glow);
      add.spawn(x, r * 0.3, z, 0, 0, 0, 0.25, r * 1.5, r * 4, hot, 0.8, T.flare);
      const nf = Math.min(18, Math.round((5 + r * 2) * busy));
      for (let i = 0; i < nf; i++) {
        const a = Math.random() * 6.283, sp = r * (1 + Math.random() * 2.2);
        add.spawn(x + Math.cos(a) * r * 0.3, 0.5 + Math.random() * r * 0.6, z + Math.sin(a) * r * 0.3,
          Math.cos(a) * sp, 1.5 + Math.random() * r * 1.2, Math.sin(a) * sp,
          0.35 + Math.random() * 0.35, r * (0.6 + Math.random() * 0.5), r * (1.2 + Math.random() * 0.6), hot, 0.9, T.glow, -2, 3.5, 0, i & 1 ? mid : dark);
      }
      const ns = Math.min(22, Math.round((6 + r * 2.5) * busy));
      for (let i = 0; i < ns; i++) {
        const a = Math.random() * 6.283, sp = 10 + Math.random() * 14 + r * 3, up = 4 + Math.random() * 12;
        add.spawn(x, 0.8, z, Math.cos(a) * sp, up, Math.sin(a) * sp, 0.35 + Math.random() * 0.45, 0.22 + r * 0.03, 0.08, 0xffd080, 1, T.streak, 22, 1.5, 2, 0xff5010);
      }
      const nm = Math.min(10, Math.round((2 + r * 0.9) * busy));
      for (let i = 0; i < nm; i++) {
        const a = Math.random() * 6.283, d = Math.random() * r * 0.8;
        smoke.spawn(x + Math.cos(a) * d, r * 0.4 + Math.random() * r * 0.5, z + Math.sin(a) * d,
          Math.cos(a) * r * 0.5, 2 + Math.random() * 2.5, Math.sin(a) * r * 0.5,
          1.2 + Math.random() * 1.2, r * 0.9, r * 2.4, 0x2a2628, 0.7, T.smoke, -0.4, 1.2, 0, 0x121014, Math.random() * 6, (Math.random() - 0.5) * 1.5, 1.5);
      }
      add.spawn(x, 0.12, z, 0, 0, 0, 0.38, r * 0.6, r * 3.2, hot, 0.9, T.shock, 0, 0, 1, mid);
      fx.scorch(x, z, r * 0.9);
      if (r >= 2.5) fx.debris(x, 0.8, z, Math.min(10, Math.round(r * busy)), 0x3a3434);
      const d = distToPlayer(x, z);
      fx.shake(Math.min(0.55, r * 0.035) * Math.max(0, 1 - d / 60));
    },

    spark(x, y, z, n = 4, color = 0xffffff) {
      if (load() > 0.85) n = Math.min(n, 2);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, sp = 7 + Math.random() * 11;
        add.spawn(x, y, z, Math.cos(a) * sp, 2 + Math.random() * 7, Math.sin(a) * sp, 0.18 + Math.random() * 0.2, 0.16, 0.06, color, 1, T.streak, 18, 2, 2);
      }
      add.spawn(x, y, z, 0, 0, 0, 0.09, 1.0, 1.6, color, 0.9, T.glow);
    },

    ring(x, z, r = 4, color = 0xffffff, dur = 0.35) {
      add.spawn(x, 0.12, z, 0, 0, 0, Math.max(0.05, dur), r * 0.3, r * 2, color, 0.95, T.ring, 0, 0, 1);
    },

    telegraph(x, z, r, dur = 1, color = 0xff2020) {
      const h = { x, z, r, dur: Math.max(0.05, dur), t: 0, color, done: false, progress: 0, cancel() { h.done = true; } };
      telegraphs.push(h);
      return h;
    },
    telegraphLine(ax, az, bx, bz, w = 1, dur = 1, color = 0xff2020) {
      const h = { line: true, ax, az, bx, bz, w, dur: Math.max(0.05, dur), t: 0, color, done: false, progress: 0, cancel() { h.done = true; } };
      telegraphs.push(h);
      return h;
    },

    beam(ax, ay, az, bx, by, bz, color = 0x80e0ff, width = 1, dur = 0.15) {
      const b = { ax, ay, az, bx, by, bz, color, width, dur: Math.max(0.02, dur), t: 0, done: false,
        cancel() { b.done = true; },
        set(a1, a2, a3, b1, b2, b3) { b.ax = a1; b.ay = a2; b.az = a3; b.bx = b1; b.by = b2; b.bz = b3; } };
      beams.push(b);
      if (beams.length > 40) beams.shift().done = true;
      return b;
    },

    debris(x, y, z, n = 6, color = 0x6a6470) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, sp = 3 + Math.random() * 9;
        debris.spawn(x + (Math.random() - 0.5), y + Math.random(), z + (Math.random() - 0.5), Math.cos(a) * sp, 5 + Math.random() * 12, Math.sin(a) * sp, 0.3 + Math.random() * 0.9, color, 1.6 + Math.random() * 1.6);
      }
    },

    dust(x, z, r = 3) {
      const n = load() > 0.7 ? 3 : Math.min(12, 4 + Math.round(r));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, d = Math.random() * r * 0.6;
        smoke.spawn(x + Math.cos(a) * d, 0.6 + Math.random(), z + Math.sin(a) * d, Math.cos(a) * r * 1.4, 0.6 + Math.random() * 1.5, Math.sin(a) * r * 1.4,
          1 + Math.random() * 1.2, r * 0.6, r * 1.6, 0x857c8c, 0.55, T.dust, -0.2, 2.2, 0, 0x4a4652, Math.random() * 6, (Math.random() - 0.5), 1.4);
      }
    },

    number(x, y, z, amount, crit = false) {
      if (suppressNumbers > 0) return;
      if (G.save?.settings?.damageNumbers === false) return;
      if (!(amount > 0)) return;
      const v = amount < 10 ? Math.round(amount * 10) / 10 : Math.round(amount);
      if (v <= 0) return;
      const str = v >= 10000 ? (v / 1000).toFixed(0) + 'K' : (amount < 10 && v % 1 ? v.toFixed(1) : String(v));
      if (numbers.length >= 48) { // recycle: drop the oldest non-crit
        let k = numbers.findIndex((n) => !n.crit && !n.text);
        if (k < 0) k = 0;
        numbers.splice(k, 1);
      }
      const c = rgb(crit ? 0xffd23f : 0xffffff);
      numbers.push({ str: crit ? str + '!' : str, x: x + (Math.random() - 0.5) * 1.2, y, z: z + (Math.random() - 0.5) * 0.6, vy: crit ? 7 : 5.5, t: 0, life: crit ? 0.85 : 0.65, size: crit ? 1.55 : 0.95, r: c.r, g: c.g, b: c.b, crit });
    },
    text(x, y, z, str, color = 0xffffff, scale = 1) {
      const c = rgb(color);
      numbers.push({ str: String(str).toUpperCase(), x, y, z, vy: 3.5, t: 0, life: 1.3, size: 1.3 * scale, r: c.r, g: c.g, b: c.b, text: true });
      if (numbers.length > 70) numbers.shift();
    },

    shake(a) { if (a > 0) G.cam?.shake(a * shakeMul()); },
    hitstop(s) { G.hitstop = Math.max(G.hitstop || 0, s); },
    flash(color = 0xffffff, alpha = 0.6, decay = 3) {
      ensureFlash(); if (!flashEl) return;
      flashEl.style.background = '#' + rgb(color).getHexString();
      flashA = Math.max(flashA, Math.min(1, alpha)); flashDecay = decay;
      flashEl.style.opacity = flashA.toFixed(3);
    },
    slowmo(scale = 0.3, dur = 0.5) {
      if (!slow || scale <= slow.scale) slow = { scale, left: Math.max(dur, slow?.left || 0) };
      else slow.left = Math.max(slow.left, dur);
      G.timeScale = slow.scale;
    },

    nuke(x, z) {
      fx.flash(0xffffff, 1, 1.4);
      fx.shake(0.9);
      fx.slowmo(0.35, 0.6);
      add.spawn(x, 3, z, 0, 0, 0, 0.6, 20, 90, 0xffffff, 1, T.glow);
      add.spawn(x, 0.2, z, 0, 0, 0, 0.9, 6, 120, 0xfff0c0, 1, T.shock, 0, 0, 1, 0xff8040);
      add.spawn(x, 0.2, z, 0, 0, 0, 1.3, 4, 80, 0xffffff, 0.8, T.ring, 0, 0, 1);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.283;
        timers.push({ t: 0.05 + i * 0.06, fn: () => fx.explode(x + Math.cos(a) * 14, z + Math.sin(a) * 14, 5, 'player') });
      }
      fx.explode(x, z, 7, 'player');
      const list = G.enemies?.list;
      if (list) {
        suppressNumbers++;
        const snapshot = list.slice();
        for (const e of snapshot) {
          if (e.dead) continue;
          const dx = e.x - x, dz = e.z - z;
          if (Math.abs(dx) > 34 || dz < -52 || dz > 30) continue;
          if (e.boss) hitEnemy(e, 250, { noCrit: true, ox: x, oz: z, knock: 0 });
          else hitEnemy(e, e.hp * 20 + 5000, { noCrit: true, ox: x, oz: z, knock: 3 });
        }
        suppressNumbers--;
      }
      G.city?.damageCircle?.(x, z, 26, 140, x, z);
    },

    shadow(obj, r = 2) {
      const h = { obj, r, removed: false, remove() { h.removed = true; } };
      shadows.push(h);
      return h;
    },

    reset() {
      add.clear(); smoke.clear(); debris.clear();
      telegraphs.length = 0; beams.length = 0; numbers.length = 0; shadows.length = 0; timers.length = 0;
      slow = null; G.timeScale = 1; flashA = 0; if (flashEl) flashEl.style.opacity = '0';
      suppressNumbers = 0;
    },
    stats() { return { add: add.n, smoke: smoke.n, debris: debris.n, numbers: numbers.length, telegraphs: telegraphs.length, beams: beams.length }; },
  };

  function drawString(str, x, y, z, size, r, g, b, a) {
    const adv = atlas.adv;
    let w = 0;
    for (let i = 0; i < str.length; i++) w += adv[(str.charCodeAt(i) - 32) & 127] || 0.6;
    let off = -w * size * 0.5;
    for (let i = 0; i < str.length; i++) {
      const k = (str.charCodeAt(i) - 32) & 127, ad = (adv[k] || 0.6) * size;
      if (k > 0 && k < 96) topL.push(x, y, z, size, size, 0, 0, r, g, b, a, -1 - k, off + ad * 0.5, 0, 0);
      off += ad;
    }
  }

  // ---- juice from events ------------------------------------------------------
  const ev = G.events;
  ev.on('enemyHit', (e, amount, info) => {
    if (!e) return;
    const top = (e.y || 0) + (e.r || 1) * 1.6 + 1;
    fx.number(e.x, top, e.z, amount, info?.crit);
    if (hitSparkBudget-- > 0) fx.spark(e.x, (e.y || 0) + (e.r || 1), e.z, info?.crit ? 5 : 2, info?.crit ? 0xffe070 : 0xffffff);
  });
  ev.on('enemyKilled', (e) => {
    if (!e || e.silent || e.boss) return;
    if (kTick++ > 24) return;
    const def = e.def || {};
    const col = def.fxColor ?? def.color ?? def.parts?.[0]?.color ?? 0xffa040;
    const r = e.r || 1, y = (e.y || 0) + r;
    const c = rgb(col).getHex();
    add.spawn(e.x, y, e.z, 0, 0, 0, 0.18, r * 2.5, r * 4, 0xffffff, 0.9, T.glow, 0, 0, 0, c);
    add.spawn(e.x, 0.12, e.z, 0, 0, 0, 0.25, r, r * 3.5, c, 0.7, T.ring, 0, 0, 1);
    const ns = load() > 0.7 ? 3 : 7;
    for (let i = 0; i < ns; i++) {
      const a = Math.random() * 6.283, sp = 6 + Math.random() * 10;
      add.spawn(e.x, y, e.z, Math.cos(a) * sp, 3 + Math.random() * 8, Math.sin(a) * sp, 0.3 + Math.random() * 0.3, 0.2, 0.08, c, 1, T.streak, 20, 1.5, 2, 0xffffff);
    }
    if (debris.n < debris.cap * 0.7) fx.debris(e.x, y, e.z, e.air ? 2 : 3, c);
    smoke.spawn(e.x, y, e.z, 0, 1.5, 0, 0.9, r * 1.2, r * 2.6, 0x3a3436, 0.5, T.smoke, 0, 1, 0, 0x1a1618, Math.random() * 6, 1, 1.5);
    if (e.elite) fx.explode(e.x, e.z, r * 1.8, 'player');
  });
  ev.on('bossKilled', (e) => {
    if (!e) return;
    const x = e.x, z = e.z, r = Math.max(3, e.r || 3);
    fx.hitstop(0.12);
    fx.slowmo(0.3, 1.3);
    fx.flash(0xfff4e0, 0.75, 1.6);
    for (let i = 0; i < 9; i++) {
      timers.push({ t: i * 0.14, fn: () => {
        const a = Math.random() * 6.283, d = Math.random() * r * 1.6;
        fx.explode(x + Math.cos(a) * d, z + Math.sin(a) * d, r * (0.6 + Math.random() * 0.5), 'player');
      } });
    }
    timers.push({ t: 1.35, fn: () => {
      fx.explode(x, z, r * 2.6, 'player'); fx.flash(0xffffff, 0.9, 1.8); fx.shake(0.9);
      fx.debris(x, 2, z, 24, 0x4a4040); fx.ring(x, z, r * 8, 0xffd080, 0.7);
    } });
  });
  ev.on('buildingDown', (b) => {
    if (!b) return;
    fx.debris(b.x, Math.min(b.height || 6, 10) * 0.6, b.z, Math.min(14, 4 + Math.round((b.size || 6) * 0.8)), b.color ?? 0x6a6470);
    fx.dust(b.x, b.z, Math.min(9, (b.size || 6) * 0.7));
  });
  ev.on('runStart', () => { if (G.player) fx.shadow(G.player, (G.player.r || 2) * 1.35); });
  ev.on('bossSpawned', (e) => { if (e) fx.shadow(e, (e.r || 3) * 1.3); });

  G.fx = fx;
  return fx;
}
