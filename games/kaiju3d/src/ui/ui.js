// All DOM UI. Two languages, both from 1997 (see ART_DIRECTION.md):
//  * in-game: the on-air graphics of KTV 8, a Japanese TV channel covering the kaiju attack
//    live (LIVE tag, timecode, ticker, lower thirds, emergency alerts);
//  * menus: a PlayStation-era game menu. Text-first lists in dark blue dithered windows with
//    notched bevel frames (9-slice pixel canvases), a pointing-hand cursor, bitmap fonts at
//    whole-number sizes with 1-pixel hard shadows, controller prompts at the bottom
//    ("✕ SELECT  ○ BACK" drawn as pixel glyphs), PRESS START, a memory-card save line.
// OWNER: ui & audio agent.
//
// Interface: createUI(startRun) -> ui; ui.update(realDt) every frame; G.ui = ui.
// Screens follow G.state: title, select, lab, play, levelup, chest, paused, over, win.
// Also: ui.banner(text, kind, sub) for one-off announcements ('wave' | 'warn' | 'good'),
//       ui.news(en, ja) to push a headline into the bottom ticker,
//       ui.lowerThird(en, ja, tag, kind) for a caption, ui.wobble(strength) for a VHS wobble.
// Menus: every selectable row has data-nav (cursor order = DOM order) and data-act. Rows with
// data-two need a second tap to confirm (offers, lab); keys/pad confirm at once.
// The HUD is updated cheaply: every write goes through a cache and only touches the DOM
// when the value changed. No emoji, no glows, no rounded or gradient buttons.

import { G, RUN_LENGTH } from '../core/game.js';
import { writeSave } from '../core/save.js';
import { STAT_DEFS, describeMods } from '../core/stats.js';
import { worldToScreen } from '../engine/renderer.js';
import { CHARACTERS } from '../content/characters.js';
import { WEAPON_DEFS, MAX_WEAPONS } from '../systems/arsenal.js';
import { ITEM_DEFS } from '../content/items.js';
import { crateUI } from '../content/crateArt.js';
import { LAB, buyLab } from '../content/lab.js';
import {
  RARITY_COL, weaponIcon, itemIcon, labIcon, glyphIcon, choiceIcon, ditherVignette, noiseURL, stripesURL, scanlineURL,
  frameURL, windowFillURL, handURL, padURL, cardURL, plateURL,
} from './icons.js';
import './fonts/fonts.css';

// portraits are drawn by the characters module (optional; a broadcast plate is the fallback)
const PORTRAIT_MOD = import.meta.glob('../content/models/characters/portrait.js');

const MENU_STATES = { title: 1, select: 1, lab: 1 };
const RARITY_JA = { common: 'コモン', rare: 'レア', epic: 'エピック', legendary: 'レジェンド', evolution: '進化' };
const CHAR_JA = { rex: 'レックス', brutus: 'ブルータス', lumen: 'ルーメン', titan: 'タイタン9', kraka: 'クラーカ', volta: 'ヴォルタ' };
const WAVE_JA = [
  [/^DEFCON\s*(\d)/, (m) => `警戒レベル${m[1]}`], [/AIR RAID/, '空襲警報'], [/STRIKE WING/, '攻撃機編隊 接近中'],
  [/CONVOY/, '輸送部隊を確認'], [/SUPPLY/, '補給物資 投下'], [/ELITE/, '精鋭部隊 出動'], [/FALL BACK/, '全部隊 後退せよ'],
  [/MASSIVE SIGNAL/, '巨大反応を確認'], [/^FINAL$/, '最終兵器 出現'], [/OMEGA/, '最終兵器 出現'], [/^WARNING/, '警告'],
  [/SHIELD/, 'シールド展開'], [/PHASE|ENRAGE|OVERDRIVE|RAGE/, '兵器 暴走'],
];
const HEADLINES = [
  ['ALL TRAIN LINES SUSPENDED UNTIL FURTHER NOTICE', '全線 運転見合わせ'],
  ['RAMEN SHOP OWNER: "WE ARE STILL OPEN"', 'ラーメン店 営業中'],
  ['WEATHER: CLEAR NIGHT, 40% CHANCE OF TANKS', '天気 晴れ 時々 戦車'],
  ['KARAOKE BOX DECLARED OFFICIAL SHELTER', 'カラオケ 避難所に指定'],
  ['VENDING MACHINES OUT OF CORN SOUP CITYWIDE', '自動販売機 売り切れ'],
  ['MAYOR ASKS RESIDENTS TO "PLEASE STOP FILMING"', '撮影はお控えください'],
  ['STOCKS: CONSTRUCTION SECTOR UP 900%', '建設株 急上昇'],
  ['INSURERS CLARIFY "ACT OF KAIJU" CLAUSE', '保険会社 声明を発表'],
  ['DEFENSE CORPS: "SITUATION UNDER CONTROL"', '防衛隊「問題なし」'],
  ['LOCAL MAN\'S BICYCLE SURVIVES. HOUSE DOES NOT.', '自転車は無事'],
  ['SCHOOLS CLOSED TOMORROW. STUDENTS CHEER.', '明日は休校'],
  ['EVACUATION ORDER IN EFFECT FOR ALL WARDS', '避難指示 発令中'],
  ['PLEASE STAY INDOORS AND AWAY FROM WINDOWS', '外出を控えてください'],
  ['PACHINKO HALL REPORTS RECORD NIGHT', 'パチンコ店 満員'],
  ['TRAFFIC: ALL ROUTES CLOSED. ALL OF THEM.', '交通情報 全面通行止め'],
];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hex = (n, d = '#ffae42') => (typeof n === 'number' ? '#' + n.toString(16).padStart(6, '0') : (n || d));
const p2 = (n) => String(n).padStart(2, '0');
const fmtTime = (t) => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 60)}:${p2(t % 60)}`; };
const fmtNum = (n) => { n = Math.round(n || 0); return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : String(n); };
const img = (src, cls = 'pi') => `<img class="${cls}" src="${src}" alt="" draggable="false">`;
const ja = (s) => (s ? `<span class="ja">${esc(s)}</span>` : '');
const waveJa = (label) => { for (const [re, j] of WAVE_JA) { const m = String(label).match(re); if (m) return typeof j === 'function' ? j(m) : j; } return '速報'; };
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

// write-through caches
function setText(e, v) { if (e._t !== v) { e._t = v; e.textContent = v; } }
function setStyle(e, k, v) { const c = e._s || (e._s = {}); if (c[k] !== v) { c[k] = v; e.style.setProperty(k, v); } }
function setClass(e, cls, on) { const c = e._c || (e._c = {}); if (c[cls] !== on) { c[cls] = on; e.classList.toggle(cls, on); } }
function restartAnim(e, cls) { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); }

export function createUI(startRun) {
  const root = document.getElementById('ui');
  root.innerHTML = '';
  const settings = () => G.save.settings;
  const crtOn = () => settings()?.crt !== false;

  // apply screen-shake setting by scaling the camera rig's shake/punch
  if (G.cam && !G.cam._uiWrapped) {
    const shake = G.cam.shake.bind(G.cam), punch = G.cam.punch.bind(G.cam);
    G.cam.shake = (a) => shake(a * (settings()?.shake ?? 1));
    G.cam.punch = (x, z, a) => punch(x, z, a * (settings()?.shake ?? 1));
    G.cam._uiWrapped = true;
  }

  // shared pattern images (generated once, hard-edged)
  const PAT = {
    scan: scanlineURL(), vig: ditherVignette('#000', 0.9, 80, 0.62), red: ditherVignette('#c0101a', 1.4, 64, 0.5),
    noise: noiseURL(96, 72, 7), noise2: noiseURL(96, 72, 13), band: noiseURL(128, 6, 3),
    caution: stripesURL('#ffd400', '#0a0618', 6), alert: stripesURL('#e01b24', '#f4f1e8', 6),
  };
  const css = (k, url) => root.style.setProperty(k, `url(${url})`);
  css('--pat-caution', PAT.caution); css('--pat-alert', PAT.alert); css('--pat-noise', PAT.noise); css('--pat-noise2', PAT.noise2);
  for (const f of ['win', 'gold', 'red', 'grey', 'cyan']) css('--fr-' + f, frameURL(f));
  css('--wfill', windowFillURL()); css('--wfill-red', windowFillURL([150, 20, 30], [30, 4, 12]));
  css('--wfill-gold', windowFillURL([120, 92, 10], [24, 16, 4]));
  css('--hand', handURL()); css('--mcard', cardURL());
  css('--pad-x', padURL('cross')); css('--pad-o', padURL('circle')); css('--pad-t', padURL('triangle')); css('--pad-s', padURL('square'));
  css('--pad-st', padURL('start')); css('--pad-d', padURL('dpad'));
  css('--pl-sp', plateURL(30, 30, '#9c7d00', '#1a1426', 8)); css('--pl-sp-on', plateURL(30, 30, '#ffd400', '#3a2c00', 8));
  css('--pl-da', plateURL(22, 22, '#3a4a9a', '#10122a', 5)); css('--pl-da-on', plateURL(22, 22, '#6a8cff', '#14205a', 5));
  css('--pl-pa', plateURL(16, 16, '#8a8aa8', '#14205a', 3));
  css('--pl-stick', plateURL(40, 40, '#8a8aa8', '#0a0618', 12)); css('--pl-knob', plateURL(16, 16, '#e4e4f0', '#8a8aa8', 4));

  // ---------------------------------------------------------------- layers
  // CRT overlay sits right above the canvas and below everything else
  const crt = el('div', 'crt', '<div class="scan"></div><div class="vig"></div><div class="band"></div>');
  crt.querySelector('.scan').style.backgroundImage = `url(${PAT.scan})`;
  crt.querySelector('.vig').style.backgroundImage = `url(${PAT.vig})`;
  crt.querySelector('.band').style.backgroundImage = `url(${PAT.band})`;
  const fxLayer = el('div', 'fxlayer');
  const lowhp = el('div', 'lowhp'); lowhp.style.backgroundImage = `url(${PAT.red})`;
  const flash = el('div', 'hitflash');
  fxLayer.append(lowhp, flash);
  const hud = el('div', 'hud');
  const bannerBox = el('div', 'banners');
  const alertBox = el('div', 'alerts');
  const screen = el('div', 'screen');
  const stickBase = el('div', 'stick'); const stickKnob = el('div', 'knob'); stickBase.appendChild(stickKnob);
  const chestLayer = el('div', 'chestlayer'); // crate-opening animation lives outside the screen so re-renders don't restart it
  root.append(crt, fxLayer, stickBase, hud, alertBox, bannerBox, screen, chestLayer);
  const gameCanvas = document.getElementById('game');

  // ---------------------------------------------------------------- HUD
  hud.innerHTML = `
    <div class="hud-top">
      <div class="onair">
        <div class="live"><i></i>LIVE<span class="ja">生中継</span></div>
        <div class="tc"><small>TC</small><span class="tcv">00:00:00</span><span class="tcf">:00</span></div>
      </div>
      <div class="bossbars"></div>
      <button class="pausebtn" data-btn="pause" aria-label="Pause"><i></i><i></i></button>
    </div>
    <div class="vitals">
      <div class="lvbox"><small>LV</small><b>1</b></div>
      <div class="bars">
        <div class="hpbar"><div class="lag"></div><div class="fill"></div><span class="lbl">HP</span><span class="txt"></span></div>
        <div class="xpbar"><div class="fill"></div><div class="flash"></div><span class="lbl">EXP</span><span class="xn"></span><span class="lvup">LEVEL UP!</span><div class="xppop"></div></div>
      </div>
      <div class="defcon"><b>DEFCON 5</b><span class="ja">警戒レベル5</span></div>
    </div>
    <div class="midrow">
      <div class="loadout"><div class="wslots"></div><div class="items"></div></div>
      <div class="rstats">
        <div class="stat kills">${img(glyphIcon('skull', '#f4f1e8'))}<b>0</b></div>
        <div class="stat gold">${img(glyphIcon('helix', '#5ff07a'))}<b>0</b></div>
        <div class="combo"><div class="cnum"></div><div class="cbar"><div></div></div></div>
      </div>
    </div>
    <div class="arrows"></div>
    <div class="actions">
      <button class="dashbtn" data-btn="dash"><span class="cool"><span></span></span><span class="lbl"><i class="pg s"></i>DASH</span></button>
      <button class="specialbtn" data-btn="special"><span class="cool"><span></span></span><span class="lbl"><i class="pg t"></i><span class="sp-name">SPECIAL</span><span class="sp-state">READY</span></span></button>
    </div>
    <div class="downed"><div class="dw-in"><b>KAIJU DOWN</b><span class="ja">怪獣 沈黙</span><small class="dw-by"></small></div></div>
    <div class="ticker">
      <div class="tk-tag">NEWS<span class="ja">速報</span></div>
      <div class="tk-win"><div class="tk-text"></div></div>
      <div class="bug">KTV<b>8</b></div>
    </div>`;
  const q = (s, r = hud) => r.querySelector(s);
  const H = {
    xp: q('.xpbar'), xpFill: q('.xpbar .fill'), xpN: q('.xpbar .xn'), xpPop: q('.xppop'), lv: q('.lvbox b'), lvbox: q('.lvbox'),
    hp: q('.hpbar'), hpFill: q('.hpbar .fill'), hpLag: q('.hpbar .lag'), hpTxt: q('.hpbar .txt'),
    wslots: q('.wslots'), items: q('.items'),
    tcv: q('.tcv'), tcf: q('.tcf'), tc: q('.tc'), live: q('.live'),
    defcon: q('.defcon'), defconB: q('.defcon b'), defconJ: q('.defcon .ja'),
    combo: q('.combo'), comboNum: q('.combo .cnum'), comboBar: q('.combo .cbar div'),
    kills: q('.kills b'), gold: q('.gold b'),
    bossbars: q('.bossbars'), arrows: q('.arrows'),
    special: q('.specialbtn'), specialCool: q('.specialbtn .cool span'), specialName: q('.sp-name'), specialState: q('.sp-state'),
    dash: q('.dashbtn'), dashCool: q('.dashbtn .cool span'),
    tkWin: q('.tk-win'), tkText: q('.tk-text'),
    downed: q('.downed'), downBy: q('.dw-by'),
  };
  let hpLagV = 1, wKey = '', iKey = '', slowT = 0;
  let xpAcc = 0, xpAccT = 0, xpFlashT = 0, lvUpT = 0;
  const bossPool = [], arrowPool = [], crateArrows = [];
  let lmArrow = null;

  function bossEl(i) {
    if (!bossPool[i]) {
      const b = el('div', 'bossbar', '<div class="bname"><span class="btag">TARGET</span><span class="bn"></span></div><div class="bbar"><div class="lag"></div><div class="fill"></div></div>');
      b._name = b.querySelector('.bn'); b._tag = b.querySelector('.btag'); b._fill = b.querySelector('.fill'); b._lag = b.querySelector('.lag'); b._lagV = 1;
      H.bossbars.appendChild(b); bossPool[i] = b;
    }
    return bossPool[i];
  }
  function arrowEl(i) {
    if (!arrowPool[i]) { const a = el('div', 'barrow', '<div class="tri"></div><span>!</span>'); H.arrows.appendChild(a); arrowPool[i] = a; }
    return arrowPool[i];
  }
  function crateArrowEl(i) {
    if (!crateArrows[i]) { const a = el('div', 'barrow crate', `<div class="tri"></div>${img(glyphIcon('crate', '#ffd400'))}`); H.arrows.appendChild(a); crateArrows[i] = a; }
    return crateArrows[i];
  }
  // place an edge arrow for world point (x,z); returns false when the point is on screen
  function placeArrow(a, x, y, z, p) {
    const sp = worldToScreen(x, y, z);
    if (sp && !sp.off) { setClass(a, 'hide', true); return false; }
    let nx, ny;
    if (sp) { nx = sp.nx; ny = -sp.ny; } else { nx = x - p.x; ny = z - p.z; }
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const W = innerWidth, Hh = innerHeight;
    const m = 34, hw = W / 2 - m, hh = Hh / 2 - m - 50;
    const k2 = Math.min(Math.abs(hw / (nx || 1e-6)), Math.abs(hh / (ny || 1e-6)));
    const px = W / 2 + nx * k2, py = Hh / 2 + 10 + ny * k2;
    setClass(a, 'hide', false);
    setStyle(a, 'transform', `translate(${px.toFixed(0)}px,${py.toFixed(0)}px)`);
    setStyle(a, '--a', `${Math.atan2(ny, nx).toFixed(2)}rad`);
    return true;
  }

  function rebuildWeapons() {
    const list = G.arsenal?.list || [];
    let html = '';
    for (let i = 0; i < MAX_WEAPONS; i++) {
      const w = list[i];
      if (!w) { html += '<div class="slot empty"></div>'; continue; }
      const max = w.level >= (w.def.maxLevel || 8);
      const ready = !!G.progression?.evolutionReady?.(w);
      html += `<div class="slot${max ? ' max' : ''}${w.def.evolved ? ' evo' : ''}${ready ? ' ready' : ''}">${img(weaponIcon(w.id, w.def))}<span class="wl">${max ? 'M' : w.level}</span></div>`;
    }
    H.wslots.innerHTML = html;
  }
  function rebuildItems() {
    const items = G.progression?.items || {};
    let html = '';
    for (const id in items) {
      const d = ITEM_DEFS[id]; if (!d || !items[id]) continue;
      html += `<div class="item r-${d.rarity || 'common'}">${img(itemIcon(id, d))}${items[id] > 1 ? `<b>${items[id]}</b>` : ''}</div>`;
    }
    H.items.innerHTML = html;
  }

  function updateHUD(dt) {
    const r = G.run, p = G.player;
    if (!r || !p) return;
    // xp + level: fill snapped to whole pixels of a segmented gauge
    const xpF = clamp01(r.xp / (r.xpNext || 1));
    setStyle(H.xpFill, 'transform', `scaleX(${(Math.floor(xpF * 40) / 40).toFixed(3)})`);
    setText(H.xpN, `${Math.floor(r.xp)}/${Math.round(r.xpNext || 0)}`);
    setText(H.lv, String(r.level));
    if (xpAccT > 0) { xpAccT -= dt; if (xpAccT <= 0) xpAcc = 0; }
    if (xpFlashT > 0) xpFlashT -= dt;
    if (lvUpT > 0) { lvUpT -= dt; if (lvUpT <= 0) setClass(H.xp, 'lvl', false); }
    // hp with trailing "lag" bar
    const maxHp = p.stats?.maxHp || 100, hpF = clamp01(p.hp / maxHp);
    hpLagV = hpLagV > hpF ? Math.max(hpF, hpLagV - dt * 0.6) : hpF;
    setStyle(H.hpFill, 'transform', `scaleX(${hpF.toFixed(3)})`);
    setStyle(H.hpLag, 'transform', `scaleX(${hpLagV.toFixed(3)})`);
    setText(H.hpTxt, `${Math.ceil(Math.max(0, p.hp))}/${Math.round(maxHp)}`);
    setClass(H.hp, 'low', hpF < 0.3);
    setStyle(lowhp, 'opacity', hpF < 0.35 && !p.dead ? ((0.35 - hpF) / 0.35 * 0.7 + 0.3).toFixed(2) : '0');
    // timecode: HH:MM:SS:FF of the broadcast (frames at 30 fps)
    const t = r.time || 0, s = Math.floor(t);
    setText(H.tcv, `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`);
    setText(H.tcf, ':' + p2(Math.floor((t % 1) * 30)));
    const left = RUN_LENGTH - t;
    setClass(H.tc, 'final', !!r.finalBoss || left <= 0);
    setClass(H.tc, 'soon', left > 0 && left < 30);
    {
      const th = String(G.director?.threat || '');
      if (H.defcon._th !== th) {
        H.defcon._th = th;
        const fin = th === 'FINAL';
        setText(H.defconB, fin ? 'DEFCON 0' : th || 'DEFCON 5');
        setText(H.defconJ, fin ? '最終警戒' : waveJa(th));
        const lvl = +(th.match(/\d/) || [5])[0];
        setClass(H.defcon, 'hot', fin || lvl <= 2);
      }
    }
    setText(H.kills, fmtNum(r.kills));
    setText(H.gold, fmtNum(r.gold));
    // combo
    const showCombo = r.combo >= 2;
    setClass(H.combo, 'on', showCombo);
    if (showCombo) {
      setText(H.comboNum, `x${r.combo} COMBO`);
      setStyle(H.comboBar, 'transform', `scaleX(${clamp01(r.comboTimer / 3).toFixed(2)})`);
      setClass(H.combo, 'hot', r.combo >= 20);
    }
    // special + dash plates: the dark cooldown shutter drops in 3 px (one plate pixel) steps
    const sc = clamp01(p.specialCharge ?? 1);
    setStyle(H.specialCool, 'height', `${Math.ceil((1 - sc) * 22) * 3}px`);
    setClass(H.special, 'ready', sc >= 1);
    setText(H.specialName, (p.def?.special?.name || 'SPECIAL').toUpperCase());
    setText(H.specialState, sc >= 1 ? 'READY' : Math.floor(sc * 100) + '%');
    const hasDash = typeof p.dashCharge === 'number';
    setClass(H.dash, 'hide', !hasDash);
    if (hasDash) { const dc = clamp01(p.dashCharge); setStyle(H.dashCool, 'height', `${Math.ceil((1 - dc) * 14) * 3}px`); setClass(H.dash, 'ready', dc >= 1); }
    // death beat: hide the buttons, show who did it
    const dying = (G.dying || 0) > 0;
    setClass(hud, 'dying', dying);
    if (dying) setText(H.downBy, r.killedBy ? `DOWNED BY ${String(r.killedBy).toUpperCase()}` : 'SIGNAL LOST');
    // weapons / items (checked a few times a second)
    slowT -= dt;
    if (slowT <= 0) {
      slowT = 0.2;
      let k = ''; for (const w of G.arsenal?.list || []) k += w.id + w.level + (G.progression?.evolutionReady?.(w) ? 'R' : '') + ',';
      if (k !== wKey) { wKey = k; rebuildWeapons(); }
      k = ''; const it = G.progression?.items || {}; for (const id in it) k += id + it[id] + ',';
      if (k !== iKey) { iKey = k; rebuildItems(); }
    }
    // bosses (no allocation: walk the list directly)
    const all = G.enemies?.bosses || [];
    let n = 0;
    for (let j = 0; j < all.length && n < 3; j++) {
      const b = all[j]; if (b.dead) continue;
      const e = bossEl(n++);
      setClass(e, 'hide', false);
      setClass(e, 'final', !!b.def.final);
      const f = clamp01(b.hp / (b.maxHp || 1));
      e._lagV = e._lagV > f ? Math.max(f, e._lagV - dt * 0.4) : f;
      setText(e._name, (b.def.name || 'BOSS').toUpperCase());
      setText(e._tag, b.def.final ? 'FINAL' : 'TARGET');
      setStyle(e._fill, 'transform', `scaleX(${f.toFixed(3)})`);
      setStyle(e._lag, 'transform', `scaleX(${e._lagV.toFixed(3)})`);
      placeArrow(arrowEl(n - 1), b.x, (b.y || 0) + 2, b.z, p);
    }
    for (let j = n; j < bossPool.length; j++) setClass(bossPool[j], 'hide', true);
    for (let j = n; j < arrowPool.length; j++) setClass(arrowPool[j], 'hide', true);
    // supply crates on the ground
    const pl = G.pickups?.list || [];
    let c = 0;
    for (let j = 0; j < pl.length && c < 3; j++) {
      const pk = pl[j]; if (pk.kind !== 'chest') continue;
      placeArrow(crateArrowEl(c++), pk.x, 1, pk.z, p);
    }
    for (let j = c; j < crateArrows.length; j++) setClass(crateArrows[j], 'hide', true);
    // nearest standing landmark within range
    if (!lmArrow) { lmArrow = el('div', 'barrow lm', `<div class="tri"></div>${img(glyphIcon('antenna', '#ff5ad0'))}`); H.arrows.appendChild(lmArrow); }
    const lms = G.city?.landmarks || [];
    let best = null, bd = 130 * 130;
    for (let j = 0; j < lms.length; j++) {
      const m = lms[j]; if (m.state !== 'up') continue;
      const d = (m.x - p.x) ** 2 + (m.z - p.z) ** 2; if (d < bd) { bd = d; best = m; }
    }
    if (best) placeArrow(lmArrow, best.x, 4, best.z, p); else setClass(lmArrow, 'hide', true);
  }

  // joystick visual
  function updateStick() {
    const s = G.input?.stick;
    const on = G.state === 'play' && s?.active;
    setClass(stickBase, 'on', !!on);
    if (on) {
      setStyle(stickBase, 'transform', `translate(${s.ox | 0}px,${s.oy | 0}px)`);
      let dx = s.x - s.ox, dy = s.y - s.oy; const l = Math.hypot(dx, dy); if (l > 56) { dx *= 56 / l; dy *= 56 / l; }
      setStyle(stickKnob, 'transform', `translate(${(dx / 3 | 0) * 3}px,${(dy / 3 | 0) * 3}px)`);
    }
  }

  // ---------------------------------------------------------------- news ticker
  const TK_SPEED = 64; // px/s
  const tk = { x: 0, w: 0, q: [], fun: 0, stat: 0, started: false };
  function news(en, jaTxt, hot) {
    if (tk.q.length > 6) tk.q.shift();
    tk.q.push({ en, ja: jaTxt, hot });
  }
  function statusLine() {
    const r = G.run || {};
    const lines = [
      [`KILLS ${fmtNum(r.kills)}  SCORE ${Math.round(r.score || 0).toLocaleString('en-US')}`, '現在の被害状況'],
      [`${fmtNum(r.buildings)} BUILDINGS DESTROYED`, `建物${fmtNum(r.buildings)}棟 倒壊`],
      [`THREAT LEVEL: ${String(G.director?.threat || 'DEFCON 5')}`, waveJa(String(G.director?.threat || 'DEFCON 5'))],
    ];
    return lines[(tk.stat++) % lines.length];
  }
  function tickerFill() {
    const seg = [];
    while (tk.q.length && seg.length < 2) seg.push(tk.q.shift());
    if (seg.length < 2) { const s = statusLine(); seg.push({ en: s[0], ja: s[1] }); }
    if (seg.length < 3) { const h = HEADLINES[(tk.fun = (tk.fun + 1 + Math.floor(Math.random() * 3)) % HEADLINES.length)]; seg.push({ en: h[0], ja: h[1] }); }
    H.tkText.innerHTML = seg.map((s) => `<span class="tk-item${s.hot ? ' hot' : ''}">${esc(s.en)}${s.ja ? ` <span class="ja">${esc(s.ja)}</span>` : ''}</span>`).join('<span class="tk-sep">■</span>') + '<span class="tk-sep">■</span>';
    tk.w = H.tkText.offsetWidth;
    tk.x = H.tkWin.offsetWidth || innerWidth;
  }
  function updateTicker(dt) {
    if (!hud.classList.contains('show')) return;
    if (!tk.started) { tk.started = true; tickerFill(); }
    tk.x -= dt * TK_SPEED;
    if (tk.x < -tk.w) tickerFill();
    setStyle(H.tkText, 'transform', `translateX(${Math.round(tk.x)}px)`);
  }

  // ---------------------------------------------------------------- captions and alerts
  // lower thirds (bottom-left captions) and big emergency alerts (top) each run one at a time
  const ltQ = [], alQ = [];
  let ltT = 0, alT = 0, ltEl = null, alEl = null;
  function lowerThird(en, jaTxt, tag = 'LIVE', kind = 'info', icon = null, urgent = false) {
    if (ltQ.length > 3) urgent ? ltQ.pop() : ltQ.shift();
    const c = { en, ja: jaTxt, tag, kind, icon };
    if (urgent) { ltQ.unshift(c); if (ltEl && ltT > 0.6) ltT = 0.6; } else ltQ.push(c); // urgent cuts the current caption short
  }
  function alertBanner(title, jaTitle, body, jaBody, kind = 'alert') {
    if (alQ.length > 2) alQ.shift();
    alQ.push({ title, ja: jaTitle, body, jaBody, kind });
  }
  // legacy interface: banner(text, kind, sub)
  function banner(text, kind = 'wave', sub = '') {
    if (kind === 'warn') alertBanner('EMERGENCY ALERT', '緊急速報', String(text), sub || '');
    else if (kind === 'good') lowerThird(String(text) + (sub ? ' · ' + sub : ''), '', 'REPORT', 'good');
    else lowerThird(String(text), sub || waveJa(text), 'BREAKING', 'wave');
  }
  function updateCaptions(dt) {
    const live = G.state === 'play';
    setClass(bannerBox, 'hide', !live || (G.dying || 0) > 0);
    setClass(alertBox, 'hide', !live);
    if (G.state !== 'play') return;
    ltT -= dt; alT -= dt;
    if (ltT <= 0 && ltEl) { ltEl.remove(); ltEl = null; }
    if (alT <= 0 && alEl) { alEl.remove(); alEl = null; }
    if (!ltEl && ltQ.length) {
      const b = ltQ.shift();
      ltEl = el('div', 'lt ' + b.kind, `<div class="lt-tag">${esc(b.tag)}</div><div class="lt-box">${b.icon ? img(b.icon) : ''}<div class="lt-txt"><b>${esc(b.en)}</b>${ja(b.ja)}</div></div>`);
      bannerBox.appendChild(ltEl);
      ltT = b.kind === 'wave' ? 3 : 2.4;
    }
    if (!alEl && alQ.length) {
      const b = alQ.shift();
      alEl = el('div', 'alert ' + b.kind, `<div class="al-stripe"></div><div class="al-head"><span class="ja big">${esc(b.ja)}</span><b>${esc(b.title)}</b></div><div class="al-body"><b>${esc(b.body)}</b>${ja(b.jaBody)}</div><div class="al-stripe"></div>`);
      alertBox.appendChild(alEl);
      alT = 3.4;
    }
  }

  // ---------------------------------------------------------------- CRT / VHS feedback
  let wobT = 0;
  function wobble(strength = 1) {
    if (!crtOn() || G.state === 'title') return;
    wobT = 0.32 * strength;
    restartAnim(crt, 'track');
    if (gameCanvas) restartAnim(gameCanvas, 'k3d-track');
  }
  function updateCRT(dt) {
    setClass(crt, 'off', !crtOn());
    if (wobT > 0) { wobT -= dt; if (wobT <= 0) { crt.classList.remove('track'); gameCanvas?.classList.remove('k3d-track'); } }
  }

  // ---------------------------------------------------------------- events
  const ev = G.events;
  let lastHeal = -9, dyingSeen = false;
  ev.on('waveEvent', (label, opt) => {
    const s = String(label);
    lowerThird(s, opt?.ja || waveJa(s), 'BREAKING', 'wave');
    news('BREAKING: ' + s, opt?.ja || waveJa(s), true);
  });
  ev.on('bossSpawned', (e) => {
    const name = (e?.def?.name || 'GIANT WEAPON').toUpperCase();
    const fin = !!e?.def?.final;
    alertBanner('EMERGENCY ALERT', '緊急速報',
      fin ? `FINAL WEAPON ${name} DEPLOYED` : `DEFENSE CORPS DEPLOYS ${name}`,
      e?.def?.ja || (fin ? '最終兵器が出現しました' : '防衛隊 新型兵器を投入'), fin ? 'alert final' : 'alert');
    news(`EMERGENCY: ${name} ENTERS THE CITY`, '緊急速報', true);
    wobble(1.2);
  });
  ev.on('bossKilled', (e) => {
    if (e?.def?.final) return;
    lowerThird(`${(e?.def?.name || 'TARGET').toUpperCase()} DESTROYED`, '新型兵器 撃破', 'REPORT', 'good', glyphIcon('skull', '#f4f1e8'));
    news(`DEFENSE CORPS LOSES ${(e?.def?.name || 'PROTOTYPE').toUpperCase()}`, '兵器 撃破', true);
    wobble(0.8);
  });
  ev.on('chestDropped', () => {
    if (!G.run || G.state !== 'play') return;
    lowerThird('SUPPLY DROP: CRATE ON THE GROUND', '補給物資 ・ 回収せよ', 'SUPPLY', 'supply', glyphIcon('crate', '#ffd400'));
    news('SUPPLY CRATE SIGHTED. FOLLOW THE YELLOW MARKER', '補給物資', true);
  });
  ev.on('itemAdded', (id) => {
    if (!G.run || !ITEM_DEFS[id]?.evo) return;
    const ci = G.progression?.catalystInfo?.(id);
    if (!ci || ci.evolved || ci.ready) return;
    const wn = ci.weaponName.toUpperCase();
    lowerThird(ci.owned ? `CATALYST STORED: MAX ${wn} (LV ${ci.level}/${ci.max})` : `CATALYST STORED: FIND ${wn}`, '触媒 保管 ・ 最大レベルで進化', 'MUTATION', 'evo', glyphIcon('flask', '#ff5ad0'));
  });
  ev.on('evolutionReady', (id, into) => {
    if (!G.run) return;
    const from = (WEAPON_DEFS[id]?.name || id).toUpperCase(), to = (WEAPON_DEFS[into]?.name || into).toUpperCase();
    lowerThird(`EVOLUTION READY: ${from} > ${to}`, '進化可能 ・ 補給物資 投下', 'MUTATION', 'evo', weaponIcon(into, WEAPON_DEFS[into]), true);
    news(`${from} CAN EVOLVE. SUPPLY CRATE INBOUND`, '進化可能', true);
  });
  ev.on('musicChange', (tg) => {
    if (!G.run || G.state !== 'play') return;
    lowerThird(`NOW PLAYING: ${tg === 'night' ? 'MIDNIGHT EXPRESSWAY' : 'NEON GROOVE'}`, tg === 'night' ? '真夜中の高速道路' : 'ネオン・グルーヴ', 'FM 8', 'info', glyphIcon('sound', '#f4f1e8'));
  });
  ev.on('landmarkSpotted', (lm) => {
    if (!G.run || G.state !== 'play') return;
    lowerThird(`LANDMARK: ${(lm?.name || 'TARGET').toUpperCase()}`, `${lm?.ja || '名所'} ・ 破壊せよ`, 'BONUS', 'evo', glyphIcon('antenna', '#ff5ad0'));
  });
  ev.on('landmarkBuff', (kind, secs) => {
    if (!G.run || G.state !== 'play') return;
    if (kind === 'power') lowerThird(`SUPERCHARGED ${Math.round(secs)}S`, '過充電', 'POWER', 'good', glyphIcon('bolt', '#ffd400'));
    else if (kind === 'blessing') lowerThird(`BLESSED ${Math.round(secs)}S`, '加護', 'SHRINE', 'good', glyphIcon('shield', '#f4f1e8'));
  });
  ev.on('weaponEvolved', (from, into) => {
    const d = WEAPON_DEFS[into];
    lowerThird(`EVOLUTION: ${(d?.name || into).toUpperCase()}`, '進化', 'MUTATION', 'evo', weaponIcon(into, d));
  });
  ev.on('weaponAdded', (id, level) => {
    if (!G.run || (G.run.time || 0) < 0.5) return;
    const d = WEAPON_DEFS[id]; if (!d) return;
    const tag = G.state === 'chest' ? 'SUPPLY' : `LV ${G.run.level}`;
    lowerThird(level > 1 ? `${d.name} LV ${level}` : `NEW WEAPON: ${d.name}`, level > 1 ? '強化' : '新兵器', tag, 'info', weaponIcon(id, d));
  });
  ev.on('itemAdded', (id, count) => {
    const d = ITEM_DEFS[id]; if (!d || !G.run) return;
    const tag = G.state === 'chest' ? 'SUPPLY' : `LV ${G.run.level}`;
    lowerThird(`${d.name}${count > 1 ? ' x' + count : ''}`, `${RARITY_JA[d.rarity] || ''} 獲得`, tag, 'r-' + (d.rarity || 'common'), itemIcon(id, d));
  });
  ev.on('pickup', (pk) => {
    const k = pk?.kind;
    if (k === 'magnet') lowerThird('MAGNET: ALL SAMPLES COLLECTED', '磁力', 'PICKUP', 'info', glyphIcon('magnet', '#e01b24'));
    else if (k === 'bomb') { lowerThird('AIR STRIKE CALLED IN', '空爆', 'PICKUP', 'wave', glyphIcon('star', '#ffae42')); wobble(0.9); }
    else if (k === 'heal' && G.time - lastHeal > 6) { lastHeal = G.time; lowerThird('FIELD RATIONS: HP RESTORED', '体力回復', 'PICKUP', 'good', glyphIcon('heart', '#e01b24')); }
  });
  ev.on('playerHit', (amount) => {
    restartAnim(flash, 'go');
    const mx = G.player?.stats?.maxHp || 100;
    if (amount >= mx * 0.08) wobble(Math.min(1.4, amount / mx * 6));
  });
  // XP feedback: the gauge flashes and a "+n" pops at its end (gains within 0.6 s add up)
  ev.on('xpGained', (n) => {
    const v = (n || 0) * (G.player?.stats?.growth || 1);
    xpAcc = (xpAccT > 0 ? xpAcc : 0) + v; xpAccT = 0.6;
    setText(H.xpPop, `+${Math.max(1, Math.round(xpAcc))}`);
    if (xpFlashT <= 0) { xpFlashT = 0.12; restartAnim(H.xp, 'gain'); restartAnim(H.xpPop, 'go'); }
  });
  ev.on('levelUp', () => { restartAnim(H.lvbox, 'pop'); setClass(H.xp, 'lvl', true); lvUpT = 1.6; });
  let bAnn = 0, kAnn = 0;
  ev.on('buildingDown', () => { const b = G.run?.buildings || 0; if (b >= bAnn + 25) { bAnn = b - (b % 25); news(`${b} BUILDINGS DESTROYED`, `建物${b}棟 倒壊`); } });
  ev.on('enemyKilled', () => { const k = G.run?.kills || 0; if (k >= kAnn + 500) { kAnn = k - (k % 500); news(`DEFENSE CORPS LOSSES PASS ${k}`, `被害 ${k}`); } });
  ev.on('special', () => { if (G.player?.def?.special?.name) news(`EYEWITNESS: "${G.player.def.special.name.toUpperCase()}" SEEN DOWNTOWN`, '目撃情報'); });
  ev.on('runStart', () => {
    ltQ.length = 0; alQ.length = 0; ltEl?.remove(); alEl?.remove(); ltEl = alEl = null; ltT = alT = 0;
    hpLagV = 1; wKey = iKey = ''; for (const b of bossPool) b._lagV = 1;
    bAnn = 0; kAnn = 0; tk.q.length = 0; tk.started = false; xpAcc = 0; xpAccT = 0; lvUpT = 0; dyingSeen = false;
    setClass(H.xp, 'lvl', false);
    const d = CHARACTERS[G.run?.characterId] || {};
    lowerThird(`LIVE: ${(d.name || 'KAIJU').toUpperCase()} SIGHTED DOWNTOWN`, `${CHAR_JA[d.id] || '巨大生物'} 市街地に出現`, 'LIVE', 'wave');
    news(`WE ARE LIVE: ${(d.name || 'KAIJU').toUpperCase()} MAKES LANDFALL`, '生中継', true);
  });

  // ---------------------------------------------------------------- portraits
  let renderPortrait = null, portraitTried = false;
  const portraitCache = new Map();
  function loadPortraits() {
    if (portraitTried) return; portraitTried = true;
    const loader = Object.values(PORTRAIT_MOD)[0];
    if (!loader) return;
    loader().then((m) => {
      renderPortrait = m.renderPortrait || m.default || null;
      if (renderPortrait) for (const id of Object.keys(CHARACTERS)) portraitURL(id, 96); // warm up all six
      if (renderPortrait && (G.state === 'select' || G.state === 'over' || G.state === 'win')) refreshScreen();
    }).catch((e) => console.warn('ui: portraits unavailable', e?.message || e));
  }
  // portraits take ~150 ms each the first time (software GL): render one per tick, then refresh
  const portraitQ = [];
  let portraitBusy = false;
  function pumpPortraits() {
    if (portraitBusy || !portraitQ.length) return;
    portraitBusy = true;
    setTimeout(() => {
      const [id, size, key] = portraitQ.shift();
      let url = null;
      try { url = toURL(renderPortrait(id, size)); } catch (e) { console.warn('ui: portrait', id, e?.message || e); }
      portraitCache.set(key, url);
      portraitBusy = false;
      if (url) for (const n of root.querySelectorAll(`[data-pk="${CSS.escape(key)}"]`)) n.outerHTML = portraitHTML(id, size, false);
      pumpPortraits();
    }, 16);
  }
  function portraitURL(id, size) {
    if (!renderPortrait) return null;
    const key = id + '|' + size;
    if (portraitCache.has(key)) return portraitCache.get(key);
    portraitCache.set(key, null);
    portraitQ.push([id, size, key]);
    pumpPortraits();
    return null;
  }
  function toURL(v) {
    if (!v) return null;
    if (typeof v === 'string') return v;
    if (v.toDataURL) return v.toDataURL();
    if (v.canvas?.toDataURL) return v.canvas.toDataURL();
    if (v.src) return v.src;
    return null;
  }
  function portraitHTML(id, size, locked) {
    const d = CHARACTERS[id] || {};
    if (locked) return `<div class="portrait nosig" style="--c:${hex(d.color)}"><div class="ns">NO SIGNAL</div>${img(glyphIcon('lock', '#f4f1e8'), 'pi lockic')}</div>`;
    const url = portraitURL(id, size);
    if (url) return `<div class="portrait" style="--c:${hex(d.color)}"><img class="pimg" src="${url}" alt="" draggable="false"></div>`;
    return `<div class="portrait plate" data-pk="${id}|${size}" style="--c:${hex(d.color)}"><b>${esc((d.name || id)[0])}</b></div>`;
  }

  // ---------------------------------------------------------------- menu kit
  let shown = null, selChar = G.save.lastChar && CHARACTERS[G.save.lastChar] ? G.save.lastChar : 'rex';
  const nowS = () => performance.now() / 1000; // real time: game time can lag on slow frames
  let showSettings = false, banishMode = false, offerRef = null, offerChoicesRef = null, chestReadyAt = 0, quitArm = false, chestTimer = 0;
  let titlePhase = 'press', navI = 0, armed = -1, navDesc = [], offerOpenT = 0, saveTimer = 0;

  const sfx = (n, o) => G.audio?.sfx?.(n, o);
  const isUnlocked = (id) => (G.save.unlocked || []).includes(id);
  // a framed window; kinds: win (blue), gold, red, grey
  const win = (cls, inner, kind = 'win', extra = '') => `<div class="win ${cls}" data-f="${kind}" ${extra}>${inner}</div>`;
  // a command-menu row: big bitmap caps, optional Japanese beneath, optional right-hand value
  const mi = (act, en, jaTxt = '', opt = {}) => `<button class="mi${opt.cls ? ' ' + opt.cls : ''}" data-nav data-act="${act}"${opt.attrs ? ' ' + opt.attrs : ''}${opt.back ? ' data-back' : ''}>
      <span class="mt"><b>${en}</b>${jaTxt ? `<span class="ja">${esc(jaTxt)}</span>` : ''}</span>${opt.right ? `<span class="mr">${opt.right}</span>` : ''}</button>`;
  const winHead = (en, jaTxt, kind = 'win', right = '') => win('whead', `<b>${en}</b>${ja(jaTxt)}${right ? `<span class="wr">${right}</span>` : ''}`, kind);
  // the controller prompt line ("✕ SELECT  ○ BACK"); entries are tappable when they carry an act
  const PADK = { x: 'pg x', o: 'pg o', t: 'pg t', s: 'pg s', st: 'pg st', d: 'pg d' };
  const prompts = (list) => `<div class="prompts">${list.map(([k, txt, act]) => `<span class="pr"${act ? ` data-act="${act}"` : ''}><i class="${PADK[k]}"></i>${txt}</span>`).join('')}</div>`;
  const bio = (n) => `<span class="bio">${img(glyphIcon('helix', '#5ff07a'))}${fmtNum(n)}</span>`;
  const pips = (max, cur, next = -1) => (max > 1 && max <= 12 ? `<span class="pips">${Array.from({ length: max }, (_, k) => `<i class="${k < cur ? 'f' : k === next ? 'n' : ''}"></i>`).join('')}</span>` : '');

  function logo() {
    return `<div class="logo">
      <div class="l-ch">KTV<b>8</b><span>SPECIAL PROGRAMMING</span></div>
      <div class="l1">KAIJU</div>
      <div class="l2">SURVIVORS <em>3D</em></div>
      <div class="l3 ja">怪獣サバイバーズ</div>
    </div>`;
  }

  // options as menu rows: a 10-block level bar or a row of words, left/right changes them
  function optionRows() {
    const s = settings();
    const bar = (key, def) => {
      const v = Math.round((s[key] ?? def) * 10);
      return `<span class="obar">${Array.from({ length: 10 }, (_, i) => `<i data-act="set" data-k="${key}" data-v="${((i + 1) / 10).toFixed(1)}" class="${i < v ? 'f' : ''}"></i>`).join('')}</span><span class="onum">${p2(v)}</span>`;
    };
    const words = (key, opts, cur) => `<span class="owords">${opts.map(([v, l]) => `<i data-act="set" data-k="${key}" data-v="${v}" class="${String(cur ?? s[key]) === String(v) ? 'on' : ''}">${l}</i>`).join('')}</span>`;
    const row = (key, en, jaTxt, right, kind) => `<div class="mi orow" data-nav data-opt="${key}" data-kind="${kind}"><span class="mt"><b>${en}</b><span class="ja">${jaTxt}</span></span><span class="mr">${right}</span></div>`;
    return row('sfx', 'SOUND FX', '効果音', bar('sfx', 0.8), 'bar')
      + row('music', 'MUSIC', '音楽', bar('music', 0.5), 'bar')
      + row('radio', 'RADIO', 'ラジオ', words('radio', [[0, 'AUTO'], [1, 'CITY'], [2, 'NIGHT']], s.radio ?? 0), 'w')
      + row('shake', 'SHAKE', '画面振動', words('shake', [[0, 'OFF'], [0.5, 'LOW'], [1, 'FULL']], s.shake ?? 1), 'w')
      + row('damageNumbers', 'DAMAGE', 'ダメージ表示', words('damageNumbers', [[true, 'ON'], [false, 'OFF']], s.damageNumbers ?? true), 'w')
      + row('crt', 'CRT', 'ブラウン管', words('crt', [[true, 'ON'], [false, 'OFF']], crtOn()), 'w');
  }
  function adjustOption(rowEl, d) {
    const key = rowEl.dataset.opt, s = settings();
    if (rowEl.dataset.kind === 'bar') {
      s[key] = Math.max(0, Math.min(1, Math.round(((s[key] ?? 0.5) + d * 0.1) * 10) / 10));
      G.audio?.setVolumes?.(); if (key === 'sfx') sfx('xp');
    } else {
      const opts = [...rowEl.querySelectorAll('[data-v]')].map((n) => n.dataset.v);
      const cur = opts.findIndex((v) => String(v) === String(key === 'crt' ? crtOn() : s[key]));
      let v = opts[(Math.max(0, cur) + d + opts.length) % opts.length];
      v = v === 'true' ? true : v === 'false' ? false : +v;
      s[key] = v; sfx('click');
    }
    writeSave(G.save); refreshScreen();
  }

  // ----- title
  function renderTitle() {
    const s = G.save, t = s.totals || {};
    let bestT = 0, bestS = 0;
    for (const id in s.best || {}) { bestT = Math.max(bestT, s.best[id].time || 0); bestS = Math.max(bestS, s.best[id].score || 0); }
    const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
    const mid = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0'];
    let body;
    if (titlePhase === 'press') {
      body = `<div class="press"><b>PRESS START</b><span class="ja">スタートボタンを押してください</span></div>
        <div class="legal">&copy;1997 KTV 8 / KAIJU WORKS<br>ALL RIGHTS RESERVED</div>`;
    } else if (showSettings) {
      body = winHead('OPTIONS', 'オプション') + win('wlist', optionRows() + mi('toggleSettings', 'EXIT', '戻る', { back: 1 }))
        + prompts([['d', 'CHANGE'], ['o', 'BACK', 'toggleSettings']]);
    } else {
      body = win('wlist tmenu', mi('toSelect', 'START BROADCAST', '放送開始')
          + mi('toLab', 'GENE LAB', '遺伝子研究所', { right: bio(s.biomass) })
          + mi('toggleSettings', 'OPTIONS', 'オプション'))
        + win('records', `<div class="rh">RATINGS<span class="ja">記録</span></div>
          <div class="rr"><span>BEST TIME</span><i></i><b>${fmtTime(bestT)}</b></div>
          <div class="rr"><span>BEST SCORE</span><i></i><b>${fmtNum(bestS)}</b></div>
          <div class="rr"><span>WINS/RUNS</span><i></i><b>${t.wins || 0}/${t.runs || 0}</b></div>
          <div class="rr"><span>TOTAL KILLS</span><i></i><b>${fmtNum(t.kills)}</b></div>`, 'grey')
        + prompts([['x', 'SELECT'], ['d', 'MOVE']]);
    }
    screen.innerHTML = `<div class="page title-page${titlePhase === 'press' ? ' pressing' : ''}"${titlePhase === 'press' ? ' data-act="pressStart"' : ''}>
      <div class="testcard">
        <div class="tbars">${bars.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
        <div class="tmid">${mid.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
        <div class="tlow"><i style="background:#00214c"></i><i style="background:#fff"></i><i style="background:#32006a"></i><i style="background:#131313"></i><i style="background:#090909"></i><i style="background:#1d1d1d"></i><i style="background:#131313"></i></div>
        <div class="tc-plate">${logo()}</div>
        <div class="tc-clock"><span class="rec"><i></i>STANDBY</span><span class="ja">試験放送</span></div>
      </div>
      <div class="title-menu">${body}</div>
    </div>`;
  }

  // ----- character select
  function charStats(def) {
    const rows = [];
    const st = def.stats || {};
    rows.push(`<span class="cs">HP <b>${Math.round(st.maxHp ?? STAT_DEFS.maxHp.base)}</b></span>`);
    if (def.speed) rows.push(`<span class="cs">SPD <b>${def.speed}</b></span>`);
    for (const k in st) {
      if (k === 'maxHp' || !STAT_DEFS[k]) continue;
      const d = STAT_DEFS[k];
      const v = d.kind === 'mult' ? st[k] / (d.base || 1) - 1 : st[k] - d.base;
      if (Math.abs(v) < 1e-6) continue;
      const good = d.lowerIsBetter ? v < 0 : v > 0;
      rows.push(`<span class="cs ${good ? 'up' : 'down'}">${esc(describeMods({ [k]: v })[0])}</span>`);
    }
    return rows.join('');
  }
  function renderSelect() {
    loadPortraits();
    const ids = Object.keys(CHARACTERS);
    if (!isUnlocked(selChar) || !CHARACTERS[selChar]) selChar = ids.find(isUnlocked) || ids[0];
    const cards = ids.map((id, i) => {
      const d = CHARACTERS[id], un = isUnlocked(id);
      return `<button class="ccard${un ? '' : ' locked'}${id === selChar ? ' sel' : ''}" data-act="pickChar" data-id="${id}" style="--c:${hex(d.color)}">
        ${portraitHTML(id, 96, !un)}
        <span class="cname">${un ? esc(d.name || id) : '?????'}</span>
      </button>`;
    }).join('');
    const d = CHARACTERS[selChar] || {};
    const wd = WEAPON_DEFS[d.weapon] || {};
    const b = G.save.best?.[selChar];
    screen.innerHTML = `<div class="page select-page">
      ${winHead('SELECT KAIJU', '怪獣を選択', 'win', `${ids.filter(isUnlocked).length}/${ids.length}`)}
      <div class="selbody">
        <div class="cgrid">${cards}</div>
        ${win('cdetail scroll', `
          <div class="dhead"><div class="dnames"><div class="dname" style="color:${hex(d.color)}">${esc(d.name)}</div>${ja(CHAR_JA[selChar])}<div class="dtitle">${esc(d.title || '')}</div></div></div>
          <p class="ddesc">${esc(d.desc || '')}</p>
          <div class="cstats">${charStats(d)}</div>
          <div class="abil"><span class="at w">WEAPON</span>${img(weaponIcon(d.weapon, wd))}<div><b>${esc(wd.name || d.weapon || '?')}</b><span>${esc(wd.desc || '')}</span></div></div>
          <div class="abil"><span class="at s"><i class="pg t"></i>SPECIAL</span>${img(glyphIcon('star', '#ffd400'))}<div><b>${esc(d.special?.name || '')}</b><span>${esc(d.special?.desc || '')}</span></div></div>
          <div class="abil"><span class="at p">PASSIVE</span>${img(glyphIcon('shield', '#f4f1e8'))}<div><b>${esc(d.passive?.name || '')}</b><span>${esc(d.passive?.desc || '')}</span></div></div>
          ${b ? `<div class="dbest">BEST ${fmtTime(b.time)} / ${fmtNum(b.score)} PTS${b.won ? ' / WON' : ''}</div>` : ''}`)}
      </div>
      ${win('wlist cmd hrow', mi('start', 'GO LIVE', '生中継開始') + mi('toTitle', 'BACK', '戻る', { back: 1 }))}
      ${prompts([['d', 'KAIJU'], ['x', 'GO LIVE', 'start'], ['o', 'BACK', 'toTitle']])}
    </div>`;
  }

  // ----- gene lab: list + description box, tap a row to point at it, tap again to buy
  function renderLab() {
    const s = G.save;
    navDesc = [];
    const rows = (LAB || []).map((u, k) => {
      const lv = s.lab?.[u.id] || 0, max = u.max || 1, maxed = lv >= max;
      let cost = 0; try { cost = maxed ? 0 : u.cost(lv); } catch (e) { cost = 0; }
      const afford = !maxed && (s.biomass || 0) >= cost;
      let eff = ''; try { eff = lv > 0 ? describeMods(u.mods(lv) || {}).join(', ') : ''; } catch (e) { /* */ }
      navDesc[k] = `<div class="dt">${img(labIcon(u.id))}<b>${esc(u.name)}</b><span class="lvl">LV ${lv}/${max}</span></div>
        <p>${esc(u.desc)}</p>${eff ? `<p class="good">NOW: ${esc(eff)}</p>` : ''}
        <p class="hint">${maxed ? 'FULLY RESEARCHED' : afford ? `<i class="pg x"></i><span class="h0">BUY FOR ${fmtNum(cost)}</span><span class="h1">TAP AGAIN TO BUY</span>` : `NEED ${fmtNum(cost)} BIOMASS`}</p>`;
      return `<button class="mi lrow${maxed ? ' maxed' : ''}${afford ? ' afford' : ' cant'}" data-nav data-two data-d="${k}" data-act="buy" data-id="${esc(u.id)}">
        ${img(labIcon(u.id))}<span class="mt"><b>${esc(u.name)}</b>${pips(max, lv)}</span><span class="mr">${maxed ? 'MAX' : bio(cost)}</span></button>`;
    }).join('');
    screen.innerHTML = `<div class="page lab-page">
      ${winHead('GENE LAB', '遺伝子研究所', 'win', bio(s.biomass))}
      <div class="labbody">
        ${win('wlist llist scroll', rows || '<div class="lempty">LAB UNDER CONSTRUCTION</div>')}
        <div class="lside">
          ${win('desc', '<div class="dbox"></div>')}
          ${win('wlist cmd', mi('toSelect', 'CONTINUE', '怪獣を選択') + mi('toTitle', 'EXIT', '戻る', { back: 1 }))}
        </div>
      </div>
      ${prompts([['d', 'MOVE'], ['x', 'BUY'], ['o', 'BACK', 'toTitle']])}
    </div>`;
  }

  // ----- level up / chest: RPG list, every row shows its full description (one tap picks)
  function choiceInfo(c) {
    const evo = c.type === 'evolve' || c.type === 'evolution';
    let cur = 0, max = 1;
    if (c.type === 'weapon') { const d = WEAPON_DEFS[c.id]; max = c.maxLevel || d?.maxLevel || 8; cur = typeof c.level === 'number' ? c.level - 1 : (G.arsenal?.level?.(c.id) || 0); }
    else if (c.type === 'item') { const d = ITEM_DEFS[c.id]; max = c.maxLevel || d?.max || 1; cur = typeof c.level === 'number' ? c.level - 1 : (G.progression?.items?.[c.id] || 0); }
    const rarity = evo ? 'evolution' : (c.rarity || ITEM_DEFS[c.id]?.rarity || (c.type === 'weapon' ? 'rare' : 'common'));
    const isNew = c.isNew ?? (cur === 0 && c.type !== 'gold' && c.type !== 'heal');
    return { cur: Math.max(0, cur), max, rarity, isNew, evo };
  }
  function chestAnimHTML(evoReady) {
      const A = crateUI();
      const sparks = Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * Math.PI * 2 + (k % 2) * 0.2, d = 90 + (k % 3) * 40; return `<i class="spk${k % 3 === 0 ? ' w' : ''}" style="--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d * 0.8 - 30).toFixed(0)}px"></i>`; }).join('');
      return `<div class="chestanim${evoReady ? ' evo' : ''}">
        <div class="cflash"></div>
        <div class="cstage">
          <div class="rays"></div>
          <div class="cdrop">
            <div class="crattle">
              <img class="copen" src="${A.open}" alt=""><div class="cglow"></div>
              <img class="cbody" src="${A.body}" alt="">
              <img class="clid" src="${A.lid}" alt="">
              <div class="sparks">${sparks}</div>
            </div>
          </div>
        </div>
        ${win('cplate', `<b>${evoReady ? 'EVOLUTION CRATE' : 'SUPPLY DROP'}</b><span class="ja">${evoReady ? '進化物資' : '補給物資'}</span>`, 'gold')}
      </div>`;
    }

  function renderOffer(chest) {
    const o = G.progression?.offer;
    offerRef = o; offerChoicesRef = o?.choices;
    const choices = o?.choices || [];
    const r = G.run || {}, pr = G.progression || {};
    const evoReady = choices.some((c) => c.type === 'evolve' || c.type === 'evolution');
    const opening = chest && nowS() < chestReadyAt;
    navDesc = [];
    const rows = choices.map((c, i) => {
      const { cur, max, rarity, isNew, evo } = choiceInfo(c);
      const typeLbl = evo ? 'EVOLUTION' : c.type === 'weapon' ? 'WEAPON' : c.type === 'item' ? 'ITEM' : String(c.type || '').toUpperCase();
      const typeJa = evo ? '進化' : c.type === 'weapon' ? '武器' : c.type === 'item' ? 'アイテム' : '';
      const tags = (c.tags || []).slice(0, 4).map((t) => `<span>${esc(String(t).toUpperCase())}</span>`).join('');
      navDesc[i] = `<div class="dt"><span class="rt" style="color:${RARITY_COL[rarity] || RARITY_COL.common}">${typeLbl}${evo ? '' : ' / ' + rarity.toUpperCase()}</span><span class="ja">${typeJa} ${evo ? '' : RARITY_JA[rarity] || ''}</span></div>
        <p class="dn">${esc(c.name)}${isNew ? '' : ` <span class="lvl">LV ${cur} &gt; ${cur + 1}</span>`}</p>
        <p>${esc(c.desc)}</p>${tags ? `<div class="tags">${tags}</div>` : ''}
        <p class="hint"><i class="pg x"></i><span class="h0">${banishMode ? 'BANISH FOR THIS RUN' : 'TAKE THIS'}</span><span class="h1">TAP AGAIN TO ${banishMode ? 'BANISH' : 'CONFIRM'}</span></p>`;
      const rc = RARITY_COL[rarity] || RARITY_COL.common;
      let cat = '';
      const ci = c.type === 'item' && ITEM_DEFS[c.id]?.evo ? G.progression?.catalystInfo?.(c.id) : null;
      if (ci && !ci.evolved) {
        const wn = esc(ci.weaponName.toUpperCase());
        cat = ci.owned
          ? (ci.level >= ci.max ? `<span class="cat ok">CATALYST: ${wn} IS MAXED, EVOLVES AT THE NEXT CRATE</span>`
            : `<span class="cat">CATALYST: ${wn} LV ${ci.level}/${ci.max}, EVOLVES ONCE MAXED</span>`)
          : `<span class="cat no">CATALYST FOR ${wn} (YOU DON'T HAVE IT)</span>`;
      }
      // weapons: which item evolves it, and whether you already hold it
      const wev = c.type === 'weapon' ? WEAPON_DEFS[c.id]?.evolve : null;
      if (wev && ITEM_DEFS[wev.needs] && !G.arsenal?.has(wev.into)) {
        const iname = esc(ITEM_DEFS[wev.needs].name.toUpperCase());
        cat = (G.progression?.items?.[wev.needs] || 0) > 0
          ? `<span class="cat ok">CATALYST ${iname}: OWNED, EVOLVES AT MAX LEVEL</span>`
          : `<span class="cat">EVOLVES WITH ${iname} (NOT OWNED YET)</span>`;
      }
      return `<button class="mi crow r-${rarity}" data-nav data-d="${i}" data-act="choose" data-i="${i}" style="--rc:${rc}">
        <span class="ic">${img(choiceIcon(c, WEAPON_DEFS, ITEM_DEFS))}</span>
        <span class="mt"><b>${esc(c.name)}</b><span class="sub">${isNew ? '<em class="new">NEW</em>' : `<em class="lv">LV${cur + 1}</em>`}${evo ? '' : pips(max, cur, cur)}<span class="rt" style="color:${rc}">${typeLbl}${evo ? '' : ' / ' + rarity.toUpperCase()}</span></span>
          <span class="cd">${esc(c.desc || '')}</span>${cat}</span>
        <span class="key">${i + 1}</span></button>`;
    }).join('');
    const cost = typeof pr.rerollCost === 'function' ? pr.rerollCost() : pr.rerollCost;
    const canReroll = !chest && (r.rerolls > 0 || (cost && (r.gold || 0) >= cost));
    const canBanish = !chest && (r.banishes || 0) > 0;
    let k = choices.length;
    const cmd = [];
    if (!chest) {
      navDesc[k] = `<div class="dt"><span class="rt">REROLL</span><span class="ja">引き直し</span></div><p>Draw a new set of choices.</p><p class="hint">${r.rerolls > 0 ? `${r.rerolls} FREE LEFT` : cost ? `COSTS ${cost} BIOMASS` : 'NONE LEFT'} [R]</p>`;
      cmd.push(`<button class="mi sm${canReroll ? '' : ' dis'}" data-nav data-d="${k++}" data-act="reroll"><span class="mt"><b>REROLL</b></span><span class="mr">${r.rerolls > 0 ? r.rerolls : cost ? bio(cost) : '0'}</span></button>`);
      navDesc[k] = `<div class="dt"><span class="rt" style="color:#ff6a6a">BANISH</span><span class="ja">除外</span></div><p>Pick a choice to remove it from this run for good.</p><p class="hint">${r.banishes || 0} LEFT [B]</p>`;
      cmd.push(`<button class="mi sm${canBanish ? '' : ' dis'}${banishMode ? ' on' : ''}" data-nav data-d="${k++}" data-act="banish"><span class="mt"><b>BANISH</b></span><span class="mr">${r.banishes || 0}</span></button>`);
    }
    if (typeof pr.skip === 'function') {
      navDesc[k] = `<div class="dt"><span class="rt">SKIP</span><span class="ja">スキップ</span></div><p>Take nothing and get back on air.</p>`;
      cmd.push(`<button class="mi sm" data-nav data-d="${k++}" data-act="skip"><span class="mt"><b>SKIP</b></span></button>`);
    }
    const head = chest
      ? winHead(evoReady ? 'EVOLUTION READY' : 'SUPPLY CRATE', evoReady ? '進化可能' : '補給物資', 'gold', 'CHOOSE 1')
      : winHead(banishMode ? 'BANISH WHICH?' : '<span class="blinky">LEVEL UP!</span>', banishMode ? '除外' : 'レベルアップ', banishMode ? 'red' : 'gold', `LV ${r.level || ''}`);
    screen.innerHTML = `<div class="page offer-page${chest ? ' is-chest' : ''}${opening ? ' opening' : ''}${banishMode ? ' banishing' : ''}">
      <div class="ocontent">
        ${head}
        ${win('wlist olist', `<div class="crows">${rows}</div>` + (cmd.length ? `<div class="sep"></div><div class="hrow">${cmd.join('')}</div>` : ''), banishMode ? 'red' : 'win')}
        ${prompts([['d', 'MOVE'], ['x', 'CONFIRM'], ...(chest ? [] : [['t', 'REROLL', 'reroll'], ['s', 'BANISH', 'banish']])])}
      </div>
    </div>`;
  }

  // ----- pause
  function statValue(k, v) {
    const d = STAT_DEFS[k];
    if (d.kind === 'mult' || d.pct) return `${Math.round(v * 100)}%`;
    return `${Math.round(v * 10) / 10}`;
  }
  function buildSummaryHTML() {
    const ws = (G.arsenal?.list || []).map((w) => `<div class="bw">${img(weaponIcon(w.id, w.def))}<b>${esc(w.def.name)}</b>${pips(w.def.maxLevel || 8, w.level)}</div>`).join('');
    const items = G.progression?.items || {};
    const is = Object.keys(items).filter((id) => ITEM_DEFS[id] && items[id]).map((id) => `<div class="bi r-${ITEM_DEFS[id].rarity || 'common'}">${img(itemIcon(id, ITEM_DEFS[id]))}<span>${esc(ITEM_DEFS[id].name)}</span>${items[id] > 1 ? `<b>x${items[id]}</b>` : ''}</div>`).join('');
    const st = G.player?.stats;
    const KEY = ['maxHp', 'might', 'area', 'cooldown', 'amount', 'moveSpeed', 'armor', 'regen', 'crit', 'critMult', 'pickup', 'luck', 'duration', 'speed', 'dodge', 'lifesteal', 'growth', 'greed', 'revival', 'structure'];
    const stats = st ? KEY.filter((k) => STAT_DEFS[k]).map((k) => {
      const d = STAT_DEFS[k], v = st[k], base = d.base;
      const diff = v - base, good = d.lowerIsBetter ? diff < -1e-6 : diff > 1e-6, bad = d.lowerIsBetter ? diff > 1e-6 : diff < -1e-6;
      return `<div class="st${good ? ' up' : bad ? ' down' : ''}"><span>${esc(d.label)}</span><i></i><b>${statValue(k, v)}</b></div>`;
    }).join('') : '';
    return `<div class="bsec"><h3>WEAPONS<span class="ja">武器</span></h3>${ws || '<i class="none">NONE</i>'}</div>
      <div class="bsec"><h3>ITEMS<span class="ja">アイテム</span></h3><div class="bis">${is || '<i class="none">NO ITEMS YET</i>'}</div></div>
      <div class="bsec"><h3>STATUS<span class="ja">能力値</span></h3><div class="stats">${stats}</div></div>`;
  }
  function renderPause() {
    const menu = quitArm
      ? mi('noquit', 'NO', 'いいえ', { back: 1 }) + mi('quit', 'YES, QUIT', 'はい', { cls: 'danger' })
      : mi('resume', 'RESUME', '再開', { back: 1 }) + mi('toggleSettings', showSettings ? 'STATUS' : 'OPTIONS', showSettings ? '能力値' : 'オプション') + mi('quit', 'QUIT RUN', '中止');
    screen.innerHTML = `<div class="page pause-page">
      <div class="pcol">
        ${winHead(quitArm ? 'QUIT THIS RUN?' : 'PAUSE', quitArm ? '本当に中止しますか' : '一時停止', quitArm ? 'red' : 'win')}
        ${win('wlist pmenu', menu, quitArm ? 'red' : 'win')}
        ${win('pinfo', `<span>TIME <b>${fmtTime(G.run?.time)}</b></span><span>LV <b>${G.run?.level || 1}</b></span><span>${esc(G.director?.threat || '')}</span>`, 'grey')}
      </div>
      ${win('pbody scroll', showSettings ? `<div class="wlist">${optionRows()}</div>` : buildSummaryHTML())}
      ${prompts([['d', 'MOVE'], ['x', 'SELECT'], ['st', 'RESUME', 'resume']])}
    </div>`;
  }

  // ----- game over / win
  function renderEnd(won) {
    loadPortraits();
    const r = G.run || {}, s = G.save;
    const best = s.best?.[r.characterId];
    const newBest = best && Math.round(r.score) > 0 && best.score === Math.round(r.score);
    const dmg = {};
    for (const k in r.damageDealt || {}) dmg[k] = r.damageDealt[k];
    for (const w of G.arsenal?.list || []) if (w.damage && !dmg[w.id]) dmg[w.id] = w.damage;
    const rows = Object.entries(dmg).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const top = rows[0]?.[1] || 1;
    const dmgHTML = rows.map(([id, v]) => {
      const d = WEAPON_DEFS[id] || { name: id };
      return `<div class="drow" style="--c:${hex(d.color, '#ffae42')}">${img(weaponIcon(id, d))}<span class="dn">${esc(d.name)}</span><div class="dbar"><div style="width:${Math.max(4, Math.round(v / top * 100))}%"></div></div><b>${fmtNum(v)}</b></div>`;
    }).join('');
    const unl = (r.unlockedNow || []).map((id) => [id, CHARACTERS[id]]).filter((x) => x[1])
      .map(([id, d]) => `<div class="unlock" style="--c:${hex(d.color)}">${portraitHTML(id, 96, false)}<div><small>NEW KAIJU UNLOCKED</small><b>${esc(d.name)}</b><span>${esc(d.title || '')}</span></div></div>`).join('');
    const cname = esc(CHARACTERS[r.characterId]?.name || '');
    const by = r.killedBy ? ` / DOWNED BY ${esc(String(r.killedBy).toUpperCase())}` : '';
    const card = won
      ? `<div class="ecard win"><div class="ec-tag">SPECIAL REPORT<span class="ja">特別報道番組</span></div><div class="ec-main"><b>CITY CONQUERED</b>${ja('都市陥落 ・ 最終兵器 撃破')}</div><div class="ec-sub">${cname} / THE FINAL WEAPON HAS FALLEN</div></div>`
      : `<div class="ecard lost"><div class="ec-noise"></div><div class="ec-plate"><b>TECHNICAL DIFFICULTIES</b>${ja('放送中断')}<small>PLEASE STAND BY</small></div><div class="ec-sub">SIGNAL LOST AT ${fmtTime(r.time)}${by}</div></div>`;
    const line = (k, v, cls = '') => `<div class="rr ${cls}"><span>${k}</span><i></i><b>${v}</b></div>`;
    screen.innerHTML = `<div class="page end-page ${won ? 'won' : 'lost'}">
      ${card}
      ${win('ebody scroll', `
        <div class="rh">FINAL REPORT<span class="ja">最終報告</span></div>
        <div class="score"><span>SCORE</span><b>${Math.round(r.score || 0).toLocaleString('en-US')}</b>${newBest ? '<em>NEW RECORD</em>' : ''}</div>
        ${r.killedBy && !won ? line('DOWNED BY', esc(String(r.killedBy).toUpperCase()), 'bad') : ''}
        ${line('TIME', fmtTime(r.time))}${line('LEVEL', r.level || 1)}${line('KILLS', fmtNum(r.kills))}
        ${line('BUILDINGS', fmtNum(r.buildings))}${line('BOSSES', r.bossesKilled || 0)}${line('BIOMASS', '+' + fmtNum(r.biomassBanked), 'good')}
        ${unl}
        ${dmgHTML ? `<div class="bsec"><h3>DAMAGE BY WEAPON<span class="ja">武器別ダメージ</span></h3>${dmgHTML}</div>` : ''}`)}
      <div class="eside">
        ${win('memcard', '<i class="mc"></i><div><b>MEMORY CARD SLOT 1</b><span class="mcs">SAVING... DO NOT REMOVE</span></div>', 'grey')}
        ${win('wlist emenu', mi('retry', 'RE-BROADCAST', 'もう一度') + mi('toSelect', 'CHANGE KAIJU', '怪獣変更') + mi('toLab', 'GENE LAB', '研究所') + mi('toTitle', 'TITLE', 'タイトル', { back: 1 }))}
        ${prompts([['d', 'MOVE'], ['x', 'SELECT']])}
      </div>
    </div>`;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { const m = screen.querySelector('.mcs'); if (m) { m.textContent = 'SAVED. 1 BLOCK USED'; m.classList.add('ok'); } }, 1300);
  }

  // ---------------------------------------------------------------- cursor
  const navList = () => screen.querySelectorAll('[data-nav]');
  function applyNav(scroll) {
    const l = navList();
    if (!l.length) return;
    navI = Math.max(0, Math.min(l.length - 1, navI));
    for (let i = 0; i < l.length; i++) l[i].classList.toggle('cur', i === navI);
    l.forEach((n, i) => n.classList.toggle('armed', i === armed && n.hasAttribute('data-two')));
    if (scroll) l[navI].scrollIntoView?.({ block: 'nearest' });
    const box = screen.querySelector('.dbox');
    if (box) { const d = l[navI].dataset.d; box.innerHTML = d != null && navDesc[d] ? navDesc[d] : ''; box.classList.toggle('armed', armed === navI); }
  }
  function moveNav(d) {
    const l = navList(); if (!l.length) return;
    let i = navI;
    for (let k = 0; k < l.length; k++) { i = (i + d + l.length) % l.length; if (!l[i].classList.contains('dis') || k === l.length - 1) break; }
    navI = i; armed = -1; sfx('click'); applyNav(true);
  }
  function navIndexOf(n) { return [...navList()].indexOf(n); }

  function render() {
    const st = G.state;
    const prev = shown;
    shown = st;
    if (st !== 'play' && st !== 'paused') G.input?.clearPresses?.();
    if (st !== prev) { banishMode = false; showSettings = false; quitArm = false; navI = 0; armed = -1; }
    if (st !== prev && st !== 'play') G.input?.releaseAll?.(); // menus let go of the stick
    setClass(hud, 'show', st === 'play' || st === 'paused' || st === 'levelup' || st === 'chest');
    setClass(hud, 'dim', st !== 'play');
    root.dataset.state = st;
    screen.className = 'screen s-' + st;
    clearTimeout(chestTimer);
    clearTimeout(saveTimer);
    chestLayer.innerHTML = '';
    if (st === 'title') renderTitle();
    else if (st === 'select') renderSelect();
    else if (st === 'lab') renderLab();
    else if (st === 'levelup') { offerOpenT = G.time; renderOffer(false); }
    else if (st === 'chest') { offerOpenT = G.time; chestReadyAt = nowS() + 1.85; renderOffer(true); chestLayer.innerHTML = chestAnimHTML(!!G.progression?.offer?.evolution); chestTimer = setTimeout(() => { chestLayer.innerHTML = ''; if (G.state === 'chest') { renderOffer(true); applyNav(); } }, 1900); }
    else if (st === 'paused') renderPause();
    else if (st === 'over' || st === 'win') { renderEnd(st === 'win'); if (st === 'over') wobble(1.5); }
    else screen.innerHTML = '';
    applyNav();
    // menu music
    if (MENU_STATES[st] && G.audio && G.audio.track !== 'title') G.audio.music('title');
  }

  function rerender() { const keep = showSettings, bm = banishMode; shown = null; render(); showSettings = keep; banishMode = bm; refreshScreen(); }
  function refreshScreen() {
    // re-render the current screen without resetting local modes or the cursor
    const st = G.state;
    if (st === 'title') renderTitle(); else if (st === 'select') renderSelect(); else if (st === 'lab') renderLab();
    else if (st === 'levelup') renderOffer(false); else if (st === 'chest') renderOffer(true); else if (st === 'paused') renderPause();
    else if (st === 'over' || st === 'win') renderEnd(st === 'win');
    applyNav();
  }

  // ---------------------------------------------------------------- actions
  function choose(i) {
    const o = G.progression?.offer;
    if (!o || !o.choices?.[i]) return;
    if (G.state === 'chest' && nowS() < chestReadyAt) return;
    if (banishMode) {
      if ((G.run?.banishes || 0) <= 0) { sfx('error'); return; }
      G.progression.banish?.(i); banishMode = false; armed = -1; sfx('whoosh');
      refreshScreen(); return;
    }
    sfx('select');
    G.progression.choose(i);
  }
  function reroll() {
    if (G.state !== 'levelup') return;
    const before = G.progression?.offer?.choices;
    const ok = G.progression?.reroll?.();
    if (ok !== false && (G.progression?.offer?.choices !== before || G.progression?.offer !== offerRef)) sfx('whoosh');
    else sfx('error');
    armed = -1; refreshScreen();
  }
  function toggleBanish() {
    if (G.state !== 'levelup') return;
    if ((G.run?.banishes || 0) > 0) { banishMode = !banishMode; armed = -1; if (banishMode) navI = 0; refreshScreen(); } else sfx('error');
  }
  function quitRun() {
    for (const k of ['enemies', 'shots', 'pickups', 'arsenal']) G[k]?.clear?.();
    G.progression?.reset?.();
    G.dying = 0;
    titlePhase = 'menu';
    G.state = 'title';
  }
  function cycleChar(d) {
    const ids = Object.keys(CHARACTERS).filter(isUnlocked);
    if (!ids.length) return;
    const i = ids.indexOf(selChar);
    selChar = ids[(i + d + ids.length) % ids.length];
    G.save.lastChar = selChar; sfx('click'); renderSelect(); applyNav();
  }
  function goSelect() { G.state = 'select'; }

  // run an action element (from a tap, a key or the pad)
  function doAct(b, e) {
    const a = b.dataset.act;
    if (a !== 'choose' && a !== 'buy' && a !== 'set' && a !== 'pickChar') sfx('click');
    switch (a) {
      case 'pressStart': titlePhase = 'menu'; navI = 0; sfx('select'); refreshScreen(); break;
      case 'toTitle': titlePhase = 'menu'; G.state = 'title'; break;
      case 'toSelect': goSelect(); break;
      case 'toLab': G.state = 'lab'; break;
      case 'toggleSettings': showSettings = !showSettings; navI = G.state === 'title' ? (showSettings ? 0 : 2) : 1; refreshScreen(); break;
      case 'set': {
        let v = b.dataset.v; v = v === 'true' ? true : v === 'false' ? false : +v;
        const k = b.dataset.k, s = settings();
        // tapping the lowest lit block of a bar again turns it off
        if (b.closest('.obar') && Math.abs((s[k] ?? 0) - v) < 0.01 && v <= 0.1) v = 0;
        s[k] = v; writeSave(G.save); G.audio?.setVolumes?.(); sfx(k === 'sfx' ? 'xp' : 'click'); refreshScreen(); break;
      }
      case 'pickChar': {
        const id = b.dataset.id;
        if (!isUnlocked(id)) { sfx('error'); restartAnim(b, 'shake'); break; }
        sfx('click');
        if (selChar === id && G.state === 'select' && (e?.detail >= 2 || b.classList.contains('sel'))) { G.save.lastChar = id; writeSave(G.save); startRun(id); break; }
        selChar = id; G.save.lastChar = id; renderSelect(); applyNav(); break;
      }
      case 'start': if (isUnlocked(selChar)) { G.save.lastChar = selChar; writeSave(G.save); startRun(selChar); } break;
      case 'retry': startRun(G.run?.characterId && isUnlocked(G.run.characterId) ? G.run.characterId : selChar); break;
      case 'buy': {
        if (buyLab(G.save, b.dataset.id)) { writeSave(G.save); sfx('buy'); renderLab(); applyNav(); navList()[navI]?.classList.add('bought'); }
        else { sfx('error'); restartAnim(b, 'shake'); }
        break;
      }
      case 'choose': choose(+b.dataset.i); break;
      case 'reroll': reroll(); break;
      case 'banish': toggleBanish(); break;
      case 'skip': if (!(G.state === 'chest' && nowS() < chestReadyAt)) G.progression?.skip?.(); break;
      case 'resume': if (G.state === 'paused') G.state = 'play'; break;
      case 'noquit': quitArm = false; navI = 2; refreshScreen(); break;
      case 'quit':
        if (!quitArm) { quitArm = true; navI = 0; refreshScreen(); }
        else quitRun();
        break;
    }
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    const row = e.target.closest('[data-nav]');
    if (row && screen.contains(row)) {
      const i = navIndexOf(row);
      // two-step rows: the first tap only points the hand at it
      if (row.hasAttribute('data-two') && armed !== i && !(G.state === 'chest' && nowS() < chestReadyAt)) {
        navI = i; armed = i; sfx('click'); applyNav(); return;
      }
      if (i >= 0) { navI = i; applyNav(); }
    }
    if (!b) return;
    if (b.dataset.act === 'choose' && G.state === 'levelup' && G.time - offerOpenT < 0.35) return;
    if (b.classList.contains('dis') && b.dataset.act !== 'banish') { sfx('error'); return; }
    doAct(b, e);
  });
  // mouse: hovering points the hand (and arms two-step rows so one click is enough)
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const row = e.target.closest?.('[data-nav]');
    if (!row || !screen.contains(row)) return;
    const i = navIndexOf(row);
    if (i >= 0 && (i !== navI || armed !== i)) { navI = i; armed = i; applyNav(); }
  });

  // menu navigation (keys and pad); gameplay keys are read by the player
  function menuDir(dx, dy) {
    const st = G.state;
    if (st === 'select') { if (dx) cycleChar(dx); else if (dy) cycleChar(dy * 3); return; }
    if (st === 'title' && titlePhase === 'press') return;
    const cur = navList()[navI];
    if (dx && cur?.dataset.opt) { adjustOption(cur, dx); return; }
    if (dy) moveNav(dy);
    else if (dx && cur?.closest('.hrow')) moveNav(dx);
  }
  function confirmCurrent() {
    const st = G.state;
    if (st === 'title' && titlePhase === 'press') { doAct({ dataset: { act: 'pressStart' }, classList: { contains: () => false } }); return; }
    if (st === 'select') { if (isUnlocked(selChar)) { G.save.lastChar = selChar; writeSave(G.save); startRun(selChar); } return; }
    if ((st === 'levelup' || st === 'chest') && G.time - offerOpenT < 0.35) return;
    const cur = navList()[navI];
    if (!cur) return;
    if (cur.dataset.opt) { adjustOption(cur, 1); return; }
    if (cur.classList.contains('dis') && cur.dataset.act !== 'banish') { sfx('error'); return; }
    if (cur.dataset.act) doAct(cur);
  }
  function back() {
    const st = G.state;
    if (st === 'title') { if (showSettings) { showSettings = false; navI = 2; sfx('click'); refreshScreen(); } return; }
    if (st === 'select' || st === 'lab') { sfx('click'); titlePhase = 'menu'; G.state = 'title'; return; }
    if (st === 'levelup' && banishMode) { banishMode = false; refreshScreen(); return; }
    if (st === 'over' || st === 'win') { sfx('click'); goSelect(); }
  }
  addEventListener('keydown', (e) => {
    if (e.repeat && !/Arrow/.test(e.code)) return;
    const st = G.state;
    if (st === 'play') return;
    const c = e.code;
    if (c === 'ArrowUp' || c === 'KeyW') menuDir(0, -1);
    else if (c === 'ArrowDown' || c === 'KeyS') menuDir(0, 1);
    else if (c === 'ArrowLeft' || c === 'KeyA') menuDir(-1, 0);
    else if (c === 'ArrowRight' || c === 'KeyD') menuDir(1, 0);
    else if (c === 'Backspace') back();
    else if ((st === 'levelup' || st === 'chest') && c === 'KeyB') toggleBanish();
    else if (st === 'title' && c === 'KeyL' && titlePhase === 'menu') { sfx('click'); G.state = 'lab'; }
  });

  // gamepad d-pad / stick for menus, with key-repeat
  const pad = { dir: 0, t: 0 };
  function pollPad(dt) {
    if (G.state === 'play') return;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let dx = 0, dy = 0;
    for (const p of pads) {
      if (!p) continue;
      if (p.buttons[12]?.pressed || (p.axes[1] || 0) < -0.6) dy = -1;
      if (p.buttons[13]?.pressed || (p.axes[1] || 0) > 0.6) dy = 1;
      if (p.buttons[14]?.pressed || (p.axes[0] || 0) < -0.6) dx = -1;
      if (p.buttons[15]?.pressed || (p.axes[0] || 0) > 0.6) dx = 1;
    }
    const dir = dy * 3 + dx;
    if (dir !== pad.dir) { pad.dir = dir; pad.t = 0.4; if (dir) menuDir(dx, dy); }
    else if (dir) { pad.t -= dt; if (pad.t <= 0) { pad.t = 0.12; menuDir(dx, dy); } }
  }

  function keys() {
    const inp = G.input; if (!inp) return;
    const st = G.state;
    if (st === 'play') { for (let i = 1; i <= 4; i++) inp.pressed('choice' + i); inp.pressed('reroll'); inp.pressed('confirm'); return; }
    if (st === 'paused') { inp.pressed('special'); if (inp.pressed('confirm')) confirmCurrent(); if (inp.pressed('dash')) { G.state = 'play'; } return; }
    if (st === 'levelup' || st === 'chest') {
      for (let i = 1; i <= 4; i++) if (inp.pressed('choice' + i)) { if (G.time - offerOpenT >= 0.2) choose(i - 1); return; }
      if (inp.pressed('reroll')) reroll();
    }
    if (inp.pressed('confirm')) confirmCurrent();
    if (inp.pressed('pause') || inp.pressed('dash')) back();
    inp.pressed('special');
  }

  // web fonts arrive after the first paint: re-measure the ticker once they are in
  document.fonts?.ready?.then(() => { tk.started = false; });

  const ui = {
    get shown() { return shown; },
    banner,
    news,
    lowerThird,
    wobble,
    render: rerender,
    update(dt) {
      if (G.state !== shown) render();
      // offer changed under us (reroll / chained level ups)
      if ((G.state === 'levelup' || G.state === 'chest') && (G.progression?.offer !== offerRef || G.progression?.offer?.choices !== offerChoicesRef)) {
        if (G.progression?.offer !== offerRef) { navI = 0; armed = -1; offerOpenT = G.time; }
        renderOffer(G.state === 'chest'); applyNav();
      }
      if ((G.dying || 0) > 0 && !dyingSeen) { dyingSeen = true; wobble(1.3); }
      keys();
      pollPad(dt);
      if (hud.classList.contains('show')) updateHUD(dt);
      updateStick();
      updateCaptions(dt);
      updateTicker(dt);
      updateCRT(dt);
    },
  };
  G.ui = ui;
  return ui;
}
