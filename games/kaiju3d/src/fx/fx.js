// Effects. OWNER: city & fx agent (placeholder for now).
// Interface (all optional to call; keep them cheap):
//   update(dt)
//   explode(x, z, r, team)        fireball + smoke + shake scaled by r
//   spark(x, y, z, n, color)      small hit sparks
//   ring(x, z, r, color, dur)     expanding ground ring (shockwaves, telegraphs)
//   telegraph(x, z, r, dur, color) -> handle  ground warning circle that fills up
//   telegraphLine(ax, az, bx, bz, w, dur, color)
//   beam(ax, ay, az, bx, by, bz, color, width, dur)
//   debris(x, y, z, n, color)     building chunks
//   dust(x, z, r)                 ground dust puff
//   number(x, y, z, amount, crit) floating damage number
//   text(x, y, z, str, color)     floating text
//   shake(a), hitstop(s), flash(color, alpha), slowmo(scale, dur)
//   nuke(x, z)                    screen-clearing bomb pickup
import { G } from '../core/game.js';
export function createFX() {
  const fx = {
    update() {}, explode() { G.cam.shake(0.2); }, spark() {}, ring() {}, telegraph() { return {}; }, telegraphLine() { return {}; },
    beam() {}, debris() {}, dust() {}, number() {}, text() {},
    shake(a) { G.cam.shake(a); }, hitstop(s) { G.hitstop = Math.max(G.hitstop, s); }, flash() {}, slowmo() {}, nuke() {},
    reset() {},
  };
  G.fx = fx;
  return fx;
}
