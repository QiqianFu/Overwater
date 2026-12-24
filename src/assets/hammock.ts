import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [3.5, 1.06], height: 1.51, overwater: false };

export function build(detail: Detail) {
  const k = new Kit(), random = rng(87);
  const ivory = 0xe8d8b4, timber = 0x885634;
  // Rings wind towards the end of the sweep. Triangular sections keep the net light.
  function sweep(rings: V3[][], color: number, wood = false) {
    const mat = wood ? 'wood' : 'fabric';
    const first = rings[0], last = rings[rings.length - 1];
    if (first.length > 1) k.face([...first].reverse(), mat, color);
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1], b = rings[i];
      const n = Math.max(a.length, b.length);
      for (let j = 0; j < n; j++) {
        const m = (j + 1) % n;
        if (a.length === 1) k.face([a[0], b[m], b[j]], mat, color);
        else if (b.length === 1) k.face([a[j], a[m], b[0]], mat, color);
        else k.face([a[j], a[m], b[m], b[j]], mat, color);
      }
    }
    if (last.length > 1) k.face(last, mat, color);
  }
  function rope(points: V3[], r: number, cross = false) {
    sweep(points.map(([x, y, z]) => cross
      ? [[x, y + r, z], [x - r, y - r, z], [x + r, y - r, z]]
      : [[x, y + r, z], [x, y - r, z + r], [x, y - r, z - r]]),
    random() > 0.5 ? 0xf2e4ca : ivory);
  }
  function bed(u: number, v: number): V3 {
    return [1.08 * u, 0.53 + 0.395 * u * u + 0.073 * v * v * (1 - u * u), v * (0.44 + 0.05 * u * u)];
  }
  for (const s of [-1, 1]) {
    const x = s * 1.673;
    if (!detail) {
      sweep([0, 1.51].map(y => [[x, y, 0.08], [x + 0.075, y, -0.05], [x - 0.075, y, -0.05]]), timber, true);
      continue;
    }
    if (detail === 2) k.cylinder(0.075, 0.07, 1.51, [x, 0, 0], 'wood', timber, 12);
    else k.box([0.15, 1.51, 0.141], [x, 0.755, 0], 'wood', timber);
    k.box([0.046, 0.052, 1.06], [s * 1.08, 0.925, 0], 'wood', 0xae7443);
    const count = detail === 2 ? 11 : 5;
    for (let i = 0; i < count; i++) {
      const v = 2 * i / (count - 1) - 1;
      const end: V3 = [s * (1.62 + i * 0.002), 1.32 - v * v * 0.008, v * 0.035];
      const start = bed(s, v);
      start[0] += 0.009 * s;
      rope(s > 0 ? [start, end] : [end, start], detail === 2 ? 0.009 : 0.015);
    }
    if (detail === 2) {
      for (const y of [1.295, 1.322]) k.cylinder(0.081, 0.081, 0.025, [x, y, 0], 'fabric', 0xcbb68d, 10);
    }
  }
  if (detail === 2) {
    for (let i = 0; i <= 10; i++) {
      rope(Array.from({ length: 9 }, (_, j) => bed(j / 4 - 1, i / 5 - 1)), i % 10 ? 0.012 : 0.019);
    }
    for (let i = 1; i <= 17; i++) {
      rope(Array.from({ length: 5 }, (_, j) => bed(i / 9 - 1, j / 2 - 1)), 0.01, true);
    }
  } else if (detail === 1) {
    // Bundle the cords into six broad strands with daylight between them.
    for (let i = 0; i < 6; i++) {
      sweep(Array.from({ length: 5 }, (_, j) => {
        const [x, y, z] = bed(j / 2 - 1, (i - 2.5) / 2.8);
        return [[x, y + 0.018, z], [x, y - 0.018, z + 0.055], [x, y - 0.018, z - 0.055]];
      }), ivory);
    }
    rope([bed(0, -1), bed(0, 0), bed(0, 1)], 0.017, true);
  } else {
    const sling: V3[][] = [[[-1.65, 1.32, 0]]];
    for (const u of [-1, 0, 1]) {
      const [x, y, z] = bed(u, 1);
      sling.push([[x, y, z], [x, y - 0.035, z], [x, y - 0.035, -z], [x, y, -z]]);
    }
    sling.push([[1.65, 1.32, 0]]);
    sweep(sling, 0xd6c6a4);
  }
  return k.merge();
}
