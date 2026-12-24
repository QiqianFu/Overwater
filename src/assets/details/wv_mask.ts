import type { AssetMeta } from '../kit';
import { Villa, black, ink } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.211,0.237],height:0.078,overwater:false};
export function build() {
  const k=new Villa();
  for(const s of [-1,1]) {
    k.soft([.097,.034,.079],[s*.05,.017,-.023],'paint',ink,.012);
    k.box([.085,.007,.065],[s*.05,.0375,-.023],'glass',0x71b9c1);
  }
  k.pipe([[-.092,.018,-.02],[-.086,.034,.071],[0,.055,.106],[.086,.034,.071],[.092,.018,-.02]],.009,0x2b343c,12,5);
  k.box([.032,.037,.034],[0,.019,.02],'paint',black);
  return k.merge();
}
