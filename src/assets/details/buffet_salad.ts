import { size, Dish, cream } from './buffet/forms';

export const meta = size(490, 440, 219);

export function build() {
  const k = new Dish(516);
  k.turn([0, 0, 0], [[117, 0], [181, 39], [245, 144], [233, 148], [217, 121], [0, 121]],
    'paint', cream, 14, 0.82);
  k.oval([0, 118, 0], [222, 52, 180], 0x81a332, 10, 3);
  for (let i = 0; i < 14; i++) {
    const a = 2.4 * i, r = 61 + k.random() * 39;
    k.leaf([r * Math.cos(a), 143, -r * Math.sin(a)], 100 + k.random() * 39,
      92, 29 + k.random() * 47, a, i % 2 ? 0x508027 : 0xbad743);
  }
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = 56 * Math.sqrt(i);
    k.oval([r * Math.cos(a), 174 - 0.11 * r, r * Math.sin(a)], [29, 28, 27],
      k.shade(i % 3 ? 0xdd2a19 : 0xffc632, 14), 6, 3);
  }
  for (let i = 0; i < 3; i++) k.box([28, 27, 31], [-102 + i * 63, 170, 41 - i * 56], 'paint', cream, i);
  return k.finish();
}
