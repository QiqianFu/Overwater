import type { AssetMeta } from '../kit';
import { Villa, ivory } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.144, 0.146], height: 0.093, overwater: false };

export function build() {
  const k = new Villa();
  k.turn([0,0,0],[[0,0],[.041,0],[.071,.012],[.07,.016],[.042,.008],[0,.008]],'ceramic',ivory,12);
  k.turn([0,.008,0],[[0,0],[.029,0],[.042,.075],[.038,.075],[.029,.013],[0,.013]],'ceramic',0xfffaf1,14);
  k.pipe([[.039,.067,0],[.062,.068,0],[.063,.042,0],[.032,.03,0]],.005,ivory,'ceramic',9,6);
  return k.merge();
}
