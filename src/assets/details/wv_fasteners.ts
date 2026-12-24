import type { AssetMeta } from '../kit';
import { Villa } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[.111,.016],height:.0017,overwater:false};
export function build() {
  const k=new Villa();
  for(const s of [-1,1]){
    k.cylinder(.007,.005,.001,[.047*s,0,0],'metal',0x342622,6);
    k.box([.006,.0006,.0014],[.047*s,.0013,0],'metal',0x958579,.43*s);
  }
  return k.merge();
}
