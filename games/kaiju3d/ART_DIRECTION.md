# Kaiju Survivors 3D — art direction

One rule above all: **it should look like a lit toy diorama at night, drawn with an ink pen.**
Every new model, effect and colour follows this page. (Written with the game-development
skill's game-art guide: pick one style and hold it; silhouette first; value contrast over hue.)

## Rendering (src/engine/look.js)
- **Cel shading.** All Lambert materials light in hard bands: a shadow side and a lit side
  (no smooth gradients). Tops take the sky colour, sides and undersides the warm street bounce.
- **Ink lines.** Silhouettes and creases get dark outlines from the depth buffer. Lines fade
  out with the fog. Don't add outline meshes; the post pass draws them for everything.
- **Bloom** only on things that emit light: windows, neon, beams, explosions, telegraphs.
  Keep material colours below the bloom threshold unless they glow on purpose.
- **Grade.** Shadows lean blue, lights lean warm, mild contrast, vignette.
- Quality falls back automatically on slow phones (pixel ratio → bloom → plain render).

## Light
- Key: cool moonlight from the upper left (`#dfe6ff`).
- Fill: blue sky (`#8796e0`) from above, warm sodium bounce (`#4a2e3a`) from below.
- Practical lights (lamps, windows, neon) are emissive and bloom.

## Palette (by role, not by object)
| Role | Colours | Notes |
|---|---|---|
| City | indigo `#1c2238`, slate, concrete greys | low saturation, so units read on top |
| City light | sodium `#ffb35a`, window warm `#ffd890`, neon pink `#ff3d8b` / cyan `#3df2ff` | the only saturated city colours |
| Player kaiju | one saturated hero hue each + a glowing accent | the brightest saturated thing on screen |
| Army | olive `#5a6b3a`, khaki `#b8a070`, gunmetal | muted; danger accents are red |
| Danger | red `#ff3030`, orange `#ff8a20` | telegraphs, enemy shots, warnings only |
| Rewards | XP cyan/green, biomass gold, chests gold | |

## Shapes
- Kaiju: big readable silhouette, exaggerated heads/arms/tails, 2–3 large forms rather than
  many small boxes. Accent emissive lines show the character's element.
- Army units: small, chunky, toy-like; one clear identifying shape each (turret, rotor, shield).
- Effects: stylized shapes (rings, puffs, streaks) in the role colours above, not generic noise.

## Motion
- Anticipation before every big hit (wind-up), follow-through after (tails, debris).
- Squash on landing and slams; hit flash for 0.1 s.
- No hitstop when the player is hurt (it reads as a glitch); short hitstop on the player's big hits.
