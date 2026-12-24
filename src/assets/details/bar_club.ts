import { Kit, type AssetMeta, type V3 } from '../kit';
import { rng } from '../../spike/geometry';
import { finish, leaf, oval, plate } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.292, 0.292], height: 0.15, overwater: false };

export function build() {
  const k = new Kit(), random = rng(457);
  plate(k, 15);
  for (const s of [-1, 1]) {
    const x = s * 46, z = -s * 21;
    // Triple-decker triangles, deliberately offset slices and crusts.
    let h = 9;
    for (const [thickness, color] of [[16, 0xffce80], [8, 0x83aa31], [9, 0xcf3b20], [13, 0xf5d7b0],
      [4, 0xfff6c7], [14, 0xf9c881], [7, 0x914024], [7, 0xffbc34], [10, 0x8cb33e], [17, 0xf1b558]]) {
      const dx = random() * 7 - 4, dz = random() * 7 - 4;
      const ring = (y: number, inset = 0): V3[] => [[-30, 78], [64, -11], [-30, -62]].map(([u, v]) =>
        [x + dx + s * u * (1 - inset), y, z + dz + s * v * (1 - inset)]);
      const base = ring(h), top = ring(h + thickness);
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3;
        k.face([base[i], base[j], top[j], top[i]], 'paint', thickness >= 14 && i === 1 ? 0xb56427 : color);
      }
      if (thickness === 17) {
        const toast = ring(h + 19, 0.16);
        for (let i = 0; i < 3; i++) {
          const j = (i + 1) % 3;
          k.face([top[i], top[j], toast[j], toast[i]], 'paint', 0xb15823);
        }
        k.face(toast, 'paint', 0xe99c41);
      } else k.face(top, 'paint', color);
      h += thickness;
    }
    k.beam([x, 109, z], [x + 5, 149, z], 4, 4, 'wood', 0xe4ca88);
    oval(k, [x + 3, 130, z], [13, 11, 12], 0x65822c, 7, 4, 'glass');
    for (let j = 0; j < 3; j++) leaf(k, [x, 29, z + s * (j * 20 - 29)], s * (1 + j * 0.35), 52, 11, 0x78a934);
  }
  oval(k, [-7, 22, 89], [17, 16, 17], 0xdd4523, 7, 4, 'glass');
  return finish(k);
}
