// Pooled sprite renderer for every FX quad, in the 1997 PS1 style of ART_DIRECTION.md:
// a hand-drawn pixel-art atlas (no smooth gradients), stepped flipbooks, hard alpha,
// screen-door (dithered) transparency, vertices snapped to the 256 px internal grid.
// One draw call per SpriteLayer. OWNER: fx agent.
//
// Each instance: pos (vec3), end (vec3), color (rgba), uv rect, params (w, h, rot, mode). Modes:
//   0 billboard   faces the camera; end.xy = view-space offset
//   1 ground      flat on the XZ plane, rot = angle about Y
//   2 stretched   quad from pos to end facing the camera, h = width (beams)
//   3 hazard      like ground, plus scrolling diagonal hazard stripes (telegraphs)
//   4 pixel       screen-space quad in internal-resolution pixels: w,h = size in px,
//                 end.xy = px offset of its bottom-left corner from the (pixel-snapped) anchor.
//                 Used for 2x2 sparks and the bitmap font, so they stay pixel-exact.
// Layers: additive (alpha is quantized to quarters, PS1 "B+F" style) or opaque screen-door
// (alpha becomes a 4x4 Bayer dissolve, the PS1/Saturn way of doing transparency).
//
// The atlas is 512x512 px, all drawn pixel by pixel (NearestFilter, no mipmaps).
// Exports T (tile ids), FRAMES (flipbook lengths), getAtlas(), SpriteLayer, glyph helpers.

import * as THREE from 'three';
import { G } from '../core/game.js';

// tile ids. Flipbooks occupy consecutive ids (base + frame).
export const T = {
  fire: 0, smoke: 8, star: 14, muzzle: 18, shock: 22, dust: 26, pop: 30,
  square: 34, glow: 35, disc: 36, ring: 37, beam: 38, scorch: 39, shadow: 40,
  teleDisc: 41, teleRing: 42, teleRect: 43, chevron: 44, flare: 45, crack: 46, ember: 47,
  scorch2: 48, chunk: 49,
};
export const FRAMES = { fire: 8, smoke: 6, star: 4, muzzle: 4, shock: 4, dust: 4, pop: 4 };
const NT = 50;

const S = 512;
let atlas = null; // { tex, canvas, uv, glyphUv, gw, adv }

function rnd(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

// --- palette (limited, as the PS1 would have in a 4-bit CLUT) --------------------
const P = {
  white: [255, 250, 228], yellow: [255, 214, 74], orange: [255, 138, 30], red: [224, 48, 26],
  dred: [122, 20, 16], soot: [42, 34, 48], smoke: [74, 64, 80], ash: [110, 100, 116],
  k: [0, 0, 0],
};

export function getAtlas() {
  if (atlas) return atlas;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const img = g.createImageData(S, S);
  const px = img.data;
  const put = (x, y, c, a = 255) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const o = (y * S + x) * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = a;
  };
  const uv = new Float32Array(NT * 4);
  const used = new Uint8Array(16 * 14); // 32 px cells; rows 14-15 hold the font
  // allocate a tile of wc x hc cells, call draw(set, W, H) where set(x, y, color, alpha) is tile-local
  const tile = (id, draw, wc = 1, hc = 1) => {
    let c = 0;
    for (; c < used.length; c++) {
      const cx0 = c % 16, cy0 = (c / 16) | 0; if (cx0 + wc > 16 || cy0 + hc > 14) continue;
      let ok = true;
      for (let j = 0; j < hc && ok; j++) for (let i = 0; i < wc; i++) if (used[c + j * 16 + i]) { ok = false; break; }
      if (ok) break;
    }
    for (let j = 0; j < hc; j++) for (let i = 0; i < wc; i++) used[c + j * 16 + i] = 1;
    const cx = (c % 16) * 32, cy = ((c / 16) | 0) * 32;
    const W = wc * 32, H = hc * 32;
    draw((x, y, col, a) => { x = Math.floor(x); y = Math.floor(y); if (x >= 0 && y >= 0 && x < W && y < H) put(cx + x, cy + y, col, a); }, W, H);
    uv[id * 4] = cx / S; uv[id * 4 + 1] = 1 - (cy + H) / S; uv[id * 4 + 2] = W / S; uv[id * 4 + 3] = H / S;
  };

  // blocky value noise on an 8 px lattice, deterministic
  const noise = (seed) => {
    const r = rnd(seed), N = 8, grid = new Float32Array(N * N);
    for (let i = 0; i < grid.length; i++) grid[i] = r();
    return (x, y) => { // x, y in 0..32
      const fx = (((x % 32) + 32) % 32 / 32) * (N - 1), fy = (((y % 32) + 32) % 32 / 32) * (N - 1), ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const at = (a, b) => grid[(Math.min(N - 1, b)) * N + Math.min(N - 1, a)];
      return (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
    };
  };

  // --- fireball flipbook: chunky blobs, 5 colour bands, burns out into soot ----------
  {
    const r = rnd(11), blobs = [];
    for (let i = 0; i < 7; i++) { const a = r() * 6.283, d = i === 0 ? 0 : 0.35 + r() * 0.4; blobs.push([Math.cos(a) * d, Math.sin(a) * d * 0.8, i === 0 ? 0.75 : 0.42 + r() * 0.25]); }
    const n1 = noise(5);
    for (let f = 0; f < FRAMES.fire; f++) {
      const t = f / (FRAMES.fire - 1);
      const R = 5 + 10.5 * Math.min(1, t * 2.6 + 0.15);
      tile(T.fire + f, (set) => {
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
          let h = -1;
          for (const [bx, by, br] of blobs) {
            const cx = 16 + bx * R, cy = 16 + by * R - t * 4 * (1 - br);
            const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / (br * R);
            h = Math.max(h, 1 - d);
          }
          const nz = n1(x + f * 3, y - f * 4);
          h += (nz - 0.5) * 0.35;
          if (h <= 0.02 + t * t * 0.38) continue;
          const v = h * (1.35 - t * 1.05) + (f === 0 ? 0.3 : 0);
          let c = v > 0.78 ? P.white : v > 0.58 ? P.yellow : v > 0.4 ? P.orange : v > 0.24 ? P.red : P.dred;
          if (t > 0.55 && v < 0.3) c = h > 0.3 ? P.smoke : P.soot;
          if (t > 0.8 && v < 0.4) c = nz > 0.5 ? P.ash : P.smoke;
          set(x, y, c, 255);
        }
      });
    }
  }
  // --- smoke puff flipbook (white/greys, tinted per use) -------------------------
  {
    const n1 = noise(21);
    const sh = [[255, 255, 255], [196, 196, 204], [140, 138, 152], [96, 92, 108]];
    for (let f = 0; f < FRAMES.smoke; f++) {
      const t = f / (FRAMES.smoke - 1), R = 8 + 6 * t;
      tile(T.smoke + f, (set) => {
        const r = rnd(33);
        const bl = []; for (let i = 0; i < 5; i++) { const a = r() * 6.283, d = i ? 0.45 : 0; bl.push([16 + Math.cos(a) * d * R, 17 + Math.sin(a) * d * R * 0.7, (i ? 0.55 : 0.8) * R]); }
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
          let h = -1, lit = 0;
          for (const [cx, cy, br] of bl) {
            const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / br;
            if (1 - d > h) { h = 1 - d; lit = ((cx - x) + (cy - y)) / br; }
          }
          const nz = n1(x, y + f * 2);
          if (h + (nz - 0.5) * 0.3 <= t * 0.55) continue;
          const shade = lit > 0.35 ? 0 : lit > -0.1 ? 1 : lit > -0.5 ? 2 : 3;
          set(x, y, sh[Math.min(3, shade + (t > 0.7 ? 1 : 0))], 255);
        }
      });
    }
  }
  // --- impact star: 8-point star collapsing over 4 frames ------------------------------
  const starPoly = (set, cx, cy, R, r0, pts, col, rot = 0) => {
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
      let a = Math.atan2(dy, dx) - rot; a = ((a % (6.283 / pts)) + 6.283 / pts) % (6.283 / pts);
      const k = Math.abs(a / (6.283 / pts) - 0.5) * 2; // 1 at points, 0 between
      const lim = r0 + (R - r0) * Math.pow(k, 3);
      if (d <= lim) set(x, y, col, 255);
    }
  };
  for (let f = 0; f < FRAMES.star; f++) {
    tile(T.star + f, (set) => {
      const R = [15, 13, 9, 5][f], r0 = [5, 4, 2.5, 1.5][f];
      starPoly(set, 16, 16, R, r0, f % 2 ? 4 : 8, f < 2 ? P.yellow : P.orange, f % 2 ? 0.39 : 0);
      starPoly(set, 16, 16, R * 0.6, r0 * 0.7, 4, P.white, 0);
    });
  }
  // --- muzzle flash: 3-lobe flower that snaps shut -----------------------------------
  for (let f = 0; f < FRAMES.muzzle; f++) {
    tile(T.muzzle + f, (set) => {
      const R = [14, 11, 7, 4][f];
      starPoly(set, 16, 16, R, R * 0.35, 6, f < 2 ? P.orange : P.red, f * 0.3);
      starPoly(set, 16, 16, R * 0.7, R * 0.3, 3, P.yellow, f * 0.5);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (Math.hypot(x + 0.5 - 16, y + 0.5 - 16) < R * 0.28) set(x, y, P.white, 255);
    });
  }
  // --- shockwave ring: thick -> thin -> broken (white, tinted) -------------------------
  for (let f = 0; f < FRAMES.shock; f++) {
    tile(T.shock + f, (set) => {
      const th = [4, 3, 2, 1][f], r = rnd(90 + f);
      const gaps = []; for (let i = 0; i < f * 3; i++) gaps.push(r() * 6.283);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 16);
        if (d > 15.5 || d < 15.5 - th) continue;
        const a = Math.atan2(y - 16, x - 16) + 3.1416;
        if (gaps.some((gp) => Math.abs(a - gp) < 0.3)) continue;
        set(x, y, d > 15.5 - th * 0.5 || th === 1 ? [255, 255, 255] : [150, 150, 150], 255);
      }
    });
  }
  // --- dust puff (white, tinted khaki by caller) ----------------------------------------
  {
    const n1 = noise(61);
    for (let f = 0; f < FRAMES.dust; f++) {
      tile(T.dust + f, (set) => {
        const t = f / (FRAMES.dust - 1);
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
          const d = Math.hypot((x + 0.5 - 16) / 1.1, (y + 0.5 - 18) / 0.85) / 14;
          const nz = n1(x, y);
          const h = 1 - d + (nz - 0.5) * 0.6;
          if (h <= t * 0.6 + 0.05) continue;
          set(x, y, h > 0.55 ? [255, 255, 255] : h > 0.3 ? [190, 186, 180] : [130, 126, 122], 255);
        }
      });
    }
  }
  // --- pop: enemy-death flash diamond, burst into 4 shards ---------------------------
  for (let f = 0; f < FRAMES.pop; f++) {
    tile(T.pop + f, (set) => {
      if (f === 0) { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (Math.abs(x + 0.5 - 16) + Math.abs(y + 0.5 - 16) < 12) set(x, y, Math.abs(x + 0.5 - 16) + Math.abs(y + 0.5 - 16) < 7 ? [255, 255, 255] : [255, 255, 255], 255); return; }
      const off = [0, 5, 9, 12][f], s = [0, 5, 4, 2][f];
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const cx = 16 + dx * off, cy = 16 + dy * off;
        for (let y = -s; y <= s; y++) for (let x = -s; x <= s; x++) if (Math.abs(x) + Math.abs(y) <= s) set(cx + x, cy + y, [255, 255, 255], 255);
      }
      if (f === 1) for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 16); if (d > 12 && d < 14) set(x, y, [255, 255, 255], 255); }
    });
  }
  // --- utility tiles -----------------------------------------------------------------
  tile(T.square, (set) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) set(x, y, [255, 255, 255], 255); });
  tile(T.glow, (set) => { // stepped 3-band disc (the only "gradient": 3 hard rings)
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 16);
      if (d < 5) set(x, y, [255, 255, 255], 255); else if (d < 10) set(x, y, [150, 150, 150], 255); else if (d < 15) set(x, y, [70, 70, 70], 255);
    }
  });
  tile(T.disc, (set) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (Math.hypot(x + 0.5 - 16, y + 0.5 - 16) < 15.5) set(x, y, [255, 255, 255], 255); });
  tile(T.ring, (set) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 16); if (d < 15.5 && d > 13.5) set(x, y, [255, 255, 255], 255); } });
  tile(T.beam, (set) => { // v across the beam: 1px dark edge, colour body, 2 px hot core
    const prof = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 2, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0];
    const cols = [null, [110, 110, 110], [200, 200, 200], [255, 255, 255]];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (prof[y]) set(x, y, cols[prof[y]], 255);
  });
  {
    const scorch = (id, seed) => tile(id, (set) => {
      const n1 = noise(seed), r = rnd(seed);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 16) / 15;
        const h = 1 - d + (n1(x, y) - 0.5) * 0.7;
        if (h <= 0) continue;
        // alpha = density for screen-door: dense core, speckled rim
        set(x, y, h > 0.45 ? [12, 8, 10] : [30, 22, 24], h > 0.45 ? 235 : h > 0.2 ? 150 : (r() < 0.5 ? 110 : 0));
      }
      // a few cracks radiating out
      for (let k = 0; k < 6; k++) {
        let x = 16, y = 16, a = (k / 6) * 6.283 + r();
        for (let s = 0; s < 15; s++) { a += (r() - 0.5) * 0.8; x += Math.cos(a); y += Math.sin(a); set(x, y, [6, 4, 6], 255); }
      }
    });
    scorch(T.scorch, 31); scorch(T.scorch2, 47);
  }
  tile(T.shadow, (set) => { // dark oval, two density bands (dithered by the screen door)
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x + 0.5 - 16, (y + 0.5 - 16) * 1.25);
      if (d < 10) set(x, y, [8, 4, 16], 230); else if (d < 15) set(x, y, [8, 4, 16], 140);
    }
  });
  tile(T.teleDisc, (set, W) => { const c = W / 2; for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (Math.hypot(x + 0.5 - c, y + 0.5 - c) < c - 0.5) set(x, y, [255, 255, 255], 255); }, 2, 2);
  tile(T.teleRing, (set, W) => { // 3 px rim + inner 1 px tick ring with 12 notches
    const c = W / 2;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      if (d < c - 0.5 && d >= c - 3.5) set(x, y, [255, 255, 255], 255);
      const a = Math.atan2(y + 0.5 - c, x + 0.5 - c) / 6.283 * 12;
      if (d < c - 5 && d >= c - 8 && Math.abs(a - Math.round(a)) < 0.12) set(x, y, [255, 255, 255], 255);
    }
  }, 2, 2);
  tile(T.teleRect, (set) => { for (let x = 0; x < 32; x++) for (const y of [0, 1, 2, 29, 30, 31]) set(x, y, [255, 255, 255], 255); });
  tile(T.chevron, (set) => { // ">" pointing +u (along the line)
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const yy = Math.abs(y + 0.5 - 16), v = x + 0.5 + yy;
      if (v > 18 && v < 27 && yy < 13) set(x, y, [255, 255, 255], 255);
    }
  });
  tile(T.flare, (set) => {
    starPoly(set, 16, 16, 15, 2, 4, [255, 255, 255], 0);
    starPoly(set, 16, 16, 8, 2, 4, [255, 255, 255], 0.785);
  });
  tile(T.crack, (set) => {
    const r = rnd(77);
    for (let k = 0; k < 7; k++) {
      let x = 16, y = 16, a = (k / 7) * 6.283 + r() * 0.5;
      for (let s = 0; s < 14; s++) { a += (r() - 0.5) * 0.9; x += Math.cos(a); y += Math.sin(a); set(x, y, [10, 8, 8], 255); if (s < 5) set(x + 1, y, [10, 8, 8], 255); }
    }
  });
  tile(T.ember, (set) => { for (let y = 12; y < 20; y++) for (let x = 12; x < 20; x++) set(x, y, (x < 14 || y < 14) ? [255, 255, 255] : [255, 200, 120], 255); });
  tile(T.chunk, (set) => { // debris texture: concrete with panel lines and rebar specks
    const r = rnd(9);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      let v = 200 + ((r() * 40) | 0);
      if (y % 8 === 0 || x % 11 === 0) v = 120;
      if (r() < 0.03) v = 70;
      set(x, y, [v, v, v], 255);
    }
  });

  // --- bitmap font: 5x7 glyphs with a 1 px black outline, cells 8x10 at y = 448 --------
  const glyphUv = new Float32Array(96 * 4), gw = new Uint8Array(96), adv = new Uint8Array(96);
  for (let k = 0; k < 96; k++) {
    const ch = String.fromCharCode(32 + k).toUpperCase();
    const rows = FONT[ch] || (k === 0 ? [0, 0, 0, 0, 0, 0, 0] : FONT['?']);
    let c0 = 5, c1 = -1;
    for (const row of rows) for (let c = 0; c < 5; c++) if (row & (16 >> c)) { c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
    if (c1 < 0) { c0 = 0; c1 = 1; }
    const cx = (k % 64) * 8, cy = 448 + Math.floor(k / 64) * 10;
    for (let y = 0; y < 7; y++) for (let c = c0; c <= c1; c++) if (rows[y] & (16 >> c)) {
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const X = cx + 1 + (c - c0) + ox, Y = cy + 1 + y + oy, o = (Y * S + X) * 4;
        if (px[o + 3] === 0) put(X, Y, P.k, 255);
      }
    }
    for (let y = 0; y < 7; y++) for (let c = c0; c <= c1; c++) if (rows[y] & (16 >> c)) put(cx + 1 + (c - c0), cy + 1 + y, [255, 255, 255], 255);
    const w = c1 - c0 + 3; // glyph + outline both sides
    gw[k] = w; adv[k] = k === 0 ? 3 : w - 1;
    glyphUv[k * 4] = cx / S; glyphUv[k * 4 + 1] = 1 - (cy + 9) / S; glyphUv[k * 4 + 2] = w / S; glyphUv[k * 4 + 3] = 9 / S;
  }

  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
  atlas = { tex, canvas: cv, uv, glyphUv, gw, adv };
  return atlas;
}

// 5x7 bitmap font, rows top to bottom, bit 4 = leftmost column. Original hand-set glyphs.
const FONT = {
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [31, 2, 4, 2, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12],
  A: [14, 17, 17, 17, 31, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [28, 18, 17, 17, 17, 18, 28],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 17, 10, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 2, 4, 0, 4], '+': [0, 4, 4, 31, 4, 4, 0], '-': [0, 0, 0, 31, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], ':': [0, 12, 12, 0, 12, 12, 0], "'": [12, 4, 8, 0, 0, 0, 0],
  '/': [0, 1, 2, 4, 8, 16, 0], '%': [24, 25, 2, 4, 8, 19, 3], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8],
  '=': [0, 0, 31, 0, 31, 0, 0], '*': [0, 4, 21, 14, 21, 4, 0], '#': [10, 10, 31, 10, 31, 10, 10], '>': [8, 4, 2, 1, 2, 4, 8],
  '<': [2, 4, 8, 16, 8, 4, 2], '&': [12, 18, 20, 8, 21, 18, 13], '"': [10, 10, 0, 0, 0, 0, 0], _: [0, 0, 0, 0, 0, 0, 31],
  '[': [14, 8, 8, 8, 8, 8, 14], ']': [14, 2, 2, 2, 2, 2, 14], '^': [4, 10, 17, 0, 0, 0, 0], '~': [0, 0, 8, 21, 2, 0, 0],
  '$': [4, 15, 20, 14, 5, 30, 4], '@': [14, 17, 23, 21, 23, 16, 14], ';': [0, 12, 12, 0, 12, 4, 8], '|': [4, 4, 4, 4, 4, 4, 4],
};

// width in px of a string at pixel scale s (glyph widths overlap by their 1 px outline)
export function textWidth(str, s = 1) {
  const a = getAtlas(); let w = 0;
  for (let i = 0; i < str.length; i++) { const k = (str.charCodeAt(i) - 32); w += (k >= 0 && k < 96 ? a.adv[k] : a.adv[31]); }
  return (w + 1) * s;
}

const VERT = /* glsl */`
attribute vec3 iPos; attribute vec3 iEnd; attribute vec4 iCol; attribute vec4 iUv; attribute vec4 iPar;
uniform float uFogNear; uniform float uFogFar; uniform vec2 uLow;
varying vec2 vUv; varying vec4 vCol; varying float vFog; varying vec2 vW; varying float vMode;
vec2 pxSnap(vec2 v, vec2 h) { vec2 o = fract(h); return floor(v - o + 0.5) + o; } // pixel corners
vec4 snapClip(vec4 p) { vec2 h = uLow * 0.5; p.xy = pxSnap(p.xy / p.w * h, h) / h * p.w; return p; }
void main() {
  vec2 q = position.xy;
  vUv = iUv.xy + (q + 0.5) * iUv.zw;
  vCol = iCol; vMode = iPar.w; vFog = 0.0;
  float c = cos(iPar.z), s = sin(iPar.z);
  vec2 sq = q * iPar.xy;
  vec2 rq = vec2(sq.x * c - sq.y * s, sq.x * s + sq.y * c);
  vec4 mv;
  vW = iPos.xz;
  if (iPar.w > 3.5) {
    mv = viewMatrix * vec4(iPos, 1.0);
    vec4 cp = projectionMatrix * mv;
    vec2 h = uLow * 0.5;
    vec2 pxl = pxSnap(cp.xy / cp.w * h, h) + (q + 0.5) * iPar.xy + iEnd.xy;
    gl_Position = vec4(pxl / h * cp.w, cp.z, cp.w);
    if (cp.w <= 0.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  } else if (iPar.w < 0.5) {
    mv = viewMatrix * vec4(iPos, 1.0);
    mv.xy += rq + iEnd.xy;
  } else if (iPar.w < 1.5 || iPar.w > 2.5) {
    vW = iPos.xz + rq;
    mv = viewMatrix * vec4(iPos.x + rq.x, iPos.y, iPos.z + rq.y, 1.0);
  } else {
    vec4 a = viewMatrix * vec4(iPos, 1.0);
    vec4 b = viewMatrix * vec4(iEnd, 1.0);
    vec2 d = b.xy - a.xy; float L = length(d);
    vec2 dn = L > 1e-4 ? d / L : vec2(1.0, 0.0);
    vec2 nn = vec2(-dn.y, dn.x);
    mv = mix(a, b, q.x + 0.5);
    mv.xy += nn * q.y * iPar.y + dn * q.x * iPar.x;
  }
  gl_Position = snapClip(projectionMatrix * mv);
  vFog = clamp((-mv.z - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
}`;
const FRAG = /* glsl */`
uniform sampler2D uMap; uniform float uAdd; uniform vec3 uFogCol; uniform float uTime;
varying vec2 vUv; varying vec4 vCol; varying float vFog; varying vec2 vW; varying float vMode;
float bayer(vec2 p) {
  ivec2 i = ivec2(mod(p, 4.0));
  int k = i.x + i.y * 4;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[k]) + 0.5) / 16.0;
}
void main() {
  vec4 t = texture2D(uMap, vUv);
  if (t.a < 0.02) discard;
  vec3 col = vCol.rgb * t.rgb;
  float a = vCol.a;
  if (vMode > 2.5 && vMode < 3.5) {             // hazard stripes, scrolling, world-space
    float st = fract((vW.x + vW.y) * 0.22 - uTime * 0.9);
    if (st < 0.5) col *= 0.22;
  }
  if (uAdd > 0.5) {
    if (t.a < 0.5) discard;
    a = floor(a * (1.0 - vFog * vFog) * 4.0 + 0.35) * 0.25;   // stepped, 4 levels
    if (a <= 0.0) discard;
    gl_FragColor = vec4(col, a);
  } else {
    a *= t.a;
    if (a < bayer(gl_FragCoord.xy)) discard;    // screen-door transparency
    gl_FragColor = vec4(mix(col, uFogCol, vFog * vFog), 1.0);
  }
}`;

const STRIDE = 18;
// One draw call worth of quads. push() every frame (immediate mode).
export class SpriteLayer {
  constructor(scene, cap, { additive = false, depthTest = true, renderOrder = 0 } = {}) {
    const a = getAtlas();
    this.cap = cap; this.n = 0;
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index; geo.setAttribute('position', base.getAttribute('position'));
    this.data = new Float32Array(cap * STRIDE);
    const ib = new THREE.InstancedInterleavedBuffer(this.data, STRIDE);
    ib.setUsage(THREE.DynamicDrawUsage);
    this.ib = ib;
    geo.setAttribute('iPos', new THREE.InterleavedBufferAttribute(ib, 3, 0));
    geo.setAttribute('iEnd', new THREE.InterleavedBufferAttribute(ib, 3, 3));
    geo.setAttribute('iCol', new THREE.InterleavedBufferAttribute(ib, 4, 6));
    geo.setAttribute('iUv', new THREE.InterleavedBufferAttribute(ib, 4, 10));
    geo.setAttribute('iPar', new THREE.InterleavedBufferAttribute(ib, 4, 14));
    geo.instanceCount = 0;
    this.uniforms = {
      uMap: { value: a.tex }, uAdd: { value: additive ? 1 : 0 }, uTime: { value: 0 },
      uFogNear: { value: 1e5 }, uFogFar: { value: 2e5 }, uFogCol: { value: new THREE.Color(0) },
      uLow: { value: new THREE.Vector2(256, 256) },
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: additive,
      depthWrite: false, depthTest, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.visible = false;
    this.geo = geo;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  // tile: index into atlas tiles (or -1-k for glyph k)
  push(x, y, z, w, h, rot, mode, r, g, b, a, tile, ex = 0, ey = 0, ez = 0) {
    if (this.n >= this.cap) return;
    const at = atlas, d = this.data, o = this.n++ * STRIDE;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = ex; d[o + 4] = ey; d[o + 5] = ez;
    d[o + 6] = r; d[o + 7] = g; d[o + 8] = b; d[o + 9] = a;
    const src = tile >= 0 ? at.uv : at.glyphUv, k = (tile >= 0 ? tile : -1 - tile) * 4;
    d[o + 10] = src[k]; d[o + 11] = src[k + 1]; d[o + 12] = src[k + 2]; d[o + 13] = src[k + 3];
    d[o + 14] = w; d[o + 15] = h; d[o + 16] = rot; d[o + 17] = mode;
  }
  end(fog, time) {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) {
      this.ib.clearUpdateRanges?.();
      this.ib.addUpdateRange?.(0, this.n * STRIDE);
      this.ib.needsUpdate = true;
    }
    const u = this.uniforms;
    u.uTime.value = time || 0;
    const L = G.look;
    if (L && L.lowW > 0) u.uLow.value.set(L.lowW, L.lowH);
    if (fog) { u.uFogNear.value = fog.near; u.uFogFar.value = fog.far; u.uFogCol.value.copy(fog.color); }
  }
}
