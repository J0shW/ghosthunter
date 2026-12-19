// BRUTUS, the great ape: a barrel of rust-red fur on knuckles, a small head sunk
// between huge shoulders, and enormous stone fists split by glowing magma cracks.
import * as THREE from 'three';
import { Atlas, Rig, paint, box, loft, spike, slab, gem, finish, rot, pos, sin, cos, PI } from './kit.js';

function atlas() {
  const A = new Atlas(23);
  const P = paint;
  const fur = (b, d, l) => (c, x, y, w, h, r) => P.fur(c, x, y, w, h, b, d, l, r, 0.45);
  A.region('fur', 0, 0, 2, 2, fur('#9c3c1c', '#5e1c0e', '#d8683a'));
  A.region('furD', 2, 0, 1, 1, fur('#6a2412', '#3a0e08', '#a84426'), 0.1);
  A.region('skin', 3, 0, 1, 1, (c, x, y, w, h, r) => { P.mottle(c, x, y, w, h, '#4a3a44', '#2c2028', '#6a5664', r, 0.1); }, 0.08);
  A.region('stone', 0, 2, 2, 2, (c, x, y, w, h, r) => { P.mottle(c, x, y, w, h, '#b0a69a', '#6e665c', '#d8d0c4', r, 0.14); P.cracks(c, x, y, w, h, '#ffc040', 7, 18, r); for (let i = 0; i < w; i += 8) P.fill(c, x + i, y, 1, h, '#5c564e'); },
    (c, x, y, w, h, r) => { P.fill(c, x, y, w, h, '#1a1612'); P.cracks(c, x, y, w, h, '#ff8a20', 7, 18, r); });
  A.region('ember', 2, 1, 1, 1, (c, x, y, w, h, r) => { P.bands(c, x, y, w, h, ['#fff0a0', '#ffc040', '#ff8020', '#d04010']); },
    (c, x, y, w, h) => { P.bands(c, x, y, w, h, ['#fff080', '#ffb030', '#ff6a10', '#a02a00']); });
  A.region('eye', 3, 1, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#fff0a0'); }, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#ffb030'); });
  A.region('tooth', 2, 2, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#2a0808'); for (let i = 0; i < w; i += 4) P.fill(c, x + i, y, 3, 5, '#f4ead0'); }, 0.05);
  A.region('chest', 3, 2, 1, 2, (c, x, y, w, h, r) => { P.mottle(c, x, y, w, h, '#4e3c48', '#2c2028', '#705a6a', r, 0.1); P.fill(c, x + 7, y, 2, h, '#2c2028'); for (let j = 6; j < h; j += 7) P.fill(c, x, y + j, w, 1, '#2c2028'); P.cracks(c, x, y, w, h, '#ff9030', 2, 10, r); },
    (c, x, y, w, h, r) => { P.cracks(c, x, y, w, h, '#ff6a10', 2, 10, r); });
  A.region('base', 2, 3, 1, 1, fur('#9c3c1c', '#5e1c0e', '#d8683a'));
  return A;
}

const CREST = [[-0.6, 0], [0.6, 0], [0.4, 0.8], [0.15, 0.6], [0, 1.5], [-0.25, 0.65], [-0.45, 0.9]];

export function buildBrutus() {
  const A = atlas();
  const R = new Rig(A, { aoH: 3.5 });
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);

  const LEAN = 0.85;
  const hips = R.bone(null, [-0.7, 2.6, 0]);
  const torso = R.bone(hips, [0.2, 0.3, 0], [0, 0, -LEAN]);
  const head = R.bone(torso, [0.75, 3.5, 0], [0, 0, LEAN]);
  const jaw = R.bone(head, [0.45, -0.35, 0]);
  const arms = [1, -1].map((sd) => {
    const up = R.bone(torso, [0.5, 2.95, sd * 2.05], [sd * -0.12, 0, LEAN + 0.35]);
    const fo = R.bone(up, [0, -2.1, 0], [0, 0, -0.35]);
    return { sd, up, fo };
  });
  const legs = [1, -1].map((sd) => {
    const th = R.bone(hips, [0, -0.2, sd * 1.05], [0, 0, 0.35]);
    const sh = R.bone(th, [0, -1.3, 0], [0, 0, -0.5]);
    return { sd, th, sh };
  });

  // barrel torso with a shoulder hump, chest plate, ember crest
  R.add(hips, box(2.3, 1.6, 2.6, { bot: { sx: 0.8, sz: 0.8 } }), { uv: 'furD' });
  R.add(torso, loft([[-0.3, 1.4, 1.5], [1.3, 2.0, 2.0], [2.7, 2.0, 2.35], [3.6, 1.25, 1.7]], 6), { uv: 'fur' });
  R.add(torso, box(0.5, 2.6, 2.4, { top: { sx: 0.8, sz: 0.85 }, bot: { sz: 0.7 } }), { uv: 'chest', p: [1.75, 1.85, 0], r: [0, 0, -0.08] });
  [[-1.2, 2.2, 1.0, 0.35], [-0.9, 3.1, 1.15, 0.1], [-0.3, 3.7, 0.9, -0.25]].forEach(([x, y, s, rz]) =>
    R.add(torso, slab(CREST, 0.6), { uv: 'ember', flat: true, p: [x, y, 0], r: [0, 0, rz + 0.5], s: [s * 1.3, s * 1.35, 1] }));
  // small head: brow shelf, muzzle, glowing eyes
  R.add(head, box(1.25, 1.15, 1.3, { top: { sx: 0.8, sz: 0.85, x: -0.15 } }), { uv: 'furD', p: [0.1, 0.25, 0] });
  R.add(head, box(0.9, 0.75, 1.2, { top: { sx: 0.8 } }), { uv: 'skin', p: [0.75, -0.05, 0] });
  R.add(head, box(0.55, 0.35, 1.55), { uv: 'skin', p: [0.6, 0.62, 0], r: [0, 0, -0.2] });
  for (const sd of [1, -1]) R.add(head, gem(0.16), { uv: 'eye', flat: true, p: [0.82, 0.38, sd * 0.33], s: [1, 0.7, 1.2] });
  R.add(jaw, box(0.9, 0.38, 1.05, { bot: { sx: 0.85 } }), { uv: 'skin', p: [0.35, -0.12, 0] });
  R.add(jaw, box(0.7, 0.12, 0.9), { uv: 'tooth', flat: true, p: [0.35, 0.1, 0] });
  // huge arms, forearms swelling into stone fists
  for (const a of arms) {
    R.add(a.up, box(1.5, 2.4, 1.5, { bot: { sx: 0.75, sz: 0.75 }, top: { sx: 1.1, sz: 1.1 } }), { uv: 'fur', p: [0, -0.9, 0] });
    R.add(a.up, box(1.9, 1.0, 1.8, { top: { sx: 0.7, sz: 0.75 } }), { uv: 'fur', p: [0, 0.1, 0] }); // shoulder ball
    R.add(a.fo, box(1.2, 1.7, 1.25, { bot: { sx: 1.25, sz: 1.25 } }), { uv: 'furD', p: [0, -0.8, 0] });
    R.add(a.fo, box(2.0, 1.5, 1.95, { top: { sx: 0.85, sz: 0.85 }, bot: { sx: 0.9, sz: 0.9 } }), { uv: 'stone', p: [0.15, -2.15, 0], s: 1.15 });
    R.add(a.fo, box(1.6, 0.35, 0.35), { uv: 'ember', flat: true, p: [0.2, -1.45, a.sd * 0.85] });
    for (const k of [-0.55, 0, 0.55]) R.add(a.fo, spike(0.22, 0.45), { uv: 'stone', p: [1.15, -2.0, k], r: [0, 0, -PI / 2] });
  }
  // short bowed legs
  for (const L of legs) {
    R.add(L.th, box(1.2, 1.5, 1.2, { bot: { sx: 0.75, sz: 0.8 } }), { uv: 'furD', p: [0, -0.6, 0] });
    R.add(L.sh, box(0.85, 1.0, 0.9), { uv: 'furD', p: [0, -0.45, 0] });
    R.add(L.sh, box(1.6, 0.45, 1.05, { top: { sx: 0.7 } }), { uv: 'skin', p: [0.3, -1.05, 0] });
  }

  const built = R.build();
  let side = 1, lastN = 0, wasWind = 0;

  return finish(root, body, built, (c) => {
    const { s, ph, t, atk, wind, hit, spw, spc, atkN } = c;
    if (atkN !== lastN) { lastN = atkN; side = -side; }
    if (wasWind && !wind) c.squash(0.35); // fist lands
    wasWind = wind;
    const br = sin(t * 1.8) * 0.05;
    const step = sin(ph);
    pos(hips, 0, Math.abs(step) * 0.35 * s - spw * 0.3 + spc * -0.4, 0);
    // chest-beat wind-up for Rampage: rear up, arms alternate
    const rear = spw * 0.75 - spc * 0.2;
    rot(torso, 0, step * 0.12 * s + (wind + hit) * side * 0.25, br - s * 0.1 + rear - hit * 0.12 + wind * 0.15);
    rot(head, 0, 0, spw * -0.4 + spc * 0.25 - hit * 0.1);
    rot(jaw, 0, 0, -(0.06 + spw * 0.7 + spc * 0.5 + hit * 0.3));
    const beat = spw > 0 ? (Math.floor(t * 9) % 2 ? 1 : -1) : 0;
    for (const a of arms) {
      const sw = sin(ph + (a.sd > 0 ? 0 : PI));
      let z = sw * 0.6 * s + br, fz = -Math.max(0, sw) * 0.3 * s, x = 0;
      if (a.sd === side) { z += wind * 2.3 + hit * 0.5; fz -= wind * 0.9; } // haymaker: overhead, then down
      if (spw > 0) { z += 1.4 + (beat === a.sd ? 0.6 : 0); fz -= 1.2; x = -a.sd * 0.6; }
      z += spc * 1.1; fz += spc * 0.2;
      rot(a.up, x, 0, z);
      rot(a.fo, 0, 0, fz);
    }
    for (const L of legs) {
      const a = sin(ph + (L.sd > 0 ? PI : 0));
      rot(L.th, 0, 0, a * 0.55 * s - spw * 0.3);
      rot(L.sh, 0, 0, -Math.max(0, cos(ph + (L.sd > 0 ? PI : 0))) * 0.6 * s + spw * 0.3);
    }
    c.glow = 1 + 0.2 * sin(t * 5) + hit * 0.6 + spw * 0.8 + spc * 0.8;
  }, { shadow: 3.4, baseSpeed: 10.5, walkFreq: 1.6, portrait: { bone: head, off: [0.3, 0.0, 0], dist: 5.2, yaw: 0.5, up: 0.2 } });
}
