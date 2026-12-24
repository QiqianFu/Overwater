import type { AssetMeta } from '../kit';
import { Dish, gold, ivory } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.27,0.27], height: 0.083, overwater: false };
export function build() {
  const d = new Dish(918);
  d.turn(15,[0,0],[[85,0,ivory],[134,19,ivory]]);
  for (let j=0;j<5;j++) {
    const y = 19+j*14;
    d.turn(15,[134,y],[[134,y+4,gold,'metal'],[j===4 ? 103 : 115,j===4 ? y-5 : y+4,ivory]]);
    if (j<4) d.turn(15,[115,y+4],[[134,y+14,ivory]]);
  }
  d.turn(15,[103,70],[[0,70,ivory]]);
  return d.finish();
}
