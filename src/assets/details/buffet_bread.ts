import { size, Dish } from './buffet/forms';

export const meta = size(570, 383, 268);

export function build() {
  const k = new Dish(129);
  k.turn([0, 0, 0], [[219, 0], [272, 106], [282, 114], [280, 128], [263, 128],
    [248, 88], [0, 88]], 'wood', 0xb5783d, 12, 0.67);
  // Scored batards and rolls on a folded liner.
  for (let i = 0; i < 3; i++) {
    const a = 0.13 - 0.11 * i, z = (i - 1) * 96;
    k.oval([0, 139, z], [i === 1 ? 240 : 190, 56, 58], k.shade(0xcf752a, 19), 10, 4, a);
    for (let j = -1; j <= 1; j++)
      k.oval([j * 84, j ? 182 : 194, z - j * 84 * Math.sin(a)], [39, 6, 10], 0xffcc79, 6, 2, a + 0.58);
  }
  for (const s of [-1, 1]) {
    k.oval([s * 87, 217, s * 40], [76, 45, 61], k.shade(0xe6a44e), 8, 3);
    k.face([[s * 191, 90, -47], [s * 253, 148, 24], [s * 279, 91, 16]], 'fabric', 0xf7dfc2);
  }
  return k.finish();
}
