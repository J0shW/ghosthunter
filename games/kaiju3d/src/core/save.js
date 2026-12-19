// Persistent data in localStorage: records, unlocks and settings.

const KEY = 'kaiju3d_save_v1';

const DEFAULTS = {
  unlocked: ['rex'],           // character ids
  best: {},                    // characterId -> { time, score, kills, won }
  totals: { runs: 0, kills: 0, buildings: 0, bossesKilled: 0, wins: 0, biomass: 0 },
  seenItems: [],               // item/weapon ids ever picked (for the codex)
  biomass: 0,                  // meta currency (banked after each run)
  lab: {},                     // labUpgradeId -> level (content/lab.js)
  settings: { sfx: 0.8, music: 0.5, shake: 1, damageNumbers: true, quality: 'auto', crt: true, radio: 0 },
};

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return deepMerge(structuredClone(DEFAULTS), JSON.parse(raw));
  } catch (e) { /* private mode or bad data */ }
  return structuredClone(DEFAULTS);
}

export function writeSave(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
}

function deepMerge(a, b) {
  for (const k in b) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deepMerge(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}
