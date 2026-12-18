// Weapon content. OWNER: weapons & items agent (placeholder for now).
import { registerWeapon, W } from '../systems/arsenal.js';
import { G } from '../core/game.js';
import { hitCircle } from '../core/combat.js';

registerWeapon({
  id: 'claw', name: 'Claw Swipe', icon: '🦖', desc: 'Slash in front of you.', maxLevel: 8,
  update(w, dt) {
    w.cd -= dt;
    if (w.cd > 0) return;
    w.cd = W.cooldown(0.9);
    const p = G.player, r = W.area(4.5);
    hitCircle(p.x + p.facingX * 3, p.z + p.facingZ * 3, r, 10 + w.level * 3, { weapon: 'claw' });
    G.fx?.ring?.(p.x + p.facingX * 3, p.z + p.facingZ * 3, r, 0xffffff, 0.2);
  },
});
