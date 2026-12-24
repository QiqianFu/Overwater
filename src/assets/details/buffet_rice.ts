import { size, Dish, brass, tau } from './buffet/forms';

export const meta = size(470, 470, 275);

export function build() {
  const k = new Dish(942);
  k.turn([0, 0, 0], [[116, 0], [125, 17], [109, 43], [181, 81],
    [231, 175], [222, 186], [210, 182]], 'metal', brass, 14);
  k.turn([0, 0, 0], [[210, 182], [155, 222], [78, 245], [0, 250]], 'paint', 0xffe1a0, 14);
  // Scatter shallots, carrot and peas over the three slopes of the rice.
  for (let i = 0; i < 24; i++) {
    const a = i * 2.4 + k.random() * 0.26, r = 184 * Math.sqrt(i / 24);
    const y = r < 78 ? 250 - r * 5 / 78 : r < 155 ? 245 - (r - 78) * 23 / 77 : 222 - (r - 155) * 40 / 55;
    k.oval([Math.cos(a) * r, y, Math.sin(a) * r], [19, 11, 11],
      k.shade([0x78942f, 0xf58125, 0xfff6cf, 0xaa5825][i % 4]), 4, 2, a);
  }
  for (let i = 0; i < 6; i++) k.leaf([0, 248, 0], 62, 28, 16, tau * i / 6);
  return k.finish();
}
