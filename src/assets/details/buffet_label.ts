import { size, Dish, cream, brass, steel } from './buffet/forms';

export const meta = size(416, 110, 102);

export function build() {
  const k = new Dish();
  const x = -128;
  k.box([145, 13, 82], [x, 6.5, 5], 'wood', 0x583224);
  k.beam([x, 11, 22], [x, 93, -21], 160, 10, 'wood', 0x824d31);
  k.beam([x, 20, 24], [x, 89, -12], 147, 3, 'paint', cream);
  k.beam([x, 12, -32], [x, 74, -11], 14, 8, 'metal', brass);
  // Serving spoon in a little porcelain drip tray beside the menu card.
  k.turn([74, 0, 0], [[89, 0], [126, 22], [123, 26], [91, 10], [0, 10]], 'paint', cream, 14, 0.43);
  k.turn([14, 10, 0], [[11, 0], [42, 22], [42, 25], [12, 3], [0, 3]], 'metal', steel, 12, 0.76);
  k.beam([52, 32, 0], [202, 29, 0], 18, 6, 'metal', steel);
  return k.finish();
}
