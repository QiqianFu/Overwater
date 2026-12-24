import { Kit, type AssetMeta } from '../kit';
import { rng } from '../../spike/geometry';
import { finish, leaf, oval, tau, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.166, 0.166], height: 0.089, overwater: false };

export function build() {
  const k = new Kit(), random = rng(87);
  turn(k, 0, 0, 11, 'wood', 0x94502c, [[43, 0], [67, 19], [82, 58], [74, 61, 0xdda66b],
    [68, 44], [0, 58, 0x934a20]]);
  // Roasted almonds and green and black olives, mounded in a turned teak bowl.
  for (let i = 0; i < 18; i++) {
    const a = i * tau / (i < 12 ? 12 : 6), r = i < 12 ? 54 : 27;
    oval(k, [r * Math.sin(a), 50 + random() * 6 + (i >= 12 ? 7 : 0), r * Math.cos(a)],
      [14, 11, 14], [0xd78838, 0x504039, 0x9ea132, 0xebae54, 0xb3732c][i % 5], 5, 3);
  }
  oval(k, [0, 58, 0], [16, 17, 15], 0x798025, 6, 3);
  leaf(k, [-4, 68, -9], 1.23, 43, 19, 0x789134);
  return finish(k);
}
