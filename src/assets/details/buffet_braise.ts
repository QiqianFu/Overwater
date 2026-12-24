import { SphereGeometry } from 'three/webgpu';
import { size, Dish, iron, steel, brass } from './buffet/forms';

export const meta = size(586, 506, 465);

export function build() {
  const k = new Dish(774);
  k.turn([0, 0, 0], [[174, 0], [180, 13], [89, 31], [85, 73],
    [236, 194], [251, 203], [248, 216], [215, 216], [208, 192]], 'metal', brass, 12);
  k.turn([0, 192, 0], [[208, 0], [0, 0]], 'glass', 0x803519, 12);
  for (const s of [-1, 1]) k.box([67, 24, 58], [s * 258, 201, 0], 'metal', iron);
  // Roll-back stainless cover, open to the aisle.
  const dome = new SphereGeometry(246, 10, 3, Math.PI, Math.PI, 0, Math.PI / 2);
  k.add(dome.translate(0, 212, 0), 'metal', steel);
  const inner = dome.clone().scale(0.98, 0.98, 0.98).translate(0, 4, 0);
  inner.setIndex(Array.from(inner.index!.array).reverse());
  inner.computeVertexNormals();
  k.add(inner, 'metal', 0x80786f);
  k.box([114, 28, 34], [0, 448, 12], 'metal', iron);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 80, z = 98 - Math.abs(i - 1.5) * 22;
    k.oval([x, 195, z], [39, 33, 78], k.shade(0xb3451c, 20), 5, 3, 0.28);
    k.leaf([x, 225, z], 38, 17, 8, 2 + k.random());
  }
  for (const x of [-94, 0, 94])
    k.oval([x, 195, -52], [57, 33, 69], k.shade(0xe48023, 19), 6, 2, x);
  return k.finish();
}
