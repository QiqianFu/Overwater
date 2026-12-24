import { rng } from '../spike/geometry';
import type { AssetMeta, Detail, PoolSpec, V3 } from './kit';
import { build as buildBeach } from './beach_villa';

export const meta: AssetMeta = { footprint: [18, 20], height: 6.32, overwater: false };
/** The private pool: blue mosaic, with a stair bay that projects towards the house on the right. */
export const pools: PoolSpec[] = [{
  outline: [[-4.418, 9.8], [1.982, 9.8], [1.982, 2.89], [0.502, 2.89], [0.502, 3.8], [-4.418, 3.8]], level: 0.569, depth: 1.2, tile: 0x4a86c0, floor: 0x437fbc, pale: 0x9cc7dc,
  steps: [{ edge: 2, from: 0, to: 1, count: 3, run: 0.3 }],
}];
// Living room, bedroom, sun deck and entry porch y = 0.35. Steps y = 0.175.
// Pool coping y = 0.64, water y = 0.569 including the projecting stair bay.

const ivory = 0xefe7d9, teak = 0x996341, fence = 0x825138;

export function build(detail: Detail) {
  return buildBeach(detail, k => {
    // Villa 200 has a projecting living room and a deeper bedroom terrace.
    k.roof(15.81, -8.03, 2.06, meta.height);
    k.room(-3.394, 7.47, -7.35, 1.13, 4.48, true, -0.28);
    k.room(3.735, 6.76, -7.22, -0.918, 4.105, true);
    k.deck(0, 14.84, 0.935, 9.61);
    k.deck(3.893, 7.04, -1.095, 0.932);
    k.pool(-1.218, 6.78, 3.61, 9.99, 0.91);
    k.box([4.88, 0.17, 0.395], [4.848, 0.09, 9.8025], 'stone', 0xcebeaa);
    k.court(3.753, 6.713, -10, -7.22);
    k.entry(-2.018, -7.35);
    k.deck(-3.373, 7.2, -9.61, -7.315);
    k.box([2.147, 0.169, 0.403], [-2.024, 0.0905, -9.7985], 'stone', 0xcdbda8);
    for (const s of [-1, 1]) {
      k.screen(s * 8.923, -3.375, 9.858, 2.342, 0.026, fence);
      k.post(s * 6.884, 1.781, true);
      k.lamp(s * 6.17, s < 0 ? 1.232 : -0.812);
    }
    k.post(0.162, 1.781, true);
    k.loungers(4.694, -0.4);
    k.settee(-5.05, 1.756);
    if (!detail) {
      for (const s of [-1, 1])
        k.box([1.369, 0.87, 10.165], [s * 8.117, 0.435, 3.993], 'foliage', 0x788454);
      k.box([0.159, 2.54, 1.707], [-6.921, 1.592, 6.088], 'plaster', ivory);
      k.box([0.797, 0.113, 1.713], [-6.595, 2.826, 6.088], 'plaster', ivory);
      return;
    }
    k.box([14.535, 0.131, 0.189], [0, 2.865, 1.781], 'wood', 0x603c2e);
    k.box([0.067, 2.943, 6.23], [0.347, 1.53, -4.137], 'plaster', ivory);
    k.lamp(-0.917, 1.227);
    k.lamp(1.243, -0.815);
    const random = rng(200);
    for (const s of [-1, 1]) {
      // Raised limestone beds separate the deck from the hardwood screens.
      k.box([1.369, 0.736, 10.165], [s * 8.117, 0.368, 3.993], 'stone', 0xb5aea2);
      k.box([1.398, 0.067, 10.213], [s * 8.117, 0.758, 3.993], 'wood', teak);
      k.box([1.129, 0.028, 9.936], [s * 8.117, 0.793, 3.993], 'stone', 0x665040);
      // Fans of broad, folded leaves. The central vein rises above the blade.
      const plants = k.near ? 12 : 8;
      for (let i = 0; i < plants; i++) {
        const x = s * (8.1 + random() * 0.21 - 0.1), z = -0.97 + (i + 0.5) * 9.93 / plants;
        for (let j = 0; j < (k.near ? 7 : 3); j++) {
          const angle = i * 0.73 + j * 2.4, dx = Math.cos(angle), dz = Math.sin(angle);
          const h = 0.41 + random() * 0.5, length = 0.77 - 0.44 * h;
          const point = (t: number, y: number, w: number): V3 =>
            [x + dx * length * t - w * dz, 0.78 + y * h, z + dz * length * t + w * dx];
          const base = point(0, 0, 0), tip = point(1, 1, 0), ridge = point(0.51, 0.8, 0);
          const l = point(0.53, 0.68, 0.116), r = point(0.53, 0.68, -0.116);
          const color = k.stain(j % 2 ? 0x577841 : 0x81944c, 14);
          k.face([base, l, ridge], 'foliage', color);
          k.face([l, tip, ridge], 'foliage', color);
          k.face([tip, r, ridge], 'foliage', color);
          k.face([r, base, ridge], 'foliage', color);
          k.face([base, r, tip, l], 'foliage', 0x415c36);
        }
      }
      for (const j of [-1, 1]) {
        const z = -4.302 + j * 1.333;
        k.box([0.077, 1.717, 1.986], [s * 7.132, 1.745, z], 'glass', j < 0 ? 0x244549 : 0xbfc5b8);
        k.box([0.042, 1.689, 1.94], [s * 7.033, 1.745, z], 'fabric', ivory);
        for (const a of [-1, 1]) {
          k.box([0.116, 0.087, 2.122], [s * 7.166, 1.745 + a * 0.853, z], 'wood', teak);
          k.box([0.119, 1.732, 0.087], [s * 7.159, 1.745, z + a * 1.005], 'wood', teak);
        }
        k.box([0.123, 1.712, 0.065], [s * 7.168, 1.745, z], 'wood', teak);
      }
    }
    // Rain shower off the left side of the sand-facing steps.
    k.box([0.159, 2.54, 1.707], [-6.921, 1.592, 6.088], 'plaster', ivory);
    k.box([0.797, 0.113, 1.713], [-6.595, 2.826, 6.088], 'plaster', ivory);
    k.cylinder(0.183, 0.183, 0.053, [-6.494, 2.724, 6.088], 'metal', 0x888987);
    k.box([1.261, 0.071, 1.794], [-6.348, 0.375, 6.088], 'stone', 0xc6b9a2);
    k.lamp(-6.843, 5.36, 2.237);
    if (!k.near) return;
    k.cylinder(0.021, 0.021, 1.477, [-6.794, 1.181, 6.088], 'metal', 0x9e9a8e);
    k.box([0.34, 0.045, 0.041], [-6.646, 2.648, 6.088], 'metal', 0x9e9a8e);
    k.cylinder(0.026, 0.026, 0.085, [-6.494, 2.647, 6.088], 'metal', 0x9e9a8e);
    for (const s of [-1, 1]) {
      k.box([0.132, 0.083, 0.083], [-6.793, 1.25, 6.088 + s * 0.151], 'metal', 0x696660);
      for (let course = 0; course < 4; course++) {
        const n = course % 2 ? 17 : 14;
        for (let i = 0; i < n; i++) {
          const z = -1.077 + 10.14 * (i + 0.5) / n, x = s * 7.425, y = 0.043 + course * 0.169;
          const a = z - s * (5.07 / n - 0.006), b = 2 * z - a;
          k.face([[x, y, a], [x, y, b], [x, y + 0.16, b], [x, y + 0.16, a]], 'stone', k.stain(0xb4afa2, 21));
        }
      }
    }
  });
}
