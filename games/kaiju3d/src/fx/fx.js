// Effects, 1997 PS1 style (ART_DIRECTION.md). OWNER: fx agent.
// Interface (all optional to call; keep them cheap):
//   update(dt, real)
//   explode(x, z, r, team)        flipbook fireball + soot + scorch + shock ring + pixel sparks + shake
//   spark(x, y, z, n, color)      2x2 pixel sparks + small impact star
//   ring(x, z, r, color, dur)     expanding stepped ground ring (shockwaves)
//   telegraph(x, z, r, dur, color) -> handle {cancel(), done, t, dur, progress}
//                                 striped hazard circle that fills up over dur, blinks at the end
//   telegraphLine(ax, az, bx, bz, w, dur, color) -> handle  (w = half width), with moving chevrons
//   beam(ax, ay, az, bx, by, bz, color, width, dur) -> handle {cancel(), set(ax..bz)}
//   debris(x, y, z, n, color)     textured low-poly chunks with gravity
//   dust(x, z, r)                 ground dust puffs
//   number(x, y, z, amount, crit) bitmap-font damage number (respects settings.damageNumbers)
//   text(x, y, z, str, color, scale)  bitmap-font popup
//   shake(a), hitstop(s), flash(color, alpha, decay), slowmo(scale, dur)
//   nuke(x, z)                    screen-clearing bomb pickup
//   shadow(obj, r) -> handle {remove()}  dithered blob shadow following obj.x/obj.z (drops when obj.dead)
//   glow(x, y, z, size, color, life)     one stepped additive flash
//   scorch(x, z, r)               ground burn decal
//   muzzle(x, y, z, size, color)  muzzle-flash flipbook (new, optional)
//   puff(x, y, z, size, color, life)     one smoke-puff flipbook rising (new, optional)
//   reset(), stats()
// Listens to events: enemyHit (numbers + sparks), enemyKilled (burst), playerHit (red numbers),
// bossKilled (explosion chain), buildingDown (debris + dust), runStart (player shadow),
// bossSpawned (boss shadow).
// Look: everything comes from the pixel atlas in sprites.js (stepped flipbooks, hard edges,
// limited palette); transparency is a dithered screen door; additive glow fades in 4 steps;
// enemy telegraphs are always red/orange/yellow (cool colours are remapped).
// Draw calls: at most 4 (additive sprites, solid sprites, overlay glyphs, debris chunks); empty layers skip.

import * as THREE from 'three';
import { G } from '../core/game.js';
import { hitEnemy } from '../core/combat.js';
import { SpriteLayer, T, FRAMES, getAtlas } from './sprites.js';

const _c = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };
function rgb(color) { _c.set(color ?? 0xffffff); return _c; }

// ---- particle pool (struct of arrays) -------------------------------------
// fields: x y z vx vy vz age life s0 s1 r g b r2 g2 b2 a tile grav drag mode rot rotV fade nf
const PF = 25;
class Particles {
  constructor(layer, cap) { this.layer = layer; this.cap = cap; this.n = 0; this.d = new Float32Array(cap * PF); }
  // mode: 0 billboard, 1 ground, 2 streak, 4 screen pixels (size in px). nf: flipbook frames.
  // fade: 0 = none (the flipbook does the work), k = alpha * (1-t)^k. Returns offset or -1.
  spawn(x, y, z, vx, vy, vz, life, s0, s1, color, alpha, tile, grav = 0, drag = 0, mode = 0, color2 = null, rot = 0, rotV = 0, fade = 0, nf = 1) {
    if (this.n >= this.cap) return -1;
    const d = this.d, o = this.n++ * PF;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz;
    d[o + 6] = 0; d[o + 7] = Math.max(0.02, life); d[o + 8] = s0; d[o + 9] = s1;
    const c = rgb(color); d[o + 10] = c.r; d[o + 11] = c.g; d[o + 12] = c.b;
    if (color2 !== null) rgb(color2);
    d[o + 13] = _c.r; d[o + 14] = _c.g; d[o + 15] = _c.b;
    d[o + 16] = alpha; d[o + 17] = tile; d[o + 18] = grav; d[o + 19] = drag; d[o + 20] = mode;
    d[o + 21] = rot; d[o + 22] = rotV; d[o + 23] = fade; d[o + 24] = nf;
    return o;
  }
  delay(o, s) { if (o >= 0) this.d[o + 6] = -s; }
  tint(o, k) { if (o >= 0) { const d = this.d; d[o + 10] *= k[0]; d[o + 11] *= k[1]; d[o + 12] *= k[2]; d[o + 13] *= k[0]; d[o + 14] *= k[1]; d[o + 15] *= k[2]; } }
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
      if (dt > 0 && d[o + 6] > 0) {
        const dr = Math.exp(-d[o + 19] * dt);
        d[o + 3] *= dr; d[o + 5] *= dr; d[o + 4] = d[o + 4] * dr - d[o + 18] * dt;
        d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
        if (d[o + 1] < 0.05 && d[o + 18] > 0) { d[o + 1] = 0.05; d[o + 4] *= -0.35; d[o + 3] *= 0.6; d[o + 5] *= 0.6; }
        d[o + 21] += d[o + 22] * dt;
      }
    }
    for (let i = 0; i < this.n; i++) {
      const o = i * PF;
      if (d[o + 6] < 0) continue; // delayed
      const t = d[o + 6] / d[o + 7];
      const size = d[o + 8] + (d[o + 9] - d[o + 8]) * t;
      const fp = d[o + 23];
      const a = d[o + 16] * (fp === 0 ? 1 : fp === 1 ? 1 - t : Math.pow(1 - t, fp));
      const ts = t < 0.34 ? 0 : t < 0.67 ? 0.5 : 1; // colour changes in steps, like a palette swap
      const r = d[o + 10] + (d[o + 13] - d[o + 10]) * ts, g = d[o + 11] + (d[o + 14] - d[o + 11]) * ts, b = d[o + 12] + (d[o + 15] - d[o + 12]) * ts;
      const nf = d[o + 24];
      const tile = nf > 1 ? d[o + 17] + Math.min(nf - 1, Math.floor(t * nf)) : d[o + 17];
      const mode = d[o + 20];
      if (mode === 4) {
        const s = Math.max(1, Math.round(size)), h = -(s >> 1);
        L.push(d[o], d[o + 1], d[o + 2], s, s, 0, 4, r, g, b, a, tile, h, h, 0);
      } else if (mode === 2) {
        const k = 0.045;
        L.push(d[o], d[o + 1], d[o + 2], size * 0.6, size, 0, 2, r, g, b, a, tile, d[o] - d[o + 3] * k, d[o + 1] - d[o + 4] * k, d[o + 2] - d[o + 5] * k);
      } else L.push(d[o], d[o + 1], d[o + 2], size, size, d[o + 21], mode, r, g, b, a, tile);
    }
  }
  clear() { this.n = 0; }
}

// ---- debris: textured low-poly chunks (instanced, lit, flat shaded) --------------
function chunkGeometry() {
  // a box with its 8 corners pushed around: an irregular 12-triangle rock/concrete lump
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const p = g.getAttribute('position'), map = new Map();
  let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.sign(p.getX(i))},${Math.sign(p.getY(i))},${Math.sign(p.getZ(i))}`;
    if (!map.has(key)) map.set(key, [r() * 0.5, r() * 0.45, r() * 0.5]);
    const j = map.get(key);
    p.setXYZ(i, p.getX(i) + j[0], p.getY(i) + j[1], p.getZ(i) + j[2]);
  }
  // map every face onto the atlas' concrete tile
  const a = getAtlas(), u = g.getAttribute('uv'), k = T.chunk * 4;
  for (let i = 0; i < u.count; i++) u.setXY(i, a.uv[k] + u.getX(i) * a.uv[k + 2] * 0.5, a.uv[k + 1] + u.getY(i) * a.uv[k + 3] * 0.5);
  g.computeVertexNormals();
  return g;
}
class Debris {
  constructor(scene, cap) {
    this.cap = cap; this.n = 0;
    this.mesh = new THREE.InstancedMesh(chunkGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff, map: getAtlas().tex, flatShading: true }), cap);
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
      // shrink away in two hard steps at the end instead of a smooth scale-out
      const sc = d[o + 13] * (t > 0.9 ? 0.35 : t > 0.8 ? 0.7 : 1);
      this.q.setFromEuler(this.e.set(d[o + 6], d[o + 7], d[o + 8]));
      this.m.compose(this.p.set(d[o], d[o + 1], d[o + 2]), this.q, this.s.set(sc, sc * 0.7, sc * 0.9));
      mesh.setMatrixAt(i, this.m);
      mesh.setColorAt(i, _c.setRGB(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]));
    }
    mesh.count = this.n;
    mesh.visible = this.n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.n = 0; this.mesh.count = 0; this.mesh.visible = false; }
}

// enemy telegraphs must read as danger: red / orange / yellow only (ART_DIRECTION.md).
// Cool hues (cyan, blue, purple, magenta) are pulled to orange-red; green (friendly drops) stays.
function warm(color) {
  _c.set(color ?? 0xff2020);
  _c.getHSL(_hsl);
  if (_hsl.h > 0.45 && _hsl.h < 0.94) _c.setHSL(_hsl.h < 0.7 ? 0.08 : 0.97, 1, 0.55);
  return _c.getHex();
}

const TEAM_ENEMY = [1, 0.72, 0.6];
const NUM_CAP = 40;

export function createFX() {
  const scene = G.scene;
  const atlas = getAtlas();
  const addL = new SpriteLayer(scene, 3200, { additive: true, renderOrder: 5 });
  const solidL = new SpriteLayer(scene, 2200, { additive: false, renderOrder: 4 });
  const topL = new SpriteLayer(scene, 900, { additive: false, depthTest: false, renderOrder: 20 });
  const add = new Particles(addL, 2600);
  const solid = new Particles(solidL, 1500);
  const debris = new Debris(scene, 450);

  const telegraphs = [], beams = [], shadows = [], timers = [];
  // floating numbers / text: fixed pool, no per-hit object allocation
  const nums = []; for (let i = 0; i < 72; i++) nums.push({ live: false, str: '', x: 0, y: 0, z: 0, t: 0, life: 1, s: 1, rise: 14, jx: 0, r: 1, g: 1, b: 1, kind: 0 });
  let numLive = 0;
  let flashEl = null, flashA = 0, flashDecay = 3, flashHold = 0, flashShown = -1;
  let slow = null; // { scale, left }
  let suppressNumbers = 0;
  let kTick = 0; // per-frame budget for event bursts
  let hitSparkBudget = 0;
  let frame = 0;

  const shakeMul = () => { const s = G.save?.settings?.shake; return s === false ? 0 : s === true || s === undefined ? 1 : +s; };
  const distToPlayer = (x, z) => (G.player ? Math.hypot(G.player.x - x, G.player.z - z) : 0);
  const load = () => Math.max(add.n / add.cap, solid.n / solid.cap); // 0..1 how busy

  function ensureFlash() {
    if (flashEl || typeof document === 'undefined') return;
    flashEl = document.createElement('div');
    // flat colour frame, no blur or blend tricks: it steps down in quarters
    flashEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;z-index:5';
    document.body.appendChild(flashEl);
  }

  // polygon ring of n ground quads: the PS1 way to draw a circle outline
  function polyRing(layer, x, z, r, th, n, cr, cg, cb, a, mode = 1) {
    const step = 6.2832 / n, seg = 2 * r * Math.sin(step / 2) + th * 0.6;
    for (let i = 0; i < n; i++) {
      const ang = i * step;
      layer.push(x + Math.cos(ang) * r, 0.11, z + Math.sin(ang) * r, th, seg, ang, mode, cr, cg, cb, a, T.square);
    }
  }

  function getNum() {
    for (let i = 0; i < nums.length; i++) if (!nums[i].live) return nums[i];
    // full: recycle the oldest plain number
    let best = null;
    for (const n of nums) if (n.kind === 0 && (!best || n.t > best.t)) best = n;
    return best || nums[0];
  }
  function spawnNum(str, x, y, z, color, kind, s, life, rise) {
    if (kind !== 3 && numLive >= NUM_CAP) {
      let best = null; for (const n of nums) if (n.live && n.kind === 0 && (!best || n.t > best.t)) best = n;
      if (!best) return; best.live = false; numLive--;
    }
    const n = getNum();
    if (!n.live) numLive++;
    const c = rgb(color);
    n.live = true; n.str = str; n.x = x; n.y = y; n.z = z; n.t = 0; n.life = life; n.s = s; n.rise = rise;
    n.jx = kind === 3 ? 0 : ((Math.random() * 13) | 0) - 6; n.r = c.r; n.g = c.g; n.b = c.b; n.kind = kind;
  }

  function drawString(str, x, y, z, s, ox, oy, r, g, b, a) {
    const adv = atlas.adv, gw = atlas.gw;
    let w = 1;
    for (let i = 0; i < str.length; i++) { const k = str.charCodeAt(i) - 32; w += adv[k >= 0 && k < 96 ? k : 31]; }
    let off = ox - ((w * s) >> 1);
    for (let i = 0; i < str.length; i++) {
      let k = str.charCodeAt(i) - 32; if (k < 0 || k >= 96) k = 31;
      if (k > 0) topL.push(x, y, z, gw[k] * s, 9 * s, 0, 4, r, g, b, a, -1 - k, off, oy, 0);
      off += adv[k] * s;
    }
  }

  const fx = {
    update(dt, real) {
      if (real === undefined) real = dt;
      kTick = 0; hitSparkBudget = 14; frame++;
      for (let i = timers.length - 1; i >= 0; i--) { // explosion chains run on game time
        const t = timers[i]; t.t -= dt;
        if (t.t <= 0) { timers.splice(i, 1); t.fn(); }
      }
      if (slow) { // slow motion runs on real time
        slow.left -= real;
        if (slow.left <= 0) { slow = null; G.timeScale = 1; } else G.timeScale = slow.left < 0.25 ? slow.scale + (1 - slow.scale) * (1 - slow.left / 0.25) : slow.scale;
      }
      if (flashEl) {
        if (flashHold > 0) flashHold -= real; else flashA = Math.max(0, flashA - real * flashDecay);
        const shown = Math.ceil(flashA * 4 - 0.01) / 4; // hard steps: 1, .75, .5, .25, 0
        if (shown !== flashShown) { flashShown = shown; flashEl.style.opacity = String(shown); }
      }
      const time = G.time || 0;
      addL.begin(); solidL.begin(); topL.begin();
      // dithered blob shadows first (under everything)
      for (let i = shadows.length - 1; i >= 0; i--) {
        const s = shadows[i], o = s.obj;
        if (s.removed || !o || o.dead) { shadows.splice(i, 1); continue; }
        const lift = Math.max(0, (o.y || 0));
        const k = 1 / (1 + lift * 0.06), sz = s.r * 2.2 * (0.8 + 0.2 * k);
        solidL.push(o.x, 0.07, o.z, sz, sz, 0, 1, 1, 1, 1, 0.55 + 0.45 * k, T.shadow);
      }
      add.update(dt); solid.update(dt); debris.update(dt);
      // telegraphs: striped hazard fill, polygon rim, growing fill, blink before impact
      for (let i = telegraphs.length - 1; i >= 0; i--) {
        const h = telegraphs[i];
        if (h.done) { telegraphs.splice(i, 1); continue; }
        h.t += dt;
        const p = Math.min(1, h.t / h.dur); h.progress = p;
        const blink = p > 0.75 && (Math.floor(time * 14) & 1);
        const c = rgb(h.color), cr = c.r, cg = c.g, cb = c.b;
        if (h.line) {
          const { ax, az, bx, bz, w } = h;
          const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 0.01, rot = Math.atan2(dz, dx), ux = dx / L, uz = dz / L;
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          solidL.push(mx, 0.09, mz, L, w * 2, rot, 3, cr, cg, cb, 0.6, T.square);
          const th = Math.min(0.5, 0.2 + w * 0.15), nx = -uz * (w - th / 2), nz = ux * (w - th / 2);
          const ea = blink ? 1 : 0.95, er = blink ? 1 : cr, eg = blink ? 1 : cg, eb = blink ? 0.6 : cb;
          solidL.push(mx + nx, 0.1, mz + nz, L, th, rot, 1, er, eg, eb, ea, T.square);
          solidL.push(mx - nx, 0.1, mz - nz, L, th, rot, 1, er, eg, eb, ea, T.square);
          const fl = L * p;
          addL.push(ax + ux * fl / 2, 0.11, az + uz * fl / 2, fl, w * 2, rot, 1, cr, cg * 0.7, cb * 0.5, 0.5, T.square);
          // chevrons running toward the far end
          const cs = Math.max(1.1, Math.min(2.6, w * 1.6)), gap = cs * 2.2;
          const nC = Math.min(18, Math.floor(L / gap));
          const sh = (time * 9) % gap;
          for (let k = 0; k < nC; k++) {
            const dd = k * gap + sh; if (dd > L - cs * 0.5) continue;
            addL.push(ax + ux * dd, 0.12, az + uz * dd, cs, cs * 1.3, rot, 1, 1, cg * 0.8 + 0.2, cb * 0.4, 1, T.chevron);
          }
        } else {
          const { x, z, r } = h;
          solidL.push(x, 0.09, z, r * 2, r * 2, 0, 3, cr, cg, cb, 0.6, T.teleDisc);
          const n = r < 3 ? 12 : r < 8 ? 18 : 28, th = Math.min(0.7, 0.25 + r * 0.03);
          polyRing(solidL, x, z, r - th / 2, th, n, blink ? 1 : cr, blink ? 1 : cg, blink ? 0.6 : cb, 1);
          addL.push(x, 0.1, z, r * 2 * p, r * 2 * p, 0, 1, cr, cg * 0.7, cb * 0.5, 0.5, T.teleDisc);
          if (p > 0.05) polyRing(addL, x, z, r * p, th * 0.8, n, 1, 0.85, 0.4, 0.75);
        }
        if (h.t >= h.dur) h.done = true;
      }
      // beams: hard-banded quad, white core, flickering width in steps, muzzle + impact flipbooks
      for (let i = beams.length - 1; i >= 0; i--) {
        const b = beams[i];
        b.t += dt;
        if (b.done || b.t >= b.dur) { beams.splice(i, 1); b.done = true; continue; }
        const k = b.t / b.dur, a = k > 0.6 ? 0.5 : 1;
        const jit = ((frame + i) & 2) ? 1.2 : 1;
        const c = rgb(b.color);
        const w = b.width * jit * (k > 0.6 ? 0.6 : 1);
        addL.push(b.ax, b.ay, b.az, w * 1.2, w * 3.2, 0, 2, c.r, c.g, c.b, a, T.beam, b.bx, b.by, b.bz);
        addL.push(b.ax, b.ay, b.az, w * 0.4, w * 1.1, 0, 2, 1, 1, 1, a, T.beam, b.bx, b.by, b.bz);
        const f = (frame >> 1) & 3;
        addL.push(b.bx, b.by, b.bz, w * 4.5, w * 4.5, 0, 0, c.r, c.g, c.b, a, T.star + f);
        addL.push(b.ax, b.ay, b.az, w * 3, w * 3, 0, 0, 1, 1, 1, a * 0.75, T.muzzle + (f & 1));
      }
      // floating numbers and text, pixel exact
      for (let i = 0; i < nums.length; i++) {
        const n = nums[i]; if (!n.live) continue;
        n.t += dt > 0 ? dt : real * (G.state === 'play' ? 0 : 0);
        if (n.t >= n.life) { n.live = false; numLive--; continue; }
        const k = n.t / n.life;
        const e = 1 - (1 - Math.min(1, k * 2.5)) ** 2;
        let s = n.s;
        if (n.kind === 1 && n.t < 0.07) s = n.s + 1; // crits slam in one size bigger for a few frames
        const a = k > 0.72 ? (1 - k) / 0.28 : 1;
        drawString(n.str, n.x, n.y, n.z, s, n.jx, Math.round(e * n.rise), n.r, n.g, n.b, a);
      }
      const fog = G.scene.fog;
      addL.end(fog, time); solidL.end(fog, time); topL.end(null, time);
    },

    glow(x, y, z, size, color = 0xffffff, life = 0.2) { add.spawn(x, y, z, 0, 0, 0, life, size, size * 1.2, color, 1, T.glow, 0, 0, 0, null, 0, 0, 1); },
    scorch(x, z, r) { solid.spawn(x, 0.06, z, 0, 0, 0, 7, r * 2.2, r * 2.3, 0xffffff, 1, Math.random() < 0.5 ? T.scorch : T.scorch2, 0, 0, 1, null, Math.random() * 6, 0, 0.5); },
    muzzle(x, y, z, size = 1.5, color = 0xffffff) { add.spawn(x, y, z, 0, 0, 0, 0.1, size, size, color, 1, T.muzzle, 0, 0, 0, null, 0, 0, 0, FRAMES.muzzle); },
    puff(x, y, z, size = 1.5, color = 0x5a5060, life = 0.9) {
      solid.spawn(x, y, z, (Math.random() - 0.5) * 1.5, 1.6 + Math.random() * 1.5, (Math.random() - 0.5) * 1.5, life, size * 0.7, size * 1.5, color, 1, T.smoke, -0.3, 1.2, 0, null, 0, 0, 0, FRAMES.smoke);
    },

    explode(x, z, r = 3, team = 'player') {
      r = Math.max(0.6, r);
      const busy = load() > 0.7 ? 0.4 : 1;
      const enemy = team === 'enemy';
      const hot = enemy ? 0xffa060 : 0xffe080;
      // a hard flash disc for 2-3 frames, then the flipbook fireballs
      add.spawn(x, r * 0.5, z, 0, 0, 0, 0.1, r * 3, r * 3.4, hot, 1, T.glow);
      const f0 = solid.spawn(x, r * 0.75, z, 0, r * 0.35, 0, 0.5 + r * 0.03, r * 2.4, r * 3.1, 0xffffff, 1, T.fire, 0, 0, 0, null, 0, 0, 0, FRAMES.fire);
      if (enemy) solid.tint(f0, TEAM_ENEMY);
      const nb = Math.min(5, Math.round((1 + r * 0.6) * busy));
      for (let i = 0; i < nb; i++) {
        const a = Math.random() * 6.283, d = r * (0.45 + Math.random() * 0.45);
        const o = solid.spawn(x + Math.cos(a) * d, r * (0.35 + Math.random() * 0.7), z + Math.sin(a) * d * 0.8, Math.cos(a) * r * 0.6, 1 + Math.random() * r * 0.5, Math.sin(a) * r * 0.6,
          0.4 + Math.random() * 0.15, r * (1.1 + Math.random() * 0.6), r * (1.5 + Math.random() * 0.6), 0xffffff, 1, T.fire, 0, 2, 0, null, 0, 0, 0, FRAMES.fire);
        solid.delay(o, 0.04 + i * 0.06);
        if (enemy) solid.tint(o, TEAM_ENEMY);
      }
      // soot rising out of the fire
      const nm = Math.min(6, Math.round((1 + r * 0.6) * busy));
      for (let i = 0; i < nm; i++) {
        const a = Math.random() * 6.283, d = Math.random() * r * 0.6;
        const o = solid.spawn(x + Math.cos(a) * d, r * (0.8 + Math.random() * 0.6), z + Math.sin(a) * d, Math.cos(a) * r * 0.3, 2 + Math.random() * 2, Math.sin(a) * r * 0.3,
          1 + Math.random() * 0.6, r * 1.1, r * 2.2, 0x40384a, 1, T.smoke, -0.4, 1.2, 0, null, 0, 0, 0, FRAMES.smoke);
        solid.delay(o, 0.28 + Math.random() * 0.2);
      }
      // 2x2 pixel sparks: white -> yellow -> orange in palette steps
      const ns = Math.min(18, Math.round((6 + r * 2) * busy));
      for (let i = 0; i < ns; i++) {
        const a = Math.random() * 6.283, sp = 8 + Math.random() * 10 + r * 2.5, up = 4 + Math.random() * 12;
        add.spawn(x, 0.8, z, Math.cos(a) * sp, up, Math.sin(a) * sp, 0.4 + Math.random() * 0.45, 2, 2, 0xfff4c0, 1, T.square, 22, 1.5, 4, enemy ? 0xff3010 : 0xff8a1e);
      }
      add.spawn(x, 0.12, z, 0, 0, 0, 0.36, r * 0.8, r * 3.6, hot, 1, T.shock, 0, 0, 1, null, 0, 0, 0, FRAMES.shock);
      fx.scorch(x, z, r * 0.9);
      if (r >= 2.5) fx.debris(x, 0.8, z, Math.min(10, Math.round(r * busy)), 0x5a5458);
      const d = distToPlayer(x, z);
      fx.shake(Math.min(0.55, r * 0.035) * Math.max(0, 1 - d / 60));
    },

    spark(x, y, z, n = 4, color = 0xffffff) {
      if (load() > 0.85) n = Math.min(n, 2);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, sp = 7 + Math.random() * 10;
        add.spawn(x, y, z, Math.cos(a) * sp, 2 + Math.random() * 7, Math.sin(a) * sp, 0.2 + Math.random() * 0.2, 2, 2, 0xffffff, 1, T.square, 18, 2, 4, color);
      }
      add.spawn(x, y, z, 0, 0, 0, 0.12, 1.4, 1.4, color, 1, T.star, 0, 0, 0, null, 0, 0, 0, FRAMES.star);
    },

    ring(x, z, r = 4, color = 0xffffff, dur = 0.35) {
      add.spawn(x, 0.12, z, 0, 0, 0, Math.max(0.05, dur), r * 0.4, r * 2, color, 1, T.shock, 0, 0, 1, null, 0, 0, 0, FRAMES.shock);
    },

    telegraph(x, z, r, dur = 1, color = 0xff2020) {
      const h = { x, z, r, dur: Math.max(0.05, dur), t: 0, color: warm(color), done: false, progress: 0, cancel() { h.done = true; } };
      telegraphs.push(h);
      return h;
    },
    telegraphLine(ax, az, bx, bz, w = 1, dur = 1, color = 0xff2020) {
      const h = { line: true, ax, az, bx, bz, w, dur: Math.max(0.05, dur), t: 0, color: warm(color), done: false, progress: 0, cancel() { h.done = true; } };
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
        debris.spawn(x + (Math.random() - 0.5), y + Math.random(), z + (Math.random() - 0.5), Math.cos(a) * sp, 5 + Math.random() * 12, Math.sin(a) * sp, 0.35 + Math.random() * 0.9, color, 1.6 + Math.random() * 1.6);
      }
    },

    dust(x, z, r = 3) {
      const n = load() > 0.7 ? 3 : Math.min(10, 3 + Math.round(r));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, d = Math.random() * r * 0.6;
        const o = solid.spawn(x + Math.cos(a) * d, 0.5 + Math.random() * 0.8, z + Math.sin(a) * d, Math.cos(a) * r * 1.3, 0.5 + Math.random() * 1.4, Math.sin(a) * r * 1.3,
          0.8 + Math.random() * 0.7, r * 0.7, r * 1.6, 0x8a8074, 1, T.dust, -0.2, 2.2, 0, null, 0, 0, 0, FRAMES.dust);
        solid.delay(o, Math.random() * 0.12);
      }
    },

    number(x, y, z, amount, crit = false) { numberK(x, y, z, amount, crit ? 1 : 0); },
    text(x, y, z, str, color = 0xffffff, scale = 1) {
      const s0 = String(str).toUpperCase();
      let s = scale >= 1.4 ? 2 : 1;
      const lw = G.look?.lowW || 256;
      if (s === 2 && s0.length * 12 > lw * 0.85) s = 1;
      spawnNum(s0, x, y, z, color, 3, s, 1.3, 22);
    },

    shake(a) { if (a > 0) G.cam?.shake(a * shakeMul()); },
    hitstop(s) { G.hitstop = Math.max(G.hitstop || 0, s); },
    flash(color = 0xffffff, alpha = 0.6, decay = 3) {
      ensureFlash(); if (!flashEl) return;
      flashEl.style.background = '#' + rgb(color).getHexString();
      flashA = Math.max(flashA, Math.min(1, alpha)); flashDecay = decay; flashHold = 0.05;
      flashShown = -1;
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
      add.spawn(x, 3, z, 0, 0, 0, 0.5, 30, 90, 0xffffff, 1, T.glow, 0, 0, 0, null, 0, 0, 1);
      add.spawn(x, 0.2, z, 0, 0, 0, 0.9, 6, 120, 0xfff0c0, 1, T.shock, 0, 0, 1, 0xff8040, 0, 0, 0, FRAMES.shock);
      add.spawn(x, 0.2, z, 0, 0, 0, 1.3, 4, 80, 0xffffff, 1, T.shock, 0, 0, 1, null, 0, 0, 0, FRAMES.shock);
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
      add.clear(); solid.clear(); debris.clear();
      for (const h of telegraphs) h.done = true; for (const b of beams) b.done = true;
      telegraphs.length = 0; beams.length = 0; shadows.length = 0; timers.length = 0;
      for (const n of nums) n.live = false; numLive = 0;
      slow = null; G.timeScale = 1; flashA = 0; flashHold = 0; flashShown = -1; if (flashEl) flashEl.style.opacity = '0';
      suppressNumbers = 0;
    },
    stats() { return { add: add.n, solid: solid.n, smoke: solid.n, debris: debris.n, numbers: numLive, telegraphs: telegraphs.length, beams: beams.length, shadows: shadows.length }; },
  };

  // kind: 0 normal (white), 1 crit (yellow, 2x, "!"), 2 player damage (red)
  function numberK(x, y, z, amount, kind) {
    if (suppressNumbers > 0) return;
    if (G.save?.settings?.damageNumbers === false) return;
    if (!(amount > 0)) return;
    const v = amount < 10 ? Math.round(amount * 10) / 10 : Math.round(amount);
    if (v <= 0) return;
    const str = v >= 10000 ? (v / 1000).toFixed(0) + 'K' : (amount < 10 && v % 1 ? v.toFixed(1) : String(v));
    if (kind === 1) spawnNum(str + '!', x, y, z, 0xffd400, 1, 2, 0.8, 18);
    else if (kind === 2) spawnNum('-' + str, x, y, z, 0xff2a1a, 2, 2, 0.9, 16);
    else spawnNum(str, x, y, z, 0xffffff, 0, 1, 0.6, 12);
  }

  // ---- juice from events ------------------------------------------------------
  const ev = G.events;
  ev.on('enemyHit', (e, amount, info) => {
    if (!e) return;
    const top = (e.y || 0) + (e.r || 1) * 1.6 + 1;
    numberK(e.x, top, e.z, amount, info?.crit ? 1 : 0);
    if (hitSparkBudget-- > 0) fx.spark(e.x, (e.y || 0) + (e.r || 1), e.z, info?.crit ? 5 : 2, info?.crit ? 0xffd400 : 0xffae42);
  });
  ev.on('playerHit', (amount) => {
    const p = G.player; if (!p) return;
    numberK(p.x, (p.y || 0) + (p.r || 2) * 2 + 3, p.z, amount, 2);
  });
  ev.on('enemyKilled', (e) => {
    if (!e || e.silent || e.boss) return;
    if (kTick++ > 24) return;
    const def = e.def || {};
    const col = def.fxColor ?? def.color ?? def.parts?.[0]?.color ?? 0xffa040;
    const r = e.r || 1, y = (e.y || 0) + r;
    const c = rgb(col).getHex();
    add.spawn(e.x, y, e.z, 0, 0, 0, 0.22, r * 3, r * 3.6, 0xffffff, 1, T.pop, 0, 0, 0, c, 0, 0, 0, FRAMES.pop);
    solid.spawn(e.x, y + r * 0.3, e.z, 0, r * 0.6, 0, 0.42, r * 2, r * 2.6, 0xffffff, 1, T.fire, 0, 0, 0, null, 0, 0, 0, FRAMES.fire);
    const ns = load() > 0.7 ? 3 : 7;
    for (let i = 0; i < ns; i++) {
      const a = Math.random() * 6.283, sp = 6 + Math.random() * 9;
      add.spawn(e.x, y, e.z, Math.cos(a) * sp, 3 + Math.random() * 8, Math.sin(a) * sp, 0.3 + Math.random() * 0.3, 2, 2, 0xffffff, 1, T.square, 20, 1.5, 4, c);
    }
    if (debris.n < debris.cap * 0.7) fx.debris(e.x, y, e.z, e.air ? 2 : 3, c);
    const o = solid.spawn(e.x, y + r, e.z, 0, 1.6, 0, 0.9, r * 1.2, r * 2.4, 0x40384a, 1, T.smoke, 0, 1, 0, null, 0, 0, 0, FRAMES.smoke);
    solid.delay(o, 0.2);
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
      fx.debris(x, 2, z, 24, 0x5a5050); fx.ring(x, z, r * 8, 0xffd080, 0.7);
    } });
  });
  ev.on('buildingDown', (b) => {
    if (!b) return;
    fx.debris(b.x, Math.min(b.height || 6, 10) * 0.6, b.z, Math.min(14, 4 + Math.round((b.size || 6) * 0.8)), b.color ?? 0x6a6470);
    fx.dust(b.x, b.z, Math.min(9, (b.size || 6) * 0.7));
  });
  ev.on('runStart', () => { if (G.player) fx.shadow(G.player, (G.player.r || 2) * 1.35); });
  ev.on('bossSpawned', (e) => { if (e) fx.shadow(e, (e.r || 3) * 1.3); });

  fx._atlas = atlas; // debug: the pixel atlas (canvas at fx._atlas.canvas)
  G.fx = fx;
  return fx;
}
