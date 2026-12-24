import type { V3 } from '../kit';
import { size, Dish, cream, brass } from './buffet/forms';

export const meta = size(412, 298, 339);

export function build() {
  const k = new Dish(104);
  k.box([412, 19, 298], [0, 9.5, 0], 'wood', 0x663923);
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 129;
    const p: V3 = [x, 19, -68];
    const tint = [0x7f7319, 0x592619, 0xa83418][i];
    k.turn(p, [[43, 0], [45, 41]], 'glass', tint, 8);
    k.turn(p, [[45, 41], [46, 129]], 'paint', 0xefdcb1, 8);
    k.turn(p, [[46, 129], [46, 176], [17, 223], [15, 277]], 'glass', tint, 8);
    k.turn(p, [[15, 277], [21, 308], [0, 310]], 'metal', brass, 8);
    k.turn([x, 19, 68], [[34, 0], [61, 58], [55, 59], [53, 50]], 'paint', cream, 8);
    k.turn([x, 19, 68], [[53, 50], [0, 50]], 'glass', [0x8e3420, 0x40221a, 0xd9b341][i], 8);
  }
  return k.finish();
}
