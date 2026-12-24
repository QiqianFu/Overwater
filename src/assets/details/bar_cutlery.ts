import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta } from '../kit';
import { brass, china, finish, steel, teal } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.114, 0.251], height: 0.027, overwater: false };

export function build() {
  const k = new Kit();
  k.box([108, 9, 248], [0, 4.5, 0], 'fabric', china);
  k.box([96, 6, 214], [-3, 10, -12], 'fabric', 0xebe1c9);
  for (const x of [-50, 45]) {
    k.add(new THREE.CylinderGeometry(4.7, 4.7, 212, 8).rotateX(Math.PI / 2)
      .translate(x, 9, -12), 'fabric', china);
  }
  for (const z of [101, 110]) k.box([98, 3, 3], [0, 9, z], 'fabric', 0xcebb93);
  for (const x of [-23, 21]) {
    k.beam([x, 15, 100], [x, 17, -5], 14, 8, 'metal', steel);
    k.box([16, 10, 7], [x, 16, 26], 'metal', brass);
  }
  k.box([16, 5, 103], [24, 16, -54], 'metal', steel);
  k.box([8, 4, 56], [-23, 17, -28], 'metal', steel);
  k.box([25, 5.5, 19], [-23, 18, -59], 'metal', steel);
  for (let i = 0; i < 4; i++) k.beam([-33.5 + i * 7, 18, -67], [-33.5 + i * 7, 24, -105], 3.6, 3, 'metal', steel);
  k.box([103, 5, 13], [-2, 20, 64], 'fabric', teal);
  for (const x of [-52, 49]) k.box([6, 14, 12], [x, 12, 64], 'fabric', teal);
  return finish(k);
}
