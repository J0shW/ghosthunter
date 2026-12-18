// Shared helpers for procedural character models. OWNER: characters agent.
// Models face +X, Y up, root at ground level. A model is built from Groups
// (pivots) and low-poly meshes; finish() wraps it with the behaviour every
// character shares: hit flash, i-frame blink, flinch, breathing, death collapse,
// a blob shadow and scaling with the size stat.

import * as THREE from 'three';
import { damp, clamp } from '../../../core/math.js';

export function makeMats() {
  const list = [];
  const mk = (color, emissive = 0x000000, opts = {}) => {
    const m = new THREE.MeshLambertMaterial({ color, emissive, flatShading: true, ...opts });
    m.userData.baseEmissive = new THREE.Color(emissive);
    list.push(m);
    return m;
  };
  mk.list = list;
  return mk;
}

// mesh(parent, geo, mat, [x,y,z], [rx,ry,rz], [sx,sy,sz])
export function mesh(parent, geo, mat, pos, rot, scl) {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  if (scl) { if (typeof scl === 'number') m.scale.setScalar(scl); else m.scale.set(scl[0], scl[1], scl[2]); }
  parent.add(m);
  return m;
}

export function pivot(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// geometry cache shared by all characters (one-time cost)
const GEO = new Map();
export function geo(key, make) {
  let g = GEO.get(key);
  if (!g) { g = make(); GEO.set(key, g); }
  return g;
}
export const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cyl = (rt, rb, h, s = 7) => geo(`c${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
// cylinder hanging down from its pivot (top at 0)
export const limb = (rt, rb, h, s = 7) => geo(`l${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s).translate(0, -h / 2, 0));
// cylinder lying along +X starting at 0 (tails, tentacles, necks)
export const seg = (rt, rb, h, s = 7) => geo(`s${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rb, rt, h, s).rotateZ(-Math.PI / 2).translate(h / 2, 0, 0));
export const cone = (r, h, s = 5) => geo(`k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s).translate(0, h / 2, 0));
export const sph = (r, w = 7, h = 5) => geo(`p${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
export const ico = (r, d = 0) => geo(`i${r},${d}`, () => new THREE.IcosahedronGeometry(r, d));
export const dode = (r) => geo(`d${r}`, () => new THREE.DodecahedronGeometry(r, 0));

const shadowGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false });

// root: the outer Group placed at the player position (yaw applied by player.js)
// body: inner Group that flinches/collapses; specific(c) animates the limbs.
// opts: { shadow: radius, hover: y offset of body, walkFreq, baseSpeed }
export function finish(root, body, mats, specific, opts = {}) {
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.scale.setScalar(opts.shadow || 2.5);
  shadow.position.y = 0.06;
  shadow.renderOrder = 1;
  root.add(shadow);
  const c = { t: 0, ph: 0, s: 0, atk: 0, spc: 0, flinch: 0, dt: 0, p: null, death: 0, hover: opts.hover || 0 };
  let lastP = null, deadT = 0, lastNow = 0, flashOn = -1;
  const white = new THREE.Color(1, 1, 1), tmp = new THREE.Color();
  const baseSpeed = opts.baseSpeed || 9;
  const freq = opts.walkFreq || 1.6;

  function setFlash(f) {
    const q = Math.round(f * 10) / 10;
    if (q === flashOn) return;
    flashOn = q;
    for (const m of mats.list) {
      if (!m.emissive) continue;
      tmp.copy(m.userData.baseEmissive).lerp(white, q * 0.85);
      m.emissive.copy(tmp);
    }
  }

  function animate(dt, p) {
    lastP = p;
    c.dt = dt; c.p = p; c.t += dt;
    const sp = p ? Math.hypot(p.vx, p.vz) : 0;
    c.s = damp(c.s, clamp(sp / baseSpeed, 0, 1.6), 10, dt);
    c.ph += dt * freq * Math.PI * 2 * (0.35 + c.s * 0.85) * (c.s > 0.05 ? 1 : 0.25);
    c.atk = damp(c.atk, p && p.attackT > 0 ? 1 : 0, 14, dt);
    c.spc = damp(c.spc, p && p.specialT > 0 ? 1 : 0, 12, dt);
    c.flinch = p ? p.hitFlash : 0;
    if (p && p.dead) {
      deadT += dt;
      const k = clamp(deadT / 1.3, 0, 1), e = 1 - Math.pow(1 - k, 3);
      c.death = e;
      body.rotation.z = -e * 1.35;
      body.rotation.x = e * 0.25;
      body.position.y = c.hover * (1 - e) - e * 0.8;
      for (const m of mats.list) if (m.emissive) m.emissive.copy(m.userData.baseEmissive).multiplyScalar(1 - e * 0.85);
      flashOn = -1;
      shadow.scale.setScalar((opts.shadow || 2.5) * (1 + e * 0.4));
      return;
    }
    deadT = 0; c.death = 0;
    // flinch: snap back away from the blow, then recover
    body.rotation.z = c.flinch * 0.22;
    body.rotation.x = 0;
    body.position.y = c.hover;
    setFlash(Math.max(c.flinch > 0.55 ? 1 : 0, p ? p.flashExtra || 0 : 0));
    specific(c);
    // hovering bodies: shadow shrinks with height
    const hy = body.position.y;
    shadow.scale.setScalar((opts.shadow || 2.5) * clamp(1.1 - hy * 0.04, 0.55, 1.1));
  }

  // keep the death collapse playing after the game loop stops updating the player
  const driver = new THREE.Mesh(geo('drv', () => new THREE.BoxGeometry(0.01, 0.01, 0.01)), shadowMat);
  driver.frustumCulled = false;
  driver.onBeforeRender = () => {
    const now = performance.now() / 1000;
    const dt = lastNow ? Math.min(0.05, now - lastNow) : 0;
    lastNow = now;
    if (lastP && lastP.dead) { animate(dt, lastP); lastP.deadTick?.(dt); }
  };
  root.add(driver);

  return { root, body, animate, mats: mats.list, c };
}

export const sin = Math.sin, cos = Math.cos;
