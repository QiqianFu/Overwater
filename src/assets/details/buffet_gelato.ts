import type { V3 } from '../kit';
import { size, Dish, steel, iron } from './buffet/forms';

export const meta = size(1270, 764, 798);

export function build() {
  const k = new Dish(88);
  k.box([1260, 244, 741], [0, 122, 0], 'metal', steel);
  k.box([1235, 16, 714], [0, 252, 0], 'metal', iron);
  k.box([1262, 114, 35], [0, 102, 364], 'paint', 0x64aaa8);
  for (const s of [-1, 1]) {
    const x = s * 616;
    k.box([38, 517, 52], [x, 501.5, -326], 'metal', steel);
    const arch: V3[] = [[x, 760, -326], [x, 760, -6], [x, 699, 183], [x, 560, 328], [x, 244, 348]];
    for (let i = 1; i < arch.length; i++) k.beam(arch[i - 1], arch[i], 34 + i * 0.4, 48, 'metal', steel);
  }
  k.box([1202, 18, 354], [0, 749, -157], 'glass', 0xb2d1cf);
  k.box([1205, 24, 55], [0, 728, 0], 'lamp', 0xfff3d9);
  k.box([1268, 32, 22], [0, 557, 352], 'metal', steel);
  // Spatula ridges across each tub, with the steel rims left clear.
  for (const [i, c] of [0x643723, 0xffeeb6, 0xef9294, 0x98c275, 0xfeaf32, 0xfcebd9, 0xa982bc, 0xb07a58].entries()) {
    const x = (i % 4 - 1.5) * 288, z = i < 4 ? -143 : 152;
    k.box([273, 56, 279], [x, 288, z], 'metal', steel);
    const ridges = [0, 43, 65, 39, 55, 28, 0].map((h, j): V3[] => [
      [x - 123, 316, z + (j - 3) * 41], [x + 17 * Math.sin(i + j), 316 + h * (0.8 + k.random() * 0.6), z + (j - 3) * 41],
      [x + 123, 316, z + (j - 3) * 41]]);
    for (let j = 0; j < 6; j++) for (let u = 0; u < 2; u++) {
      const a = ridges[j], b = ridges[j + 1];
      const quad = [a[u], b[u], b[u + 1], a[u + 1]];
      if ((j === 0 && u === 1) || (j === 5 && u === 0)) quad.push(quad.shift()!);
      k.face(quad, 'paint', k.shade(c, 6));
    }
  }
  return k.finish();
}
