import type { AssetMeta } from '../kit';
import { Villa, chrome } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.084, 0.084], height: 0.131, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[0,0],[.031,0],[.033,.009],[.042,.13],[.039,.13],[.03,.013],[0,.013]],'glass',0xaac5ca,16);
  k.cylinder(.032,.032,.004,[0,.004,0],'metal',chrome,16);
  return k.merge();
}
