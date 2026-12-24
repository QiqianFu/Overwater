import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta } from '../kit';
import { rng } from '../../spike/geometry';
import { brass, finish, steel, tau, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.342, 0.304], height: 0.391, overwater: false };

export function build() {
  const k = new Kit(), random = rng(693);
  turn(k, 0, 0, 12, 'metal', steel, [[91, 0], [101, 10], [143, 198], [147, 208, brass],
    [138, 208], [132, 175, 0x758d94], [0, 175, 0x8cbbc8, 'glass']]);
  for (const s of [-1, 1])
    k.add(new THREE.TorusGeometry(28, 5, 4, 7).rotateY(Math.PI / 2).translate(s * 131, 137, 0), 'metal', brass);
  turn(k, 0, 0, 12, 'glass', 0x24452a, [[49, -26], [48, 59], [41, 77], [21, 104],
    [17, 128, brass, 'metal'], [19, 196, 0xe5bd6c, 'metal'], [21, 210, brass, 'metal'], [0, 210, brass, 'metal']],
    g => g.rotateZ(-0.36).translate(23, 177, 2));
  for (let i = 0; i < 8; i++) {
    const a = tau * i / 8;
    k.add(new THREE.BoxGeometry(42, 37, 41).rotateX(random()).rotateY(a + random())
      .translate(92 * Math.sin(a), 185 + 7 * random(), 92 * Math.cos(a)), 'glass', i % 2 ? 0xceeff4 : 0xa1ced8);
  }
  return finish(k);
}
