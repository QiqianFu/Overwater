import { size, Dish } from './buffet/forms';

export const meta = size(530, 322, 102);

export function build() {
  const k = new Dish(116);
  k.box([530, 28, 322], [0, 14, 0], 'stone', 0x323336);
  for (let i = 0; i < 8; i++) {
    const x = (i % 4 - 1.5) * 117 + k.random() * 12 - 6, z = (i < 4 ? -70 : 66) + k.random() * 11;
    const a = 0.38 + k.random() * 0.2;
    k.oval([x, 49, z], [32, 22, 57], k.shade(0xfff6db), 6, 3, a);
    k.oval([x, 73, z], [38, 14, 67], k.shade(i < 4 ? 0xb72136 : 0xff804b), 6, 3, a);
    if (i >= 4) for (const d of [-15, 8]) {
      const u = x + d * Math.sin(a), v = z + d * Math.cos(a);
      k.face([[u - 26, 85, v + 5], [u + 22, 85, v + 1], [u + 20, 85, v - 3],
        [u - 26, 85, v + 1]], 'paint', 0xffd3a8);
    }
  }
  for (const s of [-1, 1]) k.leaf([s * 218, 28, -25], 118, 53, 49, s * 1.7);
  return k.finish();
}
