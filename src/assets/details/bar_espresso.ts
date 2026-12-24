import { Kit, type AssetMeta } from '../kit';
import { brass, china, finish, ink, steel, turn } from './bar_lib/ware';

export const meta: AssetMeta = { footprint: [0.62, 0.52], height: 0.472, overwater: false };

export function build() {
  const k = new Kit();
  k.box([606, 53, 471], [0, 26.5, -15], 'metal', ink);
  k.box([574, 26, 232], [0, 55, 112], 'metal', steel);
  k.box([568, 376, 211], [0, 221, -137], 'metal', 0x485156);
  k.box([620, 139, 462], [0, 359, -14], 'paint', 0xf3e2c9);
  k.box([598, 72, 21], [0, 367, 216], 'metal', ink);
  k.box([590, 17, 434], [0, 433, -14], 'metal', steel);
  for (const s of [-1, 1]) {
    const x = s * 134;
    k.box([17, 36, 405], [s * 283, 454, -9], 'metal', brass);
    k.box([30, 275, 282], [s * 281, 181, -42], 'paint', 0xdac7ab);
    turn(k, x, 99, 8, 'metal', steel, [[0, 224], [10, 224], [12, 247], [47, 252], [52, 294]]);
    k.beam([x, 260, 128], [x + s * 51, 253, 251], 26, 23, 'paint', ink);
    k.beam([s * 247, 301, 117], [s * 228, 128, 174], 12, 13, 'metal', steel);
    for (let i = -2; i <= 2; i++)
      k.face([[x+i*28-11, 358, 227], [x+i*28+11, 358, 227], [x+i*28+11, 374, 227], [x+i*28-11, 374, 227]], 'paint', i ? steel : 0x81dbd4);
    turn(k, x, 103, 9, 'paint', china, [[28, 68], [43, 89], [46, 135], [41, 135], [39, 123], [0, 123, 0x753a18, 'glass']]);
    k.box([22, 22, 14], [x + s * 50, 114, 103], 'paint', china);
  }
  return finish(k);
}
