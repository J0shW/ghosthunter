// Sound. OWNER: ui & audio agent. Fully procedural Web Audio (no files).
// Interface:
//   G.audio.sfx(name, opts)   opts: { vol, pitch, size, x, z, combo, id }
//   G.audio.music(track|null) 'title' | 'run' | 'boss' | 'over' | 'win'
//   G.audio.unlock()          called automatically on the first pointer/key gesture
//   G.audio.setVolumes()      re-read G.save.settings.sfx / .music (0..1)
// SFX names: hit, crit, die, explosion (opts.size 0.3..3), crumble, roar, laser, beam,
//   shoot, missile, zap, xp, gold, heal, magnet, bomb, levelup, chest, siren, hurt,
//   dash, click, select, buy, error, special (uses the player's character), bossdie,
//   evolve, powerup, whoosh.
// Many sounds also play by themselves from G.events (hits, kills, buildings, pickups...),
// throttled so hordes don't turn into noise. Music switches to 'boss' on bossSpawned and
// back to 'run' when the last boss dies.

import { G } from '../core/game.js';

const MAX_VOICES = 30;

export function createAudio() {
  let ctx = null, master, comp, sfxBus, musicBus, noiseBuf = null;
  const voices = [];          // end times of active voices
  const last = {};            // name -> last play time (ctx time)
  const win = {};             // name -> {t, n} per-window counts
  let xpChain = 0, xpLast = 0;

  // ---------- music state ----------
  let wantTrack = null;       // track requested (even before unlock)
  let cur = null;             // { name, def, bus, step, next }
  let schedTimer = null;
  let duck = 1;

  const settings = () => G.save?.settings || { sfx: 0.8, music: 0.5 };

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = 0.9;
    sfxBus = ctx.createGain(); musicBus = ctx.createGain();
    sfxBus.connect(comp); musicBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    audio.setVolumes();
    schedTimer = setInterval(schedule, 25);
    return true;
  }

  // ---------- building blocks ----------
  function envGain(t, a, peak, dur, dest) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(dest);
    return g;
  }
  // oscillator with pitch sweep f0 -> f1
  function tone(type, f0, f1, t, dur, vol, dest, o = {}) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + (o.sweep || dur));
    if (o.detune) osc.detune.value = o.detune;
    let out = envGain(t, o.a || 0.005, vol, dur, dest);
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = o.q || 1; f.connect(out); out = f; }
    osc.connect(out);
    osc.start(t); osc.stop(t + dur + 0.05);
    return osc;
  }
  // filtered noise burst with filter sweep
  function noise(t, dur, vol, dest, o = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    src.playbackRate.value = o.rate || 1;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'lowpass';
    f.frequency.setValueAtTime(o.f0 || 2000, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    f.Q.value = o.q || 0.8;
    const g = envGain(t, o.a || 0.004, vol, dur, dest);
    src.connect(f); f.connect(g);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
    return src;
  }
  const warned = {};
  const warnOnce = (k, e) => { if (!warned[k]) { warned[k] = 1; console.warn('audio:', k, e?.message || e); } };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // ---------- sfx definitions: (t, o, out) ----------
  const SFX = {
    hit(t, o, out) {
      const p = o.pitch || rnd(0.85, 1.2);
      noise(t, 0.05, 0.22, out, { type: 'bandpass', f0: 2600 * p, f1: 900, q: 1.2 });
      tone('square', 320 * p, 110 * p, t, 0.06, 0.08, out);
      return 0.07;
    },
    crit(t, o, out) {
      const p = o.pitch || rnd(0.95, 1.1);
      noise(t, 0.07, 0.25, out, { type: 'bandpass', f0: 3800 * p, f1: 1200, q: 2 });
      tone('triangle', 1500 * p, 700 * p, t, 0.12, 0.13, out);
      tone('square', 420 * p, 140, t, 0.08, 0.08, out);
      return 0.12;
    },
    die(t, o, out) {
      const p = o.pitch || rnd(0.7, 1.4);
      tone('square', 520 * p, 70 * p, t, 0.13, 0.08, out, { lp: 2400 });
      noise(t, 0.12, 0.14, out, { f0: 3000 * p, f1: 300 });
      return 0.13;
    },
    explosion(t, o, out) {
      const s = Math.min(3, Math.max(0.3, o.size || 1));
      const dur = 0.35 + s * 0.35;
      noise(t, dur, 0.35 + s * 0.12, out, { f0: 900 + s * 500, f1: 60, q: 0.7 });
      noise(t, dur * 0.4, 0.2, out, { type: 'highpass', f0: 2500, f1: 800 });
      tone('sine', 110 / Math.sqrt(s), 28, t, dur * 0.8, 0.5 + s * 0.1, out);
      return dur;
    },
    crumble(t, o, out) {
      const dur = 1.1;
      noise(t, dur, 0.3, out, { f0: 700, f1: 80, a: 0.05, rate: 0.6 });
      tone('sine', 70, 32, t, 0.8, 0.35, out);
      for (let i = 0; i < 6; i++) noise(t + rnd(0.05, 0.8), 0.06, rnd(0.08, 0.16), out, { type: 'bandpass', f0: rnd(500, 2200), q: 3 });
      return dur;
    },
    roar(t, o, out) {
      const p = o.pitch || 1, dur = 1.3;
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(95 * p, t);
      osc.frequency.linearRampToValueAtTime(140 * p, t + 0.25);
      osc.frequency.exponentialRampToValueAtTime(60 * p, t + dur);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 23; const lg = ctx.createGain(); lg.gain.value = 18;
      lfo.connect(lg); lg.connect(osc.frequency);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
      f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(1800, t + 0.3); f.frequency.exponentialRampToValueAtTime(250, t + dur);
      const g = envGain(t, 0.06, 0.5, dur, out);
      osc.connect(f); f.connect(g);
      osc.start(t); osc.stop(t + dur + 0.05); lfo.start(t); lfo.stop(t + dur + 0.05);
      tone('sawtooth', 190 * p, 120 * p, t, dur * 0.8, 0.12, out, { lp: 1200, detune: 15 });
      noise(t, dur, 0.22, out, { type: 'bandpass', f0: 600, f1: 300, q: 1.5, a: 0.08 });
      return dur;
    },
    laser(t, o, out) {
      const p = o.pitch || rnd(0.9, 1.1);
      tone('sawtooth', 1600 * p, 260 * p, t, 0.16, 0.12, out, { lp: 4000 });
      tone('square', 2400 * p, 600 * p, t, 0.1, 0.05, out);
      return 0.16;
    },
    beam(t, o, out) {
      const dur = o.dur || 0.6;
      tone('sawtooth', 180, 160, t, dur, 0.14, out, { lp: 1600, q: 4, a: 0.03 });
      tone('sawtooth', 182, 162, t, dur, 0.1, out, { lp: 2600, detune: 20, a: 0.03 });
      noise(t, dur, 0.12, out, { type: 'bandpass', f0: 3000, f1: 1800, q: 2, a: 0.03 });
      return dur;
    },
    shoot(t, o, out) {
      const p = o.pitch || rnd(0.85, 1.2);
      tone('square', 900 * p, 220 * p, t, 0.07, 0.07, out, { lp: 3000 });
      noise(t, 0.04, 0.1, out, { type: 'highpass', f0: 3000 });
      return 0.07;
    },
    missile(t, o, out) {
      noise(t, 0.45, 0.18, out, { type: 'bandpass', f0: 500, f1: 3000, q: 3 });
      tone('sine', 900, 1800, t, 0.4, 0.05, out);
      return 0.45;
    },
    zap(t, o, out) {
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      for (let i = 0; i < 8; i++) osc.frequency.setValueAtTime(rnd(300, 2400), t + i * 0.02);
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 600;
      const g = envGain(t, 0.002, 0.12, 0.17, out);
      osc.connect(f); f.connect(g); osc.start(t); osc.stop(t + 0.2);
      noise(t, 0.12, 0.12, out, { type: 'highpass', f0: 5000 });
      return 0.17;
    },
    xp(t, o, out) {
      if (ctx.currentTime - xpLast > 0.6) xpChain = 0;
      xpLast = ctx.currentTime; xpChain = Math.min(xpChain + 1, 30);
      const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
      const m = 76 + steps[Math.min(steps.length - 1, Math.floor(xpChain / 2))] + Math.min(12, (o.combo || 0) * 0.25);
      tone('triangle', mtof(m), mtof(m) * 1.02, t, 0.08, 0.09, out);
      tone('sine', mtof(m + 12), 0, t, 0.05, 0.03, out);
      return 0.08;
    },
    gold(t, o, out) {
      tone('square', 1320, 0, t, 0.06, 0.05, out, { lp: 5000 });
      tone('square', 1760, 0, t + 0.06, 0.14, 0.05, out, { lp: 5000 });
      tone('sine', 3520, 0, t + 0.06, 0.12, 0.03, out);
      return 0.2;
    },
    heal(t, o, out) {
      [0, 4, 7, 12].forEach((s, i) => tone('triangle', mtof(72 + s), 0, t + i * 0.05, 0.18, 0.08, out));
      return 0.35;
    },
    magnet(t, o, out) {
      tone('sine', 200, 1400, t, 0.5, 0.12, out);
      tone('triangle', 300, 2100, t, 0.5, 0.05, out);
      return 0.5;
    },
    bomb(t, o, out) { return SFX.explosion(t, { size: 3 }, out); },
    levelup(t, o, out) {
      const seq = [60, 64, 67, 72, 76, 79, 84];
      seq.forEach((m, i) => { tone('square', mtof(m), 0, t + i * 0.055, 0.16, 0.05, out, { lp: 3500 }); tone('triangle', mtof(m + 12), 0, t + i * 0.055, 0.2, 0.05, out); });
      tone('sawtooth', mtof(48), mtof(60), t, 0.5, 0.05, out, { lp: 900 });
      return 0.6;
    },
    chest(t, o, out) {
      noise(t, 0.9, 0.12, out, { type: 'bandpass', f0: 800, f1: 8000, q: 4, a: 0.4 });
      [0, 4, 7, 11, 14].forEach((s, i) => tone('triangle', mtof(67 + s), 0, t + 0.5 + i * 0.07, 0.6, 0.06, out));
      tone('sine', 60, 40, t + 0.5, 0.5, 0.4, out);
      return 1.3;
    },
    siren(t, o, out) {
      const dur = 2.4;
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 2.5;
      const lg = ctx.createGain(); lg.gain.value = 140; osc.frequency.value = 660;
      lfo.connect(lg); lg.connect(osc.frequency);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
      const g = envGain(t, 0.05, 0.13, dur, out);
      osc.connect(f); f.connect(g); osc.start(t); osc.stop(t + dur + 0.05); lfo.start(t); lfo.stop(t + dur + 0.05);
      tone('sine', 55, 50, t, dur, 0.3, out, { a: 0.1 });
      return dur;
    },
    hurt(t, o, out) {
      tone('sawtooth', 240, 80, t, 0.25, 0.2, out, { lp: 1200 });
      noise(t, 0.15, 0.2, out, { f0: 1800, f1: 200 });
      tone('sine', 90, 40, t, 0.2, 0.35, out);
      return 0.25;
    },
    dash(t, o, out) {
      noise(t, 0.25, 0.2, out, { type: 'bandpass', f0: 600, f1: 4000, q: 1.5, a: 0.02 });
      tone('sine', 300, 120, t, 0.2, 0.08, out);
      return 0.25;
    },
    whoosh(t, o, out) { noise(t, 0.35, 0.15, out, { type: 'bandpass', f0: 400, f1: 2500, q: 2, a: 0.1 }); return 0.35; },
    click(t, o, out) { tone('sine', 1100, 700, t, 0.04, 0.1, out); tone('square', 2200, 0, t, 0.015, 0.02, out); return 0.05; },
    select(t, o, out) { tone('triangle', 660, 0, t, 0.06, 0.1, out); tone('triangle', 990, 0, t + 0.06, 0.1, 0.1, out); return 0.16; },
    buy(t, o, out) { [0, 7, 12, 19].forEach((s, i) => tone('square', mtof(72 + s), 0, t + i * 0.04, 0.1, 0.05, out, { lp: 4000 })); return 0.3; },
    error(t, o, out) { tone('square', 180, 140, t, 0.18, 0.08, out, { lp: 1200 }); return 0.18; },
    powerup(t, o, out) { tone('sawtooth', 200, 1600, t, 0.5, 0.08, out, { lp: 3000 }); tone('square', 100, 800, t, 0.5, 0.05, out, { lp: 1500 }); return 0.5; },
    evolve(t, o, out) { SFX.powerup(t, o, out); return SFX.levelup(t + 0.4, o, out) + 0.4; },
    bossdie(t, o, out) {
      SFX.explosion(t, { size: 3 }, out); SFX.explosion(t + 0.35, { size: 2 }, out); SFX.explosion(t + 0.8, { size: 3 }, out);
      [48, 55, 60, 64, 67].forEach((m) => tone('sawtooth', mtof(m), 0, t + 1, 1.6, 0.04, out, { lp: 1800, a: 0.2 }));
      return 2.6;
    },
    special(t, o, out) {
      const id = o.id || G.player?.def?.id;
      return (SPECIAL[id] || SPECIAL.rex)(t, o, out);
    },
  };
  const SPECIAL = {
    rex: (t, o, out) => { SFX.roar(t, {}, out); tone('sine', 60, 30, t, 0.9, 0.4, out); return 1.3; },
    brutus: (t, o, out) => { for (let i = 0; i < 4; i++) { tone('sine', 90, 35, t + i * 0.13, 0.2, 0.5, out); noise(t + i * 0.13, 0.12, 0.2, out, { f0: 900, f1: 100 }); } SFX.roar(t + 0.1, { pitch: 1.35 }, out); return 1.4; },
    lumen: (t, o, out) => { for (let i = 0; i < 10; i++) tone('sine', mtof(84 + [0, 3, 7, 10, 12][i % 5] + (i > 4 ? 12 : 0)), 0, t + i * 0.05, 0.4, 0.05, out); noise(t, 0.9, 0.1, out, { type: 'highpass', f0: 6000, a: 0.2 }); return 1; },
    titan: (t, o, out) => { tone('sawtooth', 80, 1200, t, 0.8, 0.12, out, { lp: 2500, q: 5 }); tone('square', 40, 600, t, 0.8, 0.06, out, { lp: 1200 }); [0, 0.15, 0.3].forEach((d) => tone('square', 1760, 0, t + 0.8 + d, 0.07, 0.05, out)); return 1.2; },
    kraka: (t, o, out) => { noise(t, 1.2, 0.3, out, { f0: 200, f1: 1600, q: 5, a: 0.3 }); for (let i = 0; i < 8; i++) tone('sine', rnd(200, 600), rnd(700, 1400), t + rnd(0, 0.9), 0.08, 0.06, out); tone('sine', 50, 35, t, 1, 0.4, out); return 1.3; },
    volta: (t, o, out) => { SFX.zap(t, {}, out); SFX.zap(t + 0.1, {}, out); noise(t + 0.05, 1.4, 0.4, out, { f0: 4000, f1: 80, a: 0.002 }); tone('sine', 70, 25, t + 0.05, 1, 0.45, out); return 1.5; },
  };

  // per-name throttling: min gap (s) and max per 50 ms window
  const THROTTLE = {
    hit: [0.03, 2], crit: [0.03, 2], die: [0.025, 3], explosion: [0.05, 3], crumble: [0.12, 2],
    shoot: [0.03, 3], laser: [0.04, 2], missile: [0.06, 2], zap: [0.04, 2], xp: [0.03, 2], gold: [0.05, 1],
    hurt: [0.12, 1], siren: [1.5, 1], levelup: [0.3, 1], chest: [0.5, 1], beam: [0.2, 1],
  };
  const PRIORITY = { siren: 1, levelup: 1, chest: 1, hurt: 1, special: 1, bossdie: 1, click: 1, select: 1, buy: 1, roar: 1, evolve: 1, error: 1 };

  function sfx(name, o = {}) {
    if (!ctx || ctx.state !== 'running') return;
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

  // ---------- music ----------
  // chords as semitone offsets from the track root; 4 bars of 16 steps
  const MIN_PENT = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];
  const MAJ_PENT = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const TRACKS = {
    title: { bpm: 92, root: 45, chords: [[0, 3, 7], [-4, 0, 3], [-7, -3, 0], [-2, 2, 5]], scale: MIN_PENT },
    run: { bpm: 122, root: 40, chords: [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-2, 2, 5]], scale: MIN_PENT },
    boss: { bpm: 144, root: 38, chords: [[0, 3, 7], [1, 5, 8], [0, 3, 7], [-1, 3, 6]], scale: [0, 1, 3, 5, 7, 8, 10, 12, 13, 15, 17] },
    over: { bpm: 66, root: 45, chords: [[0, 3, 7], [-4, 0, 3], [-5, -2, 2], [-7, -3, 0]], scale: MIN_PENT },
    win: { bpm: 112, root: 48, chords: [[0, 4, 7], [5, 9, 12], [-3, 0, 4], [7, 11, 14]], scale: MAJ_PENT },
  };
  // lead melody (scale indices, -1 = rest) per bar, 8th notes
  const MELODY = [
    [4, -1, 5, 4, 2, -1, 3, -1], [4, -1, 7, 6, 5, -1, 4, 2],
    [2, -1, 3, 2, 0, -1, 1, 2], [3, 4, -1, 5, 6, -1, 7, -1],
  ];

  function kick(t, v, out) { tone('sine', 150, 42, t, 0.22, v, out, { sweep: 0.1 }); tone('square', 60, 40, t, 0.03, v * 0.15, out, { lp: 400 }); }
  function snare(t, v, out) { noise(t, 0.16, v, out, { type: 'bandpass', f0: 2200, f1: 1200, q: 0.6 }); tone('triangle', 200, 150, t, 0.08, v * 0.5, out); }
  function hat(t, v, open, out) { noise(t, open ? 0.14 : 0.035, v, out, { type: 'highpass', f0: 7500 }); }
  function bass(t, m, dur, v, out, bright = 600) {
    const f = mtof(m);
    tone('sawtooth', f, 0, t, dur, v, out, { lp: bright, q: 4, a: 0.008 });
    tone('square', f / 2, 0, t, dur, v * 0.5, out, { lp: 300 });
  }
  function pad(t, ms, dur, v, out) {
    for (const m of ms) { tone('sawtooth', mtof(m), 0, t, dur, v, out, { lp: 1100, a: dur * 0.35, detune: -8 }); tone('sawtooth', mtof(m), 0, t, dur, v, out, { lp: 1100, a: dur * 0.35, detune: 9 }); }
  }
  function lead(t, m, dur, v, out, type = 'square') { tone(type, mtof(m), 0, t, dur, v, out, { lp: 2600, a: 0.01 }); }

  function runIntensity() {
    const r = G.run; if (!r) return 0.3;
    const timeI = Math.min(1, r.time / 720);
    const crowd = Math.min(1, (G.enemies?.list?.length || 0) / 220);
    return Math.min(1, 0.12 + timeI * 0.7 + crowd * 0.25);
  }

  function playStep(c, t) {
    const d = c.def, out = c.bus, st = c.step % 16, bar = Math.floor(c.step / 16) % 4;
    const sp = 60 / d.bpm / 4; // seconds per 16th
    const ch = d.chords[bar].map((x) => x + d.root);
    const name = c.name;
    if (name === 'title') {
      if (st === 0) pad(t, ch.map((m) => m + 12), sp * 16, 0.018, out);
      if (st === 0 || st === 10) kick(t, 0.25, out);
      if (st % 4 === 2) hat(t, 0.03, false, out);
      if (st % 2 === 0) { const arp = [0, 1, 2, 1, 2, 0, 1, 2]; lead(t, ch[arp[(st / 2) | 0]] + 24, sp * 1.5, 0.025, out, 'triangle'); }
      if (st === 0 || st === 8) bass(t, ch[0] - 12, sp * 7, 0.05, out, 300);
    } else if (name === 'run') {
      const I = runIntensity(); c.I = I;
      const four = I > 0.3;
      if (st % 8 === 0 || (four && st % 4 === 0)) kick(t, 0.42, out);
      if (I > 0.85 && (st === 14 || st === 7)) kick(t, 0.25, out);
      if (st % 2 === 0) bass(t, ch[0] - 12 + (st % 8 === 6 ? 12 : 0), sp * 1.6, 0.075, out, 400 + I * 900);
      if (I > 0.1 && st % 4 === 2) hat(t, 0.05, I > 0.5 && st % 8 === 6, out);
      if (I > 0.55 && st % 2 === 1) hat(t, 0.025, false, out);
      if (I > 0.22 && (st === 4 || st === 12)) snare(t, 0.16, out);
      if (I > 0.9 && st === 15) snare(t, 0.09, out);
      if (st === 0) pad(t, ch.map((m) => m + 12), sp * 16, I > 0.4 ? 0.012 : 0.017, out);
      if (I > 0.4 && st % 2 === 0) { const arp = [0, 1, 2, 1]; lead(t, ch[arp[(st / 2) % 4]] + 24 + (st >= 8 ? 12 : 0), sp * 1.2, 0.02, out, 'square'); }
      if (I > 0.68 && st % 2 === 0) { const n = MELODY[bar][st / 2]; if (n >= 0) lead(t, d.root + 24 + d.scale[n], sp * 1.8, 0.03, out, 'sawtooth'); }
    } else if (name === 'boss') {
      if (st % 4 === 0) kick(t, 0.45, out);
      if (st === 4 || st === 12) snare(t, 0.2, out);
      if (st === 14 && bar === 3) snare(t, 0.12, out);
      hat(t, st % 2 ? 0.02 : 0.045, st % 4 === 2, out);
      bass(t, ch[0] - 12 + ((st % 4 === 3) ? 12 : 0), sp * 0.9, 0.08, out, 900);
      if (st === 0) pad(t, ch.map((m) => m + 12), sp * 16, 0.014, out);
      if (st % 2 === 0) { const n = [7, 6, 7, 5, 7, 4, 3, 1][st / 2]; lead(t, d.root + 24 + d.scale[(n + bar) % d.scale.length], sp * 1.6, 0.028, out, 'sawtooth'); }
    } else if (name === 'over') {
      if (st === 0) pad(t, ch.map((m) => m + 12), sp * 16, 0.022, out);
      if (st === 0) bass(t, ch[0] - 12, sp * 14, 0.05, out, 250);
      if (st % 4 === 0) lead(t, ch[(st / 4) % 3] + 24, sp * 3.5, 0.02, out, 'triangle');
    } else if (name === 'win') {
      if (st % 4 === 0) kick(t, 0.35, out);
      if (st === 4 || st === 12) snare(t, 0.13, out);
      if (st % 2 === 1) hat(t, 0.03, false, out);
      if (st === 0) pad(t, ch.map((m) => m + 12), sp * 16, 0.016, out);
      if (st % 2 === 0) bass(t, ch[0] - 12, sp * 1.5, 0.06, out, 700);
      { const arp = [0, 1, 2, 1, 2, 3, 2, 1]; const notes = [...ch, ch[0] + 12]; lead(t, notes[arp[st % 8]] + 24, sp * 1.1, 0.024, out, 'square'); }
    }
  }

  function schedule() {
    if (!ctx || ctx.state !== 'running') return;
    // duck music while the game is frozen on a menu during a run
    const want = (G.state === 'paused' || G.state === 'levelup' || G.state === 'chest') ? 0.45 : 1;
    if (want !== duck) { duck = want; audio.setVolumes(); }
    if (!cur) return;
    const ahead = ctx.currentTime + 0.12;
    while (cur.next < ahead) {
      try { playStep(cur, cur.next); } catch (e) { warnOnce('music ' + cur.name, e); }
      cur.next += 60 / cur.def.bpm / 4;
      cur.step++;
    }
  }

  function startTrack(name) {
    if (!ctx) return;
    if (cur) {
      const old = cur.bus;
      old.gain.cancelScheduledValues(ctx.currentTime);
      old.gain.setValueAtTime(old.gain.value, ctx.currentTime);
      old.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
      setTimeout(() => { try { old.disconnect(); } catch (e) { /* */ } }, 1500);
      cur = null;
    }
    if (!name || !TRACKS[name]) return;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.5);
    bus.connect(musicBus);
    cur = { name, def: TRACKS[name], bus, step: 0, next: ctx.currentTime + 0.08 };
  }

  const audio = {
    sfx,
    get track() { return wantTrack; },
    get ctx() { return ctx; },
    names: Object.keys(SFX),
    music(name) {
      if (name === wantTrack && (cur?.name === name || !ctx)) return;
      wantTrack = name || null;
      if (ctx && ctx.state === 'running') startTrack(wantTrack);
    },
    unlock() {
      if (!init()) return;
      const go = () => { if (wantTrack && cur?.name !== wantTrack) startTrack(wantTrack); };
      if (ctx.state !== 'running') ctx.resume().then(go).catch(() => {}); else go();
    },
    setVolumes() {
      if (!ctx) return;
      const s = settings();
      const t = ctx.currentTime;
      sfxBus.gain.setTargetAtTime(Math.max(0, s.sfx ?? 0.8), t, 0.02);
      musicBus.gain.setTargetAtTime(Math.max(0, (s.music ?? 0.5)) * 0.7 * duck, t, 0.08);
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
  ev.on('bossSpawned', (e) => {
    sfx('siren');
    if (G.state === 'play' || G.state === 'levelup' || G.state === 'chest') audio.music('boss');
  });
  ev.on('bossKilled', (e) => {
    sfx('bossdie');
    if (e?.def?.final) return; // main.js switches to 'win'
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
  ev.on('runStart', () => { xpChain = 0; });

  wantTrack = 'title';
  G.audio = audio;
  return audio;
}
