import type { V3 } from '../kit';
import { size, Dish, iron, brass, steel, tau } from './buffet/forms';

export const meta = size(648, 500, 255);

export function build() {
  const k = new Dish(901);
  k.turn([0, 0, 0], [[163, 0], [173, 16], [120, 80]], 'metal', brass, 9);
  k.turn([0, 0, 0], [[120, 80], [190, 118], [250, 204], [242, 205], [218, 176]], 'metal', iron, 12);
  for (const s of [-1, 1]) {
    k.box([83, 14, 36], [s * 270, 193, 0], 'metal', steel);
    k.box([37, 29, 132], [s * 305, 194, 0], 'wood', 0x753823);
  }
  // Fold ribbons over the sloping bed of noodles. Each strand follows a
  // different ellipse, dipping into the pile at the ends.
  k.turn([0, 0, 0], [[218, 176], [157, 201], [0, 221]], 'paint', 0xc37520, 12);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, r = 28 + i * 11;
    const color = k.shade(i % 2 ? 0xf1a838 : 0xffd164, 19);
    const point = (j: number, w: number): V3 => {
      const t = tau * j / 6 + a;
      const u = r + (49 + w) * Math.sin(t), v = (88 + w) * Math.cos(t);
      return [u * Math.cos(a) - v * Math.sin(a),
        235 - Math.hypot(u, v) * 0.137 + 5 * Math.sin(2 * t) - Math.max(0, Math.abs(j - 2.5) - 1.5) * 32,
        u * Math.sin(a) + v * Math.cos(a)];
    };
    for (let j = 0; j < 5; j++) for (const s of [-1, 1]) {
      const edge = (t: number): V3 => {
        const [x, y, z] = point(t, s * 9);
        return [x, y - 11, z];
      };
      const face = [point(j, 0), edge(j), edge(j + 1), point(j + 1, 0)];
      k.face(s > 0 ? face : face.reverse(), 'paint', color);
    }
    if (i % 2 === 0) k.leaf(point(3, 0), 60, 25, 11, a, i % 4 ? 0xde401f : 0x73a537);
  }
  return k.finish();
}
