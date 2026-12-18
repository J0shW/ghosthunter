# Kaiju Survivors 3D — architecture and ownership

Vite + Three.js (0.170), plain ES modules. `npm install`, `npx vite build`.
Read DESIGN.md first.

## Shared context

`src/core/game.js` exports `G`, the one shared object: `G.scene`, `G.camera`,
`G.cam` (rig: `shake(a)`, `punch(x,z,a)`, `zoomTarget`), `G.input`, `G.audio`,
`G.fx`, `G.city`, `G.player`, `G.enemies`, `G.shots`, `G.pickups`,
`G.arsenal`, `G.progression`, `G.director`, `G.ui`, `G.events`, `G.rng`,
`G.run` (per-run numbers), `G.save`, `G.state`.

Coordinates: XZ ground plane, Y up, 1 unit ≈ 1 m. +Z points toward the
camera (down the screen), +X right. Models face +X at yaw 0; use
`yawOf(dx,dz)` from core/math.js for rotation.y.

Loop (main.js): input → if state 'play': hitstop/timeScale → systems in
`UPDATE_ORDER` (player, arsenal, enemies, shots, pickups, city, director,
progression) → camera → fx (always) → ui (always) → render.
States: title, select, lab, play, levelup, chest, paused, over, win.
Anything that opens a choice sets `G.state` (game time stops) and the UI
shows it; choosing sets it back to 'play'.

## Contracts (do not change signatures without telling the lead)

- **Damage to enemies**: always `hitEnemy / hitCircle / hitLine` from
  core/combat.js (applies might, crit, lifesteal, knockback, statuses,
  building damage, damage stats). **Damage to player**: `hurtPlayer`.
- **Stats**: core/stats.js `STAT_DEFS`; content adds mods with
  `player.stats.stack(key, mods)` / `addSource`. Add a new stat only in
  STAT_DEFS (lead file — request it).
- **Enemies**: `registerEnemy(def)` in entities/enemies.js (see header).
  Instanced `parts` for common units; `build(e)` custom Object3D for bosses
  (clone materials per boss — hit flash edits emissive).
- **Projectiles**: `G.shots.fire({...})` (entities/shots.js header),
  `registerLook(name, parts)` for new looks.
- **Weapons**: `registerWeapon(def)` (systems/arsenal.js header).
- **Items**: `registerItem(def)` (content/items.js).
- **Characters**: `registerCharacter(def)` (content/characters.js).
- **Pickups**: `G.pickups.drop(kind, x, z, value)`, `dropXp(x,z,n)`.
- **Events**: list in core/events.js. Prefer events to cross-module calls.
- **FX / city / audio / UI**: the interface comments at the top of each file.
  Callers must tolerate missing optional methods (`G.fx.ring?.(...)`).

## Ownership (one owner per file; ask the lead for changes elsewhere)

| Area | Files |
|---|---|
| lead | main.js, core/*, engine/*, entities/enemies.js, entities/shots.js, entities/pickups.js, systems/arsenal.js, index.html, vite.config.js, tools/* |
| characters | content/characters.js, entities/player.js, content/models/characters/*.js, content/signature.js (signature weapons registered with registerWeapon) |
| enemies & bosses | content/enemies.js, content/bosses.js, systems/director.js, content/models/units/*.js |
| weapons & items | content/weapons.js, content/items.js, systems/progression.js, content/lab.js |
| city & fx | world/*.js, fx/*.js |
| ui & audio | ui/*, audio/* |

## Testing

- Build to your own folder so parallel builds don't collide:
  `npx vite build --outDir /tmp/<you>/dist`
- Headless play with screenshots and console errors:
  `NODE_PATH=$(npm root -g) node tools/play.mjs /tmp/<you>/dist /tmp/<you>/shot 20 rex 1`
  (args: dist dir, screenshot prefix, seconds, character id, time multiplier).
  Look at the PNGs with your image reader.
- `window.__G` is the game context and `window.__startRun(id)` starts a run;
  `__G.debug.fast = 4` fast-forwards. Use `page.evaluate` for targeted tests
  (spawn a boss, give a weapon, jump `G.run.time`).
- Chromium here renders WebGL in software, so fps is not representative;
  judge cost by draw calls (`G.renderer.info.render.calls`) and counts.
