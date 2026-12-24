import type { AssetMeta } from '../kit';
import { Dish, gold, ivory } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.158,0.064], height: 0.124, overwater: false };
export function build() {
  const d = new Dish(890);
  d.box([105,13,60],[0,6.5,0],'wood',0x65341c);
  d.cylinder(6,5,57,[0,13,-8],'metal',gold);
  d.box([154,83,9],[0,80,0],'wood',0x7b4025);
  d.box([142,71,3],[0,80,5],'paint',ivory);
  return d.finish();
}
