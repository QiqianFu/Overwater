import { Kit, type AssetMeta } from '../kit';
import { crystal, finish, rim, turn } from './bar_lib/ware';
import { garnish } from './bar_lib/garnish';

export const meta: AssetMeta = { footprint: [0.14, 0.14], height: 0.251, overwater: false };

export function build() {
  const k = new Kit();
  turn(k, 0, 0, 14, 'glass', crystal, [[46, 0], [46, 5, rim], [8, 11], [5, 91],
    [12, 103], [58, 144, 0xb51e42], [68, 166, 0xee4650], [68, 173, rim],
    [63, 173, rim], [48, 177, 0xff9380, 'paint'], [0, 182, 0xfd796c, 'paint']]);
  garnish(k, 173, true);
  return finish(k);
}
