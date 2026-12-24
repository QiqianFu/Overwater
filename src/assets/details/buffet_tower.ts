import type { V3 } from '../kit';
import { size, Dish, steel, brass, cream, tau } from './buffet/forms';

export const meta = size(480, 480, 584);

export function build() {
  const k = new Dish(811);
  k.turn([0, 0, 0], [[128, 0], [123, 14], [42, 37], [21, 100], [13, 475]], 'metal', brass, 6);
  for (let i = 0; i < 3; i++) {
    const y = 89 + i * 186, r = 240 - 45 * i;
    k.turn([0, y, 0], [[0, 0], [r, 7], [r, 17], [0, 17]], 'metal', steel, 10);
    if (i === 2) {
      k.turn([0, y + 17, 0], [[117, 0], [117, 66]], 'paint', 0x5e2c22, 10);
      k.turn([0, y + 17, 0], [[117, 66], [120, 80], [0, 80]], 'glass', 0x431a19, 10);
      for (let j = 0; j < 5; j++) k.oval([64 * Math.cos(j * 1.26), 567, 64 * Math.sin(j * 1.26)],
        [16, 16, 16], k.shade(0xda1d31), 5, 2);
      continue;
    }
    const count = i ? 5 : 7;
    for (let j = 0; j < count; j++) {
      const a = j * tau / count + 0.2, x = Math.sin(a) * (r - 69), z = Math.cos(a) * (r - 69);
      const u = Math.cos(a), v = Math.sin(a);
      const corner = (dx: number, dz: number, height: number): V3 =>
        [x + dx * u + dz * v, y + height, z - dx * v + dz * u];
      const corners = [[-43, 50], [43, 50], [43, -50], [-43, -50]];
      const sponge = k.shade(i ? 0x733529 : 0xffcf8d);
      const glaze = i ? cream : 0xb12648;
      const surface = corners.map(([dx, dz]) => corner(dx, dz, 86));
      corners.forEach(([dx, dz], j) => {
        const next = (j + 1) % corners.length;
        const [ex, ez] = corners[next];
        k.face([corner(dx, dz, 17), corner(ex, ez, 17), surface[next], surface[j]], 'paint', sponge);
      });
      k.face(surface, 'glass', glaze);
      k.oval([x, y + 95, z], [16, 14, 16], k.shade(i ? 0xd52532 : cream), 4, 2);
    }
  }
  return k.finish();
}
