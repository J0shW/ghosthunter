# Kaiju Survivors

You are the monster. The army is coming. Survive ten minutes.

An arena survival game for PICO-8, played on a phone. You only steer: attacks
fire on their own, so one thumb on the d-pad is enough. The point of this
game is feel: every hit, crash and pickup should land.

## The loop

- **Move** through an endless night city. The kaiju is heavy but responsive:
  it eases up to speed and slows to a crawl while crashing *through*
  buildings, which crumble as you push.
- **Wreck** buildings and units. Both drop glowing isotopes, which you pull in
  from a short range.
- **Topple** buildings: they fall away from whatever knocked them down (your
  body, claws, breath, a tank shell). A fallen building lies across the street,
  crushes ground units where it lands, and knocks over the next building it
  hits, so tall towers can set off dominoes.
- **Use cover**: standing buildings stop soldiers' bullets and tank shells
  (shells chip them). Gunship missiles fly over, so cover never makes you
  safe from the air.
- **Level up** from isotopes: the game pauses and offers three upgrades.
- **Roar** (🅾️ or ❎) every ten seconds: stuns and throws back everything
  nearby, and wipes out incoming fire. Your one panic button.
- **Survive** while the army escalates every two minutes:

| DEFCON | Time | Threat |
|---|---|---|
| 5 | 0:00 | soldiers |
| 4 | 2:00 | + tanks: slow, tough, telegraph a heavy shell |
| 3 | 4:00 | + gunships: circle you, fire missile pairs, fly over buildings |
| 2 | 6:00 | + jets: a flashing lane warns of a bombing run |
| 1 | 8:00 | everything, faster |

Each new DEFCON also sends a **boss**: a red giant of the unit the previous
DEFCON brought in, with a health bar, and a flashing marker at the screen edge
while it is off screen. Bosses can't be crushed underfoot, shrug off most
knockback, fire twice as often, and drop a big pile of isotopes plus a small
heal.

| Time | Boss |
|---|---|
| 2:00 | giant soldier |
| 4:00 | giant tank |
| 6:00 | giant gunship |
| 8:00 | bomber: circles wide and drops a line of bombs across you |

At 10:00 the army retreats and the city is yours.

## Upgrades (each to level 5)

| | Upgrade | What it does |
|---|---|---|
| Attack | Claw swipe | starting attack: slashes an arc toward the nearest foe |
| Attack | Stomp | expanding shockwave; hits ground units only |
| Attack | Fire breath | a beam that tracks foes; hits air units and buildings |
| Attack | Boulder toss | lobs rubble at a random foe; splash damage |
| Body | Thick hide | +5 max HP and heals |
| Body | Regenerate | slowly heal |
| Body | Long stride | move faster |
| Body | Appetite | pull isotopes from further away |
| Body | Rage | attacks come more often |
| Body | Growth | bigger body and bigger attacks; crush more underfoot |

## Feel checklist

- Hit-stop: a few frozen frames only on the roar, which you trigger. Never
  on hits, kills or collapses: losing control feels like a glitch.
- Trauma shake that decays: footsteps a nudge, collapses a jolt, roar a quake.
- Hit flash: foes flash white; the kaiju blinks while invulnerable.
- Knockback on every hit; tanks and gunships resist it.
- Soldiers underfoot are crushed with a pop.
- Buildings shake when hit, sink when they fall, leave rubble and dust.
- Camera leads in the direction you walk.
- Isotope pickups chain into a rising scale.
- Threats are telegraphed: tank barrels flash red, jet lanes flash first.

## Tech notes

- 60fps (`_update60`). The city is a grid of 32px blocks with 8px roads; each
  block's building comes from a hash of its position, so it is the same when
  you return. Far blocks are dropped from memory.
- PICO-8 numbers stop at 32767, so time is counted in seconds (`secs`), and
  long distances use an approximation (`dist`).
- Test hooks: GPIO pin 0 shows CPU and counts; pin 1 jumps the clock ahead by
  ten seconds per unit (the phone page leaves both at zero).
- Tokens are nearly full (about 15 of 8192 left): `tools/tokens.py kaiju`
  estimates a little high. Any new feature needs cuts first.

## Next ideas

- A final boss at 10:00: a giant mech instead of a quiet retreat.
- Evolutions: two maxed upgrades combine (e.g. stomp + growth = quake).
- More units: jeeps that ram, artillery from off-screen, a navy at the coast.
- Snacks in buildings (heal), and a score for destruction.
