import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta } from '../kit';
import { china, finish, tau, teal, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.298, 0.344], height: 0.144, overwater: false };

export function build() {
  const k = new Kit();
  for (const s of [-1, 1]) {
    const x = s * 76, z = s * 6, y = 72 * Math.cos(Math.PI / 10);
    const place = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2).translate(x, y, z);
    turn(k, 0, 0, 10, 'fabric', china, [[0, -159], [68, -159], [72, -145], [72, 108],
      [72, 122, teal], [72, 129], [72, 134, teal], [72, 149], [66, 158], [0, 158]], place);
    const points = Array.from({ length: 26 }, (_, i) => {
      const r = 7 + i * 2.14, a = i * tau / 12;
      return new THREE.Vector3(x + r * Math.cos(a), y + r * Math.sin(a), z + 159);
    });
    k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 14, 4, 3), 'fabric', 0xcabfa6);
  }
  return finish(k);
}
