import type { AssetMeta } from '../kit';
import { Dish } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.093,0.093], height: 0.226, overwater: false };
export function build() {
  const d = new Dish(21), crystal = 0xcedee2, wine = 0x8c2438;
  d.turn(14,[0,0],[
    [39,0,0x8faebc,'glass'],[39,3,crystal,'glass'],[6,8,crystal,'glass'],
    [3.5,14,crystal,'glass'],[3.5,98,crystal,'glass'],[10,108,crystal,'glass'],
    [31,118,wine,'glass'],[43,137,wine,'glass'],[46,160,0xa32943,'glass'],
    [44,186,crystal,'glass'],[37,226,crystal,'glass'],[35,226,0xf4ffff,'glass'],
    [42,186,0x9fbcca,'glass'],[44,160,0x9fbcca,'glass'],[0,160,0x68152c,'glass'],
  ]);
  return d.finish();
}
