import type { AssetMeta } from '../kit';
import { Dish, gold, copper, ivory } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.108,0.108], height: 0.162, overwater: false };
export function build() {
  const d = new Dish(291);
  d.turn(16,[0,0],[[42,0,copper,'metal'],[54,9,copper,'metal'],[51,14,gold,'metal'],
    [39,19,copper,'metal'],[38,29,gold,'metal'],[35,29,gold,'metal'],
    [35,113,ivory,'lamp'],[32,117,0xffebb4,'lamp'],[20,108,0xffda95,'lamp'],[0,107,0xfdad50,'lamp']]);
  d.cylinder(2,1,15,[0,107,0],'wood',0x352220,5);
  d.oval([1,130,0],[9,17,9],0xff9427,8,4,0,-0.07,'lamp');
  d.oval([4,144,0],[5,17,5],0xffda66,6,3,0,-0.19,'lamp');
  return d.finish();
}
