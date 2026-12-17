# Ghost Hunter: design

*Glenda loves ghosts, but no one believes in them except her. Armed with her shovel, lantern and glasses, she digs up graves at night looking for new ghost friends. Some graves are cursed.*

Inspirations: the Famicase "Ghost Hunter" cart art (Glenda, the shovel and lantern, a friendly ghost, a purple graveyard at night), and the push-your-luck feel of High Stakes, where you raise the stakes and use limited hints to tilt the odds.

## The big idea: minesweeper turned inside out

In minesweeper you avoid the hidden things. Here you **want** to dig some of them up:

- **Ghosts** are the score. Each one you dig up joins the trail of ghosts following Glenda.
- **Curses** are the danger. They hide among the ghosts.
- **Empty graves** are safe and score nothing, but they show a **chill number**: how many of the 8 neighbouring graves hold *something spooky*, ghost or curse.

That number is the heart of the game. A "3" means three spooky graves nearby, but not how many of them are friends.

**Frost** is the second clue. A dug grave that touches at least one curse is frosted over. A spooky grave whose numbered neighbours are all frost-free must be a ghost. Without frost, no amount of reasoning could tell a ghost from a curse, and every ghost dig was a lottery (see "Balance" below).

## One night (a round)

1. A graveyard of 6×5 graves. The first dig is always safe and opens up an area, as in the current build.
2. **Lantern oil = digs.** Each dig you choose costs 1 oil. Graves that open on their own (a 0 spreading to its neighbours) are free.
3. **Dig up a ghost**: it joins the trail. These ghosts are *not safe yet*. **Rising stakes:** the nth ghost in a trail is worth n spirit, so a trail of 1, 2, 3 or 4 ghosts is worth 1, 3, 6 or 10. Every dig makes the pot bigger and the fall harder.
4. **Dig up a curse**: the trail scatters, you lose every ghost found tonight, and the curse costs one of your 3 hearts. The night ends.
5. **Go home** whenever you like, using the gate under the graveyard. The trail's spirit is banked as permanent score. **Oil you didn't use carries over** to the next night, so leaving early is a real choice, not just a cowardly one.
6. Running out of oil also sends you home, banking the trail.
7. **Find every ghost** and the night ends with the trail banked. The old "full haunt" x2 bonus almost never happened, so rising stakes replaced it.

Push-your-luck moment: you have 4 ghosts in the trail and 2 oil left, and the next grave is touching a "2". Dig, or go home?

## Tilting the odds

**Clear a row or a column** (every grave in it opened) to earn a random item from Glenda's kit, which keeps the existing row-reward idea. Lines opened by the free first dig don't count. A run starts with 1 specs and 1 salt, and items carry over between nights. Each item is a one-shot:

| Item | Use it on | Effect |
|---|---|---|
| **Spectral specs** | an opened number | Splits it: a "3" becomes "2 ghosts, 1 curse". |
| **Salt** | an unopened grave | If it's a curse, the curse breaks and the trapped spirit is freed as a **bonus ghost** (worth 2). If it isn't, the salt is wasted. This is the big-payoff "I'm sure it's there" move. |
| **Oil flask** | – | +3 oil. |

**Send a ghost scouting** (always available): spend one ghost from tonight's trail to peek at any grave. A curse it finds is marked safe to avoid. You trade score for certainty, which is a push-your-luck lever with no extra resource to track.

## A run (the meta loop)

- A run is **5 nights** in a row: the churchyard, the hill, the old crypt, the swamp and the abbey. Each is more haunted: more curses for every ghost, and rarer ghosts.
- Ghosts and curses per night: 6/2, 6/2, 7/3, 7/3, 8/4.
- Start with 8 oil, gain +5 each night, and keep whatever is left over.
- Score = spirit banked across the run. The best run is saved. Ranks: skeptic, curious (10), ghost friend (20), medium (30), true believer (45).
- **Ghost journal** (built): 12 species. Commons appear from night 1, uncommons from nights 2–3, rares (bogey, shade, banshee) only on nights 4–5, and the lost soul only by breaking a curse with salt. Only banked ghosts are recorded, so a cursed trail can lose a rare find. Scouting spends the most common ghost in the trail. Press X on the title screen to open the journal. The original plan: every ghost you bank is a species (around 12, from common "sheet" ghosts to rare ones that only appear in later nights). New species are recorded in a journal kept between runs. Filling the journal is the long-term goal, as in, finally, proof that ghosts exist. It's cosier than a savegame that gets wiped.

## Screen layout (128×128)

- Graveyard grid in the middle, with graves big enough to read on a phone (14–16 px).
- Top bar: night number, oil meter shaped like a lantern, banked score.
- Side: the trail of ghosts following Glenda, which is the stake you can lose.
- Bottom: kit items and "go home".

## Build order

Done so far: steps 1, 2, 4 and 5 (art, effects, sound and music), plus the 5-night run with 3 hearts (each curse costs one), ranks and a saved best score from step 3.

1. **Core night**: inverse scoring, chill numbers, oil, trail, curse loss, go home. Playable on the phone link.
2. **Kit and scouting**: rewards for rows and columns, the three items, ghost scouting.
3. **Run**: 5 nights, difficulty curve, carried-over oil, end-of-run screen, best score.
4. **Journal and save**: ghost species, `cartdata` saving, journal screen.
5. **Juice**: Glenda sprite, a title screen based on the cart art, dig and ghost animations, sound and music.

## Balance

`games/ghosthunter/sim.py` plays thousands of runs with a simple bot (it ignores the kit) and prints score spread, curse and death rates and oil left. Keep its settings in step with `main.lua`.

The first version (6 ghosts every night, curses 2 to 6, oil 10 + 8, no frost) simulated badly. No ghost dig could ever be certain. The best strategy averaged about 3 ghosts a run. Most runs lost all hearts before the rare ghosts on nights 4–5. Runs ended with 12–34 unused oil, and full haunts almost never happened.

With frost, the retuned numbers and rising stakes, cautious and greedy strategies average about the same (13–16 spirit) but greedy play swings far wider. 22–66% of runs lose all hearts depending on greed, and oil runs low (3–12 left), so it works as a clock. The ranks are set from that spread.

Still to tune by playtesting: item drop rate, the salt payout and scout cost, and whether hearts should be 3.
