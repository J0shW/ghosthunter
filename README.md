# Ghost Hunter

A PICO-8 push-your-luck graveyard game: dig up graves to befriend ghosts, but some graves are cursed. See [DESIGN.md](DESIGN.md) for the rules and the design.

## Files

- `ghosthunter.p8` is the cart. Its code is in `main.lua` (pulled in with `#include`).
- `art/sprites.txt` holds the sprite art as text. `tools/build_gfx.py` writes it into the cart's sprite sheet (`--preview out.png` saves a preview image). Edit sprites there, not in the PICO-8 sprite editor, because the script overwrites those parts of the sheet.
- `tools/build_sfx.py` writes the sound effects and music into the cart.
- `tools/export.sh` exports a phone-friendly web build to `build/web/` (`web/shell.html` is the page around the game).
- `tools/test.sh` runs the headless rule tests in `tests/logic.p8`.

The export and test scripts need PICO-8: set `PICO8=/path/to/pico8`. Without a display they use `xvfb-run`.
