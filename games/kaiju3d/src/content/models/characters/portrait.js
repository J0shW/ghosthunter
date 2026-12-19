// Character portraits for the UI (select screen, results). OWNER: characters agent.
//
//   renderPortrait(id, size = 96, { bg = '#1d3fbf', outline = '#05030c', low = 48 }) -> HTMLCanvasElement
//   portraitURL(id, size, opts) -> data URL string (same image)
//
// Builds a fresh copy of the character model, poses it idle, renders its head and
// upper body with the shared renderer into a tiny render target (low x low px), then
// posterises to 15-bit colour with a 4x4 Bayer dither, adds a 1 px dark outline
// around the silhouette over a solid background and scales up with hard pixels.
// Results are cached per (id, size, bg); each call returns a new canvas element. Returns null if the id is unknown or WebGL
// is unavailable. Call lazily (it costs one small render, ~10-30 ms).

import * as THREE from 'three';
import { G } from '../../../core/game.js';
import { CHARACTERS } from '../../characters.js';

const cache = new Map();
let ownRenderer = null;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function renderer() {
  if (G.renderer) return G.renderer;
  if (!ownRenderer) {
    try { ownRenderer = new THREE.WebGLRenderer({ antialias: false, alpha: true }); ownRenderer.outputColorSpace = THREE.SRGBColorSpace; } catch { ownRenderer = null; }
  }
  return ownRenderer;
}

export function renderPortrait(id, size = 96, opts = {}) {
  const bg = opts.bg || '#1d3fbf', outline = opts.outline ?? '#05030c', low = opts.low || 48;
  const key = `${id}|${size}|${bg}|${outline}|${low}`;
  if (cache.has(key)) return copy(cache.get(key));
  const def = CHARACTERS[id];
  const R = renderer();
  if (!def || !R || typeof document === 'undefined') return null;

  let model;
  try { model = def.build(); } catch { return null; }
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xb8b0ff, 0x402040, 1.5));
  const key1 = new THREE.DirectionalLight(0xfff0e0, 1.8); key1.position.set(4, 6, 6); scene.add(key1);
  const rim = new THREE.DirectionalLight(0xff60c0, 1.0); rim.position.set(-6, 2, -4); scene.add(rim);
  scene.add(model.root);
  model.root.rotation.y = 0;
  model.root.updateMatrixWorld(true);
  // shadow + driver meshes are not wanted in a portrait
  model.root.children.forEach((o) => { if (o !== model.body) o.visible = false; });

  const P = model.portrait || {};
  const target = new THREE.Vector3(...(P.off || [0, 0, 0]));
  if (P.bone) P.bone.localToWorld(target); else target.set(0, 5, 0);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  const yaw = P.yaw ?? 0.5, dist = (P.dist ?? 6) * 1.7, up = P.up ?? 0.15;
  cam.position.set(target.x + Math.cos(yaw) * dist, target.y + up * dist, target.z + Math.sin(yaw) * dist);
  cam.lookAt(target.x, target.y - dist * 0.08, target.z);

  const rt = new THREE.WebGLRenderTarget(low, low, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const prevTarget = R.getRenderTarget(), prevAlpha = R.getClearAlpha(), prevColor = new THREE.Color();
  R.getClearColor(prevColor);
  const px = new Uint8Array(low * low * 4);
  try {
    R.setRenderTarget(rt);
    R.setClearColor(0x000000, 0);
    R.clear(true, true, true);
    R.render(scene, cam);
    R.readRenderTargetPixels(rt, 0, 0, low, low, px);
  } catch { /* leave blank */ } finally {
    R.setRenderTarget(prevTarget);
    R.setClearColor(prevColor, prevAlpha);
    rt.dispose();
    model.dispose?.();
  }

  // posterise + outline into a low-res canvas (readPixels is bottom-up)
  const lc = document.createElement('canvas'); lc.width = lc.height = low;
  const lctx = lc.getContext('2d');
  lctx.fillStyle = bg; lctx.fillRect(0, 0, low, low);
  // broadcast-style hard scanline stripes on the backdrop
  lctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < low; y += 3) lctx.fillRect(0, y, low, 1);
  const img = lctx.getImageData(0, 0, low, low), d = img.data;
  const solid = (x, y) => x >= 0 && y >= 0 && x < low && y < low && px[((low - 1 - y) * low + x) * 4 + 3] > 40;
  const oc = new THREE.Color(outline);
  for (let y = 0; y < low; y++) for (let x = 0; x < low; x++) {
    const o = (y * low + x) * 4;
    if (solid(x, y)) {
      const s = ((low - 1 - y) * low + x) * 4, b = (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5);
      for (let k = 0; k < 3; k++) d[o + k] = Math.max(0, Math.min(255, Math.round((px[s + k] / 255 * 31 + b)) / 31 * 255));
      d[o + 3] = 255;
    } else if (outline && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) {
      d[o] = oc.r * 255; d[o + 1] = oc.g * 255; d[o + 2] = oc.b * 255; d[o + 3] = 255;
    }
  }
  lctx.putImageData(img, 0, 0);
  const out = document.createElement('canvas'); out.width = out.height = size;
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = false;
  octx.drawImage(lc, 0, 0, size, size);
  out.className = 'kaiju-portrait';
  out.style.imageRendering = 'pixelated';
  cache.set(key, out);
  return copy(out);
}
// every call gets its own canvas (one element can only live in one place in the DOM)
function copy(src) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0);
  c.className = 'kaiju-portrait'; c.style.imageRendering = 'pixelated';
  return c;
}
if (typeof window !== 'undefined') window.__kaijuPortrait = renderPortrait; // debug / tests

export function portraitURL(id, size = 96, opts) {
  const c = renderPortrait(id, size, opts);
  return c ? c.toDataURL() : null;
}
