// Input: keyboard, gamepad and touch.
// Touch: a floating joystick on the left part of the screen (appears where the
// thumb lands and follows it if dragged too far), and on-screen buttons that
// the UI creates with data-btn="special" / "dash" / "pause".
//
// Read G.input.move -> {x, z} (length 0..1, z+ = down the screen),
// G.input.pressed('special') once per press, G.input.held('dash').

import { G } from '../core/game.js';

export function createInput() {
  const keys = new Set();
  const pressedOnce = new Set();
  const held = new Set();
  const input = {
    move: { x: 0, z: 0 },
    stick: { active: false, ox: 0, oy: 0, x: 0, y: 0, id: null }, // for drawing the joystick
    lastDevice: 'keyboard',
    pressed(name) { if (pressedOnce.has(name)) { pressedOnce.delete(name); return true; } return false; },
    held(name) { return held.has(name); },
    press(name) { pressedOnce.add(name); },
    clearPresses() { pressedOnce.clear(); },
    update() {
      let x = 0, z = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) x -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) x += 1;
      if (keys.has('ArrowUp') || keys.has('KeyW')) z -= 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) z += 1;
      const s = this.stick;
      if (s.active) {
        const R = 56;
        let dx = s.x - s.ox, dy = s.y - s.oy;
        const l = Math.hypot(dx, dy);
        if (l > R) { s.ox = s.x - (dx / l) * R; s.oy = s.y - (dy / l) * R; dx = s.x - s.ox; dy = s.y - s.oy; }
        const m = Math.hypot(dx, dy) / R;
        if (m > 0.12) { x = dx / R; z = dy / R; } // small dead zone
      }
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) {
        if (!p) continue;
        const ax = p.axes[0] || 0, az = p.axes[1] || 0;
        if (Math.hypot(ax, az) > 0.2) { x = ax; z = az; this.lastDevice = 'pad'; }
        if (p.buttons[0]?.pressed && !held.has('padA')) { held.add('padA'); this.press('special'); this.press('confirm'); }
        if (!p.buttons[0]?.pressed) held.delete('padA');
        if (p.buttons[1]?.pressed && !held.has('padB')) { held.add('padB'); this.press('dash'); }
        if (!p.buttons[1]?.pressed) held.delete('padB');
        if (p.buttons[9]?.pressed && !held.has('padStart')) { held.add('padStart'); this.press('pause'); }
        if (!p.buttons[9]?.pressed) held.delete('padStart');
      }
      const l = Math.hypot(x, z);
      if (l > 1) { x /= l; z /= l; }
      this.move.x = x; this.move.z = z;
    },
  };

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    input.lastDevice = 'keyboard';
    if (e.code === 'Space') { input.press('special'); input.press('confirm'); }
    if (e.code === 'Enter') input.press('confirm');
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK') input.press('dash');
    if (e.code === 'Escape' || e.code === 'KeyP') input.press('pause');
    if (e.code.startsWith('Digit')) input.press('choice' + e.code.slice(5));
    if (e.code === 'KeyR') input.press('reroll');
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // touch joystick: any pointer that starts on the canvas (not on a UI button)
  const canvas = document.getElementById('game');
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const s = input.stick;
    if (s.active) return;
    s.active = true; s.id = e.pointerId; s.ox = s.x = e.clientX; s.oy = s.y = e.clientY;
    input.lastDevice = e.pointerType === 'touch' ? 'touch' : input.lastDevice;
    canvas.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => { const s = input.stick; if (s.active && e.pointerId === s.id) { s.x = e.clientX; s.y = e.clientY; } });
  const end = (e) => { const s = input.stick; if (e.pointerId === s.id) { s.active = false; s.id = null; } };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, end);

  // UI buttons: elements with data-btn fire presses; data-hold keeps them held
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest?.('[data-btn]');
    if (!b) return;
    e.preventDefault();
    input.press(b.dataset.btn);
    held.add(b.dataset.btn);
    b.classList.add('down');
    const up = () => { held.delete(b.dataset.btn); b.classList.remove('down'); removeEventListener('pointerup', up); };
    addEventListener('pointerup', up);
  });
  document.addEventListener('touchmove', (e) => { if (e.target.closest?.('.scroll')) return; e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  G.input = input;
  return input;
}
