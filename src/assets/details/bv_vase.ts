import type { AssetMeta } from '../kit';
import { Villa, ivory } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.189, 0.186], height: 0.351, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[0,0],[.043,0],[.069,.057],[.061,.103],[.029,.137],[0,.132]],'glass',0x7b9294,10);
  for(let j=-1;j<=1;j++) {
    k.rod([0,.13,0],[j*.063,.318-.044*j*j,-j*.061],.003,0x608328,'foliage',5);
    for(let i=0;i<3;i++) k.oval([.041,.028,.038],[j*.063+.017*Math.sin(i*2),.318-.044*j*j+i*.008,-j*.061+.018*Math.cos(i*2)],'foliage',ivory,6);
  }
  return k.merge();
}
