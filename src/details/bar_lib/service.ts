import type { DetailPlacement } from '../../assets/kit';
import { rng } from '../../spike/geometry';

export const cellar = ['wine', 'gin', 'whisky'];
export const drinks = ['sunrise', 'water', 'daiquiri', 'coconut'];

// Local frame for a counter, shelf or seat. Positive depth points towards the guest.
export function service(details: DetailPlacement[], seed: number) {
  const random = rng(seed);
  return (x: number, y: number, z: number, angle = 0) =>
    (item: string, u = 0, v = 0, turn = 0, scale = 1) => {
      const c = Math.cos(angle), s = Math.sin(angle);
      details.push({ item: 'bar_' + item, x: x + u * c + v * s, y, z: z - u * s + v * c,
        angle: angle + turn + (random() - 0.5) * 0.06, scale });
    };
}

type Place = ReturnType<ReturnType<typeof service>>;

export function lunch(place: Place, dish: string, drink: string, side: number) {
  place(dish, 0, 0, side * 0.08);
  place('cutlery', 0.237, 0.012, -0.04);
  place(drink, -0.169, -0.241, side * 0.19, drink === 'coconut' ? 0.88 : 0.96);
}

// Low tables are approached from the sofa side. Keep space for another order.
export function lounge(place: Place, i: number) {
  if (i % 3 === 0) place('towels', -0.369, -0.02, 0.08, 0.95);
  else place(i % 3 === 1 ? 'lantern' : 'menu', -0.46, -0.064, 0.24);
  if (i % 4 !== 1 && i % 5 !== 1) place(drinks[i % 4], 0.417, 0.054, -0.33);
  if (i % 5 === 1) place('towels', 0.28, 0, -0.091);
  else {
    place(i % 4 === 2 ? 'pizza' : 'snacks', 0.036, -0.008, -0.21, 0.95);
    if (i % 2 && i % 3) place('daiquiri', -0.22, 0.079, 0.14, 0.93);
  }
}
