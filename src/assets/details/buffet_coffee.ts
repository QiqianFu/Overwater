import { size, Dish, steel, iron, cream } from './buffet/forms';

export const meta = size(818, 572, 682);

export function build() {
  const k = new Dish();
  k.box([818, 74, 564], [0, 37, 0], 'metal', steel);
  k.box([810, 400, 272], [0, 274, -144], 'metal', iron);
  k.box([816, 180, 272], [0, 384, 128], 'metal', 0x882621);
  k.box([788, 23, 526], [0, 485.5, -8], 'metal', steel);
  k.box([760, 10, 235], [0, 79, 131], 'metal', 0x4d4b46);
  for (const s of [-1, 1]) {
    const x = s * 198;
    k.turn([x, 497, -58], [[78, 0], [118, 71], [118, 155]], 'glass', 0x49332a, 10);
    k.cylinder(123, 123, 22, [x, 652, -58], 'metal', iron, 9);
    k.cylinder(69, 74, 56, [x, 238, 125], 'metal', steel, 8);
    k.beam([x + s * 48, 256, 143], [x + s * 157, 247, 265], 32, 32, 'wood', iron);
    k.box([186, 74, 16], [x, 391, 272], 'metal', iron);
    for (let i = -1; i <= 1; i++) k.box([31, 28, 6], [x + i * 48, 393, 283], 'lamp', 0xffc669);
    k.turn([x, 84, 125], [[33, 0], [51, 80], [44, 82], [0, 73]], 'paint', cream, 9);
  }
  return k.finish();
}
