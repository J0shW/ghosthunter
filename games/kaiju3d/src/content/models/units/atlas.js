// The Japan Defense Corps units atlas: ONE small pixel-art texture (128 x 128,
// 16 px tiles) drawn in code on a canvas, shared by every army unit, boss,
// enemy projectile and mine. NearestFilter, no mipmaps (PS1).
// OWNER: enemies & bosses agent.
//
// Two kinds of tiles:
//  - "multiply" tiles are near-white greyscale detail (panel lines, treads,
//    vents, tarp folds). They multiply the part's vertex colour, so one tile
//    serves olive, khaki or steel parts.
//  - "colour" tiles carry their own paint (camo, unit numbers, the Corps
//    roundel, hazard stripes, visors, glass). Use them with vertex colour white.
//
// tileOrigin(name) -> [col, row] in tile units (row counted from the bottom,
// matching texture v), used by kit.build(). Unknown names fall back to 'plain'.
import * as THREE from 'three';

export const N = 8;       // tiles per side
const T = 16;             // pixels per tile
const SIZE = N * T;

// palette (ART_DIRECTION.md "The army")
const P = {
  olive: '#5b6237', oliveL: '#6f7745', oliveD: '#3c4226', oliveDD: '#272b18',
  khaki: '#a89a6a', khakiD: '#7d7149', brown: '#4a3a24',
  steel: '#7c838c', steelL: '#9aa1a8', steelD: '#4c525b', steelDD: '#30343a',
  white: '#eeebdf', red: '#c8281e', redD: '#8a1a12', black: '#16161a',
  hazard: '#ffd400', amber: '#ffae42', amberL: '#ffe2a0', amberD: '#c05a10',
  glass: '#1b3346', glassL: '#5a8aa0',
};

// tiny 3x5 stencil font (unit numbers / "JDC"), rows top to bottom
const FONT = {
  0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'], 3: ['111', '001', '011', '001', '111'],
  4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'],
  8: ['111', '101', '111', '101', '111'], 9: ['111', '101', '111', '001', '111'],
  J: ['001', '001', '001', '101', '111'], D: ['110', '101', '101', '101', '110'],
  C: ['111', '100', '100', '100', '111'], '!': ['010', '010', '010', '000', '010'],
};

let seed = 1234567;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

const LAYOUT = {}; // name -> [col, row-from-top]
let ctx = null, cursor = 0;

function tile(name, draw) {
  const col = cursor % N, row = Math.floor(cursor / N);
  cursor++;
  LAYOUT[name] = [col, row];
  ctx.save();
  ctx.translate(col * T, row * T);
  ctx.beginPath(); ctx.rect(0, 0, T, T); ctx.clip();
  draw();
  ctx.restore();
}
const px = (x, y, c, w = 1, h = 1) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
const fill = (c) => px(0, 0, c, T, T);
const grey = (v) => { const k = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${k},${k},${k})`; };
function speckle(n, c) { for (let i = 0; i < n; i++) px((rnd() * T) | 0, (rnd() * T) | 0, c); }
function text(str, x, y, c, s = 1) {
  for (const ch of str) {
    const g = FONT[ch];
    if (g) for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) if (g[r][k] === '1') px(x + k * s, y + r * s, c, s, s);
    x += 4 * s;
  }
}
const textW = (str, s = 1) => str.length * 4 * s - s;
// pixel blob (camo): a handful of overlapping squares around a random walk
function blob(cx, cy, n, c) {
  let x = cx, y = cy;
  for (let i = 0; i < n; i++) {
    const w = 2 + ((rnd() * 3) | 0), h = 2 + ((rnd() * 2) | 0);
    for (let ox = -T; ox <= T; ox += T) for (let oy = -T; oy <= T; oy += T) px(x + ox, y + oy, c, w, h); // wraps: tiles repeat seamlessly
    x += ((rnd() * 3) | 0) - 1 + (rnd() < 0.5 ? 1 : 0); y += ((rnd() * 3) | 0) - 1;
  }
}
// the Corps roundel (our own design): white disc, red sun with four diagonal rays
function roundel(bg) {
  fill(bg);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy);
    if (d < 7.3) px(x, y, P.white);
    const diag = Math.abs(Math.abs(dx) - Math.abs(dy)) < 1.1;
    if (d < 4.2 || (diag && d < 7.0)) px(x, y, P.red);
  }
}
function stencil(str, bg, fg, s = 2) {
  fill(bg); speckle(6, 'rgba(0,0,0,0.18)');
  const w = textW(str, s), h = 5 * s;
  text(str, ((T - w) / 2) | 0, ((T - h) / 2) | 0, fg, s);
}
function glowTile(c, cl, cd) { // visor / eye: bright band with scanlines and a hot core
  fill(c);
  for (let y = 0; y < T; y += 2) px(0, y, cd, T, 1);
  px(2, 5, cl, 12, 6);
  px(5, 7, '#ffffff', 6, 2);
}

function drawAll() {
  // ---------------------------------------------------- multiply tiles (greyscale)
  tile('flat', () => fill('#ffffff'));
  tile('plain', () => { fill(grey(0.96)); speckle(14, grey(0.84)); speckle(6, grey(1)); px(0, 15, grey(0.86), T, 1); });
  tile('panel', () => {
    fill(grey(0.93)); speckle(10, grey(0.85));
    px(0, 0, grey(0.55), T, 1); px(0, 0, grey(0.55), 1, T); px(1, 1, grey(1), T - 1, 1);
    px(9, 8, grey(0.6), 1, 8); px(1, 8, grey(0.7), 8, 1);
    for (const [x, y] of [[2, 3], [13, 3], [2, 12], [13, 12]]) { px(x, y, grey(0.6)); px(x, y - 1, grey(1)); }
  });
  tile('vent', () => {
    fill(grey(0.9)); px(0, 0, grey(0.55), T, 1); px(0, 0, grey(0.55), 1, T);
    for (let y = 3; y < 14; y += 3) { px(2, y, grey(0.3), 12, 2); px(2, y - 1, grey(1), 12, 1); }
  });
  tile('tread', () => {
    fill(grey(0.3));
    for (let y = 0; y < T; y += 4) { px(0, y, grey(0.72), T, 2); px(0, y + 2, grey(0.18), T, 1); }
    px(7, 0, grey(0.5), 2, T);
  });
  tile('tire', () => {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      px(x, y, d > 7.4 ? grey(0.22) : d > 4.5 ? grey(((x + y) & 1) ? 0.26 : 0.18) : d > 3.5 ? grey(0.4) : grey(0.78));
    }
    for (const [x, y] of [[7, 5], [10, 7], [7, 10], [5, 7]]) px(x, y, grey(0.35));
  });
  tile('grille', () => {
    fill(grey(0.25));
    for (let y = 1; y < T; y += 3) for (let x = 1; x < T; x += 3) px(x, y, grey(0.75), 2, 2);
    px(0, 0, grey(0.9), T, 1);
  });
  tile('canvas', () => {
    fill(grey(0.9)); speckle(20, grey(0.8));
    for (let i = 0; i < 16; i++) { px(i, (i * 0.6 + 3) | 0, grey(0.7)); px(i, (i * 0.6 + 10) % 16 | 0, grey(0.72)); }
    px(0, 0, grey(0.55), T, 1); px(0, 8, grey(0.6), T, 1);
    for (let x = 2; x < T; x += 5) px(x, 0, grey(0.4), 1, 3);
  });
  tile('vest', () => { // webbing: pouches and a belt
    fill(grey(0.95)); speckle(8, grey(0.85));
    px(0, 11, grey(0.5), T, 2);
    for (const x of [1, 6, 11]) { px(x, 6, grey(0.7), 4, 5); px(x, 6, grey(1), 4, 1); }
    px(3, 0, grey(0.65), 2, 6); px(11, 0, grey(0.65), 2, 6);
  });
  tile('net', () => { fill(grey(0.95)); for (let i = 0; i < T; i++) { px(i, i, grey(0.62)); px(i, (i + 8) % T, grey(0.62)); px(T - 1 - i, i, grey(0.7)); } speckle(10, grey(0.8)); });
  tile('slats', () => { // big armour plate: one seam per tile, bevel highlight, rivets
    fill(grey(0.93)); speckle(12, grey(0.85)); speckle(4, grey(1));
    px(0, 0, grey(0.5), T, 1); px(0, 1, grey(1), T, 1); px(0, 0, grey(0.55), 1, T);
    px(0, 15, grey(0.78), T, 1);
    for (const [x, y] of [[3, 4], [12, 4], [3, 12], [12, 12]]) { px(x, y, grey(0.55)); px(x, y - 1, grey(1)); }
  });
  tile('pod', () => { // missile pod face: dark tubes with red tips
    fill(grey(0.55));
    for (const y of [2, 9]) for (const x of [2, 9]) { px(x, y, grey(0.1), 5, 5); px(x + 1, y + 1, '#e03020', 3, 3); px(x + 2, y + 2, '#ffd0a0', 1, 1); }
  });
  tile('blade', () => { fill(grey(0.35)); px(0, 7, grey(0.55), T, 2); px(12, 0, P.hazard, 4, T); });

  // ---------------------------------------------------- colour tiles (vertex colour white)
  tile('camo', () => {
    seed = 99; fill(P.olive);
    blob(2, 3, 7, '#7d7650'); blob(10, 10, 6, '#7d7650');
    blob(9, 2, 6, P.brown); blob(1, 11, 6, P.oliveDD); blob(13, 6, 3, P.oliveDD);
    speckle(6, P.oliveL);
  });
  tile('camoK', () => { // khaki-dominant (trucks, artillery)
    seed = 7; fill(P.khaki);
    blob(3, 2, 7, '#857a50'); blob(11, 9, 7, P.oliveL); blob(6, 11, 4, P.khakiD); speckle(6, P.khakiD);
  });
  tile('camoS', () => { // urban steel camo (bosses)
    seed = 31; fill(P.steel);
    blob(2, 2, 6, P.steelD); blob(10, 9, 6, P.steelD); blob(12, 2, 4, P.steelL); blob(4, 11, 3, P.steelDD); speckle(6, P.steelL);
  });
  for (const n of ['07', '12', '31', '84']) tile('n' + n, () => stencil(n, P.olive, P.white));
  for (const n of ['01', '02', '03', '04', '05', '00']) tile('b' + n, () => stencil(n, P.steelD, P.white));
  tile('jdc', () => { fill(P.olive); speckle(5, P.oliveD); text('JDC', 2, 5, P.white); px(2, 11, P.white, 11, 1); });
  tile('jdcW', () => { fill(P.white); text('JDC', 2, 5, P.red); px(2, 11, P.black, 11, 1); });
  tile('roundel', () => roundel(P.olive));
  tile('roundelS', () => roundel(P.steelD));
  tile('roundelW', () => roundel(P.white));
  tile('hazard', () => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, ((x + y) >> 2) & 1 ? P.black : P.hazard); });
  tile('hazardR', () => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, ((x - y + 32) >> 2) & 1 ? P.white : P.red); });
  tile('visorA', () => glowTile(P.amber, P.amberL, P.amberD));
  tile('visorR', () => glowTile('#ff3a20', '#ffb080', '#a01008'));
  tile('core', () => { // reactor: concentric rings, white-hot centre
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      px(x, y, d < 2.5 ? '#ffffff' : d < 4.5 ? P.amberL : d < 6 ? P.amber : ((x + y) & 1) ? P.amberD : '#ff7a20');
    }
  });
  tile('coreR', () => {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      px(x, y, d < 2.5 ? '#ffffff' : d < 4.5 ? '#ffb080' : d < 6 ? '#ff3a20' : ((x + y) & 1) ? '#7a0a04' : '#d02010');
    }
  });
  tile('lamp', () => { fill(P.amberL); px(2, 2, '#ffffff', 12, 12); px(0, 0, P.amber, T, 1); px(0, 15, P.amber, T, 1); });
  tile('glass', () => { fill(P.glass); for (let i = 0; i < 8; i++) { px(3 + i, 12 - i, P.glassL, 2, 1); } px(10, 12, P.glassL, 4, 1); px(0, 0, '#0c1822', T, 1); });
  tile('cross', () => { fill(P.white); px(6, 2, P.red, 4, 12); px(2, 6, P.red, 12, 4); });
  tile('warn', () => { fill(P.hazard); px(0, 0, P.black, T, 2); px(0, 14, P.black, T, 2); text('!', 6, 5, P.black, 1); px(7, 5, P.black, 2, 3); });
  tile('skin', () => { fill('#d9a77c'); px(0, 6, '#2a2018', T, 2); px(0, 0, '#b9875c', T, 1); }); // eyes band reads as a face
  tile('ghillie', () => { seed = 5; fill('#4e5a32'); for (let i = 0; i < 40; i++) px((rnd() * T) | 0, (rnd() * T) | 0, rnd() < 0.5 ? '#6f7a40' : '#2e3418', 1, 2); });
  tile('rotor', () => { fill('rgba(0,0,0,0)'); px(0, 6, '#2a2c30', T, 4); px(13, 6, P.hazard, 3, 4); });
}

let _tex = null;
export function atlasTexture() {
  if (_tex) return _tex;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  cursor = 0; seed = 1234567;
  drawAll();
  _tex = new THREE.CanvasTexture(canvas);
  _tex.magFilter = THREE.NearestFilter; _tex.minFilter = THREE.NearestFilter;
  _tex.generateMipmaps = false;
  _tex.colorSpace = THREE.SRGBColorSpace;
  _tex.wrapS = _tex.wrapT = THREE.ClampToEdgeWrapping;
  return _tex;
}
// [col, rowFromBottom] in tile units
export function tileOrigin(name) {
  if (!ctx) atlasTexture();
  const t = LAYOUT[name] || LAYOUT.plain;
  return [t[0], N - 1 - t[1]];
}
export const tileNames = () => { if (!ctx) atlasTexture(); return Object.keys(LAYOUT); };
