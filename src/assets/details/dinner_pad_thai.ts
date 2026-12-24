import type { AssetMeta, V3 } from '../kit';
import { Dish, ivory } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.346, 0.27], height: 0.102, overwater: false };
export function build() {
  const d = new Dish(220);
  d.plate();
  d.turn(10,[108,14],[[68,49,0xbe6127],[0,66,0xe68e39]],-8,0,0.77);
  // Loose flat rice noodles crossing in irregular loops on the brown glaze.
  for (let j = 0; j < 11; j++) {
    const path: V3[] = [];
    for (let i = 0; i < 9; i++) {
      const t = i*0.51+j*1.3, r = 0.19 + j*0.072 + 0.12*Math.sin(3.1*t+j);
      path.push([-8+108*r*Math.cos(t),68 - 49*r*r + d.random()*3,83*r*Math.sin(t)]);
    }
    d.ribbon(path,8,d.tone(j%3 ? 0xf4b760 : 0xe27a2e));
  }
  for (const s of [-1,1]) {
    // Coral and cream bands of curled prawns.
    for (let i = 0; i < 4; i++) {
      const a = i*1.04-1.2;
      d.oval([s*(36+21*Math.cos(a))-9,66-7*Math.cos(a),s*21*Math.sin(a)],
        [12-i,10-i,15],i%2 ? 0xffaf7a : 0xed5625,5,2,-a);
    }
    d.ribbon([[-82,38,30*s],[-14,73,-9*s],[64,44,-32*s]],5,0x64972e);
  }
  d.turn(9,[0,14],[[27,14,0x548422],[27,26,0x6b9421],[23,27,ivory],[0,27,0xd5e364]],93,56);
  for (const a of [0,2.2,4.1]) d.leaf(-6,69,0,44,17,a);
  return d.finish();
}
