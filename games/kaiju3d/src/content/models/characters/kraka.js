// KRAKA, the abyssal kraken: a tall swept-back mantle over two huge amber eyes and
// eight smooth skinned tentacles splayed across the street, dotted with glowing
// teal photophores. Tentacle tips trail behind turns (follow-through).
import * as THREE from 'three';
import { Atlas, Rig, paint, box, loft, spike, slab, gem, finish, rot, pos, sin, cos, PI } from './kit.js';

function atlas() {
  const A = new Atlas(53);
  const P = paint;
  const spots = (c, x, y, w, h, r, col, n) => { for (let i = 0; i < n; i++) { const px = x + 1 + ((r() * (w - 3)) | 0), py = y + 1 + ((r() * (h - 3)) | 0); P.px(c, px, py, col, 2, 2); } };
  A.region('mantle', 0, 0, 2, 2, (c, x, y, w, h, r) => { P.mottle(c, x, y, w, h, '#c8307c', '#7e1650', '#ec62a2', r, 0.14); for (let i = 0; i < w; i += 5) P.fill(c, x + i, y, 1, h, '#7a1a50'); const r2 = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })(); spots(c, x, y, w, h, r2, '#60fff0', 14); },
    (c, x, y, w, h) => { const r2 = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })(); spots(c, x, y, w, h, r2, '#20ffd8', 14); });
  // tentacle: around the tube = x, along = y; suckers on the underside (middle column)
  const tent = (c, x, y, w, h, r) => {
    P.mottle(c, x, y, w, h, '#c83480', '#80185a', '#f070ac', r, 0.12);
    P.fill(c, x + w / 2 - 4, y, 8, h, '#f0a8c0');
    for (let j = 1; j < h; j += 3) P.fill(c, x + w / 2 - 2, y + j, 4, 2, '#a04870');
    for (let j = 2; j < h; j += 6) { P.px(c, x + 3, y + j, '#60fff0', 2, 2); P.px(c, x + w - 5, y + j + 3, '#60fff0', 2, 2); }
  };
  A.region('tent', 2, 0, 2, 2, tent, (c, x, y, w, h) => { for (let j = 2; j < h; j += 6) { P.px(c, x + 3, y + j, '#20ffd8', 2, 2); P.px(c, x + w - 5, y + j + 3, '#20ffd8', 2, 2); } });
  A.region('eye', 0, 2, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#ffc030'); P.fill(c, x + 2, y + 2, w - 4, h - 4, '#ffe070'); P.fill(c, x + 6, y + 1, 4, h - 2, '#140808'); },
    (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#ff9a10'); P.fill(c, x + 6, y + 1, 4, h - 2, '#000'); });
  A.region('fin', 1, 2, 1, 1, (c, x, y, w, h, r) => { P.fill(c, x, y, w, h, '#d8508e'); for (let i = 0; i < w; i += 3) P.fill(c, x + i, y, 1, h, '#8a1c58'); P.fill(c, x, y, w, 2, '#60fff0'); }, (c, x, y, w) => P.fill(c, x, y, w, 2, '#20ffd8'));
  A.region('lip', 2, 2, 1, 1, (c, x, y, w, h, r) => P.mottle(c, x, y, w, h, '#6a1244', '#3a0824', '#9a2a64', r, 0.15), 0.08);
  A.region('base', 3, 2, 1, 1, (c, x, y, w, h, r) => P.mottle(c, x, y, w, h, '#a8286a', '#6a1244', '#d04a8a', r, 0.14));
  return A;
}

export function buildKraka() {
  const A = atlas();
  const R = new Rig(A, { aoH: 2.5 });
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);

  const base = R.bone(null, [0, 2.0, 0]);
  const mantle = R.bone(base, [-0.3, 1.0, 0], [0, 0, 0.4]);
  const N = 8, SEG = 4, L = [1.7, 1.6, 1.45, 1.3];
  const tents = [];
  for (let k = 0; k < N; k++) {
    const a = (k / N) * PI * 2 + PI / N;
    const chain = [];
    let par = R.bone(base, [cos(a) * 1.2, -0.7, -sin(a) * 1.2], [0, a, -0.45]);
    chain.push(par);
    for (let i = 1; i < SEG; i++) { par = R.bone(par, [L[i - 1], 0, 0], [0, 0, 0.12]); chain.push(par); }
    tents.push({ chain, a, k, yaw: [0, 0, 0, 0] });
  }

  // head: squat bulb carrying the eyes, with a dark lip ring where tentacles join
  R.add(base, loft([[-1.0, 1.0, 1.0], [-0.5, 1.75, 1.75], [0.4, 1.9, 1.85], [1.2, 1.5, 1.45]], 8), { uv: 'mantle' });
  R.add(base, loft([[-1.3, 1.2, 1.2], [-0.7, 1.4, 1.4]], 8), { uv: 'lip' });
  for (const sd of [1, -1]) {
    R.add(base, gem(0.75), { uv: 'eye', flat: true, p: [1.45, 0.45, sd * 1.05], s: [0.7, 1, 1], r: [0, sd * 0.45, 0] });
    R.add(base, box(0.5, 0.25, 1.0), { uv: 'lip', p: [1.5, 1.15, sd * 1.05], r: [sd * 0.2, sd * 0.45, -0.25] }); // heavy lid
  }
  // tall mantle sweeping back, two side fins
  R.add(mantle, loft([[0, 1.6, 1.55], [1.5, 1.75, 1.6], [3.2, 1.3, 1.2], [4.5, 0.7, 0.65], [5.3, 0, 0]], 8), { uv: 'mantle' });
  for (const sd of [1, -1]) R.add(mantle, slab([[0, 0], [1.6, 0.6], [2.2, 0], [1.4, -1.6]], 0.15), { uv: 'fin', flat: true, p: [0, 3.6, sd * 0.95], r: [sd * PI / 2 * 0.8, 0, PI / 2], s: 1 });
  // tentacles
  for (const T of tents) R.chain(T.chain, { n: 5, tip: 1.4, uv: 'tent', parent: base, r: (u) => { const k = 0.72 * (1 - u * 0.85) + 0.04; return [k, k * 1.1]; } });

  const built = R.build();
  let side = 0, lastN = 0;

  return finish(root, body, built, (c) => {
    const { s, ph, t, atk, wind, hit, spw, spc, p, dt, atkN } = c;
    if (atkN !== lastN) { lastN = atkN; side = (side + 3) % N; }
    const pulse = sin(t * 1.6);
    pos(base, 0, Math.abs(sin(ph)) * 0.25 * s + spw * -0.5 + spc * 0.7, 0);
    mantle.scale.set(1 + pulse * 0.05 - spw * 0.08, 1 - pulse * 0.04 + spw * 0.12, 1 + pulse * 0.05);
    rot(mantle, 0, 0, s * 0.25 + sin(t * 1.2) * 0.05 - spc * 0.3 + spw * 0.25);
    const turn = p ? p.turn : 0;
    for (const T of tents) {
      const front = Math.max(0, cos(T.a));                 // tentacles facing the attack reach out
      const w = ph + T.k * 0.8;
      const reach = front * (atk * 0.5 + hit * 0.4 - wind * 0.6);
      const crawl = sin(w) * 0.3 * s;
      rot(T.chain[0], 0, sin(w * 0.5) * 0.2 * s, crawl + reach + spc * 0.5 - spw * 0.4);
      for (let i = 1; i < T.chain.length; i++) {
        const want = (i === 1 ? -turn * 0.4 : T.yaw[i - 1]) + sin(t * 1.5 + i * 0.7 + T.k * 2) * 0.12;
        T.yaw[i] += (want - T.yaw[i]) * Math.min(1, dt * 7);
        const curl = (0.12 + i * 0.06) * (1 - spc * 0.9) + spw * 0.25 + wind * front * 0.3;
        rot(T.chain[i], 0, T.yaw[i], curl + sin(t * 2 + i * 0.9 + T.k + ph * 0.6) * (0.08 + 0.14 * s) - reach * 0.2);
      }
    }
    c.glow = 1 + 0.25 * sin(t * 3) + atk * 0.4 + spw * 0.7 + spc * 1.0;
  }, { shadow: 4.6, baseSpeed: 7.5, walkFreq: 1.0, portrait: { bone: base, off: [1.2, 0.8, 0], dist: 6.5, yaw: 0.5, up: 0.2 } });
}
