// The PS1 look (see ART_DIRECTION.md). installPS1() must run before any material compiles.
//
//   installPS1()                         patches three's shaders: vertex snapping (wobbly polygons)
//   createLook(renderer, scene, camera)  -> G.look = { render(), setQuality(q), lowW, lowH, applyLighting() }
//
// The scene renders into a small target (short side LOW px, nearest filtering), then one
// fullscreen pass upscales it with hard pixels, quantizes colour to 15-bit with a 4x4 Bayer
// dither in low-res pixel space, and adds grain. That is cheaper than full-res rendering, so
// it suits phones. Broadcast overlays (scanlines, LIVE tag, ticker) are the UI's job (DOM).
// Quality: 'high' = PS1 pass, 'low' = same pass with a lower LOW (still PS1, cheaper).

import * as THREE from 'three';
import { G } from '../core/game.js';

export const LOW = 256;   // short side of the internal resolution, in pixels
export const SNAP = 0.55; // vertex snap grid as a fraction of LOW (smaller = wobblier)

export function installPS1() {
  const C = THREE.ShaderChunk;
  // snap clip-space vertices to a coarse screen grid: the PS1's integer vertex wobble.
  // ps1Grid is a #define-free global so it can follow the aspect ratio (set in createLook).
  C.common = C.common + '\nuniform vec2 ps1Grid;\n';
  C.project_vertex = C.project_vertex.replace(
    'gl_Position = projectionMatrix * mvPosition;',
    'gl_Position = projectionMatrix * mvPosition;\n#ifndef PS1_NO_SNAP\nif (ps1Grid.x > 0.0) { vec2 g = ps1Grid; gl_Position.xy = floor(gl_Position.xy / gl_Position.w * g + 0.5) / g * gl_Position.w; }\n#endif',
  );
}

// every material gets the shared ps1Grid uniform (three only uploads uniforms a material owns)
const ps1Grid = { value: new THREE.Vector2(0, 0) };
const _focus = new THREE.Vector3();
function shareGrid(material) {
  if (material.userData.ps1) return;
  material.userData.ps1 = true;
  const prev = material.onBeforeCompile;
  // three caches programs by customProgramCacheKey(), which defaults to onBeforeCompile's source text;
  // keep the original key so differently-patched materials never share a program
  const own = Object.prototype.hasOwnProperty.call(material, 'customProgramCacheKey') ? material.customProgramCacheKey.bind(material) : null;
  const prevKey = prev ? prev.toString() : '';
  material.customProgramCacheKey = () => (own ? own() : prevKey) + '|ps1';
  material.onBeforeCompile = (shader, r) => { shader.uniforms.ps1Grid = ps1Grid; prev?.call(material, shader, r); };
  material.needsUpdate = true;
}

const PS1Pass = {
  uniforms: {
    tLow: { value: null }, lowSize: { value: new THREE.Vector2(256, 256) }, scale: { value: 1 },
    time: { value: 0 }, grain: { value: 0.05 }, levels: { value: 31 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tLow; uniform vec2 lowSize; uniform float scale; uniform float time; uniform float grain; uniform float levels;
    varying vec2 vUv;
    float bayer(vec2 p) {
      ivec2 i = ivec2(mod(p, 4.0));
      int k = i.x + i.y * 4;
      int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
      return float(m[k]) / 16.0 - 0.5;
    }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 px = floor(gl_FragCoord.xy / scale); // every low-res pixel is exactly scale x scale screen pixels
      vec3 c = texture2D(tLow, (px + 0.5) / lowSize).rgb;
      c = pow(max(c, 0.0), vec3(1.0 / 2.2));                 // to display gamma before quantizing
      c += (hash(px + fract(time) * 91.0) - 0.5) * grain;    // film/video grain per low-res pixel
      c = floor(c * levels + 0.5 + bayer(px)) / levels;      // 15-bit colour with ordered dither
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

export function createLook(renderer, scene, camera) {
  renderer.toneMapping = THREE.NoToneMapping;
  // render at the device's real pixels so each low-res pixel maps to a whole number of them;
  // a fractional upscale makes pixel widths alternate and the image shimmers whenever the camera moves
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
  const rt = new THREE.WebGLRenderTarget(16, 16, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType });
  rt.depthBuffer = true;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...PS1Pass, depthTest: false, depthWrite: false }));
  quad.frustumCulled = false;
  const postScene = new THREE.Scene(); postScene.add(quad);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const u = quad.material.uniforms;
  u.tLow.value = rt.texture;

  let low = LOW;
  const view = new THREE.Vector2(), cur = new THREE.Vector2();
  function syncSize() {
    renderer.getDrawingBufferSize(cur);
    if (cur.x === view.x && cur.y === view.y && u.lowSize.value.y > 0 && look._low === low) return;
    view.copy(cur); look._low = low;
    const k = Math.max(1, Math.round(Math.min(cur.x, cur.y) / low));
    const w = Math.ceil(cur.x / k), h = Math.ceil(cur.y / k);
    u.scale.value = k;
    rt.setSize(w, h);
    u.lowSize.value.set(w, h);
    ps1Grid.value.set(w * SNAP * 0.5, h * SNAP * 0.5);
    look.lowW = w; look.lowH = h;
  }

  // materials are created all over the codebase: give each one the shared grid uniform as it appears
  let scanT = 0;
  function adoptMaterials() {
    scene.traverse((o) => {
      const m = o.material; if (!m) return;
      if (Array.isArray(m)) m.forEach(shareGrid); else shareGrid(m);
    });
  }

  const look = {
    quality: 'high', lowW: 0, lowH: 0, _low: 0, pixelLock: true, uniforms: null,
    render() {
      renderer.info.reset();
      syncSize();
      if ((scanT -= 1) <= 0) { adoptMaterials(); scanT = 30; }
      // pixel-locked camera: move the camera only in whole low-res pixels (measured on the
      // ground at the focus point) so the road texture shifts by full pixels instead of crawling
      const ox = camera.position.x, oz = camera.position.z;
      const dist = camera.position.distanceTo(_focus.set(G.cam?.x ?? ox, 0, G.cam?.z ?? oz));
      const px = (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, look.lowH);
      const sinPitch = Math.max(0.3, (camera.position.y) / Math.max(1e-3, dist));
      const pz = px / sinPitch;
      if (look.pixelLock) {
        camera.position.x = Math.round(ox / px) * px;
        camera.position.z = Math.round(oz / pz) * pz;
      }
      camera.updateMatrixWorld();
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      camera.position.x = ox; camera.position.z = oz; camera.updateMatrixWorld();
      look.calls = renderer.info.render.calls;
      renderer.setRenderTarget(null);
      u.time.value = Math.floor(performance.now() / 83) * 0.083; // grain changes at ~12 fps, not every frame
      renderer.render(postScene, postCam);
      sample();
    },
    setQuality(q) { look.quality = q; low = q === 'low' ? Math.round(LOW * 0.75) : LOW; },
    // ART_DIRECTION.md lighting: cool moon, magenta/cyan neon spill, short fog
    applyLighting() {
      const L = G.lights; if (!L) return;
      L.sun.color.set(0xc8d0ff); L.sun.intensity = 1.1; L.sun.position.set(-30, 60, 24);
      L.hemi.color.set(0x7a70d0); L.hemi.groundColor.set(0x3a2030); L.hemi.intensity = 1.0;
      scene.background = new THREE.Color(0x0a0618);
      scene.fog = new THREE.Fog(0x0a0618, 70, 150); // camera sits ~70 m from the action
    },
  };
  renderer.info.autoReset = false;
  look.uniforms = u;

  // auto quality: if frames run slow for 3 s of play, drop the internal resolution once
  let acc = 0, n = 0, lastT = 0, stepped = false;
  function sample() {
    const auto = (G.save?.settings?.quality || 'auto') === 'auto';
    const t = performance.now();
    if (!auto || stepped || G.state !== 'play' || !lastT || G.debug?.fast > 1) { lastT = t; acc = 0; n = 0; return; }
    acc += Math.min(100, t - lastT); n++; lastT = t;
    if (acc < 3000) return;
    if (acc / n > 22) { stepped = true; look.setQuality('low'); }
    acc = 0; n = 0;
  }

  const q = G.save?.settings?.quality;
  if (q === 'low' || q === 'high') look.setQuality(q);
  G.look = look;
  return look;
}
