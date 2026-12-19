# Phone games

A home for several small games, each built to be played on a phone. Most are PICO-8 carts; Kaiju Survivors 3D is a Three.js game.

| Game | What it is |
|---|---|
| [Ghost Hunter](games/ghosthunter) | Push-your-luck "inverse minesweeper": dig up ghosts, dodge curses, survive five nights. |
| [Kaiju Survivors](games/kaiju) | Arena survival: you are a kaiju rampaging through a city while the army escalates. |
| [Kaiju Survivors 3D](games/kaiju3d) | Three.js take on Kaiju Survivors: six monsters, deep builds, mini bosses and a final boss. Build with `npm install && npx vite build` in its folder. |

## Layout

```
games/<game>/      one folder per game
  <game>.p8        the cart (sprites, map, sound)
  main.lua         the code, #included by the cart
  game.json        title, description and colours for the phone page
  art/sprites.txt  sprite art as text (optional)
  sfx.py           sound and music as code (optional)
  tests/logic.p8   headless logic tests (optional)
tools/             shared build tools; each takes the game name
web/shell.html     the phone player page, filled in from game.json
build/             export output (not committed)
```

## Tools

Set `PICO8` to the path of a PICO-8 binary first.

- `tools/export.sh <game>` exports to `build/<game>/index.html` plus the game's JS: a page with touch controls, made for phones.
- `tools/test.sh <game>` runs the game's headless tests. Test carts can include `.home/logic.lua`, the game minus its drawing code, to stay under the token limit.
- `python3 tools/tokens.py <game>` estimates the game's token count (limit 8192).
- `python3 tools/build_gfx.py <game> [--preview out.png]` writes `art/sprites.txt` into the cart's sprite sheet.
- `python3 games/<game>/sfx.py` writes the game's sound and music, using `tools/p8sfx.py`.
