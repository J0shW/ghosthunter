// KRAKA, the deep-sea kraken: a tall wine-dark mantle, huge amber eyes,
// eight tentacles splayed across the street, bioluminescent teal spots.
import * as THREE from 'three';
import { makeMats, mesh, pivot, finish, seg, sph, ico, cone, box, sin, cos } from './kit.js';

export function buildKraka() {
  const M = makeMats();
  const skin = M(0xb04070, 0x180410), skinD = M(0x7a2654, 0x0c0208), under = M(0xf0b0c0), spot = M(0x50ffe0, 0x10d0b0);
  const eye = M(0xffd040, 0xffa000), pupil = M(0x100808), fin = M(0xd05088, 0x100408);
  const root = new THREE.Group();
  const body = pivot(root);

  const base = pivot(body, 0, 2.2, 0);
  // head/eye section
  mesh(base, sph(1.7, 8, 6), skin, [0.2, 0.6, 0], null, [1.1, 0.85, 1.15]);
  for (const sd of [1, -1]) {
    mesh(base, sph(0.6, 7, 5), eye, [1.35, 0.9, sd * 0.95]);
    mesh(base, box(0.2, 0.55, 0.22), pupil, [1.9, 0.9, sd * 1.1], [0, sd * 0.5, 0]);
  }
  // mantle: leans back, slowly pulsing
  const mantle = pivot(base, -0.2, 1.2, 0);
  mantle.rotation.z = 0.35;
  mesh(mantle, sph(1.6, 8, 6), skin, [0, 2.0, 0], null, [1.0, 1.75, 1.0]);
  mesh(mantle, cone(1.05, 1.6, 7), skinD, [0, 4.6, 0]);
  for (const sd of [1, -1]) mesh(mantle, cone(0.9, 1.6, 3), fin, [0, 4.4, sd * 0.7], [sd * -1.1, 0, 0], [1, 1, 0.25]);
  const spots = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, h = 1.2 + (i % 3) * 1.0;
    spots.push(mesh(mantle, ico(0.2, 0), spot, [cos(a) * 1.45 * (1 - (h - 1) * 0.12), h, sin(a) * 1.45 * (1 - (h - 1) * 0.12)]));
  }

  // tentacles: 8 chains radiating out, resting on the ground, tips curling
  const tents = [];
  const N = 8, segs = 5, L = [1.6, 1.5, 1.35, 1.2, 1.0];
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2 + Math.PI / N;
    const t0 = pivot(base, cos(a) * 1.1, -0.6, -sin(a) * 1.1);
    t0.rotation.y = a; // local +X points outward
    t0.rotation.z = -0.55;
    const chain = [];
    let par = t0, r = 0.62;
    for (let i = 0; i < segs; i++) {
      const p = pivot(par, i ? L[i - 1] * 0.95 : 0, 0, 0);
      const r2 = r * 0.74;
      mesh(p, seg(r2, r, L[i], 6), i % 2 ? skinD : skin);
      if (i < 3) mesh(p, sph(r * 0.35, 5, 3), under, [L[i] * 0.5, -r * 0.7, 0]); // suckers
      if (i === 2 || i === 4) mesh(p, ico(r * 0.35, 0), spot, [L[i] * 0.5, r * 0.75, 0]);
      chain.push(p); par = p; r = r2;
    }
    tents.push({ chain, a, k, t0 });
  }

  let attackSide = 0;
  return finish(root, body, M, (c) => {
    const { s, ph, t, atk, spc, p } = c;
    const pulse = sin(t * 1.6);
    mantle.scale.set(1 + pulse * 0.04, 1 - pulse * 0.03, 1 + pulse * 0.04);
    mantle.rotation.z = 0.35 + s * 0.25 + sin(t * 1.2) * 0.04 - spc * 0.3;
    base.position.y = 2.2 + Math.abs(sin(ph)) * 0.25 * s + spc * 0.6;
    if (p && p.attackT > 0.3) attackSide = (attackSide + 1) % N;
    for (const T of tents) {
      // forward-facing tentacles (a near 0) reach out when attacking
      const front = Math.max(0, cos(T.a));
      const w = ph * 1.0 + T.k * 0.8;
      T.t0.rotation.z = -0.55 + sin(w) * 0.25 * s + atk * front * 0.7 + spc * 0.5;
      T.t0.rotation.y = T.a + sin(w * 0.5) * 0.15 * s;
      for (let i = 0; i < T.chain.length; i++) {
        const cur = 0.18 + i * 0.05;
        T.chain[i].rotation.z = (i === 0 ? 0 : cur) * (1 - spc * 0.8) + sin(t * 2 + i * 0.9 + T.k + ph * 0.6) * (0.1 + 0.15 * s) - atk * front * 0.15;
        T.chain[i].rotation.y = sin(t * 1.5 + i * 0.7 + T.k * 2) * 0.12;
      }
    }
    const g = 0.7 + 0.3 * sin(t * 3) + atk * 0.4 + spc;
    spot.emissive.setRGB(0.06 * g, 0.82 * g, 0.69 * g); spot.userData.baseEmissive.copy(spot.emissive);
    for (let i = 0; i < spots.length; i++) spots[i].scale.setScalar(1 + 0.3 * sin(t * 4 + i));
  }, { shadow: 4.6, baseSpeed: 7.5, walkFreq: 1.0 });
}
