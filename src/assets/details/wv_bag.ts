import type { AssetMeta } from '../kit';
import { Villa, cedar } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.454,0.234],height:0.533,overwater:false};
export function build() {
  const k=new Villa();
  k.turned(0,0,0,[[0,0],[.161,0],[.204,.089],[.224,.298],[.207,.298],[.176,.062],[0,.029]],'weave',0xc3a175,12,.51);
  for(const s of [-1,1]) {
    k.pipe([[-.098,.273,s*.095],[-.078,.459,s*.077],[0,.511,s*.072],[.078,.459,s*.077],[.098,.273,s*.095]],.012,cedar,10,5,'weave');
    k.box([.089,.047,.012],[0,.174,s*.106],'weave',0x784530);
  }
  return k.merge();
}
