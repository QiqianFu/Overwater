import { Kit, type AssetMeta } from '../kit';
import { rng } from '../../spike/geometry';
import { china, finish, leaf, oval, tau, teal, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.274, 0.274], height: 0.124, overwater: false };

export function build() {
  const k = new Kit(), random = rng(1332);
  turn(k, 0, 0, 15, 'paint', china, [[66, 0], [94, 22], [136, 72], [127, 73, teal],
    [111, 55], [0, 98, 0x61932d]]);
  for (let i = 0; i < 16; i++) {
    const a = i * tau / 20, r = i % 2 ? 56 : 24;
    leaf(k, [r * Math.sin(a), 68, r * Math.cos(a)], a + random() - 0.5, 62 + 17 * random(),
      24 + 27 * random(), [0x77a829, 0xb0ca48, 0x438537, 0xabc142, 0x87334a][i % 5]);
  }
  for (let i = 0; i < 7; i++) {
    const a = tau * i / 7, r = 58 + random() * 24;
    const x = r * Math.sin(a), z = r * Math.cos(a);
    oval(k, [x, 82, z], [19, 16, 18], i % 2 ? 0xe74120 : 0xff9c21, 6, 3, 'glass');
    if (i % 2) k.box([25, 19, 22], [x * 0.52, 88, z * 0.52], 'paint', china, a);
  }
  oval(k, [0, 84, 0], [29, 24, 32], 0x9cbb37, 6, 3);
  return finish(k);
}
