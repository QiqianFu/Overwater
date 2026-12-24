import type { AssetMeta } from '../kit';
import { Villa, black, ink } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.208,0.207],height:0.106,overwater:false};
export function build() {
  const k=new Villa();
  k.soft([.199,.046,.201],[0,.023,0],'paint',ink);
  for(const z of [-.068,.068]) k.box([.049,.029,.051],[-.068,.0605,z],'paint',black);
  k.soft([.054,.028,.194],[-.068,.089,0],'paint',black,.013);
  k.box([.094,.006,.04],[.034,.049,-.064],'glass',0x749495);
  for(let i=0;i<12;i++) k.box([.021,.01,.018],[.034+((i%3)-1)*.03,.051,-.015+Math.floor(i/3)*.027],'paint',0x797277);
  return k.merge();
}
