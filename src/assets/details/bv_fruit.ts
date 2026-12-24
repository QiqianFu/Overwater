import type { AssetMeta } from '../kit';
import { Villa, espresso, red, teak } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.302, 0.302], height: 0.176, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[0,0],[.069,0],[.15,.048],[.147,.055],[.071,.012],[0,.012]],'wood',teak,12);
  for(let i=0;i<6;i++) {
    const a=i*1.257;
    k.oval([.085,.084,.083],[i<5?.075*Math.sin(a):0,i<5?.059:.074,i<5?.075*Math.cos(a):0],
      'foliage',[red,0xe9a322,0x90ad38,0xffba24,0xb9b535,0xc54024][i],8);
  }
  k.cylinder(.003,.002,.017,[0,.116,0],'wood',espresso,6);
  return k.merge();
}
