import type { AssetMeta } from '../kit';
import { Villa, ebony, chrome, brass } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.07, 0.07], height: 0.133, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[0,0],[.026,0],[.033,.011],[.033,.114],[.028,.126],[0,.126]],'metal',0x9c1921,14);
  k.cylinder(.029,.029,.004,[0,.126,0],'metal',chrome,14);
  k.cylinder(.0335,.0335,.037,[0,.052,0],'paint',0xfff6d9,14);
  k.cylinder(.0335,.0335,.006,[0,.04,0],'paint',brass,14);
  k.oval([.013,.005,.024],[0,.13,0],'metal',ebony,6);
  return k.merge();
}
