// The Lab: permanent meta upgrades bought with banked biomass (save.biomass).
// OWNER: weapons & items agent. The UI builds its screen from LAB / buyLab / labCost.
//
// save.lab = { id: level }
// LAB entry: { id, name, icon, desc, max, cost(level) -> biomass for the NEXT level,
//              mods(level) -> {stat: v} (STAT_DEFS keys), run(level) -> {rerolls, banishes} extras }
// applyLab() registers (once) a 'runStart' listener that adds the 'lab' stat source and
// extra rerolls/banishes to G.run. progression.js imports this module so it is always active.

import { G } from '../core/game.js';
import { writeSave } from '../core/save.js';

const grow = (base, k = 1.6) => (lv) => Math.round(base * Math.pow(k, lv));

export const LAB = [
  { id: 'might', name: 'Dense Muscle', icon: '💪', desc: '+5% damage per level.', max: 5, cost: grow(60), mods: (l) => ({ might: 0.05 * l }) },
  { id: 'maxHp', name: 'Thick Hide', icon: '❤️', desc: '+10 max HP per level.', max: 5, cost: grow(50), mods: (l) => ({ maxHp: 10 * l }) },
  { id: 'armor', name: 'Calcified Plates', icon: '🛡️', desc: '+1 armor per level.', max: 5, cost: grow(70), mods: (l) => ({ armor: l }) },
  { id: 'regen', name: 'Cell Regrowth', icon: '🫧', desc: '+0.2 HP/s regeneration per level.', max: 3, cost: grow(90, 1.8), mods: (l) => ({ regen: 0.2 * l }) },
  { id: 'moveSpeed', name: 'Long Stride', icon: '🦵', desc: '+3% move speed per level.', max: 4, cost: grow(60), mods: (l) => ({ moveSpeed: 0.03 * l }) },
  { id: 'cooldown', name: 'Nerve Graft', icon: '⚡', desc: '-3% weapon cooldown per level.', max: 4, cost: grow(100, 1.7), mods: (l) => ({ cooldown: -0.03 * l }) },
  { id: 'area', name: 'Wide Reach', icon: '🌬️', desc: '+4% area per level.', max: 4, cost: grow(90, 1.7), mods: (l) => ({ area: 0.04 * l }) },
  { id: 'greed', name: 'Biomass Glands', icon: '🍖', desc: '+10% biomass gain per level.', max: 5, cost: grow(40), mods: (l) => ({ greed: 0.1 * l }) },
  { id: 'growth', name: 'Fast Metabolism', icon: '🧪', desc: '+5% XP gain per level.', max: 5, cost: grow(50), mods: (l) => ({ growth: 0.05 * l }) },
  { id: 'luck', name: 'Lucky Mutation', icon: '🍀', desc: '+8% luck per level (rarer items, more choices).', max: 5, cost: grow(60), mods: (l) => ({ luck: 0.08 * l }) },
  { id: 'magnet', name: 'Gravity Gland', icon: '🧲', desc: '+12% pickup range per level.', max: 4, cost: grow(40), mods: (l) => ({ pickup: 0.12 * l }) },
  { id: 'reroll', name: 'Second Thoughts', icon: '🔄', desc: '+1 free reroll each run per level.', max: 3, cost: grow(80, 2), mods: () => ({}), run: (l) => ({ rerolls: l }) },
  { id: 'banish', name: 'Selective Instinct', icon: '🚫', desc: '+1 banish each run per level.', max: 2, cost: grow(120, 2), mods: () => ({}), run: (l) => ({ banishes: l }) },
  { id: 'revival', name: 'Spare Egg', icon: '🥚', desc: 'Revive once per run with half HP.', max: 1, cost: () => 600, mods: (l) => ({ revival: l }) },
];
export const LAB_BY_ID = Object.fromEntries(LAB.map((e) => [e.id, e]));

export const labLevel = (save, id) => (save?.lab?.[id] || 0);
// cost of the next level, or null when maxed
export function labCost(save, id) {
  const e = LAB_BY_ID[id]; if (!e) return null;
  const l = labLevel(save, id);
  return l >= e.max ? null : e.cost(l);
}
export function buyLab(save, id) {
  const e = LAB_BY_ID[id];
  if (!e || !save) return false;
  save.lab = save.lab || {};
  const cost = labCost(save, id);
  if (cost === null || (save.biomass || 0) < cost) return false;
  save.biomass -= cost;
  save.lab[id] = labLevel(save, id) + 1;
  writeSave(save);
  G.events.emit('labBought', id, save.lab[id]);
  return true;
}
// refund everything (optional UI "respec" button)
export function resetLab(save) {
  let refund = 0;
  for (const e of LAB) for (let l = 0; l < labLevel(save, e.id); l++) refund += e.cost(l);
  save.biomass = (save.biomass || 0) + refund;
  save.lab = {};
  writeSave(save);
  return refund;
}
// summed stat mods from all lab levels
export function labMods(save) {
  const out = {};
  for (const e of LAB) {
    const l = labLevel(save, e.id); if (!l) continue;
    const m = e.mods(l);
    for (const k in m) out[k] = (out[k] || 0) + m[k];
  }
  return out;
}

let applied = false;
export function applyLab() {
  if (applied) return;
  applied = true;
  G.events.on('runStart', () => {
    const p = G.player, s = G.save;
    if (!p || !s) return;
    p.stats.addSource('lab', labMods(s));
    p.hp = p.stats.maxHp;
    for (const e of LAB) {
      const l = labLevel(s, e.id);
      if (!l || !e.run) continue;
      const x = e.run(l);
      if (x.rerolls) G.run.rerolls += x.rerolls;
      if (x.banishes) G.run.banishes += x.banishes;
    }
  });
}
applyLab();
