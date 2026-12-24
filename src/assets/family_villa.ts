import type { AssetMeta, Detail } from './kit';
import { build as buildBeach } from './beach_villa';

export const meta: AssetMeta = { footprint: [11, 17], height: 6.08, overwater: false };
// Both rooms and the shared veranda y = 0.35, beach step y = 0.175.

export function build(detail: Detail) {
  return buildBeach(detail, k => {
    k.roof(11.44, -5.76, 8.42, meta.height, true);
    k.deck(0, 10.94, 5.21, 8.15);
    k.box([10.46, 0.167, 0.37], [0, 0.0915, 8.315], 'wood', 0x986040);
    // The sliding doors and loungers are mirrored across the centre post.
    for (const hand of [-1, 1]) k.villaRoom(hand * 2.71, 5.4, 8.5, hand);
    k.post(0, 8.02);
    if (k.detail) {
      k.box([0.074, 3.033, 10.695], [0, 1.532, 0.189], 'wood', 0x4d3025);
      k.box([10.91, 0.098, 0.097], [0, 2.89, 8.02], 'wood', 0x502d24);
    }
  });
}
