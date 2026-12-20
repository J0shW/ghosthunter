// Tiny event bus. Event names used across the game (keep this list current):
//
//  'enemyHit'      (enemy, amount, info)   an enemy took damage
//  'enemyKilled'   (enemy, info)           an enemy died (bosses too)
//  'bossSpawned'   (enemy)                 a mini boss or the final boss arrived
//  'bossKilled'    (enemy)
//  'playerHit'     (amount, source)        the player took damage (after armor)
//  'playerHeal'    (amount)
//  'playerDied'    ()
//  'buildingHit'   (building, amount)
//  'buildingDown'  (building, dir)         a building toppled; dir = {x,z} fall direction
//  'xpGained'      (amount)
//  'levelUp'       (level)
//  'pickup'        (pickup)                gem/heal/magnet/chest collected
//  'chestOpened'   (chest)
//  'weaponAdded'   (weaponId, level)
//  'itemAdded'     (itemId, count)
//  'special'       ()                      player used their special ability
//  'runStart'      ()
//  'runEnd'        (won)
//  'waveEvent'     (name)                  director announcements ("DEFCON 3", etc)
//  'chestDropped'  (pickup)                a supply crate appeared (boss/elite drop)
//  'landmarkDown'    (lm)                    a landmark was destroyed
//  'landmarkSpotted' (lm)                    player first came within 45 m of a landmark
//  'landmarkBuff'    (kind, secs)            'power' | 'blessing' buff granted
//  'broadcastCut'    (lm)                    the KTV tower fell
//  'playerWater'     (inWater)               player entered / left water
//  'musicChange'     (track)                 the run radio switched ('run' | 'night')
//  'evolutionReady'  (weaponId, intoId)      weapon maxed + catalyst owned; a crate is on its way
//  'labBought'     (id, level)             meta upgrade bought in the Lab

export class Events {
  constructor() { this.map = new Map(); }
  on(name, fn) {
    if (!this.map.has(name)) this.map.set(name, []);
    this.map.get(name).push(fn);
    return () => this.off(name, fn);
  }
  off(name, fn) {
    const l = this.map.get(name);
    if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }
  }
  emit(name, ...args) {
    const l = this.map.get(name);
    if (l) for (const fn of l.slice()) fn(...args);
  }
  clear() { this.map.clear(); }
}
