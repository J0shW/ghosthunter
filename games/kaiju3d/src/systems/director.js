// Spawning timeline: pressure curve, formations, random events, mini bosses,
// the final boss. OWNER: enemies & bosses agent.
//
// Interface: update(dt), hpScale() -> enemy hp multiplier, dmgScale() -> enemy
//   shot damage multiplier, reset(), threat (HUD label 'DEFCON 5'..'DEFCON 1',
//   'FINAL'), phase (0..5), target (current budget), weight (alive budget),
//   jump(seconds) (test hook: skip time, triggers the latest boss/phase),
//   spawnBoss(poolId), event(name) (force a random event), bossQueue,
//   threatJa (Japanese subtitle of threat).
// Emits 'waveEvent' (label, { ja }) for UI banners: label is the English
// string (as before); the second arg carries the Japanese subtitle. Bosses emit 'bossSpawned' via
// the generic enemy system.
import { G, RUN_LENGTH } from '../core/game.js';
import { UNIT_INFO } from '../content/enemies.js';
import { MINI_BOSSES, BOSS_SPAWN_ID } from '../content/bosses.js';
import * as K from '../content/models/units/kit.js';

const PHASE_LEN = 180;
const MAX_ALIVE = 300;
const LABELS = ['DEFCON 5', 'DEFCON 4', 'DEFCON 3', 'DEFCON 2', 'DEFCON 1', 'FINAL'];
// Japanese subtitles for the broadcast UI (second waveEvent arg: { ja })
const LABELS_JA = ['警戒レベル5', '警戒レベル4', '警戒レベル3', '警戒レベル2', '警戒レベル1', '最終局面'];
const JA = {
  'ALL UNITS: FALL BACK': '全部隊 撤退せよ', 'WARNING: MASSIVE SIGNAL': '警告 巨大反応接近',
  'AIR RAID': '空襲警報', 'STRIKE WING INBOUND': '攻撃機編隊 接近中', 'CONVOY SPOTTED': '輸送隊を発見',
  'SUPPLY DROP': '補給物資 投下', 'ELITE SQUAD': '精鋭部隊 出現', 'HOPLITE TWINS': '双子機兵',
};
// unit mix per phase: [id, weight]
const MIX = [
  [['infantry', 10], ['jeep', 3]],
  [['infantry', 8], ['jeep', 2], ['rocket', 4], ['riot', 4], ['tank', 2.5]],
  [['infantry', 6], ['rocket', 3], ['riot', 3], ['tank', 2], ['flamer', 4], ['gunship', 1.5], ['drone', 4], ['medic', 1.5], ['jeep', 1]],
  [['infantry', 5], ['rocket', 2], ['riot', 2], ['tank', 2], ['flamer', 3], ['gunship', 1.5], ['drone', 3], ['medic', 1], ['artillery', 2], ['mech', 2], ['engineer', 1.5], ['apc', 1.5], ['jeep', 1]],
  [['infantry', 5], ['rocket', 2.5], ['riot', 2.5], ['tank', 2.5], ['flamer', 3], ['gunship', 2], ['drone', 3.5], ['medic', 1.2], ['artillery', 2], ['mech', 2.5], ['engineer', 1.5], ['apc', 1.5], ['sniper', 2.5], ['jeep', 1]],
];
const EVENTS = ['airraid', 'convoy', 'supply', 'elites', 'jets'];

export function createDirector() {
  let spawnT = 0, eventT = 0, lastPhase = -1, bossesDone = new Set(), pool = [], finalState = 0, lastT = 0, raidT = 0;

  const d = {
    threat: LABELS[0], threatJa: LABELS_JA[0], phase: 0, target: 0, weight: 0, bossQueue: pool,
    // enemy hp multiplier over the run (also applied to bosses)
    hpScale: () => { const t = G.run?.time || 0; return 1 + t / 200 + (t / 600) ** 2; },
    dmgScale: () => 1 + (G.run?.time || 0) / 700,

    reset() {
      spawnT = 1; eventT = 50; lastPhase = -1; bossesDone = new Set(); finalState = 0; lastT = 0; raidT = 0;
      pool.length = 0; pool.push(...G.rng.shuffle(MINI_BOSSES.slice()));
      d.threat = LABELS[0]; d.threatJa = LABELS_JA[0]; d.phase = 0; d.target = 0; d.weight = 0;
      K.reset();
      if (G.cam) G.cam.zoomTarget = 1;
    },

    update(dt) {
      K.update(dt);
      const p = G.player, r = G.run;
      if (!p || !r || p.dead) return;
      const t = r.time;
      const ph = t >= RUN_LENGTH ? 5 : Math.min(4, Math.floor(t / PHASE_LEN));
      if (ph !== lastPhase) enterPhase(ph, lastPhase);
      // boss slots at each phase start (3:00, 6:00, 9:00, 12:00)
      for (let i = 1; i <= 4; i++) if (t >= i * PHASE_LEN && !bossesDone.has(i)) { bossesDone.add(i); if (t - i * PHASE_LEN < 20) d.spawnBoss(); }
      // final boss timeline
      if (t >= RUN_LENGTH - 30 && finalState === 0) { finalState = 1; emit('ALL UNITS: FALL BACK'); }
      if (t >= RUN_LENGTH - 12 && finalState === 1) { finalState = 2; emit('WARNING: MASSIVE SIGNAL'); G.fx?.flash?.(0xff2020, 0.25); }
      if (finalState === 2) retreat(dt);
      if (t >= RUN_LENGTH && finalState === 2) { finalState = 3; spawnFinal(); }
      lastT = t;
      if (finalState > 0) return;

      // pressure budget
      d.target = targetAt(t) * (G.enemies.bosses.length ? 0.6 : 1);
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = 0.6;
        d.weight = 0;
        for (const e of G.enemies.list) if (!e.dead && !e.boss) d.weight += UNIT_INFO[e.def.id]?.w || 1;
        let tries = 3;
        while (d.weight < d.target && tries-- > 0 && G.enemies.count() < MAX_ALIVE - 10) d.weight += spawnGroup(ph);
      }
      // random events
      eventT -= dt;
      if (eventT <= 0 && t > 40) { eventT = rnd(38, 60) - ph * 3; d.event(); }
      // phase 4+: occasional lone strafing jet
      raidT -= dt;
      if (ph >= 3 && raidT <= 0) { raidT = rnd(14, 22) - ph * 1.5; G.enemies.spawn('jet', p.x, p.z, { mode: G.rng.chance(0.5) ? 'strafe' : 'bomb' }); }
    },

    spawnBoss(id) {
      id = id || pool.shift() || G.rng.pick(MINI_BOSSES);
      const p = G.player; if (!p) return null;
      const [x, z] = ring(p, 30, -Math.PI / 2 + rnd(-0.8, 0.8)); // north-ish: on screen soon
      const e = G.enemies.spawn(BOSS_SPAWN_ID[id] || id, x, z);
      if (e) { emit('WARNING: ' + (id === 'twins' ? 'HOPLITE TWINS' : e.def.name), '警告 ' + (id === 'twins' ? JA['HOPLITE TWINS'] : e.def.ja || '')); G.fx?.shake?.(0.4); }
      return e;
    },

    event(name) {
      const p = G.player; if (!p) return;
      name = name || G.rng.pick(d.phase < 1 ? ['convoy', 'supply'] : d.phase < 3 ? ['airraid', 'convoy', 'supply', 'elites'] : EVENTS);
      if (name === 'airraid') {
        emit('AIR RAID');
        const n = 2 + Math.min(3, d.phase);
        for (let i = 0; i < n; i++) {
          const a = G.rng.next() * Math.PI, off = rnd(-10, 10);
          K.later(i * 1.1, () => { const q = G.player; if (!q) return; carpetLane(q.x + Math.cos(a + 1.57) * off, q.z + Math.sin(a + 1.57) * off, a); });
        }
      } else if (name === 'jets') {
        emit('STRIKE WING INBOUND');
        const a = G.rng.next() * Math.PI * 2;
        for (let i = -1; i <= 1; i++) G.enemies.spawn('jet', p.x, p.z, { angle: a, tx: p.x + Math.cos(a + 1.57) * i * 7, tz: p.z + Math.sin(a + 1.57) * i * 7, delay: Math.abs(i) * 0.4, mode: 'bomb' });
      } else if (name === 'convoy') {
        emit('CONVOY SPOTTED');
        const a = G.rng.next() * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), side = rnd(8, 14) * G.rng.sign();
        const sx = p.x - dx * 50 - dz * side, sz = p.z - dz * 50 + dx * side;
        for (let i = 0; i < 6; i++) {
          // an escort jeep leads, trucks full of biomass follow in a column
          G.enemies.spawn(i === 0 ? 'jeep' : 'truck', sx - dx * i * 6, sz - dz * i * 6, { dirX: dx, dirZ: dz, elite: i === 1 && d.phase >= 2 });
        }
      } else if (name === 'supply') {
        emit('SUPPLY DROP');
        const kinds = ['heal', 'heal', 'magnet', 'bomb'];
        const a = G.rng.next() * Math.PI * 2, x = p.x + Math.cos(a) * 12, z = p.z + Math.sin(a) * 12;
        G.fx?.telegraph?.(x, z, 3, 1.5, 0x40ff80);
        K.later(1.5, () => {
          G.fx?.ring?.(x, z, 4, 0x40ff80, 0.5); G.fx?.dust?.(x, z, 3);
          G.pickups?.drop?.(G.rng.pick(kinds), x, z, 30);
          G.pickups?.drop?.('heal', x + 1, z, 30);
          for (let i = 0; i < 3; i++) G.pickups?.drop?.('gold', x, z, 5);
        });
      } else if (name === 'elites') {
        emit('ELITE SQUAD');
        const mix = MIX[Math.min(4, d.phase)];
        const id = G.rng.weighted(mix.filter(([u]) => u !== 'jet' && u !== 'drone'), (m) => m[1])[0];
        const [x, z] = ring(p, rnd(42, 50), viewAngle());
        for (let i = 0; i < 4; i++) G.enemies.spawn(id, x + rnd(-4, 4), z + rnd(-4, 4), { elite: true });
      }
    },

    // test hook: skip ahead. Bosses of skipped phases are consumed from the
    // pool; the boss of the latest crossed phase spawns (if < 20 s late).
    jump(s) {
      const r = G.run; if (!r) return;
      const from = r.time;
      r.time += s;
      let latest = 0;
      for (let i = 1; i <= 4; i++) if (from < i * PHASE_LEN && r.time >= i * PHASE_LEN) { if (latest) pool.shift(); bossesDone.add(i); latest = i; }
      if (latest) { if (r.time - latest * PHASE_LEN < 20) d.spawnBoss(); else pool.shift(); }
    },
  };

  function emit(label, ja) { G.events.emit('waveEvent', label, { ja: ja ?? JA[label] ?? '' }); }
  function rnd(a, b) { return a + (b - a) * G.rng.next(); }
  function ring(p, R, a) { return [p.x + Math.cos(a) * R, p.z + Math.sin(a) * R]; }
  // a spawn angle outside the view, biased toward where the player is heading
  function viewAngle() {
    const p = G.player, sp = Math.hypot(p.vx, p.vz);
    if (sp > 2 && G.rng.chance(0.55)) return Math.atan2(p.vz, p.vx) + rnd(-0.7, 0.7);
    return G.rng.next() * Math.PI * 2;
  }
  // budget target: grows over the run, with a lull right after each phase begins
  function targetAt(t) {
    const k = t / RUN_LENGTH;
    const base = 14 + 290 * Math.pow(k, 1.25);
    const inPhase = (t % PHASE_LEN) / PHASE_LEN;
    return Math.min(MAX_ALIVE, base * (0.85 + 0.3 * inPhase));
  }
  function eliteChance(ph) { return ph < 1 ? 0 : 0.03 + ph * 0.035; }

  function spawnGroup(ph) {
    const p = G.player;
    const mix = MIX[Math.min(4, ph)];
    const t = G.run.time;
    const id = G.rng.weighted(mix, (m) => (m[0] === 'jeep' && t < 45 ? 0 : m[1]))[0];
    const info = UNIT_INFO[id] || { w: 1, group: [1, 1] };
    let n = G.rng.int(info.group[0], info.group[1]);
    if (ph >= 3 && info.w <= 1.5) n = Math.round(n * 1.4);
    n = Math.min(n, MAX_ALIVE - G.enemies.count());
    const a = viewAngle(), R = rnd(45, 55);
    const [cx, cz] = ring(p, R, a);
    // formation: line facing the player, wedge, or loose cluster
    const fx = -Math.sin(a), fz = Math.cos(a); // lateral axis
    const bx = Math.cos(a), bz = Math.sin(a); // depth axis (away from player)
    const form = G.rng.pick(['line', 'wedge', 'cluster']);
    const gap = Math.max(1.8, (UNIT_INFO[id]?.w || 1) * 1.6);
    let w = 0;
    const leaderElite = G.rng.chance(eliteChance(ph));
    for (let i = 0; i < n; i++) {
      let lx = 0, lz = 0;
      if (form === 'line') { lx = (i - (n - 1) / 2) * gap; }
      else if (form === 'wedge') { const row = Math.ceil(i / 2), s = i % 2 ? 1 : -1; lx = s * row * gap * 0.8; lz = row * gap * 0.8; }
      else { lx = rnd(-1, 1) * gap * 2; lz = rnd(-1, 1) * gap * 2; }
      const e = G.enemies.spawn(id, cx + fx * lx + bx * lz, cz + fz * lx + bz * lz, { elite: (i === 0 && leaderElite) || G.rng.chance(eliteChance(ph) * 0.15) });
      if (e) w += info.w * (e.elite ? 2 : 1);
    }
    // support units tag along in later phases
    if (ph >= 2 && info.w <= 1.5 && n >= 3 && G.rng.chance(0.25)) {
      const sup = ph >= 3 && G.rng.chance(0.5) ? 'engineer' : 'medic';
      if (G.enemies.spawn(sup, cx + bx * 3, cz + bz * 3)) w += 1.5;
    }
    return Math.max(w, 0.5);
  }

  function carpetLane(cx, cz, a) {
    const dx = Math.cos(a), dz = Math.sin(a), len = 80, w = 3;
    const ax = cx - dx * len / 2, az = cz - dz * len / 2;
    // bombs fall right behind the bomber (starts 46 u out, 36 u/s after a 1.3 s warn);
    // the lane telegraph fills exactly when the centre is hit
    const tAt = (dist) => 1.3 + dist / 36 + 0.2;
    G.fx?.telegraphLine?.(ax, az, ax + dx * len, az + dz * len, w, tAt(46), 0xff2020);
    const n = Math.floor(len / 3.6);
    for (let i = 0; i <= n; i++) K.strike(ax + dx * len * i / n, az + dz * len * i / n, w * 1.1, 14, tAt(6 + len * i / n), { noTele: true });
    // a bomber jet streaks along the lane as the bombs fall
    G.enemies.spawn('jet', cx, cz, { angle: a, tx: cx, tz: cz, mode: 'none', delay: 0, noLane: true });
  }

  function enterPhase(ph, prev) {
    lastPhase = ph; d.phase = ph; d.threat = LABELS[ph]; d.threatJa = LABELS_JA[ph];
    if (prev >= 0 && ph < 5) { emit(LABELS[ph], LABELS_JA[ph]); G.fx?.flash?.(0xff4020, 0.15); }
  }

  function retreat(dt) {
    // trash withdraws: a few per frame vanish in small blasts
    let n = Math.ceil(dt * 60);
    for (const e of G.enemies.list) {
      if (n <= 0) break;
      if (e.boss || e.dead) continue;
      if (G.rng.chance(0.5)) G.fx?.explode?.(e.x, e.z, 1.2, 'enemy');
      G.enemies.remove(e); n--;
    }
  }

  function spawnFinal() {
    const p = G.player;
    for (const b of G.enemies.bosses) if (!b.dead) G.enemies.remove(b); // leftover mini boss leaves
    emit('FINAL', LABELS_JA[5]);
    d.threat = LABELS[5]; d.threatJa = LABELS_JA[5];
    G.fx?.flash?.(0xffffff, 0.6); G.fx?.shake?.(1);
    G.enemies.spawn('omega', p.x, p.z - 14);
    if (G.cam) G.cam.zoomTarget = 1.35; // the colossus needs room
  }

  G.director = d;
  return d;
}
