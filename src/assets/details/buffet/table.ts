import { Dish, cream, steel } from './forms';

export function place(used: boolean) {
  const k = new Dish(803);
  k.box([560, 3, 390], [0, 1.5, 0], 'fabric', used ? 0xc6ae8c : 0xdac6a6);
  for (const s of [-1, 1]) k.box([4, 0.5, 388], [s * 267, 3.25, 0], 'fabric', 0x977451);
  k.turn([-18, 3, 32], [[87, 0], [141, 20], [139, 24], [99, 10], [0, 10]], 'paint', cream, used ? 13 : 20);
  // Water goblet with weighted foot and a hollow lip.
  k.turn([173, 3, -122], [[35, 0], [34, 4], [5, 9], [4, 66], [34, 83],
    [41, 112], [34, 158], [31, 158], [37, 111], [0, 90]], 'glass', 0xbcd5d5, used ? 6 : 10);
  k.box([15, 7, 106], [-186, 6.5, 101], 'metal', steel);
  k.box([8, 4, 59.5], [-186, 5, 18.25], 'metal', steel);
  k.box([24, 4, 13], [-186, 5, -18], 'metal', steel);
  for (const offset of (used ? [-8, 0, 8] : [-10, -3, 4, 10])) k.box([3, 3, 37], [-186 + offset, 4.5, -43], 'metal', steel);
  k.box([17, 9, 101], [147, 7.5, 103], 'metal', steel);
  k.box([22, 3, 117], [145, 4.5, -6], 'metal', 0xb3bcc2);
  return k;
}
