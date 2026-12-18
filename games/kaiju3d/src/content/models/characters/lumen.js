// LUMEN, the moon moth: a furry white thorax, a segmented lavender abdomen and four
// huge wings painted with glowing cyan veins and magenta eyespots. Hovers; the wing
// beat is held-pose (three frames a flap), the hind wings lag the fore wings.
import * as THREE from 'three';
import { Atlas, Rig, paint, box, loft, spike, slab, gem, finish, rot, pos, sin, cos, PI } from './kit.js';

function ring(c, cx, cy, r0, r1, col) {
  for (let y = -r1; y <= r1; y++) for (let x = -r1; x <= r1; x++) { const d = Math.hypot(x, y); if (d >= r0 && d <= r1) paint.px(c, cx + x, cy + y, col); }
}
function atlas() {
  const A = new Atlas(37);
  const P = paint;
  // fore wing: x = along body (front at right), y = outward (tip at top)
  const wing = (base, edge, vein, spotA, spotB, glow) => (c, x, y, w, h, r) => {
    P.fill(c, x, y, w, h, base);
    P.speckle(c, x, y, w, h, [edge], 0.06, r);
    for (let i = 0; i < w; i++) { P.px(c, x + i, y + (i % 4 === 0 ? 1 : 0), edge, 1, 2); P.px(c, x + i, y + h - 2, edge, 1, 2); }
    // veins fanning from the root (bottom centre) to the edge
    for (let k = 0; k < 5; k++) {
      const ex = x + 3 + k * (w - 6) / 4;
      for (let s = 0; s <= 24; s++) { const q = s / 24; P.px(c, x + w / 2 + (ex - x - w / 2) * q, y + h - 2 - (h - 4) * q, glow ? vein : vein); }
    }
    ring(c, x + w * 0.62, y + h * 0.36, 3, 5, spotA);
    ring(c, x + w * 0.62, y + h * 0.36, 0, 2, spotB);
  };
  A.region('fore', 0, 0, 2, 2, wing('#d6d0f0', '#7a6aa8', '#a0f4ff', '#3a2a5a', '#ff70d0'),
    (c, x, y, w, h, r) => { wing('#1a1430', '#120c22', '#40e8ff', '#000000', '#ff40c0', true)(c, x, y, w, h, r); });
  A.region('hind', 2, 0, 2, 2, wing('#b4a6e0', '#5a4a8a', '#ff9ae8', '#2a1c48', '#60f0ff'),
    (c, x, y, w, h, r) => { wing('#140e28', '#0c0820', '#d040b0', '#000000', '#40e0ff', true)(c, x, y, w, h, r); });
  A.region('fur', 0, 2, 1, 1, (c, x, y, w, h, r) => P.fur(c, x, y, w, h, '#f2eefa', '#b8b0d8', '#ffffff', r, 0.5), 0.22);
  A.region('body', 1, 2, 1, 1, (c, x, y, w, h, r) => { P.fill(c, x, y, w, h, '#6a5aa0'); for (let j = 0; j < h; j += 4) { P.fill(c, x, y + j, w, 2, '#3e3268'); } P.speckle(c, x, y, w, h, ['#9a8ad0'], 0.1, r); }, 0.12);
  A.region('abd', 2, 2, 2, 1, (c, x, y, w, h, r) => { P.fill(c, x, y, w, h, '#7a68b4'); for (let i = 0; i < w; i += 6) P.fill(c, x + i, y, 2, h, '#3e3268'); for (let i = 3; i < w; i += 6) P.fill(c, x + i, y + 6, 2, 4, '#60f0ff'); },
    (c, x, y, w, h) => { for (let i = 3; i < w; i += 6) P.fill(c, x + i, y + 6, 2, 4, '#30d0ff'); });
  A.region('eye', 0, 3, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#80f8ff'); P.fill(c, x + 4, y + 4, 8, 8, '#c8ffff'); }, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#20c8ff'); });
  A.region('ant', 1, 3, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#e8e0ff'); for (let i = 0; i < w; i += 2) P.px(c, x + i, y + (i % 4), '#a0f4ff', 1, h - 4); }, 0.3);
  A.region('base', 2, 3, 1, 1, (c, x, y, w, h) => P.fill(c, x, y, w, h, '#6a5aa0'));
  return A;
}

const FORE = [[1.2, 0], [2.6, 2.4], [3.0, 5.2], [2.0, 7.6], [0.2, 7.6], [-1.0, 5.4], [-1.1, 2.4], [-0.5, 0]];
const HIND = [[0.2, 0], [-0.4, 2.4], [-1.4, 4.6], [-3.2, 5.4], [-4.6, 4.0], [-4.3, 1.8], [-2.6, 0.5], [-1.2, 0]];
const FEATHER = [[0, -0.05], [2.4, -0.05], [2.7, 0.35], [2.2, 0.7], [0.4, 0.45]];

export function buildLumen() {
  const A = atlas();
  const R = new Rig(A, { aoH: 1 });
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);

  const core = R.bone(null, [0, 0, 0], [0, 0, 0.12]);
  const head = R.bone(core, [1.5, 0.35, 0]);
  const abd = [];
  let par = R.bone(core, [-0.9, -0.1, 0], [0, PI, -0.15]); abd.push(par);
  for (let i = 1; i < 3; i++) { par = R.bone(par, [1.05, 0, 0], [0, 0, -0.08]); abd.push(par); }
  const wings = [1, -1].map((sd) => ({
    sd,
    fw: R.bone(core, [0.25, 0.35, sd * 0.65]),
    hw: R.bone(core, [-0.35, 0.25, sd * 0.6]),
  }));

  // thorax: furry ball + collar, abdomen tube
  R.add(core, loft([[-0.9, 0.5, 0.5], [-0.4, 1.05, 1.0], [0.5, 1.1, 1.05], [1.0, 0.6, 0.6]], 6), { uv: 'body', r: [0, 0, -PI / 2] });
  R.add(core, loft([[-0.7, 0.9, 0.9], [0, 1.35, 1.35], [0.6, 1.0, 1.0], [0.9, 0.3, 0.3]], 7), { uv: 'fur', p: [0.75, 0.15, 0], r: [0, 0, -PI / 2 + 0.3] });
  R.chain(abd, { n: 6, tip: 1.3, uv: 'abd', parent: core, r: (u) => { const k = 0.95 * (1 - u * 0.75) * (u < 0.15 ? 0.75 + u * 1.6 : 1); return [k, k]; } });
  // legs dangling (static, merged into the thorax)
  for (let k = 0; k < 3; k++) for (const sd of [1, -1]) R.add(core, box(0.16, 1.6, 0.16, { bot: { x: 0.5 - k * 0.3, z: sd * 0.4 } }), { uv: 'body', p: [0.6 - k * 0.55, -1.2, sd * 0.55], r: [sd * 0.35, 0, 0] });
  // head: big compound eyes, feathered antennae
  R.add(head, box(0.9, 0.9, 1.0, { top: { sx: 0.8, sz: 0.8 } }), { uv: 'body' });
  for (const sd of [1, -1]) {
    R.add(head, gem(0.42), { uv: 'eye', flat: true, p: [0.35, 0.1, sd * 0.45], s: [1, 1, 0.8] });
    R.add(head, slab(FEATHER, 0.08), { uv: 'ant', flat: true, p: [0.2, 0.45, sd * 0.25], r: [sd * -0.6, -sd * 0.5, 1.0], s: [0.75, 0.55, 1] });
  }
  // wings: thin slabs lying in the XZ plane, outward along +Z (mirrored on the other side)
  for (const W of wings) {
    R.add(W.fw, slab(FORE, 0.1), { uv: 'fore', flat: true, r: [PI / 2, 0, 0], s: [1, W.sd * -1, 1], uvAxis: 'z' });
    R.add(W.hw, slab(HIND, 0.1), { uv: 'hind', flat: true, r: [PI / 2, 0, 0], s: [1, W.sd * -1, 1], uvAxis: 'z' });
  }

  const built = R.build();
  let lagF = 0, lagH = 0;

  return finish(root, body, built, (c) => {
    const { s, t, atk, wind, hit, spw, spc, p, dt } = c;
    // three-frame flap: up, mid, down
    const rate = 3.2 + s * 1.5 + spc * 3;
    const fr = Math.floor(t * rate * 3) % 4; // 0 up, 1 mid, 2 down, 3 mid
    let flap = [0.75, 0.15, -0.45, 0.15][fr];
    if (wind) flap = 1.0;            // wings cocked high ...
    else if (hit > 0.6) flap = -0.7; // ... then swept down, throwing the dust
    if (spw > 0) flap = 1.15;
    lagF = flap;
    lagH += (lagF - lagH) * Math.min(1, dt * 18); // hind wings follow through
    c.hover = (p ? p.y : 5) + (fr === 2 ? 0.35 : fr === 0 ? -0.2 : 0) + 0.2 - spw * 0.4 + spc * 0.6;
    rot(core, p ? -p.turn * 0.3 : 0, 0, s * 0.18 - atk * 0.1 - spw * 0.2);
    rot(head, 0, sin(t * 0.8) * 0.15 * (1 - Math.min(1, s)), 0);
    for (const W of wings) {
      rot(W.fw, -W.sd * lagF, W.sd * (-0.12 * s + hit * 0.3 + spc * 0.15), 0);
      rot(W.hw, -W.sd * lagH * 0.85, W.sd * (0.1 * s), 0);
    }
    for (let i = 0; i < abd.length; i++) rot(abd[i], 0, (p ? p.turn : 0) * 0.3 * (i + 1) * 0.5, sin(t * 2 - i * 0.6) * 0.08 - s * 0.05);
    c.glow = 1 + 0.2 * sin(t * 2.5) + atk * 0.4 + spw * 0.8 + spc * 1.0;
  }, { shadow: 4.2, hover: 4.7, baseSpeed: 10, walkFreq: 1, glow: 1.5, portrait: { bone: head, off: [0.1, 0.2, 0], dist: 5.0, yaw: 0.55, up: 0.25 } });
}
