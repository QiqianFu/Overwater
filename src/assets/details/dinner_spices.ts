import type { AssetMeta } from '../kit';
import { Dish, gold, ivory } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.342,0.15], height: 0.225, overwater: false };
export function build() {
  const d = new Dish(937);
  d.box([340,14,146],[0,7,0],'wood',0x793824);
  for (const [x,z,h,spice] of [[-111,12,151,0xce4a1a],[0,-15,198,0xffb322],[111,6,175,0x75442c]]) {
    d.turn(9,[0,14],[[44,14,0x908068,'glass'],[49,28,0xc6ae87,'glass'],[49,h-30,spice,'glass'],
      [35,h-17,0x967150,'glass'],[35,h-9,0xbfa47d,'glass'],[43,h-8,gold,'metal'],
      [43,h+8,0x6b3b24,'wood'],[0,h+10,0xab7047,'wood']],x,z);
    d.box([36,30,4],[x,h*0.54,z+48],'fabric',ivory);
  }
  return d.finish();
}
