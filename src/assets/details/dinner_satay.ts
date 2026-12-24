import type { AssetMeta } from '../kit';
import { Dish, ivory } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.346, 0.27], height: 0.06, overwater: false };
export function build() {
  const d = new Dish(322);
  d.plate();
  d.leaf(-6,14.5,0,248,183,0.15);
  for (let j = -1; j <= 1; j++) {
    const z = 42*j - 14, angle = j*0.095;
    d.box([242,5,5],[2,33,z],'wood',0xe4bc79,angle);
    for (let i = 0; i < 3; i++) {
      const x = i*52 - 78;
      const p = z - (x-2)*Math.tan(angle);
      d.oval([x,33,p],[30,16,18],d.tone(0xdb7424,19),5,3,angle + d.random()*0.25);
      d.ribbon([[x-5,44,p-11],[x,49.5,p],[x+6,44,p+11]],4,0x753010);
    }
  }
  d.turn(10,[0,14],[[27,14,ivory],[37,48,ivory],[32,48,0xf6c073],[30,41,ivory],[0,41,0xac5021,'glass']],74,56);
  for (const a of [0.1,1.2,2.7]) d.leaf(74,42,56,25,9,a);
  return d.finish();
}
