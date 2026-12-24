import { Kit } from '../../kit';
import { rng } from '../../../spike/geometry';
import { brass, finish, ink, turn } from './ware';

const bottles = [
  // Glass, label, capsule, radius, height and shoulder height.
  [0x194e38, 0xffe7b3, 0x8c2322, 39, 321, 178],
  [0x384331, 0x8a2828, brass, 41, 304, 192],
  [0x236555, 0xe6dfca, 0x463331, 38, 317, 208],
  [0xa5dfe7, 0x25518c, 0x275587, 37, 339, 199],
  [0x198b91, 0xf7fcdb, ink, 43, 268, 169],
  [0x204f94, 0xeee4bb, brass, 39, 327, 182],
  [0x8b4316, ink, 0x49251a, 46, 256, 158],
  [0xbf651f, 0xffedce, 0xa42e1b, 40, 302, 188],
  [0x552922, 0xe58c31, brass, 44, 275, 157],
];

export function trio(index: number) {
  const k = new Kit(), random = rng(778 + index);
  for (let i = 0; i < 3; i++) {
    const [glass, label, cap, r, h, shoulder] = bottles[index * 3 + i];
    const x = (i - 1) * 99, z = 9 * (random() - 0.5);
    const bottom = 27 + 22 * random(), top = shoulder - 17 - 18 * random();
    turn(k, x, z, 9, 'glass', glass, [[r - 4, 0], [r, 7], [r, bottom], [r, top, label, 'paint'],
      [r, shoulder], [16, shoulder + (h - shoulder) * (i === 1 ? 0.24 : 0.4)],
      [14, h - 32], [16, h - 22, brass, 'metal'], [16, h, cap, 'metal'], [0, h, cap, 'metal']]);
    // Medallion and foil rules sit on the forward facet of the paper wrap.
    const f = z + r * Math.cos(Math.PI / 9) + 0.25, y = (top + bottom) / 2 + 7;
    k.face([[x - 11, y, f], [x, y - 15, f], [x + 11, y, f], [x, y + 15, f]], 'metal', cap);
    for (const b of [bottom + 7, top - 11])
      k.face([[x - 12, b, f], [x + 12, b, f], [x + 12, b + 3, f], [x - 12, b + 3, f]], 'metal', brass);
  }
  return finish(k);
}
