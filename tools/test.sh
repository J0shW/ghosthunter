#!/usr/bin/env bash
# Run a game's headless logic tests (games/<game>/tests/logic.p8).
# Usage: PICO8=/path/to/pico8 tools/test.sh <game>
set -uo pipefail
GAME="${1:?usage: tools/test.sh <game>}"
cd "$(dirname "$0")/../games/$GAME/tests" || exit 1
PICO8="${PICO8:-pico8}"
HOME_DIR="$PWD/.home"
rm -rf "$HOME_DIR"
mkdir -p "$HOME_DIR"
# A test cart that includes the whole game can pass PICO-8's token limit,
# so .home/logic.lua is main.lua without its drawing functions
# (top-level "function draw_..." and "_draw" blocks). Tests can include it.
awk '/^function (draw_|_draw)/{skip=1} !skip{print} skip&&/^end/{skip=0}' ../main.lua > "$HOME_DIR/logic.lua"
RUN=()
[ -z "${DISPLAY:-}" ] && command -v xvfb-run >/dev/null && RUN=(xvfb-run -a)
# the cart never exits on its own (it has an _update), so stop it after a few seconds
timeout 15 "${RUN[@]}" "$PICO8" -home "$HOME_DIR" -x logic.p8 >/dev/null 2>&1
OUT="$(cat "$HOME_DIR/carts/results.p8l" 2>/dev/null)"
rm -rf "$HOME_DIR"
[ -n "$OUT" ] || { echo "no results: the test cart crashed or did not run"; exit 1; }
echo "$OUT"
! grep -q FAIL <<<"$OUT"
