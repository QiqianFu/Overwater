import type { AssetMeta } from '../kit';
import { Villa, ebony, chrome, red } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.052, 0.182], height: 0.023, overwater: false };

export function build() {
  const k = new Villa();
  k.round([.052,.019,.182],[0,.0095,0],'paint',ebony,.008);
  for(let i=0;i<24;i++) if(i<9||i>14)
    k.box([.01,.003,.011],[.014*(i%3-1),.0205,-.073+Math.floor(i/3)*.021],'paint',i===0?red:i<6?chrome:0x685f5a);
  k.cylinder(.016,.015,.004,[0,.019,.0005],'metal',chrome,12);
  return k.merge();
}
