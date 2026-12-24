import { Kit, type AssetMeta } from '../kit';
import { rng } from '../../spike/geometry';
import { finish, leaf, oval, plate, tau, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.292, 0.292], height: 0.045, overwater: false };

export function build() {
  const k = new Kit(), random = rng(317);
  plate(k, 15);
  turn(k, 0, 0, 16, 'paint', 0xd68a3a, [[100, 9], [124, 19], [125, 29], [116, 36, 0xffb652],
    [105, 29, 0xed9a42], [94, 29, 0xbf3218, 'glass'], [0, 29, 0xffce65]]);
  for (let i = 0; i < 8; i++) {
    const a = i * tau / 8 + random() * 0.19, r = 62 + random() * 24;
    const x = r * Math.sin(a), z = r * Math.cos(a);
    oval(k, [x, 29, z], [22, 6, 19], i % 3 ? 0xb93c22 : 0xfff0b7, 7, 2, 'glass');
    if (i % 2) leaf(k, [x * 0.7, 29, z * 0.7], a + 1.3, 39, 12, i === 1 ? 0x538927 : 0x6cac2f);
  }
  oval(k, [5, 30, -7], [25, 5, 20], 0xffedbf, 7, 3);
  leaf(k, [9, 32, -4], -0.54, 36, 11, 0x47852a);
  return finish(k);
}
