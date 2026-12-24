import { Kit, type AssetMeta } from '../kit';
import { crystal, finish, rim, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.382, 0.1], height: 0.132, overwater: false };

export function build() {
  const k = new Kit();
  for (const [x, z] of [[-146, 3], [-49, -6], [50, 7], [146, 0]]) {
    turn(k, x, z, 10, 'glass', crystal, [[31, 0], [33, 11, rim], [41, 129], [41, 132, rim],
      [38, 132, rim], [30, 14, 0x7098a0], [0, 14]]);
  }
  return finish(k);
}
