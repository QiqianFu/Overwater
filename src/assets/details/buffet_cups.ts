import { TorusGeometry } from 'three/webgpu';
import { size, Dish, cream } from './buffet/forms';

export const meta = size(440, 300, 135);

export function build() {
  const k = new Dish();
  k.box([440, 21, 300], [0, 10.5, 0], 'wood', 0x965e34);
  for (let i = 0; i < 6; i++) {
    const x = (i % 3 - 1) * 138 - 10, z = i < 3 ? -68 : 68;
    k.turn([x, 21, z], [[38, 0], [47, 109], [41, 109], [33, 28], [0, 18]], 'paint', cream, 7);
    k.add(new TorusGeometry(24, 7, 3, 5, Math.PI).rotateZ(-Math.PI / 2).translate(x + 43, 79, z), 'paint', cream);
  }
  return k.finish();
}
