#!/usr/bin/env python3
"""Balance simulator for Ghost Hunter.

Plays many runs with a simple bot and prints how they go, so balance
changes can be checked with numbers. Keep CFG in step with main.lua.
The bot plays like a basic minesweeper player: it digs graves it can
prove are ghosts (spooky, and touching only frost-free numbers), digs
proven-empty graves for information, gambles on proven-spooky graves,
guesses when stuck, and goes home once its trail is worth `stop` or
more. It ignores the kit, so people should do a bit better.

Usage: games/ghosthunter/sim.py [runs]
"""
import random, statistics as st, sys

C, R = 6, 5
N = C * R
CFG = dict(ghosts=[6, 6, 7, 7, 8], curses=[2, 2, 3, 3, 4], oil0=8, oilplus=5, hearts=3)
NB = [[(y + dy) * C + x + dx for dy in (-1, 0, 1) for dx in (-1, 0, 1)
       if (dx or dy) and 0 <= x + dx < C and 0 <= y + dy < R]
      for x, y in ((i % C, i // C) for i in range(N))]


def value(n):
    """Rising stakes: the nth ghost in a trail is worth n."""
    return n * (n + 1) // 2


def night(oil, nt, stop, rng, S):
    ng, nc = CFG["ghosts"][nt - 1], CFG["curses"][nt - 1]
    first = rng.randrange(N)
    safe = {first, *NB[first]}
    pick = rng.sample([i for i in range(N) if i not in safe], ng + nc)
    s = [0] * N
    for k, i in enumerate(pick):
        s[i] = 1 if k < ng else 2
    n = [sum(1 for j in NB[i] if s[j]) for i in range(N)]
    frost = [any(s[j] == 2 for j in NB[i]) for i in range(N)]
    op = [False] * N

    def open_(i):
        q = [i]
        while q:
            a = q.pop()
            if op[a]:
                continue
            op[a] = True
            if s[a] == 0 and n[a] == 0:
                q += [j for j in NB[a] if not op[j] and s[j] == 0]
    open_(first)
    trail = found = 0
    while True:
        spooky, empty, nocurse = set(), set(), set()
        for _ in range(6):
            for i in range(N):
                if op[i] and s[i] == 0:
                    hid = [j for j in NB[i] if not op[j]]
                    need = n[i] - sum(1 for j in NB[i] if op[j] and s[j] > 0)
                    unk = [j for j in hid if j not in spooky and j not in empty]
                    ks = len([j for j in hid if j in spooky])
                    if unk and need - ks == len(unk):
                        spooky |= set(unk)
                    elif unk and need == ks:
                        empty |= set(unk)
                    if not frost[i]:
                        nocurse |= set(hid)
        sure = [i for i in spooky if i in nocurse]
        if oil <= 0:
            return oil, value(trail), "dawn", trail
        if sure:
            i = rng.choice(sure); S["sure"] += 1
        elif value(trail) >= stop:
            return oil, value(trail), "home", trail
        elif empty:
            i = rng.choice(list(empty)); S["info"] += 1
        elif spooky:
            i = rng.choice(list(spooky)); S["gamble"] += 1
        else:
            i = rng.choice([i for i in range(N) if not op[i]]); S["blind"] += 1
        oil -= 1
        op[i] = True
        if s[i] == 2:
            return oil, 0, "curse", 0
        if s[i] == 1:
            trail += 1
            found += 1
            if found == ng:
                return oil, value(trail), "all", trail
        else:
            op[i] = False
            open_(i)


def run(stop, rng, S):
    oil, hearts, score, ghosts = CFG["oil0"], CFG["hearts"], 0, 0
    for nt in range(1, 6):
        if nt > 1:
            oil += CFG["oilplus"]
        oil, v, why, g = night(oil, nt, stop, rng, S)
        S[why] += 1
        if why == "curse":
            hearts -= 1
            if not hearts:
                break
        else:
            score += v
            ghosts += g
    S["oil"].append(oil)
    S["dead"] += hearts == 0
    S["reached5"] += nt == 5
    return score


def main():
    runs = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
    rng = random.Random(1)
    for stop in (3, 6, 10, 15, 99):
        S = dict(sure=0, info=0, gamble=0, blind=0, curse=0, home=0, dawn=0, all=0,
                 dead=0, reached5=0, oil=[])
        r = sorted(run(stop, rng, S) for _ in range(runs))
        nights = S["curse"] + S["home"] + S["dawn"] + S["all"]
        q = lambda f: r[int(f * (len(r) - 1))]
        print(f"bank at {stop:>2}+: score avg {st.mean(r):5.1f}  p25 {q(.25):3d}  p50 {q(.5):3d}  p75 {q(.75):3d}  p95 {q(.95):3d}"
              f" | curse {100*S['curse']/nights:3.0f}%  dawn {100*S['dawn']/nights:3.0f}%  all found {100*S['all']/nights:3.0f}%"
              f" | dead {100*S['dead']/runs:3.0f}%  reach night 5 {100*S['reached5']/runs:3.0f}%  oil left {st.mean(S['oil']):4.1f}")


if __name__ == "__main__":
    main()
