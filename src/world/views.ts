import * as THREE from 'three/webgpu';
import type { Placed } from './assets';
import { testVilla } from './walktest';

/** Fixed cameras for keys 1-9 and 0 and for the benchmark. `land` puts the visitor on the floor below that point. */
export interface View { eye: [number, number, number]; target: [number, number, number]; fov?: number; land?: boolean }

export function namedViews(placed: Placed[]): Record<string, View> {
  // the villa deck is found through the layout, so that it stays on the deck when a villa is moved
  const villa = testVilla(placed);
  const deck = (x: number, y: number, z: number): [number, number, number] => {
    if (!villa) return [-360 + x, y, 74 - z];
    const { x: ox, z: oz, angle } = villa.item, c = Math.cos(angle), s = Math.sin(angle);
    return [ox + x * c + z * s, y, oz - x * s + z * c];
  };
  const front = (villa?.asset.meta.footprint[1] ?? 12) / 2;
  /** A point in the local space of a building, found through the layout for the same reason. */
  const inside = (id: string, p: [number, number, number]): [number, number, number] => { const b = placed.find((q) => q.item.id === id); return b ? new THREE.Vector3(...p).applyMatrix4(b.matrix).toArray() : p; };
  return {
    // a long lens, about 900 m west of the ring
    aerial_west: { eye: [-1403.1, 112.2, 420.2], target: [-1019.4, 72.2, 314.5], fov: 7.68 },
    // the whole island from above, north up
    aerial_top: { eye: [-55.8, 1100, 2.9], target: [-55.8, 0, 2.8], fov: 39 },
    villa_ring: { eye: [-300, 7, 116], target: [-430, 2, 124] },
    jetty_walk: { eye: [-255, 3.2, 104], target: [-300, 2.2, 94.5], land: true },
    beach_north: { eye: [40, 2.8, 12], target: [120, 3, -26], land: true },
    grove: { eye: [236, 2.9, 16], target: [205, 2.5, 33], land: true },
    arrival_jetty: { eye: [195.4, 3.2, 66], target: [189, 5, 25], land: true },
    west_pool: { eye: [-80, 6, 30], target: [-46, 2.5, 66] },
    villa_deck: { eye: deck(-1.5, 3.35, front - 2.4), target: deck(14, 0.5, front + 30), land: true },
    // between two buffet islands of the west hall, and at the bar counter by the infinity pool
    buffet: { eye: inside('main_hall', [0.2, 1.8, -7.2]), target: inside('main_hall', [5, 0.75, -10.4]), land: true },
    // in the rooms that can be entered: the bedrooms towards the glass doors, and the corridor over its glass floor
    water_room: { eye: inside('wv_309', [4.3, 3.35, -2]), target: inside('wv_309', [2.4, 2.8, 4]), land: true },
    glass_floor: { eye: inside('wv_309', [0, 3.35, -4]), target: inside('wv_309', [0, 1.75, 0]), land: true },
    beach_room: { eye: inside('bv_130', [0.6, 2, -1.4]), target: inside('bv_130', [0, 1.6, 5]), land: true },
    west_pool_bar: { eye: inside('west_pool', [2.2, 3.2, -1.9]), target: inside('west_pool', [-0.6, 2.25, -6.1]), land: true },
    // a diver below the water villas, for the cost of the underwater picture; last, so that the number keys keep their views
    under_villas: { eye: deck(-9, -0.95, front + 7), target: deck(2, -0.8, -8) },
  };
}
