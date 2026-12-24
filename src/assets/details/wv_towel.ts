import type { AssetMeta, V3 } from '../kit';
import { Villa, silk } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[.43,.15],height:.148,overwater:false};
export function build() {
  const k=new Villa();
  for(let i=0;i<5;i++) {
    const x=-.205+i*.082;
    k.pipe([[x,.073,0],[x+.082,.073,0]],.073,i%2?silk:0xcbb28d,1,16,'fabric');
  }
  for(const s of [-1,1]) {
    const p=(i:number,r:number,x:number):V3=>[x*s,.073+r*Math.cos(i*s*Math.PI/8),r*Math.sin(i*s*Math.PI/8)];
    for(let i=0;i<16;i++) k.face([[.205*s,.073,0],p(i,.073,.205),p(i+1,.073,.205)],'fabric',0xb6a087);
    for(let i=0;i<40;i++) {
      const r=.008+i*.0014;
      k.face([p(i,r-.005,.205),p(i,r+.005,.206),p(i+1,r+.0064,.206),p(i+1,r-.0036,.205)],'fabric',silk);
    }
  }
  return k.merge();
}
