# Kaiju Survivors 3D — art direction: "KAIJU EMERGENCY BROADCAST"

**The pitch:** a 1997 PlayStation game about a 1990s Japanese TV channel covering a kaiju
attack live from a news helicopter, in a neon city at night. Everything on screen is either
*the city as the PS1 would draw it* or *the TV station's on-air graphics*.

Why this cures the "AI look": every visual choice has a reason in that fiction, and
the hardware limits (low resolution, few colours, small textures, low poly) force
deliberate, hand-made-looking choices. If something wouldn't exist on a 1997 PS1 game
or a 1990s Japanese broadcast, it doesn't go in.

## Banned (these read as "AI-generated web app")
- Glowing/neon **borders** on UI, soft drop shadows, glassmorphism, blur.
- Rounded pill buttons, gradient buttons, gradients in general (except dithered ones).
- Emoji anywhere. System or smooth web fonts in the game UI.
- Smooth high-poly spheres/capsules, mirror-smooth shading, bloom haze, lens flares.
- Perfectly clean procedural noise; generic particle sparkles.

## Rendering (src/engine/look.js — lead-owned)
- Internal resolution: short side 256 px, nearest-neighbour upscale (chunky pixels).
- Vertex snapping (polygons wobble slightly), 15-bit colour with 4x4 ordered dither, grain.
- Short fog to near-black purple; the city dissolves into dark within ~100 m.
- No post bloom: glow is faked the PS1 way: additive sprites, unlit (MeshBasic) neon,
  emissive textures.

## Modelling rules (PS1)
- Low poly: kaiju 300–1200 triangles, army units 40–200, buildings are boxes with detail
  in the textures. Hard edges, flat-shaded or vertex-colored. No spheres above 8 segments.
- **Textures do the detail:** small pixel-art textures (16–64 px) drawn in code on canvas
  (scales, panel lines, windows, signs), NearestFilter, no mipmaps; shared atlases.
- Vertex colours for cheap shading/gradients (darker at the bottom = fake AO).
- Silhouette first: 2–4 big readable forms per kaiju; exaggerate heads, arms and tails.
- Animation is "stepped": key poses held, limited frames (update pose at ~12–15 fps for
  idle/walk), strong anticipation and follow-through on attacks.

## The city: neon Japan (original, no real brands)
- Narrow streets and wide avenues; 2–8 storey mixed buildings, taller towers downtown.
- Vertical signs with kanji/katakana (original words: ラーメン, 喫茶, カラオケ, 薬, 本屋,
  ホテル, 居酒屋, 電器, パチンコ-style halls under invented names), horizontal shop signs,
  roll-down shutters, vending machines, overhead power lines, utility poles,
  paper lanterns, an elevated train line, pedestrian bridges, small shrines in pocket parks.
- Signs are unlit-bright (MeshBasic) and flicker; windows are a pixel texture atlas.
- Palette: night purple-black `#0a0618`, wet asphalt `#1a1626`, neon magenta `#ff2e88`,
  cyan `#2ee6ff`, sodium amber `#ffae42`, sign red `#ff3b30`, sign white `#f4f1e8`.

## The army: Japan Defense Corps (invented)
- Olive drab `#5b6237`, khaki `#a89a6a`, white unit numbers, red sun-burst roundel of
  our own design (not a real insignia). Chunky toy-like units with one clear shape each.

## The broadcast UI (src/ui)
- Fonts: pixel/bitmap only (bundled, OFL-licensed): a Japanese pixel font
  (DotGothic16) and a Latin bitmap face (e.g. VT323 / Press Start 2P / Silkscreen).
- Elements: `● LIVE` tag, channel bug (our own station: "KTV 8" or similar), timecode
  instead of a timer, a news **ticker** crawl along the bottom with kills/score/events,
  lower-third captions for level-ups, **緊急速報 / EMERGENCY ALERT** banners for bosses,
  "technical difficulties" card on death, colour bars / test card on the title screen.
- Shapes: square boxes, 1–2 px bevels, solid flat colours (broadcast blue `#1d3fbf`,
  white, alert red `#e01b24`, caution yellow `#ffd400`), hard drop shadow (offset, no blur).
- English first, Japanese subtitle beneath in smaller type.
- CRT/VHS overlay on top of the game: faint scanlines, slight chromatic edge, occasional
  tracking wobble on big hits. Subtle: gameplay readability wins.

## Audio
- PS1-era: sample-like synthesis (short decays, slight bit-crush, 22 kHz feel),
  city-pop / J-funk style run music, TV news jingle stings, alert tones for bosses,
  chunky explosions, helicopter rotor bed under the broadcast.

## Readability (non-negotiable)
- Enemy attacks and telegraphs: red/orange/yellow only, always high contrast.
- The player kaiju is the brightest, most saturated thing in its area.
- Test every screen at phone size (390x844) after the PS1 pass.
