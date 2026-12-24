import type { V3 } from '../kit';
import { size, Dish, steel, iron } from './buffet/forms';

export const meta = size(650, 402, 652);

export function build() {
  const k = new Dish(733);
  k.box([650, 42, 402], [0, 21, 0], 'metal', steel);
  for (const s of [-1, 1]) {
    const x = s * 154, at: V3 = [x, 42, -37];
    k.box([233, 13, 124], [x, 48.5, 124], 'metal', iron);
    k.turn(at, [[91, 0], [62, 23], [46, 127], [127, 149], [126, 184]], 'metal', steel, 10);
    k.turn(at, [[126, 184], [126, 513]], 'glass', s === 1 ? 0xcd4824 : 0xffae18, 10);
    k.turn(at, [[126, 513], [126, 536]], 'glass', 0xd4dedf, 10);
    k.turn(at, [[126, 536], [134, 554], [31, 577], [21, 606], [0, 606]], 'metal', steel, 10);
    k.box([37, 35, 86], [x, 239, 129], 'metal', steel);
    k.box([26, 52, 28], [x, 206, 157], 'metal', iron);
    k.beam([x, 254, 141], [x, 311, 175], 21, 22, 'metal', iron);
  }
  return k.finish();
}
