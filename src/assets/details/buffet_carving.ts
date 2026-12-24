import { size, Dish, steel, iron } from './buffet/forms';

export const meta = size(762, 484, 298);

export function build() {
  const k = new Dish(605);
  k.box([762, 49, 484], [0, 24.5, 0], 'wood', 0xa1653d);
  k.box([740, 9, 460], [0, 53.5, 0], 'wood', 0xd5995a);
  // Turn the freshly cut end towards the guest.
  const joint = new Dish();
  joint.turn([0, 0, 0], [[0, -230], [58, -230], [104, -190], [113, -70], [106, 0], [91, 0]], 'paint', 0x763318, 12, 1.16);
  const position = (part: Dish) => part.merge().rotateZ(-Math.PI / 2).rotateY(-0.66).translate(-34, 171, 20);
  k.add(position(joint), 'paint', 0x763318);
  const centre = new Dish();
  centre.turn([0, 0, 0], [[91, 0], [0, 1]], 'paint', 0xd87b67, 12, 1.16);
  k.add(position(centre), 'paint', 0xd87b67);
  // Slices laid down from the back of the chopping board.
  for (let i = 0; i < 4; i++) {
    const x = 110 + 52 * i, y = 58 + 11 * i, z = -71 + i * 24;
    k.turn([x, y, z], [[76, 0], [74, 11], [65, 12]], 'paint', k.shade(0x863819), 9, 1.37);
    k.turn([x, y, z], [[65, 12], [0, 13]], 'paint', k.shade(0xe28e79), 9, 1.37);
  }
  for (let i = 0; i < 6; i++)
    k.leaf([-227 + i * 21, 58, 105], 74, 25, 29, k.random() * 2.6 - 1.3);
  k.box([147, 26, 36], [242, 71, 169], 'wood', iron);
  k.box([286, 5, 46], [25.5, 60.5, 163], 'metal', steel);
  for (let i = 0; i < 3; i++)
    k.oval([-318, 89, 113 - 87 * i], [34, 31, 33], k.shade(0xda3620), 6, 3);
  return k.finish();
}
