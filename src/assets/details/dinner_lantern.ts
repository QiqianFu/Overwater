import type { AssetMeta } from '../kit';
import { Dish, gold } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.146,0.146], height: 0.279, overwater: false };
export function build() {
  const d = new Dish(133), bronze = 0x553128;
  d.turn(12,[0,0],[[61,0,bronze,'metal'],[68,10,gold,'metal'],[51,28,bronze,'metal'],
    [62,36,gold,'metal'],[54,42,bronze,'metal'],[66,169,0xffb441,'lamp'],
    [73,176,gold,'metal'],[69,187,bronze,'metal'],[53,193,gold,'metal'],
    [29,228,bronze,'metal'],[10,236,gold,'metal'],[0,237,bronze,'metal']]);
  for (let j=0; j<6; j++) {
    const a = j*Math.PI/3;
    d.beam([54*Math.sin(a),39,54*Math.cos(a)],[67*Math.sin(a),174,67*Math.cos(a)],6,7,'metal',bronze);
  }
  d.oval([0,244,0],[12,14,12],gold,8,4,0,0,'metal');
  d.cylinder(7,1,23,[0,255,0],'metal',bronze,8);
  return d.finish();
}
