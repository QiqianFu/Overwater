import { Kit, type AssetMeta } from '../kit';
import { brass, finish, ink, steel, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.28, 0.158], height: 0.252, overwater: false };

export function build() {
  const k = new Kit();
  for (const [x, z, s, color] of [[-80, -22, 1, steel], [28, -25, 0.86, 0xd39672]]) {
    turn(k, x, z, 11, 'metal', color, [[30, 0], [47, 170 * s], [48, 176 * s, ink],
      [47, 184 * s], [36, 201 * s], [22, 211 * s], [23, 221 * s, brass], [24, 247 * s], [0, 252 * s]]);
  }
  turn(k, 101, 47, 10, 'metal', brass, [[26, 0], [9, 37], [10, 45, steel], [28, 100], [25, 100], [0, 49, 0x80532f]]);
  return finish(k);
}
