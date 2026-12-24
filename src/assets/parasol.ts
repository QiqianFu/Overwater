import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [2.6, 2.6], height: 2.5, overwater: false };

export function build(detail: Detail) {
  const k = new Kit(), random = rng(391);
  const n = [8, 16, 48][detail], tau = 2 * Math.PI;
  const timber = 0x96623a, straw = 0xba965f, shade = 0x967343;
  const pole = 0.057;
  if (!detail) {
    // Three-sided pole with one triangle at each end.
    const tip: V3 = [0, 2.4, pole];
    const base: V3[] = [[0, 0, pole], [0.05, 0, -0.03], [-0.05, 0, -0.03]];
    const top: V3[] = [tip, [0.05, 2.4, -0.03], [-0.05, 2.4, -0.03]];
    k.face(top, 'wood', timber).face([...base].reverse(), 'wood', timber);
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      k.face([base[i], base[j], top[j], top[i]], 'wood', timber);
    }
  } else {
    k.cylinder(pole, 0.048, 2.405, [0, 0, 0], 'wood', timber, detail === 2 ? 12 : 6);
    const ribs = detail === 2 ? 10 : 6;
    for (let i = 0; i < ribs; i++) {
      const a = tau * i / ribs, x = Math.sin(a), z = Math.cos(a);
      k.beam([0.036 * x, 2.331, 0.036 * z], [1.177 * x, 1.746, 1.177 * z], 0.04, 0.049, 'wood', timber);
      if (detail === 2) k.beam([0.037 * x, 1.866, 0.037 * z], [0.64 * x, 2.02, 0.64 * z], 0.026, 0.035, 'wood', 0x825634);
    }
    if (detail === 2) {
      for (const y of [1.819, 1.84, 1.861, 1.882]) k.cylinder(0.069, 0.069, 0.019, [0, y, 0], 'fabric', shade, 10);
    }
  }

  // Follow the exposed stepped profile downwards, then fold under the eave.
  const point = (i: number, r: number, y: number): V3 => [r * Math.sin(tau * i / n), y, r * Math.cos(tau * i / n)];
  const peak: V3 = [0, 2.5, 0], inner: V3 = [0, 2.37, 0];
  let prev: V3[] | undefined;
  const layers = [1, 3, 5][detail];
  const colours = [0xb18c57, 0xbf985e, 0xb89158, 0xc8a56b, 0xad8951];
  for (let l = 1; l <= layers; l++) {
    const r = l * 1.3 / layers;
    const ring = Array.from({ length: n }, (_, i) => point(i, r, 2.5 - 0.54 * r -
      (detail ? random() * (l === layers ? 0.064 : 0.028) : 0.03)));
    const lip = ring.map((p, i) => point(i, r - 0.018, p[1] - (l === layers ? 0.09 : 0.037)));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const tone = detail ? colours[Math.floor(random() * colours.length)] : straw;
      k.face(prev ? [prev[i], ring[i], ring[j], prev[j]] : [peak, ring[i], ring[j]], 'thatch', tone);
      k.face([ring[i], lip[i], lip[j], ring[j]], 'thatch', shade);
      if (l === layers) k.face([lip[i], inner, lip[j]], 'thatch', shade);
    }
    prev = lip;
  }
  return k.merge();
}
