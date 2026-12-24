import type { AssetMeta } from '../kit';
import { Villa, espresso } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.396, 0.396], height: 0.124, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[0,0],[.093,0],[.194,.003],[.196,.011],[.098,.019],[.084,.102],[.071,.117],[0,.108]],'weave',0xd6ae68,24);
  k.cylinder(.098,.094,.024,[0,.023,0],'fabric',espresso,24);
  return k.merge();
}
