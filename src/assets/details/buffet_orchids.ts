import { size, Dish, steel, tau } from './buffet/forms';

export const meta = size(330, 206, 325);

export function build() {
  const k = new Dish(302);
  k.turn([-94, 0, 0], [[58, 0], [65, 146], [61, 150], [0, 150]], 'metal', steel, 12);
  k.turn([-94, 150, 0], [[41, 0], [41, 84], [19, 107], [17, 154]], 'glass', 0x93bcc3, 10);
  k.cylinder(20, 20, 20, [-94, 304, 0], 'metal', 0x76878e, 10);
  k.turn([68, 0, 0], [[39, 0], [58, 46], [0, 46]], 'paint', 0xf3e3dc, 10);
  for (let i = 0; i < 7; i++) k.leaf([68, 46, 0], 91, 38, 27 + 35 * k.random(), i * tau / 7);
  for (const [x, y, z] of [[30, 101, 21], [87, 137, -22], [108, 86, 37], [43, 89, -47]]) {
    k.beam([68, 42, 0], [x, y, z], 4, 5, 'paint', 0x617638);
    for (let i = 0; i < 5; i++)
      k.leaf([x, y, z], 37, 33, 11 + k.random() * 16, i * tau / 5 + y, i === 0 ? 0xff97bb : 0xd21d68);
    k.oval([x, y + 5, z], [8, 9, 8], 0xffc548, 5, 2);
  }
  return k.finish();
}
