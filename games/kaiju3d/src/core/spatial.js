// Uniform grid spatial hash for fast "who is near here" queries.
// Enemies are re-inserted every frame by enemies.js (cheap: clear + insert).

export class SpatialHash {
  constructor(cell = 8) { this.cell = cell; this.map = new Map(); }
  key(i, j) { return (i + 32768) * 65536 + (j + 32768); }
  clear() { this.map.clear(); }
  insert(obj) {
    const k = this.key(Math.floor(obj.x / this.cell), Math.floor(obj.z / this.cell));
    let b = this.map.get(k);
    if (!b) { b = []; this.map.set(k, b); }
    b.push(obj);
  }
  // calls fn(obj) for objects whose cell overlaps the circle; fn may return true to stop
  query(x, z, r, fn) {
    const c = this.cell;
    const i0 = Math.floor((x - r) / c), i1 = Math.floor((x + r) / c);
    const j0 = Math.floor((z - r) / c), j1 = Math.floor((z + r) / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const b = this.map.get(this.key(i, j));
      if (!b) continue;
      for (let n = 0; n < b.length; n++) if (fn(b[n]) === true) return;
    }
  }
  // objects whose centre is within r (+ their own radius when withRadius)
  within(x, z, r, out = [], withRadius = true) {
    this.query(x, z, r + 6, (o) => {
      const rr = r + (withRadius ? (o.r || 0) : 0);
      const dx = o.x - x, dz = o.z - z;
      if (dx * dx + dz * dz <= rr * rr) out.push(o);
    });
    return out;
  }
  nearest(x, z, maxR, filter) {
    let best = null, bd = maxR * maxR;
    this.query(x, z, maxR, (o) => {
      if (filter && !filter(o)) return;
      const dx = o.x - x, dz = o.z - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = o; }
    });
    return best;
  }
}
