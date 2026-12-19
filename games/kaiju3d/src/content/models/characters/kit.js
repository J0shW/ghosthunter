// PS1-style character kit. OWNER: characters agent.
//
// Every kaiju is ONE SkinnedMesh with rigid (or lightly blended) weights: the
// parts move like a PS1 model's rigid limbs but the whole body is a single draw
// call. Detail lives in a small canvas-drawn pixel atlas (64x64, NearestFilter,
// no mipmaps) with a matching emissive atlas (glowing veins, plates, eyes), plus
// vertex colours for fake AO (darker undersides and near the ground).
//
//   const A = new Atlas(seed)                 64x64 colour + emissive canvases, 16 px cells
//   A.region(name, cx, cy, cw, ch, paint, glow?)   paint(ctx, x, y, w, h, rnd) in pixels
//   const R = new Rig(A)
//   const b = R.bone(parent|null, [x,y,z], [rx,ry,rz])  pivots; rest pose = bind pose
//   R.add(bone, prim, { p, r, s, uv, tint, flat })      rigid primitive on a bone
//   R.chain(bones, { r(u)->[ry,rz], n, tip, uv, ... })   smooth skinned tube (tails, tentacles)
//   const m = R.build()                       -> { mesh, mat, flashMat }
//   finish(root, body, m, specific, opts)     shared behaviour (see below)
// Primitives (local space, non-indexed triangle soups): box, loft, spike, slab, gem.
// Pose helpers: rot(bone, x, y, z) sets rotation relative to the rest pose.

import * as THREE from 'three';
import { damp, clamp } from '../../../core/math.js';

export const sin = Math.sin, cos = Math.cos;
export const PI = Math.PI;

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------------------
// pixel atlas
function makeCanvas(n) {
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(n, n);
  c.width = c.height = n;
  return c;
}
export class Atlas {
  constructor(seed = 1, size = 64, cell = 16) {
    this.size = size; this.cell = cell; this.rnd = rng(seed);
    this.c = makeCanvas(size); this.e = makeCanvas(size);
    this.ctx = this.c.getContext('2d'); this.ectx = this.e.getContext('2d');
    this.ctx.fillStyle = '#808080'; this.ctx.fillRect(0, 0, size, size);
    this.ectx.fillStyle = '#000'; this.ectx.fillRect(0, 0, size, size);
    this.rects = {};
  }
  // glow: function(ectx, x, y, w, h, rnd) | number (0..1: dim copy of the colour, keeps the kaiju readable at night)
  region(name, cx, cy, cw, ch, paint, glow = 0.14) {
    const s = this.cell, x = cx * s, y = cy * s, w = cw * s, h = ch * s, N = this.size;
    paint(this.ctx, x, y, w, h, this.rnd);
    if (typeof glow === 'function') glow(this.ectx, x, y, w, h, this.rnd);
    else if (glow > 0) {
      this.ectx.save(); this.ectx.globalAlpha = glow; this.ectx.drawImage(this.c, x, y, w, h, x, y, w, h); this.ectx.restore();
    }
    const i = 0.5;
    this.rects[name] = { u0: (x + i) / N, u1: (x + w - i) / N, v0: 1 - (y + h - i) / N, v1: 1 - (y + i) / N };
    return this;
  }
  textures() {
    if (this._t) return this._t;
    const mk = (cv) => {
      const t = new THREE.CanvasTexture(cv);
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    this._t = { map: mk(this.c), emap: mk(this.e) };
    return this._t;
  }
}

// painting helpers (pixel art; colours are css strings)
export const paint = {
  fill(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); },
  px(c, x, y, col, w = 1, h = 1) { c.fillStyle = col; c.fillRect(x | 0, y | 0, w, h); },
  speckle(c, x, y, w, h, cols, density, rnd) {
    const n = Math.round(w * h * density);
    for (let i = 0; i < n; i++) paint.px(c, x + rnd() * w, y + rnd() * h, cols[(rnd() * cols.length) | 0]);
  },
  // horizontal bands (fake gradient with hard steps, darker toward the bottom of the region)
  bands(c, x, y, w, h, cols) { const n = cols.length; for (let i = 0; i < n; i++) paint.fill(c, x, y + Math.floor(i * h / n), w, Math.ceil(h / n), cols[i]); },
  // staggered scales: u-shaped 4x3 cells
  scales(c, x, y, w, h, base, dark, light, rnd, cw = 4, chh = 3) {
    paint.fill(c, x, y, w, h, base);
    for (let r = 0; r * chh < h; r++) {
      const off = (r % 2) * (cw / 2);
      for (let q = -1; q * cw < w; q++) {
        const sx = x + q * cw + off, sy = y + r * chh;
        for (let k = 0; k < cw; k++) {
          const px = sx + k; if (px < x || px >= x + w) continue;
          paint.px(c, px, sy + chh - 1, dark);
          if (k === 0 && sy + chh - 2 >= y) paint.px(c, px, sy + chh - 2, dark);
        }
        if (sx + 1 >= x && sx + 1 < x + w && rnd() < 0.7) paint.px(c, sx + 1, sy, light);
      }
    }
  },
  // mottled hide: blotches of dark and light in 2-3 px blocks, then sparse scale arcs
  mottle(c, x, y, w, h, base, dark, light, rnd, density = 0.06) {
    paint.fill(c, x, y, w, h, base);
    const n = Math.round(w * h * density);
    for (let i = 0; i < n; i++) {
      const bw = 1 + ((rnd() * 3) | 0), bh = 1 + ((rnd() * 2) | 0);
      const px = x + ((rnd() * (w - bw + 1)) | 0), py = y + ((rnd() * (h - bh + 1)) | 0);
      paint.px(c, px, py, rnd() < 0.65 ? dark : light, bw, bh);
    }
  },
  // short vertical fur strokes
  fur(c, x, y, w, h, base, dark, light, rnd, density = 0.35) {
    paint.fill(c, x, y, w, h, base);
    const n = Math.round(w * h * density / 2);
    for (let i = 0; i < n; i++) {
      const px = x + ((rnd() * w) | 0), py = y + ((rnd() * h) | 0), L = 1 + ((rnd() * 3) | 0);
      paint.px(c, px, py, rnd() < 0.6 ? dark : light, 1, Math.min(L, y + h - py));
    }
  },
  // metal panel: base, darker panel lines, a few rivets and a light top edge per panel
  panels(c, x, y, w, h, base, line, light, rnd, pw = 8, ph = 8) {
    paint.fill(c, x, y, w, h, base);
    for (let py = y; py < y + h; py += ph) {
      paint.fill(c, x, py, w, 1, line);
      if (py + 1 < y + h) paint.fill(c, x, py + 1, w, 1, light);
      const off = ((py - y) / ph) % 2 ? pw / 2 : 0;
      for (let px = x + off; px < x + w; px += pw) { paint.fill(c, px, py, 1, ph, line); if (rnd() < 0.5) paint.px(c, px + 2, py + 3, light); }
    }
  },
  hazard(c, x, y, w, h, a, b, period = 4) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) paint.px(c, x + i, y + j, (((i + j) / period) | 0) % 2 ? a : b);
  },
  // random-walk cracks (glowing veins when drawn into the emissive canvas)
  cracks(c, x, y, w, h, col, n, len, rnd) {
    for (let k = 0; k < n; k++) {
      let px = x + rnd() * w, py = y + rnd() * h;
      for (let i = 0; i < len; i++) {
        paint.px(c, Math.min(x + w - 1, Math.max(x, px)), Math.min(y + h - 1, Math.max(y, py)), col);
        const d = (rnd() * 4) | 0;
        if (d === 0) px += 1; else if (d === 1) px -= 1; else py += rnd() < 0.5 ? 1 : -1;
        if (rnd() < 0.3) py += 1;
      }
    }
  },
};

// ---------------------------------------------------------------------------
// primitives: Float32Array triangle soups in local space

// loft along +Y through rings [y, rx, rz, ox=0, oz=0]; n sides; sq: square rings (box-like)
export function loft(rings, n = 6, { sq = false, rot = 0, caps = true } = {}) {
  const out = [];
  const ringPts = rings.map(([y, rx, rz, ox = 0, oz = 0]) => {
    const pts = [];
    if (sq) { for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) pts.push([ox + a * rx, y, oz + b * rz]); }
    else for (let i = 0; i < n; i++) { const t = rot + (i / n) * PI * 2; pts.push([ox + cos(t) * rx, y, oz + sin(t) * rz]); }
    return pts;
  });
  const m = ringPts[0].length;
  const tri = (a, b, c) => out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  for (let r = 0; r < ringPts.length - 1; r++) {
    const A = ringPts[r], B = ringPts[r + 1];
    const degA = rings[r][1] === 0 && rings[r][2] === 0, degB = rings[r + 1][1] === 0 && rings[r + 1][2] === 0;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      if (!degB) tri(A[i], B[j], B[i]);
      if (!degA) tri(A[i], A[j], B[j]);
    }
  }
  if (caps) {
    const cap = (pts, flip) => { const c = pts.reduce((s, p) => [s[0] + p[0] / m, s[1] + p[1] / m, s[2] + p[2] / m], [0, 0, 0]); for (let i = 0; i < m; i++) { const j = (i + 1) % m; if (flip) tri(c, pts[j], pts[i]); else tri(c, pts[i], pts[j]); } };
    if (rings[0][1] || rings[0][2]) cap(ringPts[0], false);
    const L = rings.length - 1;
    if (rings[L][1] || rings[L][2]) cap(ringPts[L], true);
  }
  return new Float32Array(out);
}
// tapered / sheared box centred on the origin. top/bot: { sx, sz, x, z } scale + offset of that face
export function box(w, h, d, { top = {}, bot = {} } = {}) {
  return loft([
    [-h / 2, (w / 2) * (bot.sx ?? 1), (d / 2) * (bot.sz ?? 1), bot.x || 0, bot.z || 0],
    [h / 2, (w / 2) * (top.sx ?? 1), (d / 2) * (top.sz ?? 1), top.x || 0, top.z || 0],
  ], 4, { sq: true });
}
// pyramid spike along +Y from the origin
export const spike = (r, h, n = 4, rz = r) => loft([[0, r, rz], [h, 0, 0]], n, { rot: n === 4 ? PI / 4 : 0 });
// extruded flat polygon in the XY plane, thickness along Z (fins, wings, plates)
export function slab(pts, depth = 0.2) {
  const out = [];
  const idx = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p[0], p[1])), []);
  const z0 = -depth / 2, z1 = depth / 2;
  for (const [a, b, c] of idx) {
    out.push(pts[a][0], pts[a][1], z1, pts[b][0], pts[b][1], z1, pts[c][0], pts[c][1], z1);
    out.push(pts[a][0], pts[a][1], z0, pts[c][0], pts[c][1], z0, pts[b][0], pts[b][1], z0);
  }
  const ccw = THREE.ShapeUtils.isClockWise(pts.map((p) => new THREE.Vector2(p[0], p[1]))) ? -1 : 1;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const A = [p[0], p[1], z0], B = [q[0], q[1], z0], C = [q[0], q[1], z1], D = [p[0], p[1], z1];
    if (ccw > 0) out.push(...A, ...B, ...C, ...A, ...C, ...D); else out.push(...A, ...C, ...B, ...A, ...D, ...C);
  }
  return new Float32Array(out);
}
export const gem = (r) => new Float32Array(new THREE.OctahedronGeometry(r, 0).attributes.position.array);

// ---------------------------------------------------------------------------
// rig builder
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();

function shadeOf(ny, y, aoH) {
  const face = ny > 0.55 ? 1 : ny > -0.3 ? 0.8 : 0.5;
  const ao = 0.62 + 0.38 * clamp(y / aoH, 0, 1);
  return face * ao;
}

export class Rig {
  constructor(atlas, { aoH = 3 } = {}) {
    this.atlas = atlas; this.aoH = aoH;
    this.rootBone = new THREE.Bone();
    this.bones = [this.rootBone];
    this.P = []; this.U = []; this.C = []; this.SI = []; this.SW = [];
  }
  bone(parent, p = [0, 0, 0], r = [0, 0, 0]) {
    const b = new THREE.Bone();
    b.position.set(p[0], p[1], p[2]);
    b.rotation.set(r[0], r[1], r[2]);
    b.userData.rest = b.rotation.clone();
    b.userData.restPos = b.position.clone();
    (parent || this.rootBone).add(b);
    this.bones.push(b);
    b.updateWorldMatrix(true, false);
    return b;
  }
  _tint(o) {
    const t = o.tint;
    if (t === undefined) return [1, 1, 1];
    if (Array.isArray(t)) return t;
    const c = new THREE.Color(t); return [c.r, c.g, c.b];
  }
  // rigid primitive on one bone
  add(bone, prim, o = {}) {
    const rect = this.atlas.rects[o.uv] || this.atlas.rects.base || { u0: 0, u1: 1, v0: 0, v1: 1 };
    bone.updateWorldMatrix(true, false);
    const sc = o.s === undefined ? [1, 1, 1] : typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s;
    _e.set(...(o.r || [0, 0, 0]));
    _q.setFromEuler(_e);
    _m.compose(_v.set(...(o.p || [0, 0, 0])), _q, _s.set(sc[0], sc[1], sc[2]));
    _m.premultiply(bone.matrixWorld);
    // local bbox for box-projected UVs
    let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1e9, mxy = -1e9, mxz = -1e9;
    for (let i = 0; i < prim.length; i += 3) {
      mnx = Math.min(mnx, prim[i]); mxx = Math.max(mxx, prim[i]);
      mny = Math.min(mny, prim[i + 1]); mxy = Math.max(mxy, prim[i + 1]);
      mnz = Math.min(mnz, prim[i + 2]); mxz = Math.max(mxz, prim[i + 2]);
    }
    const ex = mxx - mnx || 1, ey = mxy - mny || 1, ez = mxz - mnz || 1;
    const tint = this._tint(o), bi = this.bones.indexOf(bone);
    const cen = new THREE.Vector3((mnx + mxx) / 2, (mny + mxy) / 2, (mnz + mxz) / 2).applyMatrix4(_m);
    const uvMode = o.uvAxis; // optional forced projection axis
    for (let i = 0; i < prim.length; i += 9) {
      _a.fromArray(prim, i); _b.fromArray(prim, i + 3); _c.fromArray(prim, i + 6);
      _n.subVectors(_c, _b).cross(_v.subVectors(_a, _b)).normalize();
      const ax = uvMode || (Math.abs(_n.x) > Math.abs(_n.y) ? (Math.abs(_n.x) > Math.abs(_n.z) ? 'x' : 'z') : (Math.abs(_n.y) > Math.abs(_n.z) ? 'y' : 'z'));
      const verts = [_a, _b, _c];
      const wv = verts.map((v) => v.clone().applyMatrix4(_m));
      const wn = new THREE.Vector3().subVectors(wv[2], wv[1]).cross(new THREE.Vector3().subVectors(wv[0], wv[1])).normalize();
      const fc = wv[0].clone().add(wv[1]).add(wv[2]).divideScalar(3).sub(cen);
      if (wn.dot(fc) < 0) wn.negate();
      for (let k = 0; k < 3; k++) {
        const v = verts[k];
        let u, w;
        if (ax === 'x') { u = (v.z - mnz) / ez; w = (v.y - mny) / ey; }
        else if (ax === 'y') { u = (v.x - mnx) / ex; w = (v.z - mnz) / ez; }
        else { u = (v.x - mnx) / ex; w = (v.y - mny) / ey; }
        this.P.push(wv[k].x, wv[k].y, wv[k].z);
        this.U.push(rect.u0 + (rect.u1 - rect.u0) * u, rect.v0 + (rect.v1 - rect.v0) * w);
        const sh = o.flat ? 1 : shadeOf(wn.y, wv[k].y, this.aoH);
        this.C.push(tint[0] * sh, tint[1] * sh, tint[2] * sh);
        this.SI.push(bi, 0, 0, 0); this.SW.push(1, 0, 0, 0);
      }
    }
    return this;
  }
  // smooth tube skinned along a chain of bones (each bone's +X runs along the chain).
  // o.r(u) -> [ry, rz] radius at u in 0..1 along the chain; o.tip: length past the last bone;
  // o.n: sides; o.uv region (wraps once along the length); o.parent: bone the first ring blends with.
  chain(bones, o = {}) {
    const n = o.n || 6, rect = this.atlas.rects[o.uv] || { u0: 0, u1: 1, v0: 0, v1: 1 };
    const tint = this._tint(o);
    const rings = []; // { c: Vector3, ax: [Y, Z] axes, ry, rz, w: [[bi, w], ...], u }
    for (const b of bones) b.updateWorldMatrix(true, false);
    const origin = (b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
    const axes = (b) => { const e = b.matrixWorld.elements; return [new THREE.Vector3(e[4], e[5], e[6]).normalize(), new THREE.Vector3(e[8], e[9], e[10]).normalize()]; };
    const pts = bones.map(origin);
    const tipDir = new THREE.Vector3().setFromMatrixColumn(bones[bones.length - 1].matrixWorld, 0).normalize();
    pts.push(pts[pts.length - 1].clone().addScaledVector(tipDir, o.tip ?? 1));
    let total = 0; const lens = [];
    for (let i = 0; i < pts.length - 1; i++) { lens.push(pts[i].distanceTo(pts[i + 1])); total += lens[i]; }
    let acc = 0;
    const idx = (b) => this.bones.indexOf(b);
    for (let i = 0; i < bones.length; i++) {
      const u0 = acc / total, um = (acc + lens[i] * 0.5) / total;
      const [Y, Z] = axes(bones[i]);
      const w0 = i === 0 ? (o.parent ? [[idx(bones[0]), 0.6], [idx(o.parent), 0.4]] : [[idx(bones[0]), 1]]) : [[idx(bones[i]), 0.5], [idx(bones[i - 1]), 0.5]];
      rings.push({ c: pts[i], Y, Z, u: u0, w: w0 });
      rings.push({ c: pts[i].clone().lerp(pts[i + 1], 0.5), Y, Z, u: um, w: [[idx(bones[i]), 1]] });
      acc += lens[i];
    }
    const [Y, Z] = axes(bones[bones.length - 1]);
    rings.push({ c: pts[pts.length - 1], Y, Z, u: 1, w: [[idx(bones[bones.length - 1]), 1]] });
    const P = rings.map((R) => {
      const [ry, rz] = o.r ? o.r(R.u) : [0.5, 0.5];
      const list = [];
      for (let k = 0; k < n; k++) {
        const t = (o.rot || 0) + (k / n) * PI * 2;
        list.push(R.c.clone().addScaledVector(R.Y, cos(t) * ry).addScaledVector(R.Z, sin(t) * rz));
      }
      return { list, zero: ry < 1e-4 && rz < 1e-4 };
    });
    const push = (ri, k) => {
      const R = rings[ri], v = P[ri].list[k % n];
      this.P.push(v.x, v.y, v.z);
      this.U.push(rect.u0 + (rect.u1 - rect.u0) * (k / n), rect.v0 + (rect.v1 - rect.v0) * R.u);
      const si = [0, 0, 0, 0], sw = [0, 0, 0, 0];
      R.w.forEach(([b, w], j) => { si[j] = b; sw[j] = w; });
      this.SI.push(...si); this.SW.push(...sw);
    };
    const shadeTri = (axisPt) => {
      const L = this.P.length;
      _a.fromArray(this.P, L - 9); _b.fromArray(this.P, L - 6); _c.fromArray(this.P, L - 3);
      _n.subVectors(_c, _b).cross(_v.subVectors(_a, _b)).normalize();
      _v.copy(_a).add(_b).add(_c).divideScalar(3).sub(axisPt);
      if (_n.dot(_v) < 0) _n.negate();
      for (let k = 0; k < 3; k++) { const y = this.P[L - 8 + k * 3]; const sh = o.flat ? 1 : shadeOf(_n.y, y, this.aoH); this.C.push(tint[0] * sh, tint[1] * sh, tint[2] * sh); }
    };
    for (let r = 0; r < rings.length - 1; r++) {
      const ap = rings[r].c.clone().lerp(rings[r + 1].c, 0.5);
      for (let k = 0; k < n; k++) {
        if (!P[r + 1].zero) { push(r, k); push(r + 1, k + 1); push(r + 1, k); shadeTri(ap); }
        if (!P[r].zero) { push(r, k); push(r, k + 1); push(r + 1, k + 1); shadeTri(ap); }
      }
    }
    // cap the root ring
    if (o.cap !== false && !P[0].zero) {
      const c = rings[0].c;
      for (let k = 0; k < n; k++) {
        push(0, k + 1); push(0, k);
        this.P.push(c.x, c.y, c.z); this.U.push(rect.u0, rect.v0);
        this.SI.push(...[rings[0].w[0][0], 0, 0, 0]); this.SW.push(1, 0, 0, 0);
        shadeTri(rings[1].c);
      }
    }
    return this;
  }
  build({ transparent = false } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.SI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.SW, 4));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const { map, emap } = this.atlas.textures();
    const mat = new THREE.MeshLambertMaterial({ map, emissiveMap: emap, emissive: 0xffffff, emissiveIntensity: 1, vertexColors: true, flatShading: true, side: THREE.DoubleSide, transparent });
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false });
    const mesh = new THREE.SkinnedMesh(g, mat);
    mesh.add(this.rootBone);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.bones));
    mesh.frustumCulled = false;
    this.tris = this.P.length / 9;
    return { mesh, mat, flashMat, tris: this.tris };
  }
}

// rotation relative to the bone's rest (bind) pose
export function rot(b, x = 0, y = 0, z = 0) { const r = b.userData.rest; b.rotation.set(r.x + x, r.y + y, r.z + z); }
export function pos(b, x = 0, y = 0, z = 0) { const r = b.userData.restPos; b.position.set(r.x + x, r.y + y, r.z + z); }

// ---------------------------------------------------------------------------
// shared behaviour
const shadowGeo = new THREE.CircleGeometry(1, 10).rotateX(-PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x05020c, transparent: true, opacity: 0.55, depthWrite: false });
const driverGeo = new THREE.BoxGeometry(0.01, 0.01, 0.01);

export const STEP = 1 / 14; // pose rate: PS1-style held poses

// finish(root, body, built, specific, opts)
//   specific(c) poses the bones; it runs at ~14 fps (held poses) and immediately when an
//   attack, special wind-up, cast, hit or landing starts.
//   c: t (stepped time), dt (time since last pose), s (0..1.6 speed), ph (walk phase),
//      atk (0..1 sustained attack), wind / hit (attack anticipation / strike, 0..1),
//      atkN (attack counter), spw (special wind-up 0..1), spc (special active 0..1),
//      flinch (0..1), p (player or null), squash(a) to request a squash, glow (0..)
//   opts: { shadow, hover, walkFreq, baseSpeed, glow: base emissive intensity, portrait }
export function finish(root, body, built, specific, opts = {}) {
  const { mesh, mat, flashMat } = built;
  body.add(mesh);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  const SH = opts.shadow || 2.5;
  shadow.scale.setScalar(SH);
  shadow.position.y = 0.06;
  shadow.renderOrder = 1;
  root.add(shadow);
  const c = {
    t: 0, ph: 0, s: 0, atk: 0, wind: 0, hit: 0, atkN: 0, spw: 0, spc: 0, flinch: 0, dt: 0, p: null, death: 0,
    hover: opts.hover || 0, sq: 0, glow: 1, lean: 0,
    squash(a) { c.sq = Math.max(c.sq, a); },
  };
  const baseSpeed = opts.baseSpeed || 9, freq = opts.walkFreq || 1.6, baseGlow = opts.glow ?? 1.4;
  let lastP = null, deadT = 0, lastNow = 0, acc = STEP, tReal = 0;
  let prevAtkT = 0, atkAge = 9, atkDur = 0.2, prevWind = 0, prevSpecT = 0, prevFlash = 0, flashing = false;

  function setFlash(on) {
    if (on === flashing) return;
    flashing = on;
    mesh.material = on ? flashMat : mat;
  }
  function pose(dt) {
    c.dt = dt;
    c.t = tReal;
    // squash & stretch on the body (held, decays per pose)
    const q = c.sq;
    body.scale.set(1 + q * 0.16, 1 - q * 0.26, 1 + q * 0.16);
    c.sq = Math.max(0, c.sq - dt * 5);
    specific(c);
    mat.emissiveIntensity = baseGlow * c.glow;
  }

  function animate(dt, p) {
    lastP = p;
    c.p = p;
    tReal += dt;
    const sp = p ? Math.hypot(p.vx, p.vz) : 0;
    c.s = damp(c.s, clamp(sp / baseSpeed, 0, 1.6), 10, dt);
    c.ph += dt * freq * PI * 2 * (0.35 + c.s * 0.85) * (c.s > 0.05 ? 1 : 0.25);
    c.atk = damp(c.atk, p && p.attackT > 0 ? 1 : 0, 14, dt);
    c.spc = damp(c.spc, p && p.specialT > 0 ? 1 : 0, 12, dt);
    c.flinch = p ? p.hitFlash : 0;
    let force = false;
    // attack edges: a fresh pose() call re-arms the anticipation -> strike timeline
    const at = p ? p.attackT : 0;
    if (at > 0.001 && (prevAtkT <= 0.001 || at > prevAtkT + 0.06)) { atkAge = 0; atkDur = Math.max(0.16, at); c.atkN++; force = true; }
    prevAtkT = at;
    atkAge += dt;
    const tw = Math.min(0.08, atkDur * 0.3);
    c.wind = atkAge < tw ? 1 : 0;
    c.hit = atkAge < tw ? 0 : clamp(1 - (atkAge - tw - atkDur * 0.35) / (atkDur * 0.65 + 0.05), 0, 1);
    const wT = p ? (p.windT || 0) : 0, wMax = p ? (p.windMax || 0.2) : 0.2;
    c.spw = wT > 0 ? clamp(1 - wT / wMax, 0, 1) * 0.6 + 0.4 : 0;
    if ((wT > 0) !== (prevWind > 0)) force = true;
    prevWind = wT;
    const stt = p ? p.specialT : 0;
    if (stt > prevSpecT + 0.05) { force = true; c.squash(0.5); }
    prevSpecT = stt;
    const fl = c.flinch;
    if (fl > prevFlash + 0.3) force = true;
    prevFlash = fl;

    if (p && p.dead) {
      deadT += dt;
      setFlash(false);
      acc += dt;
      if (acc >= STEP) {
        acc = 0;
        // stepped collapse: topple, bounce once, settle; glow dies
        const k = clamp(deadT / 1.1, 0, 1);
        const e = k < 0.7 ? Math.pow(k / 0.7, 2) : 1 - Math.sin((k - 0.7) / 0.3 * PI) * 0.12;
        c.death = e;
        body.rotation.set(e * 0.2, 0, -e * 1.4);
        body.position.y = c.hover * (1 - Math.min(1, k * 1.3)) - e * 0.5;
        const land = k > 0.62 && k < 0.85 ? 1 : 0;
        body.scale.set(1 + land * 0.12, 1 - land * 0.22, 1 + land * 0.12);
        mat.emissiveIntensity = baseGlow * (1 - e * 0.9);
        shadow.scale.setScalar(SH * (1 + e * 0.3));
        specific(c);
        mat.emissiveIntensity = baseGlow * Math.max(0.05, 1 - e * 0.9);
      }
      return;
    }
    if (deadT > 0) { deadT = 0; c.death = 0; body.rotation.set(0, 0, 0); }
    // hit flash: a frame or two of pure white, then the body snaps back
    setFlash((fl > 0.62) || (p && p.flashExtra > 0.5));
    acc += dt;
    if (force || acc >= STEP) {
      const pd = acc; acc = 0;
      body.rotation.z = fl > 0.3 ? 0.2 : 0;
      body.rotation.x = 0;
      body.position.y = c.hover;
      pose(pd);
    } else body.position.y = c.hover; // hover height (flyers) follows smoothly
    const hy = body.position.y;
    shadow.scale.setScalar(SH * clamp(1.1 - hy * 0.04, 0.55, 1.1));
  }

  // keep the death collapse playing after the game loop stops updating the player
  const driver = new THREE.Mesh(driverGeo, shadowMat);
  driver.frustumCulled = false;
  driver.onBeforeRender = () => {
    const now = performance.now() / 1000;
    const dt = lastNow ? Math.min(0.05, now - lastNow) : 0;
    lastNow = now;
    if (lastP && lastP.dead) { animate(dt, lastP); lastP.deadTick?.(dt); }
  };
  root.add(driver);
  // initial pose
  pose(0);
  return { root, body, animate, mats: [mat], mesh, c, portrait: opts.portrait, tris: built.tris, dispose() { mesh.geometry.dispose(); mat.dispose(); flashMat.dispose(); mat.map?.dispose(); mat.emissiveMap?.dispose(); } };
}
