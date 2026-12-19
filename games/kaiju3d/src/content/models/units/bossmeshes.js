// Custom meshes for mini bosses and the final boss: hand-made PS1 silhouettes
// of the Japan Defense Corps' heavy hardware, textured from the shared units
// atlas (camo, numbers, roundels, hazard stripes), glowing (unlit-looking)
// eyes / cores as readable weak points. Each builder returns
// { root, ...namedParts }; every boss gets its own material (hit flash).
// Geometry is cached per builder (built once, shared between runs).
// Models face +X. Draw calls: crawler 4, fortress 5, hoplite 7 each,
// railgun 6, wyrm 8, omega 13. OWNER: enemies & bosses agent.
import * as THREE from 'three';
import { build, geo as g, C, bossMaterial } from './kit.js';

const PI = Math.PI, H = PI / 2;
const W = 0xffffff;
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

// decals: quads just off a face
const decZ = (tile, w, h, x, y, z, glow = 0) => [g.plane(w, h), W, [x, y, z], [0, z < 0 ? PI : 0, 0], 1, glow, tile];
const decZ2 = (tile, w, h, x, y, zAbs, glow) => [decZ(tile, w, h, x, y, zAbs, glow), decZ(tile, w, h, x, y, -zAbs, glow)];
const decX = (tile, w, h, x, y, z, glow = 0) => [g.plane(w, h), W, [x, y, z], [0, x > 0 ? H : -H, 0], 1, glow, tile];
const decTop = (tile, w, h, x, y, z, yaw = 0) => [g.plane(w, h), W, [x, y, z], [-H, 0, yaw], 1, 0, tile];
const camo = { t: 'camo', ts: 2.6 };
const camoK = { t: 'camoK', ts: 2.6 };
const camoS = { t: 'camoS', ts: 2.6 };
const slats = { t: 'slats', ts: 2.4 };
const panel = { t: 'panel', ts: 1.4 };
const hz = (n = 4) => ({ t: 'hazard', rep: [n, 1] });

// ------------------------------------------------------------ SIEGE CRAWLER
// a tracked land battleship: huge hazard-striped dozer ram, twin-gun turret,
// a deck of glowing mine tubes (its weak point)
export function crawlerMesh() {
  const mat = bossMaterial();
  const geo = once('crawler', () => ({
    hull: build([
      ...[-1, 1].flatMap((s) => [
        [g.box(10.4, 2.2, 2.2), C.steelD, [0, 1.1, s * 3.4], 0, 1, 0, { t: 'tread', ts: 0.9 }],
        [g.box(10.6, 0.5, 2.4), W, [0, 2.4, s * 3.4], 0, 1, 0, camo], // track guards
        [g.box(9.6, 0.36, 0.08), W, [0, 2.0, s * 4.62], 0, 1, 0.15, hz(14)],
      ]),
      [g.box(9.2, 2.6, 5.0), W, [-0.2, 2.6, 0], 0, 1, 0, camo], // hull
      [g.wedge(2.6, 2.0, 5.0, 0.35), W, [5.1, 2.2, 0], 0, 1, 0, camo], // glacis
      [g.wedge(1.0, 2.6, 9.6, 1, 1), W, [6.6, 1.3, 0], [0, 0, 0.35], 1, 0, hz(10)], // dozer ram
      [g.box(0.2, 0.4, 4.4), C.glowA, [6.0, 3.0, 0], 0, 1, 2, 'lamp'], // light bar
      [g.box(3.6, 1.3, 3.4), C.oliveD, [-3.2, 4.5, 0], 0, 1, 0, panel], // mine deck
      ...[-1, 0, 1].flatMap((i) => [-0.75, 0.75].map((z) => [g.cyl(0.38, 0.42, 0.5, 6), C.glowR, [-3.2 + i * 1.05, 5.3, z], 0, 1, 1.8, 'coreR'])),
      [g.box(3.7, 0.2, 3.5), W, [-3.2, 5.1, 0], 0, 1, 0, hz(6)],
      ...decZ2('roundel', 1.3, 1.3, 2.2, 3.2, 2.52),
      ...decZ2('b01', 1.3, 1.3, -0.6, 3.2, 2.52),
      [g.box(1.4, 1.2, 1.2), C.oliveD, [-5.2, 3.6, 1.6], 0, 1, 0, 'vent'], // exhausts
      [g.box(1.4, 1.2, 1.2), C.oliveD, [-5.2, 3.6, -1.6], 0, 1, 0, 'vent'],
      [g.box(0.2, 0.3, 0.3), C.glowR, [-5.0, 4.4, 2.3], 0, 1, 2],
      [g.box(0.2, 0.3, 0.3), C.glowR, [-5.0, 4.4, -2.3], 0, 1, 2],
    ]),
    turret: build([
      [g.wedge(5.0, 1.6, 4.2, 0.6, 0.85), W, [0, 0, 0], 0, 1, 0, camo],
      [g.box(1.8, 1.0, 2.6), C.oliveD, [-2.4, 0.1, 0], 0, 1, 0, 'vent'],
      [g.box(0.1, 0.36, 2.4), C.glowA, [1.12, 0.45, 0], [0, 0, 0.55], 1, 2, 'visorA'], // gunner slit
      [g.cyl(0.5, 0.55, 0.5, 6), C.oliveD, [-0.8, 1.0, 1.0]], // commander cupola
      [g.box(0.3, 0.3, 0.3), C.glowA, [-0.8, 1.35, 1.0], 0, 1, 2],
      ...decZ2('roundel', 1.2, 1.2, -0.6, 0, 2.05),
    ], { aoMin: 0.7 }),
    barrel: build([
      [g.cyl(0.3, 0.36, 5.5, 6), C.oliveD, [2.75, 0, 0], [0, 0, H], 1, 0, panel],
      [g.cyl(0.46, 0.46, 0.9, 6), C.oliveD, [2.2, 0, 0], [0, 0, H]], // fume extractor
      [g.box(0.9, 0.8, 0.8), C.black, [5.7, 0, 0], 0, 1, 0, 'grille'], // muzzle brake
      [g.box(0.06, 0.5, 0.5), C.glowA, [6.16, 0, 0], 0, 1, 2, 'core'],
    ], { ao: false }),
  }));
  const root = new THREE.Group();
  M(geo.hull, mat, root);
  const turret = G3(root, [0.8, 4.7, 0]);
  M(geo.turret, mat, turret);
  const b1 = M(geo.barrel, mat, turret, [0.6, 0.2, 0.8]);
  const b2 = M(geo.barrel, mat, turret, [0.6, 0.2, -0.8]);
  return { root, turret, barrels: [b1, b2] };
}

// ------------------------------------------------------------ SKY FORTRESS
// a flying gunship-carrier on four rotor nacelles; the glowing hangar bay
// underneath launches drones
export function fortressMesh() {
  const mat = bossMaterial();
  const NAC = [[2.5, 6], [2.5, -6], [-3.5, 6], [-3.5, -6]];
  const geo = once('fortress', () => ({
    hull: build([
      [g.box(10, 2.2, 4.2), W, [0, 0, 0], 0, 1, 0, camoS],
      [g.wedge(3.4, 2.2, 4.2, 0.2, 0.6), W, [6.7, 0, 0], 0, 1, 0, camoS], // prow
      [g.box(4.2, 1.4, 2.8), C.steelD, [-1.2, 1.8, 0], 0, 1, 0, panel], // bridge
      [g.box(0.06, 0.4, 2.5), W, [0.92, 2.0, 0], 0, 1, 0.35, { t: 'glass', rep: [4, 1] }],
      [g.box(1.4, 1.2, 1.0), C.steelD, [-2.0, 3.1, 0], 0, 1, 0, 'vent'], // mast
      [g.box(0.25, 0.25, 0.25), C.glowR, [-2.0, 3.8, 0], 0, 1, 2],
      [g.box(3.2, 0.5, 12.4), W, [-0.5, 0.2, 0], 0, 1, 0, camoS], // wing spars
      [g.box(3.2, 0.52, 0.5), W, [-0.5, 0.2, 6.2], 0, 1, 0, hz(6)],
      [g.box(3.2, 0.52, 0.5), W, [-0.5, 0.2, -6.2], 0, 1, 0, hz(6)],
      [g.box(6.4, 0.5, 3.2), C.black, [0, -1.25, 0]], // hangar
      [g.box(5.6, 0.1, 2.5), C.glowA, [0, -1.52, 0], 0, 1, 1.6, { t: 'grille', rep: [5, 2] }],
      [g.box(6.5, 0.12, 3.3), W, [0, -1.0, 0], 0, 1, 0, hz(8)],
      ...[[3, 1.7], [3, -1.7], [-3, 1.7], [-3, -1.7]].map(([x, z]) => [g.box(0.9, 0.7, 0.9), C.black, [x, -1.4, z], 0, 1, 0, 'grille']), // flak
      ...decZ2('b02', 1.5, 1.5, 3.2, 0, 2.12),
      ...decZ2('roundel', 1.6, 1.6, -3.6, 0, 2.12),
      decTop('roundel', 2.6, 2.6, 3.6, 1.12, 0),
      [g.box(0.3, 0.3, 0.3), C.glowR, [-5.1, 0.5, 0], 0, 1, 2],
      ...NAC.map(([x, z]) => [g.cyl(1.3, 1.5, 1.1, 6), C.steelD, [x, 0.2, z], 0, 1, 0, panel]),
      ...NAC.map(([x, z]) => [g.cyl(0.95, 0.95, 0.12, 6), C.glowA, [x, -0.4, z], 0, 1, 1.4, 'core']),
    ]),
    rotor: build([
      [g.box(5.6, 0.1, 0.5), W, [0, 0, 0], 0, 1, 0, 'blade'],
      [g.box(5.6, 0.1, 0.5), W, [0, 0, 0], [0, H, 0], 1, 0, 'blade'],
      [g.cyl(0.4, 0.4, 0.4, 5), C.black],
    ], { ao: false }),
  }));
  const root = new THREE.Group();
  const body = G3(root);
  M(geo.hull, mat, body);
  const rotors = NAC.map(([x, z]) => M(geo.rotor, mat, body, [x, 0.9, z]));
  return { root, body, rotors };
}

// ------------------------------------------------------------ HOPLITE TWINS (lance / mortar)
// two 9 m Corps battle frames: LANCE (olive, white trim, yellow lance edge)
// and MORTAR (khaki, orange, a back rack of mortar tubes). Glowing chest cores.
function hopliteGeo(kind) {
  const lance = kind === 'lance';
  const glow = lance ? C.hazard : C.orange;
  const cam = lance ? camo : camoK;
  const num = lance ? 'b03' : 'b05';
  return {
    pelvis: build([[g.box(1.6, 1.0, 2.2), C.steelD, [0, 0, 0], 0, 1, 0, panel], [g.box(0.4, 0.8, 1.2), W, [0.8, -0.1, 0], 0, 1, 0, hz(2)]]),
    leg: build([
      [g.box(1.0, 2.3, 1.0), W, [0, -1.1, 0], 0, 1, 0, cam],
      [g.box(0.85, 2.2, 0.85), C.steelD, [0.2, -3.0, 0], 0, 1, 0, panel],
      [g.wedge(1.3, 0.9, 1.1, 0.6), W, [0.45, -2.2, 0], 0, 1, 0, cam], // knee guard
      [g.box(2.0, 0.55, 1.2), C.black, [0.45, -4.1, 0], 0, 1, 0, 'tread'],
      [g.box(0.5, 0.5, 1.22), W, [1.3, -4.1, 0], 0, 1, 0, hz(2)],
    ]),
    torso: build([
      [g.wedge(2.4, 2.6, 3.2, 0.75, 0.85), W, [0, 1.4, 0], 0, 1, 0, cam],
      [g.box(1.3, 1.2, 1.4), lance ? C.white : C.khaki, [0.6, 3.25, 0], 0, 1, 0, panel], // head
      [g.box(0.12, 0.36, 1.2), glow, [1.28, 3.35, 0], 0, 1, 2, lance ? 'visorA' : 'visorA'], // visor
      [g.box(1.0, 0.25, 0.25), lance ? C.white : C.khaki, [0.6, 4.0, 0], 0, 1, 0], // crest bar
      [g.box(0.2, 0.9, 0.9), glow, [1.16, 1.5, 0], 0, 1, 1.6, 'core'], // chest core (weak point)
      [g.box(1.5, 1.1, 1.3), W, [-0.2, 2.6, 1.95], 0, 1, 0, cam], // shoulders
      [g.box(1.5, 1.1, 1.3), W, [-0.2, 2.6, -1.95], 0, 1, 0, cam],
      ...decZ2(num, 0.9, 0.9, -0.2, 2.6, 2.62),
      decX('roundel', 1.0, 1.0, 1.21, 2.2, 0),
    ]),
    arm: lance ? build([
      [g.box(0.85, 2.0, 0.85), C.steelD, [0, -0.9, 0], 0, 1, 0, panel],
      [g.box(1.1, 0.9, 1.0), W, [0.1, -1.8, 0], 0, 1, 0, cam],
      [g.wedge(5.0, 0.42, 0.34, 0.2, 1), C.steel, [2.1, -2.0, 0], 0, 1, 0, 'panel'], // lance blade
      [g.box(4.2, 0.12, 0.36), glow, [2.0, -2.18, 0], 0, 1, 2], // hot edge
      [g.box(0.5, 0.6, 0.6), W, [0.3, -2.0, 0], 0, 1, 0, hz(2)],
    ]) : build([
      [g.box(0.85, 2.0, 0.85), C.steelD, [0, -0.9, 0], 0, 1, 0, panel],
      [g.box(1.7, 1.5, 1.5), C.oliveD, [0.4, -2.1, 0], 0, 1, 0, ['pod', 'panel', 'panel', 'panel', 'panel', 'panel']], // rocket box
      [g.box(1.72, 0.3, 1.52), W, [0.4, -1.4, 0], 0, 1, 0, hz(3)],
    ]),
    back: lance ? build([
      [g.box(0.6, 2.6, 0.4), C.steelD, [-1.3, 2.6, 0.8], [0.3, 0, 0], 1, 0, panel],
      [g.box(0.6, 2.6, 0.4), C.steelD, [-1.3, 2.6, -0.8], [-0.3, 0, 0], 1, 0, panel],
      [g.box(0.4, 0.4, 0.4), glow, [-1.3, 3.95, 1.25], 0, 1, 2],
      [g.box(0.4, 0.4, 0.4), glow, [-1.3, 3.95, -1.25], 0, 1, 2],
    ]) : build([
      [g.box(1.6, 1.8, 2.4), W, [-1.6, 2.2, 0], 0, 1, 0, cam],
      ...[0.6, -0.6].flatMap((z) => [
        [g.cyl(0.45, 0.45, 2.4, 6), C.oliveD, [-1.6, 3.9, z], [0, 0, 0.3], 1, 0, panel],
        [g.cyl(0.32, 0.32, 0.1, 6), glow, [-1.97, 5.05, z], [0, 0, 0.3], 1, 2, 'core'],
      ]),
      [g.box(1.62, 0.3, 2.42), W, [-1.6, 1.5, 0], 0, 1, 0, hz(4)],
    ]),
  };
}
export function hopliteMesh(kind) {
  const mat = bossMaterial();
  const geo = once('hop' + kind, () => hopliteGeo(kind));
  const root = new THREE.Group();
  const hip = G3(root, [0, 4.6, 0]);
  M(geo.pelvis, mat, hip);
  const legs = [1, -1].map((s) => { const l = G3(hip, [0, -0.2, s * 0.95]); M(geo.leg, mat, l); return l; });
  const torso = G3(hip, [0, 0.4, 0]);
  M(geo.torso, mat, torso);
  M(geo.back, mat, torso);
  const arms = [1, -1].map((s) => { const a = G3(torso, [0, 2.6, s * 2.1]); M(geo.arm, mat, a); return a; });
  return { root, hip, legs, torso, arms };
}

// ------------------------------------------------------------ RAILGUN WALKER
// a tall two-legged gun platform carrying a hazard-striped twin-rail cannon;
// the coils glow yellow as it charges
export function railMesh() {
  const mat = bossMaterial();
  const geo = once('rail', () => ({
    body: build([
      [g.box(3.2, 2.2, 3.4), W, [0, 0, 0], 0, 1, 0, camoS],
      [g.wedge(1.6, 1.2, 1.8, 0.4), C.steelD, [1.9, 0.3, 0], 0, 1, 0, panel],
      [g.box(0.1, 0.36, 1.4), C.glowA, [2.38, 0.55, 0], [0, 0, 0.4], 1, 2.2, 'visorA'], // sensor slit
      [g.box(2.4, 0.6, 4.4), C.steelD, [-0.4, -1.1, 0], 0, 1, 0, 'vent'],
      [g.box(1.2, 1.4, 1.2), C.navy, [-1.4, 0.4, 2.1], 0, 1, 0, 'vent'],
      [g.box(1.2, 1.4, 1.2), C.navy, [-1.4, 0.4, -2.1], 0, 1, 0, 'vent'],
      ...decZ2('b04', 1.2, 1.2, 0.2, 0.1, 1.71),
      decX('roundelS', 1.2, 1.2, -1.61, 0.2, 0),
    ]),
    gun: build([
      [g.box(9.0, 0.55, 0.5), C.steelD, [3.0, 0, 0.45], 0, 1, 0, { t: 'panel', ts: 1.2 }],
      [g.box(9.0, 0.55, 0.5), C.steelD, [3.0, 0, -0.45], 0, 1, 0, { t: 'panel', ts: 1.2 }],
      [g.box(3.4, 1.4, 1.8), W, [-1.6, 0, 0], 0, 1, 0, camoS],
      [g.box(3.42, 0.3, 1.82), W, [-1.6, 0.4, 0], 0, 1, 0, hz(5)],
      ...[0, 1.6, 3.2, 4.8, 6.4].map((x) => [g.tor(0.75, 0.16, 3, 8), C.glowA, [x, 0, 0], [0, H, 0], 1, 1.6]),
      [g.box(8.5, 0.15, 0.25), C.hazard, [3.2, 0, 0], 0, 1, 2.4], // the rail
      [g.box(0.5, 0.9, 1.5), C.black, [7.6, 0, 0], 0, 1, 0, 'grille'],
    ]),
    thigh: build([[g.box(1.1, 3.2, 1.1), W, [0, -1.6, 0], 0, 1, 0, camoS], [g.sph(0.7, 6, 4), C.steelD, [0, 0, 0], 0, 1, 0, panel]]),
    shin: build([
      [g.box(0.9, 3.4, 0.9), C.steelD, [0, -1.7, 0], 0, 1, 0, panel],
      [g.box(2.6, 0.5, 1.6), C.black, [0.5, -3.5, 0], 0, 1, 0, 'tread'],
      [g.box(0.6, 0.5, 1.62), W, [1.6, -3.5, 0], 0, 1, 0, hz(2)],
      [g.box(0.15, 0.4, 0.6), C.glowA, [0.48, -1.0, 0], 0, 1, 1.5],
    ]),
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
// a segmented tunnelling machine: a spinning drill, a pair of red eyes and
// hazard-striped armour rings
export function wyrmMesh() {
  const mat = bossMaterial();
  const geo = once('wyrm', () => ({
    head: build([
      [g.box(3.4, 2.8, 3.0), W, [0, 0, 0], 0, 1, 0, camoK],
      [g.wedge(1.2, 1.0, 3.0, 0.4), W, [1.1, 1.85, 0], 0, 1, 0, camoK], // brow
      [g.box(0.12, 0.6, 0.8), C.glowR, [1.72, 0.9, 0.85], 0, 1, 2, 'visorR'], // eyes
      [g.box(0.12, 0.6, 0.8), C.glowR, [1.72, 0.9, -0.85], 0, 1, 2, 'visorR'],
      [g.box(2.0, 0.7, 3.6), C.steelD, [-0.4, -1.2, 0], 0, 1, 0, 'tread'],
      [g.box(3.42, 0.5, 3.02), W, [0, -0.6, 0], 0, 1, 0, hz(5)],
      [g.wedge(1.8, 0.5, 0.5, 0.3), C.steelD, [1.4, -1.0, 1.6], [0, -0.4, 0], 1, 0, panel], // mandibles
      [g.wedge(1.8, 0.5, 0.5, 0.3), C.steelD, [1.4, -1.0, -1.6], [0, 0.4, 0], 1, 0, panel],
      ...decZ2('b05', 1.1, 1.1, -0.6, 0.6, 1.51),
    ]),
    drill: build([
      [g.cone(1.6, 4.2, 6), C.steel, [0, 2.1, 0], 0, 1, 0, { t: 'slats', rep: [3, 3] }],
      [g.tor(1.25, 0.2, 3, 6), C.glowA, [0, 1.0, 0], [H, 0, 0], 1, 1.4],
      [g.tor(0.75, 0.16, 3, 6), C.glowA, [0, 2.4, 0], [H, 0, 0], 1, 1.4],
    ], { ao: false }),
    seg: build([
      [g.cyl(1.4, 1.4, 2.2, 6), W, [0, 0, 0], [0, 0, H], 1, 0, { t: 'camoK', rep: [2, 1] }],
      [g.cyl(1.55, 1.55, 0.45, 6), W, [0.9, 0, 0], [0, 0, H], 1, 0, hz(6)],
      [g.box(0.5, 0.25, 3.0), C.glowR, [0, 1.25, 0], 0, 1, 1, 'visorR'],
      [g.cone(0.4, 1.1, 4), C.steelD, [0, 1.6, 0], 0, 1, 0, panel],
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
// The Defense Corps' last resort: a towering white-and-olive super robot with
// red trim, a glowing reactor in its chest (the weak point), amber eyes behind
// a face grille, shoulder missile pods, a crusher fist, an arm cannon and a
// banner on its back carrying the Corps roundel.
export function omegaMesh() {
  const mat = bossMaterial();
  const WH = 0xeeebdf, OL = C.olive, RED = 0xc8281e, ST = 0x4c525b, AMB = 0xffae42;
  const geo = once('omega', () => ({
    pelvis: build([
      [g.box(3.4, 2.0, 4.6), OL, [0, 0, 0], 0, 1, 0, panel],
      [g.wedge(1.4, 1.6, 2.0, 0.6), WH, [1.6, -0.3, 0], 0, 1, 0, slats],
      [g.box(0.12, 0.5, 1.2), AMB, [2.12, -0.2, 0], 0, 1, 1.5, 'visorA'],
      [g.box(3.42, 0.4, 4.62), W, [0, 0.8, 0], 0, 1, 0, hz(8)],
    ]),
    thigh: build([
      [g.box(2.0, 4.6, 2.0), WH, [0, -2.3, 0], 0, 1, 0, slats],
      [g.box(2.2, 1.4, 2.2), RED, [0.1, -1.0, 0], 0, 1, 0, panel],
      [g.sph(1.1, 6, 4), ST, [0, 0, 0], 0, 1, 0, panel],
    ]),
    shin: build([
      [g.box(1.8, 4.8, 1.9), ST, [0, -2.4, 0], 0, 1, 0, panel],
      [g.wedge(2.4, 3.0, 2.3, 0.55), WH, [0.35, -1.8, 0], 0, 1, 0, slats], // knee armour
      [g.box(0.12, 1.4, 0.7), AMB, [1.56, -1.4, 0], 0, 1, 1.6, 'visorA'],
      [g.wedge(4.2, 1.2, 2.9, 0.7), OL, [0.7, -5.0, 0], 0, 1, 0, panel], // foot
      [g.box(1.2, 0.6, 2.95), W, [2.4, -5.25, 0], 0, 1, 0, hz(4)],
    ]),
    torso: build([
      [g.box(4.6, 5.0, 7.0), WH, [0, 2.6, 0], 0, 1, 0, slats],
      [g.wedge(2.6, 3.6, 4.8, 0.5, 0.8), RED, [1.6, 2.9, 0], 0, 1, 0, panel], // chest plate
      [g.box(0.2, 2.0, 2.0), AMB, [2.82, 3.0, 0], 0, 1, 2.5, 'core'], // reactor core
      [g.box(0.24, 0.4, 2.6), WH, [2.86, 4.15, 0], 0, 1, 0], [g.box(0.24, 0.4, 2.6), WH, [2.86, 1.85, 0], 0, 1, 0], // core frame
      [g.box(3.4, 1.4, 5.0), OL, [0, -0.2, 0], 0, 1, 0, panel], // waist
      [g.box(4.62, 0.5, 7.02), W, [0, 0.35, 0], 0, 1, 0, hz(12)],
      ...decZ2('b00', 1.6, 1.6, -0.8, 3.0, 3.51),
      // head: helmet, face grille, amber eyes, flat red crest, cheek guards
      [g.box(2.4, 1.6, 2.4), OL, [0.6, 6.0, 0], 0, 1, 0, panel], // neck
      [g.box(2.3, 1.9, 2.3), WH, [0.9, 7.5, 0], 0, 1, 0, slats],
      [g.box(0.14, 0.8, 1.5), C.black, [2.08, 7.0, 0], 0, 1, 0, 'grille'], // mouth grille
      [g.box(0.14, 0.4, 1.9), AMB, [2.08, 7.85, 0], 0, 1, 2.6, 'visorA'], // eyes
      [g.wedge(2.6, 0.5, 2.9, 0.7), RED, [0.7, 8.7, 0], 0, 1, 0, panel], // crest
      [g.box(1.6, 1.3, 0.3), RED, [1.0, 7.3, 1.28], 0, 1, 0, panel], [g.box(1.6, 1.3, 0.3), RED, [1.0, 7.3, -1.28], 0, 1, 0, panel],
      // back: reactor stacks and the banner pole with the Corps roundel
      [g.box(2.6, 4.2, 1.4), OL, [-2.6, 3.4, 1.8], 0, 1, 0, 'vent'],
      [g.box(2.6, 4.2, 1.4), OL, [-2.6, 3.4, -1.8], 0, 1, 0, 'vent'],
      [g.cyl(0.55, 0.55, 0.3, 6), AMB, [-2.6, 5.6, 1.8], 0, 1, 2.2, 'core'],
      [g.cyl(0.55, 0.55, 0.3, 6), AMB, [-2.6, 5.6, -1.8], 0, 1, 2.2, 'core'],
      [g.box(0.3, 10.5, 0.3), C.black, [-3.4, 8.0, 0]], // pole
      [g.box(0.06, 4.4, 3.2), W, [-3.4, 10.6, 1.75], 0, 1, 0.15, ['roundelW', 'roundelW', 'flat', 'flat', 'flat', 'flat']], // banner
      [g.box(0.4, 0.4, 3.6), RED, [-3.4, 12.9, 1.6]],
    ]),
    pod: build([ // shoulder missile pod
      [g.box(3.2, 2.2, 2.6), WH, [0, 0, 0], 0, 1, 0, slats],
      [g.box(0.4, 2.4, 2.8), RED, [-1.4, 0, 0], 0, 1, 0, panel],
      [g.box(0.1, 2.0, 2.4), W, [1.62, 0, 0], 0, 1, 0.8, { t: 'pod', rep: [2, 2] }],
      [g.box(3.22, 0.36, 2.62), W, [0, -0.9, 0], 0, 1, 0, hz(6)],
    ]),
    armL: build([ // laser arm cannon
      [g.sph(1.2, 6, 4), ST, [0, 0, 0], 0, 1, 0, panel],
      [g.box(1.8, 3.6, 1.8), WH, [0, -2.2, 0], 0, 1, 0, slats],
      [g.box(5.0, 1.8, 1.8), OL, [2.0, -4.4, 0], 0, 1, 0, panel],
      [g.cyl(0.7, 0.9, 2.0, 6), ST, [5.0, -4.4, 0], [0, 0, H], 1, 0, panel],
      [g.cyl(0.5, 0.5, 0.2, 6), C.glowR, [6.05, -4.4, 0], [0, 0, H], 1, 2.5, 'coreR'],
      [g.box(3.6, 0.25, 1.85), C.glowR, [2.2, -3.5, 0], 0, 1, 1.4, 'visorR'],
    ]),
    armR: build([ // crusher fist
      [g.sph(1.2, 6, 4), ST, [0, 0, 0], 0, 1, 0, panel],
      [g.box(1.8, 3.6, 1.8), WH, [0, -2.2, 0], 0, 1, 0, slats],
      [g.box(2.0, 3.0, 2.0), RED, [0.2, -5.0, 0], 0, 1, 0, panel],
      [g.box(2.8, 2.4, 2.8), ST, [0.3, -7.2, 0], 0, 1, 0, panel],
      [g.box(2.82, 0.6, 2.82), W, [0.3, -6.3, 0], 0, 1, 0, hz(6)],
      [g.box(0.3, 0.6, 2.4), AMB, [1.75, -7.0, 0], 0, 1, 1.8, 'visorA'],
    ]),
    thruster: build([[g.cone(1.2, 3.0, 6), AMB, [0, -1.5, 0], [PI, 0, 0], 1, 2.5]], { ao: false }),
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
