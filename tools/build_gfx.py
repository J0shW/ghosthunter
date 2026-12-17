#!/usr/bin/env python3
"""Write a game's art/sprites.txt into its cart's __gfx__ section.

Usage: tools/build_gfx.py <game> [--preview out.png]
"""
import sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
GAME = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else sys.exit(__doc__)
CART = ROOT / "games" / GAME / f"{GAME}.p8"
ART = ROOT / "games" / GAME / "art" / "sprites.txt"
PAL = ["000000", "1d2b53", "7e2553", "008751", "ab5236", "5f574f", "c2c3c7", "fff1e8",
       "ff004d", "ffa300", "ffec27", "00e436", "29adff", "83769c", "ff77a8", "ffccaa"]


def load_art():
    blocks, cur = [], None
    for line in ART.read_text().splitlines():
        if line.startswith("#") or not line.strip():
            continue
        if line.startswith("@"):
            _, name, x, y = line.split()
            cur = {"name": name, "x": int(x), "y": int(y), "rows": []}
            blocks.append(cur)
        else:
            cur["rows"].append(line.replace(" ", ""))
    return blocks


def main():
    text = CART.read_text()
    lines = text.split("\n")
    g = lines.index("__gfx__") + 1
    end = g
    while end < len(lines) and not lines[end].startswith("__"):
        end += 1
    sheet = [list(l.ljust(128, "0")) for l in lines[g:end]]
    for b in load_art():
        for dy, row in enumerate(b["rows"]):
            y = b["y"] + dy
            while len(sheet) <= y:
                sheet.append(list("0" * 128))
            for dx, ch in enumerate(row):
                sheet[y][b["x"] + dx] = "0" if ch == "." else ch
    lines[g:end] = ["".join(r) for r in sheet]
    CART.write_text("\n".join(lines))
    if "--preview" in sys.argv:
        from PIL import Image
        out = sys.argv[sys.argv.index("--preview") + 1]
        im = Image.new("RGB", (128, len(sheet)), "#" + PAL[2])
        for y, r in enumerate(sheet):
            for x, c in enumerate(r):
                if c != "0":
                    im.putpixel((x, y), tuple(int(PAL[int(c, 16)][i:i + 2], 16) for i in (0, 2, 4)))
        im.resize((128 * 6, len(sheet) * 6), Image.NEAREST).save(out)


if __name__ == "__main__":
    main()
