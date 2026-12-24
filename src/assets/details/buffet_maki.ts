import type { V3 } from '../kit';
import { size, Dish, tau } from './buffet/forms';

export const meta = size(400, 400, 87);

export function build() {
  const k = new Dish(118);
  k.platter(200, 200, 0x31474a);
  for (let i = 0; i < 9; i++) {
    const a = i * tau / 9, r = 122 + k.random() * 4;
    const p: V3 = [r * Math.cos(a), 13, r * Math.sin(a)];
    k.turn(p, [[38, 0], [39, 59]], 'paint', k.shade(0x1c2b21), 8);
    k.turn(p, [[39, 59], [18, 61]], 'paint', k.shade(0xfff6e3), 8);
    k.turn(p, [[18, 61], [0, 62]], 'paint', i % 3 ? 0xf5703d : 0x8dbc43, 8);
  }
  k.oval([0, 42, 0], [52, 29, 46], 0xa1bd49, 7, 3);
  return k.finish();
}
