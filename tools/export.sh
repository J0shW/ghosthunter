#!/usr/bin/env bash
# Export a game to a phone-friendly web build in build/<game>/.
# Usage: PICO8=/path/to/pico8 tools/export.sh <game>
# Needs xvfb-run when there is no display (e.g. in a cloud container).
set -euo pipefail
cd "$(dirname "$0")/.."
GAME="${1:?usage: tools/export.sh <game>}"
SRC="games/$GAME"
[ -f "$SRC/$GAME.p8" ] || { echo "no cart at $SRC/$GAME.p8"; exit 1; }
PICO8="${PICO8:-pico8}"
OUT="build/$GAME"
TMP="build/tmp-$GAME"
rm -rf "$OUT" "$TMP" && mkdir -p "$OUT" "$TMP"
cp "$SRC"/*.p8 "$TMP/"
cp "$SRC"/*.lua "$TMP/" 2>/dev/null || true

# PICO-8 refuses to export a cart without a label: add a plain one to the copy.
if ! grep -q '^__label__' "$TMP/$GAME.p8"; then
 { echo "__label__"; for _ in $(seq 128); do printf 'd%.0s' $(seq 128); echo; done; } >> "$TMP/$GAME.p8"
fi

RUN=()
[ -z "${DISPLAY:-}" ] && command -v xvfb-run >/dev/null && RUN=(xvfb-run -a)
(cd "$TMP" && timeout 60 "${RUN[@]}" "$PICO8" -home "$PWD/home" "$GAME.p8" -export "$GAME.html")

cp "$TMP/$GAME.js" "$OUT/"
python3 - "$SRC/game.json" "$GAME.js" web/shell.html "$OUT/index.html" <<'PY'
import json, sys, html
meta, js, shell, out = sys.argv[1:]
m = json.load(open(meta))
theme = ";".join(f"--{k}:{v}" for k, v in m["theme"].items())
page = open(shell).read()
page = page.replace("{{TITLE}}", html.escape(m["title"])).replace("{{DESCRIPTION}}", html.escape(m["description"]))
page = page.replace("{{THEME}}", theme).replace("{{GAME_JS}}", js)
open(out, "w").write(page)
PY
rm -rf "$TMP"
echo "Built $OUT/index.html and $OUT/$GAME.js"
