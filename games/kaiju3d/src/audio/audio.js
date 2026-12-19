// Sound. OWNER: ui & audio agent. PS1-era sound, fully procedural (no files):
// every instrument and effect is synthesised once into a small 22.05 kHz, bit-crushed
// AudioBuffer ("sample") when audio unlocks, then played back like a 1997 sound chip plays
// samples: one buffer source + gain per voice, pitched with playbackRate. Cheap on phones.
// Music is a deep, groovy neon-night city-pop run theme (royal-road changes, resonant synth
// bass, side-chained Rhodes/pads, SPU-style reverb + tape delay) with intensity layers, a boss track, a test-card
// title theme, plus TV news jingle stings, emergency alert chimes, a helicopter rotor bed
// under the live broadcast and chunky explosions.
//
// Interface (unchanged):
//   G.audio.sfx(name, opts)   opts: { vol, pitch, size, x, z, combo, id }
//   G.audio.music(track|null) 'title' | 'run' | 'boss' | 'over' | 'win'
//                             ('run' plays the radio pick: city groove 'run' or night drive 'night',
//                              settings.radio 0 AUTO / 1 CITY / 2 NIGHT; emits 'musicChange' on a switch)
//   G.audio.unlock()          called automatically on the first pointer/key gesture
//   G.audio.setVolumes()      re-read G.save.settings.sfx / .music (0..1)
//   G.audio.sting(name)       'flash' | 'alert' | 'breaking' | 'onair' | 'offair' | 'fanfare'
// SFX names: hit, crit, die, explosion (opts.size 0.3..3), crumble, roar, laser, beam,
//   shoot, missile, zap, xp, gold, heal, magnet, bomb, levelup, chest, siren, hurt,
//   dash, click, select, buy, error, special (uses the player's character), bossdie,
//   evolve, powerup, whoosh.
// Many sounds also play by themselves from G.events (hits, kills, buildings, pickups...),
// throttled so hordes don't turn into noise. Music switches to 'boss' on bossSpawned and
// back to 'run' when the last boss dies.

import { G } from '../core/game.js';

const MAX_VOICES = 40;
const SR = 22050;               // the "22 kHz feel": every sample is rendered at this rate
const TAU = Math.PI * 2;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createAudio() {
  let ctx = null, master, comp, sfxBus, musicBus, stingBus;
  let S = null;               // name -> AudioBuffer (rendered at unlock)
  const voices = [];          // end times of active voices
  const last = {};            // name -> last play time (ctx time)
  const win = {};             // name -> {t, n} per-window counts
  let xpChain = 0, xpLast = 0;

  // ---------- music state ----------
  let wantTrack = null;       // track requested (even before unlock)
  let cur = null;             // { name, def, bus, step, next }
  let schedTimer = null;
  let duck = 1, stingDuckUntil = 0;
  let rotor = null;           // { src, gain, level }
  let verbIn = null, dlyIn = null, dly = null; // music fx sends

  const settings = () => G.save?.settings || { sfx: 0.8, music: 0.5 };

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (e2) { return false; } }
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18;
    master = ctx.createGain(); master.gain.value = 0.9;
    sfxBus = ctx.createGain(); musicBus = ctx.createGain(); stingBus = ctx.createGain();
    sfxBus.connect(comp); musicBus.connect(comp); stingBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    // PS1-SPU-style music reverb + tape delay (sends; the dry signal stays on musicBus)
    try {
      verbIn = ctx.createGain();
      const conv = ctx.createConvolver(); conv.buffer = makeIR(2.6);
      const rlp = ctx.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 3400;
      const rhp = ctx.createBiquadFilter(); rhp.type = 'highpass'; rhp.frequency.value = 180;
      verbIn.connect(rhp); rhp.connect(conv); conv.connect(rlp); rlp.connect(musicBus);
      dlyIn = ctx.createGain();
      dly = ctx.createDelay(2);
      const fb = ctx.createGain(); fb.gain.value = 0.42;
      const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2200;
      const dret = ctx.createGain(); dret.gain.value = 0.55;
      dlyIn.connect(dly); dly.connect(dlp); dlp.connect(fb); fb.connect(dly); dlp.connect(dret); dret.connect(musicBus); dret.connect(verbIn);
    } catch (e) { verbIn = dlyIn = dly = null; }
    try { S = renderAll(); } catch (e) { warnOnce('render', e); S = {}; }
    audio.setVolumes();
    schedTimer = setInterval(schedule, 25);
    return true;
  }

  const warned = {};
  const warnOnce = (k, e) => { if (!warned[k]) { warned[k] = 1; console.warn('audio:', k, e?.message || e); } };

  // =====================================================================
  // sample rendering: plain JS DSP into Float32Arrays, then crushed
  // =====================================================================
  function buf(dur, fn, bits = 10, hold = 1) {
    const n = Math.max(2, Math.ceil(dur * SR));
    const d = new Float32Array(n);
    fn(d, n);
    const q = Math.pow(2, bits - 1);
    for (let i = 0; i < n; i++) {
      let v = hold > 1 ? d[i - (i % hold)] : d[i];
      v = v > 1 ? 1 : v < -1 ? -1 : v;
      d[i] = Math.round(v * q) / q;
    }
    const fade = Math.min(64, n >> 2);
    for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
    const b = ctx.createBuffer(1, n, SR);
    b.getChannelData(0).set(d);
    return b;
  }
  const lpK = (fc) => 1 - Math.exp(-TAU * clamp(fc, 10, SR * 0.49) / SR);
  const att = (t, a) => (t < a ? t / a : 1);
  const saw = (p) => 2 * (p - Math.floor(p)) - 1;
  const sq = (p, duty = 0.5) => ((p - Math.floor(p)) < duty ? 1 : -1);
  const tri = (p) => { const x = p - Math.floor(p); return x < 0.5 ? 4 * x - 1 : 3 - 4 * x; };

  // generic voice: oscillator with exponential pitch sweep, one-pole lowpass, exp decay
  function sweep(d, n, o) {
    const { f0, f1 = f0, wave = 'sin', amp = 0.5, dec = 10, a = 0.002, lp = 0, t0 = 0, dur = n / SR, duty = 0.5, sw = dur } = o;
    let p = 0, y = 0; const k = lp ? lpK(lp) : 1;
    const i0 = Math.floor(t0 * SR), i1 = Math.min(n, i0 + Math.floor(dur * SR));
    for (let i = i0; i < i1; i++) {
      const t = (i - i0) / SR;
      const f = f1 === f0 ? f0 : f0 * Math.pow(f1 / f0, Math.min(1, t / sw));
      p += f / SR;
      let v = wave === 'sin' ? Math.sin(TAU * p) : wave === 'saw' ? saw(p) : wave === 'sq' ? sq(p, duty) : tri(p);
      if (lp) { y += k * (v - y); v = y; }
      d[i] += v * amp * att(t, a) * Math.exp(-t * dec);
    }
  }
  // filtered noise burst: lowpass cutoff sweeps f0 -> f1, optional highpass
  function nz(d, n, o) {
    const { f0 = 3000, f1 = f0, hp = 0, amp = 0.4, dec = 10, a = 0.002, t0 = 0, dur = n / SR, env = null } = o;
    let y = 0, y2 = 0, h = 0; const kh = hp ? lpK(hp) : 0;
    const i0 = Math.floor(t0 * SR), i1 = Math.min(n, i0 + Math.floor(dur * SR));
    for (let i = i0; i < i1; i++) {
      const t = (i - i0) / SR;
      const fc = f0 * Math.pow(f1 / f0, Math.min(1, t / dur));
      const k = lpK(fc);
      y += k * (Math.random() * 2 - 1 - y); y2 += k * (y - y2);
      let v = y2 * 1.6;
      if (hp) { h += kh * (v - h); v -= h; }
      d[i] += v * amp * (env ? env(t) : att(t, a) * Math.exp(-t * dec));
    }
  }
  // FM (phase modulation) voice: ratio, index envelope
  function fm(d, n, o) {
    const { f, ratio = 1, i0 = 2, i1 = 0.2, idec = 4, amp = 0.5, dec = 2, a = 0.003, t0 = 0, dur = n / SR } = o;
    const s = Math.floor(t0 * SR), e = Math.min(n, s + Math.floor(dur * SR));
    for (let i = s; i < e; i++) {
      const t = (i - s) / SR;
      const I = i1 + (i0 - i1) * Math.exp(-t * idec);
      d[i] += Math.sin(TAU * f * t + I * Math.sin(TAU * f * ratio * t)) * amp * att(t, a) * Math.exp(-t * dec);
    }
  }
  function sawStack(d, n, o) {
    const { f, det = [1, 1.006, 0.994], amp = 0.3, a = 0.01, dec = 1, lp0 = 3000, lp1 = 800, lpd = 3, t0 = 0, dur = n / SR, sus = 0 } = o;
    const s = Math.floor(t0 * SR), e = Math.min(n, s + Math.floor(dur * SR));
    const ph = det.map(() => Math.random());
    let y = 0, y2 = 0;
    for (let i = s; i < e; i++) {
      const t = (i - s) / SR;
      let v = 0;
      for (let j = 0; j < det.length; j++) { ph[j] += f * det[j] / SR; v += saw(ph[j]); }
      v /= det.length;
      const k = lpK(lp1 + (lp0 - lp1) * Math.exp(-t * lpd));
      y += k * (v - y); y2 += k * (y - y2);
      const env = att(t, a) * (sus + (1 - sus) * Math.exp(-t * dec));
      d[i] += y2 * amp * env;
    }
  }

  // stereo reverb impulse: dark, smooth exponential tail with a short pre-delay
  function makeIR(sec) {
    const sr = ctx.sampleRate, n = Math.floor(sec * sr), pre = Math.floor(0.018 * sr);
    const b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let y = 0;
      for (let i = pre; i < n; i++) {
        const t = (i - pre) / sr, k = 0.5 * Math.exp(-t * 1.2) + 0.08;
        y += k * ((Math.random() * 2 - 1) - y);
        d[i] = y * Math.pow(1 - (i - pre) / (n - pre), 2.2) * 0.9;
      }
    }
    return b;
  }

  function renderAll() {
    const B = {};
    // ---- instruments (music) ----
    B.kick = buf(0.32, (d, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR; p += (46 + 95 * Math.exp(-t * 30)) / SR; d[i] = Math.sin(TAU * p) * Math.exp(-t * 8) * att(t, 0.001) * 0.95 + (t < 0.005 ? (Math.random() - 0.5) * 0.5 * (1 - t / 0.005) : 0); } }, 10);
    B.snare = buf(0.26, (d, n) => { sweep(d, n, { f0: 220, f1: 175, amp: 0.4, dec: 22, sw: 0.05 }); nz(d, n, { f0: 7000, f1: 3000, hp: 900, amp: 0.75, dec: 13 }); }, 9);
    B.clap = buf(0.22, (d, n) => nz(d, n, { f0: 2600, hp: 800, amp: 0.9, env: (t) => { let e = Math.exp(-t * 14) * 0.5; for (let k = 0; k < 3; k++) { const tk = t - k * 0.011; if (tk >= 0) e += Math.exp(-tk * 160); } return Math.min(1, e); } }), 9);
    B.hatC = buf(0.06, (d, n) => nz(d, n, { f0: 10000, hp: 6500, amp: 0.7, dec: 70 }), 8);
    B.hatO = buf(0.34, (d, n) => nz(d, n, { f0: 10000, hp: 6000, amp: 0.55, dec: 8 }), 8);
    B.tom = buf(0.34, (d, n) => sweep(d, n, { f0: 160, f1: 100, amp: 0.8, dec: 8, sw: 0.12 }), 10);
    B.chk = buf(0.09, (d, n) => { sweep(d, n, { f0: 330, wave: 'sq', duty: 0.3, amp: 0.3, dec: 45, lp: 2600 }); nz(d, n, { f0: 3500, hp: 1200, amp: 0.4, dec: 50 }); }, 9);
    B.bass = buf(1.0, (d, n) => { // slap bass, A1
      const f = 55;
      for (let i = 0; i < n; i++) {
        const t = i / SR, I = 2.6 * Math.exp(-t * 11) + 0.45;
        d[i] = (Math.sin(TAU * f * t + I * Math.sin(TAU * f * t)) * 0.85 + Math.sin(TAU * 2 * f * t) * 0.35 * Math.exp(-t * 18)) * att(t, 0.002) * Math.exp(-t * 2.4);
      }
    }, 11);
    B.synbass = buf(0.9, (d, n) => { // resonant analog-style funk bass, A1
      let p = 0, p2 = 0, low = 0, band = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR; p += 55 / SR; p2 += 55.3 / SR;
        const v = saw(p) * 0.6 + sq(p2, 0.5) * 0.4;
        const fc = 170 + 2300 * Math.exp(-t * 16), f = 2 * Math.sin(Math.PI * fc / SR);
        const hi = v - low - 0.32 * band; band += f * hi; low += f * band;
        d[i] = Math.tanh(low * 1.6) * 0.62 * att(t, 0.002) * Math.exp(-t * 2.2);
      }
    }, 12);
    B.sub = buf(1.6, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = (Math.sin(TAU * 55 * t) + 0.18 * Math.sin(TAU * 110 * t)) * 0.7 * att(t, 0.01) * Math.exp(-t * 1.1); } }, 12);
    B.bigsnare = buf(0.62, (d, n) => { // 80s gated-reverb snare
      sweep(d, n, { f0: 210, f1: 160, amp: 0.45, dec: 18, sw: 0.06 });
      nz(d, n, { f0: 6500, f1: 2400, hp: 700, amp: 0.8, env: (t) => att(t, 0.001) * (t < 0.3 ? 0.55 + 0.45 * Math.exp(-t * 30) : 0.55 * Math.exp(-(t - 0.3) * 40)) });
    }, 10);
    B.outlead = buf(1.6, (d, n) => { // detuned saw lead with delayed vibrato, C5
      let p1 = 0, p2 = 0, p3 = 0, y = 0, y2 = 0; const k = lpK(2600);
      for (let i = 0; i < n; i++) {
        const t = i / SR, vib = 1 + (t > 0.2 ? 0.006 * Math.sin(TAU * 5.2 * t) * Math.min(1, (t - 0.2) * 3) : 0);
        p1 += 523.25 * vib / SR; p2 += 523.25 * 1.007 * vib / SR; p3 += 261.63 * vib / SR;
        const v = saw(p1) * 0.4 + saw(p2) * 0.4 + sq(p3, 0.5) * 0.2;
        y += k * (v - y); y2 += k * (y - y2);
        d[i] = y2 * 0.55 * att(t, 0.012) * (0.75 + 0.25 * Math.exp(-t * 3));
      }
    }, 11);
    B.shaker = buf(0.09, (d, n) => nz(d, n, { f0: 11000, hp: 5200, amp: 0.55, env: (t) => att(t, 0.012) * Math.exp(-t * 45) }), 9);
    B.ep = buf(2.0, (d, n) => { fm(d, n, { f: 261.63, i0: 1.5, i1: 0.15, idec: 2.6, amp: 0.55, dec: 1.1 }); sweep(d, n, { f0: 261.63 * 14, amp: 0.08, dec: 30 }); }, 12);
    B.brass = buf(1.0, (d, n) => sawStack(d, n, { f: 261.63, amp: 0.75, a: 0.014, dec: 3, sus: 0.6, lp0: 3800, lp1: 1300, lpd: 5 }), 10);
    B.lead = buf(1.2, (d, n) => {
      let p = 0, y = 0; const k = lpK(3600);
      for (let i = 0; i < n; i++) {
        const t = i / SR, vib = t > 0.16 ? 1 + 0.007 * Math.sin(TAU * 5.5 * t) * Math.min(1, (t - 0.16) * 4) : 1;
        p += 523.25 * vib / SR; y += k * (sq(p, 0.25) - y);
        d[i] = y * 0.42 * att(t, 0.004) * Math.exp(-t * 0.9);
      }
    }, 10);
    B.pad = buf(2.6, (d, n) => sawStack(d, n, { f: 261.63, det: [1, 1.004, 0.996, 1.009], amp: 0.6, a: 0.35, dec: 0.5, sus: 0.5, lp0: 1500, lp1: 1500 }), 11);
    B.bell = buf(1.6, (d, n) => fm(d, n, { f: 523.25, ratio: 3.5, i0: 2.2, i1: 0.2, idec: 5, amp: 0.5, dec: 2.6, a: 0.002 }), 10);
    B.orch = buf(0.9, (d, n) => {
      for (const [r, a] of [[1, 0.35], [1.5, 0.25], [2, 0.3], [2.52, 0.22], [3, 0.2], [4, 0.15]]) sawStack(d, n, { f: 130.81 * r, det: [1, 1.008], amp: a, a: 0.004, dec: 4.5, lp0: 5000, lp1: 900, lpd: 6 });
      nz(d, n, { f0: 6000, f1: 800, amp: 0.4, dec: 12 });
    }, 9, 2);
    B.blip = buf(0.1, (d, n) => { sweep(d, n, { f0: 1046.5, amp: 0.45, dec: 32 }); sweep(d, n, { f0: 1046.5, wave: 'sq', amp: 0.12, dec: 40 }); }, 9);
    B.tone1k = buf(1.0, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = Math.sin(TAU * 1000 * t) * 0.32 * att(t, 0.01) * (t > 0.95 ? (1 - t) / 0.05 : 1); } }, 10);
    B.static = buf(1.4, (d, n) => nz(d, n, { f0: 9000, hp: 300, amp: 0.5, env: (t) => att(t, 0.02) * (t < 0.6 ? 1 : Math.exp(-(t - 0.6) * 4)) }), 6, 2);

    // ---- effects ----
    B.hit = buf(0.08, (d, n) => { nz(d, n, { f0: 2600, f1: 900, hp: 700, amp: 0.8, dec: 55 }); sweep(d, n, { f0: 320, f1: 110, wave: 'sq', amp: 0.25, dec: 40 }); }, 8, 2);
    B.crit = buf(0.14, (d, n) => { nz(d, n, { f0: 4500, f1: 1200, hp: 1200, amp: 0.8, dec: 40 }); sweep(d, n, { f0: 1500, f1: 700, amp: 0.4, dec: 24 }); sweep(d, n, { f0: 420, f1: 140, wave: 'sq', amp: 0.25, dec: 30 }); }, 8, 2);
    B.die = buf(0.16, (d, n) => { sweep(d, n, { f0: 520, f1: 70, wave: 'sq', amp: 0.35, dec: 16, lp: 2400 }); nz(d, n, { f0: 3000, f1: 300, amp: 0.45, dec: 17 }); }, 7, 2);
    B.shoot = buf(0.08, (d, n) => { sweep(d, n, { f0: 900, f1: 220, wave: 'sq', amp: 0.3, dec: 38, lp: 3000 }); nz(d, n, { f0: 9000, hp: 3000, amp: 0.35, dec: 70 }); }, 8);
    B.laser = buf(0.18, (d, n) => { sweep(d, n, { f0: 1600, f1: 260, wave: 'saw', amp: 0.35, dec: 12, lp: 4000 }); sweep(d, n, { f0: 2400, f1: 600, wave: 'sq', amp: 0.13, dec: 20 }); }, 8);
    B.zap = buf(0.19, (d, n) => {
      let p = 0, f = 800, h = 0; const kh = lpK(600);
      for (let i = 0; i < n; i++) { const t = i / SR; if (i % Math.floor(SR * 0.02) === 0) f = rnd(300, 2400); p += f / SR; let v = saw(p); h += kh * (v - h); v -= h; d[i] = v * 0.35 * Math.exp(-t * 13); }
      nz(d, n, { f0: 9000, hp: 4500, amp: 0.3, dec: 26 });
    }, 7, 2);
    B.missile = buf(0.46, (d, n) => { nz(d, n, { f0: 500, f1: 3200, hp: 300, amp: 0.7, env: (t) => att(t, 0.05) * (t > 0.3 ? Math.exp(-(t - 0.3) * 18) : 1) }); sweep(d, n, { f0: 900, f1: 1800, amp: 0.1, dec: 2 }); }, 8);
    B.gold = buf(0.22, (d, n) => { sweep(d, n, { f0: 1320, wave: 'sq', amp: 0.18, dec: 20, dur: 0.06, lp: 5000 }); sweep(d, n, { f0: 1760, wave: 'sq', amp: 0.18, dec: 14, t0: 0.06, lp: 5000 }); sweep(d, n, { f0: 3520, amp: 0.1, dec: 18, t0: 0.06 }); }, 9);
    B.heal = buf(0.42, (d, n) => { [72, 76, 79, 84].forEach((m, i) => fm(d, n, { f: mtof(m), ratio: 2, i0: 1, i1: 0.1, idec: 10, amp: 0.25, dec: 9, t0: i * 0.05 })); }, 10);
    B.magnet = buf(0.5, (d, n) => { sweep(d, n, { f0: 200, f1: 1400, amp: 0.35, dec: 3 }); sweep(d, n, { f0: 300, f1: 2100, wave: 'tri', amp: 0.15, dec: 3 }); }, 9);
    for (const [k, s] of [['boomS', 0.6], ['boomM', 1.4], ['boomL', 2.6]]) {
      const dur = 0.4 + 0.38 * s;
      B[k] = buf(dur, (d, n) => {
        nz(d, n, { f0: 900 + 600 * s, f1: 70, amp: 0.9, env: (t) => att(t, 0.003) * Math.exp(-t * 3.4 / s) });
        sweep(d, n, { f0: 120 / Math.sqrt(s), f1: 28, amp: 0.75, dec: 4.5 / s, sw: dur * 0.7 });
        for (let c = 0; c < 6 * s; c++) nz(d, n, { f0: rnd(1500, 4000), hp: 800, amp: rnd(0.2, 0.45), dec: 60, t0: rnd(0.02, dur * 0.45), dur: 0.05 });
      }, 7, 2);
    }
    B.crumble = buf(1.15, (d, n) => {
      nz(d, n, { f0: 700, f1: 80, amp: 0.8, env: (t) => att(t, 0.05) * Math.exp(-t * 2.4) });
      sweep(d, n, { f0: 70, f1: 32, amp: 0.55, dec: 3, sw: 0.8 });
      for (let c = 0; c < 8; c++) nz(d, n, { f0: rnd(600, 2400), hp: 400, amp: rnd(0.2, 0.4), dec: 50, t0: rnd(0.05, 0.85), dur: 0.06 });
    }, 7, 2);
    B.roar = buf(1.35, (d, n) => {
      let p = 0, y = 0, p2 = 0, y2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        let f = t < 0.25 ? 95 + (140 - 95) * t / 0.25 : 140 * Math.pow(60 / 140, (t - 0.25) / 1.1);
        f += 18 * Math.sin(TAU * 23 * t);
        p += f / SR; p2 += (f * 2.02) / SR;
        const fc = t < 0.3 ? 300 + 1500 * t / 0.3 : 1800 * Math.pow(250 / 1800, (t - 0.3) / 1.05);
        const k = lpK(fc); y += k * (saw(p) - y); y2 += k * (y - y2);
        d[i] = (y2 * 0.8 + saw(p2) * 0.08) * att(t, 0.06) * (t > 1.0 ? Math.exp(-(t - 1.0) * 6) : 1);
      }
      nz(d, n, { f0: 900, f1: 400, hp: 250, amp: 0.3, env: (t) => att(t, 0.08) * Math.exp(-t * 1.6) });
    }, 8, 2);
    B.beam = buf(0.62, (d, n) => { sawStack(d, n, { f: 180, det: [1, 1.011], amp: 0.45, a: 0.03, dec: 0.2, sus: 0.8, lp0: 1600, lp1: 1600 }); nz(d, n, { f0: 4000, hp: 2200, amp: 0.25, env: (t) => att(t, 0.03) }); }, 8);
    B.hurt = buf(0.27, (d, n) => { sweep(d, n, { f0: 240, f1: 80, wave: 'saw', amp: 0.4, dec: 8, lp: 1200 }); nz(d, n, { f0: 1800, f1: 200, amp: 0.4, dec: 14 }); sweep(d, n, { f0: 90, f1: 40, amp: 0.55, dec: 10 }); }, 7, 2);
    B.dash = buf(0.26, (d, n) => { nz(d, n, { f0: 600, f1: 4500, hp: 400, amp: 1.4, env: (t) => att(t, 0.02) * Math.exp(-t * 9) }); sweep(d, n, { f0: 300, f1: 120, amp: 0.2, dec: 10 }); }, 8);
    B.whoosh = buf(0.36, (d, n) => nz(d, n, { f0: 400, f1: 2600, hp: 300, amp: 2.2, env: (t) => att(t, 0.1) * Math.exp(-t * 7) }), 8);
    B.click = buf(0.05, (d, n) => { sweep(d, n, { f0: 1200, wave: 'sq', amp: 0.18, dec: 60, lp: 4000 }); sweep(d, n, { f0: 2400, amp: 0.12, dec: 120 }); }, 8);
    B.select = buf(0.18, (d, n) => { sweep(d, n, { f0: 660, wave: 'tri', amp: 0.3, dec: 25, dur: 0.06 }); sweep(d, n, { f0: 990, wave: 'tri', amp: 0.3, dec: 18, t0: 0.06 }); }, 9);
    B.buy = buf(0.32, (d, n) => { [72, 79, 84, 91].forEach((m, i) => sweep(d, n, { f0: mtof(m), wave: 'sq', amp: 0.14, dec: 18, t0: i * 0.04, lp: 4000 })); }, 9);
    B.error = buf(0.2, (d, n) => { sweep(d, n, { f0: 180, f1: 150, wave: 'sq', amp: 0.25, dec: 4, dur: 0.07, lp: 1200 }); sweep(d, n, { f0: 150, f1: 130, wave: 'sq', amp: 0.25, dec: 4, t0: 0.1, dur: 0.08, lp: 1200 }); }, 8);
    B.powerup = buf(0.52, (d, n) => { sweep(d, n, { f0: 200, f1: 1600, wave: 'saw', amp: 0.25, dec: 2, lp: 3000 }); sweep(d, n, { f0: 100, f1: 800, wave: 'sq', amp: 0.14, dec: 2, lp: 1500 }); }, 8);
    B.siren = buf(2.6, (d, n) => { // air-raid siren: slow rise and fall
      let p = 0, p2 = 0, y = 0; const k = lpK(2200);
      for (let i = 0; i < n; i++) {
        const t = i / SR, f = t < 1.2 ? 300 + 420 * Math.sin(t / 1.2 * Math.PI / 2) : 720 - 330 * ((t - 1.2) / 1.4);
        p += f / SR; p2 += f * 1.5 / SR;
        y += k * (saw(p) * 0.7 + tri(p2) * 0.3 - y);
        d[i] = y * 0.42 * att(t, 0.15) * (t > 2.2 ? (2.6 - t) / 0.4 : 1) + Math.sin(TAU * 55 * t) * 0.12 * att(t, 0.1);
      }
    }, 8);
    B.levelup = buf(0.75, (d, n) => {
      [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => fm(d, n, { f: mtof(m), ratio: 1, i0: 1.4, i1: 0.1, idec: 6, amp: 0.22, dec: 5, t0: i * 0.055 }));
      sawStack(d, n, { f: mtof(48), det: [1, 1.01], amp: 0.12, dec: 3, lp0: 900, lp1: 500 });
    }, 10);
    B.chest = buf(1.35, (d, n) => {
      nz(d, n, { f0: 800, f1: 8000, hp: 600, amp: 0.35, env: (t) => att(t, 0.4) * (t > 0.5 ? Math.exp(-(t - 0.5) * 12) : 1) });
      [67, 71, 74, 78, 81].forEach((m, i) => fm(d, n, { f: mtof(m), ratio: 3.5, i0: 1.6, i1: 0.1, idec: 6, amp: 0.2, dec: 3, t0: 0.5 + i * 0.07 }));
      sweep(d, n, { f0: 60, f1: 40, amp: 0.6, dec: 6, t0: 0.5 });
    }, 9);
    return B;
  }

  // =====================================================================
  // playback
  // =====================================================================
  // play one sample: rate = playbackRate, vol, optional cut (seconds) for gated notes
  function play(name, t, rate = 1, vol = 1, out = sfxBus, cut = 0) {
    const b = S?.[name]; if (!b) return 0;
    const src = ctx.createBufferSource();
    src.buffer = b; src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    if (cut > 0) { g.gain.setValueAtTime(vol, t + cut); g.gain.linearRampToValueAtTime(0.0001, t + cut + 0.05); }
    src.connect(g); g.connect(out);
    src.start(t);
    const len = cut > 0 ? Math.min(b.duration / rate, cut + 0.06) : b.duration / rate;
    src.stop(t + len + 0.02);
    return len;
  }
  const BASE = { outlead: 72, synbass: 33, sub: 33, bass: 33, ep: 60, brass: 60, lead: 72, pad: 60, bell: 72, orch: 48, blip: 84, tom: 50 };
  const note = (inst, m, t, vol, out, cut = 0) => play(inst, t, mtof(m) / mtof(BASE[inst] ?? 60), vol, out, cut);

  // ---------- sfx definitions: (t, o, out) -> duration ----------
  const SFX = {
    hit(t, o, out) { return play('hit', t, o.pitch || rnd(0.85, 1.2), 0.9, out); },
    crit(t, o, out) { return play('crit', t, o.pitch || rnd(0.95, 1.1), 1, out); },
    die(t, o, out) { return play('die', t, o.pitch || rnd(0.7, 1.4), 0.9, out); },
    explosion(t, o, out) {
      const s = clamp(o.size || 1, 0.3, 3);
      const k = s < 0.9 ? 'boomS' : s < 1.9 ? 'boomM' : 'boomL';
      return play(k, t, rnd(0.9, 1.08) * (s < 0.5 ? 1.25 : 1), 0.6 + s * 0.15, out);
    },
    crumble(t, o, out) { return play('crumble', t, rnd(0.85, 1.1), 0.9, out); },
    roar(t, o, out) { return play('roar', t, (o.pitch || 1) * rnd(0.97, 1.03), 1, out); },
    laser(t, o, out) { return play('laser', t, o.pitch || rnd(0.9, 1.1), 0.9, out); },
    beam(t, o, out) { const dur = o.dur || 0.6; return play('beam', t, rnd(0.97, 1.03), 0.9, out, dur > 0.6 ? 0 : dur); },
    shoot(t, o, out) { return play('shoot', t, o.pitch || rnd(0.85, 1.2), 0.8, out); },
    missile(t, o, out) { return play('missile', t, rnd(0.9, 1.1), 0.9, out); },
    zap(t, o, out) { return play('zap', t, rnd(0.9, 1.15), 0.9, out); },
    xp(t, o, out) {
      if (ctx.currentTime - xpLast > 0.6) xpChain = 0;
      xpLast = ctx.currentTime; xpChain = Math.min(xpChain + 1, 30);
      const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
      const m = 76 + steps[Math.min(steps.length - 1, Math.floor(xpChain / 2))] + Math.min(12, (o.combo || 0) * 0.25);
      return note('blip', m, t, 0.35, out);
    },
    gold(t, o, out) { return play('gold', t, 1, 0.9, out); },
    heal(t, o, out) { return play('heal', t, 1, 1, out); },
    magnet(t, o, out) { return play('magnet', t, 1, 1, out); },
    bomb(t, o, out) { play('boomL', t, 0.85, 1, out); return play('boomM', t + 0.12, 1.1, 0.7, out) + 0.12; },
    levelup(t, o, out) { return play('levelup', t, 1, 0.9, out); },
    chest(t, o, out) { return play('chest', t, 1, 1, out); },
    siren(t, o, out) { return play('siren', t, 1, 0.75, out); },
    hurt(t, o, out) { return play('hurt', t, rnd(0.9, 1.05), 1, out); },
    dash(t, o, out) { return play('dash', t, rnd(0.95, 1.05), 0.9, out); },
    whoosh(t, o, out) { return play('whoosh', t, rnd(0.9, 1.1), 0.9, out); },
    click(t, o, out) { return play('click', t, 1, 1, out); },
    select(t, o, out) { return play('select', t, 1, 1, out); },
    buy(t, o, out) { return play('buy', t, 1, 1, out); },
    error(t, o, out) { return play('error', t, 1, 1, out); },
    powerup(t, o, out) { return play('powerup', t, 1, 1, out); },
    evolve(t, o, out) { play('powerup', t, 1, 1, out); play('orch', t + 0.4, 1, 0.6, out); return play('levelup', t + 0.45, 1, 1, out) + 0.45; },
    bossdie(t, o, out) {
      play('boomL', t, 0.9, 1, out); play('boomM', t + 0.35, 1, 0.8, out); play('boomL', t + 0.8, 0.75, 1, out);
      [48, 55, 60, 64, 67].forEach((m) => note('brass', m, t + 1.0, 0.12, out, 1.2));
      return 2.4;
    },
    special(t, o, out) {
      const id = o.id || G.player?.def?.id;
      return (SPECIAL[id] || SPECIAL.rex)(t, o, out);
    },
  };
  const SPECIAL = {
    rex: (t, o, out) => { play('roar', t, 1, 1, out); play('boomM', t, 0.6, 0.7, out); return 1.3; },
    brutus: (t, o, out) => { for (let i = 0; i < 4; i++) play('tom', t + i * 0.13, 0.55, 1, out); play('roar', t + 0.1, 1.35, 1, out); return 1.4; },
    lumen: (t, o, out) => { for (let i = 0; i < 10; i++) note('bell', 84 + [0, 3, 7, 10, 12][i % 5] + (i > 4 ? 12 : 0), t + i * 0.05, 0.25, out); play('hatO', t, 0.5, 0.6, out); return 1; },
    titan: (t, o, out) => { play('powerup', t, 0.8, 1, out); [0, 0.15, 0.3].forEach((d) => note('blip', 93, t + 0.6 + d, 0.4, out)); return 1.1; },
    kraka: (t, o, out) => { play('whoosh', t, 0.45, 1, out); for (let i = 0; i < 8; i++) note('blip', 60 + rnd(0, 14), t + rnd(0, 0.9), 0.3, out); play('boomS', t + 0.1, 0.5, 0.8, out); return 1.3; },
    volta: (t, o, out) => { play('zap', t, 1, 1, out); play('zap', t + 0.1, 0.8, 1, out); play('boomM', t + 0.05, 1.4, 0.8, out); return 1.5; },
  };

  // ---------- TV stings (news jingles, alert chimes) ----------
  const STINGS = {
    flash: (t, out) => { [79, 84, 86, 91].forEach((m, i) => note('bell', m, t + i * 0.09, 0.32, out)); note('brass', 67, t + 0.36, 0.22, out, 0.3); note('brass', 72, t + 0.36, 0.18, out, 0.3); return 0.9; },
    alert: (t, out) => { // emergency broadcast chime: rising three-tone, twice, then low brass
      for (let r = 0; r < 2; r++) [76, 81, 85].forEach((m, i) => { note('bell', m, t + r * 0.55 + i * 0.13, 0.4, out); note('blip', m, t + r * 0.55 + i * 0.13, 0.15, out); });
      note('orch', 38, t + 1.15, 0.55, out); return 1.8;
    },
    breaking: (t, out) => { note('orch', 48, t, 0.5, out); [60, 64, 67, 72].forEach((m) => note('brass', m, t + 0.18, 0.13, out, 0.5)); note('bell', 84, t + 0.2, 0.3, out); return 1; },
    onair: (t, out) => {
      note('orch', 48, t, 0.55, out);
      [[60, 0.0, 0.15], [67, 0.18, 0.15], [72, 0.36, 0.5]].forEach(([m, d, l]) => { note('brass', m, t + 0.2 + d, 0.22, out, l); note('brass', m + 4, t + 0.2 + d, 0.14, out, l); });
      note('bell', 84, t + 0.56, 0.3, out); return 1.2;
    },
    offair: (t, out) => { play('static', t, 1, 0.6, out); play('tone1k', t + 0.5, 1, 0.5, out); return 1.6; },
    fanfare: (t, out) => {
      note('orch', 48, t, 0.6, out);
      [[60, 0], [64, 0.15], [67, 0.3], [72, 0.45], [72, 0.75]].forEach(([m, d]) => { note('brass', m, t + d, 0.2, out, 0.25); note('brass', m + 7, t + d, 0.12, out, 0.25); });
      note('orch', 48, t + 0.75, 0.6, out); note('bell', 84, t + 0.8, 0.35, out); return 1.6;
    },
  };
  function sting(name) {
    if (!ctx || ctx.state !== 'running' || !S) return;
    if ((settings().sfx ?? 0.8) <= 0 && (settings().music ?? 0.5) <= 0) return;
    const now = ctx.currentTime;
    if (now - (last['sting_' + name] || -9) < 1.5) return;
    last['sting_' + name] = now;
    try { const d = (STINGS[name] || STINGS.flash)(now + 0.01, stingBus); stingDuckUntil = now + d; audio.setVolumes(); } catch (e) { warnOnce('sting ' + name, e); }
  }

  // per-name throttling: min gap (s) and max per 50 ms window
  const THROTTLE = {
    hit: [0.03, 2], crit: [0.03, 2], die: [0.025, 3], explosion: [0.05, 3], crumble: [0.12, 2],
    shoot: [0.03, 3], laser: [0.04, 2], missile: [0.06, 2], zap: [0.04, 2], xp: [0.03, 2], gold: [0.05, 1],
    hurt: [0.12, 1], siren: [1.5, 1], levelup: [0.3, 1], chest: [0.5, 1], beam: [0.2, 1],
  };
  const PRIORITY = { siren: 1, levelup: 1, chest: 1, hurt: 1, special: 1, bossdie: 1, click: 1, select: 1, buy: 1, roar: 1, evolve: 1, error: 1 };

  function sfx(name, o = {}) {
    if (!ctx || ctx.state !== 'running' || !S) return;
    const def = SFX[name]; if (!def) return;
    if ((settings().sfx ?? 0.8) <= 0) return;
    const now = ctx.currentTime;
    const th = THROTTLE[name];
    if (th) {
      if (now - (last[name] || -1) < th[0]) return;
      const w = win[name] || (win[name] = { t: 0, n: 0 });
      if (now - w.t > 0.05) { w.t = now; w.n = 0; }
      if (w.n >= th[1]) return;
      w.n++;
    }
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i] < now) voices.splice(i, 1);
    if (voices.length >= MAX_VOICES && !PRIORITY[name]) return;
    last[name] = now;
    let out = sfxBus;
    if (o.vol != null && o.vol !== 1) { out = ctx.createGain(); out.gain.value = o.vol; out.connect(sfxBus); }
    try {
      const dur = def(now + 0.005, o, out) || 0.2;
      voices.push(now + dur);
    } catch (e) { warnOnce('sfx ' + name, e); } // never let audio break the game
  }

  // ---------- helicopter rotor bed (the news chopper filming the attack) ----------
  function makeRotor() {
    // 2 s loop with exactly 23 blade slaps (11.5 Hz) and whole-cycle turbine whine: seamless
    const b = buf(2, (d, n) => {
      const per = n / 23;
      for (let k = 0; k < 23; k++) {
        const s = Math.floor(k * per);
        for (let i = 0; i < per * 0.7 && s + i < n; i++) {
          const t = i / SR;
          d[s + i] += Math.sin(TAU * (70 * t - 20 * t * t)) * 0.55 * Math.exp(-t * 38) + (Math.random() * 2 - 1) * 0.22 * Math.exp(-t * 60);
        }
      }
      let y = 0; const kk = lpK(500);
      for (let i = 0; i < n; i++) { y += kk * (Math.random() * 2 - 1 - y); d[i] += y * 0.5 + Math.sin(TAU * 1400 * i / SR) * 0.025; }
    }, 8, 2);
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    const gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(lp); lp.connect(gain); gain.connect(sfxBus);
    src.start();
    return { src, gain, level: 0, drift: 0 };
  }
  function updateRotor() {
    const st = G.state;
    const want = st === 'play' ? 0.16 : (st === 'levelup' || st === 'chest' || st === 'paused') ? 0.06 : 0;
    if (!rotor && want > 0) { try { rotor = makeRotor(); } catch (e) { warnOnce('rotor', e); rotor = { level: 0, failed: true }; } }
    if (!rotor || rotor.failed) return;
    if (Math.abs(want - rotor.level) > 0.001) {
      rotor.level = want;
      rotor.gain.gain.setTargetAtTime(want, ctx.currentTime, 0.4);
    }
    // the chopper banks around: slow pitch drift
    rotor.drift += 0.025;
    if (want > 0) rotor.src.playbackRate.setTargetAtTime(1 + Math.sin(rotor.drift * 0.21) * 0.035 + Math.sin(rotor.drift * 0.057) * 0.02, ctx.currentTime, 0.3);
  }

  // =====================================================================
  // music: step sequencer over the samples (16ths, 4 bars per loop)
  // =====================================================================
  // chords per bar: [[step, bassMidi, [voicing...]], ...]
  // royal-road city-pop changes in Db: Gbmaj9 - Ab13 - Fm9 - Bbm9 | Gbmaj9 - Ab13 - Fm7 Bb7b9 - Ebm9 Ab13
  const ROYAL = [
    [[0, 42, [58, 61, 65, 68]]], [[0, 44, [54, 60, 63, 65]]], [[0, 41, [56, 60, 63, 67]]], [[0, 46, [56, 60, 61, 65]]],
    [[0, 42, [58, 61, 65, 68]]], [[0, 44, [54, 60, 63, 65]]], [[0, 41, [56, 60, 63, 65]], [8, 46, [56, 59, 62, 65]]], [[0, 39, [54, 58, 61, 65]], [8, 44, [54, 60, 63, 65]]]];
  const ROYAL_MEL = [
    [[0, 77, 3], [3, 75, 3], [6, 73, 2], [8, 72, 4], [12, 73, 2], [14, 75, 2]], [[0, 77, 6], [6, 80, 2], [8, 77, 4], [12, 75, 4]],
    [[0, 72, 3], [3, 75, 3], [6, 77, 2], [8, 80, 6], [14, 79, 2]], [[0, 77, 8], [8, 73, 4], [12, 75, 4]],
    [[0, 77, 3], [3, 75, 3], [6, 73, 2], [8, 72, 4], [12, 70, 2], [14, 72, 2]], [[0, 73, 4], [4, 75, 4], [8, 77, 2], [10, 80, 2], [12, 82, 4]],
    [[0, 80, 4], [4, 79, 2], [6, 77, 2], [8, 74, 4], [12, 77, 4]], [[0, 75, 6], [6, 73, 2], [8, 72, 8]]];
  // chords per bar: [[step, bassMidi, [voicing...]], ...]; verb = reverb send
  const TRACKS = {
    // test card: slow late-night Rhodes over the royal road
    title: { bpm: 84, swing: 0.14, verb: 0.55, bars: ROYAL, mel: ROYAL_MEL },
    // run: deep, groovy neon-night city pop / future funk, layered by intensity
    run: { bpm: 104, swing: 0.1, verb: 0.3, bars: ROYAL, mel: ROYAL_MEL },
    // night: original dark outrun / night-drive theme. Bbm - Gbmaj7 - Dbadd9 - Ab, two bars each
    night: { bpm: 94, swing: 0, verb: 0.42, bars: [
      [[0, 34, [53, 58, 61, 65]]], [[0, 34, [53, 58, 61, 65]]], [[0, 30, [54, 58, 61, 65]]], [[0, 30, [54, 58, 61, 65]]],
      [[0, 37, [56, 61, 63, 65]]], [[0, 37, [56, 61, 63, 65]]], [[0, 32, [56, 60, 63, 68]]], [[0, 32, [56, 60, 63, 67]], [8, 32, [56, 60, 63, 65]]]],
      mel: [[[0, 77, 6], [6, 73, 2], [8, 72, 8]], [[0, 73, 4], [4, 72, 4], [8, 70, 8]], [[0, 70, 6], [6, 73, 2], [8, 77, 8]], [[0, 75, 8], [8, 73, 8]],
        [[0, 77, 6], [6, 75, 2], [8, 73, 8]], [[0, 80, 8], [8, 77, 8]], [[0, 75, 6], [6, 72, 2], [8, 75, 8]], [[0, 77, 12], [12, 75, 4]]] },
    // boss: driving D minor, Dm - Bb - C - A7
    boss: { bpm: 132, swing: 0, verb: 0.2, bars: [
      [[0, 38, [62, 65, 69]]], [[0, 34, [62, 65, 70]]], [[0, 36, [60, 64, 67]]], [[0, 33, [61, 64, 67, 69]]]],
      mel: [[[0, 74, 2], [2, 77, 2], [4, 81, 4], [8, 79, 2], [10, 77, 2], [12, 76, 4]], [[0, 77, 4], [4, 74, 4], [8, 70, 4], [12, 74, 4]],
        [[0, 76, 2], [2, 79, 2], [4, 84, 4], [8, 82, 2], [10, 81, 2], [12, 79, 4]], [[0, 81, 6], [6, 79, 2], [8, 76, 4], [12, 73, 4]]] },
    // off-air: slow, sad, Am9 - Fmaj7 - Dm9 - E7sus
    over: { bpm: 70, swing: 0.1, verb: 0.6, bars: [
      [[0, 45, [60, 64, 67, 71]]], [[0, 41, [57, 60, 64, 67]]], [[0, 38, [57, 60, 64, 65]]], [[0, 40, [57, 59, 62, 64]]]],
      mel: [[[0, 76, 8], [8, 72, 8]], [[0, 74, 8], [8, 69, 8]], [[0, 72, 8], [8, 69, 8]], [[0, 71, 16]]] },
    // special report: bright fanfare, C - F/C - G/B - C
    win: { bpm: 118, swing: 0.06, verb: 0.3, bars: [
      [[0, 36, [60, 64, 67, 72]]], [[0, 36, [60, 65, 69, 72]]], [[0, 35, [59, 62, 67, 71]]], [[0, 36, [60, 64, 67, 72]], [8, 43, [59, 62, 65, 67]]]],
      mel: [[[0, 72, 4], [4, 76, 4], [8, 79, 6], [14, 77, 2]], [[0, 77, 4], [4, 81, 4], [8, 84, 8]], [[0, 83, 4], [4, 79, 4], [8, 74, 6], [14, 76, 2]], [[0, 72, 12], [12, 74, 4]]] },
  };
  // [step, offset from (root - 12), vel, length in 16ths]: syncopated octave-jumping groove
  const RUN_BASS = [[0, 0, 1, 2.5], [3, 0, 0.42, 0.8], [4, 12, 0.7, 0.9], [6, 0, 0.8, 1.2], [8, 0, 0.9, 2], [10, 12, 0.62, 0.9], [11, 10, 0.5, 0.9], [13, 7, 0.6, 1], [14, 12, 0.72, 1.4]];

  function runIntensity() {
    const r = G.run; if (!r) return 0.3;
    const timeI = Math.min(1, r.time / 720);
    const crowd = Math.min(1, (G.enemies?.list?.length || 0) / 220);
    return Math.min(1, 0.12 + timeI * 0.7 + crowd * 0.25);
  }
  function chordAt(d, bar, st) {
    const cs = d.bars[bar]; let c = cs[0];
    for (const x of cs) if (x[0] <= st) c = x;
    return c;
  }

  function playStep(c, t) {
    const d = c.def, out = c.bus, st = c.step % 16, nb = d.bars.length, bar = Math.floor(c.step / 16) % nb, loop = Math.floor(c.step / (16 * nb));
    const pump = c.pump, lead = c.lead;
    const duckKick = (t2, depth = 0.45) => { pump.gain.setValueAtTime(1 - depth, t2); pump.gain.setTargetAtTime(1, t2 + 0.03, 0.085); };
    const sp = 60 / d.bpm / 4; // seconds per 16th
    const [cs, root, voicing] = chordAt(d, bar, st);
    const changed = cs === st;
    const mel = d.mel[bar % d.mel.length];
    const melAt = (lv, inst, oct = 0, gate = 0.9) => { for (const [s, m, l] of mel) if (s === st) note(inst, m + oct, t, lv, lead, sp * l * gate); };
    const name = c.name;
    if (name === 'title') {
      if (changed) {
        for (const m of voicing) note('ep', m, t + rnd(0, 0.025), 0.1, pump, sp * (d.bars[bar].length === 1 ? 15 : 7.5));
        note('sub', root - 12, t, 0.3, out, sp * 7); note('synbass', root - 12, t, 0.22, out, sp * 3);
      }
      if (st === 10 && d.bars[bar].length === 1) note('synbass', root, t, 0.16, out, sp * 1.2);
      if (st === 0 || st === 10) { play('kick', t, 0.92, 0.4, out); duckKick(t, 0.3); }
      if (st === 4 || st === 12) play('chk', t, 1.3, 0.22, pump);
      play('shaker', t, rnd(0.95, 1.05), st % 2 ? 0.05 : 0.09, out);
      if (st === 0 && bar % 4 === 0) note('pad', 72, t, 0.07, pump, sp * 60);
      if (loop % 2 === 1) melAt(0.1, 'lead', 0, 0.85); else melAt(0.16, 'bell', 0);
    } else if (name === 'run') {
      const I = runIntensity(); c.I = I;
      const four = I > 0.32;
      // drums: broken beat early, four-on-the-floor once the city is on fire
      if (four ? st % 4 === 0 : (st === 0 || st === 7 || st === 10)) { play('kick', t, 0.95, st === 0 ? 0.72 : 0.6, out); duckKick(t, four ? 0.5 : 0.35); }
      if (four && I > 0.6 && st === 14 && bar % 2 === 1) play('kick', t, 0.95, 0.4, out);
      if (I > 0.16 && (st === 4 || st === 12)) { play('snare', t, 0.92, 0.36, pump); play('clap', t, 1, I > 0.45 ? 0.3 : 0.16, pump); }
      if (I > 0.85 && st === 15 && bar % 4 === 3) play('snare', t, 1.1, 0.22, out);
      play('shaker', t, rnd(0.95, 1.05), (st % 2 ? 0.05 : 0.09) * (0.7 + I * 0.6), out);
      if (I > 0.36 && st % 4 === 2) play('hatO', t, 1.05, 0.11, out);
      // deep synth bass groove + sub on the downbeat
      for (const [s2, off, v, l] of RUN_BASS) if (s2 === st) note('synbass', root - 12 + off, t, 0.46 * v, out, sp * l);
      if (changed) note('sub', root - 12, t, 0.34, out, sp * (d.bars[bar].length === 1 ? 6 : 4));
      // Rhodes comping on the off-beats (pumped), funk guitar chicks
      if (I > 0.12 && (st === 2 || st === 6 || st === 11 || (bar % 2 === 1 && st === 14))) for (const m of voicing) note('ep', m, t + rnd(0, 0.012), 0.075, pump, sp * 1.6);
      if (I > 0.42 && st % 4 === 2) play('chk', t, rnd(0.97, 1.03), 0.18, out);
      // lush pad early, brass stabs later, melody (with tape delay) at high intensity
      if (I < 0.6 && changed) for (const m of voicing) note('pad', m, t, 0.055, pump, sp * (d.bars[bar].length === 1 ? 15 : 7.5));
      if (I > 0.55 && ((st === 0 && bar % 2 === 0) || (st === 14 && bar % 4 === 3))) for (const m of voicing) note('brass', m + 12, t, 0.07, pump, sp * 1.6);
      if (I > 0.7) melAt(0.14, 'lead', 0);
      else if (I > 0.45 && loop % 2 === 1) melAt(0.12, 'bell', 0);
      if (I > 0.9 && st === 0 && bar === 0) note('orch', 42 + 12, t, 0.3, out);
    } else if (name === 'night') {
      const I = runIntensity(); c.I = I;
      // drums: straight, heavy; big gated snare on 2 and 4
      if (st === 0 || st === 8 || (I > 0.5 && st === 10 && bar % 2 === 1)) { play('kick', t, 0.9, 0.75, out); duckKick(t, 0.55); }
      if (I > 0.14 && (st === 4 || st === 12)) play('bigsnare', t, 1, 0.5, out);
      if (st % 2 === 0) play('hatC', t, 0.9, st % 4 === 2 ? 0.13 : 0.07, out);
      if (I > 0.6 && st % 2 === 1) play('hatC', t, 1, 0.05, out);
      if (I > 0.85 && bar % 4 === 3 && st >= 12) play('tom', t, [1.3, 1.15, 1, 0.85][st - 12], 0.4, out);
      // pulsing 8th-note bass, accent on the beat, octave lift at the end of each bar pair
      if (st % 2 === 0) note('synbass', root + (bar % 2 === 1 && st >= 12 ? 12 : 0), t, st % 4 === 0 ? 0.5 : 0.36, out, sp * 1.5);
      if (changed && bar % 2 === 0) note('sub', root, t, 0.32, out, sp * 28);
      // wide pad held over each two-bar chord
      if (changed && (bar % 2 === 0 || cs === 8)) for (const m of voicing) note('pad', m, t, 0.07, pump, sp * (cs === 8 ? 8 : 31));
      if (changed && bar % 2 === 0) note('pad', voicing[0] - 12, t, 0.05, pump, sp * 31);
      // shimmering 16th arpeggio over chord tones
      if (I > 0.4) { const arp = [0, 1, 2, 3, 2, 1]; const m = voicing[arp[st % arp.length]] + 12; note('lead', m, t, 0.045 + I * 0.03, lead, sp * 0.8); }
      // the saw lead sings the melody
      if (I > 0.62) melAt(0.13, 'outlead', 0, 0.95);
      else if (I > 0.3 && loop % 2 === 1) melAt(0.1, 'outlead', -12, 0.95);
      if (I > 0.9 && st === 0 && bar === 0) note('orch', 46, t, 0.3, out);
    } else if (name === 'boss') {
      if (st % 4 === 0) { play('kick', t, 1, 0.7, out); duckKick(t, 0.45); }
      if (st === 4 || st === 12) { play('snare', t, 1, 0.45, out); play('clap', t, 1, 0.25, pump); }
      if (bar === 3 && st >= 12) play('tom', t, [1.3, 1.15, 1, 0.85][st - 12], 0.5, out);
      play('hatC', t, 1, st % 2 ? 0.08 : 0.16, out);
      if (st % 2 === 0) note('synbass', root - 12 + (st % 4 === 2 ? 12 : 0), t, 0.42, out, sp * 1.5);
      if (st === 0) note('sub', root - 12, t, 0.3, out, sp * 3);
      if (st === 0 || st === 3 || st === 6 || (st === 10 && bar % 2 === 1)) for (const m of voicing) note('brass', m, t, 0.09, pump, sp * (st === 6 ? 2.5 : 1.2));
      if (st === 0 && (bar === 0 || bar === 2)) note('orch', root + 12, t, 0.4, out);
      melAt(0.15, 'lead', 0, 0.8);
    } else if (name === 'over') {
      if (changed) { for (const m of voicing) note('ep', m, t, 0.1, out, sp * 15); note('pad', voicing[0], t, 0.06, out, sp * 15); note('bass', root, t, 0.3, out, sp * 12); }
      melAt(0.14, 'bell', 0);
    } else if (name === 'win') {
      if (st % 4 === 0) play('kick', t, 1, 0.6, out);
      if (st === 4 || st === 12) play('snare', t, 1, 0.4, out);
      if (st % 2 === 1) play('hatC', t, 1, 0.1, out);
      if (st % 2 === 0) note('bass', root + (st % 8 === 6 ? 12 : 0), t, 0.42, out, sp * 1.5);
      if (changed) for (const m of voicing) note('brass', m, t, 0.08, out, sp * 3);
      if (st === 8) for (const m of voicing) note('ep', m + 12, t, 0.06, out, sp * 2);
      if (st === 0 && bar === 0) note('orch', 60, t, 0.35, out);
      melAt(0.15, 'lead', 0);
    }
  }

  function schedule() {
    if (!ctx || ctx.state !== 'running') return;
    // duck music while the game is frozen on a menu during a run, and under TV stings
    const want = ((G.state === 'paused' || G.state === 'levelup' || G.state === 'chest') ? 0.45 : 1) * (ctx.currentTime < stingDuckUntil ? 0.45 : 1);
    if (want !== duck) { duck = want; audio.setVolumes(); }
    updateRotor();
    if (wantTrack === 'run' && cur) {
      const tg = resolve('run');
      if (cur.name !== tg) { startTrack(tg); G.events?.emit?.('musicChange', tg); }
    }
    if (!cur) return;
    const ahead = ctx.currentTime + 0.12;
    while (cur.next < ahead) {
      try { playStep(cur, cur.next); } catch (e) { warnOnce('music ' + cur.name, e); }
      const sp = 60 / cur.def.bpm / 4;
      // swing: even 16ths are pushed late, odd ones pulled early, so each pair stays in time
      const sw = (cur.def.swing || 0) * sp;
      cur.next += cur.step % 2 === 0 ? sp + sw : sp - sw;
      cur.step++;
    }
  }

  // the run's "radio": 0 AUTO (city groove, night drive from 7:00), 1 CITY, 2 NIGHT
  const RADIO_AUTO_AT = 420;
  function resolve(name) {
    if (name !== 'run') return name;
    const r = +(settings().radio ?? 0);
    return r === 1 ? 'run' : r === 2 ? 'night' : ((G.run?.time || 0) >= RADIO_AUTO_AT ? 'night' : 'run');
  }

  function startTrack(name) {
    if (!ctx) return;
    if (cur) {
      const old = cur.bus;
      old.gain.cancelScheduledValues(ctx.currentTime);
      old.gain.setValueAtTime(old.gain.value, ctx.currentTime);
      old.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
      const oc = cur;
      setTimeout(() => { for (const nd of [oc.bus, oc.send, oc.lead]) { try { nd?.disconnect(); } catch (e) { /* */ } } }, 1500);
      cur = null;
    }
    if (!name || !TRACKS[name]) return;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.5);
    bus.connect(musicBus);
    const def = TRACKS[name];
    const pump = ctx.createGain(); pump.connect(bus);       // side-chained: dips on every kick
    const lead = ctx.createGain(); lead.connect(pump);      // melody: also feeds the tape delay
    let send = null;
    if (verbIn) { send = ctx.createGain(); send.gain.value = def.verb ?? 0.3; bus.connect(send); send.connect(verbIn); }
    if (dlyIn) { const ls = ctx.createGain(); ls.gain.value = 0.5; lead.connect(ls); ls.connect(dlyIn); dly.delayTime.setValueAtTime(60 / def.bpm * 0.75, ctx.currentTime); }
    cur = { name, def, bus, pump, lead, send, step: 0, next: ctx.currentTime + 0.08 };
  }

  const audio = {
    sfx,
    sting,
    get track() { return wantTrack; },
    get ctx() { return ctx; },
    names: Object.keys(SFX),
    _debug: { get samples() { return S; }, get master() { return master; } }, // test hook (tools)
    music(name) {
      if (name === wantTrack && (cur?.name === resolve(name) || !ctx)) return;
      wantTrack = name || null;
      if (ctx && ctx.state === 'running') startTrack(resolve(wantTrack));
    },
    unlock() {
      if (!init()) return;
      const go = () => { if (wantTrack && cur?.name !== resolve(wantTrack)) startTrack(resolve(wantTrack)); };
      if (ctx.state !== 'running') ctx.resume().then(go).catch(() => {}); else go();
    },
    setVolumes() {
      if (!ctx) return;
      const s = settings();
      const t = ctx.currentTime;
      sfxBus.gain.setTargetAtTime(Math.max(0, s.sfx ?? 0.8), t, 0.02);
      stingBus.gain.setTargetAtTime(Math.max(0, Math.max(s.sfx ?? 0.8, s.music ?? 0.5)) * 0.9, t, 0.02);
      musicBus.gain.setTargetAtTime(Math.max(0, (s.music ?? 0.5)) * 0.8 * duck, t, 0.08);
    },
  };

  // unlock on first gesture (and keep trying: iOS can re-suspend)
  const gesture = () => audio.unlock();
  for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, gesture, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
  });

  // ---------- game events ----------
  const ev = G.events;
  ev.on('enemyHit', (e, amount, info) => {
    if (info?.crit) sfx('crit'); else sfx('hit', { vol: e?.boss ? 1 : 0.8 });
  });
  ev.on('enemyKilled', (e) => {
    if (e?.silent) return;
    if (e?.boss) return; // bossKilled handles it
    if (e?.elite) sfx('explosion', { size: 1 });
    else sfx('die', { pitch: (1.4 - Math.min(1, (e?.def?.r || 0.8) / 3)) * rnd(0.8, 1.25) });
  });
  ev.on('buildingDown', () => sfx('crumble'));
  ev.on('playerHit', () => sfx('hurt'));
  ev.on('levelUp', () => sfx('levelup'));
  ev.on('chestOpened', () => sfx('chest'));
  ev.on('weaponEvolved', () => sfx('evolve'));
  ev.on('special', () => sfx('special'));
  ev.on('dash', () => sfx('dash'));
  ev.on('waveEvent', () => sting('flash'));
  ev.on('bossSpawned', () => {
    sting('alert');
    setTimeout(() => sfx('siren'), 1200);
    if (G.state === 'play' || G.state === 'levelup' || G.state === 'chest') audio.music('boss');
  });
  ev.on('bossKilled', (e) => {
    sfx('bossdie');
    if (e?.def?.final) return; // main.js switches to 'win'
    setTimeout(() => sting('breaking'), 1300);
    const alive = (G.enemies?.bosses || []).some((b) => b !== e && !b.dead);
    if (!alive && wantTrack === 'boss') audio.music('run');
  });
  ev.on('pickup', (p) => {
    const k = p?.kind;
    if (k === 'xp') sfx('xp', { combo: G.run?.combo || 0 });
    else if (k === 'gold') sfx('gold');
    else if (k === 'heal') sfx('heal');
    else if (k === 'magnet') sfx('magnet');
    else if (k === 'bomb') sfx('bomb');
  });
  ev.on('runStart', () => { xpChain = 0; sting('onair'); });
  ev.on('runEnd', (won) => sting(won ? 'fanfare' : 'offair'));

  wantTrack = 'title';
  G.audio = audio;
  return audio;
}
