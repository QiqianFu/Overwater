import type { AssetMeta } from '../kit';
import { Villa, ivory } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.432, 0.148], height: 0.148, overwater: false };

export function build() {
  const k = new Villa();
  for(const [x,len,c] of [[0,.293,0xd99a4f],[-.18,.067,ivory],[.18,.067,ivory]]) {
    k.rod([x-len/2,.074,0],[x+len/2,.074,0],.073,c,'fabric',16);
  }
  for(const s of [-1,1]) {
    k.rod([s*.2135,.074,0],[s*.215,.074,0],.046,0xcbbca6,'fabric',14);
    k.rod([s*.215,.074,0],[s*.216,.074,0],.038,ivory,'fabric',12);
    k.rod([s*.137,.074,0],[s*.143,.074,0],.074,0xf6db98,'fabric',12);
  }
  return k.merge();
}
