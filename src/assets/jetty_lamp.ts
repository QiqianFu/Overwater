import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit, type AssetMeta, type Detail } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [0.36, 0.36], height: 1, overwater: false };
// The foot sits on the jetty planks at local y = 0.

export function build(detail: Detail) {
  const k = new Kit(), random = rng(507);
  const teak = 0x533c2a, bronze = 0x47372e, copper = 0x91533a;
  if (detail === 2) {
    k.add(new RoundedBoxGeometry(0.166, 0.574, 0.166, 1, 0.005).translate(0, 0.296, 0), 'wood', teak);
    k.box([0.19, 0.048, 0.19], [0, 0.024, 0], 'metal', bronze);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      k.cylinder(0.009, 0.009, 0.008, [0.085 * Math.sin(a), 0.045, 0.085 * Math.cos(a)], 'metal', 0x9b7951);
    }
  } else {
    k.box([0.166, 0.583, 0.166], [0, 0.2915, 0], 'wood', teak);
  }
  // goes on below the planks: most of these lamps are bolted to the side of a jetty
  k.box([0.15, 0.34, 0.15], [0, -0.17, 0], 'wood', teak);
  const width = detail ? 0.164 : 0.204;
  k.box([width, 0.238, width], [0, 0.69, 0], 'lamp', 0xffd9a0);
  if (detail) {
    for (const y of [0.579, 0.801]) k.box([0.223, 0.029, 0.223], [0, y, 0], 'metal', bronze);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) k.box([0.026, 0.213, 0.026], [s * 0.093, 0.69, t * 0.093], 'wood', teak);
      for (const p of [-0.032, 0.032]) {
        const stain = random() > 0.5 ? 0x62432d : 0x513827;
        k.box([0.016, 0.211, 0.023], [p, 0.69, s * 0.093], 'wood', stain);
        k.box([0.023, 0.211, 0.016], [s * 0.093, 0.69, p], 'wood', stain);
      }
    }
  }
  k.hipRoof(0.36, 0.36, 0.18, 0, [0, 0.82, 0], 'metal', copper, 0.014);
  if (detail === 2) {
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
      k.beam([s * 0.175, 0.824, t * 0.175], [s * 0.004, 0.996, t * 0.004], 0.009, 0.007, 'metal', 0x76442f);
    }
  }
  return k.merge();
}
