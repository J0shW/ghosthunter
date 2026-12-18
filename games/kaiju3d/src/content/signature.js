// Signature starting weapons, one per character (not offered to others).
// OWNER: characters agent. Imported by content/characters.js so they register.
import * as THREE from 'three';
import { registerWeapon, W } from '../systems/arsenal.js';
import { registerLook } from '../entities/shots.js';
import { G } from '../core/game.js';
import { hitEnemy, hitCircle, hitLine } from '../core/combat.js';
import { VFX, createBeam } from './models/characters/vfx.js';

const TAU = Math.PI * 2;
const lv = (w, arr) => arr[Math.min(arr.length - 1, w.level - 1)];
const sz = () => G.player?.stats.size || 1;
// mouth / muzzle point of the current character, world space
function muzzleDir(dx, dz, fwd, up) {
  const p = G.player, s = sz();
  return [p.x + dx * fwd * s, (up + (p.y || 0)) * s, p.z + dz * fwd * s];
}
function muzzle(fwd, up) {
  const p = G.player, s = sz();
  return [p.x + p.facingX * fwd * s, (up + (p.y || 0)) * s, p.z + p.facingZ * fwd * s];
}

registerLook('mote', [
  { geo: new THREE.OctahedronGeometry(0.55, 0), color: 0xe8fcff, emissive: 0x60e8ff },
  { geo: new THREE.OctahedronGeometry(0.3, 0), color: 0xffb0f0, emissive: 0xff60d0, pos: [-0.5, 0, 0] },
], 300);
registerLook('micro', [
  { geo: new THREE.CylinderGeometry(0.2, 0.2, 1.3, 6), color: 0xd8dde4, rot: [0, 0, Math.PI / 2] },
  { geo: new THREE.ConeGeometry(0.24, 0.45, 6), color: 0xf08a20, emissive: 0x803000, pos: [0.85, 0, 0], rot: [0, 0, -Math.PI / 2] },
  { geo: new THREE.ConeGeometry(0.22, 0.7, 6), color: 0xffd080, emissive: 0xffa020, pos: [-0.95, 0, 0], rot: [0, 0, Math.PI / 2] },
], 200);

// ---------------------------------------------------------------------------
// REX: Atomic Breath. A sweeping beam from the mouth along your facing.
registerWeapon({
  id: 'atomic_breath', name: 'Atomic Breath', icon: '☢️', color: 0xb6ff3a, character: 'rex',
  desc: 'Exhale a searing atomic beam that sweeps in front of you.',
  tags: ['beam', 'fire'], maxLevel: 8,
  levels: ['+Damage, longer beam', '+Duration', 'Beam sets targets ablaze', '+Damage, wider beam', 'Sweeps a wider arc', '-Cooldown, +Damage', 'Twin beams; the impact point erupts'],
  stats(L) {
    return {
      damage: [7, 9, 10, 11, 14, 15, 18, 20][L - 1], len: 15 + L * 1.1, width: L >= 5 ? 1.6 : 1.25,
      duration: 0.8 + Math.min(L, 3) * 0.12, cooldown: L >= 7 ? 2.5 : 3.0, sweep: L >= 6 ? 0.75 : 0.4,
      burn: L >= 4 ? 6 + L : 0, twin: L >= 8,
    };
  },
  init(w) { w.state = { t: 0, tick: 0, dur: 1, beams: [createBeam([0xffffff, 0xc8ff50, 0x50ff40]), createBeam([0xffffff, 0xc8ff50, 0x50ff40])], dir: 1 }; },
  update(w, dt) {
    const S = w.state, st = w.def.stats(w.level), p = G.player;
    if (S.t <= 0) {
      for (const b of S.beams) b.hide();
      w.cd -= dt;
      if (w.cd > 0) return;
      w.cd = W.cooldown(st.cooldown);
      S.dur = S.t = W.duration(st.duration);
      S.dir = -S.dir; S.tick = 0;
      const tg = G.enemies.nearest(p.x, p.z, st.len * Math.sqrt(W.st().area) * sz() + 2);
      S.target = tg; S.ang = tg ? Math.atan2(tg.z - p.z, tg.x - p.x) : Math.atan2(p.facingZ, p.facingX);
      G.audio?.sfx?.('beam');
    }
    S.t -= dt;
    p.pose('attack', 0.12);
    const k = 1 - S.t / S.dur;
    if (S.target && !S.target.dead) { // track the target slowly
      let d = Math.atan2(S.target.z - p.z, S.target.x - p.x) - S.ang;
      while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
      S.ang += Math.max(-1.6 * dt, Math.min(1.6 * dt, d));
    }
    const base = S.ang;
    p.aimAt(Math.cos(base), Math.sin(base), 0.15);
    const len = st.len * Math.sqrt(W.st().area) * sz(), width = st.width * W.st().area;
    const [mx, my, mz] = muzzleDir(Math.cos(base), Math.sin(base), p.def.mouth?.[0] ?? 3, p.def.mouth?.[1] ?? 6);
    const grow = Math.min(1, k * 6), fade = Math.min(1, S.t * 6);
    const n = st.twin ? 2 : 1;
    S.tick -= dt;
    const doTick = S.tick <= 0;
    if (doTick) S.tick = 0.12;
    for (let i = 0; i < 2; i++) {
      const b = S.beams[i];
      if (i >= n) { b.hide(); continue; }
      const off = n === 2 ? (i ? 0.22 : -0.22) : 0;
      const a = base + off + S.dir * st.sweep * (k - 0.5) * (n === 2 ? (i ? 1 : -1) : 1);
      const ex = p.x + Math.cos(a) * len * grow, ez = p.z + Math.sin(a) * len * grow;
      b.show(mx, my, mz, ex, 0.6, ez, width * fade, 1);
      if (G.frame % 2 === 0) {
        VFX.puff(ex, 0.8, ez, (Math.random() - 0.5) * 6, 4 + Math.random() * 4, (Math.random() - 0.5) * 6, 0.7, 0xc8ff50, 0.45, 1);
        G.fx?.dust?.(ex, ez, 1.5);
      }
      if (doTick) {
        const sx = p.x + Math.cos(a) * 2, sz2 = p.z + Math.sin(a) * 2;
        hitLine(sx, sz2, ex, ez, width, st.damage, { weapon: 'atomic_breath', knock: 0.35, element: 'fire', status: st.burn ? { burn: st.burn, burnTime: 2.5 } : undefined });
        if (st.twin && i === 0 && G.frame % 3 === 0) {
          hitCircle(ex, ez, 3 * W.st().area, st.damage * 0.8, { weapon: 'atomic_breath', knock: 0.8 });
          VFX.ring(ex, ez, 0.5, 3.5 * W.st().area, 0xc8ff50, 0.3);
        }
      }
    }
    if (S.t <= 0) for (const b of S.beams) b.hide();
  },
  dispose(w) { for (const b of w.state.beams || []) b.dispose(); },
});

// ---------------------------------------------------------------------------
// BRUTUS: Fist Slam. Alternating haymakers in front; every third is a ground pound.
registerWeapon({
  id: 'fist_slam', name: 'Fist Slam', icon: '👊', color: 0xff7a30, character: 'brutus',
  desc: 'Pound the street with stone fists. Every third blow sends out a shockwave.',
  tags: ['melee', 'area'], maxLevel: 8,
  levels: ['+Damage', '+Fist size', 'Shockwave stuns ground units', '+Damage, faster', 'Bigger shockwave', '+Damage, +Knockback', 'Shockwave every other blow'],
  stats(L) {
    return {
      damage: [16, 21, 24, 28, 33, 36, 42, 48][L - 1], r: L >= 3 ? 3.8 : 3.3, cooldown: L >= 5 ? 0.62 : 0.75,
      wave: L >= 6 ? 9.5 : 7.5, stun: L >= 4 ? 0.6 : 0, knock: L >= 7 ? 2.2 : 1.6, every: L >= 8 ? 2 : 3,
    };
  },
  init(w) { w.state = { n: 0, side: 1, pend: null }; },
  update(w, dt) {
    const P = w.state.pend;
    if (P) { P.t -= dt; if (P.t <= 0) { w.state.pend = null; if (!G.player.dead) slamLand(w, P); } }
    w.cd -= dt;
    if (w.cd > 0) return;
    const st = w.def.stats(w.level), S = w.state, p = G.player, s = sz();
    // swing only when something is close (or a building is in front), otherwise idle faster
    const target = G.enemies.nearest(p.x, p.z, 9 * s * W.st().area);
    if (!target && !(G.city?.buildingsNear?.(p.x + p.facingX * 4 * s, p.z + p.facingZ * 4 * s, 3)?.length)) { w.cd = 0.15; return; }
    let fx = p.facingX, fz = p.facingZ;
    if (target) { const dx = target.x - p.x, dz = target.z - p.z, l = Math.hypot(dx, dz) || 1; fx = dx / l; fz = dz / l; p.aimAt(fx, fz, 0.35); }
    w.cd = W.cooldown(st.cooldown);
    S.n++; S.side = -S.side;
    p.pose('attack', 0.3);
    S.pend = { t: 0.08, fx, fz, side: S.side, n: S.n }; // fist raised; it lands a beat later
  },
});
function slamLand(w, P) {
    const st = w.def.stats(w.level), p = G.player, s = sz(), S = w.state;
    const { fx, fz } = P;
    const sx = -fz * P.side, sz2 = fx * P.side;
    const reach = 3.6 * s, r = st.r * W.st().area * s;
    const x = p.x + fx * reach + sx * 1.3 * s, z = p.z + fz * reach + sz2 * 1.3 * s;
    hitCircle(x, z, r, st.damage, { weapon: 'fist_slam', knock: st.knock, ox: p.x, oz: p.z, structureMult: 2 });
    VFX.ring(x, z, r * 0.3, r * 1.1, 0xffa040, 0.25);
    VFX.burst(x, 0.6, z, 8, 0xff8a30, 7, 0.45, 0.4, 0.8);
    for (let i = 0; i < 4; i++) { const a = Math.atan2(fz, fx) + (i - 1.5) * 0.35; VFX.seg(x, 1.0, z, x + Math.cos(a) * r * 1.2, 0.4, z + Math.sin(a) * r * 1.2, 0.35, 0xffc070, 0.18); }
    G.fx?.dust?.(x, z, r);
    G.fx?.spark?.(x, 1.5, z, 6, 0xffb060);
    G.cam?.shake?.(0.05);
    if (P.n % st.every === 0) {
      const R = st.wave * W.st().area * s;
      hitCircle(p.x, p.z, R, st.damage * 0.6, { weapon: 'fist_slam', knock: st.knock * 1.2, air: false, status: st.stun ? { stun: st.stun } : undefined, structureMult: 1.5 });
      VFX.ring(p.x, p.z, 1, R, 0xffd090, 0.45);
      VFX.ring(p.x, p.z, 0.5, R * 0.7, 0xff6020, 0.35);
      G.fx?.ring?.(p.x, p.z, R, 0xffa040, 0.4);
      for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; VFX.puff(p.x + Math.cos(a) * 2, 0.5, p.z + Math.sin(a) * 2, Math.cos(a) * R * 1.6, 1.5, Math.sin(a) * R * 1.6, 0.8, 0x8a6a50, 0.5, 1); }
      G.cam?.shake?.(0.12);
      G.audio?.sfx?.('stomp');
    } else G.audio?.sfx?.('punch');
}

// ---------------------------------------------------------------------------
// LUMEN: Scale Dust. Glowing wing-scales that home in on enemies.
registerWeapon({
  id: 'scale_dust', name: 'Scale Dust', icon: '🦋', color: 0x80fff0, character: 'lumen',
  desc: 'Shed glowing wing-scales that seek out enemies.',
  tags: ['projectile', 'poison'], maxLevel: 8,
  levels: ['+1 scale', 'Scales slow what they touch', 'Scales pierce an extra enemy', '+1 scale, +Damage', 'Wing Gust: every 3rd volley blows enemies away', '+Damage, faster volleys', 'Scales burst into dust clouds'],
  stats(L) {
    return {
      damage: [9, 10, 11, 12, 15, 16, 20, 22][L - 1], amount: [2, 3, 3, 3, 4, 4, 4, 5][L - 1],
      cooldown: L >= 7 ? 0.85 : 1.05, slow: L >= 3 ? 0.3 : 0, pierce: L >= 4 ? 1 : 0, gust: L >= 6, burst: L >= 8,
    };
  },
  init(w) { w.state = { live: [], n: 0 }; },
  update(w, dt) {
    const S = w.state, p = G.player;
    // glitter trails
    for (let i = S.live.length - 1; i >= 0; i--) {
      const s = S.live[i];
      if (s._done) { S.live.splice(i, 1); continue; }
      if ((G.frame + i) % 3 === 0) VFX.puff(s.x, s.y, s.z, 0, 0.6, 0, 0.24, i % 2 ? 0x3090a0 : 0x904880, 0.4);
    }
    w.cd -= dt;
    if (w.cd > 0) return;
    const st = w.def.stats(w.level);
    w.cd = W.cooldown(st.cooldown);
    S.n++;
    p.pose('attack', 0.25);
    const n = W.amount(st.amount);
    const base = Math.atan2(p.facingZ, p.facingX);
    const tgt = G.enemies.nearest(p.x, p.z, 24);
    const aim = tgt ? Math.atan2(tgt.z - p.z, tgt.x - p.x) : base;
    for (let i = 0; i < n; i++) {
      const a = aim + (n > 1 ? (i / (n - 1) - 0.5) * 2.4 : 0);
      const side = i % 2 ? 1 : -1;
      const ox = p.x - p.facingZ * side * 3, oz = p.z + p.facingX * side * 3;
      const sp = W.speed(14);
      const shot = G.shots.fire({
        team: 'player', x: ox, z: oz, y: 2.6 + (p.y || 0) * 0.35, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, r: 0.8,
        damage: st.damage, life: 2.4 * W.st().duration, look: 'mote', homing: 5.5, pierce: st.pierce, blocked: false, knock: 0.6,
        weapon: 'scale_dust', status: st.slow ? { slow: st.slow, slowTime: 1.5 } : undefined,
        explode: st.burst ? { r: 2.6 * W.st().area, damage: st.damage * 0.9 } : undefined,
        onEnd: (s) => { s._done = true; VFX.burst(s.x, s.y, s.z, st.burst ? 8 : 3, 0xff90e8, st.burst ? 6 : 3, 0.35, 0.35); if (st.burst) VFX.ring(s.x, s.z, 0.4, 2.6 * W.st().area, 0xff90e8, 0.3); },
      });
      if (shot) S.live.push(shot);
    }
    if (st.gust && S.n % 3 === 0) {
      const R = 8 * W.st().area;
      hitCircle(p.x, p.z, R, st.damage * 0.5, { weapon: 'scale_dust', knock: 3, structures: false });
      VFX.ring(p.x, p.z, 2, R, 0xd0f8ff, 0.4);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; VFX.puff(p.x, 2, p.z, Math.cos(a) * 14, 0.5, Math.sin(a) * 14, 0.5, 0xd0f8ff, 0.45); }
    }
    G.audio?.sfx?.('shoot');
  },
  dispose(w) { w.state.live = []; },
});

// ---------------------------------------------------------------------------
// TITAN-9: Missile Pods. Salvos of homing micro-missiles from the shoulders.
registerWeapon({
  id: 'missile_pods', name: 'Missile Pods', icon: '🚀', color: 0xf08a20, character: 'titan',
  desc: 'Shoulder pods launch salvos of homing micro-missiles.',
  tags: ['projectile', 'explosive'], maxLevel: 8,
  levels: ['+1 missile', '+Blast radius', '+Damage', '+1 missile', 'Napalm warheads: blasts burn', '+1 missile, -Cooldown', 'Cluster warheads: each blast scatters bomblets'],
  stats(L) {
    return {
      damage: [14, 16, 18, 22, 25, 28, 30, 34][L - 1], amount: [2, 3, 3, 3, 4, 4, 5, 5][L - 1],
      blast: L >= 3 ? 3.2 : 2.6, cooldown: L >= 7 ? 1.9 : 2.3, burn: L >= 6 ? 8 : 0, cluster: L >= 8,
    };
  },
  init(w) { w.state = { queue: 0, qt: 0, live: [], side: 1 }; },
  update(w, dt) {
    const S = w.state, st = w.def.stats(w.level), p = G.player;
    for (let i = S.live.length - 1; i >= 0; i--) {
      const s = S.live[i];
      if (s._done) { S.live.splice(i, 1); continue; }
      if ((G.frame + i) % 2 === 0) VFX.puff(s.x - s.vx * 0.05, s.y, s.z - s.vz * 0.05, 0, 0.8, 0, 0.2, 0x704830, 0.4, 2.5);
    }
    if (S.queue > 0) {
      S.qt -= dt;
      while (S.queue > 0 && S.qt <= 0) { S.qt += 0.07; S.queue--; launch(w, st, p); }
      return;
    }
    w.cd -= dt;
    if (w.cd > 0) return;
    w.cd = W.cooldown(st.cooldown);
    S.queue = W.amount(st.amount); S.qt = 0;
  },
  fireBarrage(w, n) { const st = w.def.stats(w.level); for (let i = 0; i < n; i++) launch(w, st, G.player, (i / n) * TAU); },
  dispose(w) { w.state.live = []; },
});
function launch(w, st, p, angle) {
  const S = w.state, s = sz();
  S.side = -S.side;
  p.pose('attack', 0.15 + Math.random() * 0.01);
  const ox = p.x - p.facingZ * S.side * 2 * s - p.facingX * 0.3 * s, oz = p.z + p.facingX * S.side * 2 * s - p.facingZ * 0.3 * s;
  // pop out sideways/upward then curve onto a target
  const a = angle ?? Math.atan2(p.facingZ, p.facingX) + S.side * (0.9 + Math.random() * 0.7);
  const sp = W.speed(17);
  const area = W.st().area;
  const shot = G.shots.fire({
    team: 'player', x: ox, z: oz, y: 6.2 * s, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, r: 0.7,
    damage: st.damage, life: 2.6, look: 'micro', homing: 4.2, blocked: false, knock: 1.2, weapon: 'missile_pods',
    explode: { r: st.blast * area, damage: st.damage }, status: st.burn ? { burn: st.burn, burnTime: 3 } : undefined,
    onEnd: (sh) => {
      sh._done = true;
      VFX.ring(sh.x, sh.z, 0.5, st.blast * area * 1.1, 0xffa040, 0.3);
      VFX.burst(sh.x, 1.2, sh.z, 6, 0xff7020, 7, 0.6, 0.4, 0.9);
      if (st.cluster) for (let k = 0; k < 3; k++) {
        const b = Math.random() * TAU;
        G.shots.fire({ team: 'player', x: sh.x, z: sh.z, y: 1.5, vx: Math.cos(b) * 9, vz: Math.sin(b) * 9, r: 0.4, life: 0.35, look: 'micro', scale: 0.5, blocked: false, weapon: 'missile_pods', explode: { r: 2 * area, damage: st.damage * 0.45 }, knock: 0.6, onEnd: (q) => VFX.ring(q.x, q.z, 0.3, 2 * area, 0xffc060, 0.25) });
      }
    },
  });
  if (shot) S.live.push(shot);
  VFX.puff(ox, 6.2 * s, oz, 0, 2, 0, 0.8, 0xffe0a0, 0.25, 1);
}

// ---------------------------------------------------------------------------
// KRAKA: Tentacle Lash. Whip-like tentacles sweep out in several directions.
// All lash tentacles share ONE instanced mesh of tapered 5-sided segments with a pixel
// texture (magenta skin, pale sucker stripe, teal photophores): one draw call total.
const NSEG = 6, TMAX = 10;
let tentMesh = null;
function tentacleMesh() {
  if (tentMesh) return tentMesh;
  const cv = document.createElement('canvas'); cv.width = cv.height = 16;
  const c = cv.getContext('2d');
  c.fillStyle = '#c83480'; c.fillRect(0, 0, 16, 16);
  c.fillStyle = '#80185a'; for (let i = 0; i < 16; i += 4) c.fillRect(i, 0, 1, 16);
  c.fillStyle = '#f0a8c0'; c.fillRect(0, 6, 16, 4);
  c.fillStyle = '#a04870'; for (let i = 1; i < 16; i += 3) c.fillRect(i, 7, 2, 2);
  c.fillStyle = '#60fff0'; c.fillRect(3, 1, 2, 2); c.fillRect(11, 12, 2, 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.CylinderGeometry(0.72, 1, 1, 5, 1).rotateZ(-Math.PI / 2).translate(0.5, 0, 0);
  const mat = new THREE.MeshLambertMaterial({ map: tex, emissive: 0x3a0a24, flatShading: true });
  tentMesh = new THREE.InstancedMesh(geo, mat, NSEG * TMAX);
  tentMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  tentMesh.frustumCulled = false; tentMesh.count = 0;
  return tentMesh;
}
const _tm = new THREE.Matrix4(), _tq = new THREE.Quaternion(), _te = new THREE.Euler(0, 0, 0, 'YZX'), _tp = new THREE.Vector3(), _ts = new THREE.Vector3();
registerWeapon({
  id: 'tentacle_lash', name: 'Tentacle Lash', icon: '🐙', color: 0x50ffe0, character: 'kraka',
  desc: 'Lash out with tentacles in several directions at once.',
  tags: ['melee', 'area'], maxLevel: 8,
  levels: ['+Damage', '+1 tentacle', 'Ink: lashes slow enemies', '+Reach, +Damage', '+1 tentacle', '-Cooldown, +Damage', 'Venom suckers: lashes poison and drain'],
  stats(L) {
    return {
      damage: [15, 19, 21, 23, 28, 30, 35, 40][L - 1], amount: [2, 2, 3, 3, 3, 4, 4, 4][L - 1],
      len: L >= 5 ? 12 : 10, cooldown: L >= 7 ? 1.25 : 1.55, slow: L >= 4 ? 0.4 : 0, venom: L >= 8,
    };
  },
  init(w) { w.state = { pool: [], dirOff: 0 }; },
  update(w, dt) {
    const S = w.state, st = w.def.stats(w.level), p = G.player, s = sz();
    const len = st.len * Math.sqrt(W.st().area) * s;
    const M = tentacleMesh();
    if (M.parent !== G.scene) G.scene.add(M);
    let n = 0;
    for (const T of S.pool) {
      if (!T.active) continue;
      T.t += dt;
      if (T.t < 0) continue;
      const k = T.t / T.T;
      if (k >= 1) { T.active = false; continue; }
      // held poses: the whip shape advances in 15 fps steps
      const ks = Math.floor(k * T.T * 15) / (T.T * 15);
      const ext = ks < 0.45 ? 1 - Math.pow(1 - ks / 0.45, 3) : 1 - Math.max(0, (ks - 0.75) / 0.25);
      const a = T.a + (ks - 0.5) * 1.1 * T.dir;
      const segL = Math.max(0.05, (len * ext) / NSEG);
      let x = p.x + Math.cos(a) * 0.8 * s, z = p.z + Math.sin(a) * 0.8 * s, y = 1.4 * s, ang = a;
      for (let i = 0; i < NSEG; i++) {
        const r = 0.55 * s * (1 - (i / NSEG) * 0.8);
        ang += T.dir * Math.sin(ks * Math.PI) * 0.16 * (i / NSEG); // whip curl
        const pitch = i === 0 ? -0.08 : 0.02;
        _te.set(0, -ang, pitch); _tq.setFromEuler(_te);
        _tm.compose(_tp.set(x, y, z), _tq, _ts.set(segL * 1.04, r, r));
        M.setMatrixAt(n++, _tm);
        x += Math.cos(ang) * segL; z += Math.sin(ang) * segL; y = Math.max(0.4, y + Math.sin(pitch) * segL);
      }
      if (k > 0.15 && k < 0.85) {
        const ex = p.x + Math.cos(a) * len * ext, ez = p.z + Math.sin(a) * len * ext;
        const hits = G.enemies.alongSegment(p.x, p.z, ex, ez, 1.4 * s);
        for (const e of hits) {
          if (T.hit.has(e)) continue;
          T.hit.add(e);
          hitEnemy(e, st.damage, { weapon: 'tentacle_lash', knock: 1.4, kx: -Math.sin(a) * T.dir + Math.cos(a) * 0.5, kz: Math.cos(a) * T.dir + Math.sin(a) * 0.5,
            status: st.slow || st.venom ? { slow: st.slow, slowTime: 2, burn: st.venom ? 8 : 0, burnTime: 3 } : undefined });
          VFX.burst(e.x, 1.2, e.z, 2, 0x50ffe0, 4, 0.3, 0.3);
          if (st.venom && Math.random() < 0.15) p.heal(1);
        }
        if (!T.wrecked && k > 0.4) { T.wrecked = true; G.city?.damageSegment?.(p.x, p.z, ex, ez, 1.4 * s, st.damage * 1.5 * W.st().structure); G.fx?.dust?.(ex, ez, 2); }
        if (G.frame % 3 === 0) VFX.puff(ex, 1.2, ez, 0, 1, 0, 0.4, 0x50ffe0, 0.3);
      }
    }
    M.count = n; M.instanceMatrix.needsUpdate = true;
    w.cd -= dt;
    if (w.cd > 0) return;
    w.cd = W.cooldown(st.cooldown);
    const cnt = W.amount(st.amount);
    const tgt = G.enemies.nearest(p.x, p.z, len + 4);
    const a0 = tgt ? Math.atan2(tgt.z - p.z, tgt.x - p.x) : Math.atan2(p.facingZ, p.facingX);
    S.dirOff = -S.dirOff || 1;
    p.pose('attack', 0.35);
    if (tgt) p.aimAt(Math.cos(a0), Math.sin(a0), 0.3);
    for (let i = 0; i < cnt; i++) {
      let T = S.pool.find((q) => !q.active);
      if (!T) { if (S.pool.length >= TMAX) break; T = { hit: new Set(), T: 0.36 }; S.pool.push(T); }
      T.active = true; T.t = -0.06 - i * 0.04; T.a = a0 + (i / cnt) * TAU; T.dir = (i % 2 ? -1 : 1) * S.dirOff; T.hit.clear(); T.wrecked = false;
    }
    G.audio?.sfx?.('whip');
  },
  dispose(w) { w.state.pool = []; if (tentMesh) { tentMesh.count = 0; tentMesh.parent?.remove(tentMesh); } },
});

// ---------------------------------------------------------------------------
// VOLTA: Chain Lightning. Bolts leap from the horns and bounce between enemies.
registerWeapon({
  id: 'chain_lightning', name: 'Chain Lightning', icon: '⚡', color: 0xfff060, character: 'volta',
  desc: 'Lightning leaps from your horns and arcs between enemies.',
  tags: ['shock', 'projectile'], maxLevel: 8,
  levels: ['+2 bounces', '+Damage', 'Bolts stun briefly', '+1 bolt', '+2 bounces, +Damage', '-Cooldown', 'The last link detonates in a thunderclap'],
  stats(L) {
    return {
      damage: [13, 14, 17, 18, 20, 23, 25, 28][L - 1], bounces: [3, 5, 5, 5, 5, 7, 7, 8][L - 1], bolts: L >= 5 ? 2 : 1,
      cooldown: L >= 7 ? 1.05 : 1.35, stun: L >= 4 ? 0.25 : 0, clap: L >= 8,
    };
  },
  update(w, dt) {
    w.cd -= dt;
    if (w.cd > 0) return;
    const st = w.def.stats(w.level), p = G.player, s = sz();
    const first = G.enemies.nearest(p.x, p.z, 20 * Math.sqrt(W.st().area));
    if (!first) { w.cd = 0.15; return; }
    w.cd = W.cooldown(st.cooldown);
    p.pose('attack', 0.25);
    const hit = new Set();
    const bolts = W.amount(st.bolts);
    const [hx, hy, hz] = muzzle(p.def.mouth?.[0] ?? 1.5, p.def.mouth?.[1] ?? 6.5);
    const hop = 9 * W.st().area;
    for (let b = 0; b < bolts; b++) {
      let cur = b === 0 ? first : G.enemies.nearest(p.x, p.z, 20, (e) => !hit.has(e));
      if (!cur) break;
      let px = hx, py = hy, pz = hz, dmg = st.damage;
      for (let j = 0; j <= st.bounces && cur; j++) {
        hit.add(cur);
        VFX.bolt(px, py, pz, cur.x, 1.2 + (cur.y || 0), cur.z, j ? 0xa0f0ff : 0xfff080, 0.32, 0.2, j ? 0.8 : 1.4);
        hitEnemy(cur, dmg, { weapon: 'chain_lightning', element: 'shock', knock: 0.4, ox: px, oz: pz, status: st.stun ? { stun: st.stun } : undefined });
        G.fx?.spark?.(cur.x, 1.5, cur.z, 5, 0xbff4ff);
        px = cur.x; py = 1.2 + (cur.y || 0); pz = cur.z; dmg *= 0.92;
        const last = cur;
        cur = G.enemies.nearest(px, pz, hop, (e) => !hit.has(e));
        if ((!cur || j === st.bounces) && st.clap) {
          hitCircle(last.x, last.z, 4 * W.st().area, st.damage * 1.2, { weapon: 'chain_lightning', knock: 1.5, element: 'shock' });
          VFX.ring(last.x, last.z, 0.5, 4.5 * W.st().area, 0xfff080, 0.3);
          VFX.burst(last.x, 1.5, last.z, 8, 0xfff080, 8, 0.4, 0.35);
          break;
        }
      }
    }
    G.audio?.sfx?.('zap');
  },
});
