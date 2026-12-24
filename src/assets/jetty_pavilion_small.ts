import { rng } from '../spike/geometry';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rosette } from './planting/rosette';
import { furnishings } from './jetty_pavilion';

export const meta: AssetMeta = { footprint: [6, 6], height: 5.88, overwater: true };
// Deck y = 1.60. The footbridge runs along +z, the north buggy lane along +x.
const beam = 0x5a3e2d, joist = 0x764b31, ivory = 0xe9e1ca, iron = 0x41362c;
const shakes = [0x817365, 0x776758, 0x918272, 0x786d63, 0x978572, 0x847668, 0x6e635a];

function platform(k: Kit, d: Detail, width: number) {
  const random = rng(226), half = width / 2, near = d === 2;
  const shore = width === 7, front = shore && d ? 2.24 : 3;
  const board = () => [0x985936, 0xa86543, 0x935b3c, 0x9e6041, 0x965738][Math.floor(random() * 5)];
  function planks(x: number, w: number, a: number, b: number, rows: number) {
    k.box([w, near ? .078 : .25, b - a], [x, near ? 1.553 : 1.475, (a + b) / 2], 'wood', near ? beam : 0x995c3b);
    if (near) for (let i = 0; i < rows; i++) {
      const pitch = (b - a) / rows;
      k.box([w - .004, .051, pitch - .003], [x, 1.5745, a + (i + .5) * pitch], 'wood', board());
    }
  }
  planks(0, width, -3, front, shore ? 34 : 39);
  // Cut two treads into the landing. The sand here is 56 cm below the deck.
  if (shore && d) {
    for (const s of [-1, 1]) planks(s * 2.35, 2.3, front, 3, 5);
    for (let i = 0; i < 2; i++) {
      const y = 1.41 - .19 * i, z = front + .19 + .38 * i;
      k.box([2.4, y - .95, .38], [0, (y + .95) / 2, z], 'wood', joist);
      k.box([2.39, .042, .372], [0, y, z], 'wood', board());
    }
    for (const s of [-1, 1]) {
      k.box([.19, .102, .029], [s * .97, 1.33, 2.62], 'metal', iron);
      k.box([.145, .046, .012], [s * .97, 1.32, 2.635], 'lamp', 0xffc77d);
    }
    k.box([2.41, .16, .06], [0, 1.46, front - .03], 'wood', joist);
  }
  for (const s of [-1, 1]) {
    const edge = half - .48;
    for (const t of [-1, 1]) {
      k.box([.255, 4.4, .255], [s * edge, -.8, t * 2.52], 'wood', 0x584330);
      if (near && !shore) k.beam([-edge, .33 + t * .86, s * 2.52 + t * .16], [edge, .33 - t * .86, s * 2.52 + t * .16], .08, .14, 'wood', joist);
    }
    if (!d) continue;
    k.box([width - .09, .26, .23], [0, 1.21, shore && s > 0 ? 2.07 : s * 2.52], 'wood', beam);
    if (near) {
      if (shore && s > 0) {
        for (const t of [-1, 1]) k.box([2.3, .23, .078], [t * 2.35, 1.41, 2.957], 'wood', 0x854427);
      } else k.box([width, .23, .078], [0, 1.41, s * 2.957], 'wood', 0x854427);
      k.box([.08, .22, 5.846], [s * (half - .043), 1.41, 0], 'wood', 0x7d462d);
    }
  }
  if (near) for (let i = -4; i <= 4; i++) {
    const cut = shore && Math.abs(i) < 2 ? .76 : 0;
    k.box([.12, .18, 5.91 - cut], [i * (half - .48) / 4, 1.425, -cut / 2], 'wood', joist);
  }
}

function roof(k: Kit, d: Detail) {
  const random = rng(158), rows = [1, 4, 13][d], peak = 5.82;
  if (!d) {
    k.hipRoof(5.44, 5.04, 1.53, .64, [0, 4.29, 0], 'wood', 0x827466, .16);
    return;
  }
  // Lap each course over the one below it. The short ridge runs along x.
  function ring(t: number, drop = 0): V3[] {
    const x = .32 + 2.4 * t, y = peak - 1.53 * t - drop, z = 2.52 * t;
    return [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]];
  }
  const rim = ring(1), low = ring(1, .16), ridge = ring(0);
  k.face([...low].reverse(), 'wood', 0x976346);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    k.face([low[i], low[j], rim[j], rim[i]], 'wood', beam);
    k.beam(rim[i], ridge[i], .125, .085, 'wood', 0x605144);
    for (let r = 1; r <= rows; r++) {
      const a = ring(r / rows), b = ring((r - 1) / rows, r === 1 ? 0 : .025);
      const n = d === 2 ? r + (i % 2 ? 0 : 2) : 1;
      const at = (row: V3[], t: number): V3 => [row[i][0] * (1 - t) + row[j][0] * t, row[i][1], row[i][2] * (1 - t) + row[j][2] * t];
      for (let m = 0; m < n; m++) {
        const points = [at(a, m / n), at(a, (m + 1) / n), at(b, (m + 1) / n)];
        if (r > 1 || i % 2 === 0) points.push(at(b, m / n));
        k.face(points, 'wood', shakes[Math.floor(random() * shakes.length)]);
      }
      if (r > 1) {
        const lip = ring((r - 1) / rows);
        k.face([b[i], b[j], lip[j], lip[i]], 'wood', 0x554639);
      }
    }
  }
  k.box([.78, .103, .17], [0, 5.828, 0], 'wood', 0x645747);
}

function frame(k: Kit, d: Detail) {
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      const x = s * 1.83, z = t * 1.73;
      if (!d) {
        k.box([.21, 2.53, .21], [x, 2.865, z], 'plaster', ivory);
        continue;
      }
      k.cylinder(.118, .107, 2.26, [x, 1.59, z], 'plaster', ivory, d === 2 ? 12 : 8);
      if (d === 2) {
        k.cylinder(.16, .145, .15, [x, 1.595, z], 'stone', 0xb8a786);
        k.cylinder(.129, .129, .05, [x, 1.74, z], 'metal', iron);
        k.cylinder(.124, .173, .139, [x, 3.72, z], 'wood', 0xcfb991);
        k.beam([x, 3.48, z], [x - s * .54, 3.91, z], .082, .112, 'wood', joist);
        k.beam([x, 3.48, z], [x, 3.91, z - t * .54], .082, .112, 'wood', joist);
      }
    }
    if (!d) continue;
    k.box([.18, .187, 4.48], [s * 1.83, 3.94, 0], 'wood', beam);
    k.box([4.74, .18, .17], [0, 3.945, s * 1.73], 'wood', joist);
    k.box([5.39, .097, .105], [0, 4.085, s * 2.39], 'wood', beam);
  }
  k.box([.23, .29, .23], [0, 3.67, 0], 'lamp', 0xffce8b);
  if (!d) return;
  const count = d === 2 ? 6 : 3;
  for (let i = -count; i <= count; i++)
    k.box([.085, .135, 4.71], [i * 2.41 / count, 4.08, 0], 'wood', i % 2 ? joist : 0x875635);
  k.box([.04, .22, .04], [0, 3.91, 0], 'metal', iron);
  for (const s of [-1, 1]) {
    k.box([.31, .048, .31], [0, 3.67 + s * .16, 0], 'wood', beam);
    if (d === 2) for (const t of [-1, 1]) k.box([.03, .31, .03], [s * .115, 3.67, t * .115], 'metal', iron);
  }
}

function planter(k: Kit, d: Detail, x: number) {
  const z = .98;
  if (!d) {
    k.box([.47, 1.08, .47], [x, 2.14, z], 'foliage', 0x677846);
    return;
  }
  k.cylinder(.19, .268, .52, [x, 1.595, z], 'ceramic', 0xd7c39e, d === 2 ? 14 : 7);
  if (d === 2) {
    k.cylinder(.201, .204, .035, [x, 1.611, z], 'ceramic', 0x745b42, 14);
    k.cylinder(.259, .264, .036, [x, 2.001, z], 'ceramic', 0x886549, 14);
    k.cylinder(.28, .285, .059, [x, 2.057, z], 'ceramic', 0xeee3ce, 14);
    k.cylinder(.243, .243, .01, [x, 2.11, z], 'stone', 0x433430, 14);
  }
  const random = rng(x > 0 ? 61 : 14);
  rosette(k, random, [x, 2.095, z], d === 2 ? 31 : 9, .87);
}

export function build(detail: Detail, width = 6) {
  const k = new Kit();
  platform(k, detail, width);
  roof(k, detail);
  frame(k, detail);
  furnishings(k, detail, true);
  if (detail) {
    k.box([.47, .398, .47], [0, 1.795, -1.06], 'wood', joist);
    k.box([.57, .054, .57], [0, 2.018, -1.06], 'wood', 0xaa7248);
    if (detail === 2) {
      for (let i = -3; i <= 3; i++) k.box([.075, .023, .563], [i * .081, 2.049, -1.06], 'wood', i % 2 ? 0x955b3a : 0x9e6b4a);
      for (const s of [-1, 1]) k.box([.5, .218, .142], [.935 * s, 2.133, -1.25], 'fabric', 0x397477, -s * .24);
    }
  }
  for (const s of [-1, 1]) planter(k, detail, s * 1.78);
  return k.merge();
}
