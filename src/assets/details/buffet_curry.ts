import type { V3 } from '../kit';
import { size, Dish, steel, iron, brass } from './buffet/forms';

export const meta = size(650, 390, 238);

export function build() {
  const k = new Dish(621);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) k.beam([s * 235, 6, t * 161], [s * 200, 128, t * 133], 23, 31, 'metal', brass);
    k.box([481, 8, 56], [0, 4, 161 * s], 'metal', steel);
    k.box([42, 18, 135], [s * 300, 179, 0], 'metal', iron);
  }
  k.cylinder(69, 64, 59, [0, 0, 0], 'metal', iron);
  const rim = (w: number, d: number, y: number): V3[] => [
    [w - 32, y, d], [w, y, d - 32], [w, y, 32 - d], [w - 32, y, -d],
    [32 - w, y, -d], [-w, y, 32 - d], [-w, y, d - 32], [32 - w, y, d]];
  const rings = [rim(229, 151, 73), rim(275, 182, 169), rim(291, 195, 177),
    rim(289, 193, 187), rim(258, 164, 188), rim(253, 159, 162)];
  for (let j = 1; j < rings.length; j++) {
    const a = rings[j - 1], b = rings[j];
    a.forEach((p, i) => {
      const next = (i + 1) % a.length;
      k.face([p, a[next], b[next], b[i]], 'metal', [0, steel, 0x797a76, steel, 0xf5e9d5, 0x989996][j]);
    });
  }
  k.face([...rings[0]].reverse(), 'metal', steel);
  k.face(rings[5], 'glass', 0xcc5417);
  for (let i = 0; i < 12; i++) {
    const x = (i % 4 - 1.5) * 111 + k.random() * 36 - 18, z = (Math.floor(i / 4) - 1) * 95 + k.random() * 24 - 12;
    k.oval([x, 162, z], [61, 34 + k.random() * 14, 46], k.shade(i % 3 ? 0xc76a24 : 0xf6a735, 22), 5, 3, k.random() * 3);
    if (i % 3 === 1) k.leaf([x, 201, z], 54, 29, 6, i);
  }
  return k.finish();
}
