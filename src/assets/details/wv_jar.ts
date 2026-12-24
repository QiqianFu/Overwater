import type { AssetMeta } from '../kit';
import { Villa, black, brass } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[.18,.18],height:.152,overwater:false};
export function build() {
  const k=new Villa();
  k.turned(0,0,0,[[0,0],[.049,0],[.079,.038],[.083,.082],[.061,.104],[.052,.105],[0,.106]],'ceramic',black,16);
  k.cylinder(.063,.06,.006,[0,.106,0],'metal',brass,16);
  k.turned(0,.112,0,[[.061,0],[.044,.012],[.009,.017],[.015,.029],[0,.04]],'ceramic',black,14);
  for(const a of [-1,0,1]) for(let i=0;i<4;i++){
    const u=.021*Math.cos(i*.785),v=.021*Math.sin(i*.785);
    k.beam([(.081-.09*v)*Math.sin(a)-u*Math.cos(a),.063-v,(.081-.09*v)*Math.cos(a)+u*Math.sin(a)],
      [(.081+.09*v)*Math.sin(a)+u*Math.cos(a),.063+v,(.081+.09*v)*Math.cos(a)-u*Math.sin(a)],.003,.004,'metal',brass);
  }
  return k.merge();
}
