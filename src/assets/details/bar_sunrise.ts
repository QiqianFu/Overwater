import { Kit, type AssetMeta } from '../kit';
import { crystal, finish, rim, turn } from './bar_lib/ware';
import { garnish } from './bar_lib/garnish';

export const meta: AssetMeta = { footprint: [0.122, 0.112], height: 0.284, overwater: false };

export function build() {
  const k = new Kit();
  turn(k, 0, 0, 14, 'glass', crystal, [[37, 0], [37, 6, rim], [13, 12], [13, 35],
    [40, 51, 0xd63231], [47, 79, 0xe33e2d], [40, 129, 0xff7126], [35, 168, 0xff9c2c],
    [44, 201, 0xffbd37], [46, 207, rim], [42, 207, rim], [0, 201, 0xffd567]]);
  garnish(k, 206, false);
  return finish(k);
}
