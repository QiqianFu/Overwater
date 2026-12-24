import type { Heightfield } from '../heightfield';
import { SeaModel, lobes, waveHeight, type SurfField } from './model';

export { SeaModel } from './model';

/** A wave that has just reached the beach. `strength` is 0..1: 0.2 for the smallest, 1 for the largest of a set. */
export interface BreakEvent { position: [number, number, number]; strength: number; wave: number }
interface Watch { call: (e: BreakEvent) => void; x: number; z: number; scanned: [number, number] | null; spots: { x: number; z: number; wave: number }[] }

/**
 * The sea for everything on the CPU.
 *   height(x, z, t?)      metres above the mean sea level; a few sines and three grid lookups
 *   slope(x, z, t?)       [dy/dx, dy/dz]
 *   runupEdge(x, z, t?)   the edge of the water on the beach nearest to a place
 *   onBreak(call, at?)    `call` for every wave that reaches the beach within about 45 m of the listener (or of `at`)
 */
export class Sea extends SeaModel {
  private watches = new Set<Watch>(); private last = -1;
  constructor(field: Heightfield, surf: SurfField) { super(field, surf); }

  /** Returns a function that ends the subscription. Without `at` the place is the camera. */
  onBreak(call: (e: BreakEvent) => void, at?: { x: number; z: number }) {
    const w: Watch = { call, x: at?.x ?? NaN, z: at?.z ?? NaN, scanned: null, spots: [] };
    this.watches.add(w);
    return () => { this.watches.delete(w); };
  }

  /** Up to four places on the shoreline near x, z, at least 14 m apart, nearest first. */
  private shoreNear(x: number, z: number) {
    const f = this.field, found: { x: number; z: number; d: number }[] = [];
    for (let dz = -48; dz <= 48; dz += 4) for (let dx = -48; dx <= 48; dx += 4) {
      const px = x + dx, pz = z + dz, s = f.shoreAt(px, pz);
      if (Math.abs(s) > 3) continue;
      // step onto the shoreline along the gradient of the distance
      const gx = (f.shoreAt(px + 1, pz) - f.shoreAt(px - 1, pz)) / 2, gz = (f.shoreAt(px, pz + 1) - f.shoreAt(px, pz - 1)) / 2, g = Math.hypot(gx, gz) || 1;
      found.push({ x: px - (gx / g) * s, z: pz - (gz / g) * s, d: Math.hypot(dx, dz) });
    }
    found.sort((a, b) => a.d - b.d);
    const out: { x: number; z: number; wave: number }[] = [];
    for (const p of found) { if (out.length < 4 && out.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= 14)) out.push({ x: p.x, z: p.z, wave: Math.floor(this.phase(p.x, p.z)) }); }
    return out;
  }

  /** Once per frame, after `time` is set: reports the waves that have arrived since the last call. */
  listen(x: number, z: number) {
    const jumped = this.time < this.last || this.time - this.last > 1; this.last = this.time;
    if (!this.watches.size || this.strength <= 0) return;
    for (const w of this.watches) {
      const wx = Number.isNaN(w.x) ? x : w.x, wz = Number.isNaN(w.z) ? z : w.z;
      if (!w.scanned || Math.hypot(wx - w.scanned[0], wz - w.scanned[1]) > 6) { w.scanned = [wx, wz]; w.spots = this.shoreNear(wx, wz); continue; }
      for (const s of w.spots) {
        const n = Math.floor(this.phase(s.x, s.z));
        if (n !== s.wave && !jumped) w.call({ position: [s.x, 0, s.z], wave: n, strength: Math.max(0.1, Math.min(1, ((waveHeight(n) - 0.1) / 0.25) * 0.8 * lobes(n, s.x, s.z) + 0.2)) });
        s.wave = n;
      }
    }
  }
}
