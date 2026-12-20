// The enemy system: spawning, movement, statuses, damage, death and drawing.
// Enemy *types* live in content/enemies.js and content/bosses.js and are
// registered with registerEnemy(def). This file is the generic machinery.
//
// def fields (all optional except id):
//   id, name, hp, speed, r (radius), xp (gem value), damage (contact dmg/hit),
//   air (flies: ignores buildings, not hit by ground-only attacks), height (y),
//   mass (knockback resistance, 1 normal, 10 boss), armor (0..1 damage reduction),
//   parts: [...] InstancedModel parts (cheap, for common units), capacity,
//   build(e) -> THREE.Object3D   (custom mesh for bosses/rare units; e.mesh)
//   animate(e, dt)               custom mesh animation
//   init(e), think(e, dt)        AI: set e.wantX/e.wantZ (desired move dir, length 0..1)
//                                  and do attacks. Default: chase the player.
//   onDeath(e), onHit(e, amount, info)
//   boss: true for mini bosses / final boss (shows boss bar; G.enemies.bosses)
//   contactCooldown (s), score
//
// Entity fields: x, z, y, vx, vz, r, hp, maxHp, def, dead, air, t (age),
//   kx, kz (knockback velocity), status {burn, slow, stun, freeze, mark},
//   flash, elite, yaw, wantX, wantZ, speedMul, data (free per-type state)

import * as THREE from 'three';
import { G } from '../core/game.js';
import { SpatialHash } from '../core/spatial.js';
import { InstancedModel } from '../core/instancing.js';
import { enemyOutlinePart, ELITE_OUTLINE } from '../engine/outline.js';
import { yawOf, damp, segDist } from '../core/math.js';
import { hurtPlayer } from '../core/combat.js';

export const ENEMY_DEFS = {};
export function registerEnemy(def) {
  ENEMY_DEFS[def.id] = {
    name: def.id, hp: 10, speed: 3, r: 0.8, xp: 1, damage: 5, air: false, height: 0, mass: 1,
    armor: 0, capacity: 200, contactCooldown: 0.6, scale: 1, score: 10, ...def,
  };
  return ENEMY_DEFS[def.id];
}

export function createEnemies() {
  const list = [];
  const hash = new SpatialHash(6);
  const models = {}; // id -> InstancedModel
  const bosses = [];

  const enemies = {
    list, hash, bosses,
    spawn(id, x, z, opts = {}) {
      const def = ENEMY_DEFS[id];
      if (!def) { console.warn('no enemy', id); return null; }
      const hpMul = (opts.hpMul || 1) * (G.director?.hpScale?.() || 1) * (opts.elite ? 3.5 : 1);
      const e = {
        def, id, x, z, y: def.height, vx: 0, vz: 0, kx: 0, kz: 0,
        r: def.r * (opts.elite ? 1.3 : 1) * (opts.scale || 1), scale: def.scale * (opts.elite ? 1.3 : 1) * (opts.scale || 1),
        hp: def.hp * hpMul, maxHp: def.hp * hpMul, air: def.air, dead: false, t: 0,
        status: { burn: 0, burnDps: 0, slow: 0, slowT: 0, stun: 0, freeze: 0, mark: 0 },
        flash: 0, elite: !!opts.elite, yaw: 0, wantX: 0, wantZ: 0, speedMul: 1, contactT: 0,
        xp: def.xp * (opts.elite ? 5 : 1), data: {}, idx: -1, mesh: null, boss: !!def.boss,
      };
      if (def.build) {
        e.mesh = def.build(e);
        G.scene.add(e.mesh);
      } else if (def.parts) {
        if (!models[id]) models[id] = new InstancedModel(G.scene, [...def.parts, ...(def.outline === false ? [] : [enemyOutlinePart(def.parts)])], def.capacity);
        e.idx = models[id].alloc();
        if (e.idx < 0) return null; // pool full: skip
        if (opts.elite) { models[id].tint(e.idx, 0xff8080); models[id].outline(e.idx, ELITE_OUTLINE); }
      }
      def.init?.(e, opts);
      list.push(e);
      if (e.boss) { bosses.push(e); G.events.emit('bossSpawned', e); }
      return e;
    },

    // amount is final (after might/crit). info: { crit, kx, kz, ox, oz, knock, status, weapon }
    damage(e, amount, info = {}) {
      if (e.dead) return;
      e.hp -= amount;
      e.flash = 1;
      // knockback away from the hit origin
      const k = (info.knock ?? 1) * (G.player?.stats.knockback ?? 1) / e.def.mass;
      if (k > 0) {
        let dx = info.kx, dz = info.kz;
        if (dx === undefined) { dx = e.x - (info.ox ?? G.player.x); dz = e.z - (info.oz ?? G.player.z); }
        const l = Math.hypot(dx, dz) || 1;
        e.kx += (dx / l) * 9 * k; e.kz += (dz / l) * 9 * k;
      }
      const s = info.status;
      if (s) {
        if (s.burn) { e.status.burn = Math.max(e.status.burn, s.burnTime || 3); e.status.burnDps = Math.max(e.status.burnDps, s.burn); }
        if (s.slow) { e.status.slow = Math.max(e.status.slow, s.slow); e.status.slowT = Math.max(e.status.slowT, s.slowTime || 2); }
        if (s.stun && !e.boss) e.status.stun = Math.max(e.status.stun, s.stun);
        if (s.freeze && !e.boss) e.status.freeze = Math.max(e.status.freeze, s.freeze);
        if (s.mark) e.status.mark = Math.max(e.status.mark, s.mark);
      }
      e.def.onHit?.(e, amount, info);
      G.events.emit('enemyHit', e, amount, info);
      if (e.hp <= 0) enemies.kill(e, info);
    },

    kill(e, info = {}) {
      if (e.dead) return;
      e.dead = true;
      e.def.onDeath?.(e, info);
      G.events.emit('enemyKilled', e, info);
      if (e.boss) G.events.emit('bossKilled', e);
    },

    remove(e) { // silently (despawn)
      e.dead = true; e.silent = true;
    },

    within(x, z, r) { return hash.within(x, z, r); },
    nearest(x, z, r, filter) { return hash.nearest(x, z, r, (e) => !e.dead && (!filter || filter(e))); },
    alongSegment(ax, az, bx, bz, w) {
      const out = [];
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, half = Math.hypot(bx - ax, bz - az) / 2;
      hash.query(mx, mz, half + w + 4, (e) => { if (!e.dead && segDist(e.x, e.z, ax, az, bx, bz) < w + e.r) out.push(e); });
      return out;
    },

    update(dt) {
      const p = G.player;
      hash.clear();
      for (const e of list) if (!e.dead) hash.insert(e);
      for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i];
        if (e.dead) { removeAt(i); continue; }
        e.t += dt;
        const st = e.status;
        // statuses
        if (st.burn > 0) { st.burn -= dt; e.hp -= st.burnDps * dt; if (e.hp <= 0) { enemies.kill(e, { burn: true }); continue; } }
        if (st.slowT > 0) { st.slowT -= dt; if (st.slowT <= 0) st.slow = 0; }
        if (st.mark > 0) st.mark -= dt;
        const frozen = st.freeze > 0 || st.stun > 0;
        if (st.freeze > 0) st.freeze -= dt;
        if (st.stun > 0) st.stun -= dt;
        // AI: think sets wantX/wantZ (and attacks)
        e.wantX = 0; e.wantZ = 0;
        if (!frozen) {
          if (e.def.think) e.def.think(e, dt);
          else if (p) { const dx = p.x - e.x, dz = p.z - e.z, l = Math.hypot(dx, dz) || 1; e.wantX = dx / l; e.wantZ = dz / l; }
        }
        const sp = e.def.speed * e.speedMul * (1 - st.slow) * (frozen ? 0 : 1);
        e.vx = damp(e.vx, e.wantX * sp, 8, dt);
        e.vz = damp(e.vz, e.wantZ * sp, 8, dt);
        // separation: nudge away from close neighbours (cheap, a few per frame)
        if (!e.boss && ((i + (G.frame | 0)) & 3) === 0) {
          hash.query(e.x, e.z, e.r * 2, (o) => {
            if (o === e || o.dead || o.air !== e.air) return;
            const dx = e.x - o.x, dz = e.z - o.z, d2 = dx * dx + dz * dz, rr = e.r + o.r;
            if (d2 < rr * rr && d2 > 1e-4) { const d = Math.sqrt(d2), push = (rr - d) * 2; e.kx += (dx / d) * push; e.kz += (dz / d) * push; }
          });
        }
        e.x += (e.vx + e.kx) * dt; e.z += (e.vz + e.kz) * dt;
        const kd = Math.exp(-7 * dt); e.kx *= kd; e.kz *= kd;
        if (!e.air && G.city) G.city.resolveCircle(e, e.r);
        if (Math.hypot(e.vx, e.vz) > 0.2) e.yaw = yawOf(e.vx, e.vz);
        if (e.data.faceX !== undefined) e.yaw = yawOf(e.data.faceX, e.data.faceZ);
        // contact damage
        e.contactT -= dt;
        if (p && !p.dead && e.def.damage > 0 && e.contactT <= 0 && (!e.air || e.def.contactAir)) {
          const dx = p.x - e.x, dz = p.z - e.z, rr = p.r + e.r;
          if (dx * dx + dz * dz < rr * rr) {
            e.contactT = e.def.contactCooldown;
            hurtPlayer(e.def.damage * (e.elite ? 1.5 : 1), e);
            if (G.player.stats.thorns > 0) enemies.damage(e, G.player.stats.thorns * G.player.stats.might, { knock: 0.5 });
          }
        }
        // despawn far stragglers (not bosses); director respawns pressure
        if (!e.boss && p) {
          const dx = e.x - p.x, dz = e.z - p.z;
          if (dx * dx + dz * dz > 110 * 110) { e.dead = true; e.silent = true; }
        }
        // draw
        e.flash = Math.max(0, e.flash - dt * 8);
        if (e.mesh) {
          e.mesh.position.set(e.x, e.y, e.z);
          e.mesh.rotation.y = e.yaw;
          e.def.animate?.(e, dt);
          flashMesh(e);
        } else if (e.idx >= 0) {
          const m = models[e.id];
          const moving = Math.hypot(e.vx, e.vz) > 0.3;
          const bob = moving ? Math.abs(Math.sin(e.t * 12 + i)) * 0.25 : 0;
          m.set(e.idx, e.x, e.y + (e.air ? Math.sin(e.t * 2 + i) * 0.3 : 0), e.z, e.yaw, e.scale, bob, frozen ? 0 : 0);
          if (e.flash > 0 || e._wasFlash) { m.flash(e.idx, e.flash > 0 ? 1 : 0); e._wasFlash = e.flash > 0; }
        }
      }
      for (const k in models) models[k].commit();
    },

    clear() {
      for (const e of list) { try { e.def.dispose?.(e); } catch (err) { console.warn(err); } if (e.mesh) G.scene.remove(e.mesh); else if (e.idx >= 0) models[e.id].free(e.idx); }
      list.length = 0; bosses.length = 0; hash.clear();
      for (const k in models) models[k].commit();
    },
    count() { return list.length; },
  };

  function removeAt(i) {
    const e = list[i];
    if (e.mesh) { G.scene.remove(e.mesh); e.def.dispose?.(e); }
    else if (e.idx >= 0) models[e.id].free(e.idx);
    list.splice(i, 1);
    const b = bosses.indexOf(e); if (b >= 0) bosses.splice(b, 1);
  }

  // custom meshes flash by toggling emissive on their materials
  function flashMesh(e) {
    const on = e.flash > 0.5;
    if (on === e._meshFlash) return;
    e._meshFlash = on;
    e.mesh.traverse((o) => {
      if (!o.material || !o.material.emissive) return;
      if (o.userData.baseEmissive === undefined) o.userData.baseEmissive = o.material.emissive.getHex();
      o.material.emissive.setHex(on ? 0xffffff : o.userData.baseEmissive);
    });
  }

  G.enemies = enemies;
  return enemies;
}
