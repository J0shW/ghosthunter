// Pooled sprite renderer for every FX quad: particles, ground decals, rings,
// telegraphs, beams, shadows and damage-number glyphs, one draw call per
// SpriteLayer. OWNER: city & fx agent.
//
// Each instance: pos (vec3), end (vec3), color (rgba), uv rect, params
// (w, h, rot, mode). Modes:
//   0 billboard   faces the camera; end.xy = view-space offset (glyph layout)
//   1 ground      flat on the XZ plane, rot = angle about Y
//   2 stretched   quad from pos to end facing the camera, h = width (beams, streaks)
//
// The atlas: top half has 8x4 effect tiles of 128 px, bottom half has 16x8
// glyph cells of 64 px (ASCII 32..127).

import * as THREE from 'three';

export const T = {
  glow: 0, disc: 1, ring: 2, scorch: 3, smoke: 4, streak: 5, flare: 6, teleRing: 7,
  square: 8, shock: 9, shadow: 10, dot: 11, teleRect: 12, dust: 13, crack: 14, beam: 15,
};

const S = 1024;
let atlas = null; // { tex, uv: Float32Array(4 per tile), glyphUv: [], adv: [] }

function rnd(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

export function getAtlas() {
  if (atlas) return atlas;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const uv = new Float32Array(16 * 4);
  const tile = (n, draw) => {
    const cx = (n % 8) * 128, cy = Math.floor(n / 8) * 128;
    g.save(); g.translate(cx, cy); g.beginPath(); g.rect(0, 0, 128, 128); g.clip(); draw(g); g.restore();
    uv[n * 4] = (cx + 1) / S; uv[n * 4 + 1] = 1 - (cy + 127) / S; uv[n * 4 + 2] = 126 / S; uv[n * 4 + 3] = 126 / S;
  };
  const radial = (stops, r = 62) => (c) => {
    const gr = c.createRadialGradient(64, 64, 0, 64, 64, r);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
  };
  tile(T.glow, radial([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.75)'], [0.6, 'rgba(255,255,255,0.18)'], [1, 'rgba(255,255,255,0)']]));
  tile(T.disc, radial([[0, 'rgba(255,255,255,1)'], [0.86, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']], 63));
  tile(T.ring, radial([[0, 'rgba(255,255,255,0)'], [0.72, 'rgba(255,255,255,0)'], [0.88, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']], 63));
  tile(T.shock, radial([[0, 'rgba(255,255,255,0)'], [0.45, 'rgba(255,255,255,0.05)'], [0.8, 'rgba(255,255,255,0.9)'], [0.9, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']], 63));
  tile(T.shadow, radial([[0, 'rgba(0,0,0,0.9)'], [0.5, 'rgba(0,0,0,0.6)'], [1, 'rgba(0,0,0,0)']], 63));
  tile(T.dot, radial([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']], 40));
  tile(T.teleRing, (c) => {
    radial([[0, 'rgba(255,255,255,0.12)'], [0.8, 'rgba(255,255,255,0.22)'], [0.9, 'rgba(255,255,255,1)'], [0.97, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']], 63)(c);
  });
  tile(T.square, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); });
  tile(T.teleRect, (c) => {
    c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = '#fff'; c.lineWidth = 10; c.strokeRect(5, 5, 118, 118);
  });
  tile(T.streak, (c) => {
    const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.save(); c.translate(64, 64); c.scale(1, 0.45); c.translate(-64, -64); c.fillRect(0, 0, 128, 128); c.restore();
  });
  tile(T.beam, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.45)');
    gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
  });
  tile(T.flare, (c) => {
    radial([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,0.4)'], [1, 'rgba(255,255,255,0)']], 50)(c);
    c.globalCompositeOperation = 'lighter';
    for (const [w, h] of [[128, 6], [6, 128]]) {
      const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = gr; c.fillRect(64 - w / 2, 64 - h / 2, w, h);
    }
  });
  const blot = (n, rgb, seed, puffs, alpha) => tile(n, (c) => {
    const r = rnd(seed);
    for (let i = 0; i < puffs; i++) {
      const a = r() * Math.PI * 2, d = r() * 26, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, rad = 16 + r() * 24;
      const gr = c.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(${rgb},${alpha})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
    }
  });
  blot(T.smoke, '255,255,255', 7, 14, 0.35);
  blot(T.dust, '255,255,255', 13, 18, 0.22);
  blot(T.scorch, '8,6,6', 31, 22, 0.32);
  tile(T.crack, (c) => {
    const r = rnd(77); c.strokeStyle = 'rgba(10,8,8,0.9)'; c.lineCap = 'round';
    for (let k = 0; k < 7; k++) {
      let x = 64, y = 64, a = (k / 7) * Math.PI * 2 + r() * 0.5; c.lineWidth = 5;
      c.beginPath(); c.moveTo(x, y);
      for (let s = 0; s < 5; s++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 11; y += Math.sin(a) * 11; c.lineTo(x, y); c.lineWidth *= 0.8; }
      c.stroke();
    }
  });
  // glyphs
  const glyphUv = new Float32Array(96 * 4), adv = new Float32Array(96);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 50px "Arial Black", Impact, system-ui, sans-serif';
  g.lineJoin = 'round';
  for (let k = 0; k < 96; k++) {
    const ch = String.fromCharCode(32 + k);
    const cx = (k % 16) * 64, cy = 512 + Math.floor(k / 16) * 64;
    if (k > 0) {
      g.lineWidth = 9; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.strokeText(ch, cx + 32, cy + 34);
      g.fillStyle = '#fff'; g.fillText(ch, cx + 32, cy + 34);
    }
    adv[k] = Math.min(1, Math.max(0.3, (g.measureText(ch).width + 4) / 64));
    glyphUv[k * 4] = (cx + 0.5) / S; glyphUv[k * 4 + 1] = 1 - (cy + 63.5) / S; glyphUv[k * 4 + 2] = 63 / S; glyphUv[k * 4 + 3] = 63 / S;
  }
  adv[0] = 0.35;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  atlas = { tex, uv, glyphUv, adv };
  return atlas;
}

const VERT = /* glsl */`
attribute vec3 iPos; attribute vec3 iEnd; attribute vec4 iCol; attribute vec4 iUv; attribute vec4 iPar;
uniform float uFogNear; uniform float uFogFar;
varying vec2 vUv; varying vec4 vCol; varying float vFog;
void main() {
  vec2 q = position.xy;
  vUv = iUv.xy + (q + 0.5) * iUv.zw;
  vCol = iCol;
  float c = cos(iPar.z), s = sin(iPar.z);
  vec2 sq = q * iPar.xy;
  vec2 rq = vec2(sq.x * c - sq.y * s, sq.x * s + sq.y * c);
  vec4 mv;
  if (iPar.w < 0.5) {
    mv = viewMatrix * vec4(iPos, 1.0);
    mv.xy += rq + iEnd.xy;
  } else if (iPar.w < 1.5) {
    mv = viewMatrix * vec4(iPos.x + rq.x, iPos.y, iPos.z + rq.y, 1.0);
  } else {
    vec4 a = viewMatrix * vec4(iPos, 1.0);
    vec4 b = viewMatrix * vec4(iEnd, 1.0);
    vec2 d = b.xy - a.xy; float L = length(d);
    vec2 dn = L > 1e-4 ? d / L : vec2(1.0, 0.0);
    vec2 nn = vec2(-dn.y, dn.x);
    mv = mix(a, b, q.x + 0.5);
    mv.xy += nn * q.y * iPar.y + dn * q.x * iPar.x; // x = cap extension
  }
  gl_Position = projectionMatrix * mv;
  vFog = smoothstep(uFogNear, uFogFar, -mv.z);
}`;
const FRAG = /* glsl */`
uniform sampler2D uMap; uniform float uAdd; uniform vec3 uFogCol;
varying vec2 vUv; varying vec4 vCol; varying float vFog;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vCol.a;
  vec3 col = vCol.rgb * t.rgb;
  if (uAdd > 0.5) a *= 1.0 - vFog; else col = mix(col, uFogCol, vFog);
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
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
      uMap: { value: a.tex }, uAdd: { value: additive ? 1 : 0 },
      uFogNear: { value: 1e5 }, uFogFar: { value: 2e5 }, uFogCol: { value: new THREE.Color(0) },
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true,
      depthWrite: false, depthTest, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.geo = geo;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  // tile: index into atlas tiles (or -1-glyph for glyph k)
  push(x, y, z, w, h, rot, mode, r, g, b, a, tile, ex = 0, ey = 0, ez = 0) {
    if (this.n >= this.cap) return;
    const at = atlas, d = this.data, o = this.n++ * STRIDE;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = ex; d[o + 4] = ey; d[o + 5] = ez;
    d[o + 6] = r; d[o + 7] = g; d[o + 8] = b; d[o + 9] = a;
    const src = tile >= 0 ? at.uv : at.glyphUv, k = (tile >= 0 ? tile : -1 - tile) * 4;
    d[o + 10] = src[k]; d[o + 11] = src[k + 1]; d[o + 12] = src[k + 2]; d[o + 13] = src[k + 3];
    d[o + 14] = w; d[o + 15] = h; d[o + 16] = rot; d[o + 17] = mode;
  }
  end(fog) {
    this.geo.instanceCount = this.n;
    if (this.n) {
      this.ib.clearUpdateRanges?.();
      this.ib.addUpdateRange?.(0, this.n * STRIDE);
      this.ib.needsUpdate = true;
    }
    const u = this.uniforms;
    if (fog) { u.uFogNear.value = fog.near; u.uFogFar.value = fog.far; u.uFogCol.value.copy(fog.color); }
  }
}
