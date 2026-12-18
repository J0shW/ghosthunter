# Kaiju Survivors 3D — design brief

A phone-first 3D survivors-like (Three.js). You are a giant monster in a night
city; the military throws everything at you for 15 minutes, then sends its
final weapon. Inspirations: **20 Minutes Till Dawn** (tight runs, build
synergies, rune-like meta), **Brotato** (character identities with trade-offs,
item stacking, numbers you can feel), **Halls of Torment** (readable telegraphed
bosses, chests with big items, satisfying hordes), **Vampire Survivors**
(evolutions).

All characters, enemies and bosses are ORIGINAL. Use monster/robot
*archetypes* (giant lizard, great ape, moth, mecha...) but never a trademarked
name, look or signature detail (no Godzilla, King Kong, Mothra, Gamera,
Gundam, Jaeger, Evangelion etc).

## Pillars

1. **One thumb.** Move only; weapons fire on their own. One special button
   (per character) on a cooldown. Keyboard: WASD/arrows, Space = special.
2. **Feel.** Every hit lands: hit flash, knockback, sparks, damage numbers,
   trauma shake. Hit-stop ONLY for player-triggered big moments (special,
   boss kill) — never when the player is hurt (it reads as a glitch).
3. **Destruction.** Buildings block you and ground units, give cover from
   ground fire, topple away from the blow, crush what they land on, can
   domino. Wrecking them scores combo points and drops biomass.
4. **Builds.** 6 weapon slots, unlimited items. Synergies through tags and
   stats; evolutions; rarities; a few build-defining legendaries.
5. **Readable danger.** Every big enemy attack is telegraphed on the ground
   (red circles/lines that fill) for at least 0.6 s. Many bullets are fine;
   unfair bullets are not.
6. **Phones.** 60 fps on a mid phone: instanced meshes for anything with
   more than ~10 copies, pooled particles, no per-frame allocation in hot
   loops, no real-time shadows (blob shadows), fog to hide the streaming edge.

## The run (15:00)

| Phase | Time | DEFCON | New threats |
|---|---|---|---|
| 1 | 0:00 | 5 | infantry squads, jeeps |
| 2 | 3:00 | 4 | tanks, rocket troopers, riot shields |
| 3 | 6:00 | 3 | gunships, drone swarms, flamethrowers |
| 4 | 9:00 | 2 | jets (strafing runs), artillery (telegraphed barrages), mech walkers |
| 5 | 12:00 | 1 | everything, elites more often, snipers |
| Final | 15:00 | 0 | final boss. Killing it wins the run. |

A **mini boss** arrives at the start of each new phase (3:00, 6:00, 9:00,
12:00), drawn from a pool so runs differ. Mini bosses drop a **chest**.
Elites (tinted, bigger, 3.5x hp) appear from phase 2 and drop biomass and
sometimes a chest. Random events: air raid sirens + carpet bombing lane,
"convoy" of trucks, a supply drop (heal/magnet/bomb).

## Characters (6)

Each has: distinct stats (with a downside), a signature starting weapon, a
special (button), a passive, and a procedural low-poly 3D model with idle,
walk and attack animation. `rex` is unlocked; others unlock by feats.

| id | Name | Archetype | Play | Unlock |
|---|---|---|---|---|
| rex | REX | atomic lizard | balanced bruiser; breath beam; special Atomic Roar (stun + knockback ring) | start |
| brutus | BRUTUS | great ape | melee, fast, crushes buildings fastest; special Rampage (charge through everything) | flatten 150 buildings (total) |
| lumen | LUMEN | giant moth | flies over buildings, fragile, huge pickup range; special Blinding Dust (slow + mark) | survive 5:00 |
| titan | TITAN-9 | mecha | slow, armored, missiles; special Overdrive (fire rate x2 for 6 s) | kill 3 mini bosses (total) |
| kraka | KRAKA | deep-sea kraken | tentacle reach, regen, slow move; special Tidal Surge (wave that pushes everything) | reach level 25 |
| volta | VOLTA | storm serpent | chain lightning, crit-focused; special Thunderstorm (bolts rain down) | win a run |

## Weapons (target: 16 base + 8 evolutions)

Up to 8 levels each. Tags drive item synergy: `melee`, `projectile`, `area`,
`beam`, `orbit`, `summon`, `fire`, `shock`, `poison`, `cold`, `explosive`.
Examples: Claw Swipe, Tail Sweep, Stomp Shockwave, Atomic Breath (beam),
Plasma Spit, Spine Volley, Boulder Toss, Orbiting Debris, Radiation Aura,
Rocket Pods, Laser Eyes, Chain Lightning, Sonic Roar (cone), Spore Mines,
Tentacle Lash, Car Throw. Evolution = max level weapon + a specific item →
chest offers the evolved form (e.g. Atomic Breath + Reactor Core = Meltdown
Beam).

## Items (target: ~45)

Rarities common / rare / epic / legendary (luck shifts odds). Mostly stat
mods with Brotato-style trade-offs (e.g. Glass Fangs: +35% damage, -20 max
HP), plus effect items (on kill: explode; on hit: burn; every 10 s: shield;
crush underfoot; building wrecks heal...). Some stack, some unique.

## Progression

- XP gems → level up → pick 1 of 3 (4 with high luck): new weapon, weapon
  level, or item. Rerolls (start 2, buy more with biomass), banish (1).
- Chest: evolution if one is ready, else pick 1 of 3 rare+ items.
- Biomass (currency) from buildings/elites: rerolls in run; after the run it
  banks into the **Lab** (meta upgrades: small permanent stat boosts, extra
  reroll, revive) — like 20MTD runes / HoT blessings.

## Feel targets

- Player speed ~9 u/s; enemies 3–7 u/s; camera shows ~40 u wide.
- Damage numbers small and white, crits bigger and yellow, capped count.
- Max ~300 enemies on screen late; director keeps pressure by count budget.
