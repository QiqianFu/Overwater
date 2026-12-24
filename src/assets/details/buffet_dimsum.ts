import { size, Dish, tau } from './buffet/forms';

export const meta = size(420, 420, 248);

export function build() {
  const k = new Dish(566);
  for (let i = 0; i < 2; i++) {
    k.turn([0, 99 * i, 0], [[i ? 210 : 204, 0], [210, 13], [206, 88], [210, 99]], 'wood', k.shade(0xcf904f), 12);
  }
  k.turn([0, 0, 0], [[210, 198], [197, 198], [196, 160], [0, 160]], 'wood', 0xf4cb86, 12);
  for (let i = 0; i < 7; i++) {
    const x = i === 6 ? 0 : 117 * Math.cos(i * tau / 6), z = i === 6 ? 0 : 117 * Math.sin(i * tau / 6);
    k.turn([x, 160, z], [[41, 0], [54, 44], [42, 64], [0, 75]], 'paint', k.shade(0xffedbe), 6);
    k.oval([x, 235, z], [15, 10, 13], k.shade(0xee7132), 6, 2);
  }
  return k.finish();
}
