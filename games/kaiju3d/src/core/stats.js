// Player stats. Every number that items, weapons, characters or upgrades can
// change lives here, so builds stack in one place.
//
// kind 'flat': final = base + sum(mods)
// kind 'mult': final = base * (1 + sum(mods))   (mods are fractions: 0.1 = +10%)
// cap: optional [min, max] clamp on the final value.
//
// Content declares modifiers as plain objects, e.g. { might: 0.15, maxHp: 20 }.
// Use stats.addSource(key, mods) / stats.removeSource(key) and read stats.get('might')
// (or the cached fields: G.player.stats.might).

export const STAT_DEFS = {
  maxHp:      { base: 100, kind: 'flat', label: 'Max HP' },
  regen:      { base: 0,   kind: 'flat', label: 'HP regen /s' },
  armor:      { base: 0,   kind: 'flat', label: 'Armor' },        // damage taken x 15/(15+armor)
  dodge:      { base: 0,   kind: 'flat', label: 'Dodge', cap: [0, 0.6], pct: true },
  moveSpeed:  { base: 1,   kind: 'mult', label: 'Move speed', pct: true },
  might:      { base: 1,   kind: 'mult', label: 'Damage', pct: true },
  area:       { base: 1,   kind: 'mult', label: 'Area', pct: true },
  cooldown:   { base: 1,   kind: 'mult', label: 'Cooldown', cap: [0.35, 3], pct: true, lowerIsBetter: true },
  amount:     { base: 0,   kind: 'flat', label: 'Projectiles' },
  speed:      { base: 1,   kind: 'mult', label: 'Projectile speed', pct: true },
  duration:   { base: 1,   kind: 'mult', label: 'Duration', pct: true },
  pickup:     { base: 1,   kind: 'mult', label: 'Pickup range', pct: true },
  growth:     { base: 1,   kind: 'mult', label: 'XP gain', pct: true },
  greed:      { base: 1,   kind: 'mult', label: 'Biomass gain', pct: true },
  luck:       { base: 1,   kind: 'mult', label: 'Luck', pct: true },
  crit:       { base: 0.05, kind: 'flat', label: 'Crit chance', cap: [0, 1], pct: true },
  critMult:   { base: 2,   kind: 'flat', label: 'Crit damage' },
  knockback:  { base: 1,   kind: 'mult', label: 'Knockback', pct: true },
  lifesteal:  { base: 0,   kind: 'flat', label: 'Lifesteal', cap: [0, 0.5], pct: true }, // chance per hit to heal 1
  structure:  { base: 1,   kind: 'mult', label: 'Building damage', pct: true },
  thorns:     { base: 0,   kind: 'flat', label: 'Thorns' },       // damage dealt back to melee attackers
  revival:    { base: 0,   kind: 'flat', label: 'Revivals' },
  size:       { base: 1,   kind: 'mult', label: 'Body size', pct: true }, // visual + trample radius
};

export class Stats {
  constructor(baseOverrides = {}) {
    this.base = {};
    for (const k in STAT_DEFS) this.base[k] = STAT_DEFS[k].base;
    Object.assign(this.base, baseOverrides);
    this.sources = new Map(); // key -> mods
    this.recalc();
  }
  addSource(key, mods) { this.sources.set(key, mods); this.recalc(); }
  removeSource(key) { this.sources.delete(key); this.recalc(); }
  // add to an existing source (stacking items): mods are summed
  stack(key, mods, times = 1) {
    const cur = this.sources.get(key) || {};
    for (const k in mods) cur[k] = (cur[k] || 0) + mods[k] * times;
    this.sources.set(key, cur);
    this.recalc();
  }
  recalc() {
    const sum = {};
    for (const mods of this.sources.values()) for (const k in mods) {
      if (!(k in STAT_DEFS)) { console.warn('unknown stat', k); continue; }
      sum[k] = (sum[k] || 0) + mods[k];
    }
    for (const k in STAT_DEFS) {
      const d = STAT_DEFS[k];
      let v = d.kind === 'mult' ? this.base[k] * (1 + (sum[k] || 0)) : this.base[k] + (sum[k] || 0);
      if (d.cap) v = Math.min(d.cap[1], Math.max(d.cap[0], v));
      this[k] = v;
    }
  }
  get(k) { return this[k]; }
}

// "+15% Damage", "+20 Max HP", "-10% Cooldown"
export function describeMods(mods) {
  const out = [];
  for (const k in mods) {
    const d = STAT_DEFS[k]; if (!d) continue;
    const v = mods[k];
    const sign = v >= 0 ? '+' : '-';
    const pct = d.kind === 'mult' || d.pct;
    const num = pct ? `${Math.round(Math.abs(v) * 100)}%` : `${+Math.abs(v).toFixed(2)}`;
    out.push(`${sign}${num} ${d.label}`);
  }
  return out;
}
