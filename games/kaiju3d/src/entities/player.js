// The player kaiju. OWNER: characters agent (placeholder for now).
// Interface used by everything else:
//   x, z, y, vx, vz, r, facingX, facingZ (unit, last move or aim dir), hp, stats (Stats),
//   dead, invuln (s), character (def), mesh (THREE.Object3D)
//   update(dt), hurt(amount, source), heal(amount), specialReady(), specialCharge (0..1)
import { G } from '../core/game.js';
import { Stats } from '../core/stats.js';
import { CHARACTERS } from '../content/characters.js';
import { damp } from '../core/math.js';

export function createPlayer(characterId) {
  const def = CHARACTERS[characterId];
  const stats = new Stats(def.stats);
  const model = def.build();
  G.scene.add(model.root);
  const p = {
    def, character: def, stats, mesh: model.root, model,
    x: 0, z: 0, y: 0, vx: 0, vz: 0, r: def.r || 2, facingX: 1, facingZ: 0,
    hp: stats.maxHp, dead: false, invuln: 0, specialCd: 0,
    get specialCharge() { return 1 - Math.max(0, p.specialCd) / def.special.cooldown; },
    specialReady() { return p.specialCd <= 0; },
    update(dt) {
      const mv = G.input.move;
      const sp = (def.speed || 9) * stats.moveSpeed;
      p.vx = damp(p.vx, mv.x * sp, 10, dt); p.vz = damp(p.vz, mv.z * sp, 10, dt);
      p.x += p.vx * dt; p.z += p.vz * dt;
      if (Math.hypot(mv.x, mv.z) > 0.1) { const l = Math.hypot(mv.x, mv.z); p.facingX = mv.x / l; p.facingZ = mv.z / l; }
      p.invuln = Math.max(0, p.invuln - dt);
      p.specialCd -= dt;
      if (G.input.pressed('special') && p.specialReady()) { def.special.cast(p); p.specialCd = def.special.cooldown * stats.cooldown; G.events.emit('special'); }
      if (stats.regen > 0) p.heal(stats.regen * dt, true);
      p.mesh.position.set(p.x, 0, p.z);
      p.mesh.rotation.y = -Math.atan2(p.facingZ, p.facingX);
      model.animate(dt, p);
    },
    hurt(amount, source) {
      if (p.dead || p.invuln > 0) return;
      if (G.rng.next() < stats.dodge) { G.fx?.text?.(p.x, 6, p.z, 'DODGE', 0x9fe0ff); return; }
      const dmg = amount * 15 / (15 + Math.max(0, stats.armor));
      p.hp -= dmg; p.invuln = 0.5;
      G.events.emit('playerHit', dmg, source);
      if (p.hp <= 0) {
        if (stats.revival >= 1) { stats.stack('revive', { revival: -1 }); p.hp = stats.maxHp * 0.5; p.invuln = 3; return; }
        p.hp = 0; p.dead = true; G.events.emit('playerDied');
      }
    },
    heal(n, quiet) { if (p.dead) return; const before = p.hp; p.hp = Math.min(stats.maxHp, p.hp + n); if (!quiet && p.hp > before) G.events.emit('playerHeal', p.hp - before); },
    dispose() { G.scene.remove(p.mesh); },
  };
  def.passive?.init?.(p);
  G.player = p;
  return p;
}
