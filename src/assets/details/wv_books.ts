import type { AssetMeta } from '../kit';
import { Villa, brass, shell } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.232,0.263],height:0.065,overwater:false};
export function build() {
  const k=new Villa();
  for(const i of [0,1]){
    const c=i?0x284565:0x162d49;
    for(const y of [.002,.03]) k.box([.18,.004,.224],[0,.032*i+y,0],'weave',c,i*.17);
    k.box([.175,.024,.219],[0,.032*i+.016,0],'paint',shell,i*.17);
  }
  k.box([.081,.001,.021],[0,.0645,-.057],'metal',brass,.17);
  return k.merge();
}
