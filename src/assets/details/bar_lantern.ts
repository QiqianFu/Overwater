import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta } from '../kit';
import { brass, finish, ink, tau, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.161, 0.161], height: 0.273, overwater: false };

export function build() {
  const k = new Kit();
  turn(k, 0, 0, 12, 'metal', ink, [[69, 0], [74, 12], [71, 22, brass], [50, 23],
    [49, 43, 0xffbf60, 'lamp'], [53, 142, 0xffe4a0, 'lamp'], [48, 174, 0xffcf76, 'lamp'],
    [79, 175, brass], [78, 185], [26, 211], [22, 222, brass], [0, 222]]);
  for (let i = 0; i < 10; i++) {
    const a = tau * i / 10;
    k.beam([63 * Math.sin(a), 17, 63 * Math.cos(a)], [70 * Math.sin(a + 0.48), 178, 70 * Math.cos(a + 0.48)],
      8, 7, 'metal', i % 2 ? brass : ink);
  }
  k.add(new THREE.TorusGeometry(25, 4, 4, 10).translate(0, 244, 0), 'metal', brass);
  return finish(k);
}
