import type { AssetMeta } from '../kit';
import { Villa, ivory } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.112, 0.286], height: 0.083, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[0,0],[.053,0],[.054,.014],[.051,.018],[0,.018]],'fabric',ivory,14,1,2.56);
  for(let i=0;i<10;i++) {
    const p=(j:number):[number,number,number]=>[.045*Math.cos(j*Math.PI/10),.018+.055*Math.sin(j*Math.PI/10),.054];
    k.beam(p(i),p(i+1),.086+i*.0003,.007,'fabric',i===4?0xd3ad78:ivory);
  }
  return k.merge();
}
