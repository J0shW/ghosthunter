// All DOM UI. OWNER: ui & audio agent (placeholder for now).
// Interface: update(realDt) called every frame; show(screen) for 'title'|'select'|'levelup'|'chest'|'pause'|'over'|'win'
import { G } from '../core/game.js';
export function createUI(startRun) {
  const root = document.getElementById('ui');
  const ui = {
    shown: null,
    update() {
      if (G.state !== ui.shown) ui.render();
      if (G.state === 'play') hud.textContent = `HP ${Math.ceil(G.player.hp)}  LV ${G.run.level}  ${Math.floor(G.run.time)}s  kills ${G.run.kills}`;
    },
    render() {
      ui.shown = G.state;
      panel.innerHTML = '';
      if (G.state === 'title') { panel.innerHTML = '<h1>KAIJU SURVIVORS 3D</h1><button data-act="start">PLAY</button>'; }
      if (G.state === 'levelup') panel.innerHTML = G.progression.offer.choices.map((c, i) => `<button data-choice="${i}">${c.icon} ${c.name}<br><small>${c.desc}</small></button>`).join('');
      if (G.state === 'over' || G.state === 'win') panel.innerHTML = `<h1>${G.state === 'win' ? 'VICTORY' : 'KAIJU DOWN'}</h1><button data-act="start">AGAIN</button>`;
    },
  };
  const hud = document.createElement('div'); hud.style.cssText = 'position:absolute;left:8px;top:8px;font:14px monospace'; root.appendChild(hud);
  const panel = document.createElement('div'); panel.className = 'panel'; panel.style.cssText = 'position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);display:flex;flex-direction:column;gap:8px'; root.appendChild(panel);
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'start') startRun('rex');
    if (b.dataset.choice) G.progression.choose(+b.dataset.choice);
  });
  G.ui = ui;
  return ui;
}
