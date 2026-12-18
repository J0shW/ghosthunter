// LUMEN, the giant moth: pale lunar wings with glowing cyan veins and
// eyespots, a fur collar, feathered antennae. Hovers; flies over buildings.
import * as THREE from 'three';
import { makeMats, mesh, pivot, finish, geo, box, limb, seg, cone, sph, ico, sin, cos } from './kit.js';

function wingGeo(key, pts) {
  return geo(key, () => {
    const sh = new THREE.Shape();
    sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    sh.closePath();
    return new THREE.ShapeGeometry(sh).rotateX(Math.PI / 2); // x forward, y outward -> +Z
  });
}
const FORE = [[0.7, 0], [2.1, 2.2], [2.6, 5.0], [1.9, 7.2], [0.4, 7.4], [-0.7, 5.6], [-1.0, 2.6], [-0.5, 0]];
const HIND = [[-0.2, 0], [-0.6, 2.2], [-1.4, 4.6], [-3.0, 5.4], [-4.3, 4.2], [-4.1, 2.0], [-2.6, 0.6], [-1.1, 0]];

export function buildLumen() {
  const M = makeMats();
  const side = THREE.DoubleSide;
  const wingM = M(0xcfc8e8, 0x1a1430, { side }), wingM2 = M(0x9a8cc8, 0x100c24, { side });
  const fur = M(0xf2eef8, 0x201c30), body = M(0x6a5a8a), bodyD = M(0x3e3458);
  const glow = M(0x80fff0, 0x30e0ff, { side }), glow2 = M(0xff9ae0, 0xd040b0, { side }), eyeM = M(0x80f8ff, 0x20b0ff);
  const root = new THREE.Group();
  const bodyG = pivot(root);
  const core = pivot(bodyG, 0, 0, 0);
  core.rotation.z = 0.12;

  // thorax + fur collar + abdomen
  mesh(core, sph(1.15, 8, 6), body, [0, 0, 0], null, [1.25, 1, 1]);
  mesh(core, ico(1.2, 0), fur, [0.6, 0.25, 0], null, [0.9, 1.0, 1.25]);
  const abdomen = pivot(core, -1.1, -0.1, 0);
  abdomen.rotation.y = Math.PI;
  const abd = [];
  let par = abdomen, r = 1.0;
  for (let i = 0; i < 5; i++) {
    const p = pivot(par, i ? 0.85 : 0, 0, 0);
    mesh(p, seg(r * 0.82, r, 0.95), i % 2 ? bodyD : body);
    mesh(p, box(0.2, r * 1.6, r * 1.6), fur, [0.05, 0, 0]);
    abd.push(p); par = p; r *= 0.82;
  }
  // head
  const head = pivot(core, 1.5, 0.3, 0);
  mesh(head, sph(0.6, 7, 5), body);
  mesh(head, sph(0.42, 6, 5), eyeM, [0.35, 0.1, 0.42]);
  mesh(head, sph(0.42, 6, 5), eyeM, [0.35, 0.1, -0.42]);
  // feathered antennae
  const ants = [];
  for (const sd of [1, -1]) {
    const a = pivot(head, 0.3, 0.45, sd * 0.25);
    a.rotation.set(sd * -0.5, 0, -0.5);
    mesh(a, limb(0.06, 0.04, 2.6, 4), bodyD, null, [Math.PI, 0, 0]);
    for (let k = 0; k < 5; k++) mesh(a, box(0.05, 0.05, 0.9 - k * 0.12), fur, [0, 0.5 + k * 0.45, 0]);
    ants.push(a);
  }
  // dangling legs
  const legs = [];
  for (let k = 0; k < 3; k++) for (const sd of [1, -1]) {
    const l = pivot(core, 0.6 - k * 0.6, -0.8, sd * 0.6);
    l.rotation.x = sd * 0.5;
    mesh(l, limb(0.09, 0.06, 1.4, 4), bodyD);
    legs.push(l);
  }

  // wings: pivots at the thorax sides, mirrored with a negative scale
  const wings = [];
  for (const sd of [1, -1]) {
    const pv = pivot(core, 0, 0.3, sd * 0.7);
    const holder = pivot(pv); holder.scale.z = sd;
    const fw = pivot(holder, 0.1, 0, 0);
    mesh(fw, wingGeo('lumenFore', FORE), wingM);
    // veins + eyespot
    mesh(fw, box(0.12, 0.06, 6.6), glow, [0.6, 0.04, 3.6], [0, 0.18, 0]);
    mesh(fw, box(0.08, 0.05, 4.2), glow, [-0.2, 0.04, 3.4], [0, -0.25, 0]);
    mesh(fw, geo('lumenSpot', () => new THREE.CircleGeometry(0.85, 10).rotateX(-Math.PI / 2)), wingM2, [0.95, 0.06, 5.0]);
    mesh(fw, geo('lumenSpot2', () => new THREE.CircleGeometry(0.5, 10).rotateX(-Math.PI / 2)), glow, [0.95, 0.09, 5.0]);
    const hw = pivot(holder, -0.2, -0.05, 0);
    mesh(hw, wingGeo('lumenHind', HIND), wingM2);
    mesh(hw, geo('lumenSpot', () => null), wingM, [-2.7, 0.06, 3.3]);
    mesh(hw, geo('lumenSpot2', () => null), glow2, [-2.7, 0.09, 3.3]);
    mesh(hw, box(3.4, 0.05, 0.1), glow2, [-2.4, 0.04, 1.9], [0, 0.55, 0]);
    wings.push({ pv, fw, hw, sd });
  }
  // a little pollen glow under the body
  const halo = mesh(core, ico(0.5, 0), glow, [0, -1.0, 0]);

  const c0 = finish(root, bodyG, M, (c) => {
    const { s, t, atk, spc, p } = c;
    const rate = 5 + s * 4 + spc * 6;
    const fl = sin(t * rate);
    c.hover = (p ? p.y : 5) + fl * 0.35 + 0.2;
    core.rotation.z = 0.12 + s * 0.18 - atk * 0.1;
    core.rotation.x = p ? -p.turn * 0.25 : 0; // bank into turns
    for (const W of wings) {
      const up = fl * (0.55 + spc * 0.25) + 0.15;
      W.pv.rotation.x = -W.sd * up;
      W.hw.rotation.x = -fl * 0.12; // hind wing lags a bit
      W.fw.rotation.y = -W.sd * (atk * 0.35 + s * 0.12) * 0; // keep planar
      W.pv.rotation.y = W.sd * (-0.15 * s + atk * 0.25);
    }
    for (let i = 0; i < abd.length; i++) abd[i].rotation.z = sin(t * 2 - i * 0.5) * 0.06 - 0.04;
    for (const a of ants) a.rotation.z = -0.5 + sin(t * 3) * 0.08 - s * 0.3;
    for (let i = 0; i < legs.length; i++) legs[i].rotation.z = -0.3 - s * 0.6 + sin(t * 4 + i) * 0.1;
    const g = 0.8 + 0.2 * sin(t * 2.5) + atk * 0.5 + spc;
    glow.emissive.setRGB(0.19 * g, 0.88 * g, 1.0 * g); glow.userData.baseEmissive.copy(glow.emissive);
    halo.scale.setScalar(0.6 + 0.3 * sin(t * 7) + spc);
  }, { shadow: 4.2, baseSpeed: 10, walkFreq: 1 });
  return c0;
}
