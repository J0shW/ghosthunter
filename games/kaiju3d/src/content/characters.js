// Playable characters. OWNER: characters agent (placeholder content for now).
// def: { id, name, title, desc, color, unlock: { text, check(save) },
//        stats: { ...STAT_DEFS base overrides }, weapon: startingWeaponId,
//        special: { name, desc, cooldown, cast(player) },
//        passive: { name, desc, init(player) },  // event hooks etc
//        r: body radius, speed: base units/s,
//        build() -> { root: THREE.Object3D, animate(dt, player) } }
import * as THREE from 'three';
export const CHARACTERS = {};
export function registerCharacter(def) { CHARACTERS[def.id] = def; return def; }

registerCharacter({
  id: 'rex', name: 'REX', title: 'The Atomic Lizard', desc: 'Placeholder.', color: 0xff9a30,
  stats: { maxHp: 120 }, weapon: 'claw', r: 2, speed: 9,
  special: { name: 'Roar', desc: 'Stun and knock back everything nearby.', cooldown: 12, cast() {} },
  passive: { name: 'Thick Scales', desc: '', init() {} },
  build() {
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.4, 2.4, 4, 8), new THREE.MeshLambertMaterial({ color: 0xff9a30, flatShading: true }));
    body.position.y = 2.6; root.add(body);
    return { root, animate() {} };
  },
});
