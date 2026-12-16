#!/usr/bin/env bash
# Export the cart to a phone-friendly web build in build/web/.
# Usage: PICO8=/path/to/pico8 tools/export.sh
# Needs xvfb-run when there is no display (e.g. in a cloud container).
set -euo pipefail
cd "$(dirname "$0")/.."
PICO8="${PICO8:-pico8}"
CART=ghosthunter
OUT=build/web
TMP=build/tmp
rm -rf "$OUT" "$TMP" && mkdir -p "$OUT" "$TMP"
cp "$CART.p8" main.lua "$TMP/"

# PICO-8 refuses to export a cart without a label: add a plain one to the copy.
if ! grep -q '^__label__' "$TMP/$CART.p8"; then
 { echo "__label__"; for _ in $(seq 128); do printf 'd%.0s' $(seq 128); echo; done; } >> "$TMP/$CART.p8"
fi

RUN=()
[ -z "${DISPLAY:-}" ] && command -v xvfb-run >/dev/null && RUN=(xvfb-run -a)
(cd "$TMP" && timeout 60 "${RUN[@]}" "$PICO8" -home "$PWD/home" "$CART.p8" -export "$CART.html")

cp "$TMP/$CART.js" "$OUT/"
sed "s/{{GAME_JS}}/$CART.js/" web/shell.html > "$OUT/index.html"
rm -rf "$TMP"
echo "Built $OUT/index.html and $OUT/$CART.js"
