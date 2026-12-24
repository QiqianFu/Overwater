import type { AssetMeta } from '../kit';
import { Villa, brass, shell } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.242,0.178],height:0.155,overwater:false};
export function build() {
  const k=new Villa();
  for(const s of [-1,1]){
    k.soft([.108,.138,.148],[.06*s,.069,0],'paint',s<0?0x963831:0xe69c3e,.034);
    for(const z of [-.072,.072]) k.box([.093,.026,.012],[.06*s,.059,z],'paint',shell);
    k.box([.113,.025,.112],[.06*s,.141,0],'paint',brass);
  }
  return k.merge();
}
