#!/usr/bin/env python3
"""Write Kaiju Survivors' sound effects and music into the cart.

Run: python3 games/kaiju/sfx.py. Music plays on channels 0-1
(reserved with music(0,0,3)), so effects get channels 2-3.
"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "tools"))
from p8sfx import p, sfx, seq, write  # noqa: E402

CART = pathlib.Path(__file__).resolve().parent / "kaiju.p8"

S = {}
# 0 claw: a quick rising noise swish
S[0] = sfx(1, [(36, 6, 3, 0), (44, 6, 5, 0), (50, 6, 4, 0), (54, 6, 3, 0), (58, 6, 2, 5), (60, 6, 1, 5)])
# 1 hit: a short crunchy blip
S[1] = sfx(1, [(40, 3, 4, 0), (30, 6, 3, 0), (26, 6, 1, 5)])
# 2 small boom
S[2] = sfx(2, [(24, 6, 7, 0), (18, 6, 6, 0), (14, 6, 5, 0), (12, 6, 4, 0), (10, 6, 3, 0), (8, 6, 2, 5), (6, 6, 1, 5)])
# 3 big boom / building collapse: long low rumble
S[3] = sfx(3, [(20, 6, 7, 0), (14, 6, 7, 0), (10, 6, 6, 0), (8, 6, 6, 0), (7, 6, 5, 0), (6, 6, 5, 2),
               (5, 6, 4, 2), (5, 6, 4, 2), (4, 6, 3, 2), (4, 6, 2, 5), (3, 6, 1, 5)])
# 4 stomp: a deep thud
S[4] = sfx(2, [(24, 0, 7, 3), (18, 6, 7, 0), (12, 0, 6, 3), (10, 6, 4, 0), (8, 6, 2, 5), (6, 6, 1, 5)])
# 5 fire breath: roaring noise with wobble
S[5] = sfx(4, [(30 + (i % 3) * 2, 6, 5 if i < 10 else 4 - (i - 10) // 3, 2) for i in range(16)])
# 6 boulder toss: whoosh up
S[6] = sfx(2, [(14, 0, 3, 1), (20, 0, 4, 1), (26, 0, 4, 1), (30, 6, 2, 5)])
# 7 isotope pickup: a rising scale, played one note at a time
scale = [0, 2, 4, 7, 9]
S[7] = sfx(5, [(p("c3") + 12 * (i // 5) + scale[i % 5], 4, 4, 5) for i in range(32)])
# 8 kaiju hurt: a pained low squawk
S[8] = sfx(3, [(34, 2, 7, 1), (30, 2, 6, 1), (24, 2, 6, 1), (20, 6, 4, 0), (16, 6, 2, 5)])
# 9 rifle crack
S[9] = sfx(1, [(56, 6, 2, 0), (48, 6, 1, 5)])
# 10 cannon / missile launch
S[10] = sfx(2, [(28, 6, 6, 0), (22, 3, 5, 3), (18, 6, 4, 0), (14, 6, 2, 5)])
# 11 level up: bright arpeggio
S[11] = sfx(4, seq("c4:1 e4:1 g4:1 c5:1 e5:1 g5:1 c6:3", 4, 5) + [(p("c6"), 4, 3, 5)] * 2)
# 12 menu move
S[12] = sfx(2, [(p("a4"), 3, 3, 0), (p("a4"), 3, 1, 5)])
# 13 roar: low saw, wobbling, falling
S[13] = sfx(6, [(30, 2, 7, 2), (32, 2, 7, 2), (31, 2, 7, 2), (29, 2, 7, 2), (27, 2, 6, 2),
                (25, 2, 6, 2), (23, 2, 5, 2), (21, 2, 4, 5), (19, 2, 2, 5)])
# 14 siren for a new defcon level
S[14] = sfx(8, [(40, 3, 4, 1), (46, 3, 5, 1), (40, 3, 4, 1), (46, 3, 5, 1), (40, 3, 4, 1), (46, 3, 4, 1), (40, 3, 2, 5)])
# 15 kaiju falls
S[15] = sfx(10, [(30, 2, 7, 2), (27, 2, 7, 2), (24, 2, 6, 2), (20, 2, 6, 2), (16, 2, 5, 2),
                 (12, 2, 5, 2), (10, 6, 6, 0), (8, 6, 5, 0), (6, 6, 3, 5), (4, 6, 1, 5)])
# 16 soldier squished
S[16] = sfx(1, [(30, 6, 4, 0), (60, 3, 2, 0), (20, 6, 1, 5)])
# 17 footstep: very low, soft thump
S[17] = sfx(2, [(14, 0, 4, 3), (10, 6, 2, 0), (8, 6, 1, 5)])
# 18 jet warning: two sharp beeps
S[18] = sfx(4, [(p("e5"), 3, 4, 0), (0, 0, 0, 0), (p("e5"), 3, 4, 0), (0, 0, 0, 0), (p("e5"), 3, 4, 0), (p("e5"), 3, 1, 5)])
# 19 jet flyby: noise sweeping down
S[19] = sfx(6, [(60 - i * 3, 6, min(6, 2 + i) if i < 8 else max(1, 14 - i), 0) for i in range(14)])

# music: a driving march in e minor. channel 0 bass, channel 1 drums.
SPEED = 13
bass_a = ("e1:1 e1:1 e2:1 e1:1 e1:1 d2:1 e1:1 e1:1 "
          "g1:1 g1:1 g2:1 g1:1 a1:1 a1:1 b1:1 d2:1 "
          "e1:1 e1:1 e2:1 e1:1 e1:1 d2:1 e1:1 e1:1 "
          "c2:1 c2:1 c3:1 c2:1 b1:1 b1:1 a1:1 b1:1")
bass_b = ("c2:1 c2:1 c3:1 c2:1 c2:1 b2:1 c2:1 c2:1 "
          "a1:1 a1:1 a2:1 a1:1 b1:1 b1:1 b2:1 b1:1 "
          "e1:1 e1:1 e2:1 e1:1 g1:1 g1:1 g2:1 g1:1 "
          "f#1:1 f#1:1 f#2:1 f#1:1 b1:1 b1:1 d#2:1 f#2:1")
KICK, SNARE, HAT, REST = (14, 0, 6, 3), (36, 6, 4, 5), (60, 6, 1, 5), (0, 0, 0, 0)


def drums(fill=False):
    out = []
    for i in range(32):
        if i % 8 == 0 or (i % 8 == 3 and i % 16 == 3):
            out.append(KICK)
        elif i % 8 == 4:
            out.append(SNARE)
        elif fill and i >= 28:
            out.append(SNARE)
        else:
            out.append(HAT if i % 2 else REST)
    return out


S[24] = sfx(SPEED, seq(bass_a, 2, 3))
S[25] = sfx(SPEED, drums())
S[26] = sfx(SPEED, seq(bass_b, 2, 3))
S[27] = sfx(SPEED, drums(True))

MUSIC = [
    "01 18194040",
    "02 1a1b4040",
]

if __name__ == "__main__":
    write(CART, S, MUSIC)
