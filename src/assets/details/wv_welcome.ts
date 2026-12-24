import type { AssetMeta } from '../kit';
import { Villa, brass, ink } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.153,0.089],height:0.106,overwater:false};
export function build() {
  const k=new Villa();
  for(const s of [-1,1]){
    k.beam([0,.002,.043*s],[0,.104,0],.148,.003,'paint',0x376995);
    for(let j=0;j<4;j++) k.box([j?.073:.107,.002,.003],[0,.044+j*.011,s*(.028-.00464*j)],'paint',j?ink:brass);
  }
  return k.merge(0,-.001417387,0);
}
