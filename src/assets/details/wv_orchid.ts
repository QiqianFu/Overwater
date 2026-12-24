import type { AssetMeta } from '../kit';
import { Villa, brass, pi } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[.59,.11],height:.41,overwater:false};
export function build() {
  const k=new Villa();
  k.turned(0,0,0,[[0,0],[.033,0],[.026,.078],[.015,.112],[.022,.137],[.014,.137],[0,.128]],'ceramic',0xa7a39a,9);
  const branch=(t:number):[number,number,number]=>[-.246*t,.127+.42*t-.157*t*t,0];
  for(let i=0;i<7;i++) {
    const p=branch(i/7),q=branch((i+1)/7);
    k.beam(p,q,.003,.003,'foliage',0x495534);
    if(i===0) continue;
    const [x,y]=q, z=.019*(i%2?1:-1), c=i>3?0x495f3c:0x782357;
    k.beam(q,[x,y-.032,z],.003,.003,'foliage',0x505331);
    if(i>3) k.cylinder(.006,.009,.018,[x,y-.049,z],'foliage',c,6);
    else {
      for(let j=0;j<3;j++) {
        const a=j*pi*2/3;
        k.beam([x,y-.034,z],[x+.016*Math.cos(a),y-.048,z+.016*Math.sin(a)],.014,.006,'foliage',k.tone(c));
      }
      k.cylinder(.004,.005,.009,[x,y-.045,z],'foliage',brass,5);
    }
  }
  return k.merge();
}
