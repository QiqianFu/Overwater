import type { AssetMeta } from '../kit';
import { Dish } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.32, 0.264], height: 0.094, overwater: false };
export function build() {
  const d = new Dish(100);
  d.plate(160,0.82);
  d.leaf(0,14.4,0,252,180,0.13);
  d.turn(10,[41,16],[[51,40,0xffedc4],[38,68,0xffedc4],[0,80,0xfff6df]],-55,0,1.13);
  // Fan of cut mango cheeks and coconut cream.
  for (let i = -2; i <= 2; i++) {
    const x = 57 - 5*i*i;
    d.oval([x,32,27*i],[55,18,16],d.tone(i%2 ? 0xf7a814 : 0xf8c012,6),7,4,i*0.163);
    d.ribbon([[x-38,45,23*i],[x-12,51,27*i],[x+11,50,24*i]],3,0xffdf69);
  }
  for (let j = -1; j <= 1; j++) {
    const x = -55 + 16*j;
    d.ribbon([[x-7,55,49],[x+3,76,19],[x,80,0],[x-4,76,-22],[x+4,55,-48]],7,0xfffdf0);
    d.leaf(-56,80,0,35,16,j*1.2);
  }
  return d.finish();
}
