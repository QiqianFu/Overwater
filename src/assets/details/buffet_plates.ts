import { size, Dish, cream } from './buffet/forms';

export const meta = size(306, 306, 164);

export function build() {
  const k = new Dish(55);
  for (let i = 0; i < 10; i++) {
    k.turn([0, 15 * i, 0], [[i ? 135 : 110, i ? 5 : 0], [153, 19], [135, 20]], 'paint', k.shade(cream, 5), 11);
  }
  k.turn([0, 135, 0], [[135, 20], [105, 13], [0, 13]], 'paint', cream, 11);
  return k.finish();
}
