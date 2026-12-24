import type { AssetMeta, V3 } from '../kit';
import { Villa, pi } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[.116,.175],height:.005,overwater:false};
export function build() {
  const k=new Villa();
  for(const s of [-1,1]) {
    const p=(i:number,u:number):V3=>[s*u*(.004+.052*Math.sin(i*pi/12)),.004*(1-u),.014*i-.084];
    for(let j=0;j<12;j++) {
      const face=[p(j,0),p(j+1,0),p(j+1,1),p(j,1)];
      k.face(s<0?face.reverse():face,'paint',k.tone(s>0?0x226167:0x28545b,3));
    }
  }
  k.box([.001,.001,.161],[0,.0043,0],'paint',0x66939a);
  return k.merge();
}
