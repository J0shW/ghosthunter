// Low-poly models for the Japan Defense Corps (invented): chunky, toy-like
// 1990s military hardware, each with ONE clear identifying shape. Every unit
// is ONE merged, vertex-coloured geometry textured from the shared pixel atlas
// (atlas.js), so a unit type is one instanced draw call. Models face +X and
// stand on y = 0. Vertex colours darken toward the bottom (fake AO).
// OWNER: enemies & bosses agent.
//
// Part format: see kit.build(). Decals (unit numbers, roundels, crosses) are
// single quads floating just off a face: dz() / dt() below.
import { build, geo as g, C } from './kit.js';

const PI = Math.PI, H = PI / 2;
const W = 0xffffff; // vertex colour white: for colour tiles (camo, numbers, roundel...)

// decal quad on a side face (z = +-z), on top (y), or front/back (x)
const decZ = (tile, w, h, x, y, z) => [g.plane(w, h), W, [x, y, z], [0, z < 0 ? PI : 0, 0], 1, 0, tile];
const decTop = (tile, w, h, x, y, z, yaw = 0) => [g.plane(w, h), W, [x, y, z], [-H, 0, yaw], 1, 0, tile];
const decX = (tile, w, h, x, y, z) => [g.plane(w, h), W, [x, y, z], [0, x > 0 ? H : -H, 0], 1, 0, tile];
const decZ2 = (tile, w, h, x, y, zAbs) => [decZ(tile, w, h, x, y, zAbs), decZ(tile, w, h, x, y, -zAbs)];
const wheel = (r, w, x, y, z) => [g.cyl(r, r, w, 6), C.black, [x, y, z], [H, 0, 0], 1, 0, 'tire'];
const camo = { t: 'camo', ts: 2.2 };
const camoK = { t: 'camoK', ts: 2.2 };

// ---------------------------------------------------------------- soldiers
// a toy soldier (~1.9 u): oversized helmet, camo fatigues, webbing vest, pack.
// o: { suit: tile, suitC, helmetC, helmetT, head: parts|null, pack: parts|null }
function trooper(o = {}, extra = []) {
  const suit = o.suit || camo, sc = o.suitC ?? W;
  return build([
    [g.box(0.3, 0.62, 0.26), sc, [0, 0.31, -0.16], 0, 1, 0, suit], // legs
    [g.box(0.3, 0.62, 0.26), sc, [0, 0.31, 0.16], 0, 1, 0, suit],
    [g.box(0.36, 0.16, 0.28), C.black, [0.05, 0.08, -0.16]], // boots
    [g.box(0.36, 0.16, 0.28), C.black, [0.05, 0.08, 0.16]],
    [g.box(0.5, 0.66, 0.66), sc, [0, 0.95, 0], 0, 1, 0, suit], // torso
    [g.box(0.12, 0.46, 0.6), o.vestC ?? C.oliveD, [0.27, 0.98, 0], 0, 1, 0, 'vest'], // chest rig
    [g.box(0.22, 0.56, 0.2), sc, [0.12, 0.98, 0.42], [0, 0, -0.5], 1, 0, suit], // arms (forward, holding a weapon)
    [g.box(0.22, 0.56, 0.2), sc, [0.12, 0.98, -0.42], [0, 0, -0.5], 1, 0, suit],
    ...(o.head === null ? [] : o.head || [[g.box(0.32, 0.3, 0.32), C.skin, [0.02, 1.43, 0], 0, 1, 0, ['skin', 'flat', 'flat', 'flat', 'flat', 'flat']]]),
    [g.sph(0.37, 6, 3), o.helmetC ?? C.oliveL, [0, 1.6, 0], 0, [1, 0.72, 1], 0, o.helmetT || 'net'], // big helmet
    [g.cyl(0.4, 0.42, 0.07, 6), o.helmetC ?? C.oliveL, [0, 1.58, 0]], // brim
    ...(o.pack === null ? [] : o.pack || [[g.box(0.3, 0.44, 0.5), C.oliveD, [-0.38, 1.02, 0], 0, 1, 0, 'canvas']]),
    ...extra,
  ]);
}
// goggles: a tiny amber band on the helmet front (reads at night, from far away)
const goggles = (c = C.glowA) => [g.box(0.06, 0.07, 0.36), c, [0.3, 1.58, 0], 0, 1, 1.3];
const rifle = (len = 0.95) => [
  [g.box(len, 0.1, 0.1), C.black, [0.42, 1.0, 0.24]],
  [g.box(0.16, 0.2, 0.08), C.black, [0.3, 0.9, 0.24]], // magazine
];

export const GEO = {
  // ---- Rifleman: the basic toy soldier with a rifle
  infantry: trooper({}, [goggles(), ...rifle()]),

  // ---- Rocket Trooper: desert khaki, huge launcher tube over the shoulder
  rocket: trooper({ suit: camoK, helmetC: C.khaki }, [
    goggles(),
    [g.cyl(0.18, 0.18, 1.7, 6), C.olive, [0.05, 1.3, 0.34], [0, 0, H], 1, 0, 'panel'],
    [g.cyl(0.22, 0.22, 0.2, 6), C.oliveD, [0.8, 1.3, 0.34], [0, 0, H]],
    [g.cone(0.17, 0.38, 6), C.red, [0.96, 1.3, 0.34], [0, 0, -H], 1, 0, 'plain'], // warhead
    [g.cyl(0.2, 0.2, 0.08, 6), C.glowA, [-0.8, 1.3, 0.34], [0, 0, H], 1, 1.4],
    [g.box(0.1, 0.12, 0.3), C.hazard, [0.2, 1.48, 0.34], 0, 1, 0, 'hazard'],
  ]),

  // ---- Riot Shield: dark navy armour, face visor, a big shield slab with the Corps stencil
  riot: trooper({ suit: 'plain', suitC: C.navy, helmetC: C.black, helmetT: 'plain', vestC: C.black,
    head: [[g.box(0.32, 0.3, 0.32), C.black, [0.02, 1.43, 0]], [g.box(0.04, 0.16, 0.3), null, [0.2, 1.47, 0], 0, 1, 0.3, 'glass']] }, [
    [g.box(0.12, 1.55, 1.25), C.steel, [0.55, 0.95, 0], 0, 1, 0, 'panel'],
    [g.box(0.04, 0.24, 0.8), null, [0.62, 1.45, 0], 0, 1, 0.25, 'glass'], // view port
    decX('jdcW', 0.7, 0.42, 0.62, 0.95, 0),
    [g.box(0.13, 0.18, 1.26), null, [0.55, 0.28, 0], 0, 1, 0, { t: 'hazard', rep: [6, 1] }],
  ]),

  // ---- Flamethrower: gas mask with amber lenses, red fuel tanks, pilot flame
  flamer: trooper({ helmetC: C.oliveD,
    head: [[g.box(0.32, 0.3, 0.32), C.black, [0.02, 1.43, 0]], [g.box(0.06, 0.08, 0.1), C.glowA, [0.2, 1.47, 0.08], 0, 1, 1.6], [g.box(0.06, 0.08, 0.1), C.glowA, [0.2, 1.47, -0.08], 0, 1, 1.6], [g.cyl(0.07, 0.09, 0.16, 5), C.steelD, [0.24, 1.34, 0], [0, 0, H]]],
    pack: [
      [g.cyl(0.18, 0.18, 0.8, 6), C.red, [-0.42, 1.05, -0.17], 0, 1, 0, 'plain'],
      [g.cyl(0.18, 0.18, 0.8, 6), C.red, [-0.42, 1.05, 0.17], 0, 1, 0, 'plain'],
      [g.box(0.4, 0.1, 0.72), null, [-0.42, 1.12, 0], 0, 1, 0, { t: 'hazard', rep: [2, 1] }],
    ] }, [
    [g.box(0.85, 0.14, 0.14), C.steelD, [0.45, 0.98, 0.26], 0, 1, 0, 'panel'],
    [g.cone(0.13, 0.3, 5), C.glowA, [0.98, 0.98, 0.26], [0, 0, -H], 1, 2],
  ]),

  // ---- Sniper: ghillie hood and cape, very long rifle, red scope glint
  sniper: trooper({ helmetC: W, helmetT: 'ghillie', pack: [[g.box(0.5, 0.2, 0.78), W, [-0.15, 1.3, 0], [0, 0, 0.35], 1, 0, 'ghillie']] }, [
    [g.box(1.75, 0.1, 0.1), C.black, [0.62, 1.05, 0.24]],
    [g.cyl(0.07, 0.07, 0.4, 5), C.steelD, [0.35, 1.2, 0.24], [0, 0, H]],
    [g.box(0.06, 0.12, 0.12), C.glowR, [0.56, 1.2, 0.24], 0, 1, 2],
    [g.box(0.08, 0.08, 0.08), C.glowR, [1.52, 1.05, 0.24], 0, 1, 2],
  ]),

  // ---- Field Medic: white helmet and pack with red crosses, khaki fatigues
  medic: trooper({ suit: camoK, helmetC: C.white, helmetT: 'plain',
    pack: [[g.box(0.34, 0.5, 0.56), C.white, [-0.4, 1.02, 0], 0, 1, 0, 'plain'], decX('cross', 0.36, 0.36, -0.58, 1.05, 0), ...decZ2('cross', 0.3, 0.3, -0.4, 1.05, 0.29)] }, [
    decTop('cross', 0.36, 0.36, 0, 1.87, 0),
    [g.box(0.24, 0.14, 0.22), null, [0.12, 1.16, 0.43], [0, 0, -0.5], 1, 0, 'cross'], // armband
    [g.sph(0.1, 5, 3), C.glowG, [-0.4, 1.34, 0], 0, 1, 1.6],
  ]),

  // ---- Shield Engineer: yellow hard hat, hi-vis vest, radio pack with antenna
  engineer: trooper({ helmetC: C.hazard, helmetT: 'plain', vestC: C.orange,
    pack: [[g.box(0.4, 0.56, 0.56), C.steelD, [-0.42, 1.02, 0], 0, 1, 0, 'vent'], [g.cyl(0.03, 0.03, 1.2, 3), C.steel, [-0.45, 1.8, 0.2]], [g.box(0.14, 0.14, 0.14), C.glowC, [-0.45, 2.42, 0.2], 0, 1, 2]] }, [
    [g.box(0.5, 0.1, 0.68), C.hazard, [0, 0.72, 0], 0, 1, 0.3, 'flat'],
    [g.box(0.3, 0.2, 0.2), C.steel, [0.4, 0.92, 0.3], 0, 1, 0, 'panel'], // tool
  ]),

  // ---------------------------------------------------------------- vehicles
  // ---- Raider Jeep: open-top light utility car, roll bar, pintle gun, spare wheel
  jeep: build([
    [g.box(3.0, 0.55, 1.6), W, [0, 0.72, 0], 0, 1, 0, camo],
    [g.wedge(1.0, 0.36, 1.5, 0.6), W, [1.0, 1.17, 0], 0, 1, 0, camo], // hood
    [g.box(0.06, 0.5, 1.46), null, [0.48, 1.45, 0], [0, 0, -0.35], 1, 0, ['glass', 'glass', 'flat', 'flat', 'flat', 'flat']],
    [g.box(1.3, 0.32, 1.46), C.oliveD, [-0.6, 1.12, 0], 0, 1, 0, 'canvas'], // seats / bed
    [g.box(0.08, 0.7, 0.08), C.black, [-0.2, 1.6, 0.7]], [g.box(0.08, 0.7, 0.08), C.black, [-0.2, 1.6, -0.7]], // roll bar
    [g.box(0.08, 0.08, 1.48), C.black, [-0.2, 1.95, 0]],
    [g.box(0.16, 0.5, 0.16), C.steelD, [-0.85, 1.5, 0]], // gun post
    [g.box(1.0, 0.14, 0.14), C.black, [-0.5, 1.8, 0]],
    [g.box(0.25, 0.22, 0.2), C.black, [-0.95, 1.8, 0]],
    ...[[0.95, 0.83], [0.95, -0.83], [-0.95, 0.83], [-0.95, -0.83]].map(([x, z]) => wheel(0.42, 0.3, x, 0.42, z)),
    [g.cyl(0.36, 0.36, 0.22, 6), C.black, [-1.6, 1.0, 0], [0, 0, H], 1, 0, 'tire'], // spare
    decTop('n07', 0.7, 0.7, 1.05, 1.36, 0, H),
    ...decZ2('roundel', 0.55, 0.55, 0.1, 0.78, 0.81),
    [g.box(0.06, 0.18, 0.3), C.glowA, [1.52, 0.9, 0.55], 0, 1, 2, 'lamp'], // headlights
    [g.box(0.06, 0.18, 0.3), C.glowA, [1.52, 0.9, -0.55], 0, 1, 2, 'lamp'],
    [g.box(0.06, 0.12, 0.24), C.glowR, [-1.52, 0.86, 0.6], 0, 1, 1.5],
    [g.box(0.06, 0.12, 0.24), C.glowR, [-1.52, 0.86, -0.6], 0, 1, 1.5],
  ]),

  // ---- Supply Truck: cab-over 3.5 t truck with a canvas tarp and a glowing biomass crate
  truck: build([
    [g.box(4.2, 0.4, 1.7), C.black, [0, 0.6, 0]],
    [g.box(1.35, 1.45, 2.0), W, [1.45, 1.42, 0], 0, 1, 0, camo], // cab-over
    [g.plane(1.7, 0.55), null, [2.13, 1.78, 0], [0, H, 0], 1, 0.15, 'glass'],
    [g.box(1.4, 0.14, 2.06), C.black, [1.45, 2.18, 0]],
    [g.box(2.9, 1.55, 2.06), C.khaki, [-0.75, 1.62, 0], 0, 1, 0, { t: 'canvas', ts: 0.9 }], // tarp
    [g.box(2.95, 0.12, 1.6), C.khaki, [-0.75, 2.45, 0], 0, 1, 0, { t: 'canvas', ts: 0.9 }], // tarp ridge
    ...decZ2('n12', 0.6, 0.6, 1.5, 1.35, 1.01),
    ...decZ2('roundel', 0.8, 0.8, -0.75, 1.7, 1.04),
    ...[1.4, -0.6, -1.5].flatMap((x) => [wheel(0.46, 0.32, x, 0.46, 0.92), wheel(0.46, 0.32, x, 0.46, -0.92)]),
    [g.box(0.06, 0.2, 0.36), C.glowA, [2.13, 0.95, 0.68], 0, 1, 2, 'lamp'],
    [g.box(0.06, 0.2, 0.36), C.glowA, [2.13, 0.95, -0.68], 0, 1, 2, 'lamp'],
    [g.box(0.7, 0.6, 0.7), C.hazard, [-0.75, 2.8, 0], [0, 0.6, 0], 1, 0.7, 'warn'], // biomass crate (loot)
  ]),

  // ---- Battle Tank: the flat, wide, angular wedge turret is the tell
  tank: build([
    [g.box(4.6, 0.85, 0.78), C.steelD, [0, 0.45, 1.22], 0, 1, 0, { t: 'tread', ts: 0.5 }], // tracks
    [g.box(4.6, 0.85, 0.78), C.steelD, [0, 0.45, -1.22], 0, 1, 0, { t: 'tread', ts: 0.5 }],
    [g.box(4.2, 0.6, 1.7), C.oliveD, [0, 0.75, 0]],
    [g.wedge(4.6, 0.5, 2.9, 0.82), W, [0, 1.17, 0], 0, 1, 0, camo], // upper hull, sloped glacis
    [g.box(4.0, 0.42, 0.06), W, [-0.1, 1.0, 1.62], 0, 1, 0, camo], // side skirts
    [g.box(4.0, 0.42, 0.06), W, [-0.1, 1.0, -1.62], 0, 1, 0, camo],
    ...decZ2('n31', 0.6, 0.6, 0.7, 1.0, 1.66),
    [g.wedge(2.8, 0.7, 2.4, 0.55, 0.8), W, [-0.35, 1.77, 0], 0, 1, 0, camo], // turret
    [g.box(0.9, 0.5, 1.8), C.oliveD, [-1.95, 1.72, 0], 0, 1, 0, 'vent'], // bustle
    ...decZ2('roundel', 0.6, 0.6, -0.5, 1.75, 1.21),
    [g.cyl(0.12, 0.14, 3.4, 6), C.oliveD, [2.5, 1.85, 0], [0, 0, H], 1, 0, 'panel'], // barrel
    [g.cyl(0.2, 0.2, 0.55, 6), C.oliveD, [2.4, 1.85, 0], [0, 0, H]], // fume extractor
    [g.box(0.3, 0.26, 0.26), C.black, [4.2, 1.85, 0]], // muzzle
    [g.cyl(0.3, 0.32, 0.22, 6), C.oliveD, [-0.8, 2.22, 0.5]], // hatch
    [g.box(0.6, 0.08, 0.08), C.black, [-0.55, 2.4, 0.5]], // hatch MG
    [g.box(0.2, 0.18, 0.4), C.glowR, [0.45, 2.15, -0.6], 0, 1, 2, 'visorR'], // gunner sight
  ]),

  // ---- Troop Carrier: tall slab-sided 8-wheeler with a sloped nose
  apc: build([
    [g.box(4.6, 1.3, 2.4), W, [-0.2, 1.4, 0], 0, 1, 0, camo],
    [g.wedge(1.2, 1.3, 2.4, 0.25), W, [2.7, 1.4, 0], 0, 1, 0, camo],
    [g.box(4.2, 0.12, 2.2), C.oliveD, [-0.3, 2.1, 0], 0, 1, 0, 'panel'], // roof
    [g.box(1.0, 0.45, 1.0), C.oliveD, [0.6, 2.38, 0], 0, 1, 0, 'panel'], // cupola
    [g.box(1.0, 0.12, 0.12), C.black, [1.4, 2.42, 0]],
    [g.plane(1.6, 0.3), null, [2.1, 1.84, 0], [0, H, -0.6], 1, 0.15, 'glass'],
    ...[-1.6, -0.5, 0.6, 1.7].flatMap((x) => [wheel(0.5, 0.34, x, 0.5, 1.15), wheel(0.5, 0.34, x, 0.5, -1.15)]),
    ...decZ2('n84', 0.7, 0.7, 1.3, 1.45, 1.21),
    ...decZ2('roundel', 0.75, 0.75, -1.2, 1.5, 1.21),
    [g.box(0.06, 0.9, 1.5), null, [-2.52, 1.4, 0], 0, 1, 0.3, ['hazard', 'hazard', 'flat', 'flat', 'flat', 'flat']], // rear door
    [g.box(0.06, 0.2, 0.4), C.glowA, [3.28, 1.1, 0.75], 0, 1, 2, 'lamp'],
    [g.box(0.06, 0.2, 0.4), C.glowA, [3.28, 1.1, -0.75], 0, 1, 2, 'lamp'],
  ]),

  // ---- Self-Propelled Gun: tracked, box turret at the back, a very long raised barrel
  artillery: build([
    [g.box(4.0, 0.8, 0.8), C.steelD, [0, 0.42, 1.1], 0, 1, 0, { t: 'tread', ts: 0.5 }],
    [g.box(4.0, 0.8, 0.8), C.steelD, [0, 0.42, -1.1], 0, 1, 0, { t: 'tread', ts: 0.5 }],
    [g.wedge(4.2, 0.6, 2.5, 0.85), W, [0, 1.1, 0], 0, 1, 0, camoK],
    [g.box(2.3, 1.3, 2.2), W, [-0.7, 2.05, 0], 0, 1, 0, camoK], // big box turret
    [g.box(0.12, 0.6, 2.4), null, [-1.9, 0.95, 0], 0, 1, 0.2, ['hazard', 'hazard', 'flat', 'flat', 'flat', 'flat']], // spade
    ...decZ2('n12', 0.7, 0.7, -0.4, 2.05, 1.11),
    [g.cyl(0.18, 0.22, 5.2, 6), C.olive, [1.85, 3.55, 0], [0, 0, -0.95], 1, 0, 'panel'], // barrel, raised
    [g.box(0.5, 0.42, 0.42), C.black, [3.9, 4.95, 0], [0, 0, 0.62]], // muzzle brake
    [g.box(0.5, 0.5, 0.9), C.oliveD, [0.55, 2.4, 0], 0, 1, 0, 'vent'], // cradle
    [g.box(0.3, 0.14, 1.9), C.glowR, [-1.86, 2.5, 0], 0, 1, 1.5, 'visorR'],
    [g.box(0.2, 0.2, 0.2), C.glowA, [4.15, 5.25, 0], 0, 1, 2],
  ]),

  // ---- Mech Walker: reverse-jointed two-legger, one big red eye, twin missile pods
  mech: build([
    ...[1, -1].flatMap((s) => [
      [g.box(0.5, 1.1, 0.45), C.olive, [0.15, 1.65, s * 0.8], [0, 0, 0.5], 1, 0, 'panel'], // thigh
      [g.box(0.4, 1.2, 0.4), C.steelD, [0.2, 0.7, s * 0.8], [0, 0, -0.45], 1, 0, 'panel'], // shin
      [g.box(1.1, 0.24, 0.7), C.black, [0.35, 0.12, s * 0.8]], // foot
      [g.box(0.42, 0.42, 0.06), null, [0.2, 0.8, s * 1.01], 0, 1, 0, 'hazard'], // leg stripes
    ]),
    [g.box(1.8, 1.3, 1.9), W, [0, 2.6, 0], 0, 1, 0, camo], // body
    [g.wedge(0.7, 0.9, 1.4, 0.4), C.oliveD, [1.2, 2.5, 0], 0, 1, 0, 'panel'], // nose
    [g.box(0.2, 0.5, 0.5), C.glowR, [1.46, 2.6, 0], 0, 1, 2, 'visorR'], // the eye
    [g.box(1.2, 0.95, 0.6), C.oliveD, [-0.05, 2.75, 1.3], 0, 1, 0, ['pod', 'panel', 'panel', 'panel', 'panel', 'panel']], // missile pods
    [g.box(1.2, 0.95, 0.6), C.oliveD, [-0.05, 2.75, -1.3], 0, 1, 0, ['pod', 'panel', 'panel', 'panel', 'panel', 'panel']],
    ...decZ2('n07', 0.55, 0.55, -0.3, 2.6, 0.96),
    [g.cyl(0.03, 0.03, 1.1, 3), C.steel, [-0.6, 3.7, 0.5]],
    [g.box(0.8, 0.5, 1.3), C.oliveD, [-1.1, 2.4, 0], 0, 1, 0, 'vent'], // engine pack
    decTop('roundel', 0.8, 0.8, 0.1, 3.26, 0),
  ]),

  // ---- Gunship: narrow attack helicopter, stepped tandem canopy, stub wings, long tail
  gunship: build([
    [g.box(3.4, 1.1, 1.1), W, [0, 0, 0], 0, 1, 0, camo],
    [g.wedge(1.2, 1.0, 1.0, 0.3), W, [2.2, -0.05, 0], 0, 1, 0, camo], // nose
    [g.box(0.9, 0.45, 0.8), null, [1.4, 0.75, 0], 0, 1, 0.1, 'glass'], // front seat
    [g.box(0.9, 0.55, 0.8), null, [0.5, 0.82, 0], 0, 1, 0.1, 'glass'], // rear seat (stepped)
    [g.box(3.2, 0.42, 0.4), W, [-3.1, 0.25, 0], 0, 1, 0, camo], // tail boom
    [g.box(0.9, 1.2, 0.1), C.oliveD, [-4.5, 0.7, 0], [0, 0, 0.3], 1, 0, 'panel'],
    ...decZ2('n84', 0.6, 0.6, -4.5, 0.7, 0.06),
    ...decZ2('roundel', 0.5, 0.5, -2.6, 0.25, 0.21),
    [g.box(0.9, 0.12, 3.6), C.oliveD, [0, -0.2, 0], 0, 1, 0, 'panel'], // stub wings
    [g.box(1.0, 0.42, 0.42), C.black, [0.2, -0.48, 1.7], 0, 1, 0, ['pod', 'plain', 'plain', 'plain', 'plain', 'plain']],
    [g.box(1.0, 0.42, 0.42), C.black, [0.2, -0.48, -1.7], 0, 1, 0, ['pod', 'plain', 'plain', 'plain', 'plain', 'plain']],
    [g.box(6.6, 0.06, 0.32), null, [0, 1.25, 0], [0, 0.4, 0], 1, 0, 'blade'], // rotor blades
    [g.box(6.6, 0.06, 0.32), null, [0, 1.25, 0], [0, 0.4 + H, 0], 1, 0, 'blade'],
    [g.cyl(0.22, 0.26, 0.45, 5), C.black, [0, 1.0, 0]],
    [g.box(0.1, 0.1, 1.9), C.black, [0.4, -0.75, 0.5]], [g.box(0.1, 0.1, 1.9), C.black, [0.4, -0.75, -0.5]], // skids (short)
    [g.box(2.2, 0.08, 0.08), C.black, [0.4, -0.95, 0.55]], [g.box(2.2, 0.08, 0.08), C.black, [0.4, -0.95, -0.55]],
    [g.box(0.2, 0.2, 0.2), C.glowR, [-4.75, 1.3, 0], 0, 1, 2], // beacon
    [g.box(0.3, 0.3, 0.3), C.glowA, [2.6, -0.5, 0], 0, 1, 1.8, 'visorA'], // nose sensor
  ], { aoMin: 0.65 }),

  // ---- Kamikaze Drone: X-frame quadcopter with a hazard-striped warhead and a red eye
  drone: build([
    [g.box(0.6, 0.3, 0.5), null, [0, 0, 0], 0, 1, 0, ['hazard', 'hazard', 'hazard', 'plain', 'hazard', 'hazard']],
    [g.box(1.5, 0.08, 0.12), C.black, [0, 0.12, 0], [0, PI / 4, 0]],
    [g.box(1.5, 0.08, 0.12), C.black, [0, 0.12, 0], [0, -PI / 4, 0]],
    ...[[0.53, 0.53], [0.53, -0.53], [-0.53, 0.53], [-0.53, -0.53]].map(([x, z]) => [g.cyl(0.26, 0.26, 0.04, 6), C.steelD, [x, 0.18, z]]),
    [g.box(0.16, 0.16, 0.26), C.glowR, [0.32, 0, 0], 0, 1, 2.2, 'visorR'],
  ], { ao: false }),

  // ---- Strike Jet: twin-tail fighter, roundels on the wings, afterburner
  jet: build([
    [g.cone(0.55, 1.8, 5), C.steel, [3.2, 0, 0], [0, 0, -H], 1, 0, 'panel'],
    [g.box(4.6, 0.8, 1.1), C.steel, [0.1, 0, 0], 0, 1, 0, { t: 'panel', ts: 1.2 }],
    [g.wedge(2.4, 0.14, 6.6, 0.35, 0.5), C.steelD, [-0.7, 0, 0], 0, 1, 0, 'panel'], // swept wings
    [g.box(1.2, 0.1, 2.8), C.steelD, [-2.3, 0, 0]],
    [g.box(1.0, 1.1, 0.08), C.steelD, [-2.0, 0.65, 0.45], [0.25, 0, 0.3], 1, 0, 'panel'], // twin tails
    [g.box(1.0, 1.1, 0.08), C.steelD, [-2.0, 0.65, -0.45], [-0.25, 0, 0.3], 1, 0, 'panel'],
    [g.box(1.1, 0.3, 0.55), null, [1.6, 0.48, 0], 0, 1, 0.15, 'glass'],
    decTop('roundel', 0.9, 0.9, -1.0, 0.09, 2.0), decTop('roundel', 0.9, 0.9, -1.0, 0.09, -2.0),
    [g.cyl(0.36, 0.42, 0.3, 6), C.glowA, [-2.3, 0, 0.25], [0, 0, H], 1, 2.5], // afterburners
    [g.cyl(0.36, 0.42, 0.3, 6), C.glowA, [-2.3, 0, -0.25], [0, 0, H], 1, 2.5],
    [g.box(0.3, 0.1, 0.1), C.glowR, [-1.1, 0, 3.25], 0, 1, 2],
    [g.box(0.3, 0.1, 0.1), C.glowR, [-1.1, 0, -3.25], 0, 1, 2],
  ], { aoMin: 0.65 }),

  // ---- shield generator for the final boss (stationary pylon): its core is the target
  generator: build([
    [g.cyl(1.6, 2.0, 0.8, 6), null, [0, 0.4, 0], 0, 1, 0, { t: 'hazard', rep: [6, 1] }],
    [g.cyl(0.6, 0.9, 4.5, 6), C.steel, [0, 3.0, 0], 0, 1, 0, { t: 'slats', rep: [3, 2] }],
    [g.oct(1.0), C.glowC, [0, 5.8, 0], 0, [1, 1.3, 1], 2.2],
    [g.tor(1.2, 0.12, 3, 8), C.glowC, [0, 4.4, 0], [H, 0, 0], 1, 1.4],
    [g.box(0.5, 1.4, 0.5), C.steelD, [1.4, 0.9, 0], 0, 1, 0, 'vent'],
    [g.box(0.5, 1.4, 0.5), C.steelD, [-1.4, 0.9, 0], 0, 1, 0, 'vent'],
    decZ('roundelS', 0.8, 0.8, 0, 2.4, 0.78),
  ]),
};
