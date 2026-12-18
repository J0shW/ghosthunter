// Enemy types. OWNER: enemies & bosses agent (placeholder for now).
import * as THREE from 'three';
import { registerEnemy } from '../entities/enemies.js';
registerEnemy({
  id: 'soldier', hp: 8, speed: 4, r: 0.7, xp: 1, damage: 4, capacity: 400,
  parts: [
    { geo: new THREE.BoxGeometry(0.7, 1.1, 0.5), color: 0x4f6b3a, pos: [0, 0.9, 0] },
    { geo: new THREE.SphereGeometry(0.32, 6, 4), color: 0x3a5228, pos: [0, 1.7, 0] },
  ],
});
