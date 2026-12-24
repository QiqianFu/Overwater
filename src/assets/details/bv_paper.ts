import type { AssetMeta } from '../kit';
import { Villa, ivory } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.119, 0.119], height: 0.113, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[.017,0],[.057,0],[.057,.11],[.017,.11],[.017,0]],'fabric',ivory);
  k.cylinder(.0165,.0165,.11,[0,0,0],'paint',0xb39774);
  return k.merge();
}
