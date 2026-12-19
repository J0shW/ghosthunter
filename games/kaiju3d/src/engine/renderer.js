// Renderer, scene, lights and the follow camera.
// The camera looks down at the player from behind and above (south is the
// bottom of the screen: +Z is toward the camera). Shake is trauma-based.

import * as THREE from 'three';
import { G } from '../core/game.js';
import { damp, clamp } from '../core/math.js';

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false; // blob shadows instead (cheap on phones)

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1024);
  scene.fog = new THREE.Fog(0x0b1024, 70, 150);

  const hemi = new THREE.HemisphereLight(0x8fa8ff, 0x1a1020, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2c0, 1.6); // moonlight-ish key light
  sun.position.set(-30, 60, 20);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400);

  // camera rig: follows a target with lookahead, shake and zoom
  const cam = {
    x: 0, z: 0,            // focus point
    lookX: 0, lookZ: 0,    // lookahead offset
    height: 58, back: 40,  // offset from focus (pulled back so incoming enemies are visible)
    zoom: 1, zoomTarget: 1,
    trauma: 0,             // 0..1, shake = trauma^2
    kick: new THREE.Vector3(), // one-off directional kick
    shake(amount) { this.trauma = Math.min(1, this.trauma + amount); },
    punch(x, z, amount) { this.kick.x += x * amount; this.kick.z += z * amount; },
    update(dt, tx, tz, vx = 0, vz = 0) {
      this.lookX = damp(this.lookX, vx * 0.6, 3, dt);
      this.lookZ = damp(this.lookZ, vz * 0.6, 3, dt);
      this.x = damp(this.x, tx + this.lookX, 7, dt);
      this.z = damp(this.z, tz + this.lookZ, 7, dt);
      this.zoom = damp(this.zoom, this.zoomTarget, 2, dt);
      this.trauma = Math.max(0, this.trauma - dt * 1.6);
      this.kick.multiplyScalar(Math.exp(-12 * dt));
      const s = this.trauma * this.trauma, t = performance.now() / 1000;
      const sx = (Math.sin(t * 47.3) + Math.sin(t * 91.1) * 0.5) * s * 1.6;
      const sz = (Math.sin(t * 53.7 + 1) + Math.sin(t * 83.3) * 0.5) * s * 1.6;
      const h = this.height * this.zoom, b = this.back * this.zoom;
      camera.position.set(this.x + sx + this.kick.x, h, this.z + b + sz + this.kick.z);
      camera.lookAt(this.x + this.kick.x * 0.5, 0, this.z + this.kick.z * 0.5);
    },
  };

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep roughly the same world width visible on tall phones
    camera.fov = clamp(42 * (0.75 / Math.min(1, camera.aspect)) ** 0.5, 42, 62);
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  G.renderer = renderer; G.scene = scene; G.camera = camera; G.cam = cam;
  G.lights = { hemi, sun };
  return { renderer, scene, camera, cam };
}

// world point -> screen pixels (for damage numbers / UI markers). Returns null if behind camera.
const _v = new THREE.Vector3();
export function worldToScreen(x, y, z) {
  _v.set(x, y, z).project(G.camera);
  if (_v.z > 1) return null;
  return { x: (_v.x * 0.5 + 0.5) * window.innerWidth, y: (-_v.y * 0.5 + 0.5) * window.innerHeight, off: Math.abs(_v.x) > 1 || Math.abs(_v.y) > 1, nx: _v.x, ny: _v.y };
}
