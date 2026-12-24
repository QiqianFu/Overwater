import { Kit, type AssetMeta } from '../kit';
import { china, finish, leaf, turn } from './bar_lib/ware';
import { citrus } from './bar_lib/garnish';

export const meta: AssetMeta = { footprint: [0.204, 0.204], height: 0.303, overwater: false };

export function build() {
  const k = new Kit();
  turn(k, 0, 0, 15, 'paint', 0x88a436, [[56, 0], [87, 26, 0x637b29], [100, 82, 0x79962c],
    [92, 143], [82, 160, 0xbac756], [48, 191, 0xf7e7c3], [26, 193, china],
    [23, 182, 0xbda16c], [0, 182, 0x966d45, 'glass']]);
  k.beam([8, 180, 0], [52, 301, -20], 9, 9, 'paint', 0xd06241);
  k.beam([-6, 179, -2], [-32, 283, 8], 8, 8, 'paint', china);
  citrus(k, [0, 207, 18], true, 1.28);
  for (let i = 0; i < 4; i++) leaf(k, [-8, 186, 1], 3.1 + i * 0.68, 45, 42 + 9 * i, i % 2 ? 0x528627 : 0x79ab39);
  return finish(k);
}
