import { Kit, type AssetMeta } from '../kit';
import { rng } from '../../spike/geometry';
import { brass, finish, leaf, oval, tau, teal, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.346, 0.346], height: 0.216, overwater: false };

export function build() {
  const k = new Kit(), random = rng(631);
  turn(k, 0, 0, 12, 'paint', teal, [[71, 0], [72, 9, brass, 'metal'], [136, 39], [171, 93],
    [164, 95, brass, 'metal'], [147, 65], [0, 65, 0x56431e]]);
  const colors = [0xf7971e, 0xa7bd37, 0xf6ce3a, 0x9fb939, 0xe97b15, 0xe04e2a, 0xffb526, 0x97b53b];
  for (let i = 0; i < 8; i++) {
    const a = i < 6 ? i * tau / 6 : i * Math.PI + 0.23;
    const r = i < 6 ? 97 : 44, x = Math.sin(a) * r, z = Math.cos(a) * r;
    const h = (i < 6 ? 93 : 143) + random() * 6;
    oval(k, [x, h, z], [44, 41, 43], colors[i], 7, 4);
    if (i % 3 === 0 || i === 7) leaf(k, [x, h + 29, z], a - 1, 47, 22 + i, 0x58873a);
  }
  return finish(k);
}
