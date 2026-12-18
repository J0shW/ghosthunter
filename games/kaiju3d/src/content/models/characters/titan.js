// TITAN-9, the siege mecha: gunmetal hull, hazard-orange trim, a single slit
// visor, shoulder missile pods, a chest reactor and three hex armor plates.
import * as THREE from 'three';
import { makeMats, mesh, pivot, finish, geo, box, limb, cyl, cone, sph, sin, cos } from './kit.js';

export function buildTitan() {
  const M = makeMats();
  const hull = M(0x8a95a2, 0x080a0c), hullD = M(0x4c5560, 0x040506), trim = M(0xf08a20, 0x301400), joint = M(0x22262c);
  const visor = M(0xff5030, 0xff2a10), reactor = M(0x70e8ff, 0x20c0ff), plateM = M(0x9adfff, 0x2a7aa0);
  const thrust = M(0x80d8ff, 0x40a0ff), podHole = M(0xffc060, 0xff6000);
  const root = new THREE.Group();
  const body = pivot(root);

  const hips = pivot(body, 0, 3.4, 0);
  mesh(hips, box(1.6, 0.9, 2.4), hullD);
  mesh(hips, box(0.9, 1.0, 1.0), trim, [0.6, -0.3, 0]);
  const torso = pivot(hips, 0, 0.5, 0);
  mesh(torso, box(2.2, 2.4, 3.2), hull, [0, 1.4, 0]);
  mesh(torso, box(0.5, 1.4, 2.4), hullD, [1.15, 1.2, 0]);
  mesh(torso, box(2.0, 0.25, 3.3), trim, [0, 0.35, 0]);
  const core = mesh(torso, geo('titanCore', () => new THREE.CylinderGeometry(0.55, 0.55, 0.3, 6).rotateZ(Math.PI / 2)), reactor, [1.42, 1.5, 0]);
  // back thrusters
  const thrusters = [];
  for (const z of [-0.8, 0.8]) {
    mesh(torso, cyl(0.45, 0.6, 1.2, 6), hullD, [-1.4, 1.6, z], [0, 0, Math.PI / 2]);
    const f = mesh(torso, cone(0.4, 1.4, 6), thrust, [-2.0, 1.6, z], [0, 0, Math.PI / 2]);
    thrusters.push(f);
  }
  // head
  const head = pivot(torso, 0.2, 2.75, 0);
  mesh(head, box(1.1, 0.8, 1.1), hull, [0, 0.35, 0]);
  mesh(head, box(0.2, 0.2, 0.95), visor, [0.56, 0.42, 0]);
  mesh(head, box(0.7, 0.2, 1.2), hullD, [0, 0.82, 0]);
  mesh(head, cone(0.06, 1.2, 3), joint, [-0.3, 0.8, 0.45]);
  // armor plates (visible per p.plates)
  const plates = [];
  const hexG = geo('titanHex', () => new THREE.CylinderGeometry(0.55, 0.55, 0.18, 6).rotateZ(Math.PI / 2));
  plates.push(mesh(torso, hexG, plateM, [1.42, 1.5, 1.05]));
  plates.push(mesh(torso, hexG, plateM, [1.42, 1.5, -1.05]));
  plates.push(mesh(torso, hexG, plateM, [1.3, 0.55, 0], null, [1, 0.8, 0.8]));

  // shoulders with missile pods
  const pods = [];
  for (const sd of [1, -1]) {
    const sp = pivot(torso, -0.1, 2.5, sd * 2.0);
    mesh(sp, box(1.7, 1.1, 1.3), hullD);
    mesh(sp, box(1.75, 0.2, 1.35), trim, [0, -0.45, 0]);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) mesh(sp, box(0.1, 0.28, 0.28), podHole, [0.88, 0.22 - a * 0.42, -0.3 + b * 0.6]);
    pods.push(sp);
  }
  // arms with forearm cannons
  const arms = [];
  for (const sd of [1, -1]) {
    const sh = pivot(torso, 0, 1.9, sd * 2.0);
    mesh(sh, sph(0.55, 6, 4), joint);
    mesh(sh, limb(0.45, 0.42, 1.5, 6), hull, [0, -0.2, 0]);
    const el = pivot(sh, 0, -1.7, 0);
    el.rotation.z = 0.9;
    mesh(el, box(0.95, 1.8, 0.95), hullD, [0, -0.8, 0]);
    mesh(el, cyl(0.25, 0.25, 0.8, 6), joint, [0, -1.95, 0]);
    mesh(el, box(1.0, 0.2, 1.0), trim, [0, -0.25, 0]);
    arms.push({ sh, el, sd });
  }
  // legs
  const legs = [];
  for (const sd of [1, -1]) {
    const hip = pivot(hips, 0, -0.3, sd * 0.95);
    mesh(hip, box(1.0, 1.6, 0.9), hull, [0, -0.7, 0]);
    const knee = pivot(hip, 0, -1.5, 0);
    mesh(knee, sph(0.45, 6, 4), joint);
    mesh(knee, box(1.1, 1.6, 1.0), hullD, [0, -0.75, 0]);
    mesh(knee, box(0.25, 0.9, 0.7), trim, [0.58, -0.6, 0]);
    const foot = pivot(knee, 0, -1.5, 0);
    mesh(foot, box(1.9, 0.4, 1.2), hull, [0.25, -0.15, 0]);
    legs.push({ hip, knee, foot, sd });
  }

  let recoil = 0, lastAtk = 0, podSide = 0;
  return finish(root, body, M, (c) => {
    const { s, ph, t, atk, spc, dt, p } = c;
    if (p && p.attackT > lastAtk + 0.01) { recoil = 1; podSide = 1 - podSide; }
    lastAtk = p ? p.attackT : 0;
    recoil = Math.max(0, recoil - dt * 6);
    const step = Math.abs(sin(ph));
    hips.position.y = 3.4 - step * 0.2 * s + sin(t * 1.5) * 0.03;
    torso.rotation.y = sin(ph) * 0.08 * s;
    torso.rotation.z = -0.05 * s - recoil * 0.05;
    for (let i = 0; i < pods.length; i++) {
      pods[i].position.x = -0.1 - (i === podSide ? recoil * 0.35 : 0);
      pods[i].rotation.z = 0.15 + spc * 0.25;
    }
    for (const L of legs) {
      const ph2 = ph + (L.sd > 0 ? 0 : Math.PI);
      L.hip.rotation.z = sin(ph2) * 0.45 * s;
      L.knee.rotation.z = -Math.max(0, -cos(ph2)) * 0.7 * s;
      L.foot.rotation.z = -L.hip.rotation.z - L.knee.rotation.z;
    }
    for (const A of arms) {
      A.sh.rotation.z = sin(ph + (A.sd > 0 ? Math.PI : 0)) * 0.3 * s + spc * 0.5;
      A.el.rotation.z = 0.9 + spc * 0.6;
      A.sh.rotation.x = A.sd * 0.08;
    }
    head.rotation.y = sin(t * 0.7) * 0.15 * (1 - s);
    const n = p ? (p.plates ?? 3) : 3;
    for (let i = 0; i < plates.length; i++) plates[i].visible = i < n;
    const od = spc;
    const k = 0.8 + 0.2 * sin(t * 4) + od * 1.2;
    reactor.emissive.setRGB(0.12 * k + od * 0.8, 0.75 * k, 1.0 * k - od * 0.4); reactor.userData.baseEmissive.copy(reactor.emissive);
    visor.emissive.setRGB(1, 0.16 + od * 0.6, 0.06); visor.userData.baseEmissive.copy(visor.emissive);
    const boost = Math.max(od, p && p.dashT > 0 ? 1 : 0, s * 0.3);
    for (const f of thrusters) { f.scale.set(1, 0.4 + boost * 1.2 + sin(t * 40) * 0.1 * boost, 1); f.visible = boost > 0.1; }
    core.rotation.x = t * (1 + od * 6);
  }, { shadow: 3.2, baseSpeed: 7.2, walkFreq: 1.1 });
}
