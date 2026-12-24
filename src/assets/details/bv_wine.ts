import type { AssetMeta } from '../kit';
import { Villa, brass } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.08, 0.08], height: 0.306, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[0,0],[.037,0],[.039,.012],[.039,.181],[.033,.197],[.014,.213],[.013,.294],[0,.294]],'glass',0x302427,14);
  k.cylinder(.015,.015,.071,[0,.234,0],'metal',0x521a24,12);
  k.cylinder(.0395,.0395,.089,[0,.052,0],'paint',0xf3e1c3,14);
  k.cylinder(.04,.04,.011,[0,.101,0],'paint',brass,14);
  return k.merge();
}
