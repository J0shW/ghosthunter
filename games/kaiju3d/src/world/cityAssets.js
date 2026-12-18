// City look: the shared lit-window atlas, building/ground materials (Lambert +
// small shader patches) and the low-poly archetype geometries. OWNER: city & fx agent.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const BLOCK = 36;      // block pitch (street centre to street centre)
export const ROAD = 4.5;      // road half width
export const WALK = 6.5;      // sidewalk outer edge from the street centre
export const LOT0 = WALK, LOT1 = BLOCK - WALK; // buildable interior
export const LAMP_D = WALK - 1.0, LAMP_A = BLOCK * 0.3; // lamp offset from the street centre, along-street position

// ---- window atlas: 4x4 tiles of 128 px, each tile = 12 m x 12 m of facade ----
// rows: 0 office grid, 1 glass tower bands, 2 apartments, 3 industrial (col 3 = gas tank)
function rnd(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
export function makeWindowAtlas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
    const r = rnd(1000 + row * 17 + col * 131);
    const X = col * 128, Y = row * 128;
    g.save(); g.translate(X, Y);
    if (row === 0) { // office grid: 5 x 4 windows
      const lit = 0.35 + col * 0.12;
      for (let f = 0; f < 4; f++) for (let c = 0; c < 5; c++) {
        const on = r() < lit;
        g.fillStyle = on ? pick(r, ['#ffe7a8', '#fff3d0', '#d6ebff', '#ffd98a', '#eaf4ff']) : '#0b1220';
        g.globalAlpha = on ? 0.6 + r() * 0.4 : 1;
        g.fillRect(c * 25.6 + 4, f * 32 + 7, 17.6, 19);
      }
    } else if (row === 1) { // glass tower: continuous bands with mullions
      for (let f = 0; f < 4; f++) {
        let c = 0;
        while (c < 16) {
          const run = 1 + Math.floor(r() * 6), on = r() < 0.32 + col * 0.1;
          const colr = on ? pick(r, ['#a8ecff', '#d8f6ff', '#ffffff', '#ffe2a0', '#9fd0ff']) : '#0a1a2e';
          g.globalAlpha = on ? 0.55 + r() * 0.45 : 1;
          g.fillStyle = colr; g.fillRect(c * 8, f * 32 + 4, Math.min(run, 16 - c) * 8, 24);
          c += run;
        }
        g.globalAlpha = 1; g.fillStyle = '#000';
        for (let m = 0; m < 16; m++) g.fillRect(m * 8, f * 32 + 4, 1.5, 24);
      }
    } else if (row === 2) { // apartments: 4 x 4 small warm windows
      const lit = 0.3 + col * 0.1;
      for (let f = 0; f < 4; f++) for (let c = 0; c < 4; c++) {
        const on = r() < lit;
        g.globalAlpha = on ? 0.55 + r() * 0.45 : 1;
        g.fillStyle = on ? pick(r, ['#ffb860', '#ffd27a', '#ff9a50', '#ffe0a0', '#ffcc66', '#8fb8ff']) : '#120c10';
        g.fillRect(c * 32 + 8, f * 32 + 9, 16, 15);
        if (on && r() < 0.4) { g.globalAlpha = 0.5; g.fillStyle = '#000'; g.fillRect(c * 32 + 8, f * 32 + 9, 7, 15); }
      }
    } else if (col < 3) { // industrial: high strip windows + a lit door
      g.globalAlpha = 1;
      for (let c = 0; c < 8; c++) {
        const on = r() < 0.45;
        g.fillStyle = on ? pick(r, ['#ffe8b0', '#c8ffd8', '#fff']) : '#06080c';
        g.globalAlpha = on ? 0.5 + r() * 0.4 : 1;
        g.fillRect(c * 16 + 2, 10, 12, 8);
      }
      if (r() < 0.7) { g.globalAlpha = 0.8; g.fillStyle = '#ffc070'; g.fillRect(40 + col * 20, 106, 14, 22); }
    } else { // gas tank: ring of small lights
      for (let c = 0; c < 10; c++) { g.globalAlpha = 0.9; g.fillStyle = '#ffd090'; g.fillRect(c * 12.8 + 5, 60, 3, 3); }
      g.globalAlpha = 0.5; g.fillStyle = '#ff4030'; g.fillRect(0, 2, 128, 1);
    }
    g.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---- building material: facade UVs from local position x instance scale ----
// per-instance attributes: aBld = (tileCol, tileRow, damage 0..1, flash 0..1), aSeed
export function makeBuildingMaterial(atlas, uniforms) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWin = { value: atlas };
    sh.uniforms.uCut = uniforms.uCut;
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aBld; attribute float aSeed;
varying vec3 vFac; varying vec4 vBld; varying float vSeed; varying vec4 vRoof;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec3 ps = position * sc;
  vec2 tn = vec2(-normal.z, normal.x);
  float tl = length(tn); tn = tl > 1e-4 ? tn / tl : vec2(1.0, 0.0);
  vFac = vec3(dot(ps.xz, tn), ps.y, step(0.55, normal.y) + step(normal.y, -0.55));
  vRoof = vec4(ps.xz, sc.xz * 0.5);
  vBld = aBld; vSeed = aSeed;
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uWin; uniform vec4 uCut; uniform float uTime;
varying vec3 vFac; varying vec4 vBld; varying float vSeed; varying vec4 vRoof;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (uCut.z > 0.0 && vViewPosition.z < uCut.w) {
  float dd = length(gl_FragCoord.xy - uCut.xy) / uCut.z;
  if (dd < 1.0) {
    float th = smoothstep(0.55, 1.0, dd);
    float bay = mod(floor(gl_FragCoord.x) + 2.0 * floor(gl_FragCoord.y), 4.0) / 4.0 + 0.125;
    if (bay > th) discard;
  }
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  float dmg = vBld.z;
  vec2 cellId = floor(vec2(vFac.x / 2.4, vFac.y / 3.0));
  float hc = h21(cellId + vSeed * 17.0);
  if (vFac.z < 0.5) {
    vec2 uvC = vec2(vFac.x / 10.0 + floor(vSeed * 4.0) * 0.25, vFac.y / 10.0);
    vec2 f = fract(uvC);
    vec2 tuv = vec2((vBld.x + 0.02 + f.x * 0.96) * 0.25, (3.0 - vBld.y + 0.02 + f.y * 0.96) * 0.25);
    vec3 win = textureGrad(uWin, tuv, dFdx(uvC) * 0.24, dFdy(uvC) * 0.24).rgb;
    float lit = step(dmg * 1.15, hc);
    // a few windows flicker
    lit *= 1.0 - step(0.985, hc) * step(0.5, fract(uTime * 0.7 + vSeed * 9.0));
    vec3 em = win * 1.35 * lit;
    // storefronts at street level
    if (vFac.y < 3.2 && vSeed > 0.35 && vBld.y < 2.5) {
      vec3 shop = 0.55 + 0.45 * cos(6.2831 * (vSeed * 3.1 + vec3(0.0, 0.33, 0.67)));
      float pane = step(0.12, fract(vFac.x / 2.6)) * step(0.5, vFac.y) * step(vFac.y, 2.7);
      em = mix(em, shop * pane * 1.1, 0.85) * (1.0 - dmg);
    }
    totalEmissiveRadiance += em;
    // roof edge cornice
    diffuseColor.rgb *= 0.92 + 0.08 * step(0.5, fract(vFac.y / 3.0));
  } else {
    // roof: bright parapet rim, gravel tiles, a few lit skylights / beacons
    vec2 rp = vRoof.xy, hf = vRoof.zw;
    float edge = min(hf.x - abs(rp.x), hf.y - abs(rp.y));
    vec2 tc = floor(rp / 1.6);
    diffuseColor.rgb *= edge < 0.4 ? 1.15 : 0.5 + 0.08 * h21(tc + vSeed);
    vec2 sk = floor(rp / 2.2 + vSeed * 5.0);
    float hs = h21(sk);
    vec2 fr = fract(rp / 2.2 + vSeed * 5.0);
    if (edge > 1.0 && hs > 0.94 && max(abs(fr.x - 0.5), abs(fr.y - 0.5)) < 0.28)
      totalEmissiveRadiance += (hs > 0.985 ? vec3(1.0, 0.25, 0.2) : vec3(0.9, 0.85, 0.7)) * 0.7 * (1.0 - dmg);
  }
  // scorch / cracks with damage
  float burn = step(1.0 - dmg * 0.75, h21(cellId * 0.5 + 3.7));
  diffuseColor.rgb *= 1.0 - burn * 0.7;
  totalEmissiveRadiance += vec3(1.0, 0.72, 0.5) * vBld.w * 0.32;
  diffuseColor.rgb += vec3(0.25, 0.18, 0.12) * vBld.w;
}`);
  };
  mat.customProgramCacheKey = () => 'kaiju-building-v1';
  return mat;
}

// ---- ground: procedural streets, crosswalks, sidewalks and lamp glow pools ----
export function makeGroundMaterial() {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWP;
#define LD ${LAMP_D.toFixed(2)}
#define LA ${LAMP_A.toFixed(2)}
#define RD ${ROAD.toFixed(2)}
#define CW0 ${(ROAD + 0.6).toFixed(2)}
#define CW1 ${(ROAD + 3.2).toFixed(2)}
float gh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float lampGlow(vec2 f) { // f folded into [0,20]^2; lamps at (6.3, 12) and (12, 6.3), mirrored across the road centre
  vec2 a = f - vec2(LD, LA), b = f - vec2(-LD, LA), c = f - vec2(LA, LD), d = f - vec2(LA, -LD);
  return exp(-dot(a, a) / 14.0) + exp(-dot(b, b) / 14.0) + exp(-dot(c, c) / 14.0) + exp(-dot(d, d) / 14.0);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec2 wp = vWP.xz;
vec2 lc = mod(wp, ${BLOCK.toFixed(1)});
vec2 f = min(lc, ${BLOCK.toFixed(1)} - lc);     // distance to the nearest street centre line (x: vertical road, y: horizontal road)
float n = gh(floor(wp * 0.9)) * 0.022;
vec3 col;
vec3 emi = vec3(0.0);
bool rx = f.x < ${ROAD.toFixed(1)}, rz = f.y < ${ROAD.toFixed(1)};
if (rx || rz) {
  col = vec3(0.032, 0.034, 0.046) + n * 0.5;
  if (rx && rz) {
    // intersection: plain asphalt with a manhole
    col *= 0.95;
  } else if (rx) {
    // road running along z
    if (f.y < CW1 && f.y > CW0 && f.x < RD - 0.4 && fract(lc.x / 1.1) < 0.55) { col = vec3(0.26, 0.26, 0.29); emi = vec3(0.025); }
    else if (abs(f.x - 0.18) < 0.09 || abs(f.x - 0.0) < 0.06) {}
    if (f.x < 0.28 && f.x > 0.08 && f.y > CW1) { col = vec3(0.4, 0.28, 0.04); emi = vec3(0.1, 0.07, 0.01); }
    if (abs(f.x - RD * 0.5) < 0.09 && f.y > CW1 && fract(wp.y / 5.0) < 0.5) { col = vec3(0.24); emi = vec3(0.03); }
  } else {
    if (f.x < CW1 && f.x > CW0 && f.y < RD - 0.4 && fract(lc.y / 1.1) < 0.55) { col = vec3(0.26, 0.26, 0.29); emi = vec3(0.025); }
    if (f.y < 0.28 && f.y > 0.08 && f.x > CW1) { col = vec3(0.4, 0.28, 0.04); emi = vec3(0.1, 0.07, 0.01); }
    if (abs(f.y - RD * 0.5) < 0.09 && f.x > CW1 && fract(wp.x / 5.0) < 0.5) { col = vec3(0.24); emi = vec3(0.03); }
  }
} else if (f.x < ${WALK.toFixed(1)} || f.y < ${WALK.toFixed(1)}) {
  // sidewalk with paving joints and a bright curb
  col = vec3(0.085, 0.085, 0.105) + n * 0.5;
  vec2 tj = fract(wp / 1.5);
  if (tj.x < 0.05 || tj.y < 0.05) col *= 0.82;
  float curb = min(f.x, f.y);
  if (curb < ${(ROAD + 0.3).toFixed(2)}) col = vec3(0.15, 0.15, 0.17);
} else {
  col = vec3(0.05, 0.05, 0.062) + n * 0.3; // lot
}
float g = lampGlow(f);
emi += vec3(1.0, 0.62, 0.28) * g * 0.16;
diffuseColor.rgb = col;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += emi;');
  };
  mat.customProgramCacheKey = () => 'kaiju-ground-v1';
  return mat;
}

// ---- geometries (unit footprint [-0.5,0.5], base at y=0, height 1) ----
function box(w, h, d, x = 0, y = 0, z = 0) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); return g; }
function clean(g) { // merge-safe: position + normal + uv, indexed
  const out = g.index ? g : g;
  for (const k of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(k)) out.deleteAttribute(k);
  return out;
}
function merged(list) { return mergeGeometries(list.map(clean), false); }

export function archetypeGeometries() {
  const cyl = (rt, rb, h, seg, y = 0) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(0, y + h / 2, 0); return g; };
  const dome = () => { const g = new THREE.SphereGeometry(0.5, 12, 3, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, 0.32, 1); g.translate(0, 0.86, 0); return g; };
  return {
    tower: merged([box(1, 0.86, 1), box(0.74, 0.1, 0.74, 0, 0.86), box(0.3, 0.04, 0.3, 0.1, 0.96)]),
    office: merged([box(1, 0.95, 1), box(1.02, 0.05, 1.02, 0, 0.95), box(0.35, 0.05, 0.25, -0.15, 0.95), box(0.2, 0.06, 0.2, 0.22, 0.95, 0.2)]),
    apartment: merged([box(1, 0.93, 1), box(0.22, 0.07, 0.22, 0.25, 0.93, -0.2), box(1.03, 0.025, 1.03, 0, 0.92)]),
    warehouse: merged([box(1, 0.86, 1), box(0.86, 0.14, 0.16, 0, 0.86, -0.2), box(0.86, 0.14, 0.16, 0, 0.86, 0.2)]),
    round: merged([cyl(0.5, 0.5, 0.9, 10), cyl(0.38, 0.5, 0.1, 10, 0.9)]),
    gastank: merged([cyl(0.5, 0.5, 0.86, 14), dome()]),
  };
}

export function rubbleGeometry() {
  const r = rnd(4242), parts = [];
  for (let i = 0; i < 9; i++) {
    const w = 0.25 + r() * 0.35, h = 0.3 + r() * 0.7, d = 0.25 + r() * 0.35;
    const g = new THREE.BoxGeometry(w, h, d);
    g.rotateY(r() * 3); g.rotateX((r() - 0.5) * 0.6); g.rotateZ((r() - 0.5) * 0.6);
    g.translate((r() - 0.5) * 0.7, h * 0.3, (r() - 0.5) * 0.7);
    parts.push(g);
  }
  const base = new THREE.BoxGeometry(1, 0.25, 1); base.translate(0, 0.12, 0); parts.push(base);
  return merged(parts);
}

// vertex-coloured props (Lambert vertexColors)
function colored(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function mergedC(list) {
  return mergeGeometries(list.map(([g, hex]) => {
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
    return colored(g.index ? g.toNonIndexed() : g, hex);
  }), false);
}
export function treeGeometry() {
  const trunk = new THREE.CylinderGeometry(0.15, 0.22, 1.4, 5); trunk.translate(0, 0.7, 0);
  const crown = new THREE.IcosahedronGeometry(1.2, 0); crown.scale(1, 1.15, 1); crown.translate(0, 2.3, 0);
  const crown2 = new THREE.IcosahedronGeometry(0.8, 0); crown2.translate(0.35, 3.2, 0.1);
  return mergedC([[trunk, 0x4a3426], [crown, 0x2f6a3a], [crown2, 0x3b7d45]]);
}
export function lampPoleGeometry() {
  const pole = new THREE.CylinderGeometry(0.09, 0.13, 6.2, 5); pole.translate(0, 3.1, 0);
  const arm = new THREE.BoxGeometry(1.6, 0.1, 0.1); arm.translate(0.75, 6.1, 0);
  return mergedC([[pole, 0x30333d], [arm, 0x30333d]]);
}
export function lampHeadGeometry() { const g = new THREE.BoxGeometry(0.75, 0.16, 0.38); g.translate(1.45, 6.0, 0); return g; }
export function carGeometry() {
  const body = new THREE.BoxGeometry(2.1, 0.55, 1.0); body.translate(0, 0.45, 0);
  const cab = new THREE.BoxGeometry(1.1, 0.45, 0.88); cab.translate(-0.15, 0.95, 0);
  return merged([body, cab]);
}
export function carLightGeometry() {
  const parts = [];
  for (const s of [-0.32, 0.32]) {
    parts.push([(() => { const g = new THREE.BoxGeometry(0.06, 0.14, 0.22); g.translate(1.06, 0.5, s); return g; })(), 0xfff4d0]);
    parts.push([(() => { const g = new THREE.BoxGeometry(0.06, 0.12, 0.24); g.translate(-1.06, 0.5, s); return g; })(), 0xff2020]);
  }
  const g = mergedC(parts);
  // soft headlight cone on the road: a flat quad fading out with distance (vertex colours)
  const beam = new THREE.PlaneGeometry(3.6, 2.2, 2, 2); beam.rotateX(-Math.PI / 2); beam.translate(2.95, 0.04, 0);
  beam.deleteAttribute('uv');
  const bn = beam.toNonIndexed(), pos = bn.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.max(0, 1 - (pos.getX(i) - 1.15) / 3.6) * (Math.abs(pos.getZ(i)) > 0.5 ? 0 : 1);
    col[i * 3] = 0.06 * k; col[i * 3 + 1] = 0.052 * k; col[i * 3 + 2] = 0.034 * k;
  }
  bn.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return mergeGeometries([g, bn], false);
}
