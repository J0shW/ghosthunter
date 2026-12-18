// Sound. OWNER: ui & audio agent (placeholder: silent).
// Interface: sfx(name, opts), music(trackName|null), unlock() on first gesture, setVolumes()
import { G } from '../core/game.js';
export function createAudio() {
  const audio = { sfx() {}, music() {}, unlock() {}, setVolumes() {} };
  G.audio = audio;
  return audio;
}
