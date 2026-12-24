import type { AssetMeta } from '../kit';
import { Villa, chrome, ivory, teak } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.182, 0.4], height: 1.353, overwater: false };

export function build() {
  const k = new Villa();
  // Folded spa robe, hook at rail height.
  k.round([.151,1.119,.352],[0,.5595,0],'fabric',ivory,.068);
  for(const s of [-1,1]) {
    k.beam([-.058,1.067,s*.151],[-.085,.854,s*.001],.024,.021,'fabric',0xe2d6bd);
    k.beam([0,1.1,s*.137],[0,.53,s*.173],.085,.05,'fabric',0xeee5d7);
    k.beam([0,1.194,0],[0,1.1,s*.157],s>0?.034:.033,.021,'wood',teak);
  }
  k.round([.168,.066,.377],[0,.659,0],'fabric',0xf2e6d5,.026);
  k.box([.008,.344,.04],[-.088,.499,.026],'fabric',ivory);
  k.pipe([[0,1.184,0],[0,1.296,0],[0,1.335,.033],[0,1.316,.057],[0,1.288,.054]],.005,chrome,'metal',9,6);
  return k.merge();
}
