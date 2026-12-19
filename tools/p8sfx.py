"""Helpers for writing PICO-8 sound effects and music as code.

A game's sfx.py builds a dict of sfx strings and a list of music
patterns, then calls write(cart, sfx, music).

Notes are (pitch, wave, volume, effect); pitch 0 is C0, 12 semitones
per octave. Waves: 0 triangle, 1 tilted saw, 2 saw, 3 square, 4 pulse,
5 organ, 6 noise, 7 phaser. Effects: 0 none, 1 slide, 2 vibrato,
3 drop, 4 fade in, 5 fade out, 6 fast arp, 7 slow arp.
Music patterns are strings like "01 10111440": a flag byte (1 loop
start, 2 loop back, 4 stop) and four channel sfx ids (0x40 = silent).
"""
import pathlib

N = {n: i for i, n in enumerate("c c# d d# e f f# g g# a a# b".split())}


def p(name):
    """'a2' -> pitch number."""
    return N[name[:-1]] + 12 * int(name[-1])


def sfx(speed, notes, loop=(0, 0)):
    notes = list(notes)[:32]
    notes += [(0, 0, 0, 0)] * (32 - len(notes))
    head = f"00{speed:02x}{loop[0]:02x}{loop[1]:02x}"
    return head + "".join(f"{pi:02x}{w:x}{v:x}{e:x}" for pi, w, v, e in notes)


def seq(spec, wave, vol, eff=0, hold_eff=None):
    """'a2:2 c3:2 -:1' -> notes. A note held for several steps repeats its
    pitch, which PICO-8 plays as one continuous tone."""
    out = []
    for tok in spec.split():
        name, n = tok.split(":")
        for k in range(int(n)):
            if name == "-":
                out.append((0, 0, 0, 0))
            else:
                e = eff if k == 0 or hold_eff is None else hold_eff
                out.append((p(name), wave, vol, e))
    return out


def write(cart, S, music):
    cart = pathlib.Path(cart)
    for k, v in S.items():
        assert len(v) == 168, (k, len(v))
    lines = cart.read_text().split("\n")
    sfx_lines = [S.get(k, sfx(16, [])) for k in range(max(S) + 1)]

    def replace(section, new):
        nonlocal lines
        if section in lines:
            a = lines.index(section) + 1
            b = a
            while b < len(lines) and not lines[b].startswith("__"):
                b += 1
            lines[a:b] = new
        else:
            while lines and lines[-1] == "":
                lines.pop()
            lines += [section] + new
    replace("__sfx__", sfx_lines)
    replace("__music__", music)
    cart.write_text("\n".join(lines).rstrip("\n") + "\n")
