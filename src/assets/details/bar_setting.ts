import { Kit, type AssetMeta } from '../kit';
import { brass, china, finish, plate, teal, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.292, 0.292], height: 0.034, overwater: false };

export function build() {
  const k = new Kit();
  plate(k, 22);
  turn(k, 0, 0, 20, 'paint', china, [[59, 9], [104, 26], [104, 32, teal], [100, 32, brass, 'metal'],
    [92, 32], [65, 17], [0, 17]]);
  return finish(k);
}
