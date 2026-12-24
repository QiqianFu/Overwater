import { size, Dish, cream } from './buffet/forms';

export const meta = size(206, 206, 237);

export function build() {
  const k = new Dish(29);
  for (let i = 0; i < 6; i++) {
    k.turn([0, 31 * i, 0], [[i ? 90 : 46, i ? 51 : 0], [103, 81], [90, 82]], 'paint', k.shade(cream, 4), 16);
  }
  k.turn([0, 155, 0], [[90, 82], [87, 78], [82, 48], [43, 11], [0, 11]], 'paint', cream, 16);
  return k.finish();
}
