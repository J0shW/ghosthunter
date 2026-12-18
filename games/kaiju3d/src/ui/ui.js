// All DOM UI, styled as the on-air graphics of KTV 8, a 1990s Japanese TV channel covering
// the kaiju attack live (see ART_DIRECTION.md: "KAIJU EMERGENCY BROADCAST"). OWNER: ui & audio agent.
//
// Interface: createUI(startRun) -> ui; ui.update(realDt) every frame; G.ui = ui.
// Screens follow G.state: title, select, lab, play, levelup, chest, paused, over, win.
// Also: ui.banner(text, kind, sub) for one-off announcements ('wave' | 'warn' | 'good'),
//       ui.news(en, ja) to push a headline into the bottom ticker,
//       ui.lowerThird(en, ja, tag, kind) for a caption.
// The HUD is updated cheaply: every write goes through a cache and only touches the DOM
// when the value changed. No emoji, no glows, no rounded or gradient buttons: pixel fonts,
// square bevelled boxes, hard offset shadows, pixel icons (icons.js).

import { G, RUN_LENGTH } from '../core/game.js';
import { writeSave } from '../core/save.js';
import { STAT_DEFS, describeMods } from '../core/stats.js';
import { worldToScreen } from '../engine/renderer.js';
import { CHARACTERS } from '../content/characters.js';
import { WEAPON_DEFS, MAX_WEAPONS } from '../systems/arsenal.js';
import { ITEM_DEFS } from '../content/items.js';
import { LAB, buyLab } from '../content/lab.js';
import { RARITY_COL, weaponIcon, itemIcon, labIcon, glyphIcon, choiceIcon, ditherVignette, noiseURL, stripesURL, scanlineURL } from './icons.js';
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
  root.style.setProperty('--pat-caution', `url(${PAT.caution})`);
  root.style.setProperty('--pat-alert', `url(${PAT.alert})`);
  root.style.setProperty('--pat-noise', `url(${PAT.noise})`);
  root.style.setProperty('--pat-noise2', `url(${PAT.noise2})`);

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
  root.append(crt, fxLayer, stickBase, hud, alertBox, bannerBox, screen);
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
        <div class="hpbar"><div class="lag"></div><div class="fill"></div><span class="lbl">HP<span class="ja">体力</span></span><span class="txt"></span></div>
        <div class="xpbar"><div class="fill"></div></div>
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
      <button class="dashbtn" data-btn="dash"><span class="fill"></span><span class="lbl">DASH<span class="ja">回避</span></span></button>
      <button class="specialbtn" data-btn="special"><span class="fill"></span><span class="lbl"><span class="sp-name">SPECIAL</span><span class="ja">必殺技</span><span class="sp-state">READY</span></span></button>
    </div>
    <div class="ticker">
      <div class="tk-tag">NEWS<span class="ja">速報</span></div>
      <div class="tk-win"><div class="tk-text"></div></div>
      <div class="bug">KTV<b>8</b></div>
    </div>`;
  const q = (s, r = hud) => r.querySelector(s);
  const H = {
    xpFill: q('.xpbar .fill'), lv: q('.lvbox b'), lvbox: q('.lvbox'),
    hp: q('.hpbar'), hpFill: q('.hpbar .fill'), hpLag: q('.hpbar .lag'), hpTxt: q('.hpbar .txt'),
    wslots: q('.wslots'), items: q('.items'),
    tcv: q('.tcv'), tcf: q('.tcf'), tc: q('.tc'), live: q('.live'),
    defcon: q('.defcon'), defconB: q('.defcon b'), defconJ: q('.defcon .ja'),
    combo: q('.combo'), comboNum: q('.combo .cnum'), comboBar: q('.combo .cbar div'),
    kills: q('.kills b'), gold: q('.gold b'),
    bossbars: q('.bossbars'), arrows: q('.arrows'),
    special: q('.specialbtn'), specialFill: q('.specialbtn .fill'), specialName: q('.sp-name'), specialState: q('.sp-state'),
    dash: q('.dashbtn'), dashFill: q('.dashbtn .fill'),
    tkWin: q('.tk-win'), tkText: q('.tk-text'),
  };
  let hpLagV = 1, wKey = '', iKey = '', slowT = 0;
  const bossPool = [], arrowPool = [];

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

  function rebuildWeapons() {
    const list = G.arsenal?.list || [];
    let html = '';
    for (let i = 0; i < MAX_WEAPONS; i++) {
      const w = list[i];
      if (!w) { html += '<div class="slot empty"></div>'; continue; }
      const max = w.level >= (w.def.maxLevel || 8);
      html += `<div class="slot${max ? ' max' : ''}${w.def.evolved ? ' evo' : ''}">${img(weaponIcon(w.id, w.def))}<span class="wl">${max ? 'M' : w.level}</span></div>`;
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
    // xp + level
    setStyle(H.xpFill, 'transform', `scaleX(${Math.min(1, r.xp / (r.xpNext || 1)).toFixed(3)})`);
    setText(H.lv, String(r.level));
    // hp with trailing "lag" bar
    const maxHp = p.stats?.maxHp || 100, hpF = Math.max(0, Math.min(1, p.hp / maxHp));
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
      setStyle(H.comboBar, 'transform', `scaleX(${Math.max(0, Math.min(1, r.comboTimer / 3)).toFixed(2)})`);
      setClass(H.combo, 'hot', r.combo >= 20);
    }
    // special + dash: flat fill rising from the bottom
    const sc = Math.max(0, Math.min(1, p.specialCharge ?? 1));
    setStyle(H.specialFill, 'transform', `scaleY(${sc.toFixed(3)})`);
    setClass(H.special, 'ready', sc >= 1);
    setText(H.specialName, (p.def?.special?.name || 'SPECIAL').toUpperCase());
    setText(H.specialState, sc >= 1 ? 'READY' : Math.floor(sc * 100) + '%');
    const hasDash = typeof p.dashCharge === 'number';
    setClass(H.dash, 'hide', !hasDash);
    if (hasDash) { const dc = Math.max(0, Math.min(1, p.dashCharge)); setStyle(H.dashFill, 'transform', `scaleY(${dc.toFixed(3)})`); setClass(H.dash, 'ready', dc >= 1); }
    // weapons / items (checked a few times a second)
    slowT -= dt;
    if (slowT <= 0) {
      slowT = 0.2;
      let k = ''; for (const w of G.arsenal?.list || []) k += w.id + w.level + ',';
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
      const f = Math.max(0, Math.min(1, b.hp / (b.maxHp || 1)));
      e._lagV = e._lagV > f ? Math.max(f, e._lagV - dt * 0.4) : f;
      setText(e._name, (b.def.name || 'BOSS').toUpperCase());
      setText(e._tag, b.def.final ? 'FINAL' : 'TARGET');
      setStyle(e._fill, 'transform', `scaleX(${f.toFixed(3)})`);
      setStyle(e._lag, 'transform', `scaleX(${e._lagV.toFixed(3)})`);
      // off-screen arrow for this boss
      const a = arrowEl(n - 1);
      const sp = worldToScreen(b.x, (b.y || 0) + 2, b.z);
      if (sp && !sp.off) { setClass(a, 'hide', true); continue; }
      let nx, ny;
      if (sp) { nx = sp.nx; ny = -sp.ny; } else { nx = b.x - p.x; ny = b.z - p.z; }
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const W = innerWidth, Hh = innerHeight;
      const m = 34, hw = W / 2 - m, hh = Hh / 2 - m - 50;
      const k2 = Math.min(Math.abs(hw / (nx || 1e-6)), Math.abs(hh / (ny || 1e-6)));
      const x = W / 2 + nx * k2, y = Hh / 2 + 10 + ny * k2;
      setClass(a, 'hide', false);
      setStyle(a, 'transform', `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`);
      setStyle(a, '--a', `${Math.atan2(ny, nx).toFixed(2)}rad`);
    }
    for (let j = n; j < bossPool.length; j++) setClass(bossPool[j], 'hide', true);
    for (let j = n; j < arrowPool.length; j++) setClass(arrowPool[j], 'hide', true);
  }

  // joystick visual
  function updateStick() {
    const s = G.input?.stick;
    const on = G.state === 'play' && s?.active;
    setClass(stickBase, 'on', !!on);
    if (on) {
      setStyle(stickBase, 'transform', `translate(${s.ox | 0}px,${s.oy | 0}px)`);
      let dx = s.x - s.ox, dy = s.y - s.oy; const l = Math.hypot(dx, dy); if (l > 56) { dx *= 56 / l; dy *= 56 / l; }
      setStyle(stickKnob, 'transform', `translate(${dx | 0}px,${dy | 0}px)`);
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
  function lowerThird(en, jaTxt, tag = 'LIVE', kind = 'info', icon = null) {
    if (ltQ.length > 3) ltQ.shift();
    ltQ.push({ en, ja: jaTxt, tag, kind, icon });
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
    setClass(bannerBox, 'hide', !live);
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
  let startT = 0, lastHeal = -9;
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
    lowerThird(`${(e?.def?.name || 'TARGET').toUpperCase()} DESTROYED`, '新型兵器 撃破 ・ 補給物資を確認', 'REPORT', 'good', glyphIcon('crate', '#a89a6a'));
    news(`DEFENSE CORPS LOSES ${(e?.def?.name || 'PROTOTYPE').toUpperCase()}`, '兵器 撃破', true);
    wobble(0.8);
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
  ev.on('levelUp', () => restartAnim(H.lvbox, 'pop'));
  let bAnn = 0, kAnn = 0;
  ev.on('buildingDown', () => { const b = G.run?.buildings || 0; if (b >= bAnn + 25) { bAnn = b - (b % 25); news(`${b} BUILDINGS DESTROYED`, `建物${b}棟 倒壊`); } });
  ev.on('enemyKilled', () => { const k = G.run?.kills || 0; if (k >= kAnn + 500) { kAnn = k - (k % 500); news(`DEFENSE CORPS LOSSES PASS ${k}`, `被害 ${k}`); } });
  ev.on('special', () => { if (G.player?.def?.special?.name) news(`EYEWITNESS: "${G.player.def.special.name.toUpperCase()}" SEEN DOWNTOWN`, '目撃情報'); });
  ev.on('runStart', () => {
    ltQ.length = 0; alQ.length = 0; ltEl?.remove(); alEl?.remove(); ltEl = alEl = null; ltT = alT = 0;
    hpLagV = 1; wKey = iKey = ''; for (const b of bossPool) b._lagV = 1;
    bAnn = 0; kAnn = 0; tk.q.length = 0; tk.started = false; startT = G.time;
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
    if (locked) return `<div class="portrait nosig" style="--c:${hex(d.color)}"><div class="ns">NO SIGNAL<span class="ja">信号なし</span></div>${img(glyphIcon('lock', '#f4f1e8'), 'pi lockic')}</div>`;
    const url = portraitURL(id, size);
    if (url) return `<div class="portrait" style="--c:${hex(d.color)}"><img class="pimg" src="${url}" alt="" draggable="false"></div>`;
    return `<div class="portrait plate" data-pk="${id}|${size}" style="--c:${hex(d.color)}"><b>${esc((d.name || id)[0])}</b><span class="ja">${esc(CHAR_JA[id] || '')}</span></div>`;
  }

  // ---------------------------------------------------------------- screens
  let shown = null, selChar = G.save.lastChar && CHARACTERS[G.save.lastChar] ? G.save.lastChar : 'rex';
  let showSettings = false, banishMode = false, offerRef = null, offerChoicesRef = null, chestReadyAt = 0, quitArm = false, chestTimer = 0;

  const sfx = (n, o) => G.audio?.sfx?.(n, o);
  const isUnlocked = (id) => (G.save.unlocked || []).includes(id);
  const btn = (act, en, jaTxt, cls = '', extra = '') => `<button class="btn ${cls}" data-act="${act}" ${extra}><span class="en">${en}</span>${jaTxt ? `<span class="ja">${esc(jaTxt)}</span>` : ''}</button>`;
  const head = (en, jaTxt, cls = '') => `<div class="phead ${cls}"><b>${en}</b>${ja(jaTxt)}</div>`;

  function logo() {
    return `<div class="logo">
      <div class="l-ch">KTV<b>8</b><span>SPECIAL PROGRAMMING</span></div>
      <div class="l1">KAIJU</div>
      <div class="l2">SURVIVORS <em>3D</em></div>
      <div class="l3 ja">怪獣サバイバーズ</div>
    </div>`;
  }

  function settingsHTML() {
    const s = settings();
    const seg = (key, opts, cur) => `<div class="seg">${opts.map(([v, l]) => `<button data-act="set" data-k="${key}" data-v="${v}" class="${String(cur ?? s[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const slider = (key, en, jaTxt, def) => `<label class="srow"><span class="sl">${en}${ja(jaTxt)}</span><input type="range" min="0" max="1" step="0.05" value="${s[key] ?? def}" data-k="${key}"></label>`;
    return `<div class="settings">
      ${slider('sfx', 'SFX', '効果音', 0.8)}
      ${slider('music', 'MUSIC', '音楽', 0.5)}
      <div class="srow"><span class="sl">SHAKE${ja('画面振動')}</span>${seg('shake', [[0, 'OFF'], [0.5, 'LOW'], [1, 'FULL']])}</div>
      <div class="srow"><span class="sl">DAMAGE NUMBERS${ja('ダメージ表示')}</span>${seg('damageNumbers', [[true, 'ON'], [false, 'OFF']])}</div>
      <div class="srow"><span class="sl">CRT EFFECT${ja('ブラウン管')}</span>${seg('crt', [[true, 'ON'], [false, 'OFF']], crtOn())}</div>
    </div>`;
  }

  function renderTitle() {
    const s = G.save, t = s.totals || {};
    let bestT = 0, bestS = 0;
    for (const id in s.best || {}) { bestT = Math.max(bestT, s.best[id].time || 0); bestS = Math.max(bestS, s.best[id].score || 0); }
    const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
    const mid = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0'];
    screen.innerHTML = `<div class="page title-page">
      <div class="testcard">
        <div class="tbars">${bars.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
        <div class="tmid">${mid.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
        <div class="tlow"><i style="background:#00214c"></i><i style="background:#fff"></i><i style="background:#32006a"></i><i style="background:#131313"></i><i style="background:#090909"></i><i style="background:#1d1d1d"></i><i style="background:#131313"></i></div>
        <div class="tc-plate">${logo()}</div>
        <div class="tc-clock"><span class="rec"><i></i>STANDBY</span><span class="ja">試験放送</span></div>
      </div>
      <div class="title-menu scroll">
        ${btn('toSelect', 'START BROADCAST', '放送開始', 'big primary')}
        <div class="btnrow">
          ${btn('toLab', `GENE LAB <small class="bio">${img(glyphIcon('helix', '#5ff07a'))}${fmtNum(s.biomass)}</small>`, '遺伝子研究所')}
          ${btn('toggleSettings', 'SETTINGS', '設定', showSettings ? 'on' : '')}
        </div>
        ${showSettings ? settingsHTML() : ''}
        <div class="records">
          <div class="rec-h">RATINGS<span class="ja">記録</span></div>
          <div class="rr"><span>BEST TIME</span><i></i><b>${fmtTime(bestT)}</b></div>
          <div class="rr"><span>BEST SCORE</span><i></i><b>${fmtNum(bestS)}</b></div>
          <div class="rr"><span>WINS / RUNS</span><i></i><b>${t.wins || 0} / ${t.runs || 0}</b></div>
          <div class="rr"><span>TOTAL KILLS</span><i></i><b>${fmtNum(t.kills)}</b></div>
        </div>
        <div class="tfoot">KTV 8 · BROADCAST 1997 · ENTER = START</div>
      </div>
    </div>`;
  }

  function charStatChips(def) {
    const chips = [];
    const st = def.stats || {};
    chips.push(`<span class="chip">${Math.round(st.maxHp ?? STAT_DEFS.maxHp.base)} HP</span>`);
    if (def.speed) chips.push(`<span class="chip">SPD ${def.speed}</span>`);
    for (const k in st) {
      if (k === 'maxHp' || !STAT_DEFS[k]) continue;
      const d = STAT_DEFS[k];
      const v = d.kind === 'mult' ? st[k] / (d.base || 1) - 1 : st[k] - d.base;
      if (Math.abs(v) < 1e-6) continue;
      const txt = describeMods({ [k]: v })[0];
      const good = d.lowerIsBetter ? v < 0 : v > 0;
      chips.push(`<span class="chip ${good ? 'up' : 'down'}">${esc(txt)}</span>`);
    }
    return chips.join('');
  }

  function renderSelect() {
    loadPortraits();
    const ids = Object.keys(CHARACTERS);
    if (!isUnlocked(selChar) || !CHARACTERS[selChar]) selChar = ids.find(isUnlocked) || ids[0];
    const cards = ids.map((id, i) => {
      const d = CHARACTERS[id], un = isUnlocked(id), b = G.save.best?.[id];
      return `<button class="ccard${un ? '' : ' locked'}${id === selChar ? ' sel' : ''}" data-act="pickChar" data-id="${id}" style="--c:${hex(d.color)}">
        ${portraitHTML(id, 96, !un)}
        <div class="cname"><span class="cnum">${p2(i + 1)}</span>${esc(un ? d.name || id : '???')}</div>
        <div class="ctitle">${un ? (b ? `${b.won ? 'WON · ' : 'BEST '}${fmtTime(b.time)}` : esc(d.title || '')) : esc(d.unlock?.text || 'Locked')}</div>
      </button>`;
    }).join('');
    const d = CHARACTERS[selChar] || {};
    const wd = WEAPON_DEFS[d.weapon] || {};
    const b = G.save.best?.[selChar];
    screen.innerHTML = `<div class="page select-page">
      <div class="topbar"><button class="btn back" data-act="toTitle" aria-label="Back">${img(glyphIcon('back', '#f4f1e8'))}</button>${head('CHOOSE YOUR KAIJU', '怪獣を選択')}</div>
      <div class="selbody">
        <div class="cgrid">${cards}</div>
        <div class="cdetail scroll" style="--c:${hex(d.color)}">
          <div class="dhead">${portraitHTML(selChar, 96, false)}<div class="dnames"><div class="dname">${esc(d.name)}</div>${ja(CHAR_JA[selChar])}<div class="dtitle">${esc(d.title || '')}</div></div></div>
          <div class="ddesc">${esc(d.desc || '')}</div>
          <div class="chips">${charStatChips(d)}</div>
          <div class="abil"><span class="tag w">WEAPON<span class="ja">武器</span></span>${img(weaponIcon(d.weapon, wd))}<div><b>${esc(wd.name || d.weapon || '?')}</b><span>${esc(wd.desc || '')}</span></div></div>
          <div class="abil"><span class="tag s">SPECIAL<span class="ja">必殺技</span></span>${img(glyphIcon('star', '#ffd400'))}<div><b>${esc(d.special?.name || '')}</b><span>${esc(d.special?.desc || '')}</span></div></div>
          <div class="abil"><span class="tag p">PASSIVE<span class="ja">特性</span></span>${img(glyphIcon('shield', '#f4f1e8'))}<div><b>${esc(d.passive?.name || '')}</b><span>${esc(d.passive?.desc || '')}</span></div></div>
          ${b ? `<div class="dbest">BEST ${fmtTime(b.time)} · ${fmtNum(b.score)} PTS · ${fmtNum(b.kills)} KILLS${b.won ? ' · WON' : ''}</div>` : ''}
        </div>
      </div>
      <div class="bottombar">${btn('start', `GO LIVE ${img(glyphIcon('play', '#0a0618', true))}`, '生中継開始', 'big primary')}</div>
    </div>`;
  }

  function renderLab() {
    const s = G.save;
    const cards = (LAB || []).map((u) => {
      const lv = s.lab?.[u.id] || 0, max = u.max || 1, maxed = lv >= max;
      let cost = 0; try { cost = maxed ? 0 : u.cost(lv); } catch (e) { cost = 0; }
      const afford = !maxed && (s.biomass || 0) >= cost;
      let eff = ''; try { eff = lv > 0 ? describeMods(u.mods(lv) || {}).join(', ') : ''; } catch (e) { /* */ }
      return `<button class="lcard${maxed ? ' maxed' : ''}${afford ? ' afford' : ''}" data-act="buy" data-id="${esc(u.id)}">
        <div class="lic">${img(labIcon(u.id))}</div>
        <div class="lbody"><div class="lname">${esc(u.name)}</div><div class="ldesc">${esc(u.desc)}</div>
          <div class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'f' : ''}"></i>`).join('')}</div>
          ${eff ? `<div class="leff">${esc(eff)}</div>` : ''}</div>
        <div class="lcost">${maxed ? 'MAX' : `${img(glyphIcon('helix', '#5ff07a'))}${fmtNum(cost)}`}</div>
      </button>`;
    }).join('');
    screen.innerHTML = `<div class="page lab-page">
      <div class="topbar"><button class="btn back" data-act="toTitle" aria-label="Back">${img(glyphIcon('back', '#f4f1e8'))}</button>${head('GENE LAB', '遺伝子研究所')}<div class="biomass">${img(glyphIcon('helix', '#5ff07a'))}<b>${fmtNum(s.biomass)}</b></div></div>
      <div class="lgrid scroll">${cards || '<div class="lempty">LAB UNDER CONSTRUCTION</div>'}</div>
      <div class="bottombar">${btn('toSelect', `CONTINUE ${img(glyphIcon('play', '#0a0618', true))}`, '怪獣を選択', 'big primary')}</div>
    </div>`;
  }

  // ----- level up / chest
  function choiceInfo(c) {
    const evo = c.type === 'evolve' || c.type === 'evolution';
    let cur = 0, max = 1;
    if (c.type === 'weapon') { const d = WEAPON_DEFS[c.id]; max = c.maxLevel || d?.maxLevel || 8; cur = typeof c.level === 'number' ? c.level - 1 : (G.arsenal?.level?.(c.id) || 0); }
    else if (c.type === 'item') { const d = ITEM_DEFS[c.id]; max = c.maxLevel || d?.max || 1; cur = typeof c.level === 'number' ? c.level - 1 : (G.progression?.items?.[c.id] || 0); }
    const rarity = evo ? 'evolution' : (c.rarity || ITEM_DEFS[c.id]?.rarity || (c.type === 'weapon' ? 'rare' : 'common'));
    const isNew = c.isNew ?? (cur === 0 && c.type !== 'gold' && c.type !== 'heal');
    return { cur: Math.max(0, cur), max, rarity, isNew, evo };
  }

  function cardsHTML(choices) {
    return choices.map((c, i) => {
      const { cur, max, rarity, isNew, evo } = choiceInfo(c);
      const typeLbl = evo ? 'EVOLUTION' : c.type === 'weapon' ? 'WEAPON' : c.type === 'item' ? 'ITEM' : String(c.type || '').toUpperCase();
      const typeJa = evo ? '進化' : c.type === 'weapon' ? '武器' : c.type === 'item' ? 'アイテム' : '';
      const pips = !evo && max > 1 && max <= 12 ? `<div class="pips">${Array.from({ length: max }, (_, k) => `<i class="${k < cur ? 'f' : k === cur ? 'n' : ''}"></i>`).join('')}</div>` : '';
      const tags = (c.tags || []).slice(0, 3).map((t) => `<span>${esc(t)}</span>`).join('');
      const stats = (c.stats || []).slice(0, 3).join(' · ');
      return `<button class="ucard r-${rarity}" data-act="choose" data-i="${i}" style="--rc:${RARITY_COL[rarity] || RARITY_COL.common};--d:${i * 60}ms">
        <span class="key">${i + 1}</span>
        <div class="uic">${img(choiceIcon(c, WEAPON_DEFS, ITEM_DEFS))}</div>
        <div class="ubody">
          <div class="utop">${isNew ? '<span class="new">NEW<span class="ja">新</span></span>' : `<span class="lvl">LV ${cur + 1}</span>`}<span class="utype">${typeLbl}${evo ? '' : ' · ' + rarity.toUpperCase()}<span class="ja">${typeJa}${evo ? '' : ' ' + (RARITY_JA[rarity] || '')}</span></span></div>
          <div class="uname">${esc(c.name)}</div>
          <div class="udesc">${esc(c.desc)}${stats && c.type === 'item' && !String(c.desc || '').includes(stats) ? '' : ''}</div>
          <div class="ufoot">${pips}<div class="tags">${tags}</div></div>
        </div>
      </button>`;
    }).join('');
  }

  function offerControlsHTML() {
    const r = G.run || {}, pr = G.progression || {};
    const cost = typeof pr.rerollCost === 'function' ? pr.rerollCost() : pr.rerollCost;
    const chest = G.state === 'chest';
    const canReroll = !chest && (r.rerolls > 0 || (cost && (r.gold || 0) >= cost));
    const rr = r.rerolls > 0 ? `<b>${r.rerolls}</b>` : cost ? `<b>${img(glyphIcon('helix', '#5ff07a'))}${cost}</b>` : '<b>0</b>';
    return `<div class="ocontrols">
      ${chest ? '' : `<button class="btn small${canReroll ? '' : ' dis'}" data-act="reroll"><span class="en">${img(glyphIcon('reroll', '#2ee6ff'))}REROLL ${rr}</span><span class="ja">引き直し [R]</span></button>`}
      ${chest ? '' : `<button class="btn small${banishMode ? ' on danger' : ''}${(r.banishes || 0) > 0 ? '' : ' dis'}" data-act="banish"><span class="en">${img(glyphIcon('banish', '#e01b24'))}BANISH <b>${r.banishes || 0}</b></span><span class="ja">除外 [B]</span></button>`}
      ${typeof pr.skip === 'function' ? '<button class="btn small" data-act="skip"><span class="en">SKIP</span><span class="ja">スキップ [S]</span></button>' : ''}
    </div>`;
  }

  function renderOffer(chest) {
    const o = G.progression?.offer;
    offerRef = o; offerChoicesRef = o?.choices;
    const choices = o?.choices || [];
    const evoReady = choices.some((c) => c.type === 'evolve' || c.type === 'evolution');
    const opening = chest && G.time < chestReadyAt;
    const hdr = chest
      ? `<div class="ohead chest"><div class="o-tag">SUPPLY DROP</div><div class="o-main"><b>${evoReady ? 'EVOLUTION READY' : 'SUPPLY CRATE'}</b>${ja(evoReady ? '進化可能' : '補給物資 ・ 一つ選べ')}</div></div>`
      : `<div class="ohead"><div class="o-tag">LEVEL ${G.run?.level || ''}</div><div class="o-main"><b>LEVEL UP</b>${ja('レベルアップ ・ 一つ選べ')}</div></div>`;
    const anim = opening ? `<div class="chestanim"><div class="crate">${img(glyphIcon('crate', '#a89a6a'), 'pi cimg')}</div><div class="cl">OPENING<span class="ja">開封中</span></div></div>` : '';
    screen.innerHTML = `<div class="page offer-page${chest ? ' is-chest' : ''}${opening ? ' opening' : ''}${banishMode ? ' banishing' : ''}">
      ${anim}
      <div class="ocontent">
        ${hdr}
        ${banishMode ? '<div class="bhint">TAP A CARD TO BANISH IT FOR THIS RUN<span class="ja">除外するカードを選択</span></div>' : ''}
        <div class="ucards n${choices.length}">${cardsHTML(choices)}</div>
        ${offerControlsHTML()}
      </div>
    </div>`;
  }

  function statValue(k, v) {
    const d = STAT_DEFS[k];
    if (d.kind === 'mult' || d.pct) return `${Math.round(v * 100)}%`;
    return `${Math.round(v * 10) / 10}`;
  }

  function buildSummaryHTML() {
    const ws = (G.arsenal?.list || []).map((w) => `<div class="bw">${img(weaponIcon(w.id, w.def))}<div><b>${esc(w.def.name)}</b><div class="pips">${Array.from({ length: w.def.maxLevel || 8 }, (_, i) => `<i class="${i < w.level ? 'f' : ''}"></i>`).join('')}</div></div></div>`).join('');
    const items = G.progression?.items || {};
    const is = Object.keys(items).filter((id) => ITEM_DEFS[id] && items[id]).map((id) => `<div class="bi r-${ITEM_DEFS[id].rarity || 'common'}">${img(itemIcon(id, ITEM_DEFS[id]))}${items[id] > 1 ? `<b>${items[id]}</b>` : ''}<small>${esc(ITEM_DEFS[id].name)}</small></div>`).join('');
    const st = G.player?.stats;
    const KEY = ['maxHp', 'might', 'area', 'cooldown', 'amount', 'moveSpeed', 'armor', 'regen', 'crit', 'critMult', 'pickup', 'luck', 'duration', 'speed', 'dodge', 'lifesteal', 'growth', 'greed', 'revival', 'structure'];
    const stats = st ? KEY.filter((k) => STAT_DEFS[k]).map((k) => {
      const d = STAT_DEFS[k], v = st[k], base = d.base;
      const diff = v - base, good = d.lowerIsBetter ? diff < -1e-6 : diff > 1e-6, bad = d.lowerIsBetter ? diff > 1e-6 : diff < -1e-6;
      return `<div class="st${good ? ' up' : bad ? ' down' : ''}"><span>${esc(d.label)}</span><b>${statValue(k, v)}</b></div>`;
    }).join('') : '';
    return `<div class="bsec"><h3>WEAPONS<span class="ja">武器</span></h3><div class="bws">${ws || '<i class="none">NONE</i>'}</div></div>
      <div class="bsec"><h3>ITEMS<span class="ja">アイテム</span></h3><div class="bis">${is || '<i class="none">NO ITEMS YET</i>'}</div></div>
      <div class="bsec"><h3>STATS<span class="ja">能力値</span></h3><div class="stats">${stats}</div></div>`;
  }

  function renderPause() {
    quitArm = false;
    screen.innerHTML = `<div class="page pause-page">
      <div class="pcard">
        <div class="ohead"><div class="o-tag">CM</div><div class="o-main"><b>PAUSED</b>${ja('一時停止 ・ しばらくお待ちください')}</div></div>
        <div class="psub">${fmtTime(G.run?.time)} · ${esc(G.director?.threat || '')} · LV ${G.run?.level || 1}</div>
        <div class="pbody scroll">${buildSummaryHTML()}${showSettings ? settingsHTML() : ''}</div>
        <div class="pbtns">
          <button class="btn big primary" data-btn="pause"><span class="en">RESUME ${img(glyphIcon('play', '#0a0618', true))}</span><span class="ja">再開</span></button>
          <div class="btnrow">${btn('toggleSettings', 'SETTINGS', '設定', showSettings ? 'on' : '')}${btn('quit', 'QUIT RUN', '中止', 'danger')}</div>
        </div>
      </div>
    </div>`;
  }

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
      return `<div class="drow" style="--c:${hex(d.color, '#ffae42')}">${img(weaponIcon(id, d))}<span class="dn">${esc(d.name)}</span><div class="dbar"><div style="transform:scaleX(${(v / top).toFixed(3)})"></div></div><b>${fmtNum(v)}</b></div>`;
    }).join('');
    const unl = (r.unlockedNow || []).map((id) => [id, CHARACTERS[id]]).filter((x) => x[1])
      .map(([id, d]) => `<div class="unlock" style="--c:${hex(d.color)}">${portraitHTML(id, 96, false)}<div><small>NEW KAIJU UNLOCKED<span class="ja">新怪獣 出現</span></small><b>${esc(d.name)}</b><span>${esc(d.title || '')}</span></div></div>`).join('');
    const cname = esc(CHARACTERS[r.characterId]?.name || '');
    const card = won
      ? `<div class="ecard win"><div class="ec-tag">SPECIAL REPORT<span class="ja">特別報道番組</span></div><div class="ec-main"><b>CITY CONQUERED</b>${ja('都市陥落 ・ 最終兵器 撃破')}</div><div class="ec-sub">${cname} · THE FINAL WEAPON HAS FALLEN</div></div>`
      : `<div class="ecard lost"><div class="ec-noise"></div><div class="ec-plate"><b>TECHNICAL DIFFICULTIES</b>${ja('放送中断')}<small>PLEASE STAND BY<span class="ja">しばらくお待ちください</span></small></div><div class="ec-sub">${cname} · SIGNAL LOST AT ${fmtTime(r.time)}</div></div>`;
    screen.innerHTML = `<div class="page end-page ${won ? 'won' : 'lost'}">
      ${card}
      <div class="ebody scroll">
        <div class="eh">FINAL REPORT<span class="ja">最終報告</span></div>
        <div class="score"><span>SCORE<span class="ja">得点</span></span><b>${Math.round(r.score || 0).toLocaleString('en-US')}</b>${newBest ? '<em>NEW RECORD<span class="ja">新記録</span></em>' : ''}</div>
        <div class="egrid">
          <div><span>TIME</span><b>${fmtTime(r.time)}</b></div>
          <div><span>KILLS</span><b>${fmtNum(r.kills)}</b></div>
          <div><span>BUILDINGS</span><b>${fmtNum(r.buildings)}</b></div>
          <div><span>BOSSES</span><b>${r.bossesKilled || 0}</b></div>
          <div><span>LEVEL</span><b>${r.level || 1}</b></div>
          <div class="bio"><span>BIOMASS</span><b>+${fmtNum(r.biomassBanked)}</b></div>
        </div>
        ${unl}
        ${dmgHTML ? `<div class="bsec"><h3>DAMAGE BY WEAPON<span class="ja">武器別ダメージ</span></h3>${dmgHTML}</div>` : ''}
      </div>
      <div class="ebtns">
        ${btn('retry', 'RE-BROADCAST', '再放送 ・ もう一度', 'big primary')}
        <div class="btnrow">${btn('toSelect', 'CHANGE KAIJU', '怪獣変更')}${btn('toLab', 'GENE LAB', '研究所')}</div>
      </div>
    </div>`;
  }

  function render() {
    const st = G.state;
    const prev = shown;
    shown = st;
    if (st !== 'play' && st !== 'paused') G.input?.clearPresses?.();
    if (st !== prev) { banishMode = false; showSettings = false; }
    setClass(hud, 'show', st === 'play' || st === 'paused' || st === 'levelup' || st === 'chest');
    setClass(hud, 'dim', st !== 'play');
    root.dataset.state = st;
    screen.className = 'screen s-' + st;
    clearTimeout(chestTimer);
    if (st === 'title') renderTitle();
    else if (st === 'select') renderSelect();
    else if (st === 'lab') renderLab();
    else if (st === 'levelup') renderOffer(false);
    else if (st === 'chest') { chestReadyAt = G.time + 1.5; renderOffer(true); chestTimer = setTimeout(() => { if (G.state === 'chest') renderOffer(true); }, 1550); }
    else if (st === 'paused') renderPause();
    else if (st === 'over' || st === 'win') { renderEnd(st === 'win'); if (st === 'over') wobble(1.5); }
    else screen.innerHTML = '';
    // menu music
    if (MENU_STATES[st] && G.audio && G.audio.track !== 'title') G.audio.music('title');
  }

  function rerender() { const keep = showSettings, bm = banishMode; shown = null; render(); showSettings = keep; banishMode = bm; refreshScreen(); }
  function refreshScreen() {
    // re-render the current screen without resetting local modes
    const st = G.state;
    if (st === 'title') renderTitle(); else if (st === 'select') renderSelect(); else if (st === 'lab') renderLab();
    else if (st === 'levelup') renderOffer(false); else if (st === 'chest') renderOffer(true); else if (st === 'paused') renderPause();
    else if (st === 'over' || st === 'win') renderEnd(st === 'win');
  }

  // ---------------------------------------------------------------- actions
  function choose(i) {
    const o = G.progression?.offer;
    if (!o || !o.choices?.[i]) return;
    if (G.state === 'chest' && G.time < chestReadyAt) return;
    if (banishMode) {
      if ((G.run?.banishes || 0) <= 0) { sfx('error'); return; }
      G.progression.banish?.(i); banishMode = false; sfx('whoosh');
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
    refreshScreen();
  }
  function toggleBanish() {
    if (G.state !== 'levelup') return;
    if ((G.run?.banishes || 0) > 0) { banishMode = !banishMode; refreshScreen(); } else sfx('error');
  }
  function quitRun() {
    for (const k of ['enemies', 'shots', 'pickups', 'arsenal']) G[k]?.clear?.();
    G.progression?.reset?.();
    G.state = 'title';
  }
  function cycleChar(d) {
    const ids = Object.keys(CHARACTERS).filter(isUnlocked);
    if (!ids.length) return;
    const i = ids.indexOf(selChar);
    selChar = ids[(i + d + ids.length) % ids.length];
    G.save.lastChar = selChar; sfx('click'); renderSelect();
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a !== 'choose' && a !== 'buy' && a !== 'set') sfx('click');
    switch (a) {
      case 'toTitle': G.state = 'title'; break;
      case 'toSelect': G.state = 'select'; break;
      case 'toLab': G.state = 'lab'; break;
      case 'toggleSettings': showSettings = !showSettings; refreshScreen(); break;
      case 'set': {
        let v = b.dataset.v; v = v === 'true' ? true : v === 'false' ? false : +v;
        settings()[b.dataset.k] = v; writeSave(G.save); sfx('click'); refreshScreen(); break;
      }
      case 'pickChar': {
        const id = b.dataset.id;
        if (!isUnlocked(id)) { sfx('error'); restartAnim(b, 'shake'); break; }
        if (selChar === id && G.state === 'select' && e.detail >= 2) { G.save.lastChar = id; writeSave(G.save); startRun(id); break; }
        selChar = id; G.save.lastChar = id; renderSelect(); break;
      }
      case 'start': if (isUnlocked(selChar)) { G.save.lastChar = selChar; writeSave(G.save); startRun(selChar); } break;
      case 'retry': startRun(G.run?.characterId && isUnlocked(G.run.characterId) ? G.run.characterId : selChar); break;
      case 'buy': {
        if (buyLab(G.save, b.dataset.id)) { writeSave(G.save); sfx('buy'); renderLab(); const n = screen.querySelector(`[data-id="${CSS.escape(b.dataset.id)}"]`); n?.classList.add('bought'); }
        else { sfx('error'); restartAnim(b, 'shake'); }
        break;
      }
      case 'choose': choose(+b.dataset.i); break;
      case 'reroll': reroll(); break;
      case 'banish': toggleBanish(); break;
      case 'skip': G.progression?.skip?.(); break;
      case 'quit':
        if (!quitArm) { quitArm = true; b.querySelector('.en').textContent = 'TAP AGAIN'; b.querySelector('.ja') && (b.querySelector('.ja').textContent = 'もう一度押して終了'); b.classList.add('armed'); }
        else quitRun();
        break;
    }
  });
  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches?.('input[type=range][data-k]')) { settings()[t.dataset.k] = +t.value; G.audio?.setVolumes?.(); }
  });
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches?.('input[type=range][data-k]')) { writeSave(G.save); if (t.dataset.k === 'sfx') sfx('xp'); }
  });
  // menu-only keys the input module doesn't map (arrows on select, B / S on offers)
  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const st = G.state;
    if (st === 'select') {
      if (e.code === 'ArrowRight' || e.code === 'KeyD') cycleChar(1);
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') cycleChar(-1);
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') cycleChar(3);
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') cycleChar(-3);
    } else if (st === 'levelup' || st === 'chest') {
      if (e.code === 'KeyB') toggleBanish();
      else if (e.code === 'KeyS' && typeof G.progression?.skip === 'function' && !(st === 'chest' && G.time < chestReadyAt)) { sfx('click'); G.progression.skip(); }
    } else if (st === 'title' && e.code === 'KeyL') { sfx('click'); G.state = 'lab'; }
  });

  // keyboard shortcuts for menus (gameplay keys are read by the player)
  function keys() {
    const inp = G.input; if (!inp) return;
    const st = G.state;
    if (st === 'play') { for (let i = 1; i <= 4; i++) inp.pressed('choice' + i); inp.pressed('reroll'); return; }
    if (st === 'levelup' || st === 'chest') {
      for (let i = 1; i <= 4; i++) if (inp.pressed('choice' + i)) { choose(i - 1); return; }
      if (inp.pressed('reroll')) reroll();
      return;
    }
    if (st === 'title') { if (inp.pressed('confirm')) { sfx('click'); G.state = 'select'; } inp.pressed('pause'); }
    else if (st === 'select') { if (inp.pressed('confirm') && isUnlocked(selChar)) { G.save.lastChar = selChar; writeSave(G.save); startRun(selChar); } if (inp.pressed('pause')) G.state = 'title'; }
    else if (st === 'lab') { if (inp.pressed('pause') || inp.pressed('confirm')) G.state = 'title'; }
    else if (st === 'over' || st === 'win') { if (inp.pressed('confirm')) startRun(G.run?.characterId || selChar); if (inp.pressed('pause')) G.state = 'select'; }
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
      if ((G.state === 'levelup' || G.state === 'chest') && (G.progression?.offer !== offerRef || G.progression?.offer?.choices !== offerChoicesRef)) renderOffer(G.state === 'chest');
      keys();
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
