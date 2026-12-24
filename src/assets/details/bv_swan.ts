import type { AssetMeta } from '../kit';
import { Villa, ivory } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.25, 0.35], height: 0.25, overwater: false };

export function build() {
  const k = new Villa();
  k.oval([.177,.104,.246],[0,.052,-.013],'fabric',ivory,10);
  k.pipe([[0,.062,.066],[0,.162,.066],[0,.21,.092],[0,.217,.132],[0,.193,.153]],.024,ivory,'fabric',12,6);
  for(const s of [-1,1]) {
    for(let j=0;j<3;j++) k.oval([.047,.059,.181-j*.021],[s*(.053+.019*j),.112-j*.014,-.046],'fabric',j%2?0xe9e3d6:0xfffdf6,6,.59-j*.13);
  }
  k.oval([.046,.051,.069],[0,.185,.166],'fabric',0xead3b3,6,.62);
  return k.merge();
}
