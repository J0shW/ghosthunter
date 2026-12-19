// The player kaiju. OWNER: characters agent.
// Interface used by everything else:
//   x, z, y, vx, vz, r, facingX, facingZ (unit, last move or aim dir), hp, stats (Stats),
//   dead, invuln (s), character (def), mesh (THREE.Object3D)
//   update(dt), hurt(amount, source), heal(amount), specialReady(), specialCharge (0..1)
// Extra fields: dashCd, dashCharge (0..1), dashT (>0 while dashing), flying (skips
//   city collision; city.playerContact should also respect it), hitFlash (1 -> 0
//   after a hit), attackT / specialT (pose timers read by the model; weapons call
//   p.pose('attack', seconds)), forced ({vx, vz, t, ghost}) scripted movement used
//   by specials (e.g. Rampage), aimAt(dx, dz, t) turns the body toward an attack, on(event, fn) auto-unsubscribed on dispose,
//   sp {} free state for the special, pas {} free state for the passive.
//   windT / windMax: special wind-up (anticipation pose) before def.special.cast runs.
import { G } from '../core/game.js';
import { Stats } from '../core/stats.js';
import { CHARACTERS } from '../content/characters.js';
import { damp, clamp, angleDiff } from '../core/math.js';
import { VFX } from '../content/models/characters/vfx.js';

const WINDUP = 0.2; // seconds of special anticipation
const DASH_TIME = 0.2, DASH_CD = 2.2, DASH_MULT = 3.2, DASH_IFRAMES = 0.32, HURT_IFRAMES = 0.5;

export function createPlayer(characterId) {
  const def = CHARACTERS[characterId] || CHARACTERS.rex;
  const stats = new Stats(def.stats);
  const model = def.build();
  G.scene.add(model.root);
  const subs = [];
  const baseR = def.r || 2;
  let yaw = 0, prevYaw = 0, blinkT = 0;
  const p = {
    def, character: def, stats, mesh: model.root, model,
    x: 0, z: 0, y: def.hover || 0, vx: 0, vz: 0, r: baseR, facingX: 1, facingZ: 0,
    hp: stats.maxHp, dead: false, invuln: 0, specialCd: 0, specialMax: def.special.cooldown,
    dashCd: 0, dashT: 0, dashInvuln: 0, dashDirX: 1, dashDirZ: 0,
    flying: !!def.flying, hitFlash: 0, flashExtra: 0, attackT: 0, specialT: 0, windT: 0, windMax: WINDUP,
    contactSlow: 1, forced: null, aimX: 1, aimZ: 0, aimT: 0, turn: 0, sinceHurt: 99, sp: {}, pas: {},
    get specialCharge() { return clamp(1 - Math.max(0, p.specialCd) / (p.specialMax || 1), 0, 1); },
    get dashCharge() { return clamp(1 - Math.max(0, p.dashCd) / DASH_CD, 0, 1); },
    specialReady() { return p.specialCd <= 0 && !p.dead; },
    on(name, fn) { subs.push(G.events.on(name, fn)); },
    // turn the body toward (dx, dz) for t seconds (weapons aiming away from the move direction)
    aimAt(dx, dz, t = 0.3) { const l = Math.hypot(dx, dz); if (l > 1e-4) { p.aimX = dx / l; p.aimZ = dz / l; p.aimT = Math.max(p.aimT, t); } },
    pose(kind, t) { if (kind === 'attack') p.attackT = Math.max(p.attackT, t); else p.specialT = Math.max(p.specialT, t); },
    deadTick(dt) { VFX.update(dt); }, // effects keep fading on the game-over screen
    isInvulnerable() { return p.invuln > 0 || p.dashInvuln > 0 || !!(p.forced && p.forced.invuln); },

    update(dt) {
      if (p.dead) return;
      const mv = G.input.move;
      const mvl = Math.hypot(mv.x, mv.z);
      const sp = (def.speed || 9) * stats.moveSpeed;
      // timers
      p.invuln = Math.max(0, p.invuln - dt);
      p.dashInvuln = Math.max(0, p.dashInvuln - dt);
      p.dashCd = Math.max(0, p.dashCd - dt);
      p.hitFlash = Math.max(0, p.hitFlash - dt * 4);
      p.attackT = Math.max(0, p.attackT - dt);
      p.specialT = Math.max(0, p.specialT - dt);
      p.specialCd -= dt;
      p.sinceHurt += dt;

      // dash
      if (G.input.pressed('dash') && p.dashCd <= 0 && !p.forced) {
        let dx = mvl > 0.1 ? mv.x / mvl : p.facingX, dz = mvl > 0.1 ? mv.z / mvl : p.facingZ;
        p.dashDirX = dx; p.dashDirZ = dz;
        p.dashT = DASH_TIME; p.dashCd = DASH_CD * Math.max(0.5, stats.cooldown); p.dashInvuln = DASH_IFRAMES;
        p.vx = dx * sp * DASH_MULT; p.vz = dz * sp * DASH_MULT;
        G.fx?.dust?.(p.x, p.z, p.r * 1.2);
        VFX.ring(p.x, p.z, p.r * 0.6, p.r * 2.4, def.color || 0xffffff, 0.3);
        G.audio?.sfx?.('dash');
        def.onDash?.(p);
        model.c?.squash?.(0.3);
      }

      // movement
      if (p.forced) {
        const f = p.forced;
        p.vx = f.vx; p.vz = f.vz; f.t -= dt;
        if (f.t <= 0) { p.forced = null; f.onEnd?.(p); }
      } else if (p.dashT > 0) {
        p.dashT -= dt;
        p.vx = p.dashDirX * sp * DASH_MULT; p.vz = p.dashDirZ * sp * DASH_MULT;
        if (G.frame % 2 === 0) VFX.puff(p.x - p.dashDirX * p.r, 1 + p.y, p.z - p.dashDirZ * p.r, 0, 1, 0, p.r * 0.5, def.color || 0xffffff, 0.35, 1.5);
        if (p.dashT <= 0) { p.vx *= 0.45; p.vz *= 0.45; }
      } else {
        const wk = p.windT > 0 ? 0.3 : 1; // planted while winding up a special
        const tx = mv.x * sp * p.contactSlow * wk, tz = mv.z * sp * p.contactSlow * wk;
        // quick to accelerate, a touch quicker to stop: weighty but responsive
        const rate = mvl > 0.1 ? 11 : 13;
        p.vx = damp(p.vx, tx, rate, dt); p.vz = damp(p.vz, tz, rate, dt);
      }
      p.x += p.vx * dt; p.z += p.vz * dt;

      // buildings
      const ghost = p.forced && p.forced.ghost;
      if (!p.flying && !ghost && G.city) {
        let slow = 1;
        if (typeof G.city.playerContact === 'function') {
          const r = G.city.playerContact(p, dt);
          if (typeof r === 'number' && isFinite(r)) slow = clamp(r, 0.15, 1);
        }
        p.contactSlow = damp(p.contactSlow, slow, slow < p.contactSlow ? 30 : 6, dt);
        if (typeof G.city.resolveCircle === 'function') G.city.resolveCircle(p, p.r * 0.85);
      } else p.contactSlow = 1;

      // flying altitude: rise over rooftops
      if (p.flying) {
        let roof = 0;
        const near = G.city?.buildingsNear?.(p.x, p.z, p.r + 2);
        if (near && near.length) for (const b of near) { const h = b.h ?? b.height ?? 0; if (h > roof) roof = h; }
        p.y = damp(p.y, (def.hover || 4) + roof * 1.02, 4, dt);
      }

      // facing
      if (p.forced) {
        const l = Math.hypot(p.vx, p.vz); if (l > 0.1) { p.facingX = p.vx / l; p.facingZ = p.vz / l; }
      } else if (mvl > 0.1) { p.facingX = mv.x / mvl; p.facingZ = mv.z / mvl; }
      p.aimT = Math.max(0, p.aimT - dt);
      const want = p.aimT > 0 && !p.forced ? -Math.atan2(p.aimZ, p.aimX) : -Math.atan2(p.facingZ, p.facingX);
      yaw += angleDiff(yaw, want) * (1 - Math.exp(-14 * dt));
      p.turn = damp(p.turn, clamp(angleDiff(prevYaw, yaw) / Math.max(dt, 1e-4) * 0.15, -1, 1), 6, dt);
      prevYaw = yaw;

      // special: a short wind-up pose (anticipation), then the cast
      if (G.input.pressed('special') && p.specialReady() && !(p.windT > 0)) {
        p.specialMax = def.special.cooldown * stats.cooldown;
        p.specialCd = p.specialMax;
        p.windMax = p.windT = def.special.windup ?? WINDUP;
        G.cam?.shake?.(0.05);
      }
      if (p.windT > 0) {
        p.windT -= dt;
        if (p.windT <= 0) { p.windT = 0; def.special.cast(p); G.events.emit('special'); }
      }
      def.special.update?.(p, dt);
      def.passive?.update?.(p, dt);
      if (stats.regen > 0) p.heal(stats.regen * dt, true);
      if (p.hp > stats.maxHp) p.hp = stats.maxHp;

      // body
      p.r = baseR * stats.size;
      p.mesh.position.set(p.x, 0, p.z);
      p.mesh.rotation.y = yaw;
      p.mesh.scale.setScalar(stats.size);
      VFX.update(dt);
      model.animate(dt, p);
      // i-frame blink after being hurt (not during dashes)
      if (p.invuln > 0) { blinkT += dt; p.mesh.visible = (blinkT * 14 | 0) % 2 === 0; }
      else { blinkT = 0; p.mesh.visible = true; }
    },

    hurt(amount, source) {
      if (p.dead || p.isInvulnerable() || !(amount > 0)) return;
      if (G.rng.next() < stats.dodge) {
        G.fx?.text?.(p.x, 7 + p.y, p.z, 'DODGE', 0x9fe0ff);
        p.invuln = Math.max(p.invuln, 0.15);
        return;
      }
      let dmg = amount * 15 / (15 + Math.max(0, stats.armor));
      if (def.passive?.onHurt) { const d = def.passive.onHurt(p, dmg, source); if (typeof d === 'number') dmg = d; }
      if (!(dmg > 0)) { p.invuln = Math.max(p.invuln, 0.2); return; }
      p.hp -= dmg; p.invuln = HURT_IFRAMES; p.hitFlash = 1; p.sinceHurt = 0;
      G.cam?.shake?.(Math.min(0.35, 0.08 + dmg * 0.012)); // shake but never hitstop on hurt
      if (source && source.x !== undefined) { const dx = p.x - source.x, dz = p.z - source.z, l = Math.hypot(dx, dz) || 1; G.cam?.punch?.(dx / l, dz / l, 0.4); }
      G.events.emit('playerHit', dmg, source);
      if (p.hp <= 0) {
        if (stats.revival >= 1) {
          stats.stack('revive', { revival: -1 });
          p.hp = stats.maxHp * 0.5; p.invuln = 3;
          G.fx?.text?.(p.x, 8, p.z, 'REVIVED!', 0xffe060);
          VFX.ring(p.x, p.z, 1, 16, 0xffe060, 0.8);
          VFX.burst(p.x, 4, p.z, 30, 0xffe060, 10, 0.6, 0.8, 0.8);
          G.fx?.nuke?.(p.x, p.z);
          G.events.emit('playerHeal', p.hp);
          return;
        }
        p.hp = 0; p.dead = true; p.mesh.visible = true; p.forced = null; p.windT = 0;
        G.events.emit('playerDied');
      }
    },
    heal(n, quiet) {
      if (p.dead || !(n > 0)) return;
      const before = p.hp;
      p.hp = Math.min(stats.maxHp, p.hp + n);
      if (!quiet && p.hp > before) G.events.emit('playerHeal', p.hp - before);
    },
    dispose() {
      for (const off of subs) off();
      subs.length = 0;
      def.special.end?.(p);
      def.passive?.end?.(p);
      VFX.clear();
      G.scene.remove(p.mesh);
      model.dispose?.();
      // materials are per-player and get garbage collected with the model
    },
  };
  G.player = p;
  def.passive?.init?.(p);
  return p;
}
