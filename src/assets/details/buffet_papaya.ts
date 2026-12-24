import type { V3 } from '../kit';
import { size, Dish } from './buffet/forms';

export const meta = size(480, 368, 112);

export function build() {
  const k = new Dish(870);
  k.platter(240, 184);
  for (const s of [-1, 1]) {
    const p: V3 = [0, 13, s * 77];
    k.turn(p, [[89, 0], [151, 36], [168, 78]], 'paint', 0xa7ad30, 11, 0.44);
    k.turn(p, [[168, 78], [155, 80]], 'paint', 0xffd251, 11, 0.44);
    k.turn(p, [[155, 80], [88, 79], [74, 60]], 'paint', k.shade(0xff7f27), 11, 0.44);
    k.turn(p, [[74, 60], [0, 67]], 'paint', 0x633311, 11, 0.44);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = 20 * Math.sqrt(i);
      k.oval([r * Math.cos(a), 89, s * 77 + r * Math.sin(a) * 0.43], [14, 13, 13], k.shade(0x391e11), 5, 2, a, 'glass');
    }
  }
  return k.finish();
}
