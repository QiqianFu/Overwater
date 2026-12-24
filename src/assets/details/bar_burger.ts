import { Kit, type AssetMeta, type V3 } from '../kit';
import { rng } from '../../spike/geometry';
import { finish, leaf, plate, tau, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.292, 0.292], height: 0.127, overwater: false };

export function build() {
  const k = new Kit(), random = rng(95);
  plate(k, 14);
  turn(k, -38, 0, 9, 'paint', 0xe9a048, [[52, 9], [61, 17], [61, 35, 0xffc26d],
    [59, 44, 0x749331], [63, 50, 0x7c3820], [63, 65, 0x552410], [59, 72, 0xe58713],
    [56, 83, 0xce371d, 'glass'], [63, 89, 0xffc473], [58, 104], [45, 116, 0xcf6d26], [0, 123, 0xc66422]]);
  for (let i = 0; i < 6; i++) {
    const a = tau * i / 6;
    const point = (r: number, y: number): V3 => [-38 + r * Math.sin(a), y, r * Math.cos(a)];
    leaf(k, point(46, 39), a, 24 + random() * 7, 8 * random(), i % 2 ? 0x76a730 : 0x96bc37);
    const r = 40 * Math.sqrt(random()), [x, y, z] = point(r, 123.35 - r * 7.2 / 45);
    k.face([[x - 2, y, z], [x, y, z + 4], [x + 2, y, z], [x, y, z - 4]], 'paint', 0xffefbd);
  }
  k.box([106, 4, 106], [-38, 70, 0], 'paint', 0xffbd2e, 0.18);
  // Open undersides where chips rest on the plate or each other.
  for (let i = 0; i < 10; i++) {
    const layer = i < 4 ? 0 : i < 7 ? 1 : 2;
    const x = [38, 52, 66, 80, 44, 57, 72, 51, 64, 71][i];
    const y = 14 + layer * 10.2 + i * 0.095, z = random() * 33 - 14;
    const a = random() * 0.55 - 0.23, l = 34 + 20 * random();
    const end = (v: number) => [[-6, -6], [6, -6], [6, 6], [-6, 6]].map(([u, h]): V3 =>
      [x + u * Math.cos(a) + v * Math.sin(a), y + h, z - u * Math.sin(a) + v * Math.cos(a)]);
    const p = end(l), q = end(-l);
    k.face(p, 'paint', 0xffda69).face([...q].reverse(), 'paint', 0xd98e29);
    for (const j of [1, 2, 3]) {
      const m = (j + 1) % 4;
      k.face([p[j], q[j], q[m], p[m]], 'paint', [0xffc246, 0xefa134, 0xffda69][i % 3]);
    }
  }
  return finish(k);
}
