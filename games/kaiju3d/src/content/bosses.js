// Mini bosses and the final boss. OWNER: enemies & bosses agent.
// Every big attack is telegraphed >= 0.6 s via the hazard kit. Bosses use a
// small "brain": pick a weighted attack from the current phase's list when the
// cooldown is up; attacks set d.busy (seconds the boss is committed).
//
// Mini boss pool (director draws one per phase start without repeats):
//   crawler (Siege Crawler), fortress (Sky Fortress), twins (Hoplite Twins:
//   twin_lance + twin_mortar), railgun (Railgun Walker), wyrm (Drill Wyrm)
// Final boss: omega (OMEGA COLOSSUS, def.final) + omega_gen shield generators.
import { registerEnemy } from '../entities/enemies.js';
import { G } from '../core/game.js';
import { yawOf } from '../core/math.js';
import * as K from './models/units/kit.js';
import * as BM from './models/units/bossmeshes.js';
import { GEO } from './models/units/troops.js';

export const MINI_BOSSES = ['crawler', 'fortress', 'twins', 'railgun', 'wyrm'];
// some pool entries spawn under a different enemy id
export const BOSS_SPAWN_ID = { twins: 'twin_lance' };

const rnd = (a, b) => a + (b - a) * G.rng.next();
const alive = (e) => e && !e.dead && G.player && !G.player.dead;
const ratio = (e) => e.hp / e.maxHp;
// PS1-style stepped animation: walk cycles snap to 8 key poses per stride
const stepA = (a) => Math.round(a / (Math.PI / 4)) * (Math.PI / 4);

// ---------------------------------------------------------------- brain
// attacks: { name: { w, busy, cd, run(e), ok?(e, dist) } }, phases: [[names], [names], ...]
function brain(e, dt, def) {
  const d = e.data;
  // phase change by hp
  const th = def.phaseAt || [0.5];
  let ph = 0; for (const t of th) if (ratio(e) < t) ph++;
  if (ph > d.phase) { d.phase = ph; def.onPhase?.(e, ph); }
  d.busy -= dt;
  if (d.busy > 0) return true;
  d.cd -= dt;
  if (d.cd > 0) return false;
  const l = K.distP(e);
  const names = def.phases[Math.min(d.phase, def.phases.length - 1)].filter((n) => n !== d.last && (!def.attacks[n].ok || def.attacks[n].ok(e, l)));
  if (!names.length) { d.cd = 0.5; return false; }
  const n = G.rng.weighted(names, (k) => def.attacks[k].w || 1);
  const a = def.attacks[n];
  d.last = n;
  d.busy = a.busy; d.cd = a.cd * (d.rage || 1);
  a.run(e);
  return true;
}
function bossInit(e) {
  const d = e.data;
  d.phase = 0; d.busy = 1.5; d.cd = 0.5; d.rage = 1;
  G.fx?.flash?.(0xff3020, 0.25);
  G.fx?.shake?.(0.5);
}
function phaseFx(e, txt, ja) {
  G.fx?.text?.(e.x, 9, e.z, txt, 0xff5040);
  G.fx?.flash?.(0xff2010, 0.3);
  G.fx?.shake?.(0.6);
  G.fx?.ring?.(e.x, e.z, 12, 0xff4020, 0.5);
  G.events.emit('waveEvent', txt, { ja: ja || '' });
}
// approach / keep a distance band
function band(e, rMin, rMax, strafe = 0.4) {
  const [dx, dz, l] = K.dirP(e);
  const d = e.data; if (d.side === undefined) d.side = 1;
  if (l > rMax) { e.wantX = dx; e.wantZ = dz; }
  else if (l < rMin) { e.wantX = -dx; e.wantZ = -dz; }
  else { e.wantX = -dz * d.side * strafe; e.wantZ = dx * d.side * strafe; if (G.rng.next() < 0.005) d.side = -d.side; }
  return l;
}
function stop(e) { e.wantX = 0; e.wantZ = 0; }
// yaw of the player relative to the boss body (for turrets / heads)
function relYaw(e) { const p = G.player; return yawOf(p.x - e.x, p.z - e.z) - e.yaw; }
function turnToward(obj, target, rate, dt) {
  let d = target - obj.rotation.y; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  obj.rotation.y += Math.max(-rate * dt, Math.min(rate * dt, d));
}
// spread of lobbed shells around the player
function barrage(e, n, spread, opts = {}) {
  for (let i = 0; i < n; i++) {
    K.later(i * (opts.gap ?? 0.1), () => {
      if (!alive(e)) return;
      const p = G.player, a = G.rng.next() * 6.28, r = i === 0 ? 0 : G.rng.range(1.5, spread);
      K.lob(e.x + (opts.ox || 0), e.z + (opts.oz || 0), p.x + p.vx * 0.5 + Math.cos(a) * r, p.z + p.vz * 0.5 + Math.sin(a) * r, opts.T ?? 1.2, opts.r ?? 3, opts.dmg ?? 15, { y: opts.y ?? 5, look: opts.look, scale: opts.scale });
    });
  }
}
// sequential carpet of explosions along a telegraphed lane through (cx,cz)
function carpet(cx, cz, ang, len, w, damage, warn) {
  const dx = Math.cos(ang), dz = Math.sin(ang);
  const ax = cx - dx * len / 2, az = cz - dz * len / 2;
  G.fx?.telegraphLine?.(ax, az, ax + dx * len, az + dz * len, w, warn, 0xff2020);
  const n = Math.floor(len / (w * 1.3));
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    K.strike(ax + dx * len * k, az + dz * len * k, w * 1.1, damage, warn + i * 0.04, { noTele: true });
  }
}
// a telegraphed dash along a line: sets d.dash for the movement code
function dash(e, len, w, warn, speedMul, time) {
  const [dx, dz] = K.dirP(e), d = e.data;
  G.fx?.telegraphLine?.(e.x, e.z, e.x + dx * len, e.z + dz * len, w, warn, 0xff3020);
  d.dashDir = [dx, dz]; d.dashWarn = warn; d.dashT = time; d.dashMul = speedMul;
}
function runDash(e, dt) { // returns true while dashing / winding up
  const d = e.data;
  if (d.dashWarn > 0) { d.dashWarn -= dt; stop(e); K.face(e, d.dashDir[0], d.dashDir[1]); return true; }
  if (d.dashT > 0) {
    d.dashT -= dt; e.speedMul = d.dashMul; e.wantX = d.dashDir[0]; e.wantZ = d.dashDir[1];
    e.contactT = Math.min(e.contactT, 0.05);
    if (G.frame % 3 === 0) { K.plow(e, e.r + 1.5, 60); G.fx?.dust?.(e.x, e.z, 2); }
    if (d.dashT <= 0) { e.speedMul = d.rageSpeed || 1; K.unface(e); }
    return true;
  }
  return false;
}
function bigWalkerPlow(e, dmg = 25) { if (G.frame % 10 === 0) K.plow(e, e.r + 1, dmg); }

// ================================================================ SIEGE CRAWLER
const crawler = registerEnemy({
  id: 'crawler', name: 'SIEGE CRAWLER', ja: '攻城戦車', boss: true, hp: 1400, speed: 2.3, r: 4.2, mass: 30, damage: 18, contactCooldown: 1, xp: 80, score: 3000,
  build(e) { const m = BM.crawlerMesh(); e.data.m = m; return m.root; },
  init(e) { bossInit(e); e.armor = 0.1; },
  phaseAt: [0.5],
  phases: [['barrage', 'mines', 'charge'], ['barrage', 'mines', 'charge', 'spin']],
  onPhase(e) { phaseFx(e, 'SIEGE CRAWLER: OVERDRIVE', '攻城戦車 オーバードライブ'); e.data.rage = 0.7; e.data.rageSpeed = 1.3; e.speedMul = 1.3; },
  attacks: {
    barrage: { w: 3, busy: 1.4, cd: 2.6, run(e) { e.data.recoil = 1; barrage(e, e.data.phase ? 10 : 6, 9, { r: 3.2, dmg: 16, y: 5 }); } },
    mines: { w: 2, busy: 1.2, cd: 3, run(e) {
      const n = e.data.phase ? 12 : 8;
      for (let i = 0; i < n; i++) {
        const p = G.player, a = G.rng.next() * 6.28, r = rnd(3, 13), tx = p.x + Math.cos(a) * r, tz = p.z + Math.sin(a) * r;
        K.later(i * 0.07, () => { if (!alive(e)) return; K.lob(e.x, e.z, tx, tz, 1.0, 1.4, 6, { y: 5, color: 0xffa020 }); });
        K.later(i * 0.07 + 1.0, () => K.mine(tx, tz, 12, 0.6));
      }
    } },
    charge: { w: 2, busy: 2.4, cd: 3, ok: (e, l) => l < 34, run(e) { dash(e, 38, 4, 0.9, 7, 1.3); } },
    spin: { w: 2, busy: 2.2, cd: 3, run(e) {
      for (let w = 0; w < 4; w++) K.later(0.6 + w * 0.4, () => alive(e) && K.bulletRing(e, 18, { speed: 11, damage: 6, look: 'eshell', angle: w * 0.17, blocked: false, y: 4.5, r: 0.6, life: 3 }));
      G.fx?.telegraph?.(e.x, e.z, 7, 0.6, 0xffa020);
    } },
  },
  think(e, dt) {
    if (!G.player) return;
    if (runDash(e, dt)) return;
    const busy = brain(e, dt, crawler);
    if (busy) stop(e); else { const l = band(e, 8, 16, 0.3); if (l > 50) e.speedMul = 2; else e.speedMul = e.data.rageSpeed || 1; }
    bigWalkerPlow(e);
  },
  animate(e, dt) {
    const m = e.data.m, d = e.data;
    if (!G.player) return;
    turnToward(m.turret, relYaw(e), 2.5, dt);
    d.recoil = Math.max(0, (d.recoil || 0) - dt * 3);
    const rc = Math.sin(e.t * 30) * 0.3 * d.recoil;
    m.barrels[0].position.x = 0.6 - Math.max(0, rc); m.barrels[1].position.x = 0.6 - Math.max(0, -rc);
    m.root.position.y = Math.abs(Math.sin(e.t * 9)) * 0.08 * (Math.hypot(e.vx, e.vz) > 0.5 ? 1 : 0);
  },
  onDeath(e) { K.bossDeath(e, { r: 6, text: 'CRAWLER DESTROYED' }); },
  dispose: K.disposeMesh,
});

// ================================================================ SKY FORTRESS
const fortress = registerEnemy({
  id: 'fortress', name: 'SKY FORTRESS', ja: '空中要塞', boss: true, air: true, height: 11, hp: 1300, speed: 3.4, r: 4.8, mass: 30, damage: 0, xp: 80, score: 3000,
  build(e) { const m = BM.fortressMesh(); e.data.m = m; return m.root; },
  init(e) { bossInit(e); },
  phaseAt: [0.5],
  phases: [['drones', 'carpet', 'flak'], ['drones', 'carpet2', 'flak', 'rain']],
  onPhase(e) { phaseFx(e, 'SKY FORTRESS: ALL BAYS OPEN', '空中要塞 全格納庫開放'); e.data.rage = 0.75; },
  attacks: {
    drones: { w: 2, busy: 1.0, cd: 3, ok: () => G.enemies.count() < 280, run(e) {
      const n = e.data.phase ? 10 : 6;
      for (let i = 0; i < n; i++) K.later(i * 0.1, () => { if (alive(e)) G.enemies.spawn('drone', e.x + rnd(-3, 3), e.z + rnd(-3, 3)); });
      G.fx?.text?.(e.x, 12, e.z, 'LAUNCH', 0xffa030);
    } },
    carpet: { w: 3, busy: 1.0, cd: 3.2, run() { const p = G.player; carpet(p.x, p.z, G.rng.next() * 6.28, 70, 3, 16, 1.2); } },
    carpet2: { w: 3, busy: 1.2, cd: 3.4, run() { const p = G.player, a = G.rng.next() * 6.28; carpet(p.x, p.z, a, 70, 3, 16, 1.2); carpet(p.x, p.z, a + Math.PI / 2, 70, 3, 16, 1.5); } },
    flak: { w: 2, busy: 1.6, cd: 2.8, run(e) {
      G.fx?.telegraph?.(e.x, e.z, 5, 0.6, 0xffa020);
      for (let w = 0; w < 3; w++) K.later(0.6 + w * 0.35, () => alive(e) && K.bulletRing(e, 16, { speed: 12, damage: 5, look: 'eplasma', angle: w * 0.2, blocked: false, y: 9, r: 0.6 }));
    } },
    rain: { w: 2, busy: 1.4, cd: 3, run(e) { barrage(e, 10, 12, { look: 'erocket', T: 1.3, dmg: 14, y: 10, gap: 0.08 }); } },
  },
  think(e, dt) {
    const p = G.player; if (!p) return;
    brain(e, dt, fortress);
    // hover north of the player so it stays on screen
    const tx = p.x + Math.sin(e.t * 0.3) * 10, tz = p.z - 3;
    const dx = tx - e.x, dz = tz - e.z, l = Math.hypot(dx, dz) || 1;
    const s = Math.min(1, l / 6) * (l > 50 ? 3 : 1);
    e.wantX = dx / l * s; e.wantZ = dz / l * s;
    K.face(e, p.x - e.x, p.z - e.z);
  },
  animate(e, dt) {
    const m = e.data.m;
    for (let i = 0; i < m.rotors.length; i++) m.rotors[i].rotation.y += dt * (14 + i);
    m.body.position.y = Math.sin(e.t * 1.3) * 0.5;
    m.body.rotation.x = Math.sin(e.t * 0.9) * 0.05;
  },
  onDeath(e) { K.bossDeath(e, { r: 7, text: 'FORTRESS DOWN' }); },
  dispose: K.disposeMesh,
});

// ================================================================ HOPLITE TWINS
function twinCommon(e, def, dt) {
  const d = e.data;
  if (runDash(e, dt)) return;
  if (d.tetherT > 0) { d.tetherT -= dt; }
  const busy = brain(e, dt, def);
  if (busy) { stop(e); return; }
  const partner = d.partner && !d.partner.dead ? d.partner : null;
  if (def.id === 'twin_lance') band(e, 4, 9, 0.5);
  else if (partner) { // mortar flanks the opposite side from the lance
    const p = G.player, ox = p.x - (partner.x - p.x), oz = p.z - (partner.z - p.z);
    const dx = ox - e.x, dz = oz - e.z, l = Math.hypot(dx, dz) || 1;
    e.wantX = dx / l * Math.min(1, l / 4); e.wantZ = dz / l * Math.min(1, l / 4);
    K.face(e, p.x - e.x, p.z - e.z);
  } else band(e, 12, 18, 0.5);
}
function twinAnimate(e, dt) {
  const m = e.data.m, sp = Math.hypot(e.vx, e.vz);
  e.data.walk = (e.data.walk || 0) + dt * sp * 1.4;
  const s = Math.sin(stepA(e.data.walk)) * Math.min(0.6, sp * 0.15);
  m.legs[0].rotation.z = s; m.legs[1].rotation.z = -s;
  m.hip.position.y = 4.6 + Math.abs(Math.cos(stepA(e.data.walk))) * 0.2;
  m.arms[0].rotation.z = -s * 0.7; m.arms[1].rotation.z = s * 0.7;
  if (G.player) turnToward(m.torso, relYaw(e), 3, dt);
  if (e.data.windup > 0) { e.data.windup -= dt; m.arms[0].rotation.z = 1.2; m.arms[1].rotation.z = 1.2; }
}
function twinDeath(e) {
  const partner = e.data.partner;
  if (partner && !partner.dead) {
    K.bossDeath(e, { r: 3, n: 5, noChest: true, text: 'ONE DOWN', gold: 4, xp: 40 });
    partner.data.rage = 0.6; partner.data.rageSpeed = 1.4; partner.speedMul = 1.4;
    phaseFx(partner, partner.def.name + ': ENRAGED', (partner.def.ja || '') + ' 激昂');
  } else K.bossDeath(e, { r: 5, text: 'TWINS DESTROYED' });
}
const tether = { w: 2, busy: 1.0, cd: 4, ok: (e) => e.data.partner && !e.data.partner.dead && e.data.partner.data.tetherT <= 0, run(e) {
  const a = e, b = e.data.partner;
  a.data.tetherT = b.data.tetherT = 4;
  G.fx?.text?.(e.x, 7, e.z, 'LINK', 0xff7a20);
  // warn: a flickering line between the two for 1 s, then the live beam for 2.2 s
  for (let i = 0; i < 5; i++) K.later(i * 0.2, () => { if (!a.dead && !b.dead) G.fx?.telegraphLine?.(a.x, a.z, b.x, b.z, 1.2, 0.22, 0xff7a20); });
  K.later(1.0, () => { if (!a.dead && !b.dead) K.tether(a, b, 1.1, 14, 2.2); });
} };
const twinLance = registerEnemy({
  id: 'twin_lance', name: 'HOPLITE LANCE', ja: '双子機兵・槍', boss: true, hp: 800, speed: 3.6, r: 2.6, mass: 25, damage: 16, contactCooldown: 0.8, xp: 50, score: 2000,
  build(e) { const m = BM.hopliteMesh('lance'); e.data.m = m; return m.root; },
  init(e, o) {
    bossInit(e); e.data.tetherT = 3;
    if (!o.partner) { // spawn the mortar twin beside it
      const b = G.enemies.spawn('twin_mortar', e.x + 8, e.z + 4, { partner: e });
      if (b) { e.data.partner = b; b.data.partner = e; }
    }
  },
  phaseAt: [0.5],
  phases: [['slash', 'lance', 'tether'], ['slash', 'lance', 'tether', 'fan']],
  onPhase(e) { e.data.rage = Math.min(e.data.rage, 0.8); G.fx?.text?.(e.x, 8, e.z, 'LANCE: OVERCLOCK', 0xffd400); },
  attacks: {
    slash: { w: 3, busy: 1.6, cd: 2.2, ok: (e, l) => l < 26, run(e) { e.data.windup = 0.7; dash(e, 24, 2.6, 0.7, 6, 0.6); } },
    lance: { w: 3, busy: 1.1, cd: 2.4, run(e) {
      const [dx, dz] = K.dirP(e); e.data.windup = 0.8;
      K.lineStrike(e.x, e.z, e.x + dx * 36, e.z + dz * 36, 1.3, 18, 0.8, { color: 0xffc020, beamColor: 0xfff080 });
    } },
    fan: { w: 2, busy: 1.3, cd: 2.8, run(e) {
      const a0 = K.angP(e); e.data.windup = 0.9;
      for (let i = -2; i <= 2; i++) { const a = a0 + i * 0.35; K.lineStrike(e.x, e.z, e.x + Math.cos(a) * 30, e.z + Math.sin(a) * 30, 1.0, 14, 0.9, { color: 0xffc020, beamColor: 0xfff080 }); }
    } },
    tether,
  },
  think(e, dt) { if (G.player) twinCommon(e, twinLance, dt); },
  animate: twinAnimate,
  onDeath: twinDeath,
  dispose: K.disposeMesh,
});
const twinMortar = registerEnemy({
  id: 'twin_mortar', name: 'HOPLITE MORTAR', ja: '双子機兵・迫撃', boss: true, hp: 800, speed: 3.2, r: 2.6, mass: 25, damage: 16, contactCooldown: 0.8, xp: 50, score: 2000,
  build(e) { const m = BM.hopliteMesh('mortar'); e.data.m = m; return m.root; },
  init(e) { bossInit(e); e.data.tetherT = 3; e.data.cd = 2; },
  phaseAt: [0.5],
  phases: [['volley', 'rockets', 'tether'], ['volley', 'rockets', 'tether', 'ring']],
  onPhase(e) { e.data.rage = Math.min(e.data.rage, 0.8); G.fx?.text?.(e.x, 8, e.z, 'MORTAR: OVERCLOCK', 0xffa030); },
  attacks: {
    volley: { w: 3, busy: 1.2, cd: 2.4, run(e) { e.data.windup = 0.6; barrage(e, e.data.phase ? 8 : 5, 8, { dmg: 14, y: 6 }); } },
    rockets: { w: 2, busy: 1.0, cd: 2.8, run(e) {
      e.data.windup = 0.6;
      G.fx?.telegraph?.(e.x, e.z, 3.5, 0.6, 0xffa020);
      for (let i = 0; i < 6; i++) K.later(0.6 + i * 0.1, () => {
        if (!alive(e)) return;
        const a = K.angP(e) + (i - 2.5) * 0.4;
        G.shots.fire({ team: 'enemy', x: e.x, z: e.z, y: 5, vx: Math.cos(a) * 11, vz: Math.sin(a) * 11, r: 0.6, damage: 0, life: 3.5, look: 'erocket', homing: 1.3, blocked: false, explode: { r: 2.2, damage: K.dmg(10) } });
      });
    } },
    ring: { w: 2, busy: 1.4, cd: 2.6, run(e) { G.fx?.telegraph?.(e.x, e.z, 4, 0.6, 0xffa020); for (let w = 0; w < 3; w++) K.later(0.6 + w * 0.3, () => alive(e) && K.bulletRing(e, 14, { speed: 10, damage: 6, look: 'eplasma', angle: w * 0.22, y: 3, r: 0.6 })); } },
    tether,
  },
  think(e, dt) { if (G.player) twinCommon(e, twinMortar, dt); },
  animate: twinAnimate,
  onDeath: twinDeath,
  dispose: K.disposeMesh,
});

// ================================================================ RAILGUN WALKER
const railgun = registerEnemy({
  id: 'railgun', name: 'RAILGUN WALKER', ja: '電磁砲歩行機', boss: true, hp: 1300, speed: 2.6, r: 3.2, mass: 30, damage: 15, contactCooldown: 1, xp: 80, score: 3000,
  build(e) { const m = BM.railMesh(); e.data.m = m; return m.root; },
  init(e) { bossInit(e); e.data.charge = 0; },
  phaseAt: [0.5],
  phases: [['rail', 'rail', 'coil', 'quake'], ['fan', 'rail', 'coil', 'quake', 'snipe']],
  onPhase(e) { phaseFx(e, 'RAILGUN: CAPACITORS OVERLOADED', '電磁砲 過充電'); e.data.rage = 0.75; },
  attacks: {
    rail: { w: 3, busy: 1.6, cd: 2.2, run(e) {
      const [dx, dz] = K.dirP(e); e.data.charge = 1.1; e.data.aimA = Math.atan2(dz, dx);
      K.lineStrike(e.x, e.z, e.x + dx * 75, e.z + dz * 75, 1.7, 26, 1.1, { color: 0xffd400, beamColor: 0xfff080, y: 7 });
      K.later(1.1, () => { G.fx?.shake?.(0.4); G.fx?.flash?.(0xfff080, 0.15); });
    } },
    fan: { w: 3, busy: 1.8, cd: 2.6, run(e) {
      const a0 = K.angP(e); e.data.charge = 1.2; e.data.aimA = a0;
      for (let i = -1; i <= 1; i++) { const a = a0 + i * 0.42; K.lineStrike(e.x, e.z, e.x + Math.cos(a) * 70, e.z + Math.sin(a) * 70, 1.5, 22, 1.2 + Math.abs(i) * 0.25, { color: 0xffd400, beamColor: 0xfff080, y: 7 }); }
    } },
    coil: { w: 2, busy: 1.5, cd: 2.4, run(e) {
      G.fx?.telegraph?.(e.x, e.z, 5, 0.6, 0xffa020);
      for (let w = 0; w < 2; w++) K.later(0.6 + w * 0.45, () => alive(e) && K.bulletRing(e, 20, { speed: 9, damage: 6, look: 'eplasma', angle: w * 0.16, y: 6, r: 0.6, blocked: false, life: 4 }));
    } },
    quake: { w: 3, busy: 1.4, cd: 2.5, ok: (e, l) => l < 9, run(e) {
      G.fx?.telegraph?.(e.x, e.z, 13, 0.85, 0xff9040);
      K.strike(e.x, e.z, 7, 20, 0.85, { onEnd: (h) => K.ringWave(h.x, h.z, 13, 14, 10) });
    } },
    snipe: { w: 2, busy: 2.4, cd: 3, run(e) { // three quick tracking rails
      for (let i = 0; i < 3; i++) K.later(i * 0.6, () => {
        if (!alive(e)) return;
        const [dx, dz] = K.dirP(e); e.data.aimA = Math.atan2(dz, dx); e.data.charge = 0.7;
        K.lineStrike(e.x, e.z, e.x + dx * 70, e.z + dz * 70, 1.1, 16, 0.7, { color: 0xffd400, beamColor: 0xfff080, y: 7 });
      });
    } },
  },
  think(e, dt) {
    if (!G.player) return;
    const busy = brain(e, dt, railgun);
    if (busy) { stop(e); if (e.data.aimA !== undefined) K.face(e, Math.cos(e.data.aimA), Math.sin(e.data.aimA)); }
    else { K.unface(e); band(e, 9, 16, 0.4); }
    bigWalkerPlow(e, 20);
  },
  animate(e, dt) {
    const m = e.data.m, d = e.data, sp = Math.hypot(e.vx, e.vz);
    d.walk = (d.walk || 0) + dt * sp * 1.2;
    const s = Math.sin(stepA(d.walk)) * Math.min(0.5, sp * 0.18);
    m.legs[0].thigh.rotation.z = s; m.legs[1].thigh.rotation.z = -s;
    m.legs[0].shin.rotation.z = Math.max(0, -s) * 0.8; m.legs[1].shin.rotation.z = Math.max(0, s) * 0.8;
    m.hip.position.y = 6.4 + Math.abs(Math.cos(stepA(d.walk))) * 0.25 * Math.min(1, sp);
    d.charge = Math.max(0, d.charge - dt);
    m.gun.rotation.z = d.charge > 0 ? 0.05 : Math.sin(e.t) * 0.05;
    m.gun.position.x = d.charge > 0 ? -0.3 + Math.sin(e.t * 60) * 0.05 : 0;
  },
  onDeath(e) { K.bossDeath(e, { r: 5, text: 'WALKER DOWN' }); },
  dispose: K.disposeMesh,
});

// ================================================================ DRILL WYRM
// surfaces to fight, dives (moved far away so nothing can hit it), then
// erupts under the player after a warning ring.
const wyrm = registerEnemy({
  id: 'wyrm', name: 'DRILL WYRM', ja: '掘削竜', boss: true, hp: 1300, speed: 4.2, r: 3.2, mass: 30, damage: 16, contactCooldown: 0.8, xp: 80, score: 3000,
  build(e) { const m = BM.wyrmMesh(); e.data.m = m; return m.root; },
  init(e) { bossInit(e); const d = e.data; d.st = 'surface'; d.stT = 5; d.hist = []; d.sink = 0; d.erupts = 0; },
  phaseAt: [0.5],
  phases: [['spray', 'drill'], ['spray', 'drill', 'spikes']],
  onPhase(e) { phaseFx(e, 'DRILL WYRM: FRENZY', '掘削竜 暴走'); e.data.rage = 0.7; },
  attacks: {
    spray: { w: 2, busy: 1.2, cd: 2.2, run(e) { barrage(e, e.data.phase ? 9 : 6, 10, { look: 'rock', T: 1.1, dmg: 13, r: 2.6, y: 3 }); } },
    drill: { w: 2, busy: 1.8, cd: 2.4, ok: (e, l) => l < 30, run(e) { dash(e, 30, 3.2, 0.8, 4, 1.0); } },
    spikes: { w: 2, busy: 1.4, cd: 2.6, run(e) {
      for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.28, r = 8; K.strike(e.x + Math.cos(a) * r, e.z + Math.sin(a) * r, 2.6, 14, 0.8 + (i % 2) * 0.3); }
    } },
  },
  think(e, dt) {
    const d = e.data, p = G.player; if (!p) return;
    d.stT -= dt;
    if (d.st === 'surface') {
      if (!runDash(e, dt)) { const busy = brain(e, dt, wyrm); if (busy) stop(e); else band(e, 5, 12, 0.6); }
      if (d.stT <= 0 && d.busy <= 0 && !(d.dashT > 0)) { d.st = 'dive'; d.stT = 0.9; G.fx?.dust?.(e.x, e.z, 5); G.fx?.debris?.(e.x, 1, e.z, 10, 0xa08a60); }
      bigWalkerPlow(e, 20);
    } else if (d.st === 'dive') {
      stop(e); d.sink = 1 - d.stT / 0.9;
      if (d.stT <= 0) { d.st = 'under'; d.stT = 1.2; d.ux = e.x; d.uz = e.z; d.erupts = d.phase ? 3 : 1; e.x += 500; d.hist.length = 0; }
    } else if (d.st === 'under') {
      e.contactT = 1;
      // a dust trail tunnels toward the player
      const dx = p.x - d.ux, dz = p.z - d.uz, l = Math.hypot(dx, dz) || 1;
      d.ux += dx / l * Math.min(l, 16 * dt); d.uz += dz / l * Math.min(l, 16 * dt);
      e.x = p.x + 500; e.z = p.z; e.wantX = 0; e.wantZ = 0;
      if (G.frame % 6 === 0) G.fx?.dust?.(d.ux, d.uz, 1.5);
      if (d.stT <= 0) { d.st = 'warn'; d.stT = 1.0; d.tx = p.x; d.tz = p.z; G.fx?.telegraph?.(d.tx, d.tz, 11, 1.0, 0xff9040); K.strike(d.tx, d.tz, 5, 22, 1.0, { color: 0xffa020, onEnd: (h) => K.ringWave(h.x, h.z, 11, 16, 8) }); }
    } else if (d.st === 'warn') {
      e.contactT = 1; e.x = p.x + 500; e.z = p.z;
      if (G.frame % 4 === 0) G.fx?.dust?.(d.tx + rnd(-2, 2), d.tz + rnd(-2, 2), 1.5);
      if (d.stT <= 0) {
        e.x = d.tx; e.z = d.tz; e.vx = e.vz = 0; d.hist.length = 0; d.sink = 1; d.st = 'rise'; d.stT = 0.6;
        G.fx?.debris?.(e.x, 1, e.z, 16, 0xa08a60); G.fx?.shake?.(0.6);
        K.plow(e, 6, 200);
      }
    } else if (d.st === 'rise') {
      stop(e); d.sink = d.stT / 0.6;
      if (d.stT <= 0) {
        d.sink = 0;
        if (--d.erupts > 0) { d.st = 'dive'; d.stT = 0.5; }
        else { d.st = 'surface'; d.stT = rnd(6, 8); d.busy = 0.6; }
      }
    }
  },
  animate(e, dt) {
    const m = e.data.m, d = e.data;
    m.root.visible = !(d.st === 'under' || d.st === 'warn');
    m.root.position.y = -d.sink * 7;
    m.drill.rotation.y += dt * (d.dashT > 0 ? 30 : 8);
    // trailing segments follow the head's path
    const h = d.hist;
    if (!h.length || Math.hypot(h[0][0] - e.x, h[0][1] - e.z) > 0.6) { h.unshift([e.x, e.z]); if (h.length > 40) h.pop(); }
    const c = Math.cos(e.yaw), s = Math.sin(e.yaw);
    for (let i = 0; i < m.segs.length; i++) {
      const seg = m.segs[i], k = (i + 1) * 4;
      let wx, wz;
      if (h[k]) { wx = h[k][0]; wz = h[k][1]; } else { wx = e.x - Math.cos(-e.yaw) * (i + 1) * 2.4; wz = e.z - Math.sin(-e.yaw) * (i + 1) * 2.4; }
      const dx = wx - e.x, dz = wz - e.z;
      seg.position.x = dx * c - dz * s; seg.position.z = dx * s + dz * c;
      seg.position.y = 1.6 + Math.sin(e.t * 5 + i) * 0.2;
      const nx = (h[k - 4] ? h[k - 4][0] : e.x) - wx, nz = (h[k - 4] ? h[k - 4][1] : e.z) - wz;
      if (nx * nx + nz * nz > 0.01) seg.rotation.y = yawOf(nx, nz) - e.yaw;
    }
  },
  onDeath(e) { if (e.data.st === 'under' || e.data.st === 'warn') { e.x = e.data.tx ?? e.data.ux; e.z = e.data.tz ?? e.data.uz; } K.bossDeath(e, { r: 6, text: 'WYRM DESTROYED' }); },
  // underground: refund damage (it's 500 u away, but bombs/nukes might still reach)
  onHit(e, amount) { if (e.data.st === 'under' || e.data.st === 'warn') e.hp += amount; },
  dispose: K.disposeMesh,
});

// ================================================================ OMEGA COLOSSUS (final)
registerEnemy({
  id: 'omega_gen', name: 'Shield Generator', ja: 'シールド発生装置', hp: 420, speed: 0, r: 2.0, mass: 999, damage: 0, xp: 15, capacity: 8, score: 500,
  parts: [{ geo: GEO.generator, material: K.unitMaterial(), color: 0xffffff }],
  think(e) { e.wantX = 0; e.wantZ = 0; e.kx = 0; e.kz = 0; },
  onDeath(e) {
    G.fx?.explode?.(e.x, e.z, 5, 'enemy'); G.fx?.text?.(e.x, 6, e.z, 'GENERATOR DOWN', 0x40e0ff);
    const o = e.data.owner; if (o && !o.dead) o.data.gens = Math.max(0, o.data.gens - 1);
  },
});

const omega = registerEnemy({
  id: 'omega', name: 'OMEGA COLOSSUS', ja: '決戦巨神オメガ', boss: true, final: true, hp: 5000, speed: 1.8, r: 5, mass: 200, damage: 25, contactCooldown: 1, xp: 300, score: 50000,
  build(e) { const m = BM.omegaMesh(); m.root.scale.setScalar(0.8); e.data.m = m; return m.root; },
  init(e) {
    const d = e.data;
    d.phase = 0; d.busy = 0; d.cd = 1.5; d.rage = 1; d.st = 'intro'; d.stT = 3.2; d.gens = 0; d.shield = false;
    e.y = 45;
    G.fx?.flash?.(0xffffff, 0.5); G.fx?.shake?.(0.6);
    G.events.emit('waveEvent', 'OMEGA COLOSSUS', { ja: '決戦巨神オメガ 出現' });
    G.fx?.telegraph?.(e.x, e.z, 18, 3.2, 0xff2020);
    if (G.run) G.run.finalBoss = true;
  },
  phaseAt: [0.66, 0.33],
  phases: [
    ['salvo', 'sweep', 'slam'],
    ['salvo', 'sweep', 'slam', 'drones'],
    ['salvo', 'sweep2', 'slam2', 'drones', 'cannon', 'cannon'],
  ],
  onPhase(e, ph) {
    const d = e.data;
    if (ph === 1) { // shield phase: generators must die
      d.shield = true; d.gens = 4; d.rage = 1.2;
      phaseFx(e, 'OMEGA SHIELD UP: DESTROY THE GENERATORS', 'シールド展開 発生装置を破壊せよ');
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const g = G.enemies.spawn('omega_gen', e.x + Math.cos(a) * 20, e.z + Math.sin(a) * 20, { hpMul: 0.5 });
        if (g) { g.data.owner = e; d.genList = d.genList || []; d.genList.push(g); } else d.gens--;
      }
    } else if (ph === 2) {
      d.rage = 0.6; e.speedMul = 1.4;
      phaseFx(e, 'OMEGA COLOSSUS: LIMITER RELEASED', 'リミッター解除');
      d.m.root.traverse((o) => { if (o.material?.emissive) { o.userData.baseEmissive = 0x400808; o.material.emissive.setHex(0x400808); } });
    }
  },
  attacks: {
    salvo: { w: 3, busy: 1.6, cd: 2.4, run(e) {
      const n = e.data.phase === 2 ? 16 : 10;
      e.data.podKick = 1;
      for (let i = 0; i < n; i++) K.later(i * 0.08, () => {
        if (!alive(e)) return;
        const p = G.player, a = G.rng.next() * 6.28, r = i < 2 ? 0 : rnd(2, 13), side = i % 2 ? 1 : -1;
        const sx = e.x - Math.sin(-e.yaw) * 3.5 * side, sz = e.z + Math.cos(-e.yaw) * 3.5 * side;
        K.lob(sx, sz, p.x + Math.cos(a) * r + p.vx * 0.4, p.z + Math.sin(a) * r + p.vz * 0.4, 1.3, 3, 16, { y: 13, look: 'erocket' });
      });
    } },
    sweep: { w: 3, busy: 3.0, cd: 2.2, run(e) { omegaSweep(e, 1); } },
    sweep2: { w: 3, busy: 3.2, cd: 2.2, run(e) { omegaSweep(e, 1); omegaSweep(e, -1, 0.4); } },
    slam: { w: 3, busy: 2.0, cd: 2.2, ok: (e, l) => l < 22, run(e) { omegaSlam(e, 1); } },
    slam2: { w: 3, busy: 2.4, cd: 2.2, ok: (e, l) => l < 24, run(e) { omegaSlam(e, 2); } },
    drones: { w: 2, busy: 1.2, cd: 2.5, ok: () => G.enemies.count() < 260, run(e) {
      G.fx?.text?.(e.x, 14, e.z, 'DEPLOY', 0xffa030);
      for (let i = 0; i < 12; i++) K.later(i * 0.06, () => { if (alive(e)) { const a = G.rng.next() * 6.28; G.enemies.spawn('drone', e.x + Math.cos(a) * 6, e.z + Math.sin(a) * 6, { elite: i === 0 }); } });
    } },
    cannon: { w: 2, busy: 2.4, cd: 2.4, run(e) {
      const [dx, dz] = K.dirP(e); e.data.aimA = Math.atan2(dz, dx); e.data.coreCharge = 1.5;
      G.fx?.text?.(e.x, 14, e.z, 'OMEGA CANNON', 0xffa030);
      K.lineStrike(e.x, e.z, e.x + dx * 80, e.z + dz * 80, 4.2, 38, 1.5, { color: 0xff2020, beamColor: 0xffc040, y: 9 });
      K.later(1.5, () => { G.fx?.flash?.(0xffc040, 0.3); G.fx?.shake?.(0.8); });
    } },
  },
  think(e, dt) {
    const d = e.data, p = G.player; if (!p) return;
    d.stT -= dt;
    if (d.st === 'intro') { // descends from the sky on thrusters
      stop(e); e.contactT = 1;
      e.y = Math.max(0, 45 * (d.stT / 3.2) ** 2);
      d.m.thrusters.forEach((t) => { t.visible = true; t.scale.y = 0.8 + Math.random() * 0.5; });
      if (d.stT <= 0) {
        e.y = 0; d.st = 'fight'; d.m.thrusters.forEach((t) => { t.visible = false; });
        G.fx?.flash?.(0xffffff, 0.7); G.fx?.shake?.(1); G.fx?.dust?.(e.x, e.z, 10);
        K.plow(e, 12, 500);
        K.ringWave(e.x, e.z, 18, 18, 10);
        G.fx?.text?.(e.x, 16, e.z, 'OMEGA COLOSSUS', 0xff3020);
      }
      return;
    }
    if (d.shield) {
      if (d.gens <= 0) {
        d.shield = false; e.status.stun = 3; d.busy = 0; d.cd = 3.5;
        phaseFx(e, 'SHIELD DOWN: OMEGA STAGGERED', 'シールド消失 オメガ停止');
      } else if (G.frame % 12 === 0 && d.genList) {
        for (const g of d.genList) if (!g.dead) G.fx?.beam?.(g.x, 5.8, g.z, e.x, 9, e.z, 0x40e0ff, 0.5, 0.22);
      }
    }
    const busy = brain(e, dt, omega);
    if (busy) { stop(e); if (d.aimA !== undefined && d.coreCharge > 0) K.face(e, Math.cos(d.aimA), Math.sin(d.aimA)); }
    else { band(e, 9, 16, 0.25); K.unface(e); }
    if (d.shield && e.hp < e.maxHp * 0.66) e.hp = e.maxHp * 0.66;
    bigWalkerPlow(e, 60);
  },
  onHit(e, amount) {
    const d = e.data;
    if (d.st === 'intro' || d.shield) {
      e.hp += amount;
      if (G.rng.next() < 0.08) G.fx?.text?.(e.x, 12, e.z, d.shield ? 'SHIELDED' : 'IMMUNE', 0x40e0ff);
    }
  },
  animate(e, dt) {
    const m = e.data.m, d = e.data, sp = Math.hypot(e.vx, e.vz);
    d.walk = (d.walk || 0) + dt * sp * 0.9;
    const s = Math.sin(stepA(d.walk)) * Math.min(0.4, sp * 0.2);
    m.legs[0].thigh.rotation.z = s; m.legs[1].thigh.rotation.z = -s;
    m.legs[0].shin.rotation.z = Math.max(0, -s) * 0.9; m.legs[1].shin.rotation.z = Math.max(0, s) * 0.9;
    m.hip.position.y = 9.6 + Math.abs(Math.cos(stepA(d.walk))) * 0.3 * Math.min(1, sp);
    m.torso.rotation.x = Math.sin(e.t * 0.8) * 0.03;
    // arms: slam raises the fist; sweep points the cannon
    d.slamPose = Math.max(0, (d.slamPose || 0) - dt);
    d.sweepPose = Math.max(0, (d.sweepPose || 0) - dt);
    d.podKick = Math.max(0, (d.podKick || 0) - dt * 2);
    d.coreCharge = Math.max(0, (d.coreCharge || 0) - dt);
    const fistUp = d.slamPose > 0.9 ? 2.4 : d.slamPose > 0 ? -0.3 : Math.sin(stepA(d.walk)) * 0.25;
    m.armR.rotation.z += (fistUp - m.armR.rotation.z) * Math.min(1, dt * 10);
    const cannon = d.sweepPose > 0 ? 1.45 : -Math.sin(stepA(d.walk)) * 0.25;
    m.armL.rotation.z += (cannon - m.armL.rotation.z) * Math.min(1, dt * 8);
    if (d.sweepPose > 0 && d.sweepAng !== undefined) m.armL.rotation.y = d.sweepAng - e.yaw; else m.armL.rotation.y *= 0.9;
    for (const pd of m.pods) pd.position.x = -0.4 - d.podKick * 0.6;
    const sc = d.coreCharge > 0 ? 1 + Math.sin(e.t * 40) * 0.1 : 1;
    m.torso.scale.set(1, 1, sc);
  },
  onDeath(e) {
    K.bossDeath(e, { r: 9, n: 16, noChest: true, text: 'OMEGA DESTROYED', xp: 200, gold: 20 });
    for (const o of G.enemies.list) if (!o.boss && !o.dead) o.def.id === 'omega_gen' || o.def.id === 'drone' ? G.enemies.remove(o) : 0;
  },
  dispose: K.disposeMesh,
});

function omegaSweep(e, dir, delay = 0) {
  const d = e.data;
  const a0 = K.angP(e) - dir * 1.1, a1 = a0 + dir * 2.2;
  const L = 42;
  // telegraph: fan of lines covering the arc
  for (let i = 0; i <= 6; i++) { const a = a0 + (a1 - a0) * (i / 6); G.fx?.telegraphLine?.(e.x, e.z, e.x + Math.cos(a) * L, e.z + Math.sin(a) * L, 1.2, 0.9 + delay, 0xff3020); }
  K.later(0.9 + delay, () => {
    if (!alive(e)) return;
    d.sweepPose = 1.9;
    K.sweep(e, a0, a1, L, 1.3, 12, 1.8, { y: 8, color: 0xff3a20 });
    // track the arm along the sweep
    for (let i = 0; i <= 9; i++) K.later(i * 0.2, () => { d.sweepAng = yawOf(Math.cos(a0 + (a1 - a0) * i / 9), Math.sin(a0 + (a1 - a0) * i / 9)); });
  });
}
function omegaSlam(e, rings) {
  const d = e.data, [dx, dz] = K.dirP(e);
  const x = e.x + dx * 6, z = e.z + dz * 6;
  d.slamPose = 1.95;
  G.fx?.telegraph?.(x, z, 16, 1.0, 0xff9040);
  K.strike(x, z, 8, 26, 1.0, { color: 0xff3020, onEnd: (h) => {
    G.fx?.shake?.(0.9); G.fx?.dust?.(h.x, h.z, 8);
    for (let r = 0; r < rings; r++) K.later(r * 0.55, () => K.ringWave(h.x, h.z, 16, 15, 12));
  } });
}
