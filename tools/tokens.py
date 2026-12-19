#!/usr/bin/env python3
"""Estimate a game's PICO-8 token count (limit 8192).

Usage: tools/tokens.py <game>. Counts main.lua the way PICO-8 does,
roughly: commas, dots, colons, semicolons, closing brackets, 'local',
'end' and comments are free; a minus before a number is free.
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / "games" / sys.argv[1] / "main.lua").read_text()
src = re.sub(r"--\[\[.*?\]\]", "", src, flags=re.S)
src = re.sub(r"--[^\n]*", "", src)
tok = re.compile(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|0b[01.]+|0x[0-9a-fA-F.]+|\d+\.?\d*|\.\d+'
                 r'|[A-Za-z_][A-Za-z0-9_]*|\.\.\.?|[<>=!~]=|\^\^|>>>?|<<|//|[-+*/%^#<>=(){}\[\];:,.\\&|@$~?]|\S')
free = {",", ".", ":", ";", ")", "]", "}", "local", "end"}
n, prev = 0, None
for t in tok.findall(src):
    if t in free:
        prev = t
        continue
    if prev == "-" and re.match(r"[\d.]", t) and n:
        pass  # treat "-1" as one token
    n += 1
    prev = t
print(n)
