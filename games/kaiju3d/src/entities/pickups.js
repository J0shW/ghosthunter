// Things on the ground the player collects: XP gems, biomass (currency),
// food (heal), magnet (pull every gem), chests (from bosses/elites).
//
// G.pickups.drop(kind, x, z, value, opts)
//   kind: 'xp' | 'gold' | 'heal' | 'magnet' | 'chest' | 'bomb'
// Emits 'chestDropped' (pickup) when a crate appears (UI points an arrow at it).
// G.pickups.dropXp(x, z, total)  splits into gem sizes

import * as THREE from 'three';
import { G } from '../core/game.js';
import { InstancedModel } from '../core/instancing.js';
import { spawnCrate, updateCrate, removeCrate, CRATE_FALL } from './crate.js';

const KINDS = {
  // XP gems are big, unlit-bright and spin so they read at a glance (players missed the small ones)
  xp1: { parts: [{ geo: new THREE.OctahedronGeometry(0.6, 0), color: 0x7dffa0, emissive: 0x40ff70, scale: [1, 1.5, 1] }], cap: 600 },
  xp2: { parts: [{ geo: new THREE.OctahedronGeometry(0.85, 0), color: 0x8fe4ff, emissive: 0x30b0ff, scale: [1, 1.5, 1] }], cap: 300 },
  xp3: { parts: [{ geo: new THREE.OctahedronGeometry(1.15, 0), color: 0xff9cff, emissive: 0xff40ff, scale: [1, 1.5, 1] }], cap: 150 },
  gold: { parts: [{ geo: new THREE.CylinderGeometry(0.35, 0.35, 0.12, 8), color: 0xffd040, emissive: 0x806000, rot: [Math.PI / 2, 0, 0] }], cap: 200 },
  heal: { parts: [{ geo: new THREE.SphereGeometry(0.5, 8, 6), color: 0xff5060, emissive: 0x801020 }, { geo: new THREE.CylinderGeometry(0.12, 0.12, 0.8, 5), color: 0xfff0e0, pos: [0.4, 0, 0], rot: [0, 0, Math.PI / 2] }], cap: 40 },
  magnet: { parts: [{ geo: new THREE.TorusGeometry(0.5, 0.18, 6, 10, Math.PI), color: 0xff3030, emissive: 0x801010 }], cap: 10 },
  // supply crates are their own meshes (entities/crate.js): parachute, beacon, beam
  bomb: { parts: [{ geo: new THREE.SphereGeometry(0.55, 8, 6), color: 0x303030 }, { geo: new THREE.CylinderGeometry(0.08, 0.08, 0.4, 4), color: 0xffa040, emissive: 0xff6000, pos: [0, 0.6, 0] }], cap: 10 },
};

export function createPickups() {
  const list = [];
  const models = {};
  const model = (k) => models[k] || (models[k] = new InstancedModel(G.scene, KINDS[k].parts, KINDS[k].cap));

  const pickups = {
    list,
    drop(kind, x, z, value = 1, opts = {}) {
      const look = kind === 'xp' ? (value >= 25 ? 'xp3' : value >= 5 ? 'xp2' : 'xp1') : kind;
      if (kind === 'chest') {
        const p = { kind, look, x, z, y: 0, vx: 0, vz: 0, vy: 0, value, idx: -1, t: 0, pull: false, opts, vis: spawnCrate(x, z) };
        list.push(p);
        G.events.emit('chestDropped', p);
        return p;
      }
      const m = model(look);
      if (kind === 'xp' && list.length > 450) { // merge into a nearby gem instead of spawning
        const g = list.find((p) => p.kind === 'xp' && Math.abs(p.x - x) < 12 && Math.abs(p.z - z) < 12);
        if (g) { g.value += value; return g; }
      }
      const idx = m.alloc();
      if (idx < 0) return null;
      const a = Math.random() * Math.PI * 2, s = opts.burst ?? (kind === 'xp' ? 4 : 2);
      const p = { kind, look, x, z, y: 0.6, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: kind === 'chest' ? 0 : 6, value, idx, t: 0, pull: false, opts };
      list.push(p);
      return p;
    },
    dropXp(x, z, total) {
      total = Math.max(1, Math.round(total));
      while (total > 0) {
        const v = total >= 25 ? 25 : total >= 5 ? 5 : 1;
        pickups.drop('xp', x, z, v); total -= v;
      }
    },
    magnetAll() { for (const p of list) if (p.kind === 'xp' || p.kind === 'gold') p.pull = true; },
    update(dt) {
      const pl = G.player;
      const range = 7 * (pl?.stats.pickup ?? 1);
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.t += dt;
        if (p.kind === 'chest') {
          updateCrate(p.vis, p.x, p.z, dt);
          if (pl && !pl.dead && p.t > CRATE_FALL && Math.hypot(pl.x - p.x, pl.z - p.z) < pl.r + 1.6) { collect(p); removeCrate(p.vis); list.splice(i, 1); }
          continue;
        }
        // pop out, fall, settle
        if (p.y > 0.6 || p.vy > 0) { p.vy -= 30 * dt; p.y = Math.max(0.6, p.y + p.vy * dt); if (p.y === 0.6) p.vy = 0; }
        if (pl && !pl.dead && p.t > 0.35) {
          const dx = pl.x - p.x, dz = pl.z - p.z, d = Math.hypot(dx, dz);
          if (!p.pull && d < range && p.kind !== 'chest') p.pull = true;
          if (p.pull) {
            const acc = 60 + p.t * 20;
            p.vx += (dx / (d || 1)) * acc * dt; p.vz += (dz / (d || 1)) * acc * dt;
          }
          if (d < pl.r + 0.8) { collect(p); model(p.look).free(p.idx); list.splice(i, 1); continue; }
        }
        const fr = Math.exp(-(p.pull ? 3 : 6) * dt); p.vx *= fr; p.vz *= fr;
        p.x += p.vx * dt; p.z += p.vz * dt;
        const bob = Math.sin(p.t * 4 + i) * 0.15;
        model(p.look).set(p.idx, p.x, p.y + bob + 0.6, p.z, p.t * 3, 1);
        if (p.t > 90 && p.kind === 'xp' && !p.pull) { model(p.look).free(p.idx); list.splice(i, 1); }
      }
      for (const k in models) models[k].commit();
    },
    clear() { for (const p of list) { if (p.kind === 'chest') removeCrate(p.vis); else model(p.look).free(p.idx); } list.length = 0; for (const k in models) models[k].commit(); },
  };

  function collect(p) {
    const pl = G.player;
    if (p.kind === 'xp') { G.progression.addXp(p.value); G.fx?.spark?.(p.x, 1.5, p.z, 2, p.look === 'xp3' ? 0xff60ff : p.look === 'xp2' ? 0x60c0ff : 0x60ff90); }
    else if (p.kind === 'gold') { G.run.gold += Math.round(p.value * pl.stats.greed); }
    else if (p.kind === 'heal') pl.heal(p.value || 20);
    else if (p.kind === 'magnet') pickups.magnetAll();
    else if (p.kind === 'chest') G.progression.openChest(p);
    else if (p.kind === 'bomb') G.fx?.nuke?.(pl.x, pl.z);
    G.events.emit('pickup', p);
  }

  G.pickups = pickups;
  return pickups;
}
