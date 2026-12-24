import type { Placed } from '../../world/assets';
import type { Rect } from '../../world/geo';
import type { CollisionWorld } from '../../world/physics';
import type { Roads } from './network';
import type { Surroundings } from './vehicle';

const CELL = 8, key = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
class Grid<T> {
  private cells = new Map<number, T[]>();
  add(x: number, z: number, r: number, item: T) { for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const k = i * 4096 + j, c = this.cells.get(k); if (c) c.push(item); else this.cells.set(k, [item]); } }
  at(x: number, z: number): readonly T[] { return this.cells.get(key(x, z)) ?? []; }
}

/** What a buggy meets besides the solid world: low furniture, other buggies, people and leaves. `cars` and `people` stay live. */
export function surroundings(roads: Roads, physics: CollisionWorld, placed: Placed[], bushes: { x: number; z: number; r: number }[], cars: Rect[], people: Rect[] = []): Surroundings {
  const low = new Grid<Rect>(), leaves = new Grid<{ x: number; z: number; r: number }>();
  for (const p of placed) if (p.prop && /sunbed|kayak|hammock/.test(p.asset.name)) low.add(p.rect.x, p.rect.z, Math.hypot(p.rect.w, p.rect.d) / 2 + 0.7, p.rect);
  // open halls have no wall that would stop a buggy at the door
  for (const p of placed) if (!p.prop && !p.asset.meta.overwater) { const r = { ...p.rect, w: p.rect.w - 1.8, d: p.rect.d - 1.8 }; if (r.w > 1 && r.d > 1) low.add(r.x, r.z, Math.hypot(r.w, r.d) / 2 + 0.7, r); }
  for (const b of bushes) leaves.add(b.x, b.z, b.r + 0.7, b);
  const list: Rect[] = [];
  return {
    roads, physics, bushes: (x, z) => leaves.at(x, z),
    blocks(x, z) { list.length = 0; for (const r of low.at(x, z)) list.push(r); for (const c of cars) if (Math.abs(c.x - x) + Math.abs(c.z - z) < 5) list.push(c); for (const c of people) if (Math.abs(c.x - x) + Math.abs(c.z - z) < 3) list.push(c); return list; },
  };
}

/** Pushes a point on foot out of the buggies. */
export function besideCars(p: { x: number; z: number }, cars: Rect[], radius = 0.3) {
  for (const r of cars) {
    const dx = p.x - r.x, dz = p.z - r.z; if (Math.abs(dx) + Math.abs(dz) > 4) continue;
    const s = Math.sin(r.angle), c = Math.cos(r.angle), u = dx * c - dz * s, v = dx * s + dz * c, a = r.w / 2 + radius - Math.abs(u), b = r.d / 2 + radius - Math.abs(v);
    if (a <= 0 || b <= 0) continue;
    const ou = a < b ? Math.sign(u || 1) * a : 0, ov = a < b ? 0 : Math.sign(v || 1) * b; p.x += ou * c + ov * s; p.z += -ou * s + ov * c;
  }
}
