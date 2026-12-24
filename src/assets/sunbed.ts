import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit, type AssetMeta, type Detail, type Mat, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [0.75, 2], height: 0.73, overwater: false };
// Seat cushion top at y = 0.375. Backrest rises towards -z.

export function build(detail: Detail) {
  const k = new Kit(), random = rng(102);
  const teak = 0x9c6239, linen = 0xfffbef, pin = 0x957344;
  const hinge = -0.245, angle = 0.5;
  if (!detail) {
    // One side profile retains the air gap under the frame in forty triangles.
    const outline = [[-1, 0.26], [-0.835, 0], [-0.75, 0.15], [0.75, 0.15], [0.835, 0],
      [1, 0.26], [1, 0.375], [-0.21, 0.375], [-0.863, 0.729], [-0.916, 0.632], [hinge, 0.26]];
    const side = (x: number) => outline.map(([z, y]): V3 => [x, y, z]);
    const a = side(-0.375), b = side(0.375);
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length, cloth = i >= 5 && i < 10;
      k.face([a[i], b[i], b[j], a[j]], cloth ? 'fabric' : 'wood', cloth ? linen : teak);
    }
    for (const ids of [[0, 1, 2, 10], [2, 3, 10], [3, 4, 5, 10], [10, 5, 6, 7], [10, 7, 8, 9]]) {
      const cloth = ids[0] === 10;
      k.face(ids.map(i => a[i]), cloth ? 'fabric' : 'wood', cloth ? linen : teak);
      k.face([b[ids[0]], ...ids.slice(1).reverse().map(i => b[i])], cloth ? 'fabric' : 'wood', cloth ? linen : teak);
    }
    return k.merge();
  }
  // Measure the back panel and cushion in the same local frame around the hinge.
  function panel(w: number, h: number, d: number, x: number, y: number, z: number,
    tilted: boolean, mat: Mat, tint: number, radius = 0) {
    const g = radius && detail === 2 ? new RoundedBoxGeometry(w, h, d, 2, radius) : new THREE.BoxGeometry(w, h, d);
    k.add(g.translate(x, y, z).rotateX(tilted ? angle : 0).translate(0, 0.26, hinge), mat, tint);
  }
  panel(0.703, 0.11, 1.166, 0, 0.06, 0.62, false, 'fabric', linen, 0.033);
  panel(0.696, 0.11, 0.76, 0, 0.06, -0.387, true, 'fabric', linen, 0.033);
  const stain = () => [0xa26940, 0x965832, 0x9b6036, 0xad7244][Math.floor(random() * 4)];
  for (const s of [-1, 1]) {
    k.box([0.058, 0.104, 2], [s * 0.346, 0.2, 0], 'wood', stain());
    k.box([0.65, 0.091, 0.047], [0, 0.199, s * 0.973], 'wood', teak);
    for (const z of [-0.814, 0.82]) {
      k.box([0.065, 0.196, 0.081], [s * 0.312, 0.098, z], 'wood', stain());
    }
    panel(0.04, 0.055, 0.779, s * 0.29, -0.027, -0.384, true, 'wood', stain());
    k.beam([s * 0.274, 0.216, -0.874], [s * 0.274, 0.506, -0.755], 0.032, 0.047, 'wood', teak);
    if (detail === 2) {
      for (const z of [-0.814, hinge, 0.82]) {
        k.add(new THREE.CylinderGeometry(0.012, 0.012, 0.009, 10).rotateZ(Math.PI / 2)
          .translate(s * 0.37, 0.207, z), 'metal', pin);
      }
      for (let i = 0; i < 4; i++) {
        k.box([0.066, 0.032, 0.026], [s * 0.291, 0.204, -0.912 + i * 0.08], 'wood', 0x774629);
      }
    }
  }
  for (const back of [false, true]) {
    const n = detail === 2 ? (back ? 9 : 14) : 1;
    const pitch = (back ? -0.768 : 1.18) / n;
    for (let i = 0; i < n; i++) {
      panel(0.652, 0.024, Math.abs(pitch) - 0.013, 0, -0.004, pitch * (i + 0.5) + (back ? 0 : 0.012),
        back, 'wood', stain());
    }
  }
  return k.merge();
}
