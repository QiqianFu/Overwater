import { Kit, type Detail, type V3 } from '../kit';
import { concrete, enamel, rail, render, teal } from './fittings';

// A run of joined gables. The industrial buildings have their ridges along z.
export function roof(k: Kit, detail: Detail, width: number, back: number, front: number,
  eave: number, rise: number, color: number, tone: (c: number) => number, across = 0, extract = false) {
  const length = across ? front - back : width, span = across ? width / across : front - back;
  const end = length / 2, half = span / 2, center = (back + front) / 2;
  const inset = across ? .77 : .6, near = detail === 2;
  for (let bay = 0; bay < (across || 1); bay++) {
    const offset = across ? -width / 2 + half + bay * span : 0;
    const at = (x: number, y: number, z: number): V3 => across ? [offset + z, eave + y, center - x] : [x, eave + y, center + z];
    function box(w: number, h: number, d: number, x: number, y: number, z: number, c: number) {
      k.box(across ? [d, h, w] : [w, h, d], at(x, y, z), 'metal', c);
    }
    for (const s of [-1, 1]) {
      const a = -s * end, b = s * end, z = s * half;
      const point = (x: number, t: number, up = 0) => at(x, rise * t + up, z * (1 - t));
      const count = near ? Math.round(length / .6) : 1;
      for (let i = 0; i < count; i++) {
        const l = a + s * i * length / count, r = a + s * (i + 1) * length / count;
        k.face([point(l, 0), point(r, 0), point(r, 1), point(l, 1)], 'metal', near ? tone(color) : color);
        if (i) {
          const u = l - s * .022, v = l + s * .022;
          k.face([point(u, 0), point(l, 0, .036), point(l, 1, .036), point(u, 1)], 'metal', color);
          k.face([point(l, 0, .036), point(v, 0), point(v, 1), point(l, 1, .036)], 'metal', color);
        }
      }
      if (s < 0 ? bay === 0 : bay === across - 1 || !across)
        k.face([point(a, 0, -.16), point(b, 0, -.16), point(b, 0), point(a, 0)], 'metal', teal);
      for (const x of [a, b]) {
        const edge = [point(x, 0), point(x, 0, -.16), point(x, 1, -.16), point(x, 1)];
        k.face(x === b ? edge : edge.reverse(), 'metal', teal);
      }
      const g = s * (end - inset);
      k.face([at(g, -.16, z), at(g, -.16, -z), at(g, rise - .16, 0)], 'plaster', render);
      if (detail) for (const [l, r] of [[a, -g], [g, b]])
        k.face([point(l, 1, -.16), point(r, 1, -.16), point(r, 0, -.16), point(l, 0, -.16)], 'metal', concrete);
      if (near) {
        box(.063, .52, 1.36, g + s * .025, rise * .36, 0, rail);
        for (let j = -2; j <= 2; j++) box(.092, .055, 1.31, g + s * .057, rise * .36 + j * .097, 0, enamel);
      }
    }
    const u = end - inset;
    k.face([at(-u, -.16, -half), at(u, -.16, -half), at(u, -.16, half), at(-u, -.16, half)], 'plaster', render);
    if (detail) box(length, .13, .24, 0, rise + .01, 0, teal);
    if (extract) for (const x of [-length * .23, length * .23]) {
      if (!detail) {
        box(1.64, .74, .97, x, rise + .24, 0, concrete);
        continue;
      }
      box(1.52, .67, .84, x, rise + .19, 0, rail);
      box(1.76, .126, 1.08, x, rise + .55, 0, enamel);
      if (near) for (const j of [0, 1, 2]) box(1.59, .055, .94, x, rise + .12 + j * .126, 0, concrete);
    }
  }
}
