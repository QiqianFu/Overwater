// Two sandy cuts through the shallow reef flat. Made before the slope, water and collision grids.
import { lineDistance, smooth, lerp } from '../../world/geo';
import type { P2 } from '../../world/layout';

const cuts: P2[][] = [
  [[228, 55], [225, 74], [214, 84], [205, 88]],
  [[-226, 144], [-212, 145], [-198, 155], [-185, 166], [-182, 181], [-181, 189]],
];

export function channel(x: number, z: number, shore: number) {
  // Leave room for the full span and the tail during the feeding turn.
  if (x > -565 && x < -517 && z > 175 && z < 218) {
    const deck = -.663 * (x + 529.46) + .749 * (z - 181.27);
    const depth = 10.9 * smooth(19, 7, Math.hypot(x + 538, z - 198));
    return Math.min(depth, 2.61 + 8.29 * smooth(9, 15, deck));
  }
  const i = x > 190 && x < 251 && z > 39 && z < 104 ? 0 :
    x > -249 && x < -165 && z > 128 && z < 205 ? 1 : -1;
  if (i < 0) return 0;
  const d = lineDistance(cuts[i], x, z);
  const dx = x - (i ? -226 : 228), dz = z - (i ? 144.35 : 55);
  const bay = smooth(22, 15, Math.hypot(dx, dz - 8)) * (3.45 + 6 * smooth(16, 6, Math.hypot(dx * .81, dz - 16 + 1.5 * Math.sin(dx * .38))));
  const shelf = i ? 2.58 + 8 * smooth(139, 147, z) : 12;
  const course = smooth(15, 5.5, d) * smooth(2, 10, -shore) * lerp(i ? 3.35 : 2.6, 4.9, i ? smooth(146, 177, z) : smooth(59, 79, z));
  return Math.min(shelf, Math.max(bay * smooth(2, 8, -shore), course));
}
