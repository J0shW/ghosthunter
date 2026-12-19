// Passive items. OWNER: weapons & items agent.
// def: { id, name, icon, rarity: 'common'|'rare'|'epic'|'legendary', desc, mods: {stat: v},
//        max: stack limit, tags,
//        hook(ctx)            once when first picked: ctx.on(event, fn) registers a G.events
//                             listener that is removed automatically on run reset;
//                             ctx.count() = current stack count; ctx.state = per-run object
//        update(dt, count, ctx)  every play step while owned (dynamic effects)
//        evo: true            item is needed by a weapon evolution (UI hint) }
// Stat keys are STAT_DEFS keys (core/stats.js). Stat mods stack per copy via
// player.stats.stack('item:'+id, mods).
//
// Exports used by progression.js: ITEM_DEFS, OWNED (id -> count, this run),
//   pickItem(id) -> new count, resetItems(), updateItems(dt), itemDesc(def)

import { G } from '../core/game.js';
import { describeMods } from '../core/stats.js';
import { hitCircle, hitEnemy } from '../core/combat.js';
import { WFX } from './weapons.js';

export const ITEM_DEFS = {};
export function registerItem(def) { ITEM_DEFS[def.id] = { rarity: 'common', max: 5, mods: {}, tags: [], ...def }; return ITEM_DEFS[def.id]; }

export const OWNED = {};            // id -> count (this run)
const live = { offs: [], ctx: {} }; // listeners to remove on reset, per-item contexts

export function itemDesc(def) {
  const m = describeMods(def.mods || {});
  return [def.desc, m.join(', ')].filter(Boolean).join(' ');
}

export function pickItem(id) {
  const def = ITEM_DEFS[id]; if (!def) return 0;
  const n = (OWNED[id] || 0) + 1;
  OWNED[id] = n;
  const p = G.player;
  if (p && def.mods && Object.keys(def.mods).length) {
    const hpBefore = p.stats.maxHp;
    p.stats.stack('item:' + id, def.mods);
    fixHp(hpBefore);
  }
  if (n === 1 && def.hook) {
    const ctx = live.ctx[id] = {
      state: {},
      count: () => OWNED[id] || 0,
      on(evt, fn) { const off = G.events.on(evt, fn); live.offs.push(off); return off; },
    };
    def.hook(ctx);
  }
  return n;
}

export function resetItems() {
  for (const off of live.offs) off();
  live.offs.length = 0;
  live.ctx = {};
  for (const k in OWNED) delete OWNED[k];
}

export function updateItems(dt) {
  for (const id in OWNED) {
    const def = ITEM_DEFS[id];
    if (def.update) def.update(dt, OWNED[id], live.ctx[id] || (live.ctx[id] = { state: {}, count: () => OWNED[id] || 0, on() {} }));
  }
}

// keep hp sensible when max hp changes: gaining max hp also heals that much
function fixHp(before) {
  const p = G.player; if (!p) return;
  const d = p.stats.maxHp - before;
  if (d > 0) p.hp = Math.min(p.stats.maxHp, p.hp + d);
  p.hp = Math.min(p.hp, p.stats.maxHp);
  if (p.hp < 1 && !p.dead) p.hp = 1;
}
// dynamic stat source (recomputed only when it changes noticeably)
function dynSource(ctx, key, mods) {
  const p = G.player; if (!p) return;
  const prev = ctx.state['dyn:' + key];
  let changed = !prev;
  if (prev) for (const k in mods) if (Math.abs((prev[k] || 0) - mods[k]) > 0.005) changed = true;
  if (!changed) return;
  ctx.state['dyn:' + key] = { ...mods };
  const before = p.stats.maxHp;
  p.stats.addSource('dyn:' + key, mods);
  fixHp(before);
}
const fromItem = (info) => info && info.src === 'item';
const text = (x, z, s, c) => G.fx?.text?.(x, 6, z, s, c);

// ---------------------------------------------------------------------------
// COMMON: plain stats
// ---------------------------------------------------------------------------
registerItem({ id: 'muscle', name: 'Muscle Fiber', icon: '💪', rarity: 'common', max: 8, mods: { might: 0.08 } });
registerItem({ id: 'scales', name: 'Thick Scales', icon: '🛡️', rarity: 'common', max: 8, mods: { armor: 2 } });
registerItem({ id: 'heart', name: 'Spare Heart', icon: '❤️', rarity: 'common', max: 8, mods: { maxHp: 20 } });
registerItem({ id: 'hormones', name: 'Growth Hormones', icon: '🧪', rarity: 'common', max: 6, mods: { growth: 0.12 } });
registerItem({ id: 'tendons', name: 'Spring Tendons', icon: '🦵', rarity: 'common', max: 5, mods: { moveSpeed: 0.07 } });
registerItem({ evo: true, desc: 'Evolves Missile Pods.', id: 'adrenal', name: 'Adrenal Gland', icon: '⚡', rarity: 'common', max: 6, mods: { cooldown: -0.06 } });
registerItem({ id: 'gills', name: 'Regrowth Gills', icon: '🫧', rarity: 'common', max: 6, mods: { regen: 0.4 } });
registerItem({ evo: true, desc: 'Evolves Scale Dust.', id: 'shiny', name: 'Iridescent Scale', icon: '🍀', rarity: 'common', max: 6, mods: { luck: 0.15 } });
registerItem({ id: 'lungs', name: 'Bellows Lungs', icon: '🌬️', rarity: 'common', max: 6, mods: { area: 0.08 } });
registerItem({ evo: true, desc: 'Evolves Atomic Breath.', id: 'glands', name: 'Pressure Glands', icon: '💨', rarity: 'common', max: 5, mods: { speed: 0.12, duration: 0.05 } });
registerItem({ evo: true, desc: 'Evolves Chain Lightning.', id: 'eye', name: "Hunter's Eye", icon: '🎯', rarity: 'common', max: 6, mods: { crit: 0.04 } });
registerItem({ evo: true, desc: 'Evolves Fist Slam.', id: 'horns', name: 'Battering Horns', icon: '🦏', rarity: 'common', max: 5, mods: { knockback: 0.2, structure: 0.25 } });
registerItem({ id: 'stomach', name: 'Second Stomach', icon: '🍖', rarity: 'common', max: 5, mods: { greed: 0.15 } });
registerItem({ id: 'antennae', name: 'Feeler Antennae', icon: '📡', rarity: 'common', max: 5, mods: { pickup: 0.25 } });

// ---------------------------------------------------------------------------
// RARE: trade-offs and evolution catalysts
// ---------------------------------------------------------------------------
registerItem({ id: 'glassfangs', name: 'Glass Fangs', icon: '🦷', rarity: 'rare', max: 3, mods: { might: 0.3, maxHp: -20 }, desc: 'Brittle, but they bite deep.' });
registerItem({ id: 'plates', name: 'Bone Plates', icon: '🪨', rarity: 'rare', max: 4, mods: { armor: 6, moveSpeed: -0.08 } });
registerItem({ id: 'hyper', name: 'Hypermetabolism', icon: '🔥', rarity: 'rare', max: 3, mods: { cooldown: -0.12, maxHp: -10 } });
registerItem({ id: 'gel', name: 'Gel Body', icon: '🫠', rarity: 'rare', max: 3, mods: { dodge: 0.08, armor: -2 } });
registerItem({ evo: true, desc: 'Evolves Tentacle Lash.', id: 'leech', name: 'Leech Tongue', icon: '👅', rarity: 'rare', max: 4, mods: { lifesteal: 0.04 } });
registerItem({ id: 'thornhide', name: 'Thorn Hide', icon: '🌵', rarity: 'rare', max: 4, mods: { thorns: 10, armor: 1 }, desc: 'Attackers get spiked.' });
registerItem({ id: 'bones', name: 'Titan Bones', icon: '🦴', rarity: 'rare', max: 3, mods: { size: 0.12, maxHp: 25, moveSpeed: -0.05 } });
registerItem({ id: 'skittish', name: 'Skittish Instinct', icon: '🏃', rarity: 'rare', max: 3, mods: { moveSpeed: 0.15, dodge: 0.05, might: -0.08 } });
registerItem({ id: 'cheekpouch', name: 'Cheek Pouches', icon: '🐹', rarity: 'rare', max: 3, mods: { greed: 0.3, pickup: 0.3, might: -0.05 } });
registerItem({ id: 'duration', name: 'Slow Pulse', icon: '⏳', rarity: 'rare', max: 4, mods: { duration: 0.2, cooldown: 0.04 }, desc: 'Effects linger, attacks come a bit slower.' });
// evolution catalysts (also fine stat items)
registerItem({ id: 'whetstone', name: 'Obsidian Whetstone', icon: '🗡️', rarity: 'rare', max: 3, evo: true, mods: { might: 0.12, crit: 0.03 }, desc: 'Evolves Claw Swipe.' });
registerItem({ id: 'reactor', name: 'Reactor Core', icon: '🔋', rarity: 'rare', max: 3, evo: true, mods: { cooldown: -0.08, might: 0.04 }, desc: 'Evolves Plasma Spit.' });
registerItem({ id: 'quill', name: 'Quill Gland', icon: '🪶', rarity: 'rare', max: 3, evo: true, mods: { speed: 0.2, might: 0.05 }, desc: 'Evolves Spine Volley.' });
registerItem({ id: 'gravity', name: 'Gravity Stone', icon: '🌑', rarity: 'rare', max: 3, evo: true, mods: { area: 0.15, moveSpeed: -0.04 }, desc: 'Evolves Boulder Toss.' });
registerItem({ id: 'lodestone', name: 'Lodestone', icon: '🧭', rarity: 'rare', max: 3, evo: true, mods: { duration: 0.15, pickup: 0.3 }, desc: 'Evolves Orbiting Debris.' });
registerItem({ id: 'isotope', name: 'Isotope Heart', icon: '💚', rarity: 'rare', max: 3, evo: true, mods: { maxHp: 25, regen: 0.5 }, desc: 'Evolves Radiation Aura.' });
registerItem({ id: 'prism', name: 'Prism Lens', icon: '🔷', rarity: 'rare', max: 3, evo: true, mods: { crit: 0.06, critMult: 0.3 }, desc: 'Evolves Laser Eyes.' });
registerItem({ id: 'cryo', name: 'Cryo Gland', icon: '🧊', rarity: 'rare', max: 3, evo: true, mods: { duration: 0.12, cooldown: -0.04 }, desc: 'Evolves Frost Breath.' });

// ---------------------------------------------------------------------------
// EFFECT ITEMS (event hooks)
// ---------------------------------------------------------------------------
registerItem({
  id: 'volatile', name: 'Volatile Blood', icon: '💥', rarity: 'rare', max: 4, tags: ['explosive'],
  desc: 'Kills have a 12% chance (per stack) to explode for 20 damage.',
  hook(ctx) {
    ctx.on('enemyKilled', (e, info) => {
      if (e.silent || fromItem(info) || !G.player || G.rng.next() > 0.12 * ctx.count()) return;
      const r = 3.2 * G.player.stats.area;
      hitCircle(e.x, e.z, r, 20, { src: 'item', weapon: 'item:volatile', knock: 1, structures: true });
      WFX.shock(e.x, e.z, r, 0xff6030, 0.35);
      WFX.burst(e.x, 1, e.z, 5, 0xffa040, 7, 0.5, 0.4);
    });
  },
});
registerItem({
  id: 'pyro', name: 'Pyro Glands', icon: '🌶️', rarity: 'common', max: 5, tags: ['fire'],
  desc: 'Hits have an 8% chance (per stack) to ignite: 8 burn/s for 3s.',
  hook(ctx) {
    ctx.on('enemyHit', (e, amt, info) => {
      if (e.dead || info?.burn || G.rng.next() > 0.08 * ctx.count()) return;
      e.status.burn = Math.max(e.status.burn, 3); e.status.burnDps = Math.max(e.status.burnDps, 8 * (G.player?.stats.might || 1));
    });
  },
});
registerItem({
  id: 'carapace', name: 'Carapace Pulse', icon: '🔰', rarity: 'epic', max: 3,
  desc: 'Every 12s (-2s per stack) grow a shield that blocks one hit.', mods: { armor: 1 },
  hook(ctx) {
    ctx.state.t = 0; ctx.state.up = false;
    ctx.on('playerHit', (dmg) => {
      const p = G.player;
      if (!ctx.state.up || !p) return;
      p.hp += dmg; // undo the hit (emitted before the death check)
      ctx.state.up = false; ctx.state.t = 0;
      text(p.x, p.z, 'BLOCKED', 0x9fe0ff);
      WFX.burst(p.x, 3, p.z, 8, 0x9fe0ff, 8, 0.5, 0.4);
    });
  },
  update(dt, n, ctx) {
    const p = G.player; if (!p) return;
    if (!ctx.state.up) { ctx.state.t = (ctx.state.t || 0) + dt; if (ctx.state.t >= Math.max(5, 14 - 2 * n)) { ctx.state.up = true; WFX.ring.spawn(p.x, 3, p.z, 0, 4, 1, 4, 2.8, 1, 2.8, 0x80d0ff, 0.4); } }
    else { ctx.state.vt = (ctx.state.vt || 0) - dt; if (ctx.state.vt <= 0) { ctx.state.vt = 0.5; WFX.ring.spawn(p.x, 0.4, p.z, 0, 3, 1, 3, 3.3, 1, 3.3, 0x3080c0, 0.5); } }
  },
});
registerItem({
  id: 'demolition', name: 'Wrecking Instinct', icon: '🏚️', rarity: 'rare', max: 3, mods: { structure: 0.5 },
  desc: 'Toppling a building heals 2 HP per stack.',
  hook(ctx) { ctx.on('buildingDown', () => G.player?.heal(2 * ctx.count())); },
});
registerItem({
  id: 'stormcrown', name: 'Storm Crown', icon: '🌩️', rarity: 'epic', max: 2, tags: ['shock'], mods: { crit: 0.05 },
  desc: 'Critical hits have a 25% chance to call lightning that chains to 3 enemies (30 dmg).',
  hook(ctx) {
    ctx.on('enemyHit', (e, amt, info) => {
      if (!info?.crit || fromItem(info) || G.rng.next() > 0.25) return;
      const ctr = ctx.state; const now = G.run.time;
      if ((ctr.last || 0) > now - 0.08) return; // throttle
      ctr.last = now;
      let x = e.x, z = e.z;
      WFX.bolt(x + 2, 26, z - 2, x, 0.5, z, 0xc0e0ff, 0.45, 0.22, 7);
      if (!e.dead) hitEnemy(e, 30 * ctx.count(), { src: 'item', weapon: 'item:stormcrown', status: { stun: 0.3 } });
      const near = G.enemies.within(x, z, 9);
      let k = 0;
      for (const o of near) {
        if (o === e || o.dead) continue;
        WFX.bolt(x, 1, z, o.x, 1, o.z, 0xa0d0ff, 0.3, 0.18, 4);
        hitEnemy(o, 30 * ctx.count(), { src: 'item', weapon: 'item:stormcrown', status: { stun: 0.3 } });
        x = o.x; z = o.z;
        if (++k >= 3) break;
      }
    });
  },
});
registerItem({
  id: 'siphon', name: 'Biomass Siphon', icon: '🦠', rarity: 'rare', max: 2, mods: { greed: 0.1 },
  desc: 'Every 6s pull all biomass to you. Kills have a 2% chance to drop biomass.',
  hook(ctx) {
    ctx.on('enemyKilled', (e) => { if (!e.silent && G.rng.next() < 0.02 * ctx.count()) G.pickups?.drop('gold', e.x, e.z, 1); });
  },
  update(dt, n, ctx) {
    ctx.state.t = (ctx.state.t || 0) + dt;
    if (ctx.state.t < 6) return;
    ctx.state.t = 0;
    if (G.pickups) for (const q of G.pickups.list) if (q.kind === 'gold') q.pull = true;
  },
});
registerItem({
  id: 'phoenix', name: 'Phoenix Egg', icon: '🥚', rarity: 'legendary', max: 1, mods: { revival: 1, maxHp: 10 },
  desc: 'Rise again once when you would die.',
});
registerItem({
  id: 'berserk', name: 'Berserker Blood', icon: '🩸', rarity: 'epic', max: 2,
  desc: 'Up to +50% damage (per stack) the lower your HP is.',
  update(dt, n, ctx) {
    ctx.state.t = (ctx.state.t || 0) - dt;
    if (ctx.state.t > 0) return;
    ctx.state.t = 0.25;
    const p = G.player; if (!p) return;
    const missing = 1 - Math.max(0, p.hp) / Math.max(1, p.stats.maxHp);
    dynSource(ctx, 'berserk', { might: Math.round(missing * 0.5 * n * 50) / 50 });
  },
});
registerItem({
  id: 'frenzy', name: 'Blood Frenzy', icon: '😤', rarity: 'rare', max: 2,
  desc: 'Each kill grants +1% damage for 4s (max +25% per stack).',
  hook(ctx) { ctx.state.stacks = []; ctx.on('enemyKilled', (e) => { if (!e.silent && ctx.state.stacks.length < 25 * ctx.count()) ctx.state.stacks.push(G.run.time + 4); }); },
  update(dt, n, ctx) {
    const s = ctx.state.stacks || (ctx.state.stacks = []);
    const now = G.run.time;
    while (s.length && s[0] < now) s.shift();
    dynSource(ctx, 'frenzy', { might: Math.round(s.length) / 100 });
  },
});
registerItem({
  id: 'staticskin', name: 'Static Skin', icon: '🔌', rarity: 'rare', max: 3, tags: ['shock'],
  desc: 'When hit, zap up to 4 nearby enemies for 25 damage (per stack) and stun them.',
  hook(ctx) {
    ctx.on('playerHit', () => {
      const p = G.player; if (!p) return;
      const near = G.enemies.within(p.x, p.z, 10);
      let k = 0;
      for (const e of near) {
        if (e.dead) continue;
        hitEnemy(e, 25 * ctx.count(), { src: 'item', weapon: 'item:staticskin', status: { stun: 0.6 }, ox: p.x, oz: p.z, knock: 1.5 });
        WFX.bolt(p.x, 3, p.z, e.x, 1, e.z, 0x80e0ff, 0.3, 0.2, 4);
        if (++k >= 4) break;
      }
    });
  },
});
registerItem({
  id: 'marrow', name: 'Vampiric Marrow', icon: '🧛', rarity: 'epic', max: 3,
  desc: 'Every 25 kills heal 4 HP (per stack).',
  hook(ctx) { ctx.state.k = 0; ctx.on('enemyKilled', (e) => { if (e.silent) return; if (++ctx.state.k >= 25) { ctx.state.k = 0; G.player?.heal(4 * ctx.count()); } }); },
});
registerItem({
  id: 'hunger', name: 'Hunger Pangs', icon: '🍽️', rarity: 'common', max: 4, mods: { growth: 0.05 },
  desc: 'Kills have a 3% chance (per stack) to drop an extra XP chunk.',
  hook(ctx) { ctx.on('enemyKilled', (e) => { if (!e.silent && G.rng.next() < 0.03 * ctx.count()) G.pickups?.drop('xp', e.x, e.z, 5); }); },
});
registerItem({
  id: 'doomsday', name: 'Doomsday Gland', icon: '☢️', rarity: 'legendary', max: 1,
  desc: 'Every 45s release a nuclear pulse: 200 damage to everything within 20m.',
  update(dt, n, ctx) {
    ctx.state.t = (ctx.state.t || 0) + dt;
    if (ctx.state.t < 45) return;
    ctx.state.t = 0;
    const p = G.player; if (!p) return;
    const r = 20 * p.stats.area;
    hitCircle(p.x, p.z, r, 200, { src: 'item', weapon: 'item:doomsday', knock: 3, structureMult: 2 });
    WFX.shock(p.x, p.z, r, 0xfff080, 0.8);
    WFX.ring.spawn(p.x, 1, p.z, 0, 2, 1, 2, r * 1.2, 1, r * 1.2, 0xffffff, 0.5);
    G.fx?.flash?.(0xfff0c0, 0.5); if (G.fx?.shake) G.fx.shake(0.5); else G.cam?.shake?.(0.5);
  },
});
registerItem({
  id: 'permafrost', name: 'Permafrost Shell', icon: '🥶', rarity: 'rare', max: 2, tags: ['cold'], mods: { armor: 2 },
  desc: 'Enemies that strike you are frozen for 1.5s (per stack).',
  hook(ctx) {
    ctx.on('playerHit', (dmg, src) => {
      if (src && src.status && !src.dead && !src.boss && src.hp !== undefined) { src.status.freeze = Math.max(src.status.freeze, 1.5 * ctx.count()); WFX.shard.spawn(src.x, 0, src.z, 0, 1, 1, 1, 1.2, 1.5, 1.2, 0xd8f4ff, 1.5, 1); }
    });
  },
});
registerItem({
  id: 'adrenaline', name: 'Adrenaline Rush', icon: '💉', rarity: 'rare', max: 2,
  desc: 'Getting hit grants +30% move speed and -20% cooldown for 3s.',
  hook(ctx) { ctx.on('playerHit', () => { ctx.state.until = G.run.time + 3; }); },
  update(dt, n, ctx) {
    const on = (ctx.state.until || 0) > G.run.time;
    dynSource(ctx, 'adrenaline', on ? { moveSpeed: 0.3 * n, cooldown: -0.2 * n } : { moveSpeed: 0, cooldown: 0 });
  },
});
registerItem({
  id: 'bossbane', name: 'Giant Slayer', icon: '⚔️', rarity: 'epic', max: 2,
  desc: 'Hits on bosses and elites deal +30% damage (per stack) as a bonus strike.',
  hook(ctx) {
    ctx.on('enemyHit', (e, amt, info) => {
      if (fromItem(info) || e.dead || !(e.boss || e.elite)) return;
      G.enemies.damage(e, amt * 0.3 * ctx.count(), { src: 'item', knock: 0 });
    });
  },
});

// ---------------------------------------------------------------------------
// EPIC / LEGENDARY stat items
// ---------------------------------------------------------------------------
registerItem({ id: 'thirdeye', name: 'Third Eye', icon: '👀', rarity: 'epic', max: 2, mods: { amount: 1, might: -0.1 }, desc: 'More projectiles, weaker each.' });
registerItem({ id: 'colossus', name: 'Colossal Growth', icon: '🗿', rarity: 'epic', max: 2, mods: { size: 0.25, area: 0.2, maxHp: 30, moveSpeed: -0.1 } });
registerItem({ id: 'fortune', name: 'Fortune Gland', icon: '🎲', rarity: 'epic', max: 2, mods: { luck: 0.5, greed: 0.25 } });
registerItem({ id: 'overclock', name: 'Overclocked Nerves', icon: '🧠', rarity: 'epic', max: 2, mods: { cooldown: -0.15, speed: 0.15, maxHp: -15 } });
registerItem({ id: 'crown', name: 'Crown of Ruin', icon: '👑', rarity: 'legendary', max: 1, mods: { might: 0.4, area: 0.2, armor: -5 }, desc: 'Absolute power, paper skin.' });
registerItem({ id: 'apex', name: 'Apex Predator', icon: '🐉', rarity: 'legendary', max: 1, mods: { crit: 0.15, critMult: 1, lifesteal: 0.05 } });
registerItem({ id: 'hydra', name: 'Hydra Glands', icon: '🐍', rarity: 'legendary', max: 1, mods: { amount: 2, cooldown: 0.1 }, desc: 'Two more of every projectile, slightly slower.' });
