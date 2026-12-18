// Spawning timeline: waves, events, mini bosses, the final boss.
// OWNER: enemies & bosses agent (placeholder for now).
// Interface: update(dt), hpScale() -> enemy hp multiplier, reset(), threat (label for HUD)
import { G } from '../core/game.js';
export function createDirector() {
  let t = 0;
  const d = {
    threat: 'DEFCON 5',
    hpScale: () => 1 + G.run.time / 240,
    update(dt) {
      t -= dt;
      if (t > 0 || G.enemies.count() > 150) return;
      t = 0.5;
      const a = G.rng.next() * Math.PI * 2, R = 45;
      for (let i = 0; i < 3; i++) G.enemies.spawn('soldier', G.player.x + Math.cos(a) * R + G.rng.range(-3, 3), G.player.z + Math.sin(a) * R + G.rng.range(-3, 3));
    },
    reset() { t = 0; },
  };
  G.director = d;
  return d;
}
