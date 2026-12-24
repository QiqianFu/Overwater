import type { AssetMeta } from '../kit';
import { Villa, brass, ink, steel } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.18,0.11],height:0.061,overwater:false};
export function build() {
  const k=new Villa();
  k.box([.18,.026,.11],[0,.013,0],'wood',ink);
  for(let i=0;i<6;i++){
    const x=(i%3-1)*.053,z=i<3?-.026:.026;
    k.cylinder(.012,.02,.029,[x,.026,z],'metal',[0x843130,brass,0x46736f][i%3]);
    k.cylinder(.022,.022,.004,[x,.055,z],'metal',steel);
  }
  return k.merge();
}
