import { Kit, type AssetMeta, type AssetModule, type Detail } from './kit';
import { rng } from '../spike/geometry';
import type { StaffPlan } from '../world/layout';
import { concrete, enamel, facade, rail, render } from './staff/fittings';
import { gallery } from './staff/gallery';
import { roof } from './staff/roof';

// Default for the asset viewer. On the island the layout supplies each floor plan.
export const meta: AssetMeta = { footprint: [24, 11], height: 8.12, overwater: false };
// Ground slab y = .18, upper gallery y = 3.24.
export const build = (detail: Detail) => staff({ footprint: meta.footprint, bays: 6, kind: 'quarters' }).build(detail);

export function staff({ footprint, kind, bays }: StaffPlan): AssetModule {
  const [w, d] = footprint, end = d / 2;
  const rooms = kind === 'quarters', office = kind === 'office', hall = kind === 'canteen';
  const main = kind === 'kitchen', store = kind === 'store', works = kind === 'workshop';
  // Front setback includes the landing or loading apron. The rear lane runs under the eaves.
  const { eave, rise, setback, color } = {
    quarters: { eave: 6.52, rise: Math.min(1.7, d * .138), setback: 2.84,
      color: bays === 2 ? 0x84aa95 : bays === 4 ? 0x587c89 : 0x508d87 },
    kitchen: { eave: 4.47, rise: 1.48, setback: 6.45, color: 0x83938f },
    workshop: { eave: 4.47, rise: w * .14, setback: 4, color: 0x647f84 },
    shed: { eave: 4.04, rise: w * .14, setback: 3.15, color: 0x7e9497 },
    store: { eave: 3.38, rise: 1.13, setback: 1.5, color: 0x568780 },
    office: { eave: 3.38, rise: 1.13, setback: end - 2.837, color: 0x568780 },
    canteen: { eave: 3.73, rise: 2.36, setback: 2.63, color: 0x906951 },
  }[kind];
  const height = eave + rise + (main ? .613 : hall ? 0 : .075);
  const half = w / 2 - (rooms ? 1 : main ? 1.14 : .83);
  const back = -end + (rooms ? .68 : 1.05), front = end - setback;
  const ceiling = eave - .16;
  return { meta: { footprint, height, overwater: false }, build };

  function build(detail: Detail) {
    const k = new Kit(), near = detail === 2, random = rng(610 + w);
    const tone = (c: number) => c + Math.round((random() * 2 - 1) * 5) * 0x010101;
    const face = facade(k, detail, front), rear = facade(k, detail, back, -1);
    if (hall) {
      k.hipRoof(w, d, rise, 1.4, [0, eave, 0], 'metal', color, .16);
      if (detail) for (const s of [-1, 1]) for (const t of [-1, 1])
        k.beam([s * w / 2, eave, t * end], [s * .7, eave + rise, 0], .127, .09, 'metal', 0x6d503d);
    } else if (office) {
      roof(k, detail, w, -1.55, end, eave, rise, color, tone);
      roof(k, detail, w - .22, -end, -1.55, eave, .88, 0x728e91, tone);
    } else {
      // Neighbouring quarters share a narrow alley.
      const width = rooms && bays < 6 ? w - .7 : w;
      roof(k, detail, width, -end, rooms ? end - .94 : end, eave, rise, color, tone,
        rooms || store ? 0 : main ? bays : 1, main);
    }

    const apron = rooms ? end - 1.34 : office ? 4.57 : main ? 8.46 : front + (store ? .94 : .46);
    k.box([half * 2, .18, apron - back + .08], [0, .09, (apron + back - .08) / 2], 'stone', concrete);
    if (office) {
      // Keep the opening aligned with the leaf and fitted room in places/office.ts.
      const wall = (l: number, r: number, bottom: number) =>
        k.box([r - l, ceiling - bottom, .145], [(l + r) / 2, (bottom + ceiling) / 2, front - .0725], 'plaster', render);
      wall(-half, -1, .12); wall(.125, half, .12); wall(-1, .125, 2.41);
      for (const s of [-1, 1])
        k.box([.15, ceiling - .12, front - back - .145], [s * (half - .075), (ceiling + .12) / 2, (back + front - .145) / 2], 'plaster', render);
      k.box([2 * half - .3, ceiling - .12, .15], [0, (ceiling + .12) / 2, back + .075], 'plaster', render);
      if (!near) face.panel(-.44, 1.295, 1.125, 2.23, .015, 'paint', 0x32615c);
      face.lamp(-.441, 2.72);
      face.window(1.09, 1.72, 1.29);
      rear.window(-.65, 1.72);
      rear.ac(.96, 1.98);
    } else {
      k.box([half * 2, ceiling - .12, front - back], [0, (ceiling + .12) / 2, (front + back) / 2], 'plaster', render);
    }

    if (rooms) {
      gallery(k, detail, half, end, bays);
      const width = (2 * half - .2) / bays;
      for (let i = 0; i < bays; i++) {
        const x = (i - (bays - 1) / 2) * width;
        for (const y of [.18, 3.24]) {
          face.door(x - .87, y);
          face.window(x + .72, y + 1.51);
          rear.window(x - .65, y + 1.51, 1.63);
          rear.ac(x + .96, y + 1.79, y > 1);
        }
      }
    } else if (hall) {
      for (const s of [-1, 1]) {
        face.door(s * .56, .18, -s);
        for (const x of [1.99, 3.82]) face.window(s * x, 1.59, 1.72, 1.62);
        rear.window(s * 1.44, 1.69, 1.85);
        rear.ac(s * 3.57, 2.11);
      }
    } else if (!office) {
      const span = 2 * half / bays;
      for (let i = 0; i < bays; i++) {
        const x = (i - (bays - 1) / 2) * span;
        if (main && i === 1) {
          face.door(x);
          for (const s of [-1, 1]) face.window(x + s * 2.54, 1.78, 2.18);
        } else {
          const width = store ? 2.32 : span > 7 ? 3.92 : 3.16;
          face.shutter(x + .74, width, store ? 2.26 : works ? 3.19 : 2.83, tone(works ? 0x668785 : 0x91a6a0));
          face.door(x - span / 2 + 1);
          if (span > 9) face.window(x - 2.18, 1.77);
        }
        const count = Math.max(1, Math.floor(span / 3));
        for (let j = 0; j < count; j++) rear.window(x + span * ((j + .5) / count - .5), store ? 1.89 : 2.74, 1.64, .78);
        if (main || works) rear.ac(x, 1.62);
      }
    }

    if (!rooms) {
      const z = office ? 4.34 : hall ? 3.75 : main ? 8.12 : end - .65;
      const n = hall || office || store ? 1 : bays;
      if (detail) k.box([half * 2, .22, .21], [0, ceiling - .11, z], 'plaster', render);
      for (let i = 0; i <= n; i++) {
        const x = (2 * i / n - 1) * (half - .12);
        if (!detail) {
          if (!i || i === n) facade(k, detail, z).panel(x, ceiling / 2, .18, ceiling, 0, 'plaster', render);
          continue;
        }
        k.box([.17, ceiling, .17], [x, ceiling / 2, z], 'plaster', render);
        if (near) {
          const industrial = main || works || kind === 'shed';
          k.box([.24, .57, .24], [x, .285, z], 'stone', concrete);
          if (industrial) {
            k.box([.192, .46, .192], [x, .8, z], 'paint', 0xd7a54e);
            k.box([.195, .112, .195], [x, .87, z], 'paint', 0x475351);
          }
          for (const s of [-1, 1]) if (i + s >= 0 && i + s <= n)
            k.beam([x, ceiling - .84, z], [x + s * .79, ceiling - .115, z], .122, .138, 'paint', industrial ? rail : 0x865f45);
        }
      }
      if (near) {
        const joists = Math.round(half * 2 / 1.32);
        for (let i = 0; i <= joists; i++) {
          const x = (2 * i / joists - 1) * (half - .13);
          k.box([.1, .135, z - front], [x, ceiling - .066, (front + z) / 2], 'wood', tone(0x927b61));
        }
      }
      if (near && (hall || office)) {
        // Simple timber bench and a pair of folded work shirts on the veranda.
        const x = hall ? -3.11 : 1.16, z = front + .43;
        for (const s of [-1, 1]) k.box([.086, .41, .38], [x + s * .54, .38, z], 'wood', 0x674937);
        for (const i of [-1, 0, 1]) k.box([1.41, .061, .138], [x, .61, z + i * .15], 'wood', tone(0x966748));
        for (let i = 0; i < 2; i++) k.box([.4, .063, .29], [x + .32, .674 + i * .064, z], 'fabric', i ? enamel : 0x577485, .1 * i);
      }
    }
    // Service windows and downpipes along the long sides.
    for (const s of [-1, 1]) {
      const count = Math.floor((front - back) / 3.7);
      if (near) {
        k.box([.084, ceiling, .09], [s * (half + .044), ceiling / 2, back + .25], 'metal', concrete);
        k.box([.036, .38, front - back], [s * (half + .015), .285, (front + back) / 2], 'paint', 0x849b92);
      }
      if (!detail || office || store) continue;
      for (let j = 0; j < count; j++) {
        const z = back + (j + .5) * (front - back) / count;
        for (const y of rooms ? [1.78, 4.84] : [hall ? 1.62 : 2.68]) {
          const h = hall ? 1.61 : 1.02, x = s * (half + .061);
          if (near) {
            k.box([.073, h + .1, 1.72], [s * (half + .022), y, z], 'metal', rail);
            k.box([.114, h, .044], [s * (half + .034), y, z], 'metal', enamel);
            k.box([.19, .064, 1.85], [s * (half + .062), y - h / 2 - .05, z], 'stone', concrete);
          }
          const a = z + s * .81, b = z - s * .81;
          k.face([[x, y - h / 2, a], [x, y - h / 2, b], [x, y + h / 2, b], [x, y + h / 2, a]], 'glass', 0x284c50);
        }
      }
    }
    return k.merge();
  }
}
