import type { AssetMeta } from '../kit';
import { Villa, red } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.127, 0.127], height: 0.047, overwater: false };

export function build() {
  const k = new Villa();
  for(let i=0;i<6;i++) {
    const a=i*Math.PI/3;
    k.oval([.046,.019,.046],[.034*Math.cos(a),.0095,.034*Math.sin(a)],'foliage',i%2?0xe72e38:red,8);
  }
  k.oval([.045,.029,.045],[0,.021,0],'foliage',0xffbb3b,8);
  return k.merge();
}
