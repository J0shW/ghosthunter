// VOLTA, the storm serpent: a long indigo body that slithers in S-curves, the
// front reared up like a striking snake, crackling yellow dorsal fins and a
// crested head with twin forked horns.
import * as THREE from 'three';
import { makeMats, mesh, pivot, finish, geo, box, cone, sph, ico, dode, sin, cos } from './kit.js';

const N = 18, NECK = 6;
const _v = new THREE.Vector3(), AX = new THREE.Vector3(1, 0, 0);

export function buildVolta() {
  const M = makeMats();
  const scale = M(0x3a4cb0, 0x080c24), scaleD = M(0x24307a, 0x040818), belly = M(0xb8c8e8), fin = M(0xfff060, 0xffc800);
  const arc = M(0xa0f0ff, 0x40c8ff), eye = M(0xffffff, 0x9ff0ff), horn = M(0xe8e4d0);
  const root = new THREE.Group();
  const body = pivot(root);

  // spine segments (positions set procedurally every frame)
  const segs = [];
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1);
    const r = i < NECK ? 1.05 + (i / NECK) * 0.15 : 1.25 * (1 - k * 0.7) + 0.14;
    const g = pivot(body);
    mesh(g, dode(r), i % 2 ? scaleD : scale, null, null, [1.25, 0.95, 1]);
    mesh(g, box(r * 1.6, r * 0.35, r * 1.2), belly, [0, -r * 0.62, 0]);
    let f = null;
    if (i >= 2 && i < N - 1) f = mesh(g, cone(r * 0.55, r * 1.5, 3), i % 3 === 0 ? arc : fin, [0, r * 0.7, 0], [0, 0, 0.45], [1.2, 1, 0.3]);
    segs.push({ g, r, f });
  }
  // head
  const head = pivot(body);
  head.scale.setScalar(1.3);
  mesh(head, dode(1.0), scale, [0.3, 0, 0], null, [1.3, 0.8, 1.05]);
  mesh(head, box(1.3, 0.5, 1.2), scale, [1.3, -0.15, 0]);
  const jaw = pivot(head, 0.6, -0.4, 0);
  mesh(jaw, box(1.5, 0.3, 1.0), belly, [0.6, -0.1, 0]);
  for (const sd of [1, -1]) {
    mesh(head, box(0.35, 0.18, 0.2), eye, [1.0, 0.25, sd * 0.55]);
    const h = pivot(head, -0.1, 0.4, sd * 0.45);
    h.rotation.set(sd * -0.5, 0, 0.9);
    mesh(h, cone(0.16, 1.5, 4), horn);
    mesh(h, cone(0.1, 0.7, 4), horn, [0, 0.7, 0], [0, 0, 0.9]);
  }
  const crest = [];
  for (let i = 0; i < 3; i++) crest.push(mesh(head, cone(0.25, 1.2 - i * 0.25, 3), fin, [-0.2 - i * 0.4, 0.5, 0], [0, 0, 0.9], [1.2, 1, 0.3]));
  // sparks orbiting the horns
  const orbs = [];
  for (let i = 0; i < 3; i++) orbs.push(mesh(head, ico(0.18, 0), arc));

  const pts = [];
  for (let i = 0; i <= N; i++) pts.push(new THREE.Vector3());

  return finish(root, body, M, (c) => {
    const { s, ph, t, atk, spc } = c;
    const rear = 5.4 + sin(t * 1.4) * 0.25 + atk * 0.4 + spc * 1.4;
    const lean = atk * 0.8 + spc * 0.3;
    const amp = 1.0 + s * 0.9;
    const wave = ph * 1.2;
    // build spine points: 0 = neck top behind the head, going back and down
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      let x, y, z;
      if (i <= NECK) {
        const q = i / NECK;
        x = 0.9 + lean - q * 1.6 - q * q * 0.6;
        y = rear * (1 - q * q * 0.85) * 1 - q * 0.2;
        z = sin(t * 1.1 + q) * 0.25 * (1 - q);
      } else {
        const q = (i - NECK) / (N - NECK);
        x = -1.3 - q * 11.5;
        y = Math.max(0.45, 0.8 * (1 - q) + 0.45);
        z = sin(wave - q * 7.0) * amp * Math.min(1, q * 3) + sin(t * 0.8) * 0.2 * q;
      }
      if (i > NECK) y = segs[Math.min(i, N - 1)].r * 0.8;
      pts[i].set(x, y, z);
    }
    for (let i = 0; i < N; i++) {
      const S = segs[i];
      S.g.position.copy(pts[i]);
      _v.subVectors(pts[i], pts[i + 1]).normalize(); // segment faces toward the head
      S.g.quaternion.setFromUnitVectors(AX, _v);
      if (S.f) S.f.scale.y = 1 + (atk + spc) * 0.4 * (0.5 + 0.5 * sin(t * 30 + i));
    }
    head.position.set(pts[0].x + 0.4, pts[0].y + 0.35, pts[0].z);
    head.rotation.z = -0.15 - atk * 0.35 - spc * 0.1;
    head.rotation.y = sin(t * 0.9) * 0.1;
    jaw.rotation.z = -(0.08 + atk * 0.5 + spc * 0.7);
    for (let i = 0; i < orbs.length; i++) {
      const a = t * 6 + (i * Math.PI * 2) / 3;
      orbs[i].position.set(-0.2 + cos(a) * 0.9, 1.1 + sin(a * 1.3) * 0.3, sin(a) * 0.9);
      orbs[i].scale.setScalar(0.7 + 0.5 * sin(t * 25 + i) + spc);
    }
    const g = 0.75 + 0.25 * sin(t * 9) * sin(t * 3.3) + atk * 0.5 + spc;
    fin.emissive.setRGB(1.0 * g, 0.78 * g, 0); fin.userData.baseEmissive.copy(fin.emissive);
  }, { shadow: 3.0, baseSpeed: 10, walkFreq: 1.3 });
}
