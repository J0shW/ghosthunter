// XP, level ups, upgrade offers and chests. OWNER: weapons & items agent (placeholder).
// Interface: addXp(n), openChest(pickup), offer (current choices or null),
//   choose(i), reroll(), banish(i), update(dt)
import { G } from '../core/game.js';
import { WEAPON_DEFS } from './arsenal.js';
import { ITEM_DEFS } from '../content/items.js';

export function createProgression() {
  const prog = {
    offer: null,
    items: {}, // id -> count
    addXp(n) {
      const r = G.run;
      r.xp += n * G.player.stats.growth;
      G.events.emit('xpGained', n);
      if (r.xp >= r.xpNext && !prog.offer) prog.levelUp();
    },
    levelUp() {
      const r = G.run;
      r.xp -= r.xpNext; r.level++; r.xpNext = Math.round(r.xpNext * 1.12 + 4);
      const opts = [];
      for (const id in WEAPON_DEFS) if (!WEAPON_DEFS[id].evolved) opts.push({ type: 'weapon', id, name: WEAPON_DEFS[id].name, icon: WEAPON_DEFS[id].icon, desc: WEAPON_DEFS[id].desc });
      for (const id in ITEM_DEFS) opts.push({ type: 'item', id, name: ITEM_DEFS[id].name, icon: ITEM_DEFS[id].icon, desc: ITEM_DEFS[id].desc });
      prog.offer = { kind: 'level', choices: G.rng.shuffle(opts).slice(0, 3) };
      G.state = 'levelup';
      G.events.emit('levelUp', r.level);
    },
    choose(i) {
      const c = prog.offer?.choices[i]; if (!c) return;
      if (c.type === 'weapon') G.arsenal.add(c.id);
      else { prog.items[c.id] = (prog.items[c.id] || 0) + 1; G.player.stats.stack('item:' + c.id, ITEM_DEFS[c.id].mods); }
      prog.offer = null; G.state = 'play';
      if (G.run.xp >= G.run.xpNext) prog.levelUp();
    },
    reroll() {}, banish() {},
    openChest() {},
    update() {},
    reset() { prog.offer = null; prog.items = {}; },
  };
  G.progression = prog;
  return prog;
}
