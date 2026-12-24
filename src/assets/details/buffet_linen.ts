import { CylinderGeometry } from 'three/webgpu';
import { size, Dish, cream, steel, brass } from './buffet/forms';

export const meta = size(432, 322, 98);

export function build() {
  const k = new Dish(241);
  k.box([404, 16, 294], [0, 8, 0], 'wood', 0x74402a);
  for (const s of [-1, 1]) {
    k.box([14, 52, 294], [209 * s, 26, 0], 'wood', 0x9e633f);
    k.box([432, 52, 14], [0, 26, s * 154], 'wood', 0x804531);
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * 78, z = k.random() * 28 - 14;
    const roll = new Dish();
    roll.turn([0, 0, 0], [[0, -124], [35, -124], [35, 120], [27, 123], [0, 114]], 'fabric', cream, 8);
    k.add(roll.merge().rotateX(Math.PI / 2).translate(x, 53, z), 'fabric', k.shade(cream));
    k.add(new CylinderGeometry(37, 37, 26, 8, 1, true).rotateX(Math.PI / 2).translate(x, 53, z), 'metal', brass);
    k.box([12, 6, 173], [x, 90, z + 22], 'metal', steel);
  }
  return k.finish();
}
