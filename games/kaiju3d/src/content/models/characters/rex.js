// REX, the atomic lizard: hunched biped, heavy tail, glowing lime dorsal plates.
import * as THREE from 'three';
import { makeMats, mesh, pivot, finish, box, limb, seg, cone, sph, dode, sin, cos } from './kit.js';

export function buildRex() {
  const M = makeMats();
  const hide = M(0x6f9a4a, 0x0c1408), dark = M(0x41583a, 0x060a04), belly = M(0xe8b060, 0x2a1400), claw = M(0xe8e0c8);
  const glow = M(0xc8ff60, 0x7cff20), eye = M(0xfff080, 0xffc020), mouth = M(0x6a1010, 0x400000);
  const root = new THREE.Group();
  const body = pivot(root);

  // hips + torso leaning forward
  const hips = pivot(body, -0.3, 3.4, 0);
  mesh(hips, dode(1.5), hide, [0, 0, 0], null, [1.2, 1, 1.05]);
  const torso = pivot(hips, 0.4, 0.6, 0);
  torso.rotation.z = -0.55;
  mesh(torso, box(2.2, 3.4, 2.4), hide, [0.2, 1.5, 0]);
  mesh(torso, box(0.6, 3.0, 1.8), belly, [1.25, 1.3, 0]);
  mesh(torso, box(2.4, 1.2, 2.6), dark, [0.1, 3.0, 0]);
  // neck + head
  const neck = pivot(torso, 0.6, 3.3, 0);
  mesh(neck, seg(0.8, 0.95, 1.2), hide, [0, 0, 0], [0, 0, 0.5]);
  const head = pivot(neck, 1.0, 0.6, 0);
  head.rotation.z = 0.45;
  mesh(head, box(1.7, 1.1, 1.5), hide, [0.4, 0.2, 0]);
  mesh(head, box(1.4, 0.55, 1.15), hide, [1.55, 0.05, 0]);
  mesh(head, box(0.5, 0.25, 1.6), dark, [0.2, 0.85, 0]); // brow ridge
  mesh(head, box(0.32, 0.22, 0.22), eye, [0.95, 0.5, 0.62]);
  mesh(head, box(0.32, 0.22, 0.22), eye, [0.95, 0.5, -0.62]);
  mesh(head, cone(0.18, 0.7, 4), claw, [-0.3, 0.7, 0.55], [-0.4, 0, -0.9]);
  mesh(head, cone(0.18, 0.7, 4), claw, [-0.3, 0.7, -0.55], [0.4, 0, -0.9]);
  const jaw = pivot(head, 0.1, -0.35, 0);
  mesh(jaw, box(1.9, 0.35, 1.1), dark, [1.0, -0.12, 0]);
  const tongue = mesh(jaw, box(1.3, 0.12, 0.7), mouth, [1.0, 0.1, 0]);
  const breathGlow = mesh(head, sph(0.45, 6, 4), glow, [2.3, -0.15, 0]);
  breathGlow.visible = false;
  // teeth
  for (const z of [-0.45, 0, 0.45]) mesh(head, cone(0.08, 0.25, 3), claw, [2.1, -0.25, z], [Math.PI, 0, 0]);

  // arms
  const arms = [];
  for (const sd of [1, -1]) {
    const sh = pivot(torso, 0.9, 2.4, sd * 1.25);
    mesh(sh, limb(0.38, 0.3, 1.3), hide, null, [sd * 0.2, 0, 0]);
    const el = pivot(sh, 0, -1.2, 0);
    el.rotation.z = 1.0;
    mesh(el, limb(0.3, 0.25, 1.1), hide);
    for (const k of [-0.18, 0.18]) mesh(el, cone(0.09, 0.45, 3), claw, [0.1, -1.1, k], [0, 0, Math.PI * 0.8]);
    arms.push({ sh, el, sd });
  }

  // legs
  const legs = [];
  for (const sd of [1, -1]) {
    const hip = pivot(hips, 0.1, -0.2, sd * 1.15);
    mesh(hip, limb(0.85, 0.6, 1.8), hide, null, null);
    const knee = pivot(hip, 0, -1.7, 0);
    mesh(knee, limb(0.55, 0.45, 1.5), dark);
    const foot = pivot(knee, 0, -1.45, 0);
    mesh(foot, box(1.5, 0.45, 0.95), dark, [0.35, -0.1, 0]);
    for (const k of [-0.3, 0, 0.3]) mesh(foot, cone(0.1, 0.4, 3), claw, [1.15, -0.15, k], [0, 0, -Math.PI / 2]);
    legs.push({ hip, knee, foot, sd });
  }

  // tail: chain of segments trailing -X
  const tail = [];
  const len = [1.9, 1.8, 1.6, 1.4, 1.3, 1.1];
  const tailBase = pivot(hips, -1.2, -0.1, 0);
  tailBase.rotation.y = Math.PI; // local +X now points backward
  let parent = tailBase, r = 1.0;
  for (let i = 0; i < len.length; i++) {
    const tp = pivot(parent, i === 0 ? 0 : len[i - 1] * 0.95, 0, 0);
    const r2 = r * 0.78;
    mesh(tp, seg(r2, r, len[i]), i % 2 ? dark : hide);
    tp.userData.droop = i === 0 ? -0.3 : -0.06;
    tail.push(tp);
    parent = tp; r = r2;
  }
  // dorsal plates: along torso back and tail
  const plates = [];
  const plateG = cone(0.42, 1.1, 4);
  for (let i = 0; i < 4; i++) plates.push(mesh(torso, plateG, glow, [-1.0 + i * 0.05, 0.5 + i * 0.85, 0], [0, 0, 0.35 + i * 0.05], [0.8 + i * 0.12, 0.9 + i * 0.15, 0.4]));
  for (let i = 0; i < tail.length - 1; i++) plates.push(mesh(tail[i], plateG, glow, [len[i] * 0.5, 0.75 * (1 - i * 0.12), 0], [0, 0, -0.3], [0.9 - i * 0.12, 1.0 - i * 0.13, 0.4]));

  return finish(root, body, M, (c) => {
    const { s, ph, t, atk, spc } = c;
    const br = sin(t * 2.2) * 0.04;
    torso.rotation.z = -0.55 + br - atk * 0.15 + spc * 0.35;
    hips.position.y = 3.4 + Math.abs(sin(ph)) * 0.25 * s - s * 0.15;
    hips.rotation.x = sin(ph) * 0.06 * s;
    neck.rotation.z = br * 0.5 - spc * 0.2 - atk * 0.15;
    head.rotation.z = 0.45 + spc * 0.5 + atk * 0.1;
    jaw.rotation.z = -Math.max(atk * 0.6, spc * 0.9, 0.04 + br * 0.5);
    breathGlow.visible = atk > 0.3 || spc > 0.3;
    breathGlow.scale.setScalar(0.6 + Math.max(atk, spc) * 0.8 + sin(t * 40) * 0.1);
    for (const L of legs) {
      const a = sin(ph + (L.sd > 0 ? 0 : Math.PI));
      L.hip.rotation.z = a * 0.65 * s;
      L.knee.rotation.z = -Math.max(0, -cos(ph + (L.sd > 0 ? 0 : Math.PI))) * 0.9 * s;
      L.foot.rotation.z = -L.hip.rotation.z - L.knee.rotation.z;
    }
    for (const A of arms) {
      A.sh.rotation.z = 0.3 + sin(ph + (A.sd > 0 ? Math.PI : 0)) * 0.3 * s + spc * 0.9 + br;
      A.sh.rotation.x = A.sd * (-0.15 - spc * 0.6);
    }
    for (let i = 0; i < tail.length; i++) {
      tail[i].rotation.y = sin(t * 2.4 - i * 0.7 + ph * 0.5) * (0.1 + s * 0.1);
      tail[i].rotation.z = tail[i].userData.droop + (i === 0 ? spc * 0.3 : 0);
    }
    const pulse = 0.75 + 0.25 * sin(t * 3) + atk * 0.6 + spc;
    for (let i = 0; i < plates.length; i++) plates[i].scale.y = (0.9 + (i % 4) * 0.05) * (0.9 + 0.1 * sin(t * 6 - i * 0.6) * (atk + spc));
    glow.emissive.setRGB(0.49 * pulse, 1.0 * Math.min(1.3, pulse), 0.13 * pulse);
    glow.userData.baseEmissive.copy(glow.emissive);
  }, { shadow: 3.2, baseSpeed: 9, walkFreq: 1.4 });
}
