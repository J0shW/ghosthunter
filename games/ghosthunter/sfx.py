#!/usr/bin/env python3
"""Write Ghost Hunter's sound effects and music into the cart.

Replaces the cart's __sfx__ and __music__ sections. Notes are written
as (pitch, wave, volume, effect); pitch 0 is C0, 12 semitones per octave.
Waves: 0 triangle, 1 tilted saw, 2 saw, 3 square, 4 pulse, 5 organ,
6 noise, 7 phaser. Effects: 0 none, 1 slide, 2 vibrato, 3 drop,
4 fade in, 5 fade out, 6 fast arp, 7 slow arp.
"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "tools"))
from p8sfx import p, sfx, seq, write  # noqa: E402

CART = pathlib.Path(__file__).resolve().parent / "ghosthunter.p8"

S = {}
# 0 dig: crunchy noise thud
S[0] = sfx(3, [(30, 6, 5, 0), (26, 6, 4, 0), (22, 6, 3, 0), (18, 6, 2, 5), (14, 6, 1, 5)])
# 1 curse: low wail sliding down with vibrato, plus a noise hit
S[1] = sfx(5, [(20, 6, 6, 3)] + [(p("d#2") - k, 3, 5 - k // 3, 2) for k in range(12)] + [(p("a0"), 3, 2, 5)])
# 2 ghost found: bright rising arpeggio
S[2] = sfx(3, [(p(n), 0, v, 0) for n, v in [("c3", 4), ("e3", 4), ("g3", 5), ("c4", 5), ("e4", 4), ("g4", 3), ("c5", 2)]] + [(p("c5"), 0, 1, 5)])
# 3 fanfare: full haunt / line clear
S[3] = sfx(4, [(p(n), 4, 4, 0) for n in ["g2", "c3", "e3", "g3", "e3", "g3"]] + [(p("c4"), 4, 5, 0)] * 3 + [(p("c4"), 4, 3, 5)])
# 4 rare ghost: shimmering high arpeggio
S[4] = sfx(2, [(p(n), 0, 4, 0) for n in ["e4", "b4", "e5", "g#4", "b4", "e5", "b4", "e5", "g#5", "e5", "b5"]] + [(p("e5"), 0, 2, 5)])
# 5 cursor blip
S[5] = sfx(1, [(p("a3"), 4, 2, 0), (p("a3"), 4, 1, 5)])
# 6 salt sizzle
S[6] = sfx(2, [(50 - k, 6, 4 - k // 3, 0) for k in range(10)])
# 7 bank / go home: soft descending chime chord
S[7] = sfx(5, [(p(n), 0, 4, 5) for n in ["g4", "e4", "c4", "g3"]] + [(p("c4"), 5, 3, 5), (p("c4"), 5, 2, 5)])
# 8 magic (specs / scout): glide up
S[8] = sfx(3, [(p("c3") + 3 * k, 7, 4, 1) for k in range(8)] + [(p("c5"), 7, 2, 5)])
# 9 denied: two low buzzes
S[9] = sfx(4, [(p("c2"), 3, 3, 0), (0, 0, 0, 0), (p("c2"), 3, 3, 5)])
# 10 item get: quick sparkle
S[10] = sfx(2, [(p(n), 4, 4, 0) for n in ["c4", "g4", "c5", "g4", "c5"]] + [(p("e5"), 4, 3, 5)])
# 11 menu select
S[11] = sfx(2, [(p("e3"), 4, 3, 0), (p("a3"), 4, 3, 0), (p("a3"), 4, 2, 5)])

# music: a slow spooky lullaby in a minor. 8 steps per bar, 4 bars.
SPEED = 18
bass_a = "a1:2 -:1 e1:2 -:1 a1:2 f1:2 -:1 c2:2 -:1 f1:2 g1:2 -:1 d2:2 -:1 g1:2 e1:2 -:1 b1:2 -:1 g#1:2"
bass_b = "a1:2 -:1 e1:2 -:1 a1:2 d1:2 -:1 a1:2 -:1 d2:2 f1:2 -:1 c2:2 e1:2 -:1 b1:2 a1:2 -:1 e1:2 -:1 a1:2"
mel_a = "e3:2 c3:2 a2:2 b2:2 c3:4 a2:2 f2:2 b2:2 d3:2 g2:2 b2:2 g#2:4 b2:2 e2:2"
mel_b = "a2:2 c3:2 e3:2 a3:2 f3:4 e3:2 d3:2 c3:2 a2:2 b2:2 g#2:2 a2:6 -:2"
chime_a = "a4:1 -:3 e4:1 -:3 c5:1 -:3 a4:1 -:3 b4:1 -:3 g4:1 -:3 g#4:1 -:3 e4:1 -:3"
chime_b = "e5:1 -:3 c5:1 -:3 f4:1 -:3 a4:1 -:3 c5:1 -:3 b4:1 -:3 a4:1 -:3 e4:1 -:3"

S[16] = sfx(SPEED, seq(bass_a, 0, 4))
S[17] = sfx(SPEED, seq(mel_a, 4, 2, 0, 2))
S[18] = sfx(SPEED, seq(bass_b, 0, 4))
S[19] = sfx(SPEED, seq(mel_b, 4, 2, 0, 2))
S[20] = sfx(SPEED, seq(chime_a, 0, 2, 5))
S[21] = sfx(SPEED, seq(chime_b, 0, 2, 5))
# music patterns: flag (1 loop start, 2 loop back) + 4 channel sfx ids
# (0x40 = silent). Patterns 0-1: title, full band. 2-3: night, quieter.
MUSIC = [
    "01 10111440",
    "02 12131540",
    "01 10144040",
    "02 12154040",
]


if __name__ == "__main__":
    write(CART, S, MUSIC)
