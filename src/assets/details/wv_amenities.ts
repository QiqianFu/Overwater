import type { AssetMeta } from '../kit';
import { Villa, black, brass, ebony, ink, shell, silk } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.294,0.184],height:0.18,overwater:false};
export function build() {
  const k=new Villa();
  k.soft([.29,.021,.18],[0,.0105,0],'wood',ebony,.009);
  for(const x of [-.096,.096]) {
    k.cylinder(.034,.032,.092,[x,.021,-.023],'ceramic',silk,10);
    k.cylinder(.035,.035,.012,[x,.113,-.023],'metal',brass);
    k.box([.052,.024,.04],[x,.033,.049],'ceramic',shell);
  }
  k.box([.103,.112,.112],[0,.077,0],'weave',ink);
  k.box([.064,.004,.023],[0,.135,0],'paint',black);
  for(const s of [-1,1]) k.beam([0,.136,0],[.029*s,.169,0],.041,.009,'fabric',silk);
  return k.merge();
}
