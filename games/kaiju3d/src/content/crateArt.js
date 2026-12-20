// Supply crate pixel art, drawn in code (no image files). Shared by the 3D crate texture
// (entities/crate.js) and the crate-opening animation in the UI.
// Look: Japan Defense Corps supply crate. Olive wooden planks, steel corner brackets,
// yellow cargo straps, a red roundel and a hazard stripe along the bottom.

const P = {
  olive: '#5c6e2c', oliveL: '#73883a', oliveD: '#3c4a1a', line: '#2c3812',
  steel: '#9aa0a8', steelL: '#d4d8dc', steelD: '#54585e',
  strap: '#e8c020', strapD: '#9a7a10', red: '#c8302a', redL: '#ff5a48', white: '#efe9cf',
  hazY: '#f2c81e', hazK: '#141414',
};

function px(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); }

// deterministic grain so every crate looks the same
function grain(c, x0, y0, w, h, seed) {
  let s = seed;
  for (let i = 0; i < w * h * 0.08; i++) {
    s = (s * 16807) % 2147483647;
    const x = x0 + (s % w); s = (s * 16807) % 2147483647; const y = y0 + (s % h);
    px(c, x, y, 1, 1, (s & 1) ? P.oliveL : P.oliveD);
  }
}

function roundel(c, cx, cy, r) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = Math.hypot(x, y);
    if (d <= r + 0.3) px(c, cx + x, cy + y, 1, 1, d > r - 1.2 ? P.white : (d < r * 0.45 ? P.redL : P.red));
  }
}

function bracket(c, x, y, fx, fy) {
  // 5x5 L-shaped steel corner with a rivet
  for (let i = 0; i < 5; i++) { px(c, x + (fx ? -i : i), y, 1, 1, P.steel); px(c, x, y + (fy ? -i : i), 1, 1, P.steel); }
  for (let i = 0; i < 4; i++) { px(c, x + (fx ? -i : i), y + (fy ? -1 : 1), 1, 1, P.steelD); px(c, x + (fx ? -1 : 1), y + (fy ? -i : i), 1, 1, P.steelD); }
  px(c, x, y, 1, 1, P.steelL);
  px(c, x + (fx ? -2 : 2), y + (fy ? -2 : 2), 1, 1, P.steelL);
}

// one side of the crate: w x h pixels
export function drawSide(c, x0, y0, w, h, { roundel: rd = true } = {}) {
  px(c, x0, y0, w, h, P.olive);
  grain(c, x0, y0, w, h, 7 + w * 3 + h);
  for (let y = y0 + 4; y < y0 + h - 3; y += 5) px(c, x0, y, w, 1, P.line);           // planks
  px(c, x0, y0, w, 1, P.line); px(c, x0, y0 + h - 1, w, 1, P.line);                   // frame
  px(c, x0, y0, 1, h, P.line); px(c, x0 + w - 1, y0, 1, h, P.line);
  // hazard stripe along the bottom
  for (let x = 1; x < w - 1; x++) for (let y = h - 4; y < h - 1; y++) px(c, x0 + x, y0 + y, 1, 1, ((x + y) >> 1) % 2 ? P.hazY : P.hazK);
  // straps
  const sx = [Math.round(w * 0.22), Math.round(w * 0.78) - 2];
  for (const s of sx) { px(c, x0 + s, y0 + 1, 2, h - 5, P.strap); px(c, x0 + s + 1, y0 + 1, 1, h - 5, P.strapD); }
  if (rd) roundel(c, x0 + (w >> 1), y0 + ((h - 4) >> 1), Math.max(3, Math.round(h * 0.2)));
  bracket(c, x0 + 1, y0 + 1, 0, 0); bracket(c, x0 + w - 2, y0 + 1, 1, 0);
  bracket(c, x0 + 1, y0 + h - 2, 0, 1); bracket(c, x0 + w - 2, y0 + h - 2, 1, 1);
}

// the lid seen from above: planks the other way, a cross of straps
export function drawTop(c, x0, y0, w, h) {
  px(c, x0, y0, w, h, P.oliveL);
  grain(c, x0, y0, w, h, 99 + w);
  for (let x = x0 + 4; x < x0 + w - 3; x += 5) px(c, x, y0, 1, h, P.olive);
  px(c, x0, y0, w, 1, P.line); px(c, x0, y0 + h - 1, w, 1, P.line); px(c, x0, y0, 1, h, P.line); px(c, x0 + w - 1, y0, 1, h, P.line);
  const sx = [Math.round(w * 0.22), Math.round(w * 0.78) - 2];
  for (const s of sx) { px(c, x0 + s, y0, 2, h, P.strap); px(c, x0 + s + 1, y0, 1, h, P.strapD); }
  px(c, x0, y0 + (h >> 1) - 1, w, 2, P.strap); px(c, x0, y0 + (h >> 1), w, 1, P.strapD);
  bracket(c, x0 + 1, y0 + 1, 0, 0); bracket(c, x0 + w - 2, y0 + 1, 1, 0);
  bracket(c, x0 + 1, y0 + h - 2, 0, 1); bracket(c, x0 + w - 2, y0 + h - 2, 1, 1);
}

export function canvas(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
  draw(c);
  return cv;
}

// 2D front-three-quarter crate for the UI: body (front face + top strip) and lid separately
let _ui = null;
export function crateUI() {
  if (_ui) return _ui;
  const W = 64, FH = 34, TH = 10, LH = 8;
  const body = canvas(W, FH + 2, (c) => {
    drawSide(c, 0, 0, W, FH);
    px(c, 0, FH, W, 2, 'rgba(0,0,0,.55)');
  });
  const open = canvas(W, TH, (c) => { // the dark inside once the lid is off
    px(c, 0, 0, W, TH, P.line); px(c, 2, 2, W - 4, TH - 2, '#0c1004');
    px(c, 4, TH - 3, W - 8, 1, '#ffe070'); px(c, 8, TH - 2, W - 16, 1, '#fff6c0'); // glow from inside
  });
  const lid = canvas(W + 4, TH + LH, (c) => {
    // top face (foreshortened) + lid rim
    drawTop(c, 2, 0, W, TH);
    px(c, 0, TH, W + 4, LH, P.oliveD);
    for (let x = 0; x < W + 4; x += 6) px(c, x, TH, 1, LH, P.line);
    px(c, 0, TH, W + 4, 1, P.oliveL); px(c, 0, TH + LH - 1, W + 4, 1, P.line);
    px(c, Math.round((W + 4) * 0.22), TH, 2, LH, P.strap); px(c, Math.round((W + 4) * 0.78) - 2, TH, 2, LH, P.strap);
  });
  _ui = { body: body.toDataURL(), open: open.toDataURL(), lid: lid.toDataURL(), W, FH, TH, LH };
  return _ui;
}
