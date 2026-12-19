// Playable characters. OWNER: characters agent.
// def: { id, name, title, desc, color, unlock: { text, check(save, run) },
//        stats: { ...STAT_DEFS base overrides }, weapon: startingWeaponId,
//        special: { name, desc, cooldown, cast(player), update?(player, dt), end?(player) },
//        passive: { name, desc, init(player), update?(player, dt), onHurt?(player, dmg, src) -> dmg, end?(player) },
//        r: body radius, speed: base units/s, flying, hover (body height), mouth: [forward, up],
//        strengths: [...], weakness: '...'  (for the select screen)
//        build() -> { root: THREE.Object3D, animate(dt, player) } }
//        special.windup: seconds of anticipation pose before cast (default 0.2, see player.js)
// Passives must subscribe with player.on(event, fn) so hooks are removed on dispose.
import { G } from '../core/game.js';
import { hitEnemy, hitCircle } from '../core/combat.js';
import { WEAPON_DEFS } from '../systems/arsenal.js';
import { VFX } from './models/characters/vfx.js';
import './signature.js';
import { buildRex } from './models/characters/rex.js';
import { buildBrutus } from './models/characters/brutus.js';
import { buildLumen } from './models/characters/lumen.js';
import { buildTitan } from './models/characters/titan.js';
import { buildKraka } from './models/characters/kraka.js';
import { buildVolta } from './models/characters/volta.js';
// portraits for the UI: renderPortrait(id, size) -> canvas (also importable from the module itself)
export { renderPortrait, portraitURL } from './models/characters/portrait.js';

export const CHARACTERS = {};
export function registerCharacter(def) { CHARACTERS[def.id] = def; return def; }

const TAU = Math.PI * 2;
const lvlScale = () => 1 + (G.run?.level || 1) * 0.04; // specials grow with the run
const area = () => G.player?.stats.area || 1;
const text = (p, s, c) => G.fx?.text?.(p.x, 8 + (p.y || 0), p.z, s, c);

// ---------------------------------------------------------------------------
registerCharacter({
  id: 'rex', name: 'REX', title: 'The Atomic Lizard', color: 0xb6ff3a,
  desc: 'A balanced bruiser with a reactor for a heart. Breathes a sweeping atomic beam.',
  strengths: ['Sturdy', 'Long-range beam'], weakness: 'Smaller pickup range',
  stats: { maxHp: 130, armor: 2, pickup: 0.9 }, r: 2.2, speed: 9, mouth: [4.6, 6.3],
  weapon: 'atomic_breath', build: buildRex,
  unlock: null,
  special: {
    windup: 0.28,
    name: 'Atomic Roar', desc: 'A blast of radiation that stuns and hurls back everything nearby.', cooldown: 14,
    cast(p) {
      const R = 15 * area();
      p.pose('special', 0.9);
      hitCircle(p.x, p.z, R, 30 * lvlScale(), { knock: 4.5, status: { stun: 2.2 }, structureMult: 1.5 });
      VFX.ring(p.x, p.z, 1, R, 0xd8ff80, 0.55);
      VFX.ring(p.x, p.z, 0.5, R * 0.75, 0x60ff40, 0.45);
      VFX.ring(p.x, p.z, 0.5, R * 1.1, 0x90b060, 0.7, 0.3);
      VFX.burst(p.x, 5, p.z, 30, 0x70a030, 18, 0.5, 0.7, 0.4);
      G.fx?.ring?.(p.x, p.z, R, 0xb6ff3a, 0.5);
      G.fx?.flash?.(0xc8ff60, 0.25);
      G.fx?.shake?.(0.6); G.fx?.hitstop?.(0.08);
      G.audio?.sfx?.('roar');
    },
  },
  passive: {
    name: 'Reactor Hide', desc: 'After 4 s without taking damage, regenerate 3% max HP per second.',
    update(p, dt) {
      if (p.sinceHurt > 4 && p.hp < p.stats.maxHp) {
        p.heal(p.stats.maxHp * 0.03 * dt, true);
        if (G.frame % 10 === 0) VFX.puff(p.x + (Math.random() - 0.5) * 3, 3 + Math.random() * 3, p.z + (Math.random() - 0.5) * 3, 0, 2, 0, 0.35, 0x90ff50, 0.6);
      }
    },
  },
});

// ---------------------------------------------------------------------------
registerCharacter({
  id: 'brutus', name: 'BRUTUS', title: 'The Great Ape', color: 0xff7a30,
  desc: 'Fast and furious. Flattens buildings in a few blows and heals on the wreckage.',
  strengths: ['Fast', 'Crushes buildings', 'Heals from wrecks'], weakness: 'Melee only, smaller area',
  stats: { maxHp: 140, structure: 1.8, area: 0.9, might: 1.1, knockback: 1.2 }, r: 2.4, speed: 10.5, mouth: [3.4, 4.6],
  weapon: 'fist_slam', build: buildBrutus,
  unlock: { text: 'Flatten 150 buildings (total)', check: (s) => (s.totals.buildings || 0) >= 150 },
  special: {
    windup: 0.36,
    name: 'Rampage', desc: 'Charge forward, invulnerable, smashing through units and buildings, then slam.', cooldown: 12,
    cast(p) {
      const sp = (p.def.speed || 10) * p.stats.moveSpeed * 3;
      p.sp.hit = new Set(); p.sp.px = p.x; p.sp.pz = p.z; p.sp.on = true;
      p.pose('special', 1.2);
      p.forced = {
        vx: p.facingX * sp, vz: p.facingZ * sp, t: 1.1, ghost: true, invuln: true,
        onEnd: (pp) => {
          pp.sp.on = false; pp.invuln = Math.max(pp.invuln, 0.3);
          const R = 9 * area();
          hitCircle(pp.x, pp.z, R, 50 * lvlScale(), { knock: 3, structureMult: 3, status: { stun: 0.8 } });
          VFX.ring(pp.x, pp.z, 1, R, 0xffc070, 0.5); VFX.ring(pp.x, pp.z, 0.5, R * 0.7, 0xff5010, 0.4);
          VFX.burst(pp.x, 1, pp.z, 24, 0x8a6a50, 14, 0.9, 0.6, 0.6);
          G.fx?.ring?.(pp.x, pp.z, R, 0xff7a30, 0.4); G.fx?.dust?.(pp.x, pp.z, R);
          G.fx?.shake?.(0.55); G.fx?.hitstop?.(0.07);
          G.audio?.sfx?.('stomp');
        },
      };
      VFX.ring(p.x, p.z, 1, 8, 0xff7a30, 0.4);
      G.fx?.shake?.(0.3);
      G.audio?.sfx?.('roar');
    },
    update(p, dt) {
      if (!p.sp.on || !p.forced) return;
      // steer a little toward the stick
      const mv = G.input.move, l = Math.hypot(mv.x, mv.z);
      if (l > 0.2) {
        const f = p.forced, sp = Math.hypot(f.vx, f.vz);
        let a = Math.atan2(f.vz, f.vx); const want = Math.atan2(mv.z, mv.x);
        let d = want - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
        a += Math.max(-2.5 * dt, Math.min(2.5 * dt, d));
        f.vx = Math.cos(a) * sp; f.vz = Math.sin(a) * sp;
      }
      const R = p.r + 2.5;
      hitCircle(p.x, p.z, R, 40 * lvlScale(), { knock: 3.5, filter: (e) => !p.sp.hit.has(e) && p.sp.hit.add(e), structures: false });
      G.city?.damageSegment?.(p.sp.px, p.sp.pz, p.x, p.z, R, 600 * p.stats.structure);
      G.city?.damageCircle?.(p.x, p.z, R, 200 * p.stats.structure, p.x - p.facingX * 3, p.z - p.facingZ * 3);
      p.sp.px = p.x; p.sp.pz = p.z;
      if (G.frame % 2 === 0) {
        VFX.puff(p.x + (Math.random() - 0.5) * 3, 0.6, p.z + (Math.random() - 0.5) * 3, -p.vx * 0.2, 2, -p.vz * 0.2, 1.1, 0x9a7a60, 0.5, 1);
        VFX.seg(p.x - p.facingZ * 2.5, 3, p.z + p.facingX * 2.5, p.x - p.facingZ * 2.5 - p.vx * 0.12, 3, p.z + p.facingX * 2.5 - p.vz * 0.12, 0.4, 0xffa050, 0.2);
        VFX.seg(p.x + p.facingZ * 2.5, 3, p.z - p.facingX * 2.5, p.x + p.facingZ * 2.5 - p.vx * 0.12, 3, p.z - p.facingX * 2.5 - p.vz * 0.12, 0.4, 0xffa050, 0.2);
        G.cam?.shake?.(0.06);
      }
    },
    end(p) { p.sp.on = false; },
  },
  passive: {
    name: 'Wrecking Fury', desc: 'Each toppled building heals 3 HP and grants +3% damage (max +30%) for 5 s.',
    init(p) {
      p.pas.fury = 0; p.pas.t = 0;
      p.on('buildingDown', () => {
        if (G.player !== p || p.dead) return;
        p.heal(3);
        p.pas.fury = Math.min(10, p.pas.fury + 1); p.pas.t = 5;
        p.stats.addSource('fury', { might: p.pas.fury * 0.03 });
        VFX.burst(p.x, 4, p.z, 4, 0xff7a30, 4, 0.4, 0.5, 1);
      });
    },
    update(p, dt) {
      if (p.pas.t > 0) { p.pas.t -= dt; if (p.pas.t <= 0) { p.pas.fury = 0; p.stats.removeSource('fury'); } }
    },
  },
});

// ---------------------------------------------------------------------------
registerCharacter({
  id: 'lumen', name: 'LUMEN', title: 'The Moon Moth', color: 0x80fff0,
  desc: 'Glides over rooftops on glowing wings. Fragile, but slippery and greedy for XP.',
  strengths: ['Flies over buildings', 'Huge pickup range', 'Dodge'], weakness: 'Very low HP',
  stats: { maxHp: 70, dodge: 0.15, pickup: 1.7, growth: 1.1 }, r: 2.0, speed: 10, flying: true, hover: 4.5, mouth: [2, 5],
  weapon: 'scale_dust', build: buildLumen,
  unlock: { text: 'Survive 5:00 in one run', check: (s, r) => (r?.time || 0) >= 300 },
  special: {
    name: 'Blinding Dust', desc: 'A cloud of moon-dust that slows, stuns and marks enemies (+40% damage taken).', cooldown: 15,
    cast(p) {
      p.pose('special', 0.8);
      p.sp.cloud = { x: p.x, z: p.z, t: 4.5, tick: 0 };
      dustPulse(p, 16 * area(), true);
      VFX.ring(p.x, p.z, 1, 16 * area(), 0xffb0f0, 0.6, 0.3);
      VFX.ring(p.x, p.z, 1, 12 * area(), 0x80fff0, 0.5, 0.3);
      for (let i = 0; i < 36; i++) {
        const a = Math.random() * TAU, s = 6 + Math.random() * 14;
        VFX.puff(p.x, 2 + (p.y || 0), p.z, Math.cos(a) * s * 1.6, Math.random() * 2, Math.sin(a) * s * 1.6, 0.5 + Math.random() * 0.5, i % 2 ? 0x804070 : 0x306a70, 1.2, 1.5);
      }
      G.fx?.flash?.(0xffe0ff, 0.35);
      G.fx?.shake?.(0.3); G.fx?.hitstop?.(0.06);
      G.audio?.sfx?.('special');
    },
    update(p, dt) {
      const c = p.sp.cloud; if (!c) return;
      c.t -= dt; c.tick -= dt;
      if (c.tick <= 0) { c.tick = 0.5; dustPulse(p, 16 * area(), false, c.x, c.z); }
      if (G.frame % 3 === 0) { const a = Math.random() * TAU, r = Math.random() * 15 * area(); VFX.puff(c.x + Math.cos(a) * r, 1 + Math.random() * 2, c.z + Math.sin(a) * r, 0, 0.5, 0, 0.9, Math.random() < 0.5 ? 0x5a3058 : 0x284e54, 0.9, 1); }
      if (c.t <= 0) p.sp.cloud = null;
    },
    end(p) { p.sp.cloud = null; },
  },
  passive: {
    name: 'Moonlit Wings', desc: 'Flies over buildings. Marked enemies take +40% damage.',
    init(p) {
      p.on('enemyHit', (e, amount, info) => {
        if (G.player !== p || info?.markBonus || !(e.status?.mark > 0) || e.dead) return;
        G.enemies.damage(e, amount * 0.4, { markBonus: true, knock: 0 });
      });
    },
  },
});
function dustPulse(p, R, first, x = p.x, z = p.z) {
  const hits = G.enemies.within(x, z, R);
  for (const e of hits) {
    if (first) hitEnemy(e, 10 * lvlScale(), { knock: 1, ox: x, oz: z, status: { slow: 0.6, slowTime: 5, mark: 6, stun: 0.8 } });
    else { e.status.slow = Math.max(e.status.slow, 0.5); e.status.slowT = Math.max(e.status.slowT, 1); e.status.mark = Math.max(e.status.mark, 2); }
  }
}

// ---------------------------------------------------------------------------
registerCharacter({
  id: 'titan', name: 'TITAN-9', title: 'The Siege Mecha', color: 0xf08a20,
  desc: 'A walking fortress. Slow, heavily armored, and never out of missiles.',
  strengths: ['Heavy armor', 'Regenerating plates', 'Long-range missiles'], weakness: 'Slow, no dodge',
  stats: { maxHp: 160, armor: 6, knockback: 0.9, luck: 0.9 }, r: 2.4, speed: 7.2, mouth: [1.2, 7],
  weapon: 'missile_pods', build: buildTitan,
  unlock: { text: 'Defeat 3 mini bosses (total)', check: (s) => (s.totals.bossesKilled || 0) >= 3 },
  onDash(p) { VFX.burst(p.x - p.facingX * 2, 4, p.z - p.facingZ * 2, 8, 0x80d8ff, 6, 0.5, 0.35, 0.3); },
  special: {
    name: 'Overdrive', desc: 'Vent the reactor: all weapons fire twice as fast and you move 25% faster for 6 s.', cooldown: 18,
    cast(p) {
      p.sp.od = 6 * p.stats.duration;
      p.pose('special', p.sp.od);
      p.stats.addSource('overdrive', { cooldown: -0.5, moveSpeed: 0.25 });
      const w = G.arsenal?.has('missile_pods');
      if (w && WEAPON_DEFS.missile_pods.fireBarrage) WEAPON_DEFS.missile_pods.fireBarrage(w, 10);
      VFX.ring(p.x, p.z, 1, 12, 0x70e8ff, 0.5); VFX.ring(p.x, p.z, 0.5, 8, 0xff8030, 0.4);
      VFX.burst(p.x, 5, p.z, 24, 0x9ff0ff, 10, 0.6, 0.6, 0.6);
      text(p, 'OVERDRIVE', 0x70e8ff);
      G.fx?.flash?.(0x70e8ff, 0.25);
      G.fx?.shake?.(0.35); G.fx?.hitstop?.(0.06);
      G.audio?.sfx?.('special');
    },
    update(p, dt) {
      if (!(p.sp.od > 0)) return;
      p.sp.od -= dt;
      if (G.frame % 4 === 0) VFX.puff(p.x - p.facingX * 2 + (Math.random() - 0.5), 5.5, p.z - p.facingZ * 2 + (Math.random() - 0.5), -p.facingX * 3, 3, -p.facingZ * 3, 0.6, 0x70e8ff, 0.5, 1.5);
      if (p.sp.od <= 0) { p.stats.removeSource('overdrive'); p.specialT = 0; }
    },
    end(p) { p.sp.od = 0; p.stats.removeSource('overdrive'); },
  },
  passive: {
    name: 'Reactive Plating', desc: '3 armor plates each absorb 75% of one hit. A lost plate rebuilds every 7 s.',
    init(p) { p.plates = 3; p.pas.t = 0; },
    update(p, dt) {
      if (p.plates >= 3) { p.pas.t = 0; return; }
      p.pas.t += dt;
      if (p.pas.t >= 7) { p.pas.t = 0; p.plates++; VFX.burst(p.x, 5, p.z, 6, 0x9adfff, 4, 0.35, 0.4, 0.6); }
    },
    onHurt(p, dmg) {
      if (p.plates > 0) {
        p.plates--; p.pas.t = 0;
        VFX.burst(p.x + p.facingX * 1.5, 5, p.z + p.facingZ * 1.5, 10, 0x9adfff, 8, 0.4, 0.4, 0.5);
        G.fx?.text?.(p.x, 9, p.z, 'BLOCK', 0x9adfff);
        return dmg * 0.25;
      }
      return dmg;
    },
  },
});

// ---------------------------------------------------------------------------
registerCharacter({
  id: 'kraka', name: 'KRAKA', title: 'The Abyssal Kraken', color: 0x50ffe0,
  desc: 'A crawling horror from the trench. Long reach, regenerates and feeds on the fallen.',
  strengths: ['Long reach', 'Regen + lifesteal', 'Big area'], weakness: 'Slow, rarely crits',
  stats: { maxHp: 150, regen: 0.6, lifesteal: 0.06, area: 1.15, crit: 0.02 }, r: 2.6, speed: 7.6, mouth: [1.8, 3.2],
  weapon: 'tentacle_lash', build: buildKraka,
  unlock: { text: 'Reach level 25 in one run', check: (s, r) => (r?.level || 0) >= 25 },
  special: {
    name: 'Tidal Surge', desc: 'Summon a ring of seawater that rolls outward, smashing and shoving everything.', cooldown: 14,
    cast(p) {
      p.pose('special', 0.9);
      p.sp.wave = { x: p.x, z: p.z, r: 2, R: 24 * area(), hit: new Set(), t: 0 };
      G.city?.damageCircle?.(p.x, p.z, 9 * area(), 120 * p.stats.structure, p.x, p.z);
      VFX.ring(p.x, p.z, 0.5, 6, 0xffffff, 0.3);
      G.fx?.shake?.(0.45); G.fx?.hitstop?.(0.06);
      G.fx?.flash?.(0x40c0ff, 0.2);
      G.audio?.sfx?.('special');
    },
    update(p, dt) {
      const w = p.sp.wave; if (!w) return;
      w.t += dt;
      const prev = w.r;
      w.r = 2 + (w.R - 2) * (1 - Math.pow(1 - Math.min(1, w.t / 0.9), 2));
      for (const e of G.enemies.within(w.x, w.z, w.r)) {
        if (w.hit.has(e)) continue;
        const d = Math.hypot(e.x - w.x, e.z - w.z);
        if (d < prev - 4) continue;
        w.hit.add(e);
        hitEnemy(e, 28 * lvlScale(), { knock: 5, ox: w.x, oz: w.z, status: { slow: 0.45, slowTime: 3 } });
      }
      if (G.frame % 3 === 0) VFX.ring(w.x, w.z, w.r * 0.97, w.r, 0x2070b0, 0.25, 0.4);
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        VFX.puff(w.x + Math.cos(a) * w.r, 0.6 + Math.random(), w.z + Math.sin(a) * w.r, Math.cos(a) * 5, 3 + Math.random() * 4, Math.sin(a) * 5, 0.35 + Math.random() * 0.3, Math.random() < 0.3 ? 0xa0d8ff : 0x2070b0, 0.45, 0.3);
      }
      if (w.t >= 0.9) p.sp.wave = null;
    },
    end(p) { p.sp.wave = null; },
  },
  passive: {
    name: 'Abyssal Hunger', desc: 'Lifesteal and regeneration. Every 12 kills restores 5 HP.',
    init(p) {
      p.pas.kills = 0;
      p.on('enemyKilled', (e) => {
        if (G.player !== p || p.dead || e.silent) return;
        if (++p.pas.kills >= 12) { p.pas.kills = 0; p.heal(5); VFX.burst(p.x, 4, p.z, 5, 0x50ffe0, 4, 0.4, 0.5, 1); }
      });
    },
  },
});

// ---------------------------------------------------------------------------
registerCharacter({
  id: 'volta', name: 'VOLTA', title: 'The Storm Serpent', color: 0xfff060,
  desc: 'A living thunderhead. Crits arc to nearby enemies; lightning does the rest.',
  strengths: ['High crit', 'Crits chain', 'Fast'], weakness: 'Low HP, less raw damage',
  stats: { maxHp: 85, crit: 0.18, critMult: 2.4, might: 0.9, cooldown: 0.95 }, r: 2.0, speed: 10, mouth: [2.4, 5.3],
  weapon: 'chain_lightning', build: buildVolta,
  unlock: { text: 'Win a run', check: (s, r) => (s.totals.wins || 0) >= 1 || !!r?.won },
  special: {
    windup: 0.26,
    name: 'Thunderstorm', desc: 'Call down a storm: 5 s of lightning strikes on nearby enemies.', cooldown: 16,
    cast(p) {
      p.sp.storm = { t: 5 * p.stats.duration, tick: 0, n: 0 };
      p.pose('special', 1.0);
      VFX.ring(p.x, p.z, 1, 14, 0xfff080, 0.5);
      for (let i = 0; i < 3; i++) VFX.bolt(p.x, 6.5, p.z, p.x + (Math.random() - 0.5) * 6, 40, p.z + (Math.random() - 0.5) * 6, 0xfff080, 0.5, 0.35, 2);
      G.fx?.flash?.(0xe0f0ff, 0.45);
      G.fx?.shake?.(0.4); G.fx?.hitstop?.(0.08);
      G.audio?.sfx?.('thunder');
    },
    update(p, dt) {
      const s = p.sp.storm; if (!s) return;
      s.t -= dt; s.tick -= dt;
      p.specialT = Math.max(p.specialT, 0.1);
      while (s.tick <= 0 && s.t > 0) {
        s.tick += 0.13;
        s.n++;
        const R = 22;
        const list = G.enemies.within(p.x, p.z, R);
        let tx, tz;
        const e = list.length ? list[(Math.random() * list.length) | 0] : null;
        if (e && !e.dead) { tx = e.x; tz = e.z; } else { const a = Math.random() * TAU, r = 4 + Math.random() * R; tx = p.x + Math.cos(a) * r; tz = p.z + Math.sin(a) * r; }
        const rr = 3.2 * area();
        hitCircle(tx, tz, rr, 32 * lvlScale(), { knock: 1.2, element: 'shock', status: { stun: 0.4 }, structureMult: 0.8 });
        VFX.bolt(tx + (Math.random() - 0.5) * 8, 45, tz + (Math.random() - 0.5) * 8, tx, 0.3, tz, 0xc0f4ff, 0.6, 0.25, 2.5, 2);
        VFX.ring(tx, tz, 0.4, rr * 1.2, 0xfff080, 0.3);
        VFX.burst(tx, 0.8, tz, 5, 0xfff080, 8, 0.4, 0.35, 0.8);
        G.fx?.spark?.(tx, 1, tz, 6, 0xffffff);
        if (s.n % 4 === 0) G.cam?.shake?.(0.1);
      }
      if (s.t <= 0) p.sp.storm = null;
    },
    end(p) { p.sp.storm = null; },
  },
  passive: {
    name: 'Static Overload', desc: 'Critical hits arc to a nearby enemy for 50% damage.',
    init(p) {
      p.pas.budget = 10;
      p.on('enemyHit', (e, amount, info) => {
        if (G.player !== p || !info?.crit || info.arc || p.pas.budget <= 0) return;
        const o = G.enemies.nearest(e.x, e.z, 7, (q) => q !== e);
        if (!o) return;
        p.pas.budget--;
        VFX.bolt(e.x, 1.4, e.z, o.x, 1.4, o.z, 0xfff080, 0.22, 0.15, 0.6, 0);
        hitEnemy(o, (amount * 0.5) / Math.max(0.1, p.stats.might), { arc: true, noCrit: true, knock: 0.3, element: 'shock', weapon: info.weapon });
      });
    },
    update(p, dt) { p.pas.budget = Math.min(10, p.pas.budget + dt * 40); },
  },
});
