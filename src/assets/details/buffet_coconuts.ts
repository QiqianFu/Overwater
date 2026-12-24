import type { V3 } from '../kit';
import { size, Dish, cream } from './buffet/forms';

export const meta = size(472, 344, 343);

export function build() {
  const k = new Dish(59);
  k.platter(236, 172, 0x44352a);
  for (const s of [-1, 1]) {
    const p: V3 = [s * 106, 13, s * 21];
    k.turn(p, [[53, 0], [91, 48], [99, 107], [83, 159]], 'paint', k.shade(0x97ad39, 24));
    k.turn(p, [[83, 159], [48, 191], [21, 191]], 'paint', 0xf8e7bf);
    k.turn(p, [[21, 191], [17, 180], [0, 180]], 'paint', 0x653b18, 8);
    k.beam([s * 106, 194, s * 21], [s * 136, 336, s * 25], 9, 9, 'paint', cream);
    for (let i = 0; i < 3; i++) k.leaf([s * 112, 202, s * 21], 48, 29, 27, i * 2, 0x559d32);
  }
  return k.finish();
}
