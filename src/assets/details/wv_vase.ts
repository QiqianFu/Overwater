import type { AssetMeta } from '../kit';
import { Villa, black, silk } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[.207,.207],height:.334,overwater:false};
export function build() {
  const k=new Villa();
  k.turned(0,0,0,[[0,0],[.063,0],[.09,.044],[.098,.129],[.093,.194],[.077,.226],[.029,.271],[.02,.331],[.014,.331],[.016,.276],[0,.252]],'ceramic',black,14);
  for(let i=0;i<8;i++){
    const y=.063+.021*i, a=.76*Math.sin(i*.6),r=i<4?.094:i<7?.093:.086;
    const x=r*Math.sin(a),z=r*Math.cos(a);
    for(const s of [-1,1]) k.beam([x,y,z],[x+.012*s*Math.cos(a),y+.012,z-.012*s*Math.sin(a)],.009,.006,'ceramic',silk);
  }
  return k.merge();
}
