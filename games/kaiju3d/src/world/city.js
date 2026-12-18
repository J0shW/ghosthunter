// The city. OWNER: city & fx agent (placeholder for now: flat ground, no buildings).
// Interface used elsewhere:
//   update(dt)                         stream chunks around the player, animate falls
//   resolveCircle(ent, r)              push a ground entity out of standing buildings
//   playerContact(p, dt)               player crashing into buildings (returns slow factor 0..1)
//   blocksShot(x, z, y)                true if a standing building occupies this point (cover)
//   damageCircle(x, z, r, dmg, ox, oz) damage buildings in a circle (ox,oz = blow origin)
//   damageSegment(ax, az, bx, bz, w, dmg)
//   buildingsNear(x, z, r) -> []       standing buildings
//   reset(seed)
import * as THREE from 'three';
import { G } from '../core/game.js';
export function createCity() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshLambertMaterial({ color: 0x1c2238 }));
  ground.rotation.x = -Math.PI / 2;
  G.scene.add(ground);
  const grid = new THREE.GridHelper(2000, 200, 0x2a3355, 0x2a3355);
  grid.position.y = 0.01; G.scene.add(grid);
  const city = {
    update() {}, resolveCircle() {}, playerContact() { return 1; }, blocksShot() { return false; },
    damageCircle() {}, damageSegment() {}, buildingsNear() { return []; }, reset() {},
  };
  G.city = city;
  return city;
}
