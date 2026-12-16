#!/usr/bin/env bash
# Run the headless logic tests in tests/logic.p8 and print the results.
# Usage: PICO8=/path/to/pico8 tools/test.sh
set -uo pipefail
cd "$(dirname "$0")/../tests"
PICO8="${PICO8:-pico8}"
HOME_DIR="$PWD/.home"
rm -rf "$HOME_DIR"
RUN=()
[ -z "${DISPLAY:-}" ] && command -v xvfb-run >/dev/null && RUN=(xvfb-run -a)
# the cart never exits on its own (it has an _update), so stop it after a few seconds
timeout 15 "${RUN[@]}" "$PICO8" -home "$HOME_DIR" -x logic.p8 >/dev/null 2>&1
OUT="$(cat "$HOME_DIR/carts/results.p8l" 2>/dev/null)"
rm -rf "$HOME_DIR"
[ -n "$OUT" ] || { echo "no results: the test cart crashed or did not run"; exit 1; }
echo "$OUT"
! grep -q FAIL <<<"$OUT"
