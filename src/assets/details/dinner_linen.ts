import type { AssetMeta, V3 } from '../kit';
import { Dish, ivory } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.078,0.23], height: 0.027, overwater: false };
export function build() {
  const d = new Dish(5), silver = 0xdbdad3;
  d.box([76,6,228],[0,3,0],'fabric',0x994132);
  for (let i=0;i<6;i++) {
    const p = (j: number, z: number): V3 => [-38+j*76/6, j%2 ? 11 : 6, z];
    d.face([p(i,114),p(i+1,114),p(i+1,-114),p(i,-114)],'fabric',d.tone(0xd46b3b));
  }
  for (const x of [-16,16]) {
    d.box([11,4,138],[x,13,28],'metal',silver);
    d.oval([x,13,94],[7,2,9],silver,6,3,0,0,'metal');
    d.box([9,3,11],[x,15,76],'metal',0xe9ad59);
  }
  d.box([20,4,12],[-16,14,-44],'metal',silver);
  for (const x of [-23,-18,-13,-8]) d.beam([x,14,-48],[x,18,-92],3,3,'metal',silver);
  d.oval([16,14,-66],[10,3,36],silver,9,4,0,0,'metal');
  d.box([77,5,38],[0,17.5,32],'fabric',ivory);
  for (const z of [19,45]) d.box([76,1.5,3],[0,20.75,z],'fabric',0xba812f);
  return d.finish();
}
