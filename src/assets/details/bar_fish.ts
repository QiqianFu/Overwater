import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type V3 } from '../kit';
import { rng } from '../../spike/geometry';
import { finish, leaf, oval, plate } from './bar_lib/ware';
import { citrus } from './bar_lib/garnish';

export const meta: AssetMeta = { footprint: [0.292, 0.292], height: 0.06, overwater: false };

export function build() {
  const k = new Kit(), random = rng(471);
  plate(k, 13);
  oval(k, [0, 10, 10], [95, 4, 81], 0xc79032, 10, 2, 'glass');
  oval(k, [-13, 32, 0], [98, 24, 43], 0xd69643, 12, 5);
  for (const s of [-1, 1]) {
    const a: V3 = [65, 34, 0], b: V3 = [117, 26, s * 32], c: V3 = [104, 27, 0], d: V3 = [72, 17, 0];
    const edge = s > 0 ? [a, b, c] : [a, c, b];
    k.face(edge, 'paint', 0xa75a27);
    for (const i of s > 0 ? [0, 1] : [1, 2]) k.face([edge[i], d, edge[(i + 1) % 3]], 'paint', 0x85421d);
  }
  oval(k, [-84, 48, 6], [7, 4, 7], 0x3c2315, 6, 3, 'glass');
  for (let i = -2; i <= 2; i++) {
    const p = (z: number) => {
      const x = i * 21 + 0.31 * z;
      return new THREE.Vector3(x - 10, 31 + 24 * Math.sqrt(1 - ((x + 3) / 98) ** 2 - (z / 43) ** 2), z);
    };
    k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([-30, -16, 0, 16, 29].map(p)), 4, 3.1, 3), 'paint',
      random() < 0.4 ? 0x683115 : 0x783613);
  }
  citrus(k, [-38, 20, 65], true, -0.29);
  for (let i = 0; i < 4; i++) leaf(k, [22, 11, 54], i * 0.73 - 1, 47, 14 + 13 * random(), 0x7f9d2e);
  return finish(k);
}
