import { Kit, type AssetMeta, type Detail } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [0.32, 0.32], height: 0.7, overwater: false };

export function build(detail: Detail) {
  const k = new Kit(), random = rng(509);
  const bronze = 0x48372d;
  k.cylinder(0.077, 0.073, 0.375, [0, 0, 0], 'wood', 0x59402c, [3, 8, 16][detail]);
  k.cylinder(detail ? 0.076 : 0.09, detail ? 0.076 : 0.09, 0.191, [0, 0.368, 0], 'lamp', 0xffd9a0, detail ? 8 : 3);
  k.cylinder(0.16, 0, 0.149, [0, 0.551, 0], 'metal', 0x965539, 8);
  if (detail) {
    for (const y of [0.36, 0.535]) k.cylinder(0.102, 0.102, 0.022, [0, y, 0], 'metal', bronze, 8);
    k.cylinder(0.157, 0.16, 0.012, [0, 0.542, 0], 'metal', 0x74432f, 8);
    const count = detail === 2 ? 12 : 8;
    for (let i = 0; i < count; i++) {
      const a = i * 2 * Math.PI / count;
      k.box([0.016, 0.167, 0.018], [0.084 * Math.sin(a), 0.448, 0.084 * Math.cos(a)],
        'wood', random() < 0.5 ? 0x61432f : 0x503625, a);
    }
  }
  if (detail === 2) {
    k.cylinder(0.09, 0.088, 0.064, [0, 0.001, 0], 'metal', bronze, 16);
    k.cylinder(0.081, 0.082, 0.009, [0, 0.334, 0], 'metal', 0xa97347, 16);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      k.beam([0.155 * Math.sin(a), 0.557, 0.155 * Math.cos(a)], [0.009 * Math.sin(a), 0.693, 0.009 * Math.cos(a)], 0.005, 0.004, 'metal', 0x78452d);
    }
  }
  return k.merge();
}
