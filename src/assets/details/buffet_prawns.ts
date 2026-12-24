import { CatmullRomCurve3, Vector3, TubeGeometry } from 'three/webgpu';
import { size, Dish, steel } from './buffet/forms';

export const meta = size(550, 380, 136);

export function build() {
  const k = new Dish(917);
  k.turn([0, 0, 0], [[213, 0], [275, 75], [261, 83], [250, 67]], 'metal', steel, 12, 0.69);
  k.turn([0, 0, 0], [[250, 67], [180, 89], [0, 99]], 'glass', 0xd3edee, 12, 0.69);
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 142, y = i === 1 ? 102 : 91;
    const path = new CatmullRomCurve3([[-48, 1, -45], [6, 3, -64], [52, 1, -18],
      [45, 0, 37], [5, -3, 70]].map(([a, b, c]) => new Vector3(x + a, y + b, c)));
    const shell = new TubeGeometry(path, 6, 23, 5);
    const vertices = shell.attributes.position;
    // Narrow the curled tail and close it under the two fins.
    for (let j = 4; j <= 6; j++) {
      const centre = path.getPointAt(j / 6);
      for (let v = 6 * j; v < 6 * (j + 1); v++) {
        const p = new Vector3().fromBufferAttribute(vertices, v).lerp(centre, [0.08, 0.28, 0.84][j - 4]);
        vertices.setXYZ(v, p.x, p.y, p.z);
      }
    }
    k.add(shell, 'paint', k.shade(0xff7141, 22));
    k.oval([x - 38, y, -47], [39, 25, 27], 0xf86132, 6, 3, 0.37);
    k.oval([x - 55, y + 20, -41], [5, 6, 6], 0x372329, 5, 2);
    for (const s of [-1, 1])
      k.leaf([x + 11, y - 5, 68], 49, 32, 13, 3.47 + s * 0.4, 0xe74926);
  }
  for (const s of [-1, 1]) {
    k.leaf([s * 75, 87, 79], 88, 44, 27, -1.2 * s);
    k.oval([s * 69, 94, -43], [24, 19, 29], 0xfce04b, 5, 2);
  }
  return k.finish();
}
