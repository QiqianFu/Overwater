import type { AssetMeta } from '../kit';
import { Villa, ebony } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.31, 0.476], height: 0.084, overwater: false };

export function build() {
  const k = new Villa();
  for(const x of [-.064,.064]){
    k.round([.115,.065,.141],[x,.0325,.039],'paint',0x1b343c,.028);
    k.box([.092,.009,.113],[x,.0695,.039],'glass',0x72c6d4);
  }
  k.box([.046,.039,.04],[0,.025,.041],'paint',ebony);
  k.pipe([[-.116,.032,.054],[-.122,.034,-.143],[-.073,.043,-.204],[.067,.048,-.212]],.013,0x2193ac,'paint',9,6);
  k.rod([.14,.013,-.184],[.14,.013,.225],.013,0xe57525,'paint',8);
  k.pipe([[.14,.016,.21],[.082,.021,.213],[.052,.052,.168]],.013,ebony,'paint',6,6);
  return k.merge();
}
