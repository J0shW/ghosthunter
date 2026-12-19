// City look: street grid constants, the shared-atlas materials (buildings, ground, props,
// signs, additive glows) and the low-poly geometries. OWNER: city agent.
// All textures come from one 512 px pixel atlas (cityAtlas.js); A = self-lit mask.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AT, F, ROOF, PR, sw, rectUV } from './cityAtlas.js';

// ---------------------------------------------------------------- street grid
// Lines x = i*BLOCK and z = j*BLOCK are streets. Every 3rd line is a 4-lane avenue,
// the rest are narrow 2-lane streets. One avenue in two (z lines) carries the elevated train.
export const BLOCK = 36;
export const AVE_RH = 5.2, AVE_WK = 7.4;   // road half width, sidewalk outer edge (from the line)
export const STR_RH = 3.6, STR_WK = 5.4;
export const LOT0 = STR_WK, LOT1 = BLOCK - STR_WK; // widest possible lot interior (fast rejects)
export const POLE_A = [11, 25];             // utility pole positions along each block side
export const TRAIN_Y = 8.2;                 // viaduct deck underside
export const grid = { aveX: 0, aveZ: 0, train: 3 };
const md = (a, n) => ((a % n) + n) % n;
export const isAveX = (i) => md(i - grid.aveX, 3) === 0;
export const isAveZ = (j) => md(j - grid.aveZ, 3) === 0;
export const isTrain = (j) => md(j - grid.train, 6) === 0;
export const walkX = (i) => (isAveX(i) ? AVE_WK : STR_WK);
export const walkZ = (j) => (isAveZ(j) ? AVE_WK : STR_WK);
export const roadX = (i) => (isAveX(i) ? AVE_RH : STR_RH);
export const roadZ = (j) => (isAveZ(j) ? AVE_RH : STR_RH);
export function setGrid(seed) {
  grid.aveX = md(seed, 3); grid.aveZ = md(seed >> 2, 3);
  grid.train = [3, 4, 2][grid.aveZ]; // never through the spawn crossing (lines -1..1)
}

// ---------------------------------------------------------------- shared GLSL
const GL_TILE = /* glsl */`
uniform sampler2D uAtlas;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec4 tileAt(float c, float r, vec2 f) {
  vec2 p = vec2(c, r) * 16.0 + floor(clamp(vec2(f.x, 1.0 - f.y), 0.0, 0.999) * 16.0) + 0.5;
  return texture2D(uAtlas, p / ${AT.toFixed(1)});
}`;

// ---------------------------------------------------------------- buildings
// Facade pixels come from world-scaled facade coordinates, so every wall gets whole bays and
// storeys whatever the instance scale. Per instance: aBld = (style, unused, damage, flash), aSeed.
// styles: 0 shop+apartments, 1 shop+offices, 2 glass tower, 3 industrial, 4 house, 5 LPG tank,
//         6 viaduct, 7 pedestrian bridge (6/7 are absolute geometries at scale 1)
export const STYLE = { shopApt: 0, shopOffice: 1, glass: 2, ind: 3, house: 4, tank: 5, viaduct: 6, bridge: 7, paving: 8, gravel: 9 };
export function makeBuildingMaterial(atlas, uniforms) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uAtlas = { value: atlas };
    sh.uniforms.uCut = uniforms.uCut;
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aBld; attribute float aSeed;
varying vec3 vFac; varying vec4 vBld; varying float vSeed; varying vec4 vRoof; varying vec3 vInfo; varying float vFront;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec3 ps = position * sc;
  vec2 tn = vec2(-normal.z, normal.x);
  float tl = length(tn); tn = tl > 1e-4 ? tn / tl : vec2(1.0, 0.0);
  float wallW = dot(abs(tn), sc.xz);
  vFac = vec3(dot(ps.xz, tn) + wallW * 0.5, ps.y, step(0.5, normal.y) + step(normal.y, -0.55));
  vRoof = vec4(ps.xz, sc.xz * 0.5);
  vInfo = vec3(wallW, sc.y, normal.y);
  vBld = aBld; vSeed = aSeed;
  vFront = aBld.y < 0.5 ? step(0.5, abs(normal.z)) : step(0.5, abs(normal.x));
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec4 uCut; uniform float uTime;
varying vec3 vFac; varying vec4 vBld; varying float vSeed; varying vec4 vRoof; varying vec3 vInfo; varying float vFront;
${GL_TILE}`)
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
  float style = vBld.x, dmg = vBld.z;
  float W = vInfo.x, H = vInfo.y;
  float u = vFac.x, v = vFac.y;
  vec4 t; vec2 cell = vec2(0.0); float ao = 1.0;
  if (style > 7.5) {                       // plaza paving (8) / shrine gravel (9)
    t = tileAt(style > 8.5 ? ${ROOF.gravel}.0 : ${ROOF.paving}.0, 6.0, fract(vRoof.xy / 3.0));
  } else if (style > 6.5) {                // pedestrian bridge
    if (vFac.z > 0.5) t = v < 5.0 ? tileAt(${ROOF.stairs}.0, 6.0, fract(vec2(vRoof.x, vRoof.y) / 2.0)) : tileAt(${ROOF.deck}.0, 6.0, fract(vec2(vRoof.x / 3.0, vRoof.y / 2.6 + 0.5)));
    else t = tileAt(${ROOF.bridge}.0, 6.0, fract(vec2(u / 3.0, v / 1.4)));
  } else if (style > 5.5) {                // viaduct
    if (vFac.z > 0.5 && v > ${(TRAIN_Y + 0.5).toFixed(1)}) t = tileAt(${ROOF.rails}.0, 6.0, fract(vec2(vRoof.x / 3.0, vRoof.y / 3.6 + 0.5)));
    else t = tileAt(${ROOF.viaduct}.0, 6.0, fract(vec2(u / 3.0, v / 3.0)));
    ao = 0.65 + 0.35 * smoothstep(0.0, 6.0, v);
  } else if (style > 4.5) {                // LPG tank: wrap around the sphere
    float a = atan(vRoof.y, vRoof.x) * vRoof.z;
    float c = vRoof.w; // unused
    float band = step(abs(v - H * 0.55), 0.6);
    t = tileAt(band > 0.5 ? ${ROOF.tankBand}.0 : ${ROOF.tank}.0, 6.0, fract(vec2(a / 3.0, v / 3.0)));
    ao = 0.55 + 0.45 * smoothstep(0.0, H * 0.4, v);
  } else if (vFac.z > 0.5) {               // roofs
    vec2 rp = vRoof.xy, hf = vRoof.zw;
    if (style > 2.5 && style < 3.5) {
      vec2 rc = floor(rp / 3.0);
      t = tileAt(h21(rc + vSeed) > 0.8 && hf.x - abs(rp.x) > 2.0 ? ${ROOF.skylight}.0 : ${ROOF.corr}.0, 6.0, fract(rp / 3.0));
    } else if (style > 3.5) {
      t = tileAt(vSeed > 0.5 ? ${ROOF.kawara}.0 : ${ROOF.kawara2}.0, 6.0, fract(vec2(rp.x / 3.0, (v + abs(rp.y)) / 2.4)));
    } else {
      float edge = min(hf.x - abs(rp.x), hf.y - abs(rp.y));
      t = edge < 0.45 ? tileAt(${ROOF.parapet}.0, 6.0, vec2(0.5, 0.9)) : tileAt(vSeed > 0.45 ? ${ROOF.concrete}.0 : ${ROOF.concrete2}.0, 6.0, fract(rp / 3.0));
    }
    cell = floor(rp / 3.0);
  } else if (style > 3.5) {                // house walls
    float nb = max(1.0, floor(W / 2.8 + 0.5)), bw = W / nb;
    float bi = floor(u / bw), fu = fract(u / bw);
    float eave = H * 0.62;
    if (v > eave) t = tileAt(3.0, 3.0, vec2(fu, 0.5));
    else {
      float fh = eave * 0.5, fi = floor(v / fh), fv = fract(v / fh);
      float hc = h21(vec2(bi, fi) + vSeed * 37.0);
      float k = (fi < 0.5 && bi < 0.5) ? 2.0 : (hc < 0.38 * (1.0 - dmg) ? 1.0 : (hc > 0.8 ? 3.0 : 0.0));
      t = tileAt(k, 3.0, vec2(fu, fv));
      cell = vec2(bi, fi);
    }
    ao = 0.6 + 0.4 * smoothstep(0.0, 3.0, v);
  } else if (style > 2.5) {                // industrial
    float nb = max(1.0, floor(W / 4.0 + 0.5)), bw = W / nb;
    float bi = floor(u / bw), fu = fract(u / bw);
    float hc = h21(vec2(bi, 3.0) + vSeed * 13.0);
    if (v < 4.4 && hc < 0.4) t = tileAt(1.0, 5.0, vec2(fu, v / 4.4));
    else t = tileAt(hc > 0.82 && v > 4.4 && v < 7.0 ? 2.0 : 0.0, 5.0, fract(vec2(fu, v / 3.0)));
    cell = vec2(bi, floor(v / 3.0));
    ao = 0.55 + 0.45 * smoothstep(0.0, 5.0, v);
  } else {                                 // shop + upper floors (0, 1) or glass tower (2)
    float nb = max(1.0, floor(W / 3.0 + 0.5)), bw = W / nb;
    float bi = floor(u / bw), fu = fract(u / bw);
    float gH = 3.6, top = H - 0.6;
    if (v > top) t = tileAt(${ROOF.parapet}.0, 6.0, vec2(fu, (v - top) / 0.6));
    else if (v < gH) {
      float k = floor(h21(vec2(bi, vSeed * 91.0)) * 10.0);
      if (style > 1.5) k = mod(k, 2.0) < 0.5 ? 2.0 : 8.0;
      t = tileAt(k, 2.0, vec2(fu, v / gH));
      cell = vec2(bi, 0.0);
    } else {
      float nf = max(1.0, floor((top - gH) / 3.1 + 0.5)), fh = (top - gH) / nf;
      float fi = floor((v - gH) / fh), fv = fract((v - gH) / fh);
      // lights come in runs along a floor (one office / flat each), one colour temperature per building
      float run = 2.0 + floor(vSeed * 3.0);
      float hc = h21(vec2(floor(bi / run) + floor(vSeed * 10.0), fi) + vSeed * 37.0);
      float hw = h21(vec2(bi, fi) + vSeed * 53.0);
      float litF = (style > 1.5 ? 0.55 : style > 0.5 ? 0.6 : 0.55) * (1.0 - dmg * 1.1);
      float lit = step(hc, litF);
      if (hw > 0.93) lit = 1.0 - lit;
      if (hw > 0.996) lit = step(0.5, fract(uTime * 1.7 + vSeed * 9.0)); // a few dying tubes
      float r2 = fract(hc * 13.7), cool = step(0.6, fract(vSeed * 7.3));
      float k, row;
      if (style > 1.5) { row = 4.0; k = lit > 0.5 ? 1.0 + cool : (r2 < 0.7 ? 0.0 : 3.0); }
      else if (style > 0.5) { row = 0.0; k = lit > 0.5 ? (cool > 0.5 ? 4.0 + step(0.6, r2) : (r2 < 0.55 ? 2.0 : r2 < 0.85 ? 3.0 : 6.0)) : (hw < 0.5 ? 0.0 : hw < 0.85 ? 1.0 : 7.0); }
      else { row = 1.0; k = lit > 0.5 ? (cool > 0.5 && r2 < 0.5 ? 4.0 : 2.0 + floor(r2 * 3.99)) : (hw < 0.4 ? 0.0 : hw < 0.7 ? 1.0 : hw < 0.85 ? 6.0 : 7.0); }
      if (style < 1.5 && vFront < 0.5) { row = 0.0; k = hw < 0.45 ? 8.0 : (lit > 0.5 ? 9.0 : 10.0); }
      t = tileAt(k, row, vec2(fu, fv));
      cell = vec2(bi, fi + 1.0);
    }
    ao = 0.62 + 0.38 * smoothstep(0.0, 4.0, v);
  }
  float alive = 1.0 - step(1.0 - dmg * 0.9, h21(cell + 5.3 + vSeed));
  float em = t.a;
  diffuseColor.rgb *= mix(t.rgb, t.rgb * 0.12, em * (1.0 - alive * 0.0)) * ao;
  if (em > 0.5) diffuseColor.rgb *= 1.0 - alive;
  totalEmissiveRadiance += t.rgb * em * alive;
  // scorch with damage
  float burn = step(1.0 - dmg * 0.75, h21(floor(vec2(u, v) / 2.0) * 0.5 + 3.7 + vSeed));
  diffuseColor.rgb *= 1.0 - burn * 0.75;
  totalEmissiveRadiance *= 1.0 - burn;
  totalEmissiveRadiance += vec3(1.0, 0.72, 0.5) * vBld.w * 0.35;
  diffuseColor.rgb += vec3(0.22, 0.16, 0.1) * vBld.w;
}`);
  };
  mat.customProgramCacheKey = () => 'kaiju-building-ps1-v3';
  return mat;
}

// ---------------------------------------------------------------- ground
// Procedural wet asphalt, Japanese road markings (止まれ from the atlas), sidewalks with
// tactile paving, lot concrete, puddles and sodium lamp pools. Pattern coordinates are
// snapped to the atlas texel size so the ground reads as a pixel texture.
export function makeGroundMaterial(atlas, uniforms) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  // the ground is one huge quad: snapping its far corners would make the whole road swim
  mat.defines = { PS1_NO_SNAP: '' };
  const [su0, sv0, su1, sv1] = rectUV(...PR.stop);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uAtlas = { value: atlas };
    sh.uniforms.uGrid = uniforms.uGrid;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWP;
uniform vec4 uGrid;
${GL_TILE}
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
bool ave(float k, float o) { return mod(k - o, 3.0) < 0.5; }
float lampPool(float f, float wk, float along) { // poles at +side of each line, arm toward the road
  float dx = f - (wk - 1.9);
  float a1 = along - ${POLE_A[0]}.0, a2 = along - ${POLE_A[1]}.0;
  return exp(-(dx * dx + a1 * a1) / 7.0) + exp(-(dx * dx + a2 * a2) / 7.0);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec2 wp = (floor(vWP.xz * 5.3333) + 0.5) / 5.3333;
float B = ${BLOCK.toFixed(1)};
float ix = floor(wp.x / B + 0.5), iz = floor(wp.y / B + 0.5);
float fx = wp.x - ix * B, fz = wp.y - iz * B;
float ax = abs(fx), az = abs(fz);
bool avX = ave(ix, uGrid.x), avZ = ave(iz, uGrid.y);
float rhx = avX ? ${AVE_RH} : ${STR_RH}, wkx = avX ? ${AVE_WK} : ${STR_WK};
float rhz = avZ ? ${AVE_RH} : ${STR_RH}, wkz = avZ ? ${AVE_WK} : ${STR_WK};
float n1 = h21(floor(wp * 2.0)), n2 = vn(wp * 0.45);
vec3 col; vec3 emi = vec3(0.0);
bool rx = ax < rhx, rz = az < rhz;
vec3 PAINT = vec3(0.34, 0.34, 0.36), PAINTY = vec3(0.42, 0.26, 0.06);
float wet = 0.0;
if (rx || rz) {
  col = vec3(0.045, 0.042, 0.058) * (0.9 + 0.2 * n1);
  wet = smoothstep(0.62, 0.7, n2);
  if (rx && !rz) {
    // road along z
    if (az > rhz + 0.6 && az < rhz + 3.4 && ax < rhx - 0.35 && fract(fx / 0.9) < 0.5) col = PAINT;            // crosswalk
    else if (az > rhz + 3.8 && az < rhz + 4.2 && fx * fz < 0.0 && ax > 0.2 && ax < rhx - 0.3) col = PAINT;    // stop line
    else if (az > rhz + 4.2) {
      if (avX) {
        if (ax < 0.16 && ax > 0.04) col = PAINTY;                                                              // double centre line
        if (abs(ax - 2.6) < 0.07 && fract(wp.y / 6.0) < 0.5) col = PAINT;                                    // lane dashes
      } else if (ax < 0.07 && fract(wp.y / 5.0) < 0.55) col = PAINT;                                          // dashed centre
      if (abs(ax - (rhx - 0.35)) < 0.06) col = PAINT;                                                          // edge lines
      if (!avX && fx < -0.4 && fx > -rhx + 0.6 && fz > rhz + 4.6 && fz < rhz + 9.6) {                          // 止まれ
        vec2 st = vec2((fx + rhx - 0.6) / (rhx - 1.0), 1.0 - (fz - rhz - 4.6) / 5.0);
        vec4 tx = texture2D(uAtlas, vec2(mix(${su0.toFixed(5)}, ${su1.toFixed(5)}, st.x), mix(${sv0.toFixed(5)}, ${sv1.toFixed(5)}, 1.0 - st.y)));
        if (tx.r > 0.3) col = PAINT;
      }
    }
  } else if (rz && !rx) {
    if (ax > rhx + 0.6 && ax < rhx + 3.4 && az < rhz - 0.35 && fract(fz / 0.9) < 0.5) col = PAINT;
    else if (ax > rhx + 3.8 && ax < rhx + 4.2 && fx * fz > 0.0 && az > 0.2 && az < rhz - 0.3) col = PAINT;
    else if (ax > rhx + 4.2) {
      if (avZ) {
        if (az < 0.16 && az > 0.04) col = PAINTY;
        if (abs(az - 2.6) < 0.07 && fract(wp.x / 6.0) < 0.5) col = PAINT;
      } else if (az < 0.07 && fract(wp.x / 5.0) < 0.55) col = PAINT;
      if (abs(az - (rhz - 0.35)) < 0.06) col = PAINT;
    }
  } else {
    // intersection: a manhole and the odd painted diamond
    vec2 mh = vec2(fx - 1.5, fz + 1.2);
    if (dot(mh, mh) < 0.2) col = vec3(0.09, 0.085, 0.1);
  }
  col *= 1.0 - wet * 0.45;
} else if (ax < wkx || az < wkz) {
  // sidewalk: square pavers, bright curb, yellow tactile strip
  col = vec3(0.11, 0.105, 0.125) * (0.92 + 0.16 * n1);
  vec2 tj = fract(wp / 0.75);
  if (tj.x < 0.13 || tj.y < 0.13) col *= 0.8;
  float cx = ax - rhx, cz = az - rhz;
  bool onX = ax < wkx && !(az < wkz && cz < cx);
  float cd = onX ? cx : cz;
  if (cd < 0.3) col = vec3(0.2, 0.2, 0.22);
  else if (abs(cd - 1.05) < 0.17) col = vec3(0.3, 0.25, 0.08);
  wet = smoothstep(0.72, 0.78, n2) * 0.6;
  col *= 1.0 - wet * 0.35;
} else {
  // lot / alley ground
  col = vec3(0.065, 0.06, 0.075) * (0.85 + 0.3 * n1);
  if (fract(wp.x / 3.0) < 0.06 || fract(wp.y / 3.0) < 0.06) col *= 0.75;
  wet = smoothstep(0.66, 0.74, n2) * 0.7;
  col *= 1.0 - wet * 0.4;
}
// sodium lamps on the utility poles
float lp = lampPool(fx, wkx, mod(wp.y, B)) + lampPool(fz, wkz, mod(wp.x, B));
emi += vec3(1.0, 0.55, 0.2) * lp * (0.12 + wet * 0.2);
emi += vec3(0.012, 0.014, 0.024) * wet * n1;
diffuseColor.rgb = col;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += emi;');
  };
  mat.customProgramCacheKey = () => 'kaiju-ground-ps1-v2';
  return mat;
}

// ---------------------------------------------------------------- props (atlas Lambert)
// Self-lit where the atlas alpha says so. uvOff: per-instance atlas offset (aOff, in uv units)
// for variants that share a geometry (cars, vending machines, lanterns).
export function makePropMaterial(atlas, uvOff = false) {
  const mat = new THREE.MeshLambertMaterial({ map: atlas, flatShading: true });
  mat.onBeforeCompile = (sh) => {
    if (uvOff) sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aOff;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv += aOff;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec4 tx = texture2D(map, vMapUv); totalEmissiveRadiance += tx.rgb * tx.a; diffuseColor.rgb *= 1.0 - tx.a * 0.9; }`);
  };
  mat.customProgramCacheKey = () => 'kaiju-prop-v1' + (uvOff ? 'o' : '');
  return mat;
}

// ---------------------------------------------------------------- signs (unlit, flicker)
// aRect = atlas rect (u0, vTop, u1, vBottom); aFx = (seed, mode) mode 0 steady, 1 buzzing,
// 2 blinking beacon, 3 dead (falling building). uv < 0 marks the dark edges of the sign box.
export function makeSignMaterial(atlas, uniforms) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uAtlas = { value: atlas };
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRect; attribute vec2 aFx;\nvarying vec2 vS; varying vec4 vRect; varying vec2 vFx;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = uv; vRect = aRect; vFx = aFx;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uAtlas; uniform float uTime;
varying vec2 vS; varying vec4 vRect; varying vec2 vFx;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 tx = vec3(0.06, 0.055, 0.07);
  if (vS.x > -0.5) {
    vec2 uv = vec2(mix(vRect.x, vRect.z, vS.x), mix(vRect.w, vRect.y, vS.y));
    tx = texture2D(uAtlas, uv).rgb;
  }
  float f = 1.0, m = vFx.y, sd = vFx.x;
  if (m > 2.5) f = 0.22;
  else if (m > 1.5) f = fract(uTime * 0.9 + sd) < 0.45 ? 1.0 : 0.12;
  else if (m > 0.5) {
    float tq = floor(uTime * 14.0 + sd * 50.0);
    f = fract(sin(tq * 12.9898 + sd * 78.233) * 43758.5453) < 0.22 ? 0.18 : 1.0;
    f *= fract(uTime * 0.11 + sd) < 0.12 ? 0.15 : 1.0;
  }
  diffuseColor.rgb *= tx * f;
}`);
  };
  mat.customProgramCacheKey = () => 'kaiju-sign-v1';
  return mat;
}

export function makeGlowMaterial() {
  return new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
}

// ---------------------------------------------------------------- geometry helpers
const FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
// faces: string swatch name for all, or { px: rect|swatch, ..., rest: swatch } with rect = [x,y,w,h] atlas px
export function bx(w, h, d, x = 0, y = 0, z = 0, faces = 'grey') {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(x, y + h / 2, z);
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) {
    const spec = typeof faces === 'string' ? faces : (faces[FACES[f]] ?? faces.rest ?? 'grey');
    for (let k = 0; k < 6; k++) {
      const i = f * 6 + k;
      if (typeof spec === 'string') { const s = sw(spec); uv.setXY(i, s[0], s[1]); }
      else { const [rx, ry, rw, rh] = spec; uv.setXY(i, (rx + uv.getX(i) * rw) / AT, (ry + (1 - uv.getY(i)) * rh) / AT); }
    }
  }
  return g;
}
export function cyl(rt, rb, h, seg, x = 0, y = 0, z = 0, side = 'grey', cap = null) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg).toNonIndexed();
  g.translate(x, y + h / 2, z);
  const uv = g.attributes.uv;
  for (const gr of g.groups) {
    const spec = gr.materialIndex === 0 ? side : (cap ?? side);
    for (let i = gr.start; i < gr.start + gr.count; i++) {
      if (typeof spec === 'string') { const s = sw(spec); uv.setXY(i, s[0], s[1]); }
      else { const [rx, ry, rw, rh] = spec; uv.setXY(i, (rx + uv.getX(i) * rw) / AT, (ry + (1 - uv.getY(i)) * rh) / AT); }
    }
  }
  return g;
}
export function paint(g, swName) { // whole geometry -> one swatch
  g = g.index ? g.toNonIndexed() : g;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const s = sw(swName), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, s[0], s[1]);
  return g;
}
export function M(list) {
  return mergeGeometries(list.map((g) => {
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.clearGroups();
    return g;
  }), false);
}
function plainBox(w, h, d, x = 0, y = 0, z = 0) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); return g; }
function plainM(list) {
  return mergeGeometries(list.map((g) => {
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.clearGroups(); return g;
  }), false);
}

// ---------------------------------------------------------------- building geometries
// unit footprint [-0.5,0.5], base y=0, height 1 (scaled per instance)
export function buildingGeometries() {
  // gable roof prism over a 0.62 box (house), with eaves
  const prism = (() => {
    const s = new THREE.Shape(); s.moveTo(-0.56, 0); s.lineTo(0.56, 0); s.lineTo(0, 0.38); s.lineTo(-0.56, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.06, bevelEnabled: false });
    g.translate(0, 0.62, -0.53); g.rotateY(Math.PI / 2); // ridge along x
    return g;
  })();
  // spherical LPG tank on legs (8 x 6 segments)
  const tank = (() => {
    const sp = new THREE.SphereGeometry(0.5, 8, 6); sp.translate(0, 0.56, 0);
    const legs = [];
    for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) legs.push(plainBox(0.07, 0.4, 0.07, x, 0, z));
    return plainM([sp, ...legs]);
  })();
  return {
    block: plainBox(1, 1, 1),
    tower: plainM([plainBox(1, 0.84, 1), plainBox(0.72, 0.16, 0.72, 0, 0.84, 0)]),
    house: plainM([plainBox(1, 0.62, 1), prism]),
    tank,
  };
}
// viaduct: one block-long segment along x (absolute metres), deck underside at TRAIN_Y
export function viaductGeometry() {
  const L = BLOCK, y = TRAIN_Y;
  const parts = [plainBox(L, 1.3, 7.6, 0, y, 0), plainBox(L, 0.9, 0.35, 0, y + 1.3, 3.6), plainBox(L, 0.9, 0.35, 0, y + 1.3, -3.6)];
  for (const px of [-L / 4, L / 4]) { parts.push(plainBox(1.4, y, 1.6, px, 0, 0)); parts.push(plainBox(1.9, 0.9, 6.4, px, y - 0.9, 0)); }
  // catenary masts
  for (const px of [-L / 2 + 1, 0]) { parts.push(plainBox(0.25, 4.2, 0.25, px, y + 1.3, 3.3)); parts.push(plainBox(0.2, 0.2, 7, px, y + 5.3, 0)); }
  return plainM(parts);
}
// pedestrian bridge across a road along z (bridge runs along x), built for an avenue, scaled in x
export const BRIDGE_SPAN = 2 * (AVE_WK - 0.9);
export function pedBridgeGeometry() {
  const S = BRIDGE_SPAN, Hd = 5.6, parts = [];
  parts.push(plainBox(S + 1.6, 0.45, 2.4, 0, Hd, 0));                 // deck
  parts.push(plainBox(S + 1.6, 1.1, 0.12, 0, Hd + 0.45, 1.15));        // railings
  parts.push(plainBox(S + 1.6, 1.1, 0.12, 0, Hd + 0.45, -1.15));
  for (const sx of [-1, 1]) {
    const x = sx * S / 2;
    // stairs descend along -z from the deck to the sidewalk: a sloped slab
    const st = plainBox(1.5, 0.35, 9.5, 0, 0, 0);
    st.rotateX(-Math.atan2(Hd, 9.0)); st.translate(x, Hd / 2 - 0.1, -1.2 - 4.4);
    parts.push(st);
    parts.push(plainBox(0.3, Hd, 0.3, x - 0.5 * sx, 0, 0.9));
    parts.push(plainBox(0.3, Hd, 0.3, x - 0.5 * sx, 0, -0.9));
  }
  return plainM(parts);
}

// ---------------------------------------------------------------- props
const RUB = [5 * 16 + 0, 6 * 16, 16, 16];
export function rubbleGeometry() {
  const r = rnd(4242), parts = [];
  for (let i = 0; i < 11; i++) {
    const w = 0.18 + r() * 0.34, h = 0.25 + r() * 0.75, d = 0.18 + r() * 0.34;
    const tile = r() < 0.3 ? [16 * 6, 6 * 16, 16, 16] : r() < 0.6 ? [16 * 5, 6 * 16, 16, 16] : [16 * (r() * 4 | 0), 16 * (r() < 0.5 ? 1 : 0), 16, 16];
    const g = bx(w, h, d, 0, -h / 2, 0, { rest: tile, py: RUB });
    g.rotateY(r() * 3); g.rotateX((r() - 0.5) * 0.9); g.rotateZ((r() - 0.5) * 0.9);
    g.translate((r() - 0.5) * 0.75, h * 0.32, (r() - 0.5) * 0.75);
    parts.push(g);
  }
  parts.push(bx(1, 0.22, 1, 0, 0, 0, { rest: RUB }));
  return M(parts);
}
function rnd(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// rooftop clutter: stair penthouse, water tank on a frame, two AC units (about 6 x 5 m)
export function roofKitGeometry() {
  const door = [16 * 2, 16 * 3, 16, 16];
  return M([
    bx(2.8, 2.6, 2.4, -1.4, 0, -0.8, { rest: 'concreteD', pz: door, py: 'concrete' }),
    bx(3.0, 0.2, 2.6, -1.4, 2.6, -0.8, 'concrete'),
    ...[[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([x, z]) => bx(0.12, 1.3, 0.12, 1.6 + x, 0, -1 + z, 'steelD')),
    bx(1.4, 0.12, 1.4, 1.6, 1.3, -1, 'steelD'),
    cyl(0.75, 0.75, 1.7, 8, 1.6, 1.42, -1, 'tankWhite', 'steel'),
    bx(1.0, 0.75, 0.55, 0.9, 0, 1.6, { rest: 'acWhite', pz: 'acGrill' }),
    bx(1.0, 0.75, 0.55, 2.1, 0, 1.6, { rest: 'acWhite', pz: 'acGrill' }),
  ]);
}
// billboard frame (behind a sign 1 unit wide in x; scaled in x by the sign width)
export function billboardFrameGeometry() {
  return M([
    ...[-0.4, 0, 0.4].map((x) => bx(0.04, 1.6, 0.2, x, 0, -0.35, 'bbFrame')),
    ...[-0.4, 0.4].map((x) => bx(0.03, 5.6, 0.12, x, 0, -0.55, 'bbFrame')),
    bx(1.04, 0.1, 0.7, 0, 1.5, 0.1, 'bbFrame'),
  ]);
}
// concrete utility pole (local: street along z, road at -x), crossarm, transformer, lamp
export function poleGeometry() {
  return M([
    cyl(0.14, 0.19, 8.8, 6, 0, 0, 0, 'pole'),
    bx(2.0, 0.14, 0.14, 0, 8.0, 0, 'poleDark'),
    bx(1.4, 0.12, 0.12, 0, 7.2, 0, 'poleDark'),
    cyl(0.28, 0.28, 0.9, 6, 0.38, 6.1, 0, 'transformer', 'steelD'),
    bx(1.5, 0.08, 0.08, -0.75, 5.4, 0, 'poleDark'),
    bx(0.55, 0.14, 0.26, -1.45, 5.28, 0, { rest: 'poleDark', ny: 'lampOn' }),
    bx(0.04, 0.7, 0.32, -0.2, 2.0, 0, 'tankBlue'),
    bx(0.36, 0.06, 0.06, 0, 3.0, 0, 'poleDark'),
  ]);
}
// three sagging wires from x=0 to x=1 (scaled by the span), at the crossarm heights
export function wireGeometry() {
  const pos = [], nrm = [], uvs = [], s = sw('wire');
  const quad = (a, b, c, d, n) => { for (const p of [a, b, c, a, c, d]) { pos.push(...p); nrm.push(...n); uvs.push(s[0], s[1]); } };
  const SEG = 6;
  for (const [z, y0, sag] of [[-0.9, 8.1, 0.7], [0.9, 8.1, 0.7], [0.55, 7.3, 0.9], [-0.55, 7.3, 0.55]]) {
    for (let k = 0; k < SEG; k++) {
      const t0 = k / SEG, t1 = (k + 1) / SEG;
      const ya = y0 - sag * 4 * t0 * (1 - t0), yb = y0 - sag * 4 * t1 * (1 - t1);
      const w = 0.06;
      quad([t0, ya, z - w], [t1, yb, z - w], [t1, yb, z + w], [t0, ya, z + w], [0, 1, 0]);
      quad([t0, ya - w, z], [t1, yb - w, z], [t1, yb + w, z], [t0, ya + w, z], [0, 0, 1]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}
// vending machine, front faces +z (variant via aOff)
export function vendingGeometry() {
  const [x, y, w, h] = PR.vending;
  return M([bx(1.0, 1.85, 0.75, 0, 0, 0, { rest: [x + 1, y + 20, 2, 2], pz: [x, y, 16, 32], py: [x + 1, y + 26, 2, 2] })]);
}
// paper lantern (chochin) hanging from a short bracket
export function lanternGeometry() {
  const [x, y] = PR.lantern;
  return M([
    cyl(0.32, 0.32, 0.75, 8, 0, 0, 0, [x, y, 16, 16], 'black'),
    cyl(0.22, 0.22, 0.1, 8, 0, 0.75, 0, 'black'),
    cyl(0.22, 0.22, 0.1, 8, 0, -0.08, 0, 'black'),
    bx(0.04, 0.45, 0.04, 0, 0.85, 0, 'black'),
  ]);
}
export function treeGeometry() {
  const trunk = cyl(0.14, 0.22, 1.6, 5, 0, 0, 0, 'trunk');
  const c1 = paint((() => { const g = new THREE.IcosahedronGeometry(1.25, 0); g.scale(1, 0.9, 1); g.translate(0, 2.4, 0); return g; })(), 'leaf');
  const c2 = paint((() => { const g = new THREE.IcosahedronGeometry(0.85, 0); g.translate(0.4, 3.3, 0.15); return g; })(), 'leafL');
  const c3 = paint((() => { const g = new THREE.IcosahedronGeometry(0.75, 0); g.translate(-0.55, 2.0, -0.3); return g; })(), 'leafD');
  return M([trunk, c1, c2, c3]);
}
// small neighbourhood shrine: torii facing +z, stone path, hokora, stone lanterns, offering box
export function shrineGeometry() {
  const P = [];
  for (const x of [-1.7, 1.7]) P.push(cyl(0.2, 0.24, 4.3, 6, x, 0, 4.5, 'vermilion'));
  P.push(bx(5.0, 0.32, 0.5, 0, 4.25, 4.5, 'vermilion'));
  P.push(bx(5.4, 0.16, 0.6, 0, 4.57, 4.5, 'black'));
  P.push(bx(4.0, 0.24, 0.3, 0, 3.45, 4.5, 'vermilion'));
  P.push(bx(0.3, 0.8, 0.32, 0, 3.69, 4.5, 'black'));
  P.push(bx(1.6, 0.08, 9.0, 0, 0, 1.0, 'stone'));
  P.push(bx(3.2, 0.7, 2.8, 0, 0, -3.6, 'stoneD'));
  P.push(bx(2.2, 1.6, 1.9, 0, 0.7, -3.6, { rest: 'wood', pz: [16 * 6, 16 * 2, 16, 16] }));
  const roof = (() => {
    const s = new THREE.Shape(); s.moveTo(-1.6, 0); s.lineTo(1.6, 0); s.lineTo(0, 1.0); s.lineTo(-1.6, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 2.8, bevelEnabled: false }); g.translate(0, 2.3, -5.0);
    return paint(g, 'dark');
  })();
  P.push(roof);
  for (const x of [-2.6, 2.6]) {
    P.push(bx(0.6, 0.5, 0.6, x, 0, 0.6, 'stone'));
    P.push(bx(0.25, 0.7, 0.25, x, 0.5, 0.6, 'stone'));
    P.push(bx(0.55, 0.45, 0.55, x, 1.2, 0.6, { rest: 'stoneD', pz: 'lampAmber' }));
    P.push(bx(0.8, 0.18, 0.8, x, 1.65, 0.6, 'stoneD'));
  }
  P.push(bx(1.2, 0.55, 0.6, 0, 0, -1.8, 'wood'));
  // white paper zigzags (shide) on the torii rope
  P.push(bx(3.2, 0.08, 0.08, 0, 3.15, 4.5, 'paperWhite'));
  for (const x of [-1, 0, 1]) P.push(bx(0.16, 0.45, 0.04, x, 2.7, 4.5, 'paperWhite'));
  return M(P);
}
export function slabGeometry() { return M([bx(1, 0.1, 1, 0, 0, 0, 'white')]); }

// cars: geometry front faces +x; aOff picks the car cell (variants)
const C = PR.car;
export function sedanGeometry() {
  const [x, y] = C;
  const side = [x, y + 4, 24, 4], win = [x + 3, y + 1, 18, 3];
  return M([
    bx(3.8, 0.66, 1.6, 0, 0.3, 0, { px: [x + 24, y + 4, 8, 4], nx: [x + 24, y + 12, 8, 4], pz: side, nz: side, py: [x, y + 8, 24, 8], ny: 'black' }),
    bx(2.1, 0.58, 1.42, -0.25, 0.96, 0, { px: [x + 25, y + 1, 6, 2], nx: [x + 25, y + 9, 6, 2], pz: win, nz: win, py: [x + 6, y + 9, 12, 6] }),
    bx(0.28, 0.16, 0.5, -0.25, 1.54, 0, { rest: [x + 11, y + 10, 3, 4] }),
    ...[[1.2, 0.8], [-1.2, 0.8], [1.2, -0.8], [-1.2, -0.8]].map(([a, b]) => bx(0.62, 0.55, 0.2, a, 0, b, 'rubber')),
  ]);
}
export function vanGeometry() {
  const [x, y] = C;
  return M([
    bx(3.4, 1.55, 1.5, 0, 0.3, 0, { px: [x + 24, y, 8, 8], nx: [x + 24, y + 8, 8, 8], pz: [x, y, 24, 8], nz: [x, y, 24, 8], py: [x, y + 8, 24, 8], ny: 'black' }),
    ...[[1.05, 0.7], [-1.05, 0.7], [1.05, -0.7], [-1.05, -0.7]].map(([a, b]) => bx(0.58, 0.52, 0.2, a, 0, b, 'rubber')),
  ]);
}
// headlight cones on the road (additive, vertex colours)
export function carBeamGeometry() {
  const beam = new THREE.PlaneGeometry(4.2, 2.0, 2, 2); beam.rotateX(-Math.PI / 2); beam.translate(3.4, 0.05, 0);
  beam.deleteAttribute('uv');
  const bn = beam.toNonIndexed(), pos = bn.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.max(0, 1 - (pos.getX(i) - 1.3) / 4.2) * (Math.abs(pos.getZ(i)) > 0.5 ? 0 : 1);
    col[i * 3] = 0.09 * k; col[i * 3 + 1] = 0.08 * k; col[i * 3 + 2] = 0.05 * k;
  }
  bn.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return bn;
}
export function trainCarGeometry() {
  const [x, y, w, h] = PR.train, [ex, ey] = PR.trainEnd;
  return M([
    bx(18, 3.1, 2.9, 0, 0.35, 0, { pz: [x, y, w, h], nz: [x, y, w, h], px: [ex, ey, 16, 16], nx: [ex, ey, 16, 16], py: 'steel', ny: 'black' }),
    bx(17, 0.35, 2.2, 0, 0, 0, 'black'),
    bx(2.0, 0.6, 0.2, 2, 3.45, 0, 'steelD'),
  ]);
}
// generic sign box: big faces (±z) get uv 0..1, edges get uv -1 (dark frame)
export function signGeometry() {
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) for (let k = 0; k < 6; k++) {
    const i = f * 6 + k;
    if (f < 4) uv.setXY(i, -1, -1);
    else if (f === 5) uv.setXY(i, 1 - uv.getX(i), uv.getY(i)); // back face reads the right way round too
  }
  return g;
}
// additive glow quad on the ground: from z=0 (bright) to z=1 (gone), x in [-0.5, 0.5]
export function glowGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, 1, 4); g.rotateX(-Math.PI / 2); g.translate(0, 0.06, 0.5);
  g.deleteAttribute('uv');
  const n = g.toNonIndexed(), p = n.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = Math.pow(Math.max(0, 1 - p.getZ(i)), 1.6) * (1 - Math.abs(p.getX(i)) * 0.8); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; }
  n.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return n;
}

// ---------------------------------------------------------------- water (harbour basins, canals)
// Unit quad on the XZ plane, scaled per instance to a water rectangle. Unlit night water:
// stepped ripple bands, neon reflection streaks running toward the camera, a foam line at the quay.
export function waterGeometry() { const g = new THREE.PlaneGeometry(1, 1, 2, 2); g.rotateX(-Math.PI / 2); return g; }
export function makeWaterMaterial(uniforms) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec4 vQ;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 wq = modelMatrix * instanceMatrix * vec4(position, 1.0); vWP = wq.xyz;
vQ = vec4(position.xz + 0.5, length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime; varying vec3 vWP; varying vec4 vQ;
float wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 p = (floor(vWP.xz * 4.0) + 0.5) / 4.0;            // 25 cm texels
  float t = floor(uTime * 6.0) / 6.0;                     // stepped animation
  vec3 col = vec3(0.025, 0.06, 0.1);
  float band = sin(p.y * 1.7 + sin(p.x * 0.31 + t * 0.9) * 1.6 + t * 1.3);
  col += vec3(0.02, 0.05, 0.07) * step(0.55, band);
  col -= vec3(0.012, 0.02, 0.03) * step(band, -0.7);
  // neon reflections: columns of colour broken by the ripples
  float cx = floor(p.x / 2.0), hc = wh(vec2(cx, floor(vWP.z / 40.0)));
  float streak = step(0.72, hc) * step(0.25, fract(p.y * 0.7 + band * 0.25 + hc * 7.0)) * step(abs(fract(p.x / 2.0) - 0.5), 0.18 + 0.1 * band);
  vec3 neon = hc > 0.9 ? vec3(1.0, 0.18, 0.53) : hc > 0.82 ? vec3(0.18, 0.9, 1.0) : vec3(1.0, 0.68, 0.26);
  col += neon * streak * 0.32;
  // sparkle
  col += vec3(0.35, 0.45, 0.5) * step(0.985, wh(p * 3.1 + t));
  // foam along the quay
  vec2 m = min(vQ.xy, 1.0 - vQ.xy) * vQ.zw;
  float e = min(m.x, m.y);
  col = mix(col, vec3(0.32, 0.4, 0.46), step(e, 0.35 + 0.2 * step(0.5, wh(p + t))) * 0.7);
  diffuseColor.rgb = col;
}`);
  };
  mat.customProgramCacheKey = () => 'kaiju-water-v1';
  return mat;
}
// quay wall / pier plank / bollard: plain unit box painted white (tinted per instance)
export function unitBoxGeometry() { return M([bx(1, 1, 1, 0, 0, 0, 'white')]); }
// small moored boat, bow toward +x (about 7 x 2.6 m); tinted per instance
export function boatGeometry() {
  const hullS = new THREE.Shape();
  hullS.moveTo(-3.4, -1.25); hullS.lineTo(2.2, -1.25); hullS.lineTo(3.6, 0); hullS.lineTo(2.2, 1.25); hullS.lineTo(-3.4, 1.25); hullS.lineTo(-3.4, -1.25);
  const hull = new THREE.ExtrudeGeometry(hullS, { depth: 1.1, bevelEnabled: false });
  hull.rotateX(-Math.PI / 2); hull.translate(0, -0.2, 0);
  return M([
    paint(hull, 'hull'),
    bx(6.4, 0.25, 2.3, -0.3, 0.85, 0, 'boatWhite'),
    bx(2.4, 1.5, 1.8, -1.2, 1.1, 0, { rest: 'boatWhite', px: 'glass', pz: [288, 448, 16, 16], nz: [288, 448, 16, 16] }),
    bx(2.6, 0.18, 2.0, -1.2, 2.6, 0, 'boatRed'),
    bx(0.12, 1.6, 0.12, -1.8, 2.75, 0, 'steelD'),
    bx(0.3, 0.3, 0.3, -1.8, 4.3, 0, 'emRed'),
    bx(0.25, 0.25, 0.25, 3.0, 1.1, 0, 'emWhite'),
  ]);
}
