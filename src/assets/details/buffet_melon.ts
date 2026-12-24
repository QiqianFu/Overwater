import type { V3 } from '../kit';
import { size, Dish, tau } from './buffet/forms';

export const meta = size(464, 342, 263);

export function build() {
  const k = new Dish(457);
  k.platter(232, 171);
  const n = 24;
  const point = (i: number, r: number, y: number): V3 => [
    Math.sin(i * tau / n) * r, y + (i % 2) * 38, Math.cos(i * tau / n) * r * 0.76];
  k.turn([0, 13, 0], [[92, 0], [173, 53], [196, 114]], 'paint', 0x336731, n, 0.76);
  // Hand-cut zigzag crown reveals the pale rind above the green skin.
  for (let i = 0; i < n; i++) {
    const j = i + 1;
    const low = (t: number) => point(t, 196, 127 - (t % 2) * 38);
    k.face([low(i), low(j), point(j, 195, 149), point(i, 195, 149)], 'paint', i % 4 < 2 ? 0x579537 : 0x31642d);
    k.face([point(i, 195, 149), point(j, 195, 149), point(j, 175, 152), point(i, 175, 152)], 'paint', 0xe7f0b4);
    k.face([point(i, 175, 152), point(j, 175, 152), [0, 183, 0]], 'paint', 0xe32f42);
  }
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, r = 45 * Math.sqrt(i);
    k.oval([r * Math.sin(a), 212 - r * 0.24, r * Math.cos(a) * 0.7], [39, 36, 37],
      k.shade([0xf7394c, 0xffbb59, 0xa7cd52][i % 3]), 5, 3);
  }
  return k.finish();
}
