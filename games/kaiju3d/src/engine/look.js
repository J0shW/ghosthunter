// The game's look: cel shading, ink outlines, bloom and a colour grade.
// See ART_DIRECTION.md. installToon() must run before any material compiles.
//
//   installToon()                 patches three's Lambert lighting into 2-3 hard bands
//   createLook(renderer, scene, camera) -> G.look = { render(), setQuality(q), quality }
//
// Post chain (EffectComposer, half-float): scene -> bloom (half res) -> ink + grade -> output.
// Ink lines come from the depth buffer: the Laplacian of 1/z is zero on any plane,
// so only silhouettes and creases get lines (no false lines on the ground).
// Quality 'high' = full chain, 'low' = plain render. 'auto' starts high and steps
// down (pixel ratio, then bloom, then post) if frames run slow.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { G } from '../core/game.js';

export function installToon() {
  const C = THREE.ShaderChunk;
  // direct light: shadow side / lit side with a thin soft step (no gradients)
  C.lights_lambert_pars_fragment = C.lights_lambert_pars_fragment.replace(
    'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
    'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n\tdotNL = smoothstep( 0.0, 0.08, dotNL ) * 0.45 + smoothstep( 0.42, 0.5, dotNL ) * 0.55;',
  );
  // sky/ground fill: tops read sky colour, sides and undersides ground colour
  C.lights_pars_begin = C.lights_pars_begin.replace(
    'float hemiDiffuseWeight = 0.5 * dotNL + 0.5;',
    'float hemiDiffuseWeight = smoothstep( 0.25, 0.75, 0.5 * dotNL + 0.5 );',
  );
}

const InkGrade = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },
    texel: { value: new THREE.Vector2() }, near: { value: 0.5 }, far: { value: 400 },
    ink: { value: new THREE.Color(0x07060f) }, inkAmount: { value: 0.85 },
    shadowTint: { value: new THREE.Vector3(0.82, 0.94, 1.3) }, lightTint: { value: new THREE.Vector3(1.1, 1.0, 0.88) }, // colour multipliers
    saturation: { value: 1.06 }, contrast: { value: 1.1 }, vignette: { value: 0.42 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform vec2 texel; uniform float near; uniform float far;
    uniform vec3 ink; uniform float inkAmount;
    uniform vec3 shadowTint; uniform vec3 lightTint;
    uniform float saturation; uniform float contrast; uniform float vignette;
    varying vec2 vUv;
    float viewZ(vec2 uv) {
      float d = texture2D(tDepth, uv).x;
      return (near * far) / ((far - near) * d - far) * -1.0;
    }
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      // ink: relative curvature of 1/z (zero on planes, large at silhouettes)
      float zc = viewZ(vUv);
      float ic = 1.0 / zc;
      float lap = 4.0 * ic
        - 1.0 / viewZ(vUv + vec2(texel.x, 0.0)) - 1.0 / viewZ(vUv - vec2(texel.x, 0.0))
        - 1.0 / viewZ(vUv + vec2(0.0, texel.y)) - 1.0 / viewZ(vUv - vec2(0.0, texel.y));
      float edge = smoothstep(0.012, 0.04, abs(lap) * zc);
      edge *= 1.0 - smoothstep(110.0, 150.0, zc); // lines fade with the fog
      col = mix(col, ink, edge * inkAmount);
      // grade: split tone, saturation, contrast
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col *= mix(shadowTint, lightTint, smoothstep(0.02, 0.5, l));
      l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, saturation);
      col = (col - 0.18) * contrast + 0.18;
      // vignette
      vec2 v = vUv - 0.5;
      col *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(v, v) * 2.2);
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

export function createLook(renderer, scene, camera) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); // post effects are per pixel; 1.5 is sharp enough on phones

  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
  rt.depthTexture = new THREE.DepthTexture(size.x, size.y);
  rt.depthTexture.type = THREE.UnsignedIntType;
  const composer = new EffectComposer(renderer, rt);
  // the second buffer needs its own depth texture (sharing one makes a feedback loop)
  composer.renderTarget2.depthTexture = new THREE.DepthTexture(size.x, size.y);
  composer.renderTarget2.depthTexture.type = THREE.UnsignedIntType;
  renderer.info.autoReset = false; // count the scene pass, not just the last post pass
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.55, 0.45, 0.82);
  composer.addPass(bloom);
  const grade = new ShaderPass(InkGrade);
  composer.addPass(grade);
  composer.addPass(new OutputPass());

  const look = {
    quality: 'high', bloom, grade, composer,
    render() {
      renderer.info.reset();
      if (look.quality === 'low') { renderer.render(scene, camera); return; }
      syncSize();
      const u = grade.uniforms;
      u.tDepth.value = composer.readBuffer.depthTexture;
      u.near.value = camera.near; u.far.value = camera.far;
      composer.render();
      look.calls = renderer.info.render.calls;
      sample();
    },
    // ART_DIRECTION.md lighting: cool moon key, blue sky fill, warm sodium bounce from the streets
    applyLighting() {
      const L = G.lights; if (!L) return;
      L.sun.color.set(0xdfe6ff); L.sun.intensity = 1.5; L.sun.position.set(-30, 60, 24);
      L.hemi.color.set(0x8796e0); L.hemi.groundColor.set(0x4a2e3a); L.hemi.intensity = 1.25;
      scene.background.set(0x0d1030);
      if (scene.fog) { scene.fog.color.set(0x0d1030); }
    },
    setQuality(q) {
      look.quality = q;
      bloom.enabled = q === 'high';
      renderer.toneMapping = q === 'low' ? THREE.NoToneMapping : THREE.NeutralToneMapping;
    },
  };

  // keep the composer the size of the drawing buffer (renderer.js owns resizing)
  const cur = new THREE.Vector2();
  function syncSize() {
    renderer.getDrawingBufferSize(cur);
    if (cur.x === size.x && cur.y === size.y) return;
    size.copy(cur);
    composer.setPixelRatio(1);
    composer.setSize(size.x, size.y);
    grade.uniforms.texel.value.set(1 / size.x, 1 / size.y);
  }
  size.set(0, 0); syncSize();

  // auto quality: average frame time over 3 s of play; step down if slow
  let acc = 0, n = 0, lastT = 0, steps = 0;
  function sample() {
    const auto = (G.save?.settings?.quality || 'auto') === 'auto';
    const t = performance.now();
    if (!auto || G.state !== 'play' || !lastT || G.debug?.fast > 1) { lastT = t; acc = 0; n = 0; return; }
    acc += Math.min(100, t - lastT); n++; lastT = t;
    if (acc < 3000) return;
    const avg = acc / n; acc = 0; n = 0;
    if (avg < 22 || steps >= 3) return;
    steps++;
    if (steps === 1) renderer.setPixelRatio(Math.min(renderer.getPixelRatio(), 1));
    else if (steps === 2) { bloom.enabled = false; }
    else look.setQuality('low');
    window.dispatchEvent(new Event('resize'));
  }

  const q = G.save?.settings?.quality;
  if (q === 'low' || q === 'high') look.setQuality(q);
  G.look = look;
  return look;
}
