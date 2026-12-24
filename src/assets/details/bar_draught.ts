import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta } from '../kit';
import { brass, finish, ink, steel, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.36, 0.32], height: 0.558, overwater: false };

export function build() {
  const k = new Kit();
  turn(k, 0, -79, 10, 'metal', brass, [[77, 0], [77, 24], [52, 36], [43, 318], [52, 370]]);
  k.add(new THREE.CylinderGeometry(58, 58, 340, 12).rotateZ(Math.PI / 2).translate(0, 369, -79), 'metal', brass);
  for (const s of [-1, 1]) {
    const x = 99 * s;
    k.add(new THREE.CylinderGeometry(19, 21, 103, 8).rotateX(Math.PI / 2).translate(x, 370, 22), 'metal', steel);
    k.beam([x, 368, 63], [x, 300, 88], 19, 18, 'metal', brass);
    k.beam([x, 373, 50], [x, 466, 35], 11, 13, 'metal', steel);
    turn(k, x, 35, 7, 'paint', s < 0 ? ink : 0x9e3121, [[12, 451], [23, 526], [23, 548, brass, 'metal'], [0, 558]]);
    k.add(new THREE.CylinderGeometry(34, 35, 16, 9).rotateX(Math.PI / 2).translate(x, 490, 50), 'metal', brass);
  }
  k.box([360, 16, 149], [0, 8, 84], 'metal', steel);
  for (let i = -3; i <= 3; i++) k.box([15, 4, 119], [i * 38, 15, 84], 'metal', ink);
  return finish(k);
}
