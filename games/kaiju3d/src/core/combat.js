// The damage pipeline. Weapons call these instead of touching enemies directly,
// so might, crits, lifesteal, knockback, building damage and damage numbers all
// apply the same way everywhere.

import { G } from './game.js';

// opts: { weapon: id (for stats), mult: extra multiplier, knock: force,
//         kx, kz: knock direction (else away from ox,oz), ox, oz: hit origin,
//         crit: force a crit, noCrit, element: 'fire'|'shock'|'poison'|'cold'|...,
//         status: { burn: dps, slow: 0..1, stun: seconds, ... } }
export function hitEnemy(e, base, opts = {}) {
  if (!e || e.dead) return 0;
  const st = G.player.stats;
  let amount = base * st.might * (opts.mult || 1);
  let crit = !!opts.crit;
  if (!crit && !opts.noCrit && G.rng.next() < st.crit) crit = true;
  if (crit) amount *= st.critMult;
  if (e.armor) amount *= 1 - e.armor;
  const info = { ...opts, crit, amount };
  G.enemies.damage(e, amount, info);
  if (opts.weapon) G.run.damageDealt[opts.weapon] = (G.run.damageDealt[opts.weapon] || 0) + amount;
  if (st.lifesteal > 0 && G.rng.next() < st.lifesteal) G.player.heal(1);
  return amount;
}

// Damage everything in a circle. Returns the list of enemies hit.
// opts.structures: also damage buildings (scaled by the structure stat)
// opts.air: false to skip flying enemies (e.g. ground shockwaves)
export function hitCircle(x, z, r, base, opts = {}) {
  const hits = G.enemies.within(x, z, r);
  for (const e of hits) {
    if (opts.air === false && e.air) continue;
    if (opts.filter && !opts.filter(e)) continue;
    hitEnemy(e, base, { ox: x, oz: z, ...opts });
  }
  if (opts.structures !== false && G.city) G.city.damageCircle(x, z, r, base * (opts.structureMult || 1) * G.player.stats.structure, x, z);
  return hits;
}

// Damage enemies along a segment (beams, lasers). width = half width.
export function hitLine(ax, az, bx, bz, width, base, opts = {}) {
  const hits = G.enemies.alongSegment(ax, az, bx, bz, width);
  for (const e of hits) hitEnemy(e, base, { ox: ax, oz: az, ...opts });
  if (opts.structures !== false && G.city) G.city.damageSegment(ax, az, bx, bz, width, base * G.player.stats.structure);
  return hits;
}

// Damage to the player from enemies, hazards and bosses.
export function hurtPlayer(amount, source = null) {
  if (G.player) G.player.hurt(amount, source);
}
