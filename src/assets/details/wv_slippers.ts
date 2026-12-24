import type { AssetMeta } from '../kit';
import { Villa, brass, shell, silk } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.248,0.302],height:0.085,overwater:false};
export function build() {
  const k=new Villa();
  for(const x of [-.063,.063]){
    k.soft([.11,.021,.288],[x,.0105,0],'fabric',shell,.01);
    k.soft([.109,.061,.109],[x,.0515,-.064],'fabric',silk,.029);
    k.box([.041,.004,.008],[x,.082,-.05],'weave',brass);
  }
  return k.merge();
}
