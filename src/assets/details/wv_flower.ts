import type { AssetMeta } from '../kit';
import { Villa, pi } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.144,0.144],height:0.057,overwater:false};
export function build() {
  const k=new Villa();
  for(let j=0;j<5;j++){
    const a=2*pi*j/5;
    k.beam([0,.008,0],[.054*Math.cos(a),.027,.054*Math.sin(a)],.044,.011,'foliage',j%2?0xd82a31:0xb90a25);
    k.cylinder(.022,.017,.014,[.044*Math.cos(a),.021,.044*Math.sin(a)],'foliage',0xd01d2b,7);
  }
  k.cylinder(.015,.008,.046,[0,0,0],'foliage',0xffbf34);
  return k.merge();
}
