import type { AssetMeta } from '../kit';
import { Villa, ivory } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.078, 0.078], height: 0.226, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[0,0],[.032,0],[.038,.011],[.038,.163],[.034,.171],[.016,.19],[.016,.205],[0,.205]],'glass',0x73afb5,12);
  k.cylinder(.018,.018,.019,[0,.205,0],'paint',0x6b982b,12);
  k.cylinder(.0385,.0385,.056,[0,.07,0],'paint',ivory,12);
  k.cylinder(.039,.039,.019,[0,.093,0],'paint',0x279997,12);
  return k.merge();
}
