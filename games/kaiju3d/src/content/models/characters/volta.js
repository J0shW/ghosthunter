// VOLTA, the storm serpent: one long skinned indigo body that slithers in S-curves
// with the front reared like a striking cobra, a yellow lightning stripe down the
// spine, crackling dorsal fins and a horned head with sparks orbiting the horns.
import * as THREE from 'three';
import { Atlas, Rig, paint, box, spike, slab, gem, finish, rot, sin, cos, PI } from './kit.js';

function atlas() {
  const A = new Atlas(67);
  const P = paint;
  const zig = (c, x, y, w, h, col) => { for (let j = 0; j < h; j++) { const z = (j % 6) < 3 ? (j % 3) : 3 - (j % 3); P.px(c, x + z, y + j, col, 2, 1); P.px(c, x + w - 3 - z, y + j, col, 2, 1); } };
  // body: around = x (top of the tube at both edges), along = y
  const hide = (c, x, y, w, h, r) => {
    P.scales(c, x, y, w, h, '#3448c0', '#1c2470', '#6a86ff', r, 4, 3);
    P.fill(c, x + w / 2 - 5, y, 10, h, '#c8d4f4');
    for (let j = 0; j < h; j += 2) P.fill(c, x + w / 2 - 5, y + j, 10, 1, '#98a8dc');
    zig(c, x, y, w, h, '#fff060');
  };
  A.region('hide', 0, 0, 2, 2, hide, (c, x, y, w, h) => zig(c, x, y, w, h, '#ffe020'));
  A.region('head', 2, 0, 1, 1, (c, x, y, w, h, r) => P.scales(c, x, y, w, h, '#3448c0', '#1c2470', '#6a86ff', r, 4, 3), 0.12);
  A.region('belly', 3, 0, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#c8d4f4'); for (let j = 0; j < h; j += 2) P.fill(c, x, y + j, w, 1, '#98a8dc'); }, 0.1);
  A.region('fin', 2, 1, 1, 1, (c, x, y, w, h) => { P.bands(c, x, y, w, h, ['#ffffff', '#fff080', '#ffd020', '#e09000']); },
    (c, x, y, w, h) => P.bands(c, x, y, w, h, ['#ffffff', '#fff060', '#ffc800', '#a06000']));
  A.region('arc', 3, 1, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#a0f0ff'); P.fill(c, x + 4, y + 4, 8, 8, '#ffffff'); }, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#40c8ff'); P.fill(c, x + 4, y + 4, 8, 8, '#ffffff'); });
  A.region('horn', 0, 2, 1, 1, (c, x, y, w, h) => P.bands(c, x, y, w, h, ['#fffbe8', '#e8e0c4', '#b8ac88', '#6a6048']), 0.1);
  A.region('eye', 1, 2, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#ffffff'); P.fill(c, x + 6, y, 3, h, '#40c8ff'); }, (c, x, y, w, h) => P.fill(c, x, y, w, h, '#a0f8ff'));
  A.region('mouth', 2, 2, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#30103a'); for (let i = 0; i < w; i += 4) P.fill(c, x + i, y, 2, 4, '#f4f0e0'); }, (c, x, y, w, h) => P.fill(c, x + 2, y + 6, w - 4, 4, '#ffd020'));
  A.region('base', 3, 2, 1, 1, (c, x, y, w, h, r) => P.scales(c, x, y, w, h, '#3448c0', '#1c2470', '#6a86ff', r, 4, 3));
  return A;
}

const N = 12, NECK = 4, SEGL = 1.15;
const FIN = [[-0.55, 0], [0.55, 0], [0.2, 0.5], [0.0, 1.3], [-0.25, 0.55]];
const _v = new THREE.Vector3(), AX = new THREE.Vector3(1, 0, 0);

export function buildVolta() {
  const A = atlas();
  const R = new Rig(A, { aoH: 1.5 });
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);

  // spine bones are free (positioned every pose); bind pose: a straight line, +X toward the head
  const spine = [];
  for (let i = 0; i < N; i++) spine.push(R.bone(null, [-i * SEGL, 1.2, 0]));
  const head = R.bone(null, [0.6, 1.4, 0]);
  const jaw = R.bone(head, [0.6, -0.4, 0]);
  const orbs = [0, 1, 2].map(() => R.bone(head, [0, 1.2, 0]));

  const rad = (u) => 0.18 + 1.0 * Math.pow(u, 0.65);
  R.chain(spine.slice().reverse(), { n: 6, tip: 0.9, uv: 'hide', r: (u) => { const k = rad(u); return [k * 0.9, k]; } });
  for (let i = 1; i < N - 1; i++) {
    const k = rad(1 - i / N);
    R.add(spine[i], slab(FIN, 0.14), { uv: i % 3 ? 'fin' : 'arc', flat: true, p: [0, k * 0.8, 0], r: [0, 0, 0.35], s: [k * 1.1, k * 1.3, 1] });
  }
  // head: flat wedge skull, long snout, forked horns, crest
  R.add(head, box(1.9, 1.0, 1.6, { top: { sx: 0.75, sz: 0.75, x: -0.15 } }), { uv: 'head', p: [0.2, 0.15, 0] });
  R.add(head, box(1.4, 0.6, 1.2, { top: { sx: 0.8, sz: 0.8 } }), { uv: 'head', p: [1.45, 0.0, 0] });
  R.add(head, box(1.4, 0.12, 1.0), { uv: 'mouth', flat: true, p: [1.3, -0.33, 0] });
  for (const sd of [1, -1]) {
    R.add(head, gem(0.2), { uv: 'eye', flat: true, p: [0.95, 0.42, sd * 0.6], s: [1.6, 0.7, 0.7] });
    R.add(head, spike(0.2, 2.0), { uv: 'horn', p: [-0.3, 0.55, sd * 0.5], r: [sd * -0.55, 0, 1.0] });
    R.add(head, spike(0.13, 0.9), { uv: 'horn', p: [-0.55, 1.1, sd * 0.85], r: [sd * -0.3, 0, -0.2] });
  }
  R.add(head, slab(FIN, 0.14), { uv: 'fin', flat: true, p: [-0.5, 0.6, 0], r: [0, 0, 0.9], s: [1.1, 1.3, 1] });
  R.add(jaw, box(1.5, 0.35, 1.1, { bot: { sx: 0.85, sz: 0.85 } }), { uv: 'belly', p: [0.6, -0.1, 0] });
  R.add(jaw, box(1.3, 0.1, 0.9), { uv: 'mouth', flat: true, p: [0.6, 0.1, 0] });
  for (const o of orbs) R.add(o, gem(0.22), { uv: 'arc', flat: true });

  const built = R.build();
  const pts = [];
  for (let i = 0; i <= N; i++) pts.push(new THREE.Vector3());
  const lag = new Float32Array(N);

  return finish(root, body, built, (c) => {
    const { s, ph, t, atk, wind, hit, spw, spc, p, dt } = c;
    const rear = 5.0 + sin(t * 1.4) * 0.25 + atk * 0.3 + spw * -1.2 + spc * 1.2 + wind * 0.5;
    const lean = atk * 0.5 + hit * 0.8 - wind * 0.6 + spc * 0.3 - spw * 0.5;
    const amp = 0.9 + s * 0.9;
    const wave = ph * 1.2;
    const turn = p ? p.turn : 0;
    for (let i = 0; i <= N; i++) {
      let x, y, z;
      if (i <= NECK) {
        const q = i / NECK;
        x = 0.5 + lean - q * 1.5 - q * q * 0.5;
        y = Math.max(1.0, rear * (1 - q * q * 0.85) - q * 0.2);
        z = sin(t * 1.1 + q) * 0.25 * (1 - q);
      } else {
        const q = (i - NECK) / (N - NECK);
        x = -1.4 - q * 9.5;
        const k = Math.min(i, N - 1);
        y = rad(1 - k / N) * 0.85;
        // follow-through: the tail swings out on turns, lagging further back
        lag[k] += (-turn * 2.2 * q - lag[k]) * Math.min(1, dt * (8 - q * 5));
        z = sin(wave - q * 6.5) * amp * Math.min(1, q * 3) + lag[k];
      }
      pts[i].set(x, y, z);
    }
    for (let i = 0; i < N; i++) {
      const b = spine[i];
      b.position.copy(pts[i]);
      if (i === 0) _v.subVectors(pts[0], pts[1]); else _v.subVectors(pts[i - 1], pts[i]);
      b.quaternion.setFromUnitVectors(AX, _v.normalize());
    }
    head.position.set(pts[0].x + 0.3, pts[0].y + 0.3, pts[0].z);
    rot(head, 0, sin(t * 0.9) * 0.1, -0.15 - hit * 0.35 + wind * 0.4 - spc * 0.1 + spw * 0.35);
    rot(jaw, 0, 0, -(0.08 + atk * 0.35 + hit * 0.5 + spc * 0.7 + spw * 0.4));
    for (let i = 0; i < orbs.length; i++) {
      const a = Math.floor(t * 12) / 2 + (i * PI * 2) / 3; // stepped orbit
      orbs[i].position.set(-0.3 + cos(a) * 1.0, 1.3 + sin(a * 1.3) * 0.3, sin(a) * 1.0);
      orbs[i].scale.setScalar(0.8 + (Math.floor(t * 20 + i) % 2) * 0.4 + spc + spw * 0.6);
    }
    c.glow = 1 + 0.3 * (Math.floor(t * 9) % 3 === 0 ? 1 : 0) + atk * 0.5 + spw * 0.9 + spc * 1.0;
  }, { shadow: 3.0, baseSpeed: 10, walkFreq: 1.3, portrait: { bone: head, off: [0.6, 0.2, 0], dist: 5.0, yaw: 0.55, up: 0.15 } });
}
