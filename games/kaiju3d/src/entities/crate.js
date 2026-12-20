// Supply crate in the world: a pixel-textured Japan Defense Corps crate that parachutes
// in, lands with a thump, then sits under a blinking beacon, a fading light beam and a
// bouncing marker arrow until the kaiju walks over it. Few at a time, so plain meshes.
import * as THREE from 'three';
import { G } from '../core/game.js';
import { canvas, drawSide, drawTop } from '../content/crateArt.js';

export const CRATE_FALL = 1.3; // seconds from appearing high up to landing
const DROP_H = 26;

let shared = null;
function tex(cv) { const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; }
function build() {
  if (shared) return shared;
  const side = tex(canvas(32, 22, (c) => drawSide(c, 0, 0, 32, 22)));
  const end = tex(canvas(22, 22, (c) => drawSide(c, 0, 0, 22, 22, { roundel: true })));
  const top = tex(canvas(32, 22, (c) => drawTop(c, 0, 0, 32, 22)));
  const lam = (map) => new THREE.MeshLambertMaterial({ map, emissive: 0x1a1a08 });
  const bodyMats = [lam(end), lam(end), lam(top), lam(side), lam(side), lam(side)];
  const bodyGeo = new THREE.BoxGeometry(3, 2.04, 2.04);
  // light beam: additive, fades out with height
  const grad = canvas(1, 32, (c) => { const g = c.createLinearGradient(0, 0, 0, 32); g.addColorStop(0, 'rgba(255,224,96,0)'); g.addColorStop(0.7, 'rgba(255,214,64,.55)'); g.addColorStop(1, 'rgba(255,240,160,.95)'); c.fillStyle = g; c.fillRect(0, 0, 1, 32); });
  const beamMat = new THREE.MeshBasicMaterial({ map: tex(grad), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const beamGeo = new THREE.CylinderGeometry(0.4, 0.7, 44, 8, 1, true); beamGeo.translate(0, 22 + 6.5, 0); // starts above the crate so it never hides it
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3020 });
  const beaconGeo = new THREE.BoxGeometry(0.34, 0.34, 0.34);
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0xff4a20 });
  const arrowGeo = new THREE.ConeGeometry(0.7, 1.2, 4); arrowGeo.rotateX(Math.PI); // points down
  // parachute: low-poly dome with red / white panels
  const chuteGeo = new THREE.SphereGeometry(2.8, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
  const pos = chuteGeo.getAttribute('position'), col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const seg = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 8) % 2;
    const c = seg ? [0.95, 0.92, 0.84] : [0.85, 0.16, 0.12];
    for (let k = 0; k < 3; k++) col.set(c, (i + k) * 3);
  }
  chuteGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  chuteGeo.computeVertexNormals();
  const chuteMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, emissive: 0x202020 });
  const lineGeo = new THREE.BufferGeometry();
  const L = [];
  for (const [ax, az] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) L.push(ax * 2.4, 3.2, az * 2.4 * 0.9, ax * 1.3, 0.2, az * 0.9);
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(L, 3));
  const lineMat = new THREE.LineBasicMaterial({ color: 0xe8e4d0 });
  shared = { bodyMats, bodyGeo, beamMat, beamGeo, beaconMat, beaconGeo, arrowMat, arrowGeo, chuteGeo, chuteMat, lineGeo, lineMat };
  return shared;
}

export function spawnCrate(x, z) {
  const S = build();
  const g = new THREE.Group();
  const body = new THREE.Mesh(S.bodyGeo, S.bodyMats); body.position.y = 1.02; g.add(body);
  const beacon = new THREE.Mesh(S.beaconGeo, S.beaconMat); beacon.position.set(0.9, 2.2, 0.6); g.add(beacon);
  const beam = new THREE.Mesh(S.beamGeo, S.beamMat); beam.visible = false; g.add(beam);
  const arrow = new THREE.Mesh(S.arrowGeo, S.arrowMat); arrow.visible = false; g.add(arrow);
  const chute = new THREE.Group();
  chute.add(new THREE.Mesh(S.chuteGeo, S.chuteMat)).position.y = 3.2;
  chute.add(new THREE.LineSegments(S.lineGeo, S.lineMat));
  chute.position.y = 2.04;
  g.add(chute);
  g.position.set(x, DROP_H, z);
  g.rotation.y = (Math.random() - 0.5) * 0.6;
  g.scale.setScalar(1.3);
  G.scene.add(g);
  return { g, body, beacon, beam, arrow, chute, landed: false, t: 0 };
}

const step = (v, n) => Math.floor(v * n) / n; // PS1-ish stepped motion

export function updateCrate(v, x, z, dt) {
  v.t += dt;
  const t = v.t;
  if (t < CRATE_FALL) {
    const k = t / CRATE_FALL;
    v.g.position.set(x, DROP_H * (1 - k * k * 0.25 - k * 0.75), z); // eases in, then drops
    v.g.rotation.z = Math.sin(t * 5) * 0.12 * (1 - k);
    v.beacon.visible = step(t, 4) % 0.5 < 0.25;
  } else {
    if (!v.landed) {
      v.landed = true; v.g.rotation.z = 0;
      G.fx?.ring?.(x, z, 6, 0xd8c898, 0.5);
      G.fx?.ring?.(x, z, 10, 0xffd040, 0.8);
      G.cam?.shake?.(0.25);
      G.audio?.sfx?.('crumble');
      v.beam.visible = v.arrow.visible = true;
    }
    const s = t - CRATE_FALL;
    // squash on landing
    const sq = s < 0.3 ? 1 - Math.sin(step(s / 0.3, 4) * Math.PI) * 0.25 : 1;
    v.body.scale.set(1 + (1 - sq) * 0.6, sq, 1 + (1 - sq) * 0.6); v.body.position.y = 1.02 * sq;
    v.g.position.set(x, 0, z);
    // the parachute drifts down and folds over
    if (v.chute.visible) {
      const c = Math.min(1, s / 0.8);
      v.chute.position.set(c * 2.4, 2.04 - c * 1.9, 0);
      v.chute.rotation.z = -c * 1.3;
      v.chute.scale.set(1, 1 - c * 0.85, 1);
      if (c >= 1) v.chute.visible = false;
    }
    v.beacon.visible = step(s, 3) % (2 / 3) < 1 / 3;
    v.beam.material.opacity = 0.75 + 0.25 * (step(s, 6) % 0.5 < 0.25 ? 1 : 0);
    v.arrow.position.y = 3.6 + Math.abs(Math.sin(step(s, 8) * 3.2)) * 0.9;
    v.arrow.rotation.y = step(s, 8) * 1.6;
  }
}

export function removeCrate(v) { if (v?.g) G.scene.remove(v.g); }
