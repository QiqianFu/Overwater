import type { V3 } from '../kit';
import { size, Dish, tau } from './buffet/forms';

export const meta = size(462, 336, 437);

export function build() {
  const k = new Dish(522);
  k.platter(231, 168);
  k.turn([-77, 13, 0], [[61, 0], [93, 42], [89, 180], [51, 215], [0, 215]], 'paint', 0xd99519, 10);
  for (let i = 0; i < 10; i++) {
    const a = i * tau / 10;
    for (let j = 0; j < 3; j++) {
      const u = a + (j % 2) * tau / 20, y = 77 + j * 45, r = 93 - j;
      const p = (t: number, h: number, d: number): V3 => [-77 + Math.sin(t) * d, h, Math.cos(t) * d];
      const m = p(u, y, r + 7);
      for (const s of [-1, 1]) k.face([m, p(u, y - s * 22, r - 6), p(u + s * 0.23, y, r - 6),
        p(u, y + s * 22, r - 6)], 'paint', k.shade(s > 0 ? 0x99621e : 0xffc43a, 21));
    }
    k.leaf([-77, 223, 0], 58 + k.random() * 74, 53, 69 + 133 * k.random(), a, i % 2 ? 0x397032 : 0x749431);
  }
  for (let i = 0; i < 3; i++) {
    const p: V3 = [101, 13 + i * 24, i * 6];
    k.turn(p, [[76, 0], [76, 24], [21, 24]], 'paint', k.shade(0xffda40), 7);
  }
  return k.finish();
}
