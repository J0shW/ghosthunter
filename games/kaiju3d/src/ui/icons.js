// Pixel-art icons for the broadcast UI. OWNER: ui & audio agent.
// No emoji anywhere: every weapon / item / lab upgrade gets a 12x12 glyph drawn on a
// canvas (one hard drop-shadow pixel, no smoothing) and tinted with its own colour or
// its rarity. Shown as <img class="pi"> with image-rendering: pixelated.
//
//   weaponIcon(id, def?) / itemIcon(id, def?) / labIcon(id) / glyphIcon(name, color)
//   -> data: URL (cached)
//   choiceIcon(choice) -> URL for a level-up / chest choice
//   RARITY_COL: flat broadcast colours per rarity
//   noiseURL(w, h, seed) / ditherVignette(color, strength) / stripesURL(a, b, size) -> pattern URLs

export const RARITY_COL = { common: '#b8b4c4', rare: '#3a8cff', epic: '#b04bff', legendary: '#ffd400', evolution: '#e01b24' };

// glyph rows: '.' clear, a main colour, b light, c shade, w white, k ink, r red, y yellow, g grey, n green, u cyan
const GLYPHS = {
  slash: ['..a...a...', '..ab...ab.', '...ab...ab', '...ab...ab', '....ab..ab', '....ab...a', '.....a....', 'a.........', 'ab........', '.ab.......'],
  fist: ['..........', '..aaaaaa..', '.abbbbbba.', '.abababab.', '.aaaaaaaa.', '.acaaaaaa.', '.accaaaac.', '..ccaaacc.', '...ccccc..'],
  heart: ['.aaa..aaa.', 'abbaaaaaaa', 'abaaaaaaaa', 'aaaaaaaaaa', 'caaaaaaaac', '.caaaaaac.', '..caaaac..', '...caac...', '....cc....'],
  shield: ['aaaaaaaaaa', 'abbbbaaaac', 'abbbbaaaac', 'abbbbaaaac', 'aaaaacccca', '.aaaaccca.', '.aaaaccca.', '..aaacca..', '...aaca...', '....aa....'],
  bolt: ['.....aaa..', '....aba...', '...aba....', '..abaaaa..', '.aaaaaba..', '....aba...', '...aba....', '..aba.....', '.aa.......', '.a........'],
  skull: ['..wwwwww..', '.wwwwwwww.', 'wwwwwwwwww', 'wkkwwwwkkw', 'wkkwwwwkkw', 'wwwwkkwwww', '.wwwwwwww.', '..wkwkwkw.', '..wwwwwww.'],
  blob: ['...aaaa...', '..abbaaa..', '.abbaaaaa.', '.abaaaaaa.', '.aaaaaaac.', '.aaaaaacc.', '..aaaccc..', '...cccc...'],
  eye: ['...aaaa...', '.aawwwwaa.', 'awwwkkwwwa', 'awwkkrkwwa', 'awwwkkwwwa', '.aawwwwaa.', '...aaaa...'],
  radiation: ['.aaa..aaa.', '.aaaa.aaa.', '..aaa.aa..', '...a..a...', '....kk....', '....kk....', '...aaaa...', '..aaaaaa..', '..aaaaaa..'],
  snow: ['....b.....', '.b..b..b..', '..b.b.b...', '...bbb....', 'bbbbabbbb.', '...bbb....', '..b.b.b...', '.b..b..b..', '....b.....'],
  flame: ['....a.....', '....aa....', '...aaa..a.', '..aaaaa.a.', '..aayaaaa.', '.aayyyaaa.', '.aayyyyaa.', '.aaywwyaa.', '..aywwya..', '...aaaa...'],
  rock: ['...aaaa...', '..abbaaa..', '.abbaaaac.', '.abaaaaac.', '.aaaaaacc.', 'aaaaaaccc.', '.cccccccc.'],
  orbit: ['...bbbb...', '..b....b..', '.b..aa..b.', '.b.abaa.b.', '.b.aaaa.bw', '.b..aa..b.', '..b....b..', '...bbbb...'],
  drone: ['aaa....aaa', '..a....a..', '..aaaaaa..', '.aabbbbaa.', '.aaarraaa.', '..aaaaaa..', '...c..c...'],
  missile: ['........ww', '.......wba', '......wba.', '.....aba..', '....aba...', '...aba....', '..cac.....', '.rcc......', 'ryr.......', 'yr........'],
  car: ['...aaaa...', '..aubbua..', '.aaaaaaaa.', 'abaaaaaaab', 'aaaaaaaaaa', '.kk....kk.', '.kk....kk.'],
  mushroom: ['...aaaa...', '.aawwaaaa.', 'aawwaaawaa', 'aaaaaawwaa', '.aaaaaaaa.', '...wwww...', '...wwww...', '...wwww...', '..wwwwww..'],
  tornado: ['aaaaaaaaaa', '.bbbbbbbb.', '..aaaaaaa.', '...bbbbb..', '...aaaa...', '....bbb...', '....aa....', '.....b....', '....a.....'],
  star: ['....a.....', '....a.....', '.a..b..a..', '..abbba...', 'aabbwbbaa.', '..abbba...', '.a..b..a..', '....a.....', '....a.....'],
  meteor: ['.........b', '.......bb.', '.....bba..', '...aaaa...', '..aaaaa...', '.aayaaa...', '.ayyaac...', '.aaaacc...', '..accc....'],
  beam: ['aaa.......', 'abaa......', 'aaaaabbbbb', '.aaawwwwww', 'aaaaabbbbb', 'aca.......', 'cca.......'],
  moth: ['aa......aa', 'abaa..aaba', 'abbaaaabba', '.aaaccaaa.', '..aaccaa..', '.aba..aba.', '.aa....aa.'],
  tentacle: ['.......aa.', '......abc.', '......ac..', '.....aac..', '....aac...', '...aac....', '..aac..b..', '.aac..ac..', '.ac..aac..', '..aaac....'],
  wave: ['...aaa....', '..abbba...', '.ab...ba..', '.a..a..aa.', '....aa..a.', 'aa..aaa...', '.aaaaaaaa.', 'bbbbbbbbbb', 'aaaaaaaaaa'],
  foot: ['.a.a.a....', '.aaaaaa...', '..aaaaa...', '..aaaaa...', '..aaaaaa..', '.aaaaaaa..', 'aaaaaaaaa.', '..........', 'ccc..ccc..'],
  tail: ['.......aa.', '......abc.', '.....abc..', '....abc...', 'aaaabc....', 'abbbc.....', '.ccc......'],
  spines: ['..a...a...', '..a...a..a', '.aba.aba.a', '.aba.aba.b', 'abba.abba.', 'abbaaabbaa', 'aaaaaaaaaa', 'cccccccccc'],
  sound: ['.....a..b.', '...aaa.b..', '.aaaaa..b.', 'abaaaa..b.', '.aaaaa..b.', '...aaa.b..', '.....a..b.'],
  fissure: ['....a.....', '...aba....', '..abaaa...', '..baaac...', '.baakaac..', '.aakkaacc.', 'aaakkkaacc', 'kkkkkkkkkk'],
  rain: ['...www....', '..wwwww...', '.wwwwwwww.', 'wwwwwwwww.', '.ggggggg..', '.a..a..a..', 'a..a..a...', '..a..a..a.', '.a..a..a..'],
  magnet: ['..aaaaaa..', '.aaaaaaaa.', 'aaa....aaa', 'aa......aa', 'aa......aa', 'aa......aa', 'ww......ww', 'ww......ww'],
  flask: ['...wwww...', '....ww....', '....ww....', '...waaw...', '..waaaaw..', '.wabaaaaw.', '.waaaaaaw.', '.wwwwwwww.'],
  leg: ['....aaa...', '....aaa...', '....aab...', '....aab...', '....aaa...', 'b..aaaa...', '...aaaaaa.', 'bb.aaaaaa.', '...cccccc.'],
  bubbles: ['.......bb.', '......b..b', '......b..b', '.bbb...bb.', 'b...b.....', 'b.w.b.....', 'b...b..bb.', '.bbb..b..b', '.......bb.'],
  wind: ['aaaaaaa...', '.......a..', 'aaaaaaa...', '..........', '..aaaaaaa.', '.........a', '..aaaaaaa.'],
  meat: ['....aaaa..', '...abbaaa.', '..abaaaaa.', '..aaaaaac.', '..aaaaacc.', '..wcccc...', '.ww.......', 'ww........', 'w.........'],
  antenna: ['.b.....b..', '..b...b...', '...b.b....', '....a.....', '...aaa....', '..aaaaa...', '..abaaa...', '.aaaaaac..', '.aaaaacc..'],
  fang: ['wwwwwwwwww', 'wwwwwwwwww', '.wwg..gww.', '.ww....ww.', '..w....w..', '..w....w..'],
  drop: ['....a.....', '....a.....', '...aaa....', '..abaaa...', '.abaaaaa..', '.abaaaaa..', '.aaaaaac..', '..aaacc...', '...ccc....'],
  thorn: ['....a.....', '.a.aaa....', '.aaaaa.a..', '..aaaa.a..', '..aaaaaa..', '...aaaa...', '...aaaa...', '...aaaa...', '..cccccc..'],
  bone: ['.ww.....ww', 'wwww...www', '.wwww.ww..', '...wwww...', '..ww.wwww.', 'www...wwww', 'ww.....ww.'],
  hourglass: ['.aaaaaaaa.', '..wyyyyw..', '...wyyw...', '....yy....', '....ww....', '...wwyw...', '..wyyyyw..', '.aaaaaaaa.'],
  dagger: ['........w.', '.......ww.', '......ww..', '.....ww...', '....ww....', '.a.ww.....', '..aa......', '..aaa.....', '.a..a.....'],
  battery: ['...aa...', '.aaaaaa.', '.awwwwa.', '.ayyyya.', '.ayyyya.', '.ayyyya.', '.ayyyya.', '.aaaaaa.'],
  feather: ['.......bb.', '......bab.', '.....baab.', '....baab..', '...baab...', '..baab....', '..bab.....', '.ab.......', 'a.........'],
  orb: ['...aaaa...', '..akkkka..', '.akkbkkka.', '.akbkkkka.', '.akkkkkka.', '.akkkkkka.', '..akkkka..', '...aaaa...'],
  prism: ['....a.....', '...aba....', '..abbaa...', '.abbaaaa..', 'aaaaaaaac.', '.aaaaaac..', '..aaaac...', '...aac....', '....c.....'],
  crown: ['a...a...a.', 'aa.aaa.aa.', 'aaaaaaaaa.', 'abbbbbbba.', 'aaraayaaa.', 'aaaaaaaaa.', 'ccccccccc.'],
  dragon: ['.a........', '.aa...aa..', '..aaaaaaa.', '.aakaaaaaa', 'aaaaaaaaaa', '.....aaaw.', '...aaaaw..', '..aaaaa...'],
  snake: ['a...a...a.', 'aa..aa..aa', '.a...a...a', '.a..a...a.', '..a.a..a..', '...aaaa...', '....aa....', '....aa....', '...cccc...'],
  die: ['wwwwwwww', 'wkwwwwkw', 'wwwwwwww', 'wwwkkwww', 'wwwwwwww', 'wkwwwwkw', 'wwwwwwww', 'gggggggg'],
  brain: ['..aabbaa..', '.abaababa.', 'abaabaabaa', 'aababaabaa', '.aabaabaa.', '..aaccaa..', '....cc....'],
  statue: ['..aaaaaa..', '.aaaaaaaa.', '.akkaakka.', '.aaaaaaaa.', '.aaaccaaa.', '.aaaaaaaa.', '.akkkkkka.', '.aaaaaaaa.', '..cccccc..'],
  clover: ['..aa.aa...', '.abaaaba..', '.aaaaaaa..', '..aaaaa...', '.aaaaaaa..', '.abaaaba..', '..aa.aa...', '....a.....', '....a.....'],
  egg: ['....ww....', '...wwww...', '..wwwwww..', '..wwywww..', '.wwwwwwyw.', '.wwywwwww.', '.wwwwwwww.', '..wwwwww..', '...gggg...'],
  reroll: ['...aaaa...', '.aa....a..', '.a......a.', 'aaa.....a.', '.a........', '........a.', '.a.....aaa', '..a....a..', '...aaaa...'],
  banish: ['rr......rr', '.rr....rr.', '..rr..rr..', '...rrrr...', '....rr....', '...rrrr...', '..rr..rr..', '.rr....rr.', 'rr......rr'],
  helix: ['.a......b.', '..a....b..', '...wwww...', '....ab....', '....ba....', '...wwww...', '..b....a..', '.b......a.', '..wwwwww..'],
  crate: ['aaaaaaaaaa', 'abbbbbbbba', 'abcaaaacba', 'abacaacaba', 'abaacaaaba', 'abaaacaaba', 'abacaacaba', 'abcaaaacba', 'abbbbbbbba', 'aaaaaaaaaa'],
  volcano: ['..r..y....', '...ry.r...', '....yy....', '...aaaa...', '..aayyaa..', '..aaaaaa..', '.aaaaaaaa.', 'aaaaaaaaaa'],
  arm: ['...aa.....', '..abaa....', '..aaaa....', '...aaa..aa', '...aaaaaba', '..aaaaaaaa', '.aaaaaaaac', '..cccccc..'],
  puff: ['...bbb....', '..bbbbb.b.', '.bbbbbbbbb', 'bbbbbbbbbb', '.bbbbbbbb.'],
  pause: ['aaa..aaa', 'aaa..aaa', 'aaa..aaa', 'aaa..aaa', 'aaa..aaa', 'aaa..aaa', 'aaa..aaa'],
  lock: ['..aaaa..', '.a....a.', '.a....a.', 'aaaaaaaa', 'abbbbbba', 'aaakkaaa', 'aaakkaaa', 'aaaaaaaa', 'cccccccc'],
  clock: ['..aaaa..', '.awwwwa.', 'awwkwwwa', 'awwkwwwa', 'awwkkkwa', 'awwwwwwa', '.awwwwa.', '..aaaa..'],
  building: ['..aaaa....', '..awaw....', '..aaaa.aaa', '..awaw.awa', 'a.aaaa.aaa', 'a.awaw.awa', 'aaaaaaaaaa', 'cccccccccc'],
  play: ['aa......', 'aaaa....', 'aaaaaa..', 'aaaaaaaa', 'aaaaaa..', 'aaaa....', 'aa......'],
  back: ['......aa', '....aaaa', '..aaaaaa', 'aaaaaaaa', '..aaaaaa', '....aaaa', '......aa'],
  boss: ['a........a', 'aa.aaaa.aa', '.aaaaaaaa.', '.arraarra.', '.aaaaaaaa.', '..akkkka..', '..aaaaaa..', '...c..c...'],
};

const MAP = {
  // weapons
  claw: 'slash', tail: 'tail', stomp: 'foot', plasma: 'blob', spines: 'spines', boulder: 'rock', orbit: 'orbit',
  aura: 'radiation', laser: 'eye', roar: 'sound', spores: 'mushroom', car: 'car', acid: 'rain', magnet: 'magnet',
  drones: 'drone', frost: 'snow', fissure: 'fissure', rend: 'tornado', nova: 'star', quillstorm: 'spines', meteor: 'meteor',
  hurricane: 'tornado', meltdown: 'radiation', prismbeam: 'prism', zero: 'snow', gamma_torrent: 'beam',
  tectonic_fists: 'volcano', aurora_veil: 'moth', hellstorm: 'missile', maelstrom: 'wave', tempest: 'bolt',
  atomic_breath: 'beam', fist_slam: 'fist', scale_dust: 'moth', missile_pods: 'missile', tentacle_lash: 'tentacle',
  chain_lightning: 'bolt',
  // items
  muscle: 'arm', scales: 'shield', heart: 'heart', hormones: 'flask', tendons: 'leg', gills: 'bubbles', lungs: 'wind',
  stomach: 'meat', antennae: 'antenna', glassfangs: 'fang', plates: 'shield', hyper: 'flame', gel: 'drop',
  thornhide: 'thorn', bones: 'bone', skittish: 'leg', cheekpouch: 'meat', duration: 'hourglass', whetstone: 'dagger',
  reactor: 'battery', quill: 'feather', gravity: 'orb', lodestone: 'magnet', isotope: 'heart', prism: 'prism',
  cryo: 'snow', thirdeye: 'eye', colossus: 'statue', fortune: 'die', overclock: 'brain', crown: 'crown', apex: 'dragon',
  hydra: 'snake', glands: 'puff',
};
const LAB_MAP = {
  might: 'arm', maxHp: 'heart', armor: 'shield', regen: 'bubbles', moveSpeed: 'leg', cooldown: 'bolt', area: 'wind',
  greed: 'helix', growth: 'flask', luck: 'clover', magnet: 'magnet', reroll: 'reroll', banish: 'banish', revival: 'egg',
};
const LAB_COL = { might: '#ff7a30', maxHp: '#e01b24', armor: '#8aa0c8', regen: '#2ee6ff', moveSpeed: '#ffd400', cooldown: '#ffd400',
  area: '#9ee8ff', greed: '#5ff07a', growth: '#b04bff', luck: '#5ff07a', magnet: '#e01b24', reroll: '#3a8cff', banish: '#e01b24', revival: '#f4f1e8' };
// keyword and tag fallbacks for content added later by other modules
const WORDS = [
  [/fire|flame|burn|hot|magma|lava|inferno/, 'flame'], [/ice|frost|cryo|cold|zero|freez/, 'snow'],
  [/shock|bolt|lightning|volt|thunder|storm|spark/, 'bolt'], [/beam|ray|laser|breath/, 'beam'], [/eye|sight|vision/, 'eye'],
  [/missile|rocket/, 'missile'], [/claw|slash|rend|blade|cut/, 'slash'], [/tail/, 'tail'], [/fist|punch|slam/, 'fist'],
  [/stomp|foot|quake|step/, 'foot'], [/spine|quill|needle|spike/, 'spines'], [/rock|boulder|stone/, 'rock'],
  [/orbit|ring|halo/, 'orbit'], [/radia|atom|nuclear|aura|isotope|gamma/, 'radiation'], [/roar|sonic|sound|scream/, 'sound'],
  [/spore|mushroom|fung/, 'mushroom'], [/car|truck|bus/, 'car'], [/acid|rain/, 'rain'], [/magnet|lode/, 'magnet'],
  [/drone|buddy|swarm/, 'drone'], [/wave|tide|sea|surge|maelstrom/, 'wave'], [/tornado|cyclone|hurricane|wind/, 'tornado'],
  [/heart|blood|life/, 'heart'], [/shield|plate|armor|armour|scale|shell/, 'shield'], [/tentacle|kraken/, 'tentacle'],
  [/moth|wing|dust|veil/, 'moth'], [/crown|king/, 'crown'], [/meteor|comet/, 'meteor'], [/bone|skull/, 'bone'],
  [/fang|tooth|teeth|bite/, 'fang'], [/egg/, 'egg'], [/luck|fortune|dice/, 'die'], [/brain|nerve|mind/, 'brain'],
];
const TAGS = { beam: 'beam', melee: 'slash', projectile: 'blob', orbit: 'orbit', summon: 'drone', poison: 'drop',
  explosive: 'star', fire: 'flame', cold: 'snow', shock: 'bolt', area: 'radiation' };

const cache = new Map();
const INK = '#0a0618';

function hexToRgb(c) {
  if (typeof c === 'number') return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  let s = String(c || '#ffffff').replace('#', '');
  if (s.length === 3) s = s.split('').map((x) => x + x).join('');
  const n = parseInt(s, 16) || 0xffffff;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgb = (a) => `rgb(${a[0] | 0},${a[1] | 0},${a[2] | 0})`;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function glyphIcon(name, color, raw = false) {
  const g = GLYPHS[name] ? name : 'star';
  const key = g + '|' + color + (raw ? '|r' : '');
  let url = cache.get(key);
  if (url) return url;
  const rows = GLYPHS[g];
  const S = 12, cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const cx = cv.getContext('2d');
  const base = hexToRgb(color);
  // keep very dark colours readable on the dark slot plates
  const lum = base[0] * 0.3 + base[1] * 0.59 + base[2] * 0.11;
  const main = lum < 70 && !raw ? mix(base, [255, 255, 255], 0.35) : base;
  const pal = {
    a: rgb(main), b: rgb(mix(main, [255, 255, 255], 0.55)), c: rgb(mix(main, [0, 0, 0], 0.45)),
    w: '#f4f1e8', k: INK, r: '#e01b24', y: '#ffd400', g: '#8a8698', n: '#5ff07a', u: '#2ee6ff',
  };
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const ox = Math.floor((S - 1 - w) / 2), oy = Math.floor((S - 1 - h) / 2);
  // hard drop shadow first (1 px down-right), then the glyph
  cx.fillStyle = INK;
  for (let y = 0; y < h; y++) for (let x = 0; x < rows[y].length; x++) if (rows[y][x] !== '.') cx.fillRect(ox + x + 1, oy + y + 1, 1, 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      if (ch === '.') continue;
      cx.fillStyle = pal[ch] || pal.a;
      cx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
  url = cv.toDataURL();
  cache.set(key, url);
  return url;
}

function pick(id, def, tags) {
  if (MAP[id]) return MAP[id];
  const s = (String(id || '') + ' ' + String(def?.name || '')).toLowerCase();
  for (const [re, g] of WORDS) if (re.test(s)) return g;
  for (const t of tags || def?.tags || []) if (TAGS[t]) return TAGS[t];
  return 'star';
}
const colorOf = (c, d) => (typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : (c || d));

export function weaponIcon(id, def) { return glyphIcon(pick(id, def), colorOf(def?.color, '#ffae42')); }
export function itemIcon(id, def) { return glyphIcon(pick(id, def), RARITY_COL[def?.rarity] || RARITY_COL.common); }
export function labIcon(id) { return glyphIcon(LAB_MAP[id] || pick(id), LAB_COL[id] || '#f4f1e8'); }
export function choiceIcon(c, weaponDefs, itemDefs) {
  if (c.type === 'weapon' || c.type === 'evolution' || c.type === 'evolve') return weaponIcon(c.into || c.id, weaponDefs?.[c.into || c.id] || c);
  if (c.type === 'item') return itemIcon(c.id, itemDefs?.[c.id] || c);
  if (c.type === 'gold') return glyphIcon('helix', '#5ff07a');
  if (c.type === 'heal') return glyphIcon('heart', '#e01b24');
  return glyphIcon(pick(c.id, c), '#f4f1e8');
}

// ---- patterns (all hard-edged: dither / noise / stripes, no smooth gradients)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function ditherVignette(color, strength = 1, size = 72, inner = 0.55) {
  const key = 'vig|' + color + strength + size + inner;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
  const cx = cv.getContext('2d'); cx.fillStyle = color;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1;
      const d = Math.max(0, (Math.sqrt(dx * dx + dy * dy) / Math.SQRT2 - inner * 0.7) / (1 - inner * 0.7));
      const v = Math.min(1, d * d * 1.6 * strength);
      if (v > (BAYER[(x & 3) + (y & 3) * 4] + 0.5) / 16) cx.fillRect(x, y, 1, 1);
    }
  }
  const url = cv.toDataURL(); cache.set(key, url); return url;
}
export function noiseURL(w = 64, h = 48, seed = 1, alpha = 1) {
  const key = 'noise|' + w + 'x' + h + '|' + seed + '|' + alpha;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d'); const img = cx.createImageData(w, h);
  let s = seed * 9301 + 49297;
  for (let i = 0; i < w * h; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const v = (s >> 16) & 255;
    const g = v > 128 ? 200 + (v & 55) : (v & 63);
    img.data[i * 4] = g; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = g; img.data[i * 4 + 3] = 255 * alpha;
  }
  cx.putImageData(img, 0, 0);
  const url = cv.toDataURL(); cache.set(key, url); return url;
}
export function stripesURL(a, b, size = 8) {
  const key = 'stripe|' + a + b + size;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = size * 2; cv.height = size * 2;
  const cx = cv.getContext('2d');
  for (let y = 0; y < size * 2; y++) for (let x = 0; x < size * 2; x++) {
    cx.fillStyle = Math.floor((x + y) / size) % 2 ? b : a; cx.fillRect(x, y, 1, 1);
  }
  const url = cv.toDataURL(); cache.set(key, url); return url;
}
export function scanlineURL() {
  const key = 'scan';
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = 1; cv.height = 3;
  const cx = cv.getContext('2d'); cx.fillStyle = 'rgba(0,0,0,0.55)'; cx.fillRect(0, 2, 1, 1);
  const url = cv.toDataURL(); cache.set(key, url); return url;
}

// ---- PS1-era menu furniture: 9-slice window frames, dithered window fills, the pointing
// hand cursor, controller face-button glyphs and chunky HUD plates. All tiny canvases that
// the CSS scales by whole numbers with image-rendering: pixelated.
function pixURL(key, rows, pal) {
  if (cache.has(key)) return cache.get(key);
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d');
  for (let y = 0; y < h; y++) for (let x = 0; x < rows[y].length; x++) {
    const ch = rows[y][x]; if (ch === '.' || !pal[ch]) continue;
    cx.fillStyle = pal[ch]; cx.fillRect(x, y, 1, 1);
  }
  const url = cv.toDataURL(); cache.set(key, url); return url;
}

// window frame, 8x8, slice 3: notched corners, outer ink line, light/dark bevel, inner line
const FRAME_ROWS = ['..kkkk..', '.kLLLLk.', 'kLiiiiDk', 'kLi..iDk', 'kLi..iDk', 'kLiiiiDk', '.kDDDDk.', '..kkkk..'];
const FRAMES = {
  win: { k: '#000000', L: '#e4e4f0', D: '#8a8aa8', i: '#24244c' },
  gold: { k: '#000000', L: '#fff07a', D: '#b08a00', i: '#3a2a00' },
  red: { k: '#000000', L: '#ff8a8a', D: '#a01018', i: '#3a0008' },
  grey: { k: '#000000', L: '#9a98ae', D: '#4a4862', i: '#16142a' },
  cyan: { k: '#000000', L: '#bff8ff', D: '#1a8fa8', i: '#062a3a' },
};
export function frameURL(kind = 'win') { return pixURL('frame|' + kind, FRAME_ROWS, FRAMES[kind] || FRAMES.win); }

// vertical blue-to-black window fill, ordered-dithered between 6 bands (4 px wide tile)
export function windowFillURL(top = [40, 56, 170], bottom = [6, 6, 30], h = 64, alpha = 0.9) {
  const key = 'wfill|' + top + bottom + h + alpha;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = h;
  const cx = cv.getContext('2d');
  const bands = 6;
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1) * bands;
    const b0 = Math.min(bands, Math.floor(t)), f = t - b0;
    for (let x = 0; x < 4; x++) {
      const b = f > (BAYER[(x & 3) + (y & 3) * 4] + 0.5) / 16 ? b0 + 1 : b0;
      const c = mix(top, bottom, Math.min(1, b / bands));
      cx.fillStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`; cx.fillRect(x, y, 1, 1);
    }
  }
  const url = cv.toDataURL(); cache.set(key, url); return url;
}

// the pointing hand (cursor), faces right
export function handURL() {
  return pixURL('hand', [
    '....kkkk........',
    '...kwwwwkkkkkkk.',
    '..kwwwwwwwwwwwwk',
    '..kwwwwwkkkkkkk.',
    'kkwwwwwwwwk.....',
    'kgkwwwwkkkk.....',
    'kgkwwwwwwwk.....',
    'kgkwwwwkkk......',
    'kkgwwwwwwk......',
    '..kggwwgk.......',
    '...kkkkk........',
  ], { k: '#000000', w: '#f4f1e8', g: '#9a98ae' });
}

// controller face-button glyphs (generic shapes), 9x9 incl. 1 px shadow
const PAD = {
  cross: ['aa....aa', 'aaa..aaa', '.aaaaaa.', '..aaaa..', '..aaaa..', '.aaaaaa.', 'aaa..aaa', 'aa....aa'],
  circle: ['..aaaa..', '.aaaaaa.', 'aaa..aaa', 'aa....aa', 'aa....aa', 'aaa..aaa', '.aaaaaa.', '..aaaa..'],
  triangle: ['...aa...', '...aa...', '..aaaa..', '..a..a..', '.aa..aa.', '.a....a.', 'aaaaaaaa', 'aaaaaaaa'],
  square: ['aaaaaaaa', 'aaaaaaaa', 'aa....aa', 'aa....aa', 'aa....aa', 'aa....aa', 'aaaaaaaa', 'aaaaaaaa'],
  start: ['........', '.aaaaaa.', 'aaaaaaaa', 'aaaaaaaa', '.aaaaaa.', '........', '........', '........'],
  dpad: ['...aa...', '...aa...', '...aa...', 'aaaaaaaa', 'aaaaaaaa', '...aa...', '...aa...', '...aa...'],
};
const PAD_COL = { cross: '#7a9cff', circle: '#ff6a6a', triangle: '#5ff07a', square: '#ff8ad8', start: '#c8c8d8', dpad: '#c8c8d8' };
export function padURL(name) {
  const rows = PAD[name] || PAD.cross;
  const out = Array.from({ length: 9 }, (_, y) => Array.from({ length: 9 }, (_, x) => {
    const a = rows[y]?.[x] === 'a', s = rows[y - 1]?.[x - 1] === 'a';
    return a ? 'a' : s ? 'k' : '.';
  }).join(''));
  return pixURL('pad|' + name, out, { a: PAD_COL[name] || '#fff', k: '#000' });
}

// memory card, 10x12
export function cardURL() {
  return pixURL('mcard', [
    'kkkkkkkkk.', 'kggggggggk', 'kgkkkkkkgk', 'kgkwwwwkgk', 'kgkwrrwkgk', 'kgkwwwwkgk', 'kgkkkkkkgk',
    'kggggggggk', 'kgyygyygGk', 'kgyygyygGk', 'kGGGGGGGGk', '.kkkkkkkk.',
  ], { k: '#000', g: '#b8b6c8', G: '#6a6882', w: '#f4f1e8', r: '#e01b24', y: '#ffd400' });
}

// chunky octagonal HUD plate: ink outline, bevelled rim (light top-left / dark bottom-right),
// flat face. w,h in plate pixels; the CSS scales it 3x.
export function plateURL(w, h, rim, face, cut = 3) {
  const key = `plate|${w}x${h}|${rim}|${face}|${cut}`;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d');
  const r = hexToRgb(rim), f = hexToRgb(face);
  const L = rgb(mix(r, [255, 255, 255], 0.5)), D = rgb(mix(r, [0, 0, 0], 0.45)), R = rgb(r);
  const FL = rgb(mix(f, [255, 255, 255], 0.12)), F = rgb(f);
  // signed "inside" depth with cut corners (chebyshev-ish octagon)
  const depth = (x, y) => Math.min(x, y, w - 1 - x, h - 1 - y, Math.min(x + y, (w - 1 - x) + y, x + (h - 1 - y), (w - 1 - x) + (h - 1 - y)) - cut);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = depth(x, y);
    if (d < 0) continue;
    let c;
    if (d === 0) c = '#000';
    else if (d <= 2) {
      const tl = (x + y) < (w - 1 - x) + (h - 1 - y);
      c = d === 1 ? (tl ? L : D) : R;
    } else if (d === 3) c = '#000';
    else c = y < h * 0.45 ? FL : F;
    cx.fillStyle = c; cx.fillRect(x, y, 1, 1);
  }
  const url = cv.toDataURL(); cache.set(key, url); return url;
}
