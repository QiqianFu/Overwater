import { size, Dish, cream } from './buffet/forms';

export const meta = size(560, 334, 136);

export function build() {
  const k = new Dish(714);
  k.box([560, 23, 334], [0, 11.5, 0], 'paint', cream);
  for (let i = 0; i < 8; i++) {
    const x = (i % 4 - 1.5) * 130 + k.random() * 10, z = (i < 4 ? -76 : 71) + k.random() * 9;
    k.turn([x, 23, z], [[42, 0], [59, 41], [49, 49], [0, 49]], 'paint', k.shade(0xc9812c), 7);
    k.oval([x, 73, z], [48, 16, 47], i < 4 ? 0x6b2717 : 0xffd990, 6, 2, 0, 'glass');
    k.oval([x + 4, 99, z], [19, 22, 19], k.shade(i < 4 ? 0xffe5b2 : 0xd31b35), 5, 2);
  }
  return k.finish();
}
