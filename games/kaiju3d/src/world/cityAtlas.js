// The city's one shared pixel-art atlas (512 x 512, 16 px tiles, NearestFilter, no mipmaps).
// OWNER: city agent. Everything is painted in code into a byte buffer: RGB = colour,
// A = 255 for self-lit pixels (lit windows, shop light, sign faces), 0 for lit-by-scene pixels.
// Coordinates are in atlas pixels with y DOWN; uv v = y / 512 (DataTexture rows are not flipped).
//
// Layout (y ranges):
//   0..127    facade tiles 16x16: rows F.office, F.apt, F.shop, F.house, F.glass, F.ind, F.roof
//   128..255  vertical signs 16x64 (2 rows of 32)
//   256..319  horizontal shop signs 64x16 (4 rows of 8)
//   320..383  rooftop billboards 64x32 (2 rows of 8)
//   384..479  props: vending fronts, lanterns, road text, car cells, train side
//   480..511  4x4 colour swatches for vertex-free low-poly props (sw(name) -> uv)

import * as THREE from 'three';

export const AT = 512;
export const F = { office: 0, apt: 1, shop: 2, house: 3, glass: 4, ind: 5, roof: 6, misc: 7 };
// roof row columns
export const ROOF = { concrete: 0, concrete2: 1, kawara: 2, kawara2: 3, parapet: 4, rubble: 5, rubble2: 6, viaduct: 7, rails: 8, bridge: 9, deck: 10, stairs: 11, tank: 12, tankBand: 13, corr: 14, skylight: 15, paving: 16, gravel: 17 };

// sign word lists (original names / generic words only)
export const VSIGNS = [
  ['ラーメン', '#c81e28', '#fff4d8'], ['カラオケ', '#16163a', '#ff2e88'], ['喫茶', '#f4f1e8', '#1d3fbf'], ['居酒屋', '#7a1414', '#ffd400'],
  ['本屋', '#f4f1e8', '#c81e28'], ['薬', '#ffd400', '#1d3fbf'], ['ホテル', '#140c26', '#2ee6ff'], ['電器', '#1d3fbf', '#f4f1e8'],
  ['寿司', '#f4f1e8', '#111111'], ['焼鳥', '#ff3b30', '#fff4d8'], ['スナック', '#2a0a2a', '#ff6ad5'], ['ゲーム', '#101018', '#6aff5a'],
  ['麻雀', '#0d4a2a', '#f4f1e8'], ['銭湯', '#1d3fbf', '#ffffff'], ['うどん', '#f4f1e8', '#7a3a10'], ['餃子', '#ffae42', '#5a1010'],
  ['定食', '#f4f1e8', '#1a6a2a'], ['バー', '#0c0c14', '#ffae42'], ['銀河', '#ff2e88', '#ffe84a'], ['月光', '#101030', '#ffe84a'],
  ['たばこ', '#f4f1e8', '#c81e28'], ['中華', '#c81e28', '#ffd400'], ['質', '#111111', '#f4f1e8'], ['映画', '#2a0a3a', '#2ee6ff'],
  ['酒', '#f4f1e8', '#111111'], ['整体', '#2ee6ff', '#0c2040'], ['金星', '#14081e', '#ff2e88'], ['大吉', '#ffd400', '#c81e28'],
];
export const HSIGNS = [
  ['喫茶みどり', '#1a5a2a', '#f4f1e8'], ['ラーメン一番', '#c81e28', '#fff4d8'], ['カラオケ', '#ff2e88', '#ffffff'], ['居酒屋たぬき', '#2a1a0a', '#ffae42'],
  ['パーラー銀河', '#14081e', '#ffe84a'], ['24h まちかど', '#f4f1e8', '#1d6a3f'], ['薬局', '#1d3fbf', '#ffffff'], ['電器センター', '#ffd400', '#c81e28'],
  ['クリーニング', '#2ee6ff', '#0c2040'], ['不動産', '#f4f1e8', '#1d3fbf'], ['歯科', '#f4f1e8', '#1a6a2a'], ['学習塾', '#ff6a1a', '#ffffff'],
  ['ゲームセンター', '#101018', '#2ee6ff'], ['コインランドリー', '#f4f1e8', '#ff2e88'], ['焼肉', '#111111', '#ff3b30'], ['ホテル', '#2a0a3a', '#ff6ad5'],
];
export const BILLBOARDS = 12;

// ------------------------------------------------------------------ painter
const buf = new Uint8Array(AT * AT * 4);
function hex(h) { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const cache = new Map();
function col(c) { if (Array.isArray(c)) return c; let v = cache.get(c); if (!v) { v = hex(c); cache.set(c, v); } return v; }
function px(x, y, c, em = false) {
  if (x < 0 || y < 0 || x >= AT || y >= AT) return;
  const o = (y * AT + x) * 4, v = col(c);
  buf[o] = v[0]; buf[o + 1] = v[1]; buf[o + 2] = v[2]; buf[o + 3] = em ? 255 : 0;
}
function rect(x, y, w, h, c, em = false) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, c, em); }
function shade(x, y, w, h, k) { // darken/brighten existing pixels (keeps emissive flag)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = ((y + j) * AT + x + i) * 4;
    for (let n = 0; n < 3; n++) buf[o + n] = Math.max(0, Math.min(255, buf[o + n] * k));
  }
}
let rs = 12345;
function rnd() { rs = (rs * 16807) % 2147483647; return rs / 2147483647; }
function speckle(x, y, w, h, cols, p = 0.25) { // sparse random pixels from a small palette
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (rnd() < p) px(x + i, y + j, cols[(rnd() * cols.length) | 0]);
}
function lerpC(a, b, t) { a = col(a); b = col(b); return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * t)); }

// crisp pixel text: canvas text thresholded to 1-bit
const FONT = '"DotGothic16","Hiragino Kaku Gothic ProN","Hiragino Sans","Noto Sans JP","Noto Sans CJK JP","Yu Gothic","Meiryo","IPAGothic","MS Gothic",sans-serif';
let tcv = null, tg = null;
function glyphs(str, w, h, size, vertical, weight = 'bold') {
  if (!tcv) { tcv = document.createElement('canvas'); tg = tcv.getContext('2d', { willReadFrequently: true }); }
  tcv.width = w; tcv.height = h;
  tg.clearRect(0, 0, w, h);
  tg.fillStyle = '#fff'; tg.textBaseline = 'middle'; tg.textAlign = 'center';
  tg.font = `${weight} ${size}px ${FONT}`;
  const chars = [...str];
  if (vertical) {
    const step = h / chars.length;
    chars.forEach((ch, k) => {
      const rot = ch === 'ー';
      tg.save(); tg.translate(w / 2, step * (k + 0.5) + 0.5);
      if (rot) tg.rotate(Math.PI / 2);
      tg.fillText(ch, 0, 0); tg.restore();
    });
  } else {
    const m = tg.measureText(str).width;
    const sx = m > w - 2 ? (w - 2) / m : 1;
    tg.save(); tg.translate(w / 2, h / 2 + 0.5); tg.scale(sx, 1); tg.fillText(str, 0, 0); tg.restore();
  }
  return tg.getImageData(0, 0, w, h).data;
}
function text(str, x, y, w, h, c, { size = 12, vertical = false, em = true, outline = null, thr = 120, weight } = {}) {
  const d = glyphs(str, w, h, size, vertical, weight);
  if (outline) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (d[(j * w + i) * 4 + 3] >= thr) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
      const a = i + dx, b = j + dy;
      if (a >= 0 && b >= 0 && a < w && b < h && d[(b * w + a) * 4 + 3] >= thr) { near = true; break; }
    }
    if (near) px(x + i, y + j, outline, em);
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (d[(j * w + i) * 4 + 3] >= thr) px(x + i, y + j, c, em);
}

// ------------------------------------------------------------------ facade tiles
const T = (col_, row) => [col_ * 16, row * 16];
const WALL = '#a8a6ae', WALL_D = '#92909a', WALL_L = '#b8b6be';
function wallBase(x, y, c1 = WALL, c2 = WALL_D) { rect(x, y, 16, 16, c1); speckle(x, y, 16, 16, [c2, WALL_L], 0.12); }
const LIT_W = ['#ffd68a', '#ffc46a', '#ffe2a8'], LIT_C = ['#d8f0ff', '#bfe4ff', '#e8fbff'];

function windowTile(x, y, kind, variant) {
  // office: opening 2..13 x 3..12 ; apt: sliding window 1..9 x 2..9 + balcony 10..15
  if (kind === 'office') {
    wallBase(x, y);
    rect(x, y + 13, 16, 3, '#6e6c76'); // spandrel
    rect(x + 1, y + 2, 14, 11, '#24222c'); // frame
    const lit = variant >= 2;
    const c = variant === 4 || variant === 5 ? LIT_C : LIT_W;
    if (!lit) {
      rect(x + 2, y + 3, 12, 9, variant === 1 ? '#1e2434' : '#181c28');
      px(x + 3, y + 5, '#33405c'); px(x + 4, y + 4, '#33405c'); px(x + 3, y + 4, '#33405c');
      if (variant === 7) { rect(x + 9, y + 9, 5, 4, '#b8b8b0'); rect(x + 10, y + 10, 2, 2, '#55555a'); }
    } else {
      rect(x + 2, y + 3, 12, 9, c[0], true);
      if (variant === 3 || variant === 5) rect(x + 2, y + 3, 12, 4, variant === 5 ? '#9ac0d8' : '#d8a058', true);
      if (variant === 6) { rect(x + 9, y + 7, 3, 5, '#5a3a28', true); rect(x + 9, y + 5, 3, 2, '#5a3a28', true); }
      rect(x + 2, y + 11, 12, 1, variant === 4 || variant === 5 ? '#8ab0c8' : '#b88a48', true);
    }
    rect(x + 7, y + 3, 1, 9, '#24222c'); // mullion
    return;
  }
  if (kind === 'apt') {
    wallBase(x, y, '#b4b0a6', '#a09c92');
    rect(x + 1, y + 1, 10, 9, '#2a2622');
    const lit = variant === 2 || variant === 3 || variant === 4 || variant === 5;
    const c = variant === 4 ? LIT_C : LIT_W;
    if (lit) {
      rect(x + 2, y + 2, 8, 7, c[variant === 5 ? 1 : 0], true);
      if (variant === 2) { rect(x + 2, y + 2, 3, 7, '#e0a060', true); rect(x + 7, y + 2, 3, 7, '#e0a060', true); }
      rect(x + 5, y + 2, 1, 7, '#2a2622');
    } else {
      rect(x + 2, y + 2, 8, 7, variant === 0 ? '#3a3040' : '#14161e');
      if (variant === 0) rect(x + 2, y + 2, 3, 7, '#4a3a4e');
      rect(x + 5, y + 2, 1, 7, '#2a2622');
    }
    // balcony slab + rail
    rect(x, y + 10, 16, 1, '#c8c4ba');
    rect(x, y + 11, 16, 4, '#5e5a58');
    for (let i = 0; i < 16; i += 2) rect(x + i, y + 11, 1, 4, '#9a968e');
    rect(x, y + 15, 16, 1, '#c8c4ba');
    if (variant === 3 || variant === 6) { rect(x + 2, y + 9, 2, 3, '#4a7ac8'); rect(x + 5, y + 9, 2, 4, '#e8e4d8'); rect(x + 8, y + 9, 2, 3, '#c84a5a'); }
    if (variant === 7 || variant === 1) { rect(x + 11, y + 6, 4, 4, '#d4d2c8'); rect(x + 12, y + 7, 2, 2, '#66666a'); }
    return;
  }
}

function shopTile(x, y, v) {
  rect(x, y, 16, 16, '#6a6670');
  rect(x, y, 16, 1, '#4a4650');
  const fascia = ['#c81e28', '#1d3fbf', '#f4f1e8', '#ffd400', '#2a1a0a', '#ff2e88', '#1a6a3a', '#2ee6ff', '#ffae42', '#3a2a50'][v % 10];
  if (v === 0 || v === 1) { // roll-down shutter (closed)
    rect(x + 1, y + 2, 14, 14, '#7c808a');
    for (let j = 0; j < 14; j += 2) rect(x + 1, y + 2 + j, 14, 1, '#5c606a');
    rect(x + 1, y + 2, 14, 1, '#3a3c44');
    if (v === 1) { rect(x + 3, y + 9, 5, 2, '#c8306a'); rect(x + 8, y + 10, 4, 2, '#30a8c8'); px(x + 6, y + 8, '#c8306a'); }
    return;
  }
  rect(x, y + 1, 16, 3, fascia, true); // lit fascia band
  rect(x + 2, y + 2, 12, 1, lerpC(fascia, '#ffffff', 0.6), true);
  rect(x, y + 4, 16, 12, '#1e1c24');
  if (v === 2) { // lit glass shop (warm), shelves
    rect(x + 1, y + 5, 14, 11, '#ffcf87', true);
    for (let j = 7; j < 16; j += 3) rect(x + 1, y + 5 + j - 5, 14, 1, '#a0703a', true);
    rect(x + 7, y + 5, 1, 11, '#1e1c24');
  } else if (v === 3 || v === 4) { // noren curtain over a lit doorway
    rect(x + 2, y + 5, 12, 11, '#ffc070', true);
    const nc = v === 3 ? '#b0202a' : '#1c2a6a';
    rect(x + 2, y + 5, 12, 5, nc, true);
    rect(x + 5, y + 5, 1, 5, '#1e1c24'); rect(x + 10, y + 5, 1, 5, '#1e1c24');
    rect(x + 7, y + 6, 2, 2, '#f4f1e8', true);
    rect(x + 2, y + 14, 12, 2, '#6a4a2a', true);
  } else if (v === 5) { // bright 24h store
    rect(x + 1, y + 5, 14, 11, '#f4f6ff', true);
    rect(x + 1, y + 6, 14, 1, '#2a8a5a', true); rect(x + 1, y + 7, 14, 1, '#ff8a20', true);
    for (let i = 2; i < 15; i += 4) rect(x + i, y + 10, 2, 5, '#9ab0c8', true);
  } else if (v === 6) { // izakaya: wooden lattice with warm light behind
    rect(x + 1, y + 5, 14, 11, '#ffae42', true);
    for (let i = 1; i < 15; i += 2) rect(x + i, y + 5, 1, 11, '#4a2a14', true);
    rect(x + 1, y + 9, 14, 1, '#4a2a14', true);
    rect(x + 12, y + 5, 3, 4, '#ff3b30', true); px(x + 13, y + 6, '#111111', true);
  } else if (v === 7) { // pachinko/game hall: glitter
    rect(x + 1, y + 5, 14, 11, '#2a0a2a', true);
    const gc = ['#ffe84a', '#ff2e88', '#2ee6ff', '#ffffff', '#6aff5a'];
    for (let j = 0; j < 11; j++) for (let i = 0; i < 14; i++) if ((i + j * 2) % 3 === 0) px(x + 1 + i, y + 5 + j, gc[(i * 7 + j * 3) % 5], true);
  } else if (v === 8) { // electronics: cool light + tv screens
    rect(x + 1, y + 5, 14, 11, '#bfe8ff', true);
    rect(x + 2, y + 7, 4, 3, '#1d3fbf', true); rect(x + 7, y + 7, 4, 3, '#30c870', true); rect(x + 2, y + 11, 4, 3, '#ff2e88', true); rect(x + 7, y + 11, 4, 3, '#1d3fbf', true);
  } else { // narrow stair entrance (bar building)
    rect(x + 5, y + 5, 6, 11, '#2a1a24');
    for (let j = 6; j < 16; j += 2) rect(x + 6, y + j, 4, 1, '#ff6ad5', true);
    rect(x + 1, y + 6, 3, 8, '#120e16'); rect(x + 12, y + 6, 3, 8, '#120e16');
  }
}

function houseTile(x, y, v) {
  rect(x, y, 16, 16, '#b4ac9c'); speckle(x, y, 16, 16, ['#a49c8c', '#c0b8a8'], 0.15);
  rect(x, y, 16, 1, '#5a3a24'); rect(x, y + 15, 16, 1, '#5a3a24');
  if (v === 0 || v === 1) { // window: dark or lit shoji
    rect(x + 3, y + 4, 10, 7, '#3e2818');
    if (v === 1) { rect(x + 4, y + 5, 8, 5, '#ffd890', true); for (let i = 4; i < 12; i += 3) rect(x + i + 2, y + 5, 1, 5, '#8a6a3a', true); rect(x + 4, y + 7, 8, 1, '#8a6a3a', true); }
    else rect(x + 4, y + 5, 8, 5, '#1a1a22');
  } else if (v === 2) { // entrance with porch light
    rect(x + 4, y + 4, 8, 12, '#4a2e1a'); rect(x + 5, y + 5, 6, 10, '#6a4428');
    rect(x + 6, y + 2, 4, 2, '#ffe8b0', true);
  } else { // wall + ac unit
    rect(x + 8, y + 9, 6, 5, '#d4d2c8'); rect(x + 9, y + 10, 3, 3, '#66666a');
    rect(x + 2, y + 2, 1, 14, '#6a6a70');
  }
}

function glassTile(x, y, v) {
  rect(x, y, 16, 16, '#1a2438');
  for (let i = 0; i < 16; i += 4) rect(x + i, y, 1, 16, '#2e3a52');
  rect(x, y + 14, 16, 2, '#3a4458');
  if (v === 1 || v === 2) {
    const c = v === 1 ? LIT_W : LIT_C;
    for (let i = 1; i < 16; i += 4) rect(x + i, y + 2, 3, 11, c[(i >> 2) % 3], true);
    if (v === 1) rect(x + 9, y + 2, 3, 11, '#1a2438');
  } else if (v === 3) {
    for (let k = 0; k < 6; k++) px(x + 2 + k * 2, y + 12 - k * 2, '#4a6a9a'), px(x + 3 + k * 2, y + 12 - k * 2, '#3a5a8a');
  }
}

function indTile(x, y, v) {
  if (v === 3 || v === 4) { // LPG tank metal: pale with weld seams (+ stencil band)
    rect(x, y, 16, 16, '#c8c8c4'); speckle(x, y, 16, 16, ['#b8b8b4', '#d4d4d0'], 0.15);
    rect(x, y + 7, 16, 1, '#9a9a96');
    if (v === 4) { rect(x, y + 5, 16, 5, '#e6e4dc'); rect(x, y + 6, 16, 3, '#c81e28'); }
    return;
  }
  rect(x, y, 16, 16, '#6e7276');
  for (let i = 0; i < 16; i += 2) rect(x + i, y, 1, 16, '#5a5e62');
  if (v === 1) { rect(x + 2, y + 4, 12, 12, '#8a8e94'); for (let j = 4; j < 16; j += 2) rect(x + 2, y + j, 12, 1, '#6a6e74'); rect(x + 1, y + 3, 14, 1, '#ffd400'); }
  if (v === 2) { rect(x + 3, y + 3, 10, 3, '#d8ffe0', true); rect(x + 7, y + 3, 1, 3, '#5a5e62'); }
}

function roofTile(x, y, v) {
  switch (v) {
    case ROOF.concrete: case ROOF.concrete2: {
      const g = v === ROOF.concrete;
      const a = g ? '#9a8e84' : '#6a9070', b = g ? '#7a6e66' : '#52745a', l = g ? '#aa9e94' : '#7aa080';
      rect(x, y, 16, 16, a); speckle(x, y, 16, 16, [b, l], 0.16);
      rect(x, y, 16, 1, b); rect(x, y, 1, 16, b);
      if (g) { rect(x + 10, y + 3, 3, 3, '#4a4852'); rect(x + 10, y + 3, 3, 1, '#b0aeb8'); rect(x + 2, y + 11, 4, 2, '#5e5c68'); }
      else { rect(x + 3, y + 3, 2, 2, '#4a5a4e'); }
      break;
    }
    case ROOF.kawara: case ROOF.kawara2: {
      const a = v === ROOF.kawara ? '#6a7890' : '#946a56', b = v === ROOF.kawara ? '#3a4458' : '#5a3a2e', c = v === ROOF.kawara ? '#8a98b0' : '#b08a74';
      rect(x, y, 16, 16, a);
      for (let j = 0; j < 16; j += 4) { rect(x, y + j + 3, 16, 1, b); rect(x, y + j, 16, 1, c); for (let i = (j >> 2) % 2 ? 0 : 2; i < 16; i += 4) rect(x + i, y + j + 1, 1, 2, b); }
      break;
    }
    case ROOF.corr: rect(x, y, 16, 16, '#7a8288'); for (let i = 0; i < 16; i += 2) rect(x + i, y, 1, 16, '#626a70'); speckle(x, y, 16, 16, ['#8a5a3a', '#6a4a3a'], 0.05); break;
    case ROOF.skylight: roofTile(x, y, ROOF.corr); rect(x + 3, y + 2, 10, 12, '#2a3040'); for (let j = 3; j < 14; j += 2) rect(x + 4, y + j, 8, 1, '#d8f0e8', true); break;
    case ROOF.paving:
      rect(x, y, 16, 16, '#7a7680');
      for (let j = 0; j < 16; j += 4) for (let i = 0; i < 16; i += 4) { rect(x + i, y + j, 4, 4, ((i + j) >> 2) % 2 ? '#86828c' : '#6e6a76'); px(x + i, y + j, '#5a5662'); }
      break;
    case ROOF.gravel: rect(x, y, 16, 16, '#8a8478'); speckle(x, y, 16, 16, ['#a09a8c', '#6e685e', '#b0aa9a'], 0.5); break;
    case ROOF.parapet: rect(x, y, 16, 16, '#b8b0a8'); rect(x, y + 12, 16, 4, '#7a7068'); rect(x, y, 16, 2, '#d8d0c8'); speckle(x, y + 2, 16, 10, ['#a8a098'], 0.2); break;
    case ROOF.rubble: case ROOF.rubble2:
      rect(x, y, 16, 16, '#6a6670'); speckle(x, y, 16, 16, ['#4a4650', '#827e88', '#3a3640'], 0.45);
      if (v === ROOF.rubble2) { for (let k = 0; k < 4; k++) rect(x + 2 + k * 4, y + 1 + (k % 2) * 3, 1, 10, '#8a4a2a'); }
      else { rect(x + 2, y + 6, 6, 1, '#2a2630'); rect(x + 7, y + 7, 5, 1, '#2a2630'); }
      break;
    case ROOF.viaduct: rect(x, y, 16, 16, '#7a7880'); speckle(x, y, 16, 16, ['#6a6870', '#86848c'], 0.18); for (let i = 3; i < 16; i += 7) rect(x + i, y + 4, 1, 12, '#5e5c64'); rect(x, y, 16, 3, '#9a98a0'); break;
    case ROOF.rails:
      rect(x, y, 16, 16, '#5a5660'); speckle(x, y, 16, 16, ['#6e6a72', '#46424a'], 0.45);
      for (let i = 0; i < 16; i += 3) rect(x + i, y + 2, 2, 12, '#6a5444');
      rect(x, y + 4, 16, 1, '#d0d0d8'); rect(x, y + 11, 16, 1, '#d0d0d8'); rect(x, y, 16, 1, '#8a8890'); rect(x, y + 15, 16, 1, '#8a8890');
      break;
    case ROOF.bridge: rect(x, y, 16, 16, '#3e6a78'); rect(x, y, 16, 2, '#5a8a98'); for (let i = 1; i < 16; i += 3) rect(x + i, y + 2, 1, 8, '#2a4a56'); rect(x, y + 10, 16, 1, '#5a8a98'); rect(x, y + 11, 16, 5, '#2e5260'); break;
    case ROOF.deck: rect(x, y, 16, 16, '#5a5660'); speckle(x, y, 16, 16, ['#4a4650'], 0.2); rect(x, y, 16, 1, '#3e6a78'); rect(x, y + 15, 16, 1, '#3e6a78'); break;
    case ROOF.stairs: rect(x, y, 16, 16, '#4a4650'); for (let j = 0; j < 16; j += 2) rect(x, y + j, 16, 1, '#6a6670'); rect(x, y, 2, 16, '#3e6a78'); rect(x + 14, y, 2, 16, '#3e6a78'); break;
    case ROOF.tank: indTile(x, y, 3); break;
    case ROOF.tankBand: indTile(x, y, 4); break;
    default: rect(x, y, 16, 16, '#606060');
  }
}

// ------------------------------------------------------------------ signs
function frame(x, y, w, h, bg, edge) {
  rect(x, y, w, h, bg, true);
  rect(x, y, w, 1, edge, true); rect(x, y + h - 1, w, 1, edge, true); rect(x, y, 1, h, edge, true); rect(x + w - 1, y, 1, h, edge, true);
}
function vSign(k, word, bg, fg) {
  const x = (k % 32) * 16, y = 128 + Math.floor(k / 32) * 64;
  const dark = col(bg).reduce((a, b) => a + b, 0) < 200;
  frame(x, y, 16, 64, bg, dark ? fg : lerpC(bg, '#000000', 0.35));
  const n = [...word].length;
  const hh = Math.min(62, n * 15 + 2), y0 = y + 1 + Math.floor((62 - hh) / 2);
  text(word, x + 1, y0, 14, hh, fg, { size: n === 1 ? 14 : 13, vertical: true, outline: dark ? null : null });
  if (dark) { // neon tubes: a thin second colour line inside the border
    rect(x + 2, y + 2, 12, 1, lerpC(fg, bg, 0.5), true); rect(x + 2, y + 61, 12, 1, lerpC(fg, bg, 0.5), true);
  }
}
function hSign(k, word, bg, fg) {
  const x = (k % 8) * 64, y = 256 + Math.floor(k / 8) * 16;
  const dark = col(bg).reduce((a, b) => a + b, 0) < 200;
  frame(x, y, 64, 16, bg, dark ? fg : lerpC(bg, '#000000', 0.3));
  text(word, x + 2, y + 1, 60, 14, fg, { size: 12 });
}
function billboard(k) {
  const x = (k % 8) * 64, y = 320 + Math.floor(k / 8) * 32;
  const B = [
    () => { frame(x, y, 64, 32, '#1d3fbf', '#f4f1e8'); text('KTV 8', x + 2, y + 2, 38, 16, '#f4f1e8', { size: 14, weight: 'bold' }); rect(x + 44, y + 4, 16, 12, '#e01b24', true); text('8', x + 44, y + 3, 16, 14, '#ffffff', { size: 13 }); text('ニュース', x + 2, y + 18, 60, 12, '#ffd400', { size: 11 }); },
    () => { frame(x, y, 64, 32, '#ffd400', '#c81e28'); text('大売出し', x + 2, y + 2, 60, 16, '#c81e28', { size: 14 }); text('SALE 50%', x + 2, y + 18, 60, 12, '#111111', { size: 10 }); },
    () => { frame(x, y, 64, 32, '#101830', '#2ee6ff'); rect(x + 4, y + 6, 14, 20, '#e8e4d8', true); rect(x + 6, y + 9, 10, 6, '#ff3b30', true); text('ドリンク', x + 20, y + 4, 42, 12, '#2ee6ff', { size: 10 }); text('冷たい!', x + 20, y + 17, 42, 12, '#f4f1e8', { size: 10 }); },
    () => { frame(x, y, 64, 32, '#c81e28', '#f4f1e8'); rect(x + 4, y + 14, 18, 10, '#f4f1e8', true); rect(x + 6, y + 10, 14, 4, '#ffae42', true); text('カップ麺', x + 24, y + 4, 38, 12, '#ffffff', { size: 10 }); text('新発売', x + 24, y + 17, 38, 12, '#ffd400', { size: 10 }); },
    () => { frame(x, y, 64, 32, '#14081e', '#ff2e88'); text('パーラー', x + 2, y + 2, 60, 13, '#ff2e88', { size: 11 }); text('銀河', x + 2, y + 15, 60, 16, '#ffe84a', { size: 14 }); },
    () => { frame(x, y, 64, 32, '#f4f1e8', '#1d3fbf'); text('新浜銀行', x + 2, y + 3, 60, 14, '#1d3fbf', { size: 12 }); rect(x + 4, y + 20, 56, 2, '#1d3fbf', true); text('SHINHAMA', x + 2, y + 22, 60, 9, '#1d3fbf', { size: 8 }); },
    () => { frame(x, y, 64, 32, '#0c0c14', '#ffae42'); text('ビール', x + 22, y + 3, 40, 14, '#ffae42', { size: 12 }); rect(x + 5, y + 8, 12, 16, '#ffae42', true); rect(x + 5, y + 6, 12, 4, '#f4f1e8', true); rect(x + 17, y + 12, 3, 8, '#ffae42', true); text('かんぱい', x + 22, y + 18, 40, 12, '#f4f1e8', { size: 10 }); },
    () => { frame(x, y, 64, 32, '#1a6a3a', '#f4f1e8'); text('新浜駅', x + 2, y + 2, 60, 15, '#f4f1e8', { size: 13 }); text('← 徒歩3分', x + 2, y + 18, 60, 12, '#ffd400', { size: 10 }); },
    () => { frame(x, y, 64, 32, '#2a0a3a', '#2ee6ff'); text('カラオケ', x + 2, y + 2, 60, 15, '#2ee6ff', { size: 13 }); text('1時間 500円', x + 2, y + 18, 60, 12, '#ff6ad5', { size: 9 }); },
    () => { frame(x, y, 64, 32, '#e01b24', '#ffd400'); text('緊急', x + 2, y + 2, 28, 28, '#ffd400', { size: 13, vertical: true }); text('避難', x + 32, y + 2, 30, 13, '#ffffff', { size: 12 }); text('EVACUATE', x + 32, y + 18, 30, 11, '#ffffff', { size: 7 }); },
    () => { frame(x, y, 64, 32, '#101018', '#6aff5a'); text('GAME', x + 2, y + 2, 60, 14, '#6aff5a', { size: 13 }); text('ゲームセンター', x + 2, y + 18, 60, 12, '#ffe84a', { size: 9 }); },
    () => { frame(x, y, 64, 32, '#ff2e88', '#ffffff'); text('ホテル', x + 2, y + 2, 60, 14, '#ffffff', { size: 12 }); text('月光', x + 2, y + 17, 60, 14, '#ffe84a', { size: 12 }); },
  ];
  B[k % B.length]();
}

// ------------------------------------------------------------------ props
export const PR = {
  vending: [0, 384, 16, 32], // 4 variants side by side (x += 16)
  lantern: [64, 384, 16, 16], // 3 variants (x += 16)
  stop: [128, 384, 32, 96],   // 止まれ road text (white)
  car: [160, 384, 32, 16],    // car cells: col = variant, 11 per row, 4 rows
  train: [160, 448, 64, 16],
  trainEnd: [224, 448, 16, 16],
  torii: [240, 448, 16, 16],
  pole: [256, 448, 16, 16],
  tree: [272, 448, 16, 16],
  lmSign: [0, 416, 64, 16],    // landmark name plates: 2 columns x 4 rows (lmSignPx(k))
  lmWin: [288, 448, 16, 16],   // landmark lit-window band tiles (x += 16: cyan, amber, white, magenta)
  water: [352, 448, 16, 16],   // (reserved)
};
// landmark name plates (original names): KTV 8 tower, big wheel, substation, refinery, lucky cat, pagoda, stadium, KTV logo
export const LM_SIGNS = [
  ['KTV8タワー', '#1d3fbf', '#f4f1e8'], ['大観覧車', '#14081e', '#ff2e88'], ['新浜変電所', '#f4f1e8', '#1d3fbf'], ['新浜石油', '#ffd400', '#c81e28'],
  ['千客万来', '#c81e28', '#ffd400'], ['五重塔', '#2a0a0a', '#ffae42'], ['新浜スタジアム', '#101830', '#2ee6ff'], ['KTV 8', '#e01b24', '#ffffff'],
];
export const lmSignPx = (k) => [(k % 2) * 64, 416 + Math.floor(k / 2) * 16, 64, 16];
function lmSign(k) {
  const [x, y] = lmSignPx(k), [w, bg, fg] = LM_SIGNS[k];
  frame(x, y, 64, 16, bg, fg);
  text(w, x + 2, y + 1, 60, 14, fg, { size: [...w].length > 6 ? 10 : 12, weight: 'bold' });
}
function lmWin(k) {
  const x = PR.lmWin[0] + k * 16, y = PR.lmWin[1];
  const lit = ['#bfe8ff', '#ffc46a', '#fff4d8', '#ff6ad5'][k];
  rect(x, y, 16, 16, '#18161e');
  for (let i = 0; i < 4; i++) rect(x + 1 + i * 4, y + 4, 3, 8, i === 2 && k === 0 ? '#2a3a4a' : lit, true);
  rect(x, y + 2, 16, 1, '#4a4850'); rect(x, y + 13, 16, 1, '#4a4850');
}
function vending(k) {
  const x = PR.vending[0] + k * 16, y = PR.vending[1];
  const body = ['#e8e8ec', '#c81e28', '#1d3fbf', '#2a8a5a'][k];
  rect(x, y, 16, 32, body);
  rect(x + 1, y + 2, 14, 15, '#f4fbff', true); // lit display window
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
    const cc = ['#ff3b30', '#1d3fbf', '#ffd400', '#2a8a5a', '#ff6a1a', '#8a4ac8'][(r * 5 + c + k) % 6];
    rect(x + 2 + c * 3 - (c > 2 ? 0 : 0), y + 3 + r * 5, 2, 3, cc, true);
    rect(x + 2 + c * 3, y + 6 + r * 5, 2, 1, '#2ee6ff', true); // buttons
  }
  rect(x + 1, y + 18, 14, 2, '#111111', true); rect(x + 2, y + 18, 6, 1, '#2ee6ff', true); rect(x + 9, y + 18, 5, 1, '#ff3b30', true);
  rect(x + 3, y + 21, 4, 3, '#30303a'); rect(x + 10, y + 21, 3, 5, '#30303a');
  rect(x + 2, y + 27, 12, 3, '#18181e');
  rect(x, y, 16, 1, lerpC(body, '#000', 0.3)); rect(x, y + 31, 16, 1, '#202020');
}
function lantern(k) {
  const x = PR.lantern[0] + k * 16, y = PR.lantern[1];
  const c = ['#ff3b30', '#f4f1e8', '#ffae42'][k];
  rect(x, y, 16, 16, c, true);
  for (let j = 2; j < 16; j += 3) rect(x, y + j, 16, 1, lerpC(c, '#000', 0.3), true);
  rect(x, y, 16, 2, '#111111', true); rect(x, y + 14, 16, 2, '#111111', true);
  text(k === 1 ? '祭' : '酒', x + 3, y + 3, 10, 11, k === 1 ? '#c81e28' : '#111111', { size: 10 });
}
function carCell(v) {
  const x = PR.car[0] + (v % 11) * 32, y = PR.car[1] + Math.floor(v / 11) * 16;
  // variants: 0 black taxi, 1 green/yellow taxi, 2 white sedan, 3 red kei, 4 mint kei, 5 white van, 6 blue van, 7 kei truck white, 8 police-ish? (no) silver sedan
  const body = ['#16161a', '#2a8a5a', '#dcdcd8', '#b8262a', '#8ac8b0', '#e4e4e0', '#2a4a8a', '#e8e8e4', '#8a8a92'][v];
  const glass = '#1c2836';
  // side (x 0..24, y 0..8): lower body + window strip
  rect(x, y, 24, 8, body);
  rect(x + 3, y + 1, 18, 3, glass); rect(x + 11, y + 1, 1, 3, body);
  rect(x + 3, y + 6, 4, 2, '#0e0e10'); rect(x + 17, y + 6, 4, 2, '#0e0e10'); // wheels
  rect(x, y + 4, 24, 1, lerpC(body, '#000', 0.25));
  if (v === 1) rect(x, y + 4, 24, 2, '#ffd400');
  if (v === 0) rect(x, y + 5, 24, 1, '#c8a040');
  // front (24..32, 0..8): headlights lit
  rect(x + 24, y, 8, 8, body); rect(x + 25, y + 1, 6, 2, glass);
  rect(x + 24, y + 5, 2, 1, '#fff4d0', true); rect(x + 30, y + 5, 2, 1, '#fff4d0', true); rect(x + 26, y + 5, 4, 1, '#303034');
  // back (24..32, 8..16): tail lights
  rect(x + 24, y + 8, 8, 8, body); rect(x + 25, y + 9, 6, 2, glass);
  rect(x + 24, y + 13, 2, 1, '#ff2020', true); rect(x + 30, y + 13, 2, 1, '#ff2020', true);
  // top (0..24, 8..16)
  rect(x, y + 8, 24, 8, body); rect(x + 6, y + 9, 12, 6, lerpC(body, '#000', 0.15));
  if (v === 0 || v === 1) { rect(x + 11, y + 10, 3, 4, '#ffe84a', true); } // taxi andon
  if (v === 7) { rect(x + 9, y + 9, 14, 6, '#5a5a60'); }
}

// ------------------------------------------------------------------ swatches
const SW = {};
let swN = 0;
function swatch(name, c, em = false) {
  const x = (swN % 128) * 4, y = 480 + Math.floor(swN / 128) * 4;
  rect(x, y, 4, 4, c, em);
  SW[name] = [(x + 2) / AT, (y + 2) / AT];
  swN++;
}
export function sw(name) { return SW[name] || SW.grey; }

// ------------------------------------------------------------------ build
let texture = null;
export function cityAtlas() {
  if (texture) return texture;
  buf.fill(0);
  rs = 12345;
  for (let v = 0; v < 8; v++) { const [x, y] = T(v, F.office); windowTile(x, y, 'office', v); }
  for (let v = 8; v < 11; v++) { // side walls
    const [x, y] = T(v, F.office);
    wallBase(x, y);
    if (v === 8) { rect(x + 12, y, 2, 16, '#6a6870'); rect(x + 12, y + 7, 2, 1, '#4a4850'); speckle(x, y + 10, 10, 6, ['#7e7c86'], 0.3); }
    else { rect(x + 5, y + 4, 6, 6, '#24222c'); rect(x + 6, y + 5, 4, 4, v === 9 ? '#ffd68a' : '#1e2434', v === 9); }
  }
  for (let v = 0; v < 8; v++) { const [x, y] = T(v, F.apt); windowTile(x, y, 'apt', v); }
  for (let v = 0; v < 10; v++) { const [x, y] = T(v, F.shop); shopTile(x, y, v); }
  for (let v = 0; v < 4; v++) { const [x, y] = T(v, F.house); houseTile(x, y, v); }
  for (let v = 0; v < 4; v++) { const [x, y] = T(v, F.glass); glassTile(x, y, v); }
  for (let v = 0; v < 5; v++) { const [x, y] = T(v, F.ind); indTile(x, y, v); }
  for (let v = 0; v < 18; v++) { const [x, y] = T(v, F.roof); roofTile(x, y, v); }
  VSIGNS.forEach(([w, bg, fg], k) => vSign(k, w, bg, fg));
  // second set: same words, inverted colours (more variety for free)
  VSIGNS.forEach(([w, bg, fg], k) => vSign(32 + k, w, '#0c0a14', [bg, fg].sort((a, b) => col(b).reduce((s, v) => s + v, 0) - col(a).reduce((s, v) => s + v, 0))[0] === '#f4f1e8' ? fg : bg));
  HSIGNS.forEach(([w, bg, fg], k) => hSign(k, w, bg, fg));
  HSIGNS.forEach(([w, bg, fg], k) => hSign(16 + k, w, '#0c0a14', col(fg).reduce((a, b) => a + b, 0) > 600 ? bg : fg));
  for (let k = 0; k < BILLBOARDS; k++) billboard(k);
  for (let k = 0; k < 4; k++) vending(k);
  for (let k = 0; k < 3; k++) lantern(k);
  // 止まれ road text: three tall, stretched glyphs, white paint (not self-lit)
  { const [x, y, w, h] = PR.stop; text('止まれ', x, y, w, h, '#d8d8dc', { size: 30, vertical: true, em: false, thr: 100 }); }
  for (let v = 0; v < 9; v++) carCell(v);
  for (let k = 0; k < LM_SIGNS.length; k++) lmSign(k);
  for (let k = 0; k < 4; k++) lmWin(k);
  { // train side: cream body, green stripe, lit windows
    const [x, y] = PR.train;
    rect(x, y, 64, 16, '#d8d4c8'); rect(x, y + 12, 64, 2, '#2a8a5a'); rect(x, y + 14, 64, 2, '#3a3a40');
    for (let i = 2; i < 64; i += 8) rect(x + i, y + 3, 6, 6, '#ffe8b8', true);
    rect(x + 30, y + 2, 4, 10, '#5a5a60');
    const [ex, ey] = PR.trainEnd;
    rect(ex, ey, 16, 16, '#d8d4c8'); rect(ex + 2, ey + 2, 12, 6, '#1c2836'); rect(ex + 2, ey + 11, 3, 2, '#fff4d0', true); rect(ex + 11, ey + 11, 3, 2, '#fff4d0', true); rect(ex, ey + 12, 16, 2, '#2a8a5a');
  }
  // swatches for vertex-free low-poly props
  const S = {
    grey: '#7a7880', dark: '#2a2830', black: '#141218', pole: '#6a6660', poleDark: '#4a4640', wire: '#18161c',
    concrete: '#8a8890', concreteD: '#5e5c66', white: '#d8d6d0', steel: '#9aa0a8', steelD: '#5a6068',
    vermilion: '#d23a1e', vermilionD: '#8a2410', wood: '#5a3a24', woodD: '#3a2414', stone: '#8a8680', stoneD: '#5a5650',
    gravel: '#6a665e', moss: '#3a4a2e', leaf: '#2c4a30', leafD: '#1e3424', leafL: '#3e6040', trunk: '#4a3426',
    tankWhite: '#d0d0cc', tankBlue: '#3a5a8a', acWhite: '#c8c6c0', acGrill: '#55545a', bbFrame: '#3a3a42',
    bridge: '#3e6a78', bridgeD: '#2a4a56', rubber: '#1a1a1e', rail: '#a8a8b0',
    lampOn: '#fff0c8', lampAmber: '#ffbe6a', signRed: '#ff3b30', transformer: '#7a8088', glass: '#1c2836', roofGreen: '#4e5c58',
    sandbox: '#6a6050', bench: '#7a4a2a', paperWhite: '#f4f1e8',
    // landmarks / harbour
    lmRed: '#c8281e', lmWhite: '#e4e0d8', catWhite: '#f2eee6', catRed: '#d0202a', catPink: '#f08a9a', gold: '#d8a830',
    pagoda: '#a8301c', roofTeal: '#2e4a4a', rust: '#8a4a2a', seat: '#2a4a8a', grass: '#2e5a2a', concreteL: '#a8a6aa',
    boatWhite: '#e0ddd4', boatRed: '#b8302a', boatBlue: '#2a4a7a', hull: '#2a2a32', quay: '#6a6670', pier: '#5a4632',
    insulator: '#c8b89a', pipe: '#b8b0a0', cone: '#e8e4dc',
  };
  for (const k in S) swatch(k, S[k], k === 'lampOn' || k === 'lampAmber' || k === 'paperWhite');
  swatch('emRed', '#ff2020', true); swatch('emWhite', '#fff4d0', true); swatch('emPink', '#ff2e88', true); swatch('emCyan', '#2ee6ff', true);
  swatch('emYellow', '#ffd400', true); swatch('emOrange', '#ff7a1a', true); swatch('emGold', '#ffd040', true); swatch('emGreen', '#6aff5a', true); swatch('emBlue', '#6a8aff', true);

  texture = new THREE.DataTexture(buf, AT, AT, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// uv rect helpers (y-down atlas -> uv), as [u0, v0, u1, v1] where v0 is the TOP edge of the image
export function rectUV(x, y, w, h) { return [x / AT, y / AT, (x + w) / AT, (y + h) / AT]; }
export function vSignRect(k) { return rectUV((k % 32) * 16, 128 + Math.floor(k / 32) * 64, 16, 64); }
export function hSignRect(k) { return rectUV((k % 8) * 64, 256 + Math.floor(k / 8) * 16, 64, 16); }
export function billboardRect(k) { return rectUV((k % 8) * 64, 320 + Math.floor(k / 8) * 32, 64, 32); }
export const VSIGN_N = 32 + VSIGNS.length, HSIGN_N = 16 + HSIGNS.length;
