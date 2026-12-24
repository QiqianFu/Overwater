import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta } from '../kit';
import { brass, china, finish, ink } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.202, 0.131], height: 0.314, overwater: false };

export function build() {
  const k = new Kit();
  k.box([172, 18, 129], [0, 9, 0], 'wood', 0x623725);
  k.box([123, 22, 44], [0, 25, 24], 'metal', brass);
  k.add(new THREE.BoxGeometry(201, 288, 15).rotateX(-0.19).translate(0, 169, 0), 'wood', ink);
  k.add(new THREE.BoxGeometry(176, 258, 4).translate(0, 0, 8).rotateX(-0.19).translate(0, 169, 0), 'paint', china);
  k.box([57, 24, 16], [0, 296, -14], 'metal', brass);
  return finish(k);
}
