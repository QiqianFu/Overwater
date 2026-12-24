import { Kit, type AssetMeta } from '../kit';
import { brass, crystal, finish, rim, steel, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.48, 0.138], height: 1.119, overwater: false };

// Counter-mounted overhead gantry. Each foot bridges the slot in the brass rails.
export function build() {
  const k = new Kit();
  for (const s of [-1, 1]) {
    k.box([54, 12, 138], [s * 212, 6, 0], 'metal', brass);
    k.cylinder(11, 10, 1083, [s * 212, 9, 0], 'metal', steel, 5);
    k.box([32, 20, 84], [s * 212, 1097, 0], 'metal', brass);
    k.box([480, 10, 22], [0, 1106, s * 21], 'metal', steel);
  }
  for (const x of [-121, 0, 121]) {
    turn(k, x, 0, 7, 'glass', crystal, [[0, 994], [44, 965, 0x729295], [35, 889, 0x769ba2],
      [39, 889, rim], [48, 966], [34, 998], [4, 1008], [5, 1110], [37, 1110], [37, 1119, rim], [0, 1119, rim]]);
  }
  return finish(k);
}
