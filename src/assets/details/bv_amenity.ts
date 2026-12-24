import type { AssetMeta } from '../kit';
import { Villa, ivory, brass } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.05, 0.05], height: 0.131, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[0,0],[.023,0],[.024,.084],[.018,.097],[.012,.099],[0,.1]],'ceramic',0xf3e4c8,12);
  k.cylinder(.012,.012,.03,[0,.1,0],'metal',brass,12);
  k.cylinder(.0242,.0242,.038,[0,.023,0],'paint',0x427579,12);
  k.cylinder(.0244,.0244,.004,[0,.048,0],'paint',ivory,12);
  return k.merge();
}
