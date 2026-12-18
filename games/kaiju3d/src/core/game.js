// The shared game context. Every system reads and writes through G.
// Systems are plain objects with optional update(dt) and reset().
// See ARCHITECTURE.md for who owns what.

import { Events } from './events.js';
import { RNG } from './math.js';

export const G = {
  // engine
  renderer: null, scene: null, camera: null, cam: null, // cam = camera rig (renderer.js)
  input: null, audio: null, ui: null,
  // world and actors
  city: null, fx: null, player: null, enemies: null, shots: null, pickups: null,
  arsenal: null, director: null, progression: null,
  // state: 'title' | 'select' | 'play' | 'levelup' | 'chest' | 'paused' | 'over' | 'win'
  state: 'title',
  events: new Events(),
  rng: new RNG(Date.now() >>> 0),
  time: 0,        // seconds since page load (real, unscaled)
  dt: 0,          // this frame's game dt (0 while frozen)
  timeScale: 1,   // slow-mo (fx may change it briefly)
  hitstop: 0,     // seconds left of frozen game time (only for player-caused moments)
  run: null,      // per-run numbers, see newRunState()
  save: null,     // persistent data, see save.js
  debug: { fast: 1 }, // test hooks: fast = time multiplier
};

export const RUN_LENGTH = 15 * 60; // seconds; the final boss arrives at the end

export function newRunState(characterId) {
  return {
    characterId,
    time: 0,          // seconds survived
    kills: 0,
    buildings: 0,
    score: 0,
    combo: 0,         // buildings/kills chained within comboWindow
    comboTimer: 0,
    level: 1,
    xp: 0,
    xpNext: 6,
    gold: 0,          // "biomass": spent at chests / rerolls
    rerolls: 2,
    banishes: 1,
    bossesKilled: 0,
    finalBoss: false, // true once the final boss has spawned
    won: false,
    damageDealt: {},  // weaponId -> damage, for the end screen
  };
}

// Systems are updated in this order each play frame.
export const UPDATE_ORDER = [
  'player', 'arsenal', 'enemies', 'shots', 'pickups', 'city', 'director', 'progression',
];
