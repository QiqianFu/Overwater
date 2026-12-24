import type { AssetMeta } from '../kit';
import { Villa, black, pi } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[.71,.39],height:.059,overwater:false};
export function build() {
  const k=new Villa();
  k.box([.258,.009,.204],[.211,.0045,-.089],'weave',0x29394e);
  k.box([.195,.002,.141],[.219,.01,-.076],'paint',0x566370);
  k.soft([.191,.012,.162],[-.236,.006,-.102],'wood',0xbba083,.005);
  for(const x of [-.286,-.186]) k.cylinder(.022,.022,.002,[x,.012,-.061],'wood',0x382727,12);
  k.turned(-.262,0,.108,[[0,0],[.054,0],[.073,.023],[.061,.028],[.042,.014],[0,.014]],'ceramic',black,12);
  for(let i=0;i<10;i++){
    const a=i*pi/5;
    k.box([.027,.011,.032],[-.262+.059*Math.sin(a),.03,.108+.059*Math.cos(a)],'ceramic',0x27232c,a);
  }
  k.cylinder(.018,.013,.041,[-.262,.014,.108],'ceramic',black,10);
  return k.merge();
}
