import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type Mat, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [3.6, 12], height: 3.18, overwater: true };
// Main deck y = 0.82 (0.83 on planks), swim steps y = 0.43 (0.45 on planks). The transom is forward of the engines.

const white = 0xf5f4ea, pearl = 0xdde4df, blue = 0x123957, aqua = 0x23999e;
const glass = 0x173d48, rubber = 0x202930, inox = 0xabbdbf, teak = 0xbb8956;
type Finish = [Mat, number];

export function build(detail: Detail): THREE.BufferGeometry {
  const k = new Kit(), near = detail === 2, random = rng(812);
  // Each ring runs anticlockwise looking back along the loft axis (+z or +y).
  function loft(rings: V3[][], finish: (span: number, edge: number) => Finish, cap: Finish, vertical = false) {
    const n = rings[0].length;
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1], b = rings[i];
      for (let j = 0; j < n; j++) {
        const t = (j + 1) % n;
        k.face([a[j], a[t], b[t], b[j]], ...finish(i - 1, j));
      }
    }
    // The hull section is concave across the cockpit.
    for (const end of [0, rings.length - 1]) {
      const r = rings[end];
      const shape = r.map(([x, y, z]) => new THREE.Vector2(x, vertical ? -z : y));
      for (const tri of THREE.ShapeUtils.triangulateShape(shape, [])) {
        k.face((end ? tri : tri.reverse()).map(i => r[i]), ...cap);
      }
    }
  }

  // z, half beam, sheer height, keel. Keep the hard chine all the way to the stem.
  const stations = [
    [-5.04, 1.61, 1.04, -0.66], [-4.3, 1.69, 1.06, -0.7], [-3, 1.75, 1.07, -0.72],
    [-1.5, 1.78, 1.08, -0.72], [0, 1.78, 1.1, -0.72], [1, 1.77, 1.12, -0.68],
    [2, 1.73, 1.16, -0.63], [3, 1.63, 1.21, -0.53], [3.7, 1.49, 1.26, -0.42],
    [4.35, 1.27, 1.32, -0.25], [4.95, 0.96, 1.39, -0.02], [5.5, 0.56, 1.46, 0.25],
    [6, 0.045, 1.54, 0.69],
  ];
  const sections = [[0, 4, 8, 12], [0, 2, 4, 6, 8, 10, 12], stations.map((_, i) => i)][detail];
  const paint = (c: number): Finish => ['paint', c];
  const side: Finish[] = detail === 0 ? [paint(blue), paint(white)] :
    [paint(blue), paint(blue), paint(aqua), paint(white), paint(rubber), paint(white), paint(pearl)];
  const hull = sections.map(i => {
    const [z, w, h, keel] = stations[i];
    const chine = Math.max(keel + 0.09, -0.14 + Math.max(z - 2, 0) * 0.095);
    const p = (x: number, y: number): V3 => [x, y, z];
    const inside = w - Math.min(0.145, w * 0.45);
    const half = detail === 0 ? [p(w * 0.87, chine + 0.12), p(w+0.02, h)] : [
      p(w * 0.84, chine), p(w * 0.9, chine + 0.19), p(w * 0.91, chine + 0.26),
      p(w, h - 0.1), p(w + 0.02, h - 0.04), p(inside, h), p(inside, 0.82),
    ];
    return [p(0, keel), ...half, ...half.slice().reverse().map(([x, y]) => p(-x, y))];
  });
  loft(hull, (_, j) => j === side.length ? paint(detail ? teak : pearl) :
    side[Math.min(j, 2 * side.length - j)], paint(pearl));

  // Horizontal rings with clipped corners for moulded GRP parts.
  function ring(y: number, w: number, aft: number, fore: number, bevel = 0, x = 0): V3[] {
    const a = x - w, b = x + w, r = bevel;
    if (!r) return [[a, y, fore], [b, y, fore], [b, y, aft], [a, y, aft]];
    return [[a+r,y,fore], [b-r,y,fore], [b,y,fore-r], [b,y,aft+r],
      [b-r,y,aft], [a+r,y,aft], [a,y,aft+r], [a,y,fore-r]];
  }
  const cut = near ? 0.19 : 0;
  const cabin = [ring(0.81, 1.31, -3.8, 3.23, cut), ring(1.56, 1.34, -3.8, 3.12, cut),
    ring(2.61, 1.2, -3.73, 2.32, cut)];
  loft(cabin, i => i ? ['glass', glass] : paint(white), paint(pearl), true);
  const roof = [ring(2.59, 1.46, -4.18, 2.64, cut), ring(2.76, 1.46, -4.18, 2.64, cut)];
  if (near) roof.push(ring(2.82, 1.31, -4.05, 2.51, cut));
  loft(roof, i => paint(i ? white : pearl), paint(white), true);

  for (const s of [-1, 1]) {
    const x = s * 0.56;
    const cowl = (y: number, w: number, z: number) => ring(y, w, z, -5.14, near ? 0.09 : 0, x);
    if (!detail) {
      k.box([0.66, 1.87, 1.02], [x, 0.405, -5.49], 'metal', rubber);
      continue;
    }
    const motor = [cowl(0.49, 0.245, -5.86), cowl(0.84, 0.345, -5.99),
      cowl(1.29, 0.32, -6), cowl(1.39, 0.25, -5.91)];
    loft(motor, i => ['metal', [0x333f47, rubber, 0x404c55][i]], ['metal', rubber], true);
    k.beam([x, -0.55, -5.66], [x, 0.55, -5.48], 0.24, 0.41, 'metal', rubber);
    k.box([0.4, 0.35, 0.33], [x, 0.62, -5.12], 'metal', 0x434e54);
    k.box([0.57, 0.15, 0.76], [1.27*s, 0.355, -5.39], 'paint', white);
    for (const z of [-3.6, -2.15, -0.7, 0.75, 2.14]) {
      k.beam([1.345*s, 1.52, z], [1.205*s, 2.61, z], z === 2.14 ? 0.13 : 0.075,
        0.055, 'paint', z === 2.14 || z === -3.6 ? white : rubber);
    }
    k.beam([1.33*s, 1.55, 3.1-cut], [1.2*s, 2.6, 2.31-cut], 0.105, 0.095, 'paint', white);
    k.box([0.055, 0.09, 6.66], [1.34*s, 1.53, -0.34], 'paint', blue);
    let last: V3 | undefined;
    for (const i of near ? [5, 6, 7, 8, 9, 10, 11, 12] : [6, 8, 10, 12]) {
      const [z, w, h] = stations[i];
      const top: V3 = [s*w*0.95, h+0.48, z-0.025];
      if (last) k.beam(last, top, 0.043, 0.043, 'metal', inox);
      if ((near ? i%2 : i !== 8) || i === 12) {
        k.beam([top[0], h-0.055, top[2]], top, 0.036, 0.036, 'metal', inox);
      }
      last = top;
    }
    if (!near) continue;

    k.box([0.365, 0.08, 0.64], [x, -0.13, -5.59], 'metal', rubber);
    k.add(new THREE.CylinderGeometry(0.08, 0.12, 0.46, 10).rotateX(Math.PI / 2)
      .translate(x, -0.43, -5.69), 'metal', inox);
    for (let i = 0; i < 3; i++) {
      k.add(new THREE.BoxGeometry(0.105, 0.2, 0.036).rotateY(0.5).translate(0, 0.126, 0)
        .rotateZ(i * Math.PI * 2 / 3).translate(x, -0.43, -5.86), 'metal', inox);
    }
    k.box([0.45, 0.046, 0.02], [x, 1.03, -5.99], 'paint', aqua);
    for (let j = 0; j < 4; j++) {
      k.box([0.117, 0.018, 0.71], [s * (1.075 + j*0.13), 0.438, -5.39], 'wood',
        random() < 0.5 ? teak : 0xba8351);
    }
    // Silver window reveals, rub strip and grab rail.
    k.box([0.064, 0.054, 5.99], [1.21*s, 2.55, -0.71], 'metal', inox);
    k.box([0.06, 0.044, 6.51], [1.46*s, 2.65, -0.77], 'paint', blue);
    k.box([0.11, 0.08, 0.21], [1.38*s, 2.81, 1.87], 'paint', s < 0 ? 0x185049 : 0x732c30);
    k.box([0.12, 0.06, 0.23], [1.38*s, 2.771, 1.87], 'metal', inox);
    for (const z of [-3.1, -1.4, 0.3, 2]) {
      k.box([0.042, 0.13, 0.39], [s*1.34, 1.33, z], 'metal', inox);
      k.box([0.018, 0.075, 0.33], [s*1.366, 1.33, z], 'glass', glass);
    }
    for (const [z, u, y] of [[-4.61, 1.568, 1.045], [-0.7, 1.704, 1.085]]) {
      k.box([0.076, 0.08, 0.16], [u*s, y+0.018, z], 'metal', inox);
      k.box([0.08, 0.04, 0.35], [u*s, y+0.07, z], 'metal', inox);
    }
    // Aft boarding grips beside the cabin door.
    k.box([0.05, 0.72, 0.047], [0.779*s, 1.599, -3.935], 'metal', inox);
    for (const y of [1.257, 1.941]) {
      k.box([0.041, 0.04, 0.205], [0.779*s, y, -3.841], 'metal', inox);
    }
    // Rear boarding door with raised jambs.
    k.box([0.085, 1.76, 0.125], [0.46*s, 1.72, -3.8], 'paint', white);
    k.beam([s*0.51, 1.59, 3.12], [s*0.29, 2.09, 2.745], 0.032, 0.043, 'metal', rubber);
  }
  if (!detail) {
    k.cylinder(0.32, 0, 0.43, [0,2.75,0.9], 'paint', white, 4);
  } else {
    k.beam([0, 1.54, 3.13], [0, 2.61, 2.317], 0.074, 0.068, 'paint', white);
    k.box([0.92, 1.69, 0.12], [0, 1.69, -3.79], 'paint', pearl);
    k.box([0.76, 0.85, 0.05], [0, 2.036, -3.85], 'glass', glass);
    k.cylinder(0.13, 0.13, 0.22, [0, 2.74, 0.9], 'metal', inox);
    k.cylinder(0.34, 0.3, 0.23, [0, 2.95, 0.9], 'paint', white, near ? 16 : 6);
  }
  if (near) {
    k.box([0.113, 0.039, 0.04], [0, 2.02, 5.975], 'metal', inox);
    k.box([0.065, 0.21, 0.052], [0.352, 1.45, -3.87], 'metal', inox);
    k.box([0.96, 0.085, 0.89], [0, 0.849, 4.08], 'paint', pearl);
    k.box([0.82, 0.03, 0.74], [0, 0.9, 4.08], 'glass', glass);
    k.cylinder(0.14, 0.1, 0.19, [0, 0.818, 5.16], 'metal', inox);
    for (let i = -12; i <= 12; i++) {
      k.box([0.116, 0.013, 1.14], [i*0.122, 0.825, -4.429], 'wood',
        [0xb28051, teak, 0xc38f5c][Math.floor(random()*3)]);
    }
    // Shorten the foredeck planks where they meet the curved inner bulwark.
    for (let i = -10; i <= 10; i++) {
      const x = i*0.125, outer = Math.abs(x)+0.061;
      let z = 3.25;
      for (let j = 8; j < stations.length; j++) {
        const [a, wa] = stations[j-1], [b, wb] = stations[j];
        if (wb-0.15 <= outer) {
          z = a + (b-a)*(wa-0.15-outer)/(wa-wb);
          break;
        }
      }
      k.box([0.119, 0.012, z-3.25], [x, 0.825, (z+3.25)/2], 'wood',
        [0xb28051, teak, 0xc38f5c][Math.floor(random()*3)]);
    }
    for (const z of [-2.72, -0.5]) {
      k.box([1.12, 0.1, 0.76], [0, 2.85, z], 'paint', pearl);
      k.box([0.98, 0.035, 0.63], [0, 2.91, z], 'glass', glass);
    }
  }
  return k.merge();
}
