import type { AssetMeta } from '../kit';
import { Villa, ivory } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.302, 0.224], height: 0.061, overwater: false };

export function build() {
  const k = new Villa();
  k.round([.302,.061,.22],[0,.0305,0],'fabric',ivory,.024);
  for(const s of [-1,1]) {
    k.box([.021,.021,.002],[s*.099,.043,.111],'fabric',0xeadac3);
    k.box([.243,.002,.007],[0,.025,s*.109],'fabric',0xd6c9b6);
  }
  return k.merge();
}
