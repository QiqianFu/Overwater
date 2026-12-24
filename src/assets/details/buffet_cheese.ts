import type { V3 } from '../kit';
import { size, Dish, cream } from './buffet/forms';

export const meta = size(550, 350, 152);

export function build() {
  const k = new Dish(156);
  k.box([550, 30, 350], [0, 15, 0], 'wood', 0x965837);
  k.cylinder(109, 110, 64, [-122, 30, -31], 'paint', cream, 16);
  // Cut wedges with waxed rinds.
  for (let i = 0; i < 3; i++) {
    const x = i * 69 + 10, z = i * 28 - 120;
    const a: V3 = [x, 30, z], b: V3 = [x + 58, 30, z + 9], c: V3 = [x + 5, 30, z + 173];
    const up = ([u, , v]: V3): V3 => [u, 132 - i * 23, v];
    k.face([up(a), up(c), up(b)], 'paint', k.shade(0xffd253));
    k.face([a, up(a), up(b), b], 'paint', 0xa62514);
    k.face([a, c, up(c), up(a)], 'paint', 0xf4bb4e);
    k.face([c, b, up(b), up(c)], 'paint', k.shade(0xffda65));
  }
  for (let i = 0; i < 14; i++) {
    const x = -157 + i * 21, z = 118 + 24 * Math.sin(i * 2.4);
    k.oval([x, 52, z], [22, 22, 24], k.shade(0x632049, 19), 6, 3, 0, 'glass');
  }
  for (const s of [-1, 1]) k.leaf([-133, 64, 106], 104, 69, 27, s * 0.4 + 3);
  return k.finish();
}
