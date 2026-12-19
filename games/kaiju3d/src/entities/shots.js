// Projectiles for both sides. Rendered with instanced models per look.
//
// G.shots.fire({
//   team: 'player' | 'enemy',
//   x, z, y = 2,                 // start (y is visual height)
//   vx, vz,                      // velocity (units/s)
//   r = 0.5,                     // hit radius
//   damage = 1,
//   life = 3,                    // seconds
//   look = 'bullet',             // registered look name (see registerLook)
//   scale = 1,
//   pierce = 0,                  // player shots: extra enemies to pass through
//   blocked = (team != player),  // stopped by standing buildings (ground fire)
//   homing = 0,                  // turn rate (rad/s) toward nearest target
//   gravity = 0, vy = 0,         // lobbed shots: land when y <= 0
//   explode: { r, damage },      // area damage where it ends
//   weapon: id,                  // player shots: for damage stats
//   onHit(shot, target), onEnd(shot)   // optional hooks
//   knock = 1,
// })

import * as THREE from 'three';
import { G } from '../core/game.js';
import { InstancedModel } from '../core/instancing.js';
import { hitEnemy, hitCircle, hurtPlayer } from '../core/combat.js';
import { yawOf } from '../core/math.js';

const LOOKS = {};
// parts: same format as InstancedModel. Shots face +X.
export function registerLook(name, parts, capacity = 300) { LOOKS[name] = { parts, capacity, model: null }; }

registerLook('bullet', [{ geo: new THREE.BoxGeometry(0.9, 0.25, 0.25), color: 0xffe27a, emissive: 0xffc040 }], 400);
registerLook('shell', [{ geo: new THREE.SphereGeometry(0.45, 6, 4), color: 0xff6040, emissive: 0xff3010 }], 120);
registerLook('missile', [
  { geo: new THREE.CylinderGeometry(0.18, 0.18, 1.2, 6), color: 0xdddddd, rot: [0, 0, Math.PI / 2] },
  { geo: new THREE.ConeGeometry(0.22, 0.4, 6), color: 0xff4030, emissive: 0x802010, pos: [0.75, 0, 0], rot: [0, 0, -Math.PI / 2] },
], 150);
registerLook('orb', [{ geo: new THREE.IcosahedronGeometry(0.5, 0), color: 0x7fe0ff, emissive: 0x40c0ff }], 300);
registerLook('fire', [{ geo: new THREE.IcosahedronGeometry(0.6, 0), color: 0xffa030, emissive: 0xff6010 }], 400);
registerLook('rock', [{ geo: new THREE.DodecahedronGeometry(0.8, 0), color: 0x8a8a8a }], 100);

export function createShots() {
  const list = [];
  const shots = {
    list,
    fire(o) {
      const look = LOOKS[o.look || 'bullet'] || LOOKS.bullet;
      if (!look.model) look.model = new InstancedModel(G.scene, look.parts, look.capacity);
      const s = {
        team: 'enemy', y: 2, vy: 0, r: 0.5, damage: 1, life: 3, scale: 1, pierce: 0, blocked: true,
        homing: 0, gravity: 0, knock: 1, ...o, lookObj: look, hit: null, dead: false, age: 0,
      };
      s.idx = look.model.alloc();
      if (s.idx < 0) return null;
      if (o.blocked === undefined) s.blocked = s.team !== 'player'; // kaiju shots fly over buildings; army fire uses them as cover
      if (s.team === 'player') s.hit = new Set();
      list.push(s);
      return s;
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i];
        s.age += dt; s.life -= dt;
        if (s.homing) steer(s, dt);
        s.x += s.vx * dt; s.z += s.vz * dt;
        if (s.gravity) { s.vy -= s.gravity * dt; s.y += s.vy * dt; }
        let end = s.life <= 0 || (s.gravity && s.y <= 0);
        if (!end && s.blocked && G.city && G.city.blocksShot(s.x, s.z, s.y)) end = true;
        if (!end) end = s.team === 'enemy' ? hitPlayer(s) : hitEnemies(s);
        if (end || s.dead) { finish(s); list.splice(i, 1); continue; }
        s.lookObj.model.set(s.idx, s.x, s.y, s.z, yawOf(s.vx, s.vz), s.scale);
      }
      for (const k in LOOKS) LOOKS[k].model?.commit();
    },
    clear() { for (const s of list) s.lookObj.model.free(s.idx); list.length = 0; },
  };

  function steer(s, dt) {
    const target = s.team === 'enemy' ? G.player : G.enemies.nearest(s.x, s.z, 30);
    if (!target) return;
    const sp = Math.hypot(s.vx, s.vz);
    const want = Math.atan2(target.z - s.z, target.x - s.x);
    let cur = Math.atan2(s.vz, s.vx);
    let d = want - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    cur += Math.max(-s.homing * dt, Math.min(s.homing * dt, d));
    s.vx = Math.cos(cur) * sp; s.vz = Math.sin(cur) * sp;
  }
  function hitPlayer(s) {
    const p = G.player;
    if (!p || p.dead) return false;
    if (s.gravity && s.y > 1.5) return false; // lobbed shots only hit where they land
    const dx = p.x - s.x, dz = p.z - s.z, rr = p.r + s.r;
    if (dx * dx + dz * dz > rr * rr) return false;
    if (!s.explode) hurtPlayer(s.damage, s);
    s.onHit?.(s, p);
    return true;
  }
  function hitEnemies(s) {
    if (s.gravity && s.y > 2) return false;
    let done = false;
    G.enemies.hash.query(s.x, s.z, s.r + 4, (e) => {
      if (e.dead || s.hit.has(e)) return;
      const dx = e.x - s.x, dz = e.z - s.z, rr = e.r + s.r;
      if (dx * dx + dz * dz > rr * rr) return;
      s.hit.add(e);
      if (!s.explode) hitEnemy(e, s.damage, { weapon: s.weapon, ox: s.x - s.vx, oz: s.z - s.vz, knock: s.knock, status: s.status });
      s.onHit?.(s, e);
      if (s.pierce-- <= 0) { done = true; return true; }
    });
    return done;
  }
  function finish(s) {
    s.lookObj.model.free(s.idx);
    if (s.explode) {
      const ex = s.explode;
      if (s.team === 'player') hitCircle(s.x, s.z, ex.r, ex.damage, { weapon: s.weapon, knock: s.knock, status: s.status });
      else {
        const p = G.player;
        if (p && Math.hypot(p.x - s.x, p.z - s.z) < ex.r + p.r) hurtPlayer(ex.damage, s);
        if (ex.structures !== false) G.city?.damageCircle(s.x, s.z, ex.r * 0.7, ex.damage, s.x - s.vx, s.z - s.vz);
      }
      G.fx?.explode(s.x, s.z, ex.r, s.team);
    } else if (s.life > 0) G.fx?.spark(s.x, s.y, s.z, 4, s.team === 'enemy' ? 0xffd080 : 0xffffff);
    s.onEnd?.(s);
  }
  G.shots = shots;
  return shots;
}
