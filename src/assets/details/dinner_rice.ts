import type { AssetMeta } from '../kit';
import { copper, Dish, gold, ivory } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.17, 0.17], height: 0.111, overwater: false };
export function build() {
  const d = new Dish(990);
  d.turn(16, [0,0], [[42,0,copper,'metal'], [50,12,copper,'metal'], [72,32,ivory],
    [83,63,ivory], [84,68,gold,'metal'], [77,68,ivory], [0,63,ivory]]);
  d.oval([0,62,0],[77,41,77],0xfff2cf,12,6);
  // Saffron grains scattered just above the dome.
  for (let i = 0; i < 12; i++) {
    const a = i*2.4, r = 20 + d.random()*48;
    d.oval([r*Math.cos(a),61 + 41*Math.sqrt(1-(r/77)**2),r*Math.sin(a)],
      [7,3.5,3], i%3 ? 0xf4bb47 : 0xe78724, 5, 2, a*0.36);
  }
  for (const a of [0.4,2.4,4.3]) d.leaf(9*Math.cos(a),102,-9*Math.sin(a),31,15,a);
  return d.finish();
}
