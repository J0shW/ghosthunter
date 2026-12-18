// Regular military units. OWNER: enemies & bosses agent.
// Each unit: one merged instanced geometry (models/units/troops.js) + a think()
// that sets e.wantX/e.wantZ and attacks. Big attacks go through the hazard kit
// (telegraphed >= 0.6 s). Ground fire sets blocked:true so buildings are cover.
//
// Unit ids (see DESIGN.md phase table):
//   infantry, jeep, truck | rocket, riot, tank | flamer, gunship, drone, medic |
//   jet, artillery, mech, engineer, apc | sniper
import { registerEnemy } from '../entities/enemies.js';
import { G } from '../core/game.js';
import { GEO } from './models/units/troops.js';
import * as K from './models/units/kit.js';

const part = (geo) => [{ geo, material: K.unitMaterial(), color: 0xffffff }];
const rnd = (a, b) => a + (b - a) * G.rng.next();

// keep the player between rMin and rMax; strafe inside the band. Returns distance.
function keepRange(e, rMin, rMax, strafe = 0.5) {
  const [dx, dz, l] = K.dirP(e);
  const d = e.data;
  if (d.side === undefined) d.side = G.rng.sign();
  // ranged units that hung back too long press in (no endless kiting piles)
  if (e.t > 22 && rMax > 10) { const k = Math.max(0.35, 1 - (e.t - 22) / 20); rMax = Math.max(9, rMax * k); rMin = Math.min(rMin, rMax - 4); }
  if (l > rMax) { e.wantX = dx; e.wantZ = dz; }
  else if (l < rMin) { e.wantX = -dx * 0.8; e.wantZ = -dz * 0.8; }
  else { e.wantX = -dz * d.side * strafe; e.wantZ = dx * d.side * strafe; if (G.rng.next() < 0.004) d.side = -d.side; }
  return l;
}
function chase(e, mul = 1) { const [dx, dz, l] = K.dirP(e); e.wantX = dx * mul; e.wantZ = dz * mul; return l; }
// steer a heading toward the player at turn rate (vehicles)
function steer(e, rate, dt, mul = 1) {
  const d = e.data;
  if (d.hx === undefined) { const [dx, dz] = K.dirP(e); d.hx = dx; d.hz = dz; }
  const want = K.angP(e);
  let cur = Math.atan2(d.hz, d.hx);
  let df = want - cur; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2;
  cur += Math.max(-rate * dt, Math.min(rate * dt, df));
  d.hx = Math.cos(cur); d.hz = Math.sin(cur);
  e.wantX = d.hx * mul; e.wantZ = d.hz * mul;
  return Math.abs(df);
}
const facePlayer = (e) => { const [dx, dz] = K.dirP(e); K.face(e, dx, dz); };
const pl = () => G.player;

// ------------------------------------------------------------------ phase 1
registerEnemy({
  id: 'infantry', name: 'Rifleman', ja: '小銃兵', hp: 8, speed: 3.8, r: 0.7, xp: 1, damage: 4, capacity: 420, score: 10,
  parts: part(GEO.infantry),
  init(e) { e.data.cd = rnd(1.5, 3.5); e.data.burst = 0; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    // advance to close range (melee kaiju can reach them), fire bursts on the way
    const l = keepRange(e, 3.5, 9, 0.5);
    if (l < 22) facePlayer(e); else K.unface(e);
    d.cd -= dt;
    if (d.cd <= 0 && l < 20) { d.burst = e.elite ? 5 : 3; d.bt = 0; d.cd = rnd(3, 4.5); }
    if (d.burst > 0) {
      e.wantX *= 0.2; e.wantZ *= 0.2;
      d.bt -= dt;
      if (d.bt <= 0) { d.bt = 0.13; d.burst--; K.aimed(e, p.x, p.z, { speed: 17, damage: 2.5, spread: 0.14, y: 1.3 }); }
    }
  },
});

registerEnemy({
  id: 'jeep', name: 'Raider Jeep', ja: '強襲ジープ', hp: 20, speed: 8.5, r: 1.3, xp: 2, damage: 7, contactCooldown: 1, capacity: 80, mass: 2, score: 20,
  parts: part(GEO.jeep),
  init(e) { e.data.over = 0; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    const [, , l] = K.dirP(e);
    if (d.over > 0) { d.over -= dt; e.wantX = d.hx; e.wantZ = d.hz; return; } // overshoot after a pass
    steer(e, l < 10 ? 1.2 : 2.2, dt);
    if (l < 3.5) d.over = 0.9;
    if (G.frame % 20 === 0 && l < 30) G.fx?.dust?.(e.x - d.hx * 1.6, e.z - d.hz * 1.6, 1);
  },
});

registerEnemy({
  id: 'truck', name: 'Supply Truck', ja: '補給トラック', hp: 45, speed: 6.5, r: 1.7, xp: 3, damage: 6, contactCooldown: 1, capacity: 30, mass: 3, score: 40,
  parts: part(GEO.truck),
  init(e, o) { e.data.hx = o.dirX ?? 1; e.data.hz = o.dirZ ?? 0; e.data.dist = 0; },
  think(e, dt) {
    const d = e.data;
    e.wantX = d.hx; e.wantZ = d.hz; d.dist += dt * 6.5;
    if (d.dist > 150) G.enemies.remove(e);
  },
  onDeath(e) {
    for (let i = 0; i < 4; i++) G.pickups?.drop?.('gold', e.x, e.z, 4);
    if (G.rng.chance(0.25)) G.pickups?.drop?.('heal', e.x, e.z, 20);
    G.fx?.explode?.(e.x, e.z, 2.5, 'enemy');
  },
});

// ------------------------------------------------------------------ phase 2
registerEnemy({
  id: 'rocket', name: 'Rocket Trooper', ja: 'ロケット兵', hp: 14, speed: 3, r: 0.75, xp: 2, damage: 4, capacity: 160, score: 18,
  parts: part(GEO.rocket),
  init(e) { e.data.cd = rnd(2, 4); e.data.aim = 0; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    const l = keepRange(e, 10, 20, 0.35);
    facePlayer(e);
    if (d.aim > 0) { // telegraphed: stand still, line on the ground, then a slow rocket
      e.wantX = 0; e.wantZ = 0; d.aim -= dt;
      if (d.aim <= 0) {
        G.shots.fire({ team: 'enemy', x: e.x + d.ax * 1.2, z: e.z + d.az * 1.2, y: 1.9, vx: d.ax * 12, vz: d.az * 12, r: 0.6, damage: 0, life: 3.2, look: 'erocket', blocked: true, explode: { r: 2.4, damage: K.dmg(e.elite ? 16 : 11) } });
        G.fx?.spark?.(e.x, 1.9, e.z, 5, 0xffb040);
      }
      return;
    }
    d.cd -= dt;
    if (d.cd <= 0 && l < 30) {
      d.cd = rnd(4.5, 6); d.aim = 0.8;
      const [dx, dz] = K.dirP(e); d.ax = dx; d.az = dz;
      G.fx?.telegraphLine?.(e.x, e.z, e.x + dx * 34, e.z + dz * 34, 1.1, 0.8, 0xff6030);
    }
  },
});

registerEnemy({
  id: 'riot', name: 'Riot Shield', ja: '盾兵', hp: 32, speed: 3.2, r: 0.9, xp: 2, damage: 6, capacity: 160, mass: 2.5, score: 20,
  parts: part(GEO.riot),
  init(e) { e.data.bash = 0; e.data.cd = 2; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    const l = chase(e, 1);
    facePlayer(e);
    d.cd -= dt;
    if (d.bash > 0) { e.wantX = 0; e.wantZ = 0; d.bash -= dt; return; }
    if (d.cd <= 0 && l < 5) {
      d.cd = 3; d.bash = 0.7;
      const [dx, dz] = K.dirP(e);
      K.strike(e.x + dx * 2.2, e.z + dz * 2.2, 2, e.elite ? 12 : 8, 0.7, { structures: false, quiet: true, onEnd: (h) => G.fx?.ring?.(h.x, h.z, 2.2, 0x80c0ff, 0.25) });
    }
  },
  // frontal armor: hits from the front cone are mostly refunded
  onHit(e, amount, info) {
    const p = pl(); if (!p) return;
    const ox = info.ox ?? p.x, oz = info.oz ?? p.z;
    const hx = ox - e.x, hz = oz - e.z, l = Math.hypot(hx, hz) || 1;
    const fx = e.data.faceX ?? 1, fz = e.data.faceZ ?? 0;
    if ((hx * fx + hz * fz) / l > 0.4) { e.hp += amount * 0.7; if (G.rng.next() < 0.3) G.fx?.spark?.(e.x + fx, 1.2, e.z + fz, 3, 0x9fd0ff); }
  },
});

registerEnemy({
  id: 'tank', name: 'Battle Tank', ja: '戦車', hp: 90, speed: 2.4, r: 2.0, xp: 6, damage: 10, contactCooldown: 1, capacity: 70, mass: 5, score: 60,
  parts: part(GEO.tank),
  init(e) { e.armor = 0.2; e.data.cd = rnd(2, 4); e.data.aim = 0; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    const [, , l] = K.dirP(e);
    if (d.aim > 0) { e.wantX = 0; e.wantZ = 0; facePlayer(e); d.aim -= dt; return; }
    K.unface(e);
    if (l > 16) steer(e, 1.0, dt); else if (l < 10) { steer(e, 1.0, dt, -0.6); } else { steer(e, 1.0, dt, 0.15); }
    d.cd -= dt;
    if (d.cd <= 0 && l < 32) {
      d.cd = rnd(4, 5.5) * (e.elite ? 0.7 : 1); d.aim = 0.35;
      const tx = p.x + p.vx * 0.5, tz = p.z + p.vz * 0.5;
      const [dx, dz] = K.dirP(e);
      K.lob(e.x + dx * 3.4, e.z + dz * 3.4, tx, tz, 1.15, 3, e.elite ? 22 : 15, { y: 2.2 });
      G.fx?.spark?.(e.x + dx * 3.4, 2.2, e.z + dz * 3.4, 8, 0xffc060);
      G.fx?.dust?.(e.x, e.z, 2.5);
    }
    if (G.frame % 30 === 0) K.plow(e, 2.2, 6);
  },
});

// ------------------------------------------------------------------ phase 3
registerEnemy({
  id: 'flamer', name: 'Flamethrower', ja: '火炎放射兵', hp: 24, speed: 4.2, r: 0.8, xp: 2, damage: 5, capacity: 140, score: 22,
  parts: part(GEO.flamer),
  init(e) { e.data.cd = 1.5; e.data.wind = 0; e.data.spray = 0; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    const l = chase(e, 1);
    facePlayer(e);
    d.cd -= dt;
    if (d.wind > 0) {
      e.wantX = 0; e.wantZ = 0; d.wind -= dt;
      if (G.frame % 4 === 0) G.fx?.spark?.(e.x + e.data.faceX * 1.1, 1.2, e.z + e.data.faceZ * 1.1, 2, 0xffa020);
      if (d.wind <= 0) d.spray = 1.3;
      return;
    }
    if (d.spray > 0) {
      e.wantX *= 0.25; e.wantZ *= 0.25; d.spray -= dt; d.ft = (d.ft || 0) - dt;
      if (d.ft <= 0) { d.ft = 0.06; K.aimed(e, p.x, p.z, { look: 'eflame', speed: 12, life: 0.6, damage: 2, r: 0.8, spread: 0.55, y: 1.2, scale: 0.7 + G.rng.next() * 0.6 }); }
      return;
    }
    if (d.cd <= 0 && l < 8) { d.cd = 3.2; d.wind = 0.45; }
  },
});

registerEnemy({
  id: 'gunship', name: 'Gunship', ja: '攻撃ヘリ', hp: 70, speed: 6, r: 2.2, xp: 7, damage: 0, air: true, height: 7, capacity: 40, mass: 3, score: 70,
  parts: part(GEO.gunship),
  init(e) { e.data.cd = rnd(2, 3); e.data.side = G.rng.sign(); e.data.burst = 0; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    const [dx, dz, l] = K.dirP(e);
    // orbit at ~16 u
    const rad = (l - 16) * 0.15;
    e.wantX = dx * rad - dz * d.side; e.wantZ = dz * rad + dx * d.side;
    const wl = Math.hypot(e.wantX, e.wantZ) || 1; e.wantX /= wl; e.wantZ /= wl;
    facePlayer(e);
    d.cd -= dt;
    if (d.warn > 0) { d.warn -= dt; if (d.warn <= 0) { d.burst = e.elite ? 12 : 8; d.bt = 0; } }
    else if (d.cd <= 0 && l < 26) {
      d.cd = rnd(3.5, 4.5); d.warn = 0.6;
      d.tx = p.x + p.vx * 0.4; d.tz = p.z + p.vz * 0.4;
      G.fx?.telegraphLine?.(e.x, e.z, d.tx + (d.tx - e.x) * 0.4, d.tz + (d.tz - e.z) * 0.4, 0.8, 0.6, 0xffa030);
    }
    if (d.burst > 0) {
      d.bt -= dt;
      if (d.bt <= 0) { d.bt = 0.08; d.burst--; K.aimed(e, d.tx, d.tz, { speed: 22, damage: 4, spread: 0.08, y: 6, blocked: false, life: 2 }); }
    }
  },
});

registerEnemy({
  id: 'drone', name: 'Kamikaze Drone', ja: '自爆ドローン', hp: 3, speed: 7, r: 0.55, xp: 1, damage: 0, air: true, height: 3.2, capacity: 220, mass: 0.6, score: 8,
  parts: part(GEO.drone),
  init(e) { e.data.fuse = -1; e.data.ph = G.rng.next() * 6.28; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    if (d.fuse >= 0) {
      d.fuse -= dt; e.flash = Math.sin(d.fuse * 50) > 0 ? 1 : 0;
      if (d.fuse <= 0) {
        if (K.inCircle(e.x, e.z, 2.4)) G.player.hurt(K.dmg(e.elite ? 12 : 7), e);
        G.fx?.explode?.(e.x, e.z, 2, 'enemy');
        G.enemies.remove(e);
      }
      return;
    }
    const [dx, dz, l] = K.dirP(e);
    const w = Math.sin(e.t * 3 + d.ph) * 0.6;
    e.wantX = dx - dz * w; e.wantZ = dz + dx * w;
    if (l < 2.8) { d.fuse = 0.4; e.wantX = 0; e.wantZ = 0; }
  },
});

registerEnemy({
  id: 'medic', name: 'Field Medic', ja: '衛生兵', hp: 18, speed: 3.8, r: 0.7, xp: 3, damage: 3, capacity: 60, score: 30,
  parts: part(GEO.medic),
  init(e) { e.data.cd = 2; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    keepRange(e, 12, 18, 0.4);
    d.cd -= dt;
    if (d.cd <= 0) {
      d.cd = 3;
      let n = 0;
      for (const o of G.enemies.within(e.x, e.z, 8)) {
        if (o === e || o.boss || o.dead || o.hp >= o.maxHp) continue;
        o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.3); n++;
        if (n > 14) break;
      }
      G.fx?.ring?.(e.x, e.z, 8, 0x60ff80, 0.5);
      if (n) G.fx?.text?.(e.x, 3, e.z, '+', 0x60ff80);
    }
  },
});

// ------------------------------------------------------------------ phase 4
registerEnemy({
  id: 'jet', name: 'Strike Jet', ja: '攻撃機', hp: 35, speed: 36, r: 1.8, xp: 4, damage: 0, air: true, height: 9, capacity: 24, mass: 2, score: 50,
  parts: part(GEO.jet),
  // opts: { tx, tz } lane centre, { mode: 'bomb'|'strafe' }, { delay } extra warn time
  init(e, o = {}) {
    const p = pl();
    const cx = o.tx ?? p?.x ?? e.x, cz = o.tz ?? p?.z ?? e.z;
    const a = o.angle ?? G.rng.next() * Math.PI * 2;
    const d = e.data;
    d.dx = Math.cos(a); d.dz = Math.sin(a); d.mode = o.mode || (G.rng.chance(0.5) ? 'bomb' : 'strafe');
    e.x = cx - d.dx * 46; e.z = cz - d.dz * 46;
    d.warn = 1.3 + (o.delay || 0); d.dist = 0; d.bt = 0;
    d.w = d.mode === 'bomb' ? 2.6 : 1.5;
    // the lane fills up exactly when the jet crosses its centre
    if (!o.noLane) K.later(o.delay || 0, () => G.fx?.telegraphLine?.(cx - d.dx * 46, cz - d.dz * 46, cx + d.dx * 46, cz + d.dz * 46, d.w, 1.3 + 46 / 36, 0xff2020));
    K.face(e, d.dx, d.dz);
  },
  think(e, dt) {
    const d = e.data;
    e.kx = 0; e.kz = 0; // stay on the lane
    if (d.warn > 0) { d.warn -= dt; return; } // hold off-screen
    e.wantX = d.dx; e.wantZ = d.dz;
    d.dist += 36 * dt;
    d.bt -= dt;
    if (d.bt <= 0 && d.dist > 4 && d.dist < 92 && d.mode !== 'none') {
      if (d.mode === 'bomb') { d.bt = 0.11; K.strike(e.x + d.dx * 4, e.z + d.dz * 4, 2.6, 14, 0.3, { noTele: true }); }
      else { d.bt = 0.05; K.strike(e.x + d.dx * 6 + (G.rng.next() - 0.5) * 1.2, e.z + d.dz * 6 + (G.rng.next() - 0.5) * 1.2, 1.3, 6, 0.12, { noTele: true, quiet: true, structures: false, onEnd: (h) => G.fx?.spark?.(h.x, 0.3, h.z, 3, 0xffd080) }); }
    }
    if (d.dist > 100) G.enemies.remove(e);
  },
});

registerEnemy({
  id: 'artillery', name: 'Self-Propelled Gun', ja: '自走砲', hp: 50, speed: 2.2, r: 1.9, xp: 6, damage: 6, capacity: 40, mass: 4, score: 60,
  parts: part(GEO.artillery),
  init(e) { e.data.cd = rnd(2.5, 4); e.armor = 0.1; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    const l = keepRange(e, 28, 38, 0.2);
    d.cd -= dt;
    if (d.cd <= 0 && l < 50) {
      d.cd = rnd(6, 7.5);
      const n = e.elite ? 7 : 4;
      for (let i = 0; i < n; i++) {
        K.later(i * 0.18, () => {
          if (e.dead || !G.player) return;
          const q = G.player, a = G.rng.next() * 6.28, r = i === 0 ? 0 : G.rng.range(2, 7);
          K.lob(e.x, e.z, q.x + q.vx * 0.6 + Math.cos(a) * r, q.z + q.vz * 0.6 + Math.sin(a) * r, 1.15, 3.2, 14, { y: 4 });
          G.fx?.spark?.(e.x, 4.5, e.z, 6, 0xffc060);
        });
      }
    }
  },
});

registerEnemy({
  id: 'mech', name: 'Mech Walker', ja: '歩行戦車', hp: 170, speed: 2.8, r: 1.7, xp: 10, damage: 12, contactCooldown: 1, capacity: 40, mass: 6, score: 90,
  parts: part(GEO.mech),
  init(e) { e.armor = 0.15; e.data.cd = rnd(2, 4); e.data.stomp = 0; e.data.scd = 2; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    if (d.stomp > 0) { e.wantX = 0; e.wantZ = 0; d.stomp -= dt; return; }
    const l = keepRange(e, 3, 12, 0.3);
    facePlayer(e);
    d.cd -= dt; d.scd -= dt;
    if (d.scd <= 0 && l < 6.5) {
      d.scd = 4.5; d.stomp = 0.9;
      K.strike(e.x, e.z, 5.5, 14, 0.85, { onEnd: (h) => { G.fx?.ring?.(h.x, h.z, 7, 0xffa040, 0.35); G.fx?.dust?.(h.x, h.z, 5); } });
      return;
    }
    if (d.cd <= 0 && l < 28) {
      d.cd = rnd(4.5, 6);
      const n = e.elite ? 6 : 4;
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1, a = K.angP(e) + side * (0.5 + 0.25 * (i >> 1));
        G.shots.fire({ team: 'enemy', x: e.x - e.data.faceZ * side * 1.4, z: e.z + e.data.faceX * side * 1.4, y: 2.6, vx: Math.cos(a) * 10, vz: Math.sin(a) * 10, r: 0.6, damage: 0, life: 3.5, look: 'erocket', homing: 1.4, blocked: false, explode: { r: 2, damage: K.dmg(8) } });
      }
    }
    if (G.frame % 30 === 0) K.plow(e, 2, 5);
  },
});

registerEnemy({
  id: 'engineer', name: 'Shield Engineer', ja: '工兵', hp: 20, speed: 3.6, r: 0.7, xp: 3, damage: 3, capacity: 60, score: 30,
  parts: part(GEO.engineer),
  init(e) { e.data.cd = 1.5; },
  think(e, dt) {
    const d = e.data; if (!pl()) return;
    keepRange(e, 12, 18, 0.4);
    d.cd -= dt;
    if (d.cd <= 0) {
      d.cd = 3.5;
      const until = G.run.time + 4;
      let n = 0;
      for (const o of G.enemies.within(e.x, e.z, 8)) {
        if (o === e || o.boss || o.dead) continue;
        if (o.data.baseArmor === undefined) o.data.baseArmor = o.armor || 0;
        o.armor = Math.max(o.data.baseArmor, 0.55); o.data.shieldUntil = until;
        K.later(4.05, () => { if (!o.dead && G.run && G.run.time >= o.data.shieldUntil) o.armor = o.data.baseArmor; });
        if (++n > 14) break;
      }
      G.fx?.ring?.(e.x, e.z, 8, 0x40d0ff, 0.5);
    }
  },
});

registerEnemy({
  id: 'apc', name: 'Troop Carrier', ja: '装甲兵員輸送車', hp: 130, speed: 3.4, r: 2.1, xp: 8, damage: 8, contactCooldown: 1, capacity: 30, mass: 5, score: 80,
  parts: part(GEO.apc),
  init(e) { e.armor = 0.2; e.data.cd = rnd(1.5, 3); e.data.drops = 0; e.data.gcd = 2; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    const l = keepRange(e, 16, 26, 0.25);
    d.cd -= dt; d.gcd -= dt;
    if (d.cd <= 0 && d.drops < 4 && l < 34 && G.enemies.count() < 290) {
      d.cd = 7; d.drops++;
      const bx = e.x - (d.faceX ?? 0) * 3, bz = e.z - (d.faceZ ?? 0) * 3;
      for (let i = 0; i < 3; i++) G.enemies.spawn('infantry', bx + rnd(-1.5, 1.5), bz + rnd(-1.5, 1.5), { elite: e.elite && i === 0 });
      G.fx?.dust?.(bx, bz, 2);
    }
    if (d.gcd <= 0 && l < 24) { d.gcd = 2.8; for (let i = 0; i < 3; i++) K.later(i * 0.12, () => !e.dead && G.player && K.aimed(e, G.player.x, G.player.z, { speed: 18, damage: 3, spread: 0.1, y: 2.4 })); }
    if (l < 24) facePlayer(e); else K.unface(e);
  },
});

// ------------------------------------------------------------------ phase 5
registerEnemy({
  id: 'sniper', name: 'Sniper', ja: '狙撃兵', hp: 14, speed: 3, r: 0.7, xp: 4, damage: 3, capacity: 40, score: 40,
  parts: part(GEO.sniper),
  init(e) { e.data.cd = rnd(2, 4); e.data.aim = 0; },
  think(e, dt) {
    const d = e.data, p = pl(); if (!p) return;
    const l = keepRange(e, 26, 36, 0.25);
    facePlayer(e);
    if (d.aim > 0) {
      e.wantX = 0; e.wantZ = 0; d.aim -= dt;
      if (d.aim <= 0) {
        G.shots.fire({ team: 'enemy', x: e.x + d.ax, z: e.z + d.az, y: 1.4, vx: d.ax * 90, vz: d.az * 90, r: 0.6, damage: K.dmg(e.elite ? 28 : 18), life: 0.8, look: 'erail', blocked: true });
        G.fx?.beam?.(e.x, 1.4, e.z, e.x + d.ax * 60, 1.4, e.z + d.az * 60, 0xff4040, 0.25, 0.12);
      }
      return;
    }
    d.cd -= dt;
    if (d.cd <= 0 && l < 42) {
      d.cd = rnd(4.5, 6); d.aim = 1.1;
      const [dx, dz] = K.dirP(e); d.ax = dx; d.az = dz;
      G.fx?.telegraphLine?.(e.x, e.z, e.x + dx * 60, e.z + dz * 60, 0.35, 1.1, 0xff1010);
    }
  },
});

// unit metadata for the director: weight (budget cost) and group sizes
export const UNIT_INFO = {
  infantry: { w: 1, group: [4, 8] }, jeep: { w: 2, group: [1, 3] }, truck: { w: 2, group: [1, 1] },
  rocket: { w: 1.5, group: [2, 4] }, riot: { w: 1.5, group: [3, 5] }, tank: { w: 5, group: [1, 2] },
  flamer: { w: 1.5, group: [2, 4] }, gunship: { w: 6, group: [1, 1] }, drone: { w: 0.5, group: [8, 16] }, medic: { w: 1.5, group: [1, 1] },
  jet: { w: 3, group: [1, 1] }, artillery: { w: 5, group: [1, 2] }, mech: { w: 7, group: [1, 2] }, engineer: { w: 1.5, group: [1, 1] }, apc: { w: 6, group: [1, 1] },
  sniper: { w: 2, group: [1, 2] },
};
