// All DOM UI. OWNER: ui & audio agent.
// Interface: createUI(startRun) -> ui; ui.update(realDt) every frame; G.ui = ui.
// Screens follow G.state: title, select, lab, play, levelup, chest, paused, over, win.
// Also: ui.banner(text, kind) for one-off announcements ('wave' | 'warn' | 'good').
// The HUD is updated cheaply: every write goes through a cache and only touches
// the DOM when the value changed.

import { G, RUN_LENGTH } from '../core/game.js';
import { writeSave } from '../core/save.js';
import { STAT_DEFS, describeMods } from '../core/stats.js';
import { worldToScreen } from '../engine/renderer.js';
import { CHARACTERS } from '../content/characters.js';
import { WEAPON_DEFS, MAX_WEAPONS } from '../systems/arsenal.js';
import { ITEM_DEFS } from '../content/items.js';
import { LAB, buyLab } from '../content/lab.js';

const RARITY = { common: '#cfd8ea', rare: '#3fb0ff', epic: '#c070ff', legendary: '#ffb22e', evolution: '#ff4d6d' };
const MENU_STATES = { title: 1, select: 1, lab: 1 };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hex = (n, d = '#ff9a30') => (typeof n === 'number' ? '#' + n.toString(16).padStart(6, '0') : (n || d));
const fmtTime = (t) => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const fmtNum = (n) => { n = Math.round(n || 0); return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : String(n); };
const iconHTML = (ic) => esc(ic || '?');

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

export function createUI(startRun) {
  const root = document.getElementById('ui');
  root.innerHTML = '';
  const settings = () => G.save.settings;

  // apply screen-shake setting by scaling the camera rig's shake/punch
  if (G.cam && !G.cam._uiWrapped) {
    const shake = G.cam.shake.bind(G.cam), punch = G.cam.punch.bind(G.cam);
    G.cam.shake = (a) => shake(a * (settings()?.shake ?? 1));
    G.cam.punch = (x, z, a) => punch(x, z, a * (settings()?.shake ?? 1));
    G.cam._uiWrapped = true;
  }

  // ---------------------------------------------------------------- layers
  const fxLayer = el('div', 'fxlayer');
  const vignette = el('div', 'vignette'); const flash = el('div', 'hitflash');
  fxLayer.append(vignette, flash);
  const hud = el('div', 'hud');
  const bannerBox = el('div', 'banners');
  const screen = el('div', 'screen');
  const stickBase = el('div', 'stick'); const stickKnob = el('div', 'knob'); stickBase.appendChild(stickKnob);
  root.append(fxLayer, stickBase, hud, bannerBox, screen);

  // ---------------------------------------------------------------- HUD
  hud.innerHTML = `
    <div class="xpbar"><div class="fill"></div></div>
    <div class="toprow">
      <div class="tl">
        <div class="lvb"><small>LV</small><b>1</b></div>
        <div class="hpbar"><div class="lag"></div><div class="fill"></div><span class="txt"></span></div>
      </div>
      <div class="tc">
        <div class="timer">0:00</div>
        <div class="threat">DEFCON 5</div>
      </div>
      <div class="tr">
        <button class="pausebtn" data-btn="pause" aria-label="Pause"><i></i><i></i></button>
      </div>
    </div>
    <div class="loadout"><div class="wslots"></div><div class="items"></div></div>
    <div class="rstats">
      <div class="stat kills"><span class="ic">☠</span><b>0</b></div>
      <div class="stat gold"><span class="ic">🧬</span><b>0</b></div>
      <div class="combo"><div class="cnum"></div><div class="cbar"><div></div></div></div>
    </div>
    <div class="bossbars"></div>
    <div class="arrows"></div>
    <div class="actions">
      <button class="dashbtn" data-btn="dash"><span class="ring"></span><span class="lbl">DASH</span></button>
      <button class="specialbtn" data-btn="special"><span class="ring"></span><span class="core"><span class="sic">★</span><span class="lbl">SPECIAL</span></span></button>
    </div>`;
  const q = (s, r = hud) => r.querySelector(s);
  const H = {
    xpFill: q('.xpbar .fill'), lv: q('.lvb b'),
    hp: q('.hpbar'), hpFill: q('.hpbar .fill'), hpLag: q('.hpbar .lag'), hpTxt: q('.hpbar .txt'),
    wslots: q('.wslots'), items: q('.items'),
    timer: q('.timer'), threat: q('.threat'), combo: q('.combo'), comboNum: q('.combo .cnum'), comboBar: q('.combo .cbar div'),
    kills: q('.kills b'), gold: q('.gold b'),
    bossbars: q('.bossbars'), arrows: q('.arrows'),
    special: q('.specialbtn'), specialLbl: q('.specialbtn .lbl'), dash: q('.dashbtn'),
  };
  let hpLagV = 1, wKey = '', iKey = '', slowT = 0;
  const bossPool = [], arrowPool = [];

  function bossEl(i) {
    if (!bossPool[i]) {
      const b = el('div', 'bossbar', '<div class="bname"></div><div class="bbar"><div class="lag"></div><div class="fill"></div></div>');
      b._name = b.querySelector('.bname'); b._fill = b.querySelector('.fill'); b._lag = b.querySelector('.lag'); b._lagV = 1;
      H.bossbars.appendChild(b); bossPool[i] = b;
    }
    return bossPool[i];
  }
  function arrowEl(i) {
    if (!arrowPool[i]) { const a = el('div', 'barrow', '<div class="tri"></div><span>☠</span>'); H.arrows.appendChild(a); arrowPool[i] = a; }
    return arrowPool[i];
  }

  function rebuildWeapons() {
    const list = G.arsenal?.list || [];
    let html = '';
    for (let i = 0; i < MAX_WEAPONS; i++) {
      const w = list[i];
      if (!w) { html += '<div class="slot empty"></div>'; continue; }
      const max = w.level >= (w.def.maxLevel || 8);
      html += `<div class="slot${max ? ' max' : ''}${w.def.evolved ? ' evo' : ''}" style="--c:${hex(w.def.color, '#5ad')}"><span class="ic">${iconHTML(w.def.icon)}</span><span class="wl">${max ? 'MAX' : w.level}</span></div>`;
    }
    H.wslots.innerHTML = html;
  }
  function rebuildItems() {
    const items = G.progression?.items || {};
    let html = '';
    for (const id in items) {
      const d = ITEM_DEFS[id]; if (!d || !items[id]) continue;
      html += `<div class="item" style="--c:${RARITY[d.rarity] || RARITY.common}"><span>${iconHTML(d.icon)}</span>${items[id] > 1 ? `<b>${items[id]}</b>` : ''}</div>`;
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
    setText(H.hpTxt, `${Math.ceil(p.hp)} / ${Math.round(maxHp)}`);
    setClass(H.hp, 'low', hpF < 0.3);
    setStyle(vignette, 'opacity', hpF < 0.35 && !p.dead ? ((0.35 - hpF) / 0.35 * 0.9 + 0.25).toFixed(2) : '0');
    // timer
    const left = RUN_LENGTH - r.time;
    setText(H.timer, r.finalBoss || left <= 0 ? 'FINAL' : fmtTime(r.time));
    setClass(H.timer, 'final', !!r.finalBoss || left <= 0);
    setClass(H.timer, 'soon', left > 0 && left < 30);
    { const th = String(G.director?.threat || ''); setText(H.threat, th === 'FINAL' ? 'OMEGA INBOUND' : th); }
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
    // special + dash
    const sc = Math.max(0, Math.min(1, p.specialCharge ?? 1));
    setStyle(H.special, '--p', (sc * 100).toFixed(1) + '%');
    setClass(H.special, 'ready', sc >= 1);
    setText(H.specialLbl, (p.def?.special?.name || 'SPECIAL').toUpperCase());
    const hasDash = typeof p.dashCharge === 'number';
    setClass(H.dash, 'hide', !hasDash);
    if (hasDash) { const dc = Math.max(0, Math.min(1, p.dashCharge)); setStyle(H.dash, '--p', (dc * 100).toFixed(1) + '%'); setClass(H.dash, 'ready', dc >= 1); }
    // weapons / items (checked a few times a second)
    slowT -= dt;
    if (slowT <= 0) {
      slowT = 0.2;
      let k = ''; for (const w of G.arsenal?.list || []) k += w.id + w.level + ',';
      if (k !== wKey) { wKey = k; rebuildWeapons(); }
      k = ''; const it = G.progression?.items || {}; for (const id in it) k += id + it[id] + ',';
      if (k !== iKey) { iKey = k; rebuildItems(); }
    }
    // bosses
    const bosses = (G.enemies?.bosses || []).filter((b) => !b.dead);
    for (let i = 0; i < Math.max(bosses.length, bossPool.length); i++) {
      const b = bosses[i], e = bossEl(i);
      if (!b || i >= 3) { setClass(e, 'hide', true); continue; }
      setClass(e, 'hide', false);
      setClass(e, 'final', !!b.def.final);
      const f = Math.max(0, Math.min(1, b.hp / (b.maxHp || 1)));
      e._lagV = e._lagV > f ? Math.max(f, e._lagV - dt * 0.4) : f;
      setText(e._name, (b.def.name || 'BOSS').toUpperCase());
      setStyle(e._fill, 'transform', `scaleX(${f.toFixed(3)})`);
      setStyle(e._lag, 'transform', `scaleX(${e._lagV.toFixed(3)})`);
    }
    // off-screen boss arrows
    const W = innerWidth, Hh = innerHeight;
    for (let i = 0; i < Math.max(bosses.length, arrowPool.length); i++) {
      const b = bosses[i], a = arrowEl(i);
      const s = b && i < 3 ? worldToScreen(b.x, (b.y || 0) + 2, b.z) : null;
      if (!b || i >= 3 || (s && !s.off)) { setClass(a, 'hide', true); continue; }
      let nx, ny;
      if (s) { nx = s.nx; ny = -s.ny; } else { nx = b.x - p.x; ny = b.z - p.z; }
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const m = 34, hw = W / 2 - m, hh = Hh / 2 - m - 40;
      const k2 = Math.min(Math.abs(hw / (nx || 1e-6)), Math.abs(hh / (ny || 1e-6)));
      const x = W / 2 + nx * k2, y = Hh / 2 + 20 + ny * k2;
      setClass(a, 'hide', false);
      setStyle(a, 'transform', `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`);
      setStyle(a, '--a', `${Math.atan2(ny, nx).toFixed(2)}rad`);
    }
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

  // ---------------------------------------------------------------- banners
  const bannerQ = [];
  let bannerT = 0;
  function banner(text, kind = 'wave', sub = '') {
    if (bannerQ.length > 3) bannerQ.shift();
    bannerQ.push({ text, kind, sub });
  }
  function updateBanners(dt) {
    setClass(bannerBox, 'hide', G.state !== 'play' && G.state !== 'paused');
    bannerT -= dt;
    if (bannerT <= 0 && bannerQ.length && (G.state === 'play' || G.state === 'paused')) {
      const b = bannerQ.shift();
      bannerBox.innerHTML = '';
      const e = el('div', 'banner ' + b.kind,
        b.kind === 'warn'
          ? `<div class="stripes"></div><div class="btxt">⚠ WARNING ⚠</div><div class="bsub">${esc(b.text)}</div><div class="stripes"></div>`
          : `<div class="btxt">${esc(b.text)}</div>${b.sub ? `<div class="bsub">${esc(b.sub)}</div>` : ''}`);
      bannerBox.appendChild(e);
      bannerT = b.kind === 'warn' ? 3 : 2.2;
      setTimeout(() => e.remove(), bannerT * 1000 + 50);
    }
  }
  G.events.on('waveEvent', (label) => banner(String(label), 'wave'));
  G.events.on('bossSpawned', (e) => banner((e?.def?.name || 'GIANT THREAT').toUpperCase() + ' APPROACHING', 'warn'));
  G.events.on('bossKilled', (e) => { if (!e?.def?.final) banner((e?.def?.name || 'BOSS').toUpperCase() + ' DOWN', 'good', 'Supply crate dropped'); });
  G.events.on('weaponEvolved', (from, into) => banner('EVOLUTION!', 'good', WEAPON_DEFS[into]?.name || ''));
  G.events.on('playerHit', () => { flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); });
  G.events.on('levelUp', () => { hud.classList.remove('lvflash'); void hud.offsetWidth; hud.classList.add('lvflash'); });
  G.events.on('runStart', () => { bannerQ.length = 0; bannerBox.innerHTML = ''; bannerT = 0; hpLagV = 1; wKey = iKey = ''; for (const b of bossPool) b._lagV = 1; });

  // ---------------------------------------------------------------- screens
  let shown = null, selChar = G.save.lastChar && CHARACTERS[G.save.lastChar] ? G.save.lastChar : 'rex';
  let showSettings = false, banishMode = false, offerRef = null, offerChoicesRef = null, chestReadyAt = 0, quitArm = false;

  const sfx = (n, o) => G.audio?.sfx?.(n, o);
  const isUnlocked = (id) => (G.save.unlocked || []).includes(id);

  function logo(small) {
    return `<div class="logo${small ? ' small' : ''}"><div class="l1">KAIJU</div><div class="l2">SURVIVORS<span class="l3">3D</span></div></div>`;
  }

  function settingsHTML() {
    const s = settings();
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-act="set" data-k="${key}" data-v="${v}" class="${String(s[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    return `<div class="settings scroll">
      <label>SFX <input type="range" min="0" max="1" step="0.05" value="${s.sfx ?? 0.8}" data-k="sfx"></label>
      <label>MUSIC <input type="range" min="0" max="1" step="0.05" value="${s.music ?? 0.5}" data-k="music"></label>
      <div class="row"><span>SCREEN SHAKE</span>${seg('shake', [[0, 'OFF'], [0.5, 'LOW'], [1, 'FULL']])}</div>
      <div class="row"><span>DAMAGE NUMBERS</span>${seg('damageNumbers', [[true, 'ON'], [false, 'OFF']])}</div>
    </div>`;
  }

  function renderTitle() {
    const s = G.save, t = s.totals || {};
    let bestT = 0, bestS = 0;
    for (const id in s.best || {}) { bestT = Math.max(bestT, s.best[id].time || 0); bestS = Math.max(bestS, s.best[id].score || 0); }
    screen.innerHTML = `<div class="page title-page">
      <div class="title-hero">${logo()}<div class="tagline">Survive 15 minutes. Flatten the city.</div></div>
      <div class="title-menu scroll">
        <button class="btn big primary" data-act="toSelect">▶ PLAY</button>
        <div class="btnrow">
          <button class="btn" data-act="toLab">🧪 LAB <small class="bio">🧬 ${fmtNum(s.biomass)}</small></button>
          <button class="btn${showSettings ? ' on' : ''}" data-act="toggleSettings">⚙ SETTINGS</button>
        </div>
        ${showSettings ? settingsHTML() : ''}
        <div class="records">
          <div><b>${fmtTime(bestT)}</b><span>BEST TIME</span></div>
          <div><b>${fmtNum(bestS)}</b><span>BEST SCORE</span></div>
          <div><b>${t.wins || 0}/${t.runs || 0}</b><span>WINS/RUNS</span></div>
          <div><b>${fmtNum(t.kills)}</b><span>KILLS</span></div>
        </div>
      </div>
    </div>`;
  }

  function charStatChips(def) {
    const chips = [];
    const st = def.stats || {};
    chips.push(`❤ ${Math.round(st.maxHp ?? STAT_DEFS.maxHp.base)} HP`);
    if (def.speed) chips.push(`🦶 ${def.speed} SPD`);
    const delta = {};
    for (const k in st) {
      if (k === 'maxHp' || !STAT_DEFS[k]) continue;
      const d = STAT_DEFS[k];
      const v = d.kind === 'mult' ? st[k] / (d.base || 1) - 1 : st[k] - d.base;
      if (Math.abs(v) > 1e-6) delta[k] = v;
    }
    for (const k in delta) {
      const txt = describeMods({ [k]: delta[k] })[0];
      const good = STAT_DEFS[k].lowerIsBetter ? delta[k] < 0 : delta[k] > 0;
      chips.push(`<span class="${good ? 'up' : 'down'}">${esc(txt)}</span>`);
    }
    return chips.map((c) => `<span class="chip">${c}</span>`).join('');
  }

  function renderSelect() {
    const ids = Object.keys(CHARACTERS);
    if (!isUnlocked(selChar) || !CHARACTERS[selChar]) selChar = ids.find(isUnlocked) || ids[0];
    const cards = ids.map((id) => {
      const d = CHARACTERS[id], un = isUnlocked(id), b = G.save.best?.[id];
      return `<button class="ccard${un ? '' : ' locked'}${id === selChar ? ' sel' : ''}" data-act="pickChar" data-id="${id}" style="--c:${hex(d.color)}">
        <div class="cav">${un ? esc((d.name || id)[0]) : '🔒'}</div>
        <div class="cname">${esc(d.name || id)}</div>
        <div class="ctitle">${un ? esc(d.title || '') : esc(d.unlock?.text || 'Locked')}</div>
        ${un && b ? `<div class="cbest">${b.won ? '👑 ' : ''}${fmtTime(b.time)}</div>` : ''}
      </button>`;
    }).join('');
    const d = CHARACTERS[selChar] || {};
    const wd = WEAPON_DEFS[d.weapon] || {};
    const b = G.save.best?.[selChar];
    screen.innerHTML = `<div class="page select-page">
      <div class="topbar"><button class="btn back" data-act="toTitle">◀</button><h2>CHOOSE YOUR KAIJU</h2></div>
      <div class="cgrid scroll">${cards}</div>
      <div class="cdetail scroll" style="--c:${hex(d.color)}">
        <div class="dhead"><div class="dname">${esc(d.name)}</div><div class="dtitle">${esc(d.title || '')}</div></div>
        <div class="ddesc">${esc(d.desc || '')}</div>
        <div class="chips">${charStatChips(d)}</div>
        <div class="abil"><span class="tag w">WEAPON</span><b>${iconHTML(wd.icon)} ${esc(wd.name || d.weapon || '?')}</b><span>${esc(wd.desc || '')}</span></div>
        <div class="abil"><span class="tag s">SPECIAL</span><b>${esc(d.special?.name || '')}</b><span>${esc(d.special?.desc || '')}</span></div>
        <div class="abil"><span class="tag p">PASSIVE</span><b>${esc(d.passive?.name || '')}</b><span>${esc(d.passive?.desc || '')}</span></div>
        ${b ? `<div class="dbest">BEST: ${fmtTime(b.time)} · ${fmtNum(b.score)} pts · ${fmtNum(b.kills)} kills${b.won ? ' · 👑 WON' : ''}</div>` : ''}
      </div>
      <div class="bottombar"><button class="btn big primary" data-act="start">START RAMPAGE ▶</button></div>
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
        <div class="lic">${iconHTML(u.icon)}</div>
        <div class="lbody"><div class="lname">${esc(u.name)}</div><div class="ldesc">${esc(u.desc)}</div>
          <div class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'f' : ''}"></i>`).join('')}</div>
          ${eff ? `<div class="leff">${esc(eff)}</div>` : ''}</div>
        <div class="lcost">${maxed ? 'MAX' : `🧬 ${fmtNum(cost)}`}</div>
      </button>`;
    }).join('');
    screen.innerHTML = `<div class="page lab-page">
      <div class="topbar"><button class="btn back" data-act="toTitle">◀</button><h2>GENE LAB</h2><div class="biomass">🧬 <b>${fmtNum(s.biomass)}</b></div></div>
      <div class="lgrid scroll">${cards || '<div class="lempty">The lab is being built…</div>'}</div>
      <div class="bottombar"><button class="btn big primary" data-act="toSelect">PLAY ▶</button></div>
    </div>`;
  }

  // ----- level up / chest
  function choiceInfo(c) {
    let cur = 0, max = 1;
    if (c.type === 'weapon' || c.type === 'evolution') {
      const d = WEAPON_DEFS[c.id]; max = d?.maxLevel || 8; cur = G.arsenal?.level?.(c.id) || 0;
    } else if (c.type === 'item') {
      const d = ITEM_DEFS[c.id]; max = d?.max || 1; cur = G.progression?.items?.[c.id] || 0;
    }
    if (typeof c.level === 'number' && !cur && c.level > 1) cur = c.level - 1;
    const rarity = c.type === 'evolution' ? 'evolution' : (c.rarity || ITEM_DEFS[c.id]?.rarity || (c.type === 'weapon' ? 'rare' : 'common'));
    return { cur, max, rarity, isNew: cur === 0 && c.type !== 'gold' && c.type !== 'heal' };
  }

  function cardsHTML(choices) {
    return choices.map((c, i) => {
      const { cur, max, rarity, isNew } = choiceInfo(c);
      const col = RARITY[rarity] || RARITY.common;
      const typeLbl = c.type === 'evolution' ? 'EVOLUTION' : c.type === 'weapon' ? 'WEAPON' : c.type === 'item' ? 'ITEM' : String(c.type || '').toUpperCase();
      const pips = c.type !== 'evolution' && max > 1 && max <= 12 ? `<div class="pips">${Array.from({ length: max }, (_, k) => `<i class="${k < cur ? 'f' : k === cur ? 'n' : ''}"></i>`).join('')}</div>` : '';
      const tags = (c.tags || []).slice(0, 3).map((t) => `<span>${esc(t)}</span>`).join('');
      return `<button class="ucard r-${rarity}" data-act="choose" data-i="${i}" style="--c:${col};--d:${i * 70}ms">
        <span class="key">${i + 1}</span>
        ${isNew ? '<span class="new">NEW</span>' : `<span class="lvl">LV ${cur + 1}</span>`}
        <div class="uic">${iconHTML(c.icon)}</div>
        <div class="ubody">
          <div class="uname">${esc(c.name)}</div>
          <div class="utype">${c.type === 'evolution' ? typeLbl : `${typeLbl} · ${rarity.toUpperCase()}`}</div>
          <div class="udesc">${esc(c.desc)}</div>
          <div class="ufoot">${pips}<div class="tags">${tags}</div></div>
        </div>
      </button>`;
    }).join('');
  }

  function offerControlsHTML() {
    const r = G.run || {}, pr = G.progression || {};
    const cost = typeof pr.rerollCost === 'function' ? pr.rerollCost() : pr.rerollCost;
    const rerollTxt = r.rerolls > 0 ? `↻ REROLL <b>${r.rerolls}</b>` : (cost ? `↻ REROLL <b>🧬${cost}</b>` : '↻ REROLL <b>0</b>');
    const canReroll = r.rerolls > 0 || (cost && (r.gold || 0) >= cost);
    return `<div class="ocontrols">
      <button class="btn small${canReroll ? '' : ' dis'}" data-act="reroll">${rerollTxt}</button>
      ${G.state === 'chest' ? '' : `<button class="btn small${banishMode ? ' on warn' : ''}${(r.banishes || 0) > 0 ? '' : ' dis'}" data-act="banish">✕ BANISH <b>${r.banishes || 0}</b></button>`}
      ${typeof pr.skip === 'function' ? '<button class="btn small" data-act="skip">SKIP ⤼</button>' : ''}
    </div>`;
  }

  function renderOffer(chest) {
    const o = G.progression?.offer;
    offerRef = o; offerChoicesRef = o?.choices;
    const choices = o?.choices || [];
    const head = chest
      ? `<div class="ohead chest"><div class="otitle">SUPPLY CRATE</div><div class="osub">${choices.some((c) => c.type === 'evolution') ? 'EVOLUTION READY!' : 'Choose your spoils'}</div></div>`
      : `<div class="ohead"><div class="otitle">LEVEL UP!</div><div class="osub">Level ${G.run?.level || ''} · choose one</div></div>`;
    const chestAnim = chest && G.time < chestReadyAt ? `<div class="chestanim"><div class="rays"></div><div class="crate"><div class="lid"></div><div class="box"></div></div></div>` : '';
    screen.innerHTML = `<div class="page offer-page${chest ? ' is-chest' : ''}${chestAnim ? ' opening' : ''}${banishMode ? ' banishing' : ''}">
      ${chestAnim}
      <div class="ocontent">
        ${head}
        ${banishMode ? '<div class="bhint">Tap a card to banish it for this run</div>' : ''}
        <div class="ucards n${choices.length}">${cardsHTML(choices)}</div>
        ${offerControlsHTML()}
      </div>
    </div>`;
  }

  function statValue(k, v) {
    const d = STAT_DEFS[k];
    if (d.kind === 'mult') return `${Math.round(v * 100)}%`;
    if (d.pct) return `${Math.round(v * 100)}%`;
    return `${Math.round(v * 10) / 10}`;
  }

  function buildSummaryHTML() {
    const ws = (G.arsenal?.list || []).map((w) => `<div class="bw" style="--c:${hex(w.def.color, '#5ad')}"><span class="ic">${iconHTML(w.def.icon)}</span><div><b>${esc(w.def.name)}</b><div class="pips">${Array.from({ length: w.def.maxLevel || 8 }, (_, i) => `<i class="${i < w.level ? 'f' : ''}"></i>`).join('')}</div></div></div>`).join('');
    const items = G.progression?.items || {};
    const is = Object.keys(items).filter((id) => ITEM_DEFS[id] && items[id]).map((id) => `<div class="bi" style="--c:${RARITY[ITEM_DEFS[id].rarity] || RARITY.common}" title="${esc(ITEM_DEFS[id].name)}"><span>${iconHTML(ITEM_DEFS[id].icon)}</span>${items[id] > 1 ? `<b>${items[id]}</b>` : ''}<small>${esc(ITEM_DEFS[id].name)}</small></div>`).join('');
    const st = G.player?.stats;
    const KEY = ['maxHp', 'might', 'area', 'cooldown', 'amount', 'moveSpeed', 'armor', 'regen', 'crit', 'critMult', 'pickup', 'luck', 'duration', 'speed', 'dodge', 'lifesteal', 'growth', 'greed', 'revival', 'structure'];
    const stats = st ? KEY.filter((k) => STAT_DEFS[k]).map((k) => {
      const d = STAT_DEFS[k], v = st[k], base = d.base;
      const diff = v - base, good = d.lowerIsBetter ? diff < -1e-6 : diff > 1e-6, bad = d.lowerIsBetter ? diff > 1e-6 : diff < -1e-6;
      return `<div class="st${good ? ' up' : bad ? ' down' : ''}"><span>${esc(d.label)}</span><b>${statValue(k, v)}</b></div>`;
    }).join('') : '';
    return `<div class="bsec"><h3>WEAPONS</h3><div class="bws">${ws || '<i>none</i>'}</div></div>
      <div class="bsec"><h3>ITEMS</h3><div class="bis">${is || '<i class="none">No items yet</i>'}</div></div>
      <div class="bsec"><h3>STATS</h3><div class="stats">${stats}</div></div>`;
  }

  function renderPause() {
    quitArm = false;
    screen.innerHTML = `<div class="page pause-page">
      <div class="phead"><div class="otitle">PAUSED</div><div class="osub">${fmtTime(G.run?.time)} · ${esc(G.director?.threat || '')} · LV ${G.run?.level || 1}</div></div>
      <div class="pbody scroll">${buildSummaryHTML()}</div>
      <div class="pbtns">
        <button class="btn big primary" data-btn="pause">▶ RESUME</button>
        <div class="btnrow"><button class="btn${showSettings ? ' on' : ''}" data-act="toggleSettings">⚙ SETTINGS</button><button class="btn warn" data-act="quit">QUIT RUN</button></div>
        ${showSettings ? settingsHTML() : ''}
      </div>
    </div>`;
  }

  function renderEnd(won) {
    const r = G.run || {}, s = G.save;
    const best = s.best?.[r.characterId];
    const newBest = best && Math.round(r.score) > 0 && best.score === Math.round(r.score);
    const dmg = {};
    for (const k in r.damageDealt || {}) dmg[k] = r.damageDealt[k];
    for (const w of G.arsenal?.list || []) if (w.damage && !dmg[w.id]) dmg[w.id] = w.damage;
    const rows = Object.entries(dmg).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const top = rows[0]?.[1] || 1;
    const dmgHTML = rows.map(([id, v]) => {
      const d = WEAPON_DEFS[id] || { name: id, icon: '•' };
      return `<div class="drow" style="--c:${hex(d.color, '#ff9a30')}"><span class="ic">${iconHTML(d.icon)}</span><span class="dn">${esc(d.name)}</span><div class="dbar"><div style="transform:scaleX(${(v / top).toFixed(3)})"></div></div><b>${fmtNum(v)}</b></div>`;
    }).join('');
    const unl = (r.unlockedNow || []).map((id) => CHARACTERS[id]).filter(Boolean)
      .map((d) => `<div class="unlock" style="--c:${hex(d.color)}"><span class="cav">${esc(d.name[0])}</span><div><small>NEW KAIJU UNLOCKED</small><b>${esc(d.name)}</b><span>${esc(d.title || '')}</span></div></div>`).join('');
    screen.innerHTML = `<div class="page end-page ${won ? 'won' : 'lost'}">
      <div class="ehead"><div class="etitle">${won ? 'CITY CONQUERED' : 'KAIJU DOWN'}</div><div class="osub">${esc(CHARACTERS[r.characterId]?.name || '')} · ${won ? 'the final weapon has fallen' : `survived ${fmtTime(r.time)}`}</div></div>
      <div class="ebody scroll">
        <div class="score"><span>SCORE</span><b>${Math.round(r.score || 0).toLocaleString('en-US')}</b>${newBest ? '<em>NEW BEST!</em>' : ''}</div>
        <div class="egrid">
          <div><b>${fmtTime(r.time)}</b><span>TIME</span></div>
          <div><b>${fmtNum(r.kills)}</b><span>KILLS</span></div>
          <div><b>${fmtNum(r.buildings)}</b><span>BUILDINGS</span></div>
          <div><b>${r.bossesKilled || 0}</b><span>BOSSES</span></div>
          <div><b>${r.level || 1}</b><span>LEVEL</span></div>
          <div class="bio"><b>+${fmtNum(r.biomassBanked)}</b><span>🧬 BIOMASS</span></div>
        </div>
        ${unl}
        ${dmgHTML ? `<div class="bsec"><h3>DAMAGE BY WEAPON</h3>${dmgHTML}</div>` : ''}
      </div>
      <div class="ebtns">
        <button class="btn big primary" data-act="retry">↻ RETRY</button>
        <div class="btnrow"><button class="btn" data-act="toSelect">CHANGE KAIJU</button><button class="btn" data-act="toLab">🧪 LAB</button></div>
      </div>
    </div>`;
  }

  function render() {
    const st = G.state;
    const prev = shown;
    shown = st;
    if (st !== 'play' && st !== 'paused') G.input?.clearPresses?.();
    if (st !== prev) { banishMode = false; showSettings = st === prev ? showSettings : false; }
    setClass(hud, 'show', st === 'play' || st === 'paused' || st === 'levelup' || st === 'chest');
    setClass(hud, 'dim', st !== 'play');
    root.dataset.state = st;
    screen.className = 'screen s-' + st;
    if (st === 'title') renderTitle();
    else if (st === 'select') renderSelect();
    else if (st === 'lab') renderLab();
    else if (st === 'levelup') renderOffer(false);
    else if (st === 'chest') { chestReadyAt = G.time + 1.5; renderOffer(true); setTimeout(() => { if (G.state === 'chest') renderOffer(true); }, 1550); }
    else if (st === 'paused') renderPause();
    else if (st === 'over' || st === 'win') renderEnd(st === 'win');
    else screen.innerHTML = '';
    // menu music
    if (MENU_STATES[st] && G.audio && G.audio.track !== 'title') G.audio.music('title');
  }

  function rerender() { const s = shown; shown = null; const keep = showSettings, bm = banishMode; render(); showSettings = keep; banishMode = bm; if (s === G.state) { /* same screen re-render */ } }
  function refreshScreen() {
    // re-render the current screen without resetting local modes
    const st = G.state;
    if (st === 'title') renderTitle(); else if (st === 'select') renderSelect(); else if (st === 'lab') renderLab();
    else if (st === 'levelup') renderOffer(false); else if (st === 'chest') renderOffer(true); else if (st === 'paused') renderPause();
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
    const before = G.progression?.offer?.choices;
    G.progression?.reroll?.();
    if (G.progression?.offer?.choices !== before || G.progression?.offer !== offerRef) { sfx('whoosh'); refreshScreen(); }
    else { sfx('error'); refreshScreen(); }
  }
  function quitRun() {
    for (const k of ['enemies', 'shots', 'pickups', 'arsenal']) G[k]?.clear?.();
    G.progression?.reset?.();
    G.state = 'title';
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
        if (!isUnlocked(id)) { sfx('error'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); break; }
        selChar = id; G.save.lastChar = id; renderSelect(); break;
      }
      case 'start': if (isUnlocked(selChar)) { G.save.lastChar = selChar; writeSave(G.save); startRun(selChar); } break;
      case 'retry': startRun(G.run?.characterId && isUnlocked(G.run.characterId) ? G.run.characterId : selChar); break;
      case 'buy': {
        if (buyLab(G.save, b.dataset.id)) { writeSave(G.save); sfx('buy'); renderLab(); const n = screen.querySelector(`[data-id="${CSS.escape(b.dataset.id)}"]`); n?.classList.add('bought'); }
        else { sfx('error'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }
        break;
      }
      case 'choose': choose(+b.dataset.i); break;
      case 'reroll': reroll(); break;
      case 'banish': if ((G.run?.banishes || 0) > 0) { banishMode = !banishMode; refreshScreen(); } else sfx('error'); break;
      case 'skip': G.progression?.skip?.(); break;
      case 'quit':
        if (!quitArm) { quitArm = true; b.textContent = 'TAP AGAIN TO QUIT'; b.classList.add('armed'); }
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
    else if (st === 'select') { if (inp.pressed('confirm') && isUnlocked(selChar)) startRun(selChar); if (inp.pressed('pause')) G.state = 'title'; }
    else if (st === 'lab') { if (inp.pressed('pause') || inp.pressed('confirm')) G.state = 'title'; }
    else if (st === 'over' || st === 'win') { if (inp.pressed('confirm')) startRun(G.run?.characterId || selChar); }
  }

  const ui = {
    get shown() { return shown; },
    banner,
    render: rerender,
    update(dt) {
      if (G.state !== shown) render();
      // offer changed under us (reroll / chained level ups)
      if ((G.state === 'levelup' || G.state === 'chest') && (G.progression?.offer !== offerRef || G.progression?.offer?.choices !== offerChoicesRef)) renderOffer(G.state === 'chest');
      keys();
      if (hud.classList.contains('show')) updateHUD(dt);
      updateStick();
      updateBanners(dt);
    },
  };
  G.ui = ui;
  return ui;
}
