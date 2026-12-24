import type { AssetMeta, V3 } from '../kit';
import { rng } from '../../spike/geometry';
import { Villa } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[.094,.39],height:.001,overwater:false};
export function build() {
  const k=new Villa(), random=rng(416);
  // Broken fibres along the grain, where wet shoes have taken off the stain.
  for(let i=0;i<8;i++) {
    const x=(i-3.5)*.011, z=(random()-.5)*.156, len=.032+random()*.174;
    const p=(j:number,s:number):V3=>[x+s*(.0003+random()*.0048),s===1?0:.00063,z+len*(j/8-.5)];
    let a=p(0,1),b=p(0,-1);
    for(let j=1;j<=8;j++){
      const c=p(j,1),d=p(j,-1);
      if(random()>.27||j===1) k.face([a,b,d,c],'wood',k.tone(i%3?0xbca18a:0x946f5e,18));
      a=c;b=d;
    }
  }
  return k.merge();
}
