import { Kit, type AssetMeta } from '../kit';
import { crystal, finish, rim, turn } from './bar_lib/ware';
import { citrus } from './bar_lib/garnish';

export const meta: AssetMeta = { footprint: [0.112, 0.112], height: 0.145, overwater: false };

export function build() {
  const k = new Kit();
  turn(k, 0, 0, 15, 'glass', crystal, [[33, 0], [35, 8, rim], [41, 115], [42, 142, 0xb9dadc],
    [39, 142, rim], [38, 115, 0x6497a5], [0, 115, 0x93bdca]]);
  citrus(k, [5, 118, 3], true, 0.31);
  return finish(k);
}
