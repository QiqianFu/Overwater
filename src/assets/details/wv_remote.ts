import type { AssetMeta } from '../kit';
import { Villa, black } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.056,0.181],height:0.026,overwater:false};
export function build() {
  const k=new Villa();
  k.soft([.055,.018,.18],[0,.009,0],'paint',black,.008);
  for(let i=0;i<12;i++) k.box([.01,.004,.009],[(i%3-1)*.014,.02,.015+Math.floor(i/3)*.017],'paint',0x888184);
  k.cylinder(.017,.016,.005,[0,.018,-.024],'paint',0x787675);
  k.cylinder(.007,.007,.004,[-.014,.018,-.064],'paint',0xbd3a31);
  return k.merge();
}
