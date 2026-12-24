import type { AssetMeta } from '../kit';
import { Villa, black, ink } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.379,0.567],height:0.102,overwater:false};
export function build() {
  const k=new Villa();
  for(const x of [-.093,.093]){
    k.soft([.169,.016,.546],[x,.008,0],"paint",0x13667a,.006);
    for(const s of [-1,1]) k.beam([x+s*.078,.028,-.269],[x+s*.058,.027,.197],.012,.026,'paint',ink);
    k.turned(x,.016,.127,[[0,0],[.051,0],[.054,.043],[.039,.067],[0,.067]],"paint",black,10,1.97);
    k.box([.067,.013,.072],[x,.081,.157],'paint',0x343035);
  }
  return k.merge();
}
