import * as THREE from 'three/webgpu';
import type { Placed } from './assets';
import { kelvin } from './daylight';
import type { Heightfield } from './heightfield';
import type { Emitter, Lamp } from './lamps';
import type { CollisionWorld } from './physics';
import type { Pool } from './pools';

/** Houses on stilts with lamps below the deck that shine into the sea. */
const OVER_SEA = /^(water_villa|sunset_suite|sea_lantern)/;
/** Restaurants and bars on the beach whose palms are lit from below. */
const DINING = /^(main_hall|daybreak_bar|beach_bar|west_pool_bar|lobby_lounge)/;

/**
 * Lamps that no model carries: the lights in the walls of pools, the lamps below the houses on stilts, and the spots in
 * the sand that light the palms around the restaurants. All of them only exist as light, with a small glow where a
 * fixture would be seen.
 */
export function nightLights(placed: Placed[], pools: Pool[], field: Heightfield, physics: CollisionWorld, trunks: { x: number; z: number; r: number; top: number }[]) {
  const lamps: Lamp[] = [], glows: Emitter[] = [], p = new THREE.Vector3(), q = new THREE.Vector3();
  /** No wall within `r` metres of a point a metre above the ground: a spot must not paint its cone on one. */
  const free = (x: number, y: number, z: number, r: number) => { p.set(x, y + 1, z); for (let i = 0; i < 8; i++) if (physics.reach(p, q.set(x + Math.cos(i * 0.785) * r, y + 1, z + Math.sin(i * 0.785) * r)) < r) return false; return true; };
  // pools: one every few metres along the edge, just above the water
  for (const pool of pools) {
    const n = pool.ring.length, cx = pool.ring.reduce((s, q) => s + q[0] / n, 0), cz = pool.ring.reduce((s, q) => s + q[1] / n, 0);
    let owed = 0;
    pool.ring.forEach(([x, z], i) => {
      const [u, v] = pool.ring[(i + 1) % n], length = Math.hypot(u - x, v - z);
      for (owed += length; owed > 5; owed -= 5) { const k = 1 - (owed - 5) / length, ax = x + (u - x) * k, az = z + (v - z) * k, d = Math.hypot(cx - ax, cz - az) || 1, inset = Math.min(1.2, d * 0.5); lamps.push({ at: new THREE.Vector3(ax + ((cx - ax) / d) * inset, pool.level + 0.35, az + ((cz - az) / d) * inset), color: new THREE.Color(0.42, 0.86, 1), power: 2.2, range: 7, deck: -999, kind: 2 }); }
    });
  }
  // below the decks: a floodlight or two under each house, half a metre above the sea
  // nearly white, a little green: the water does the rest
  // under the restaurant nearly white, a little green; under the villas warm lamps. The water does the rest.
  const flood = new THREE.Color(0.8, 1, 0.86), warm = new THREE.Color(1, 0.84, 0.56);
  for (const e of placed) {
    if (!OVER_SEA.test(e.asset.name) || field.at(e.matrix.elements[12], e.matrix.elements[14]) > -0.3) continue;
    const g = e.asset.levels[0]; g.computeBoundingBox(); const box = g.boundingBox!, w = box.max.x - box.min.x, d = box.max.z - box.min.z, long = w > d, nu = Math.max(1, Math.round((long ? w : d) / 13)), nv = Math.max(1, Math.round((long ? d : w) / 16));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = ((i + 0.5) / nu - 0.5) * (long ? w : d) * 0.8, b = ((j + 0.5) / nv - 0.5) * (long ? d : w) * 0.8;
      p.set((box.min.x + box.max.x) / 2 + (long ? a : b), 0, (box.min.z + box.max.z) / 2 + (long ? b : a)).applyMatrix4(e.matrix);
      if (field.at(p.x, p.z) > -0.25) continue;
      lamps.push({ at: new THREE.Vector3(p.x, 1.2, p.z), color: (/^sea_lantern/.test(e.asset.name) ? flood : warm).clone(), power: /^sea_lantern/.test(e.asset.name) ? 55 : 40, range: 22, deck: -999, kind: 3 });
    }
  }
  // spots in the sand at the foot of the palms nearest to the tables
  const spot = kelvin(3300), taken = new Set<number>();
  for (const e of placed) {
    if (!DINING.test(e.asset.name)) continue;
    const x = e.matrix.elements[12], z = e.matrix.elements[14];
    const near = trunks.map((t, i) => ({ t, i, d: Math.hypot(t.x - x, t.z - z) })).filter((q) => q.t.top > 5.5 && q.d > 6 && q.d < 36 && !taken.has(q.i) && field.at(q.t.x, q.t.z) > 0.3 && free(q.t.x, field.at(q.t.x, q.t.z), q.t.z, 4.5)).sort((a, b) => a.d - b.d).slice(0, 9);
    for (const { t, i, d } of near) {
      taken.add(i);
      // on the side of the trunk that looks at the restaurant, so that the lit side of the crown is the one the guests see
      const ax = t.x + ((x - t.x) / d) * (t.r + 0.7), az = t.z + ((z - t.z) / d) * (t.r + 0.7), y = field.at(ax, az) + 0.12;
      lamps.push({ at: new THREE.Vector3(ax, y, az), color: spot.clone(), power: Math.min(220, 25 + t.top * t.top * 2.2), range: Math.min(16, t.top + 5), deck: -999, kind: 1 });
      glows.push({ at: new THREE.Vector3(ax, y + 0.05, az), size: 0.12, area: 0.02, color: spot.clone() });
    }
  }
  return { lamps, glows };
}
