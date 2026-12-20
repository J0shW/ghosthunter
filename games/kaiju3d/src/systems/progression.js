// XP, level ups, upgrade offers, chests, rerolls/banish and the biomass (gold) economy.
// OWNER: weapons & items agent.
//
// Interface (G.progression):
//   addXp(n), openChest(pickup), choose(i), reroll() -> bool, banish(i) -> bool, skip(),
//   update(dt), reset()
//   offer: null | { kind: 'level'|'chest', choices: [choice], rerollPrice, canReroll, canBanish, gold }
//     choice: { type: 'weapon'|'item'|'evolve'|'gold'|'heal', id, name, icon, desc, rarity,
//               level (new weapon level / new item count), maxLevel, tags, isNew, color, into?, stats? }
//   items (id -> count), banished (Set of ids), pending (queued level ups)
//   rerollCost() -> biomass price of the next reroll (0 while free rerolls remain)
//   xpFor(level) -> xp needed to go from level to level+1
//   summary() -> { weapons: [{id,name,icon,level,maxLevel,evolved,damage,tags}], items: [{id,name,icon,rarity,count,max,desc}] }
// Events emitted: levelUp(level), itemAdded(id, count), chestOpened(pickup), evolutionReady(weaponId, intoId);
//   weaponAdded comes from arsenal. When an evolution becomes ready a supply crate drops near the player.
// Gold: buildings, elites and bosses drop 'gold' pickups (biomass) here.

import { G } from '../core/game.js';
import { WEAPON_DEFS, MAX_WEAPONS } from './arsenal.js';
import { ITEM_DEFS, OWNED, pickItem, resetItems, updateItems, itemDesc } from '../content/items.js';
import { tickWeapons, clearWeapons } from '../content/weapons.js';
import { describeMods } from '../core/stats.js';
import './../content/lab.js';

// XP needed for level L -> L+1. Cumulative: L20 ~1.3k xp, L35 ~4.8k, L40 ~6.6k, L45 ~8.8k
// (a 15:00 run at ~7 xp/s average, before growth bonuses, lands around 40).
export function xpFor(L) { return Math.round(5 + (L - 1) * 4.5 + Math.pow(Math.max(0, L - 1), 2) * 0.12); }

const RARITY_W = { common: 100, rare: 38, epic: 11, legendary: 3 };
const RARITY_LUCK = { common: 0, rare: 1, epic: 1.7, legendary: 2.4 };
const CHEST_W = { rare: 60, epic: 30, legendary: 9 };

export function createProgression() {
  const banished = new Set();
  let chestQueue = [];
  let paidRerolls = 0;
  // evolutions: announce once per weapon, then drop a guaranteed supply crate near the player
  const evoAnnounced = new Set();
  let evoCrates = [];

  const prog = {
    offer: null,
    items: OWNED,
    banished,
    pending: 0,
    xpFor,

    addXp(n) {
      const r = G.run; if (!r || !G.player) return;
      r.xp += n * G.player.stats.growth;
      G.events.emit('xpGained', n);
      while (r.xp >= r.xpNext) {
        r.xp -= r.xpNext; r.level++; r.xpNext = xpFor(r.level);
        prog.pending++;
        G.events.emit('levelUp', r.level);
      }
      if (prog.pending > 0 && !prog.offer && G.state === 'play') next();
    },

    // kept for compatibility: forces one level up
    levelUp() { const r = G.run; prog.addXp(Math.max(0, (r.xpNext - r.xp)) / G.player.stats.growth + 0.001); },

    openChest(pickup) {
      G.events.emit('chestOpened', pickup);
      chestQueue.push(pickup || {});
      if (!prog.offer && G.state === 'play') next();
    },

    choose(i) {
      const o = prog.offer, c = o?.choices[i];
      if (!c) return;
      apply(c);
      if (o.kind === 'level') prog.pending = Math.max(0, prog.pending - 1);
      prog.offer = null;
      next();
    },

    skip() {
      const o = prog.offer; if (!o) return;
      if (o.kind === 'level') prog.pending = Math.max(0, prog.pending - 1);
      G.player?.heal(G.player.stats.maxHp * 0.08);
      G.run.gold += 2;
      prog.offer = null;
      next();
    },

    rerollCost() {
      if (!G.run) return 0;
      if (G.run.rerolls > 0) return 0;
      return Math.round((8 + paidRerolls * 6) * (1 + G.run.level / 30));
    },
    reroll() {
      const o = prog.offer; if (!o || o.kind !== 'level') return false;
      const r = G.run;
      if (r.rerolls > 0) r.rerolls--;
      else { const c = prog.rerollCost(); if (r.gold < c) return false; r.gold -= c; paidRerolls++; }
      o.choices = levelChoices(o.choices.length, new Set(o.choices.map(key)));
      decorate(o);
      return true;
    },
    banish(i) {
      const o = prog.offer; const c = o?.choices[i];
      if (!c || o.kind !== 'level' || G.run.banishes <= 0 || (c.type !== 'weapon' && c.type !== 'item')) return false;
      G.run.banishes--;
      banished.add(c.id);
      const used = new Set(o.choices.map(key));
      const rep = levelChoices(1, used, true)[0];
      if (rep) o.choices[i] = rep; else o.choices.splice(i, 1);
      if (!o.choices.length) o.choices = fallbackChoices();
      decorate(o);
      return true;
    },

    update(dt) {
      updateItems(dt);
      tickWeapons(dt);
      if (evoCrates.length && G.player && !G.player.dead) {
        for (const c of evoCrates) c.t -= dt;
        const due = evoCrates.filter((c) => c.t <= 0);
        evoCrates = evoCrates.filter((c) => c.t > 0);
        // one crate on the ground is enough: it opens as an evolution crate
        if (due.length && !(G.pickups?.list || []).some((pk) => pk.kind === 'chest' && !pk.dead)) {
          const a = G.rng.next() * Math.PI * 2, p = G.player;
          G.pickups?.drop('chest', p.x + Math.cos(a) * 7, p.z + Math.sin(a) * 7, 1);
        }
      }
    },

    // weapon at max level + catalyst owned + an evolution to become
    evolutionReady(w) { return evolutionReady(w); },
    // catalyst item -> { weaponId, weaponName, owned, level, max, evolved, ready } or null
    catalystInfo(itemId) {
      for (const id in WEAPON_DEFS) {
        const ev = WEAPON_DEFS[id].evolve;
        if (!ev || ev.needs !== itemId) continue;
        const w = G.arsenal?.list.find((x) => x.id === id);
        const evolved = !!G.arsenal?.has(ev.into);
        return { weaponId: id, weaponName: WEAPON_DEFS[id].name, intoName: WEAPON_DEFS[ev.into]?.name, owned: !!w, level: w?.level || 0, max: WEAPON_DEFS[id].maxLevel, evolved, ready: !!(w && evolutionReady(w)) };
      }
      return null;
    },

    reset() {
      prog.offer = null; prog.pending = 0; chestQueue = []; paidRerolls = 0;
      evoAnnounced.clear(); evoCrates = [];
      banished.clear();
      resetItems();
      clearWeapons();
    },

    summary() {
      const weapons = (G.arsenal?.list || []).map((w) => ({
        id: w.id, name: w.def.name, icon: w.def.icon, level: w.level, maxLevel: w.def.maxLevel, evolved: !!w.def.evolved,
        damage: Math.round(G.run?.damageDealt?.[w.id] || 0), tags: w.def.tags, color: w.def.color,
        evolve: w.def.evolve ? { needs: w.def.evolve.needs, needsName: ITEM_DEFS[w.def.evolve.needs]?.name, into: w.def.evolve.into, ready: evolutionReady(w) } : null,
      }));
      const items = Object.keys(OWNED).map((id) => {
        const d = ITEM_DEFS[id];
        return { id, name: d.name, icon: d.icon, rarity: d.rarity, count: OWNED[id], max: d.max, desc: itemDesc(d) };
      });
      return { weapons, items };
    },
  };

  // ---- opening offers ------------------------------------------------------
  function next() {
    if (G.state !== 'play' && G.state !== 'levelup' && G.state !== 'chest') return; // run over etc.
    if (chestQueue.length) {
      const pk = chestQueue.shift();
      prog.offer = chestOffer(pk);
      G.state = 'chest';
      return;
    }
    if (prog.pending > 0) {
      const lucky = G.player.stats.luck >= 1.5 || G.rng.next() < (G.player.stats.luck - 1) * 1.2;
      prog.offer = { kind: 'level', choices: levelChoices(lucky ? 4 : 3, new Set()) };
      if (!prog.offer.choices.length) prog.offer.choices = fallbackChoices();
      decorate(prog.offer);
      G.state = 'levelup';
      return;
    }
    prog.offer = null;
    G.state = 'play';
  }
  function decorate(o) {
    o.rerollPrice = prog.rerollCost();
    o.canReroll = o.kind === 'level' && (G.run.rerolls > 0 || G.run.gold >= o.rerollPrice);
    o.canBanish = o.kind === 'level' && G.run.banishes > 0;
    o.rerolls = G.run.rerolls; o.banishes = G.run.banishes;
  }

  // ---- candidates ----------------------------------------------------------
  const key = (c) => c.type + ':' + c.id;
  function weaponChoice(def, level) {
    const isNew = level === 1;
    return {
      type: 'weapon', id: def.id, name: def.name, icon: def.icon, color: def.color,
      desc: isNew ? def.desc : (def.levels[level - 2] || 'Stronger'),
      rarity: isNew ? 'rare' : 'common', level, maxLevel: def.maxLevel, tags: def.tags || [], isNew,
    };
  }
  function itemChoice(def) {
    const n = (OWNED[def.id] || 0) + 1;
    return {
      type: 'item', id: def.id, name: def.name, icon: def.icon, desc: itemDesc(def), stats: describeMods(def.mods || {}),
      rarity: def.rarity, level: n, maxLevel: def.max, tags: def.tags || [], isNew: n === 1, evo: !!def.evo,
    };
  }
  function upgradeCandidates() {
    const out = [];
    for (const w of G.arsenal.list) if (w.level < w.def.maxLevel && !banished.has(w.id)) out.push(weaponChoice(w.def, w.level + 1));
    return out;
  }
  function newWeaponCandidates() {
    if (G.arsenal.list.length >= MAX_WEAPONS) return [];
    const evolvedFrom = new Set();
    for (const id in WEAPON_DEFS) { const ev = WEAPON_DEFS[id].evolve; if (ev && G.arsenal.has(ev.into)) evolvedFrom.add(id); }
    const out = [];
    for (const id in WEAPON_DEFS) {
      const d = WEAPON_DEFS[id];
      if (d.evolved || d.hidden || banished.has(id) || G.arsenal.has(id) || evolvedFrom.has(id)) continue;
      if (d.character && d.character !== G.run.characterId) continue;
      out.push(weaponChoice(d, 1));
    }
    return out;
  }
  function itemsOfRarity(rarity) {
    const out = [];
    for (const id in ITEM_DEFS) {
      const d = ITEM_DEFS[id];
      if (d.rarity !== rarity || d.hidden || banished.has(id) || (OWNED[id] || 0) >= d.max) continue;
      out.push(d);
    }
    return out;
  }
  function pickItemChoice(weights, used) {
    const luck = Math.max(0.3, G.player.stats.luck), late = 1 + (G.run.time || 0) / 600;
    const pools = Object.keys(weights).map((r) => {
      const list = itemsOfRarity(r).filter((d) => !used.has('item:' + d.id));
      return { r, list, w: list.length ? weights[r] * Math.pow(luck, RARITY_LUCK[r]) * (r === 'common' ? 1 : late) : 0 };
    }).filter((p) => p.w > 0);
    if (!pools.length) return null;
    const pool = G.rng.weighted(pools);
    // catalysts are slightly favoured when their weapon is owned and not yet maxed+evolved
    const d = G.rng.weighted(pool.list, (it) => (it.evo && catalystWanted(it.id) ? 2.5 : 1));
    return itemChoice(d);
  }
  function catalystWanted(itemId) {
    if ((OWNED[itemId] || 0) > 0) return false;
    return G.arsenal.list.some((w) => w.def.evolve?.needs === itemId);
  }
  function levelChoices(n, avoid, noForceWeapon = false) {
    const used = new Set(avoid);
    const out = [];
    const ups = upgradeCandidates(), news = newWeaponCandidates();
    const take = (list) => {
      const l = list.filter((c) => !used.has(key(c)));
      if (!l.length) return null;
      const c = G.rng.pick(l);
      used.add(key(c)); return c;
    };
    const slots = G.arsenal.list.length;
    for (let s = 0; s < n * 3 && out.length < n; s++) {
      const cats = [
        { k: 'up', w: ups.some((c) => !used.has(key(c))) ? 3 : 0 },
        { k: 'new', w: news.some((c) => !used.has(key(c))) ? (slots < 3 ? 3.5 : 1.6) : 0 },
        { k: 'item', w: 4 },
      ].filter((c) => c.w > 0);
      const cat = G.rng.weighted(cats).k;
      let c = null;
      if (cat === 'up') c = take(ups);
      else if (cat === 'new') c = take(news);
      else { c = pickItemChoice(RARITY_W, used); if (c) used.add(key(c)); }
      if (c) out.push(c);
    }
    // guarantee one weapon option when any exists
    if (!noForceWeapon && out.length && !out.some((c) => c.type === 'weapon')) {
      const c = take(ups) || take(news);
      if (c) out[out.length - 1] = c;
    }
    return G.rng.shuffle(out);
  }
  function fallbackChoices() {
    return [
      { type: 'gold', id: 'gold', name: 'Biomass Cache', icon: '🟡', desc: '+25 biomass', rarity: 'common', level: 0, tags: [], value: 25 },
      { type: 'heal', id: 'heal', name: 'Raw Meat', icon: '🍖', desc: 'Heal 30% HP', rarity: 'common', level: 0, tags: [], value: 0.3 },
    ];
  }

  // ---- chests ----------------------------------------------------------------
  function evolutionReady(w) {
    const ev = w.def.evolve;
    return !!(ev && w.level >= w.def.maxLevel && (OWNED[ev.needs] || 0) > 0 && WEAPON_DEFS[ev.into] && !G.arsenal.has(ev.into));
  }
  function chestOffer(pickup) {
    const gold = Math.round((8 + G.run.time / 30) * G.player.stats.greed);
    G.run.gold += gold;
    const evos = G.arsenal.list.filter(evolutionReady).slice(0, 3).map((w) => {
      const into = WEAPON_DEFS[w.def.evolve.into];
      return { type: 'evolve', id: w.id, into: into.id, name: into.name, icon: into.icon, color: into.color, desc: into.desc, rarity: 'legendary', level: 1, maxLevel: 1, tags: into.tags || [], isNew: true,
        from: w.def.name, needs: ITEM_DEFS[w.def.evolve.needs]?.name };
    });
    if (evos.length) return { kind: 'chest', evolution: true, choices: evos, gold, pickup, rerollPrice: 0, canReroll: false, canBanish: false };
    const used = new Set();
    const choices = [];
    for (let k = 0; k < 3; k++) { const c = pickItemChoice(CHEST_W, used); if (!c) break; used.add(key(c)); choices.push(c); }
    if (choices.length < 3) {
      const ups = upgradeCandidates().filter((c) => !used.has(key(c)));
      while (choices.length < 3 && ups.length) choices.push(ups.splice((G.rng.next() * ups.length) | 0, 1)[0]);
    }
    if (!choices.length) choices.push(...fallbackChoices());
    return { kind: 'chest', evolution: false, choices, gold, pickup, rerollPrice: 0, canReroll: false, canBanish: false };
  }

  // ---- applying a choice ---------------------------------------------------
  function apply(c) {
    const seen = G.save?.seenItems;
    if (c.type === 'weapon') G.arsenal.add(c.id);
    else if (c.type === 'item') { const n = pickItem(c.id); G.events.emit('itemAdded', c.id, n); }
    else if (c.type === 'evolve') { const w = G.arsenal.evolve(c.id); if (!w) G.arsenal.add(c.into); G.fx?.flash?.(0xffffff, 0.4); }
    else if (c.type === 'gold') G.run.gold += c.value || 25;
    else if (c.type === 'heal') G.player?.heal(G.player.stats.maxHp * (c.value || 0.3));
    checkEvolutions();
    const sid = c.type === 'evolve' ? c.into : c.id;
    if (seen && (c.type === 'weapon' || c.type === 'item' || c.type === 'evolve') && !seen.includes(sid)) seen.push(sid);
  }

  function checkEvolutions() {
    for (const w of G.arsenal?.list || []) {
      if (evoAnnounced.has(w.id) || !evolutionReady(w)) continue;
      evoAnnounced.add(w.id);
      evoCrates.push({ t: 2.5 });
      G.events.emit('evolutionReady', w.id, w.def.evolve.into);
    }
  }

  // ---- biomass drops ---------------------------------------------------------
  const dropGold = (x, z, coins, value) => { for (let k = 0; k < coins; k++) G.pickups?.drop('gold', x + (G.rng.next() - 0.5), z + (G.rng.next() - 0.5), value, { burst: 3 + G.rng.next() * 3 }); };
  G.events.on('enemyKilled', (e) => {
    if (!G.run || e.silent) return;
    if (e.boss) dropGold(e.x, e.z, 6, 5);
    else if (e.elite) dropGold(e.x, e.z, 3, 2);
    else if (G.rng.next() < 0.012 * (G.player?.stats.luck || 1)) dropGold(e.x, e.z, 1, 1);
  });
  // buildings drop their own biomass (world/city.js)
  G.events.on('runStart', () => { if (G.run) { G.run.xpNext = xpFor(1); } });

  G.progression = prog;
  return prog;
}
