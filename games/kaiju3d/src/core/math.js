// Small math helpers. World is the XZ plane, Y is up. 1 unit ~ 1 metre.

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt)); // frame-rate independent lerp
export const len2 = (x, z) => Math.hypot(x, z);
export const dist2 = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);
export const distSq = (ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az; return dx * dx + dz * dz; };
export function norm(x, z) { const l = Math.hypot(x, z); return l > 1e-6 ? [x / l, z / l, l] : [0, 0, 0]; }
export const angleTo = (ax, az, bx, bz) => Math.atan2(bz - az, bx - ax); // angle in XZ, 0 = +X
export const fromAngle = (a, l = 1) => [Math.cos(a) * l, Math.sin(a) * l];
// three.js rotation.y that makes a model whose front faces +X look along (dx,dz)
export const yawOf = (dx, dz) => -Math.atan2(dz, dx);
export function angleDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
// distance from point p to segment ab (all XZ)
export function segDist(px, pz, ax, az, bx, bz) {
  const abx = bx - ax, abz = bz - az;
  const t = clamp(((px - ax) * abx + (pz - az) * abz) / (abx * abx + abz * abz || 1), 0, 1);
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t) => t * t * t;
export const easeOutBack = (t) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

// Seedable RNG (mulberry32)
export class RNG {
  constructor(seed = 1) { this.s = seed >>> 0; }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); } // inclusive
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  // weighted pick: items [{w: number, ...}] or (item) => weight
  weighted(items, wf = (i) => i.w) {
    let tot = 0; for (const i of items) tot += Math.max(0, wf(i));
    let r = this.next() * tot;
    for (const i of items) { r -= Math.max(0, wf(i)); if (r <= 0) return i; }
    return items[items.length - 1];
  }
  shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
}

// Deterministic hash for procedural content (city blocks)
export function hash2(i, j, seed = 0) {
  let h = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
