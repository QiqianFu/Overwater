import { Kit, type Detail, type V3 } from '../kit';
import { concrete, rail, render } from './fittings';

// Slab at .18, gallery at 3.24. Keep the foot of the stair clear of the service lane.
export function gallery(k: Kit, detail: Detail, half: number, end: number, bays: number) {
  const near = detail === 2, outer = end - 1.34, post = outer - .11;
  const sign = bays === 4 ? -1 : 1, start = half - (bays === 4 ? 5.04 : 5.31), landing = sign * (start - .66);
  k.box([2 * half, .185, 1.56], [0, 3.1475, outer - .78], 'stone', concrete);
  k.box([1.32, .185, 1.32], [landing, 3.1475, outer + .66], 'stone', concrete);
  const step = (i: number, z: number, lift: number): V3 => [sign * (start + i * .295), 3.24 - .18 * i + lift, z];
  if (near) {
    for (let i = 1; i <= 17; i++)
      k.box([.29, .095, 1.23], step(i - .5, outer + .66, -.1375), 'stone', concrete);
    for (const z of [outer + .09, end - .11])
      k.beam(step(-.12, z, -.19), step(16.69, z, -.19), .094, .185, 'metal', rail);
  } else k.beam(step(0, outer + .66, -.11), step(17, outer + .66, -.11), 1.21, .18, 'stone', concrete);

  if (detail) k.box([half * 2, .22, .22], [0, 6.266, post], 'plaster', render);
  for (let i = 0; i <= bays; i++) {
    const x = (half - .12) * (2 * i / bays - 1);
    if (!detail && i && i < bays) continue;
    if (Math.abs(x - landing) < .66) continue;
    k.box([.175, 6.21, .175], [x, 3.265, post], 'plaster', render);
    if (near) {
      k.box([.245, .43, .245], [x, .38, post], 'stone', concrete);
      k.box([.23, .17, 1.47], [x, 2.98, outer - .78], 'stone', concrete);
    }
  }
  for (const [l, r] of [[-half + .09, landing - .63], [landing + .63, half - .09]]) {
    if (r <= l) continue;
    if (!detail) {
      k.face([[l, 4, post], [r, 4, post], [r, 4.25, post], [l, 4.25, post]], 'metal', rail);
      continue;
    }
    for (const y of near ? [3.44, 3.7, 3.97, 4.24] : [3.7, 4.24])
      k.box([r - l, y === 4.24 ? .076 : .04, .064], [(l + r) / 2, y, outer - .045], 'metal', rail);
    const n = Math.ceil((r - l) / (near ? 1.25 : 3.9));
    for (let j = 0; j <= n; j++) k.box([.05, 1, .05], [l + (r - l) * j / n, 3.73, outer - .045], 'metal', rail);
  }
  if (!detail) return;
  for (const z of [outer + .09, end - .11]) {
    for (const h of near ? [.31, .61, .94] : [.94])
      k.beam(step(0, z, h), step(16.72, z, h), .058, .057, 'metal', rail);
    for (const i of near ? [0, 4, 8, 12, 16.65] : [0, 16.65])
      k.box([.052, 1.16, .052], step(i, z, .38), 'metal', rail);
  }
  const corner = landing - sign * .62;
  k.box([.16, 3.08, .16], [corner, 1.54, end - .11], 'stone', concrete);
  k.box([.06, 1, .06], [corner, 3.735, end - .11], 'metal', rail);
  for (const y of near ? [3.44, 3.7, 3.97, 4.24] : [4.24]) {
    k.box([1.3, .053, .06], [landing, y, end - .11], 'metal', rail);
    k.box([.055, .053, 1.29], [corner, y, outer + .59], 'metal', rail);
    for (const x of [half - .09, -half + .09]) k.box([.055, .053, 1.46], [x, y, outer - .76], 'metal', rail);
  }
  if (near && bays > 2) {
    // Towels folded over the top rail.
    for (const [x, color, drop] of [[-half + 1.54, 0x638f9b, .64], [-half + 2.27, 0xd9ba92, .46], [half - 2.54, 0xb5674a, .57]]) {
      k.box([.6, .035, .15], [x, 4.293, outer - .045], 'fabric', color);
      k.box([.6, drop, .026], [x, 4.276 - drop / 2, outer + .021], 'fabric', color);
      k.box([.6, .042, .029], [x, 4.36 - drop, outer + .023], 'fabric', 0xe8dec9);
      k.box([.6, .32, .026], [x, 4.116, outer - .11], 'fabric', color);
    }
  }
}
