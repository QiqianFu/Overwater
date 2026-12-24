import { rng } from '../spike/geometry';
import type { AssetMeta, Detail, PoolSpec, V3 } from './kit';
import { rosette } from './planting/rosette';
import { build as buildBeach } from './beach_villa';

export const meta: AssetMeta = { footprint: [11.5, 18], height: 6.05, overwater: false };
// Deck y = 0.35. The three treads fill the 1.48 m wide bay inside the 19 cm coping.
export const pools: PoolSpec[] = [{
  outline: [[-2.76, 8.8], [1.44, 8.8], [1.44, 2.84], [-0.04, 2.84], [-0.04, 3.74], [-2.76, 3.74]],
  level: 0.569, depth: 1.2, tile: 0x4a86c0, floor: 0x437fbc, pale: 0x9cc7dc,
  steps: [{ edge: 2, from: 0, to: 1, count: 3, run: 0.3 }],
}];

const teak = 0x995e3d, ivory = 0xefe7d9;

export function build(detail: Detail) {
  return buildBeach(detail, k => {
    // Only the top faces need individual boards. The solid below closes the seams.
    function deck(cx: number, w: number, back: number, front: number) {
      const length = front - back, x = cx - w / 2;
      if (detail) {
        const h = k.near ? .344 : .35;
        k.box([w, h, length], [cx, h / 2, back + length / 2], 'wood', k.near ? 0x58352a : 0x966141);
        if (!k.near) return;
      }
      const rows = k.near ? Math.ceil(length / .154) : 1, gap = k.near ? .0016 : 0;
      for (let i = 0; i < rows; i++) {
        const z = back + i * length / rows + gap, end = z + length / rows - gap * 2;
        const board = (a: number, b: number) => k.face([[a, .35, end], [b, .35, end], [b, .35, z], [a, .35, z]], 'wood', k.stain(0x976546, 13));
        if (k.near && w > 4.6) {
          const joint = cx + (i % 3 - 1) * .69;
          board(x, joint - gap); board(joint + gap, x + w);
        } else board(x, x + w);
      }
    }
    k.roof(10.6, -7.43, 2.07, meta.height);
    k.room(-2.3, 4.8, -6.6, .94, 3.76, true, -.04);
    k.room(2.4, 4.6, -6.47, -.88, 3.6, true);
    k.court(2.41, 4.54, -9, -6.47);
    k.entry(-1.45, -6.6);
    deck(-2.3, 4.76, -8.61, -6.58);
    if (detail) k.box([2.2, .175, .41], [-1.45, .0875, -8.795], 'stone', 0xcebeaa);

    // Keep the right half of the veranda deep enough for two folding beds.
    deck(2.44, 4.68, -1.08, .76);
    deck(0, 9.56, .76, 2.66);
    deck(-2.5, 4.56, 2.66, 3.56);
    deck(-3.86, 1.84, 3.56, 8.61);
    deck(3.2, 3.16, 2.66, 8.61);
    k.pool(-.66, 4.58, 3.55, 8.99, .9);
    if (detail) k.box([3.15, .175, .41], [3.205, .0875, 8.795], 'stone', 0xcebeaa);
    k.loungers(2.62, -.04);
    k.settee(-3.02, 1.58);
    k.post(.08, 1.64, true);
    for (const s of [-1, 1]) {
      k.post(4.45 * s, 1.64, true);
      if (k.near) k.screen(5.68 * s, -3, 8.91, 2.32, .025, 0x825138);
      else {
        const x = 5.68 * s;
        const wall: V3[] = [[x, .02, -3], [x, 2.35, -3], [x, 2.35, 8.91], [x, .02, 8.91]];
        k.face(wall, 'wood', 0x825138).face(wall.reverse(), 'wood', 0x825138);
      }
      if (!detail) continue;
      k.box([.84, .68, 9.44], [s * 5.2, .34, 3.94], 'stone', 0xb5aea2);
    }
    if (!detail) {
      k.face([[-4.58, .35, 4.82], [-4.58, 2.87, 4.82], [-4.58, 2.87, 6.44], [-4.58, .35, 6.44]], 'plaster', ivory);
      return;
    }
    k.box([.16, 2.54, 1.62], [-4.58, 1.59, 5.63], 'plaster', ivory);
    k.box([.81, .11, 1.65], [-4.26, 2.82, 5.63], 'plaster', ivory);
    k.box([9.51, .13, .19], [0, 2.865, 1.64], 'wood', 0x603c2e);
    for (const x of [-4.45, -.17]) k.lamp(x, 1.04);
    for (const x of [.35, 4.45]) k.lamp(x, -.78);

    // Rain shower and slatted drain.
    k.box([1.27, .065, 1.66], [-4.03, .378, 5.63], 'stone', 0xc6b9a2);
    k.cylinder(.18, .18, .05, [-4.13, 2.68, 5.63], 'metal', 0x888987);
    k.lamp(-4.435, 5, 2.24);
    if (k.near) {
      k.cylinder(.023, .023, 1.52, [-4.42, 1.16, 5.63], 'metal', 0x9e9a8e);
      k.box([.35, .047, .045], [-4.28, 2.67, 5.63], 'metal', 0x9e9a8e);
      for (const s of [-1, 1]) k.box([.136, .083, .083], [-4.45, 1.25, 5.63 + s * .15], 'metal', 0x696660);
      for (let i = -5; i <= 5; i++) k.box([.98, .035, .109], [-3.94, .421, 5.63 + i * .124], 'wood', k.stain(teak));
      // A ceiling lantern washes the sofa and the left end of the deck.
      k.box([.25, .105, .23], [-3.12, 2.87, 1.49], 'wood', 0x58352a);
      k.box([.185, .055, .185], [-3.12, 2.799, 1.49], 'lamp', 0xffcb88);
      // A shaded, shuttered window on the porch.
      k.box([1.24, 1.45, .065], [-3.44, 1.78, -6.62], 'glass', 0x244549);
      for (const s of [-1, 1]) {
        k.box([1.39, .095, .156], [-3.44, 1.78 + s * .72, -6.66], 'wood', teak);
        k.box([.084, 1.41, .118], [-3.44 + s * .63, 1.78, -6.665], 'wood', teak);
      }
      for (let i = -5; i <= 5; i++) k.box([1.19, .069, .085], [-3.44, 1.78 + i * .118, -6.69], 'wood', k.stain(0x784329));
    }

    const random = rng(200);
    for (const s of [-1, 1]) {
      if (!k.near) {
        k.box([.71, .61, 9.28], [s * 5.2, .97, 3.94], 'foliage', 0x647f42);
        continue;
      }
      k.box([.88, .067, 9.47], [s * 5.2, .705, 3.94], 'wood', teak);
      k.box([.73, .028, 9.32], [s * 5.2, .738, 3.94], 'stone', 0x665040);
      k.box([.074, 1.42, 2.52], [s * 4.71, 1.82, -4.08], 'glass', 0x244549);
      for (const t of [-1, 1]) {
        k.box([.123, .09, 2.68], [s * 4.74, 1.82 + t * .71, -4.08], 'wood', teak);
        k.box([.119, 1.42, .09], [s * 4.74, 1.82, -4.08 + t * 1.26], 'wood', teak);
      }
      for (let i = 0; i < 11; i++) {
        const x = s * (5.04 + .11 * random()), z = -.37 + i * .84 + .12 * random();
        rosette(k, random, [x, .74, z], 6, .73 + .29 * random());
      }
    }
  });
}
