// REX, the atomic lizard: a hunched jade biped with an oversized wedge head, a heavy
// whip tail and a row of flame-shaped dorsal plates that glow reactor lime.
// One skinned mesh (~16 bones), 64 px pixel atlas.
import * as THREE from 'three';
import { Atlas, Rig, paint, box, loft, spike, slab, gem, finish, rot, pos, sin, cos, PI } from './kit.js';

function atlas() {
  const A = new Atlas(11);
  const P = paint;
  const hide = (c, x, y, w, h, r) => { P.mottle(c, x, y, w, h, '#2c9446', '#1a6430', '#52b85a', r, 0.12); for (let j = y + 2; j < y + h; j += 5) for (let i = x + ((j * 3) % 7); i < x + w - 2; i += 7) { P.px(c, i, j, '#155226', 3, 1); P.px(c, i + 1, j - 1, '#6cd068'); } };
  A.region('hide', 0, 0, 2, 2, hide);
  A.region('belly', 2, 0, 1, 1, (c, x, y, w, h, r) => { P.fill(c, x, y, w, h, '#b8d266'); for (let j = 1; j < h; j += 3) P.fill(c, x, y + j, w, 1, '#7ea040'); P.speckle(c, x, y, w, h, ['#e0f090'], 0.08, r); }, 0.12);
  A.region('plate', 3, 0, 1, 1, (c, x, y, w, h, r) => { P.fill(c, x, y, w, h, '#d8ff70'); P.fill(c, x, y + h - 4, w, 4, '#7ad030'); P.speckle(c, x, y, w, h, ['#ffffff', '#b6ff3a'], 0.12, r); },
    (c, x, y, w, h, r) => { P.fill(c, x, y, w, h, '#9cff2a'); P.fill(c, x, y + h - 4, w, 4, '#3a8a10'); P.speckle(c, x, y, w, h, ['#ffffff', '#e8ff9a'], 0.15, r); });
  A.region('eye', 3, 1, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#fff07a'); P.fill(c, x + 6, y, 4, h, '#401000'); },
    (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#ffd040'); P.fill(c, x + 6, y, 4, h, '#200800'); });
  A.region('mouth', 0, 2, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#5a0c14'); for (let i = 0; i < w; i += 3) { P.fill(c, x + i, y, 2, 3, '#f4ecd0'); P.fill(c, x + i, y + h - 3, 2, 3, '#f4ecd0'); } },
    (c, x, y, w, h) => { P.fill(c, x + 2, y + 5, w - 4, h - 10, '#3a8a10'); });
  A.region('claw', 1, 2, 1, 1, (c, x, y, w, h, r) => { P.bands(c, x, y, w, h, ['#fbf4dc', '#e8dcb4', '#c8b88c']); P.speckle(c, x, y, w, h, ['#a89a70'], 0.08, r); }, 0.1);
  A.region('dark', 2, 1, 1, 1, (c, x, y, w, h, r) => { P.mottle(c, x, y, w, h, '#1e6a34', '#0e401e', '#3a9a48', r, 0.14); }, 0.1);
  A.region('vein', 2, 2, 2, 2, (c, x, y, w, h, r) => { hide(c, x, y, w, h, r); P.cracks(c, x, y, w, h, '#b6ff3a', 5, 14, r); },
    (c, x, y, w, h, r) => { P.cracks(c, x, y, w, h, '#8cff2a', 5, 14, r); });
  A.region('base', 0, 3, 2, 1, hide);
  return A;
}

const FLAME = [[-0.8, 0], [0.8, 0], [0.55, 0.7], [0.3, 0.55], [0.05, 1.7], [-0.25, 0.75], [-0.5, 0.9]];

export function buildRex() {
  const A = atlas();
  const R = new Rig(A, { aoH: 3.5 });
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);

  const hips = R.bone(null, [0, 3.2, 0]);
  const torso = R.bone(hips, [0.4, 0.5, 0], [0, 0, -0.5]);
  const head = R.bone(torso, [0.2, 3.1, 0], [0, 0, 0.55]);
  const jaw = R.bone(head, [0.3, -0.35, 0]);
  const arms = [1, -1].map((sd) => ({ sd, b: R.bone(torso, [0.9, 2.1, sd * 1.15], [sd * -0.25, 0, 0.3]) }));
  const legs = [1, -1].map((sd) => {
    const th = R.bone(hips, [0, -0.1, sd * 1.25], [0, 0, 0.15]);
    const sh = R.bone(th, [0, -1.8, 0], [0, 0, -0.35]);
    return { sd, th, sh };
  });
  const tail = [];
  let par = R.bone(hips, [-1.3, -0.1, 0], [0, PI, -0.12]);
  tail.push(par);
  for (let i = 1; i < 5; i++) { par = R.bone(par, [1.9 - i * 0.12, 0, 0], [0, 0, i === 1 ? 0.05 : 0.03]); tail.push(par); }

  // hips + pear torso
  R.add(hips, box(2.6, 2.0, 2.7, { top: { sx: 0.95, sz: 0.95 }, bot: { sx: 0.8, sz: 0.85 } }), { uv: 'hide' });
  R.add(torso, loft([[-0.4, 1.6, 1.5], [1.2, 1.75, 1.6], [2.4, 1.35, 1.3], [3.3, 0.85, 0.85]], 6), { uv: 'hide' });
  R.add(torso, box(0.4, 2.9, 1.9, { top: { sx: 0.7, sz: 0.6 } }), { uv: 'belly', p: [1.32, 1.15, 0], r: [0, 0, -0.05] });
  // dorsal plates: three big flames on the back, small ones up the neck
  [[-1.35, 0.4, 1.25, 0.85], [-1.4, 1.45, 1.45, 0.75], [-1.1, 2.45, 1.2, 0.6], [-0.6, 3.25, 0.8, 0.45]].forEach(([x, y, s, rz]) =>
    R.add(torso, slab(FLAME, 0.55), { uv: 'plate', flat: true, p: [x, y, 0], r: [0, 0, rz], s: [s, s * 1.1, 1] }));
  // head: big wedge skull, snout, brow, eyes, horns
  R.add(head, box(2.2, 1.4, 1.8, { top: { sx: 0.75, sz: 0.8, x: -0.15 } }), { uv: 'hide', p: [0.7, 0.55, 0] });
  R.add(head, box(1.6, 0.85, 1.45, { top: { sx: 0.8, sz: 0.85 }, bot: { sz: 0.95 } }), { uv: 'hide', p: [2.4, 0.38, 0] });
  R.add(head, box(0.6, 0.4, 2.0), { uv: 'dark', p: [1.35, 1.25, 0], r: [0, 0, -0.15] });
  R.add(head, box(1.8, 0.2, 1.2), { uv: 'mouth', p: [2.0, -0.12, 0], flat: true });
  for (const sd of [1, -1]) {
    R.add(head, gem(0.26), { uv: 'eye', flat: true, p: [1.55, 0.95, sd * 0.78], s: [1.2, 0.8, 0.6] });
    R.add(head, spike(0.28, 1.5), { uv: 'claw', p: [-0.1, 1.0, sd * 0.6], r: [sd * -0.3, 0, 1.25] });
    R.add(head, spike(0.18, 0.8), { uv: 'claw', p: [0.4, 0.1, sd * 0.85], r: [sd * -0.9, 0, 1.2] });
  }
  R.add(head, slab(FLAME, 0.22), { uv: 'plate', flat: true, p: [-0.2, 1.3, 0], r: [0, 0, 0.9], s: 0.55 });
  // jaw
  R.add(jaw, box(2.5, 0.5, 1.45, { bot: { sx: 0.85, sz: 0.8 } }), { uv: 'dark', p: [1.35, -0.15, 0] });
  R.add(jaw, box(2.0, 0.12, 1.1), { uv: 'mouth', p: [1.35, 0.12, 0], flat: true });
  // stubby arms with claws
  for (const A2 of arms) {
    R.add(A2.b, box(0.75, 1.7, 0.75, { bot: { sx: 0.75, sz: 0.75 } }), { uv: 'hide', p: [0.15, -0.75, 0] });
    for (const k of [-0.2, 0.2]) R.add(A2.b, spike(0.12, 0.55), { uv: 'claw', p: [0.35, -1.55, k], r: [0, 0, -2.3] });
  }
  // legs: massive thigh, short shin, wide foot with toe claws
  for (const L of legs) {
    R.add(L.th, box(1.7, 2.1, 1.5, { bot: { sx: 0.6, sz: 0.65 }, top: { sx: 1.05 } }), { uv: 'hide', p: [0.1, -0.75, 0] });
    R.add(L.sh, box(0.95, 1.4, 0.95, { bot: { sx: 0.85 } }), { uv: 'dark', p: [-0.1, -0.55, 0] });
    R.add(L.sh, box(1.9, 0.5, 1.3, { top: { sx: 0.7, x: -0.2 } }), { uv: 'dark', p: [0.35, -1.2, 0] });
    for (const k of [-0.4, 0, 0.4]) R.add(L.sh, spike(0.14, 0.55), { uv: 'claw', p: [1.25, -1.3, k], r: [0, 0, -PI / 2] });
  }
  // tail: one smooth skinned tube with glowing cracks, plates riding each bone
  R.chain(tail, { n: 6, tip: 1.6, uv: 'vein', parent: hips, r: (u) => { const k = 1.15 * Math.pow(1 - u, 0.85) + 0.06; return [k, k * 0.95]; } });
  for (let i = 0; i < 4; i++) R.add(tail[i], slab(FLAME, 0.45), { uv: 'plate', flat: true, p: [0.9, 0.85 - i * 0.17, 0], r: [0, 0, -0.35], s: 0.95 - i * 0.17 });

  const built = R.build();
  const tailYaw = [0, 0, 0, 0, 0];

  return finish(root, body, built, (c) => {
    const { s, ph, t, atk, wind, hit, spw, spc, dt, p } = c;
    const br = sin(t * 2.2) * 0.05;
    const step = sin(ph), bob = Math.abs(step);
    // body
    pos(hips, 0, bob * 0.3 * s - s * 0.15 - spw * 0.35, 0);
    rot(hips, step * 0.06 * s, 0, 0);
    const rear = spw * 0.55 - spc * 0.15; // rearing back before the roar
    rot(torso, 0, sin(ph * 0.5) * 0.06 * s, br - atk * 0.1 + rear + wind * 0.25 - hit * 0.15);
    // head + jaw: anticipation pulls the head up/back, the strike throws it forward
    rot(head, 0, 0, br * 0.6 + spw * 0.5 - spc * 0.35 + wind * 0.35 - hit * 0.2 - atk * 0.1);
    rot(jaw, 0, 0, -Math.max(0.06 + br * 0.4, atk * 0.55, hit * 0.7, spc * 1.0, spw * 0.3));
    for (const A2 of arms) rot(A2.b, A2.sd * (-0.1 - spw * 0.5), 0, sin(ph + (A2.sd > 0 ? PI : 0)) * 0.35 * s + spw * 1.2 + spc * 0.4 + br);
    for (const L of legs) {
      const a = sin(ph + (L.sd > 0 ? 0 : PI));
      rot(L.th, 0, 0, a * 0.6 * s + spw * 0.25);
      rot(L.sh, 0, 0, -Math.max(0, -cos(ph + (L.sd > 0 ? 0 : PI))) * 0.8 * s - spw * 0.35);
    }
    // tail: each segment chases the one before it (follow-through on turns)
    const turn = p ? p.turn : 0;
    for (let i = 0; i < tail.length; i++) {
      const want = (i ? tailYaw[i - 1] : -turn * 0.6) + sin(t * 2.4 - i * 0.8 + ph * 0.5) * (0.06 + s * 0.06);
      tailYaw[i] += (want - tailYaw[i]) * Math.min(1, dt * (9 - i * 1.2));
      rot(tail[i], 0, tailYaw[i], (i === 0 ? spc * 0.25 - spw * 0.2 : 0) + sin(t * 1.7 - i) * 0.03);
    }
    c.glow = 1 + 0.18 * sin(t * 3) + atk * 0.5 + spw * 0.9 + spc * 0.9;
  }, { shadow: 3.2, baseSpeed: 9, walkFreq: 1.4, portrait: { bone: head, off: [1.2, 0.3, 0], dist: 5.5, yaw: 0.55, up: 0.15 } });
}
