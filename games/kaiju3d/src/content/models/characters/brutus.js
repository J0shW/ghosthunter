// BRUTUS, the great ape: hulking shoulders, knuckle-walking, magma-cracked
// stone gauntlets and a glowing ember crest.
import * as THREE from 'three';
import { makeMats, mesh, pivot, finish, box, limb, cone, sph, dode, ico, sin, cos } from './kit.js';

export function buildBrutus() {
  const M = makeMats();
  const fur = M(0x8a5a44, 0x100604), furD = M(0x5a3a2e, 0x080302), skin = M(0xb89080), stone = M(0x8a8680);
  const ember = M(0xffa040, 0xff5a10), eye = M(0xffe0a0, 0xff3010), tooth = M(0xf0e8d8);
  const root = new THREE.Group();
  const body = pivot(root);

  const hips = pivot(body, -0.9, 2.9, 0);
  mesh(hips, dode(1.4), furD, null, null, [1.1, 0.9, 1.2]);
  const torso = pivot(hips, 0.3, 0.4, 0);
  torso.rotation.z = -0.75;
  mesh(torso, dode(2.0), fur, [0.2, 2.2, 0], null, [1.05, 1.15, 1.25]);
  mesh(torso, box(1.0, 2.2, 2.2), skin, [1.5, 1.9, 0], [0, 0, 0.1]); // chest
  // ember scars on the chest
  mesh(torso, box(0.15, 1.6, 0.18), ember, [2.02, 2.1, 0.5], [0.4, 0, 0.1]);
  mesh(torso, box(0.15, 1.3, 0.18), ember, [2.02, 1.8, -0.4], [-0.5, 0, 0.1]);
  // shoulder mass + crest
  mesh(torso, dode(1.3), fur, [0.1, 3.4, 1.5], null, [1, 0.9, 0.9]);
  mesh(torso, dode(1.3), fur, [0.1, 3.4, -1.5], null, [1, 0.9, 0.9]);
  const crest = [];
  for (let i = 0; i < 5; i++) crest.push(mesh(torso, cone(0.35, 1.1 - Math.abs(i - 2) * 0.15, 4), ember, [-0.9 + i * 0.25, 3.3 + i * 0.25, 0], [0, 0, 0.5 - i * 0.2]));
  // head, slung low and forward
  const head = pivot(torso, 1.4, 3.9, 0);
  head.rotation.z = 0.7;
  mesh(head, dode(0.85), furD, [0.2, 0, 0], null, [1, 0.95, 1.05]);
  mesh(head, box(0.9, 0.75, 1.2), skin, [0.85, -0.2, 0]); // muzzle
  mesh(head, box(0.45, 0.32, 1.6), furD, [0.6, 0.45, 0]); // brow
  mesh(head, box(0.15, 0.16, 0.24), eye, [0.85, 0.22, 0.35]);
  mesh(head, box(0.15, 0.16, 0.24), eye, [0.85, 0.22, -0.35]);
  const jaw = pivot(head, 0.6, -0.5, 0);
  mesh(jaw, box(0.8, 0.3, 1.0), skin, [0.3, -0.1, 0]);
  mesh(jaw, cone(0.09, 0.35, 3), tooth, [0.6, 0.05, 0.35]);
  mesh(jaw, cone(0.09, 0.35, 3), tooth, [0.6, 0.05, -0.35]);

  // giant arms with stone gauntlets
  const arms = [];
  for (const sd of [1, -1]) {
    const sh = pivot(torso, 0.3, 3.2, sd * 2.1);
    mesh(sh, limb(0.85, 0.7, 2.4), fur);
    const el = pivot(sh, 0, -2.3, 0);
    mesh(el, limb(0.75, 0.9, 2.0), furD);
    const fist = pivot(el, 0, -2.2, 0);
    mesh(fist, dode(0.95), stone, null, null, [1.05, 0.9, 1.0]);
    mesh(fist, box(0.15, 0.9, 1.3), ember, [0.75, 0.05, 0], [0, 0, 0.2]);
    mesh(fist, box(1.2, 0.15, 0.15), ember, [0, 0.6, sd * 0.45]);
    arms.push({ sh, el, fist, sd });
  }

  // short legs
  const legs = [];
  for (const sd of [1, -1]) {
    const hip = pivot(hips, 0, -0.4, sd * 1.0);
    mesh(hip, limb(0.65, 0.5, 1.4), furD);
    const knee = pivot(hip, 0, -1.3, 0);
    mesh(knee, limb(0.5, 0.45, 1.1), furD);
    mesh(knee, box(1.3, 0.4, 0.9), skin, [0.3, -1.15, 0]);
    legs.push({ hip, knee, sd });
  }

  let punch = 0, side = 1, lastAtk = 0;
  return finish(root, body, M, (c) => {
    const { s, ph, t, atk, spc, dt } = c;
    const br = sin(t * 1.8) * 0.05;
    // alternate fists every attack pulse
    if (c.p && c.p.attackT > 0 && lastAtk <= 0) side = -side;
    lastAtk = c.p ? c.p.attackT : 0;
    punch = atk;
    torso.rotation.z = -0.75 + br - s * 0.12 - spc * 0.25 + punch * 0.15;
    hips.position.y = 2.9 + Math.abs(sin(ph)) * 0.35 * s;
    torso.rotation.y = sin(ph) * 0.12 * s + punch * side * 0.25;
    head.rotation.z = 0.7 + spc * 0.3 - punch * 0.1;
    jaw.rotation.z = -(0.08 + spc * 0.6 + punch * 0.3);
    for (const A of arms) {
      const swing = sin(ph + (A.sd > 0 ? 0 : Math.PI));
      let shz = 1.0 + swing * 0.6 * s + br;
      let elz = 0.2 - Math.max(0, swing) * 0.3 * s;
      if (A.sd === side) { shz += punch * 1.3; elz -= punch * 0.1; } // slam down in front
      // rampage: both arms forward like a battering ram
      shz += spc * 1.2; elz += spc * 0.3;
      A.sh.rotation.z = shz;
      A.el.rotation.z = elz;
      A.sh.rotation.x = A.sd * (0.12 - spc * 0.2);
    }
    for (const L of legs) {
      const a = sin(ph + (L.sd > 0 ? Math.PI : 0));
      L.hip.rotation.z = 0.2 + a * 0.6 * s;
      L.knee.rotation.z = -0.3 - Math.max(0, cos(ph + (L.sd > 0 ? Math.PI : 0))) * 0.6 * s;
    }
    const e = 0.8 + 0.2 * sin(t * 5) + spc * 0.6 + punch * 0.3;
    ember.emissive.setRGB(1.0 * e, 0.35 * e, 0.06 * e);
    ember.userData.baseEmissive.copy(ember.emissive);
    for (let i = 0; i < crest.length; i++) crest[i].scale.y = 1 + spc * 0.4 * (0.5 + 0.5 * sin(t * 20 + i));
  }, { shadow: 3.4, baseSpeed: 10.5, walkFreq: 1.6 });
}
