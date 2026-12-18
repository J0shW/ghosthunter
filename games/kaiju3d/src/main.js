// Boot, the run lifecycle and the main loop. OWNER: lead (integration).
// Content modules register themselves on import (characters, weapons, items,
// enemies, bosses), so importing them here is enough.

import { G, newRunState, RUN_LENGTH, UPDATE_ORDER } from './core/game.js';
import { loadSave, writeSave } from './core/save.js';
import { createRenderer } from './engine/renderer.js';
import { installToon, createLook } from './engine/look.js';
import { createInput } from './engine/input.js';
import { createAudio } from './audio/audio.js';
import { createFX } from './fx/fx.js';
import { createCity } from './world/city.js';
import { createEnemies } from './entities/enemies.js';
import { createShots } from './entities/shots.js';
import { createPickups } from './entities/pickups.js';
import { createPlayer } from './entities/player.js';
import { createArsenal } from './systems/arsenal.js';
import { createProgression } from './systems/progression.js';
import { createDirector } from './systems/director.js';
import { createUI } from './ui/ui.js';
import { CHARACTERS } from './content/characters.js';
import './content/weapons.js';
import './content/items.js';
import './content/enemies.js';
import './content/bosses.js';

G.save = loadSave();
installToon();
createRenderer(document.getElementById('game'));
createLook(G.renderer, G.scene, G.camera);
createInput();
createAudio();
createFX();
createCity();
createEnemies();
createShots();
createPickups();
createArsenal();
createProgression();
createDirector();
createUI(startRun);
G.look.applyLighting();

// ---- glue between systems ------------------------------------------------
G.events.on('enemyKilled', (e, info) => {
  if (e.silent) return;
  const r = G.run;
  r.kills++;
  r.score += e.def.score * (1 + Math.min(r.combo, 40) * 0.05);
  G.pickups.dropXp(e.x, e.z, e.xp);
  if (e.boss) { r.bossesKilled++; }
});
G.events.on('buildingDown', (b) => {
  const r = G.run;
  if (!r) return;
  r.buildings++;
  r.combo++; r.comboTimer = 3;
  r.score += (b.score || 50) * (1 + Math.min(r.combo, 40) * 0.1);
});
G.events.on('playerDied', () => endRun(false));
G.events.on('bossKilled', (e) => { if (e.def.final) endRun(true); });

export function startRun(characterId = 'rex') {
  for (const k of ['enemies', 'shots', 'pickups', 'arsenal']) G[k].clear();
  for (const k of ['city', 'fx', 'director', 'progression']) G[k].reset?.();
  G.player?.dispose?.();
  G.run = newRunState(characterId);
  createPlayer(characterId);
  G.arsenal.add(CHARACTERS[characterId].weapon);
  G.cam.x = G.player.x; G.cam.z = G.player.z;
  G.hitstop = 0; G.timeScale = 1;
  G.state = 'play';
  G.audio.music('run');
  G.events.emit('runStart');
}

function endRun(won) {
  if (G.state === 'over' || G.state === 'win') return;
  const r = G.run; r.won = won;
  G.state = won ? 'win' : 'over';
  const s = G.save, c = r.characterId;
  s.totals.runs++; s.totals.kills += r.kills; s.totals.buildings += r.buildings;
  s.totals.bossesKilled += r.bossesKilled; if (won) s.totals.wins++;
  r.biomassBanked = Math.round(r.gold * (won ? 1.5 : 1)); s.biomass = (s.biomass || 0) + r.biomassBanked; s.totals.biomass += r.biomassBanked;
  const b = s.best[c] || { time: 0, score: 0, kills: 0, won: false };
  s.best[c] = { time: Math.max(b.time, r.time), score: Math.max(b.score, Math.round(r.score)), kills: Math.max(b.kills, r.kills), won: b.won || won };
  for (const id in CHARACTERS) {
    const u = CHARACTERS[id].unlock;
    if (u && !s.unlocked.includes(id) && u.check(s, r)) { s.unlocked.push(id); r.unlockedNow = (r.unlockedNow || []).concat(id); }
  }
  writeSave(s);
  G.audio.music(won ? 'win' : 'over');
  G.events.emit('runEnd', won);
}

// ---- main loop ------------------------------------------------------------
let last = performance.now();
G.frame = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.05, (now - last) / 1000);
  last = now;
  G.time += real; G.frame++;
  G.input.update();

  if (G.state === 'play') {
    if (G.input.pressed('pause')) G.state = 'paused';
    let dt = real * G.timeScale * (G.debug.fast || 1);
    if (G.hitstop > 0) { G.hitstop -= real; dt = 0; }
    G.dt = dt;
    if (dt > 0) {
      // big dt (fast-forward) is split into safe steps
      const steps = Math.ceil(dt / 0.034);
      for (let s = 0; s < steps && G.state === 'play'; s++) step(dt / steps);
    }
  } else {
    G.dt = 0;
    if (G.state === 'paused' && G.input.pressed('pause')) G.state = 'play';
  }
  if (G.player) G.cam.update(real, G.player.x, G.player.z, G.player.vx, G.player.vz);
  G.fx.update(G.state === 'play' ? G.dt : (G.state === 'over' || G.state === 'win' ? real : 0), real);
  G.ui.update(real);
  G.look.render();
}

function step(dt) {
  const r = G.run;
  r.time += dt;
  if (r.comboTimer > 0) { r.comboTimer -= dt; if (r.comboTimer <= 0) r.combo = 0; }
  for (const k of UPDATE_ORDER) G[k]?.update?.(dt);
}

requestAnimationFrame(frame);

// test hooks for headless play (tools/play-kaiju3d.mjs)
window.__G = G;
window.__startRun = startRun;
export { RUN_LENGTH };
