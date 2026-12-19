// The player's weapons. Weapon *types* live in content/weapons.js and register
// with registerWeapon(def). Up to MAX_WEAPONS at once; each levels 1..def.maxLevel.
//
// def: {
//   id, name, icon (emoji or short text), color, desc, tags: ['projectile','area','melee','beam','summon',...],
//   maxLevel: 8,
//   levels: ['L2 text', 'L3 text', ...]   // upgrade text for levels 2..max
//   stats(level, s) -> { damage, cooldown, area, amount, speed, duration, pierce, ... }  // base numbers at a level
//                     (s = G.player.stats, already applied by helpers below if you use them)
//   init(w)                      once when acquired (w.state for per-weapon data, w.meshes...)
//   update(w, dt)                each frame; usually: w.cd -= dt * cdRate(); if (w.cd <= 0) { fire; w.cd = cooldown(w) }
//   dispose(w)                   remove meshes when the run ends
//   evolve: { needs: 'itemId', into: 'evolvedWeaponId' }   // max level + item => chest offers evolution
//   evolved: true                // evolved weapons are not offered on level up
//   character: 'id'              // signature weapon (not offered to others)
// }
//
// w: { def, id, level, cd, state, kills, damage }

import { G } from '../core/game.js';

export const MAX_WEAPONS = 6;
export const WEAPON_DEFS = {};
export function registerWeapon(def) { WEAPON_DEFS[def.id] = { maxLevel: 8, tags: [], levels: [], ...def }; return WEAPON_DEFS[def.id]; }

// helpers weapons use so stats apply consistently
export const W = {
  st: () => G.player.stats,
  dmg: (base) => base, // might is applied in combat.hitEnemy; keep raw here
  cooldown: (base) => base * G.player.stats.cooldown,
  area: (base) => base * G.player.stats.area,
  amount: (base) => base + Math.floor(G.player.stats.amount),
  speed: (base) => base * G.player.stats.speed,
  duration: (base) => base * G.player.stats.duration,
};

export function createArsenal() {
  const arsenal = {
    list: [],
    has(id) { return arsenal.list.find((w) => w.id === id); },
    level(id) { return arsenal.has(id)?.level || 0; },
    full() { return arsenal.list.length >= MAX_WEAPONS; },
    add(id) {
      const def = WEAPON_DEFS[id];
      if (!def) { console.warn('no weapon', id); return null; }
      let w = arsenal.has(id);
      if (w) { if (w.level < def.maxLevel) { w.level++; def.onLevel?.(w); } }
      else {
        w = { def, id, level: 1, cd: 0.5, state: {}, kills: 0, damage: 0 };
        arsenal.list.push(w);
        def.init?.(w);
      }
      G.events.emit('weaponAdded', id, w.level);
      return w;
    },
    // replace a maxed weapon with its evolution
    evolve(id) {
      const w = arsenal.has(id);
      const into = w?.def.evolve?.into;
      if (!into) return null;
      w.def.dispose?.(w);
      arsenal.list.splice(arsenal.list.indexOf(w), 1);
      const nw = arsenal.add(into);
      G.events.emit('weaponEvolved', id, into);
      return nw;
    },
    update(dt) {
      if (G.player?.dead) return; // no more firing once the kaiju falls
      for (const w of arsenal.list) w.def.update?.(w, dt);
    },
    clear() { for (const w of arsenal.list) w.def.dispose?.(w); arsenal.list.length = 0; },
  };
  G.arsenal = arsenal;
  return arsenal;
}
