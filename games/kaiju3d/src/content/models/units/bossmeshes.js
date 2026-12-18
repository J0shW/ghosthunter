// Custom meshes for mini bosses and the final boss. Each builder returns
// { root, ...namedParts } ; every boss gets its own material (hit flash).
// Geometry is cached per builder (built once, shared between runs).
// Models face +X. OWNER: enemies & bosses agent.
import * as THREE from 'three';
import { build, geo as g, C, bossMaterial } from './kit.js';

const PI = Math.PI, H = PI / 2;
const cache = {};
const once = (k, f) => cache[k] || (cache[k] = f());
function M(geom, mat, parent, pos, rot) {
  const m = new THREE.Mesh(geom, mat);
  if (pos) m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  parent.add(m);
  return m;
}
function G3(parent, pos) { const o = new THREE.Group(); if (pos) o.position.set(...pos); parent.add(o); return o; }

// ------------------------------------------------------------ SIEGE CRAWLER
export function crawlerMesh() {
  const mat = bossMaterial();
  const geo = once('crawler', () => ({
    hull: build([
      ...[-1, 1].flatMap((s) => [
        [g.box(10, 2.0, 2.2), C.black, [0, 1.0, s * 3.4]],
        [g.box(10.4, 0.5, 2.3), C.steelD, [0, 2.1, s * 3.4]],
        ...[-4, -2, 0, 2, 4].map((x) => [g.cyl(0.8, 0.8, 2.3, 8), C.steelD, [x, 0.9, s * 3.4], [H, 0, 0]]),
        [g.box(9.6, 0.25, 0.1), C.hazard, [0, 2.0, s * 4.56], 0, 1, 0.5],
      ]),
      [g.box(9, 2.4, 5), C.olive, [0, 2.4, 0]],
      [g.box(2.4, 1.6, 5), C.oliveD, [4.6, 2.0, 0], [0, 0, 0.55]],
      [g.box(3.4, 1.2, 3.2), C.oliveD, [-3.2, 4.0, 0]], // mine launcher deck
      ...[-1, 0, 1].flatMap((i) => [[g.cyl(0.35, 0.35, 0.4, 8), C.glowR, [-3.2 + i * 0.95, 4.65, 0.7], 0, 1, 1.8], [g.cyl(0.35, 0.35, 0.4, 8), C.glowR, [-3.2 + i * 0.95, 4.65, -0.7], 0, 1, 1.8]]),
      [g.box(0.2, 0.5, 4.4), C.glowA, [5.75, 2.4, 0], 0, 1, 2], // front light bar
      [g.box(9, 0.2, 0.1), C.glowR, [0, 3.0, 2.52], 0, 1, 1.2],
      [g.box(9, 0.2, 0.1), C.glowR, [0, 3.0, -2.52], 0, 1, 1.2],
    ]),
    turret: build([
      [g.cyl(2.2, 2.6, 1.6, 8), C.oliveD, [0, 0, 0]],
      [g.box(2.4, 1.0, 2.6), C.olive, [-0.6, 0.9, 0]],
      [g.box(0.4, 0.3, 2.2), C.glowR, [1.0, 0.5, 0], 0, 1, 2],
      [g.sph(0.35, 6, 4), C.glowA, [-1.2, 1.6, 0.8], 0, 1, 1.5],
    ]),
    barrel: build([
      [g.cyl(0.32, 0.4, 5.5, 8), C.steelD, [2.75, 0, 0], [0, 0, H]],
      [g.cyl(0.55, 0.55, 0.8, 8), C.black, [5.6, 0, 0], [0, 0, H]],
      [g.cyl(0.25, 0.25, 0.1, 8), C.glowA, [6.02, 0, 0], [0, 0, H], 1, 2],
    ]),
  }));
  const root = new THREE.Group();
  M(geo.hull, mat, root);
  const turret = G3(root, [0.8, 4.4, 0]);
  M(geo.turret, mat, turret);
  const b1 = M(geo.barrel, mat, turret, [0.6, 0.3, 0.8]);
  const b2 = M(geo.barrel, mat, turret, [0.6, 0.3, -0.8]);
  return { root, turret, barrels: [b1, b2] };
}

// ------------------------------------------------------------ SKY FORTRESS
export function fortressMesh() {
  const mat = bossMaterial();
  const geo = once('fortress', () => ({
    hull: build([
      [g.box(10, 2.2, 4.2), C.steelD, [0, 0, 0]],
      [g.cone(2.1, 3, 6), C.steel, [6.4, 0, 0], [0, 0, -H]],
      [g.box(4, 1.2, 3), 0x5a6478, [-1, 1.6, 0]], // bridge
      [g.box(0.6, 0.3, 2.6), C.glowC, [0.9, 1.9, 0], 0, 1, 1.5],
      [g.box(3, 0.5, 12), C.steel, [-0.5, 0.2, 0]], // wing spars
      [g.box(6, 0.3, 3), C.black, [0, -1.2, 0]], // hangar bay
      [g.box(5.4, 0.12, 2.4), C.glowA, [0, -1.36, 0], 0, 1, 1.6],
      [g.box(1.6, 2.2, 0.3), C.steelD, [-4.6, 1.6, 1.2]],
      [g.box(1.6, 2.2, 0.3), C.steelD, [-4.6, 1.6, -1.2]],
      [g.box(0.8, 0.8, 0.8), C.black, [3, -1.3, 1.6]], // flak turrets
      [g.box(0.8, 0.8, 0.8), C.black, [3, -1.3, -1.6]],
      [g.box(0.8, 0.8, 0.8), C.black, [-3, -1.3, 1.6]],
      [g.box(0.8, 0.8, 0.8), C.black, [-3, -1.3, -1.6]],
      [g.sph(0.3, 6, 4), C.glowR, [-5, 0.5, 0], 0, 1, 2],
      ...[[2.5, 6], [2.5, -6], [-3.5, 6], [-3.5, -6]].map(([x, z]) => [g.cyl(1.3, 1.5, 1.0, 8), C.steelD, [x, 0.2, z]]), // nacelles
      ...[[2.5, 6], [2.5, -6], [-3.5, 6], [-3.5, -6]].map(([x, z]) => [g.cyl(0.9, 0.9, 0.3, 8), C.glowC, [x, -0.4, z], 0, 1, 1.2]),
    ]),
    rotor: build([
      [g.box(5.2, 0.12, 0.45), C.steel],
      [g.box(0.45, 0.12, 5.2), C.steel],
      [g.cyl(0.4, 0.4, 0.4, 6), C.black],
    ]),
  }));
  const root = new THREE.Group();
  const body = G3(root);
  M(geo.hull, mat, body);
  const rotors = [[2.5, 6], [2.5, -6], [-3.5, 6], [-3.5, -6]].map(([x, z]) => M(geo.rotor, mat, body, [x, 0.9, z]));
  return { root, body, rotors };
}

// ------------------------------------------------------------ HOPLITE TWINS (lance / mortar)
function hopliteGeo(kind) {
  const accent = kind === 'lance' ? C.glowC : C.glowA;
  const armor = kind === 'lance' ? 0x5a6e8c : 0x8c6a4a;
  return {
    pelvis: build([[g.box(1.6, 1.0, 2.2), C.steelD], [g.box(0.3, 0.3, 1.6), accent, [0.8, 0, 0], 0, 1, 1.2]]),
    leg: build([
      [g.box(0.9, 2.2, 0.9), armor, [0, -1.1, 0]],
      [g.box(0.8, 2.2, 0.8), C.steelD, [0.2, -3.0, 0]],
      [g.box(1.8, 0.5, 1.1), C.black, [0.4, -4.1, 0]],
      [g.sph(0.5, 6, 4), C.steel, [0, -2.1, 0]],
    ]),
    torso: build([
      [g.box(2.2, 2.4, 3.0), armor, [0, 1.4, 0]],
      [g.box(1.2, 1.2, 1.4), C.steel, [0.6, 3.2, 0]], // head
      [g.box(0.2, 0.35, 1.2), accent, [1.22, 3.3, 0], 0, 1, 2],
      [g.box(0.4, 0.8, 0.9), accent, [1.1, 1.4, 0], 0, 1, 1.4], // core
      [g.box(1.4, 1.0, 1.2), C.steelD, [-0.2, 2.6, 1.9]], // shoulders
      [g.box(1.4, 1.0, 1.2), C.steelD, [-0.2, 2.6, -1.9]],
    ]),
    arm: kind === 'lance' ? build([
      [g.box(0.8, 2.0, 0.8), C.steelD, [0, -0.9, 0]],
      [g.box(4.5, 0.4, 0.3), C.steel, [1.8, -2.0, 0]], // lance blade
      [g.box(4.0, 0.15, 0.32), C.glowC, [2.0, -2.0, 0], 0, 1, 2],
    ]) : build([
      [g.box(0.8, 2.0, 0.8), C.steelD, [0, -0.9, 0]],
      [g.box(1.6, 1.4, 1.4), C.black, [0.4, -2.1, 0]], // rocket box
      ...[[-0.3, -0.3], [-0.3, 0.3], [0.3, -0.3], [0.3, 0.3]].map(([y, z]) => [g.cyl(0.18, 0.18, 0.1, 6), accent, [1.22, -2.1 + y, z], [0, 0, H], 1, 2]),
    ]),
    back: kind === 'lance' ? build([[g.box(0.6, 2.4, 0.4), C.steelD, [-1.3, 2.5, 0.8], [0.3, 0, 0]], [g.box(0.6, 2.4, 0.4), C.steelD, [-1.3, 2.5, -0.8], [-0.3, 0, 0]], [g.sph(0.3, 6, 4), accent, [-1.3, 3.8, 1.2], 0, 1, 2], [g.sph(0.3, 6, 4), accent, [-1.3, 3.8, -1.2], 0, 1, 2]])
      : build([[g.box(1.6, 1.8, 2.4), C.oliveD, [-1.6, 2.2, 0]], [g.cyl(0.45, 0.45, 2.2, 8), C.steelD, [-1.6, 3.8, 0.6], [0, 0, 0.3]], [g.cyl(0.45, 0.45, 2.2, 8), C.steelD, [-1.6, 3.8, -0.6], [0, 0, 0.3]], [g.cyl(0.3, 0.3, 0.1, 8), accent, [-1.95, 4.9, 0.6], [0, 0, 0.3], 1, 2]]),
  };
}
export function hopliteMesh(kind) {
  const mat = bossMaterial();
  const geo = once('hop' + kind, () => hopliteGeo(kind));
  const root = new THREE.Group();
  const hip = G3(root, [0, 4.6, 0]);
  M(geo.pelvis, mat, hip);
  const legs = [1, -1].map((s) => { const l = G3(hip, [0, -0.2, s * 0.9]); M(geo.leg, mat, l); return l; });
  const torso = G3(hip, [0, 0.4, 0]);
  M(geo.torso, mat, torso);
  M(geo.back, mat, torso);
  const arms = [1, -1].map((s) => { const a = G3(torso, [0, 2.6, s * 2.0]); M(geo.arm, mat, a); return a; });
  return { root, hip, legs, torso, arms };
}

// ------------------------------------------------------------ RAILGUN WALKER
export function railMesh() {
  const mat = bossMaterial();
  const geo = once('rail', () => ({
    body: build([
      [g.box(3.2, 2.2, 3.4), 0x5c6470, [0, 0, 0]],
      [g.box(1.4, 1.0, 1.6), C.steelD, [1.8, 0.4, 0]],
      [g.box(0.2, 0.3, 1.3), C.glowC, [2.52, 0.5, 0], 0, 1, 2.2], // sensor slit
      [g.box(2.4, 0.6, 4.4), C.steelD, [-0.4, -1.1, 0]],
      [g.box(1.2, 1.4, 1.2), C.navy, [-1.4, 0.4, 2.0]],
      [g.box(1.2, 1.4, 1.2), C.navy, [-1.4, 0.4, -2.0]],
    ]),
    gun: build([
      [g.box(9.0, 0.55, 0.5), C.steelD, [3.0, 0, 0.45]],
      [g.box(9.0, 0.55, 0.5), C.steelD, [3.0, 0, -0.45]],
      [g.box(3.4, 1.4, 1.8), C.navy, [-1.6, 0, 0]],
      ...[0, 1.6, 3.2, 4.8, 6.4].map((x) => [g.tor(0.75, 0.16, 4, 10), C.glowC, [x, 0, 0], [0, H, 0], 1, 1.6]),
      [g.box(8.5, 0.15, 0.25), C.glowC, [3.2, 0, 0], 0, 1, 2.4],
    ]),
    thigh: build([[g.box(1.0, 3.2, 1.0), C.steel, [0, -1.6, 0]], [g.sph(0.7, 6, 4), C.steelD]]),
    shin: build([[g.box(0.9, 3.4, 0.9), C.steelD, [0, -1.7, 0]], [g.box(2.4, 0.5, 1.6), C.black, [0.5, -3.5, 0]], [g.box(0.15, 0.4, 0.6), C.glowC, [1.3, -1.0, 0], 0, 1, 1.5]]),
  }));
  const root = new THREE.Group();
  const hip = G3(root, [0, 6.4, 0]);
  M(geo.body, mat, hip);
  const gun = G3(hip, [0, 1.6, 0]);
  M(geo.gun, mat, gun);
  const legs = [1, -1].map((s) => {
    const thigh = G3(hip, [0, -0.8, s * 2.1]);
    M(geo.thigh, mat, thigh);
    const shin = G3(thigh, [0, -3.0, 0]);
    M(geo.shin, mat, shin);
    return { thigh, shin };
  });
  root.scale.setScalar(1.2);
  return { root, hip, gun, legs };
}

// ------------------------------------------------------------ DRILL WYRM (burrower)
export function wyrmMesh() {
  const mat = bossMaterial();
  const geo = once('wyrm', () => ({
    head: build([
      [g.box(3.4, 2.8, 3.0), C.sand, [0, 0, 0]],
      [g.box(1.0, 0.4, 2.6), C.glowR, [1.2, 0.9, 0], 0, 1, 2],
      [g.box(2.0, 0.6, 3.6), C.steelD, [-0.4, -1.2, 0]],
      [g.box(0.6, 1.0, 0.4), C.hazard, [0, 1.6, 0.9], 0, 1, 0.5],
      [g.box(0.6, 1.0, 0.4), C.hazard, [0, 1.6, -0.9], 0, 1, 0.5],
    ]),
    drill: build([
      [g.cone(1.6, 4.2, 8), C.steel, [0, 2.1, 0]],
      [g.tor(1.2, 0.18, 4, 10), C.glowA, [0, 1.0, 0], [H, 0, 0], 1, 1.4],
      [g.tor(0.7, 0.14, 4, 10), C.glowA, [0, 2.4, 0], [H, 0, 0], 1, 1.4],
    ]),
    seg: build([
      [g.cyl(1.4, 1.4, 2.2, 8), C.sand, [0, 0, 0], [0, 0, H]],
      [g.cyl(1.55, 1.55, 0.4, 8), C.steelD, [0.9, 0, 0], [0, 0, H]],
      [g.box(0.5, 0.4, 3.4), C.glowR, [0, 0.9, 0], 0, 1, 1],
      [g.cone(0.4, 1.0, 5), C.steelD, [0, 1.6, 0]],
    ]),
  }));
  const root = new THREE.Group();
  const head = G3(root, [0, 1.8, 0]);
  M(geo.head, mat, head);
  const drill = G3(head, [1.7, 0, 0], [0, 0, -H]);
  drill.rotation.z = -H;
  M(geo.drill, mat, drill);
  const segs = [];
  for (let i = 0; i < 6; i++) { const s = G3(root, [-(i + 1) * 2.4, 1.6, 0]); s.scale.setScalar(1 - i * 0.08); M(geo.seg, mat, s); segs.push(s); }
  return { root, head, drill, segs };
}

// ------------------------------------------------------------ OMEGA COLOSSUS (final boss, ~15 u tall)
export function omegaMesh() {
  const mat = bossMaterial();
  const RED = 0xc83a30, GM = 0x8a93a3, GM2 = 0x4a505c, AMB = 0xffa030;
  const geo = once('omega', () => ({
    pelvis: build([[g.box(3.4, 2.0, 4.6), GM], [g.box(1.2, 1.4, 1.6), RED, [1.5, -0.4, 0]], [g.box(0.2, 0.5, 1.2), AMB, [2.15, -0.4, 0], 0, 1, 1.5]]),
    thigh: build([[g.box(2.0, 4.6, 2.0), GM, [0, -2.3, 0]], [g.box(2.2, 1.6, 2.2), RED, [0.1, -1.2, 0]], [g.sph(1.1, 8, 6), GM2]]),
    shin: build([
      [g.box(1.8, 4.8, 1.9), GM2, [0, -2.4, 0]],
      [g.box(2.1, 2.6, 2.2), GM, [0.3, -1.6, 0]], // knee armor
      [g.box(0.2, 1.6, 0.8), AMB, [1.4, -1.6, 0], 0, 1, 1.6],
      [g.box(4.0, 1.0, 2.8), GM2, [0.7, -5.0, 0]], // foot
      [g.box(1.2, 0.5, 2.9), RED, [2.3, -4.6, 0]],
    ]),
    torso: build([
      [g.box(4.6, 5.0, 7.0), GM, [0, 2.6, 0]],
      [g.box(2.4, 3.4, 4.4), RED, [1.6, 2.8, 0]], // chest plate
      [g.ico(1.0, 0), AMB, [2.85, 3.0, 0], 0, 1, 2.5], // reactor core
      [g.tor(1.25, 0.2, 4, 10), GM2, [2.85, 3.0, 0], [0, H, 0]],
      [g.box(3.4, 1.4, 5.0), GM2, [0, -0.2, 0]], // waist
      [g.box(2.4, 2.0, 2.4), GM, [0.6, 6.2, 0]], // neck/head base
      [g.box(2.2, 1.8, 2.2), GM2, [0.9, 7.6, 0]], // head
      [g.box(0.2, 0.35, 0.5), AMB, [2.02, 7.8, -0.65], 0, 1, 2.5], // three eyes
      [g.box(0.2, 0.35, 0.5), AMB, [2.02, 7.8, 0], 0, 1, 2.5],
      [g.box(0.2, 0.35, 0.5), AMB, [2.02, 7.8, 0.65], 0, 1, 2.5],
      [g.box(1.6, 0.5, 2.6), RED, [0.6, 8.6, 0]], // brow crest (flat)
      [g.box(2.6, 4.2, 1.4), GM2, [-2.6, 3.4, 1.8]], // back reactor stacks
      [g.box(2.6, 4.2, 1.4), GM2, [-2.6, 3.4, -1.8]],
      [g.cyl(0.55, 0.55, 0.3, 8), AMB, [-2.6, 5.6, 1.8], 0, 1, 2.2],
      [g.cyl(0.55, 0.55, 0.3, 8), AMB, [-2.6, 5.6, -1.8], 0, 1, 2.2],
      [g.box(0.3, 0.3, 6.8), AMB, [2.32, 0.4, 0], 0, 1, 1.0],
    ]),
    pod: build([ // shoulder missile pod
      [g.box(3.2, 2.2, 2.6), GM],
      [g.box(0.4, 2.4, 2.8), RED, [-1.4, 0, 0]],
      ...[-0.6, 0, 0.6].flatMap((y) => [-0.7, 0, 0.7].map((z) => [g.cyl(0.24, 0.24, 0.1, 6), 0xff4020, [1.62, y, z], [0, 0, H], 1, 2])),
    ]),
    armL: build([ // laser arm cannon
      [g.sph(1.2, 8, 6), GM2],
      [g.box(1.8, 3.6, 1.8), GM, [0, -2.2, 0]],
      [g.box(5.0, 1.8, 1.8), GM2, [2.0, -4.4, 0]],
      [g.cyl(0.7, 0.9, 2.0, 8), GM, [5.0, -4.4, 0], [0, 0, H]],
      [g.cyl(0.5, 0.5, 0.2, 8), 0xff3060, [6.05, -4.4, 0], [0, 0, H], 1, 2.5],
      [g.box(3.6, 0.25, 1.85), 0xff3060, [2.2, -3.5, 0], 0, 1, 1.4],
    ]),
    armR: build([ // crusher fist
      [g.sph(1.2, 8, 6), GM2],
      [g.box(1.8, 3.6, 1.8), GM, [0, -2.2, 0]],
      [g.box(2.0, 3.0, 2.0), RED, [0.2, -5.0, 0]],
      [g.box(2.8, 2.4, 2.8), GM2, [0.3, -7.2, 0]],
      [g.box(0.3, 0.6, 2.4), AMB, [1.75, -7.0, 0], 0, 1, 1.8],
    ]),
    thruster: build([[g.cone(1.2, 3.0, 8), AMB, [0, -1.5, 0], [PI, 0, 0], 1, 2.5]]),
  }));
  const root = new THREE.Group();
  const hip = G3(root, [0, 9.6, 0]);
  M(geo.pelvis, mat, hip);
  const legs = [1, -1].map((s) => {
    const thigh = G3(hip, [0, -0.6, s * 1.9]);
    M(geo.thigh, mat, thigh);
    const shin = G3(thigh, [0, -4.4, 0]);
    M(geo.shin, mat, shin);
    return { thigh, shin };
  });
  const torso = G3(hip, [0, 1.2, 0]);
  M(geo.torso, mat, torso);
  const pods = [1, -1].map((s) => M(geo.pod, mat, torso, [-0.4, 6.4, s * 4.4]));
  const armL = G3(torso, [0, 4.6, -4.6]); M(geo.armL, mat, armL);
  const armR = G3(torso, [0, 4.6, 4.6]); M(geo.armR, mat, armR);
  const thrusters = [1, -1].map((s) => { const t = M(geo.thruster, mat, torso, [-2.6, 1.0, s * 1.8]); t.visible = false; return t; });
  return { root, hip, legs, torso, pods, armL, armR, thrusters };
}
