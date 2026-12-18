// TITAN-9, the siege mecha: a wedge chest on piston legs, a tiny head with a red slit
// visor, two oversized missile pods, a cyan reactor and three hex armour plates
// (hidden one by one as they break: their bones scale to zero). Panel-line pixel
// texture, hazard stripes and a stencilled "09".
import * as THREE from 'three';
import { Atlas, Rig, paint, box, loft, spike, slab, gem, finish, rot, pos, sin, cos, PI } from './kit.js';

const DIG = { 0: ['111', '101', '101', '101', '111'], 9: ['111', '101', '111', '001', '111'] };
function stencil(c, x, y, ch, col, s = 2) { DIG[ch].forEach((row, j) => [...row].forEach((b, i) => { if (b === '1') paint.px(c, x + i * s, y + j * s, col, s, s); })); }

function atlas() {
  const A = new Atlas(41);
  const P = paint;
  const hull = (b, l, h2) => (c, x, y, w, h, r) => P.panels(c, x, y, w, h, b, l, h2, r, 8, 8);
  A.region('hull', 0, 0, 2, 2, hull('#b4bccb', '#4a5468', '#e4eaf4'), 0.2);
  A.region('hullD', 2, 0, 1, 1, hull('#5a6478', '#262c3a', '#8490a8'), 0.12);
  A.region('trim', 3, 0, 1, 1, (c, x, y, w, h) => P.hazard(c, x, y, w, h, '#ff8a1a', '#1a1a20', 4), 0.3);
  A.region('decal', 2, 1, 1, 1, (c, x, y, w, h, r) => { hull('#b4bccb', '#4a5468', '#e4eaf4')(c, x, y, w, h, r); P.fill(c, x, y + 2, w, 3, '#d02020'); stencil(c, x + 2, y + 6, 0, '#1a1a24'); stencil(c, x + 9, y + 6, 9, '#1a1a24'); });
  A.region('visor', 3, 1, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#ff4020'); P.fill(c, x, y + 6, w, 3, '#ffd0a0'); }, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#ff2a10'); P.fill(c, x, y + 6, w, 3, '#ffb080'); });
  A.region('reactor', 0, 2, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#40c8ff'); ring(c, x + 8, y + 8, '#e0ffff'); }, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#20a0ff'); ring(c, x + 8, y + 8, '#c0ffff'); });
  A.region('plate', 1, 2, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#9adfff'); P.fill(c, x + 2, y + 2, w - 4, h - 4, '#5ab8e8'); P.fill(c, x + 5, y + 5, w - 10, h - 10, '#c8f4ff'); }, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#2a7ab0'); P.fill(c, x + 5, y + 5, w - 10, h - 10, '#60d0ff'); });
  A.region('pod', 2, 2, 1, 1, (c, x, y, w, h) => { P.fill(c, x, y, w, h, '#2a303c'); for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { P.fill(c, x + 1 + i * 5, y + 1 + j * 5, 4, 4, '#101218'); P.fill(c, x + 2 + i * 5, y + 2 + j * 5, 2, 2, '#ffa030'); } },
    (c, x, y, w, h) => { for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) P.fill(c, x + 2 + i * 5, y + 2 + j * 5, 2, 2, '#ff8010'); });
  A.region('joint', 3, 2, 1, 1, (c, x, y, w, h, r) => { P.fill(c, x, y, w, h, '#22262e'); for (let j = 0; j < h; j += 3) P.fill(c, x, y + j, w, 1, '#3a404c'); }, 0.04);
  A.region('flame', 0, 3, 1, 1, (c, x, y, w, h) => P.bands(c, x, y, w, h, ['#ffffff', '#c0f0ff', '#60c8ff', '#2060ff']), (c, x, y, w, h) => P.bands(c, x, y, w, h, ['#ffffff', '#a0e8ff', '#40a0ff', '#1040c0']));
  A.region('base', 1, 3, 1, 1, hull('#7a8698', '#30384a', '#aab8cc'));
  return A;
}
function ring(c, cx, cy, col) { for (let a = 0; a < 16; a++) paint.px(c, cx + Math.round(cos(a / 16 * PI * 2) * 5), cy + Math.round(sin(a / 16 * PI * 2) * 5), col); }

export function buildTitan() {
  const A = atlas();
  const R = new Rig(A, { aoH: 4 });
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);

  const hips = R.bone(null, [0, 3.5, 0]);
  const torso = R.bone(hips, [0, 0.4, 0]);
  const head = R.bone(torso, [0.35, 3.0, 0]);
  const pods = [1, -1].map((sd) => R.bone(torso, [-0.2, 2.75, sd * 2.15], [0, 0, 0.15]));
  const arms = [1, -1].map((sd) => {
    const up = R.bone(torso, [0.1, 1.9, sd * 2.05]);
    const fo = R.bone(up, [0, -1.7, 0], [0, 0, 0.9]);
    return { sd, up, fo };
  });
  const legs = [1, -1].map((sd) => {
    const th = R.bone(hips, [0, -0.3, sd * 1.05]);
    const sh = R.bone(th, [0, -1.6, 0]);
    return { sd, th, sh };
  });
  const plates = [R.bone(torso, [1.42, 1.55, 1.0]), R.bone(torso, [1.42, 1.55, -1.0]), R.bone(torso, [1.3, 0.55, 0])];
  const flames = [1, -1].map((sd) => R.bone(torso, [-2.15, 1.7, sd * 0.8], [0, 0, -PI / 2]));

  // pelvis + wedge chest (wider at the shoulders), back reactor housing
  R.add(hips, box(1.7, 1.0, 2.5, { bot: { sx: 0.8, sz: 0.75 } }), { uv: 'hullD' });
  R.add(hips, box(0.5, 0.8, 1.0), { uv: 'trim', p: [0.8, -0.2, 0] });
  R.add(torso, box(2.5, 2.7, 3.0, { bot: { sx: 0.75, sz: 0.7 }, top: { sx: 1.0, sz: 1.15 } }), { uv: 'hull', p: [0, 1.5, 0] });
  R.add(torso, box(0.6, 1.6, 2.2, { top: { sx: 0.7 } }), { uv: 'hullD', p: [1.2, 1.4, 0] });
  R.add(torso, box(2.6, 0.3, 3.5), { uv: 'trim', p: [0, 2.85, 0] });
  R.add(torso, loft([[0, 0.55, 0.55], [0.25, 0.55, 0.55]], 6, { rot: PI / 6 }), { uv: 'reactor', flat: true, p: [1.42, 1.5, 0], r: [0, 0, -PI / 2] });
  for (const sd of [1, -1]) R.add(torso, loft([[0, 0.6, 0.6], [1.1, 0.45, 0.45]], 6), { uv: 'joint', p: [-1.1, 1.7, sd * 0.8], r: [0, 0, PI / 2] });
  // tiny head, slit visor, antenna
  R.add(head, box(1.1, 0.85, 1.15, { top: { sx: 0.8, sz: 0.85 } }), { uv: 'hullD', p: [0, 0.4, 0] });
  R.add(head, box(0.15, 0.2, 0.95), { uv: 'visor', flat: true, p: [0.56, 0.45, 0] });
  R.add(head, spike(0.07, 1.3, 3), { uv: 'joint', p: [-0.3, 0.8, 0.4] });
  // missile pods: huge boxes, launch face toward the front
  for (const [i, b] of pods.entries()) {
    const sd = i ? -1 : 1;
    R.add(b, box(2.1, 1.4, 1.6, { top: { sx: 0.9 } }), { uv: 'decal' });
    R.add(b, box(0.1, 1.2, 1.4), { uv: 'pod', flat: true, p: [1.08, 0, 0] });
    R.add(b, box(2.15, 0.25, 1.65), { uv: 'trim', p: [0, -0.62, 0] });
    R.add(b, box(0.8, 0.5, 0.4), { uv: 'joint', p: [-0.2, -0.6, -sd * 0.6] });
  }
  // arms with forearm cannons
  for (const a of arms) {
    R.add(a.up, loft([[0, 0.55, 0.55], [0.4, 0.6, 0.6], [0.8, 0.4, 0.4]], 6), { uv: 'joint', p: [0, -0.4, 0] });
    R.add(a.up, box(0.85, 1.5, 0.85), { uv: 'hull', p: [0, -0.9, 0] });
    R.add(a.fo, box(1.0, 1.9, 1.0, { bot: { sx: 1.1, sz: 1.1 } }), { uv: 'hullD', p: [0, -0.85, 0] });
    R.add(a.fo, box(1.05, 0.25, 1.05), { uv: 'trim', p: [0, -0.2, 0] });
    R.add(a.fo, loft([[0, 0.28, 0.28], [0.9, 0.28, 0.28]], 6), { uv: 'joint', p: [0, -1.8, 0], r: [PI, 0, 0] });
  }
  // piston legs, knee guards, big flat feet
  for (const L of legs) {
    R.add(L.th, box(1.0, 1.7, 0.95, { bot: { sx: 0.85 } }), { uv: 'hull', p: [0, -0.75, 0] });
    R.add(L.sh, box(1.2, 1.7, 1.05, { bot: { sx: 0.85, sz: 0.9 } }), { uv: 'hullD', p: [0, -0.75, 0] });
    R.add(L.sh, box(0.3, 1.0, 0.75, { top: { x: 0.15 } }), { uv: 'trim', p: [0.65, -0.45, 0] });
    R.add(L.sh, box(2.1, 0.5, 1.35, { top: { sx: 0.75, sz: 0.85, x: -0.15 } }), { uv: 'hull', p: [0.3, -1.65, 0] });
  }
  // armour plates (hex) and thruster flames on their own bones
  for (const [i, b] of plates.entries()) R.add(b, loft([[0, 0.55, 0.55], [0.18, 0.55, 0.55]], 6), { uv: 'plate', flat: true, r: [0, 0, -PI / 2], s: i === 2 ? [0.8, 1, 0.8] : 1 });
  for (const b of flames) R.add(b, loft([[0, 0.42, 0.42], [0.5, 0.35, 0.35], [1.6, 0, 0]], 6), { uv: 'flame', flat: true, r: [0, 0, PI], p: [0, 0, 0] });

  const built = R.build();
  let recoil = 0, podSide = 0, lastN = 0;

  return finish(root, body, built, (c) => {
    const { s, ph, t, wind, hit, spw, spc, p, dt, atkN } = c;
    if (atkN !== lastN) { lastN = atkN; recoil = 1; podSide = 1 - podSide; }
    recoil = Math.max(0, recoil - dt * 7);
    const step = Math.abs(sin(ph));
    // heavy stomp: hips drop on each footfall
    pos(hips, 0, -step * 0.25 * s + sin(t * 1.5) * 0.03 - spw * 0.45, 0);
    if (s > 0.3 && step < 0.25) c.squash(0.12);
    rot(torso, 0, sin(ph) * 0.08 * s, -0.05 * s - recoil * 0.06 + spw * 0.12 - spc * 0.05);
    for (let i = 0; i < 2; i++) {
      pos(pods[i], -(i === podSide ? recoil * 0.4 : 0), spw * 0.3, 0);
      rot(pods[i], 0, 0, spw * 0.4 + spc * 0.25 + (i === podSide ? recoil * 0.1 : 0));
    }
    for (const L of legs) {
      const ph2 = ph + (L.sd > 0 ? 0 : PI);
      rot(L.th, 0, 0, sin(ph2) * 0.45 * s + spw * 0.3);
      rot(L.sh, 0, 0, -Math.max(0, -cos(ph2)) * 0.7 * s - spw * 0.5);
    }
    for (const a of arms) {
      rot(a.up, a.sd * 0.08, 0, sin(ph + (a.sd > 0 ? PI : 0)) * 0.3 * s + spc * 0.4 + spw * -0.3);
      rot(a.fo, 0, 0, spc * 0.5 + spw * 0.6);
    }
    rot(head, 0, sin(t * 0.7) * 0.25 * (1 - Math.min(1, s)), 0);
    const n = p ? (p.plates ?? 3) : 3;
    for (let i = 0; i < plates.length; i++) plates[i].scale.setScalar(i < n ? 1 : 0);
    const boost = Math.max(spc, p && p.dashT > 0 ? 1 : 0, s * 0.35);
    const fl = boost > 0.1 ? 0.5 + boost * 0.9 + (Math.floor(t * 20) % 2) * 0.25 : 0;
    for (const f of flames) f.scale.set(fl > 0 ? 1 : 0, fl, fl > 0 ? 1 : 0);
    c.glow = 1 + 0.15 * sin(t * 4) + spw * 0.8 + spc * 0.9 + recoil * 0.3;
  }, { shadow: 3.2, baseSpeed: 7.2, walkFreq: 1.1, portrait: { bone: head, off: [0.1, 0.2, 0], dist: 6.0, yaw: 0.55, up: 0.15 } });
}
