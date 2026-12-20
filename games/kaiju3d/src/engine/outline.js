// Hostile outlines: an inverted hull drawn around every instanced enemy so the army
// reads at a glance against civilian traffic and the city (red = enemy, gold = elite,
// which drops a supply crate). One extra instanced draw per enemy type. The hull is the
// unit's own geometry, welded and pushed out along smoothed normals, back faces only,
// unlit, so it only shows as a rim around the silhouette.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const ENEMY_OUTLINE = 0xff2a1a;
export const ELITE_OUTLINE = 0xffd400;
const WIDTH = 0.16; // object units (units are scaled ~1-2), about one low-res pixel on screen

let mat = null;
function outlineMaterial() {
  if (mat) return mat;
  mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, fog: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${WIDTH.toFixed(3)};`);
  };
  mat.customProgramCacheKey = () => 'enemy-outline';
  return mat;
}

const cache = new WeakMap();
function hullGeometry(geos) {
  const key = geos[0];
  if (cache.has(key)) return cache.get(key);
  const clean = geos.map((g) => {
    const c = new THREE.BufferGeometry();
    c.setAttribute('position', g.getAttribute('position').clone());
    if (g.index) c.setIndex(g.index.clone());
    return c;
  });
  let geo = clean.length > 1 ? mergeGeometries(clean.map((c) => (c.index ? c.toNonIndexed() : c))) : clean[0];
  geo = mergeVertices(geo, 1e-3); // weld so pushed faces stay closed
  geo.computeVertexNormals();
  cache.set(key, geo);
  return geo;
}

// one extra InstancedModel part for a unit's parts list
export function enemyOutlinePart(parts) {
  const geos = parts.map((p) => p.geo).filter(Boolean);
  const first = parts[0] || {};
  return { geo: hullGeometry(geos), material: outlineMaterial(), color: ENEMY_OUTLINE, pos: first.pos, rot: first.rot, scale: first.scale, outline: true };
}
