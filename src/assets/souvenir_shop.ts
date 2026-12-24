import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { gold, letters, signLamp } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [7, 6], height: 4.84, overwater: false };
// Timber shop floor and covered entrance apron y = 0.15. Front threshold at z = 2.15.

const wall = 0xeee3c9, trim = 0x603726, teak = 0xa56943, glass = 0x244348;
const brass = 0xc09750, warm = 0xffde9c, tile = 0xa25d42;

export function build(detail: Detail) {
  const k = new Kit(), near = detail === 2, random = rng(8316);
  const tint = (c: number, spread = 7) => c + Math.round((random() * 2 - 1) * spread) * 0x010101;
  const mix = (a: V3, b: V3, t: number): V3 =>
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // Flared tile courses with a shallow exposed lip below each course.
  const eaves: V3[] = [[-3.89, 3.06, 3.43], [3.89, 3.06, 3.43], [3.89, 3.06, -3.43], [-3.89, 3.06, -3.43]];
  const left: V3 = [-0.65, 4.75, 0], right: V3 = [0.65, 4.75, 0];
  const ridge = [left, right, right, left];
  const under = ([x, , z]: V3): V3 => [x, 2.85, z];
  const rows = near ? 14 : detail ? 5 : 1;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const p = eaves[i], q = eaves[j], r = ridge[j], s = ridge[i];
    k.face([under(p), under(q), q, p], 'wood', trim);
    for (let row = 0; row < rows; row++) {
      const base = mix(p, s, row / rows), end = mix(q, r, row / rows);
      const top = mix(p, s, (row + 1) / rows), last = mix(q, r, (row + 1) / rows);
      if (near && row > 0) {
        const lip = ([x, y, z]: V3): V3 => [x, y + 0.029, z];
        k.face([base, end, lip(end), lip(base)], 'wood', 0x713c29);
        base[1] += 0.029;
        end[1] += 0.029;
      }
      const n = near ? Math.ceil(Math.hypot(end[0] - base[0], end[2] - base[2]) / 0.256) : 1;
      const color = tint(tile);
      for (let m = 0; m < n; m++) {
        const pts = [mix(base, end, m / n), mix(base, end, (m + 1) / n), mix(top, last, (m + 1) / n)];
        if (row + 1 !== rows || s !== r) pts.push(mix(top, last, m / n));
        k.face(pts, 'wood', near ? tint(color, 11) : color);
      }
    }
    if (detail) k.beam(p, s, 0.165, 0.123, 'wood', 0x8e462e);
  }
  k.face(eaves.map(under).reverse(), 'wood', 0xb4855b);
  k.beam(left, right, 0.18, 0.18, 'wood', 0x8b472f);
  k.box([7, near ? 0.106 : 0.15, 6], [0, near ? 0.053 : 0.075, 0], 'stone', detail ? 0xac835e : teak);
  if (near) {
    for (let i = 0; i < 37; i++) k.box([6.994, 0.053, 6 / 37 - 0.004], [0, 0.1235, (i - 18) * 6 / 37], 'wood', tint(0xb6825a));
    for (let i = -7; i <= 7; i++) {
      k.box([0.087, 0.117, 6.762], [i * 0.501, 2.813, 0], 'wood', tint(trim));
    }
    for (let i = -5; i <= 5; i++)
      k.box([7.722, 0.123, 0.077], [0, 2.751, i * 0.576], 'wood', tint(teak));
  }

  // Piers stop at the sill and jambs. No invisible wall across the shopfront.
  k.box([6.47, 2.732, 0.211], [0, 1.504, -2.661], 'plaster', wall);
  k.box([6.471, 0.378, 0.239], [0, 2.685, 2.143], 'plaster', wall);
  for (const s of [-1, 1]) {
    k.box([0.213, 2.737, 4.846], [s * 3.169, 1.507, -0.198], 'plaster', wall);
    k.box([0.37, 2.388, 0.249], [s * 3.047, 1.329, 2.142], 'plaster', wall);
    k.box([1.989, 0.651, 0.215], [s * 1.889, 0.461, 2.149], 'plaster', wall);
    // Both leaves stand open on the veranda.
    const yaw = s * 1.323, cx = s * (0.912 - 0.427 * Math.cos(yaw)), cz = 2.165 + 0.427 * Math.sin(1.323);
    k.box([0.816, 2.194, 0.039], [cx, 1.334, cz], 'glass', glass, yaw);
    if (!detail) continue;
    k.box([0.137, 2.431, 0.268], [s * 0.936, 1.351, 2.141], 'wood', trim);
    k.box([0.104, 1.803, 0.201], [s * 2.828, 1.635, 2.135], 'wood', trim);
    k.box([1.897, 0.084, 0.381], [s * 1.899, 0.813, 2.155], 'wood', teak);
    k.box([0.492, 1.687, 0.037], [s * 2.535, 1.638, 2.076], 'glass', glass);
    k.box([0.078, 1.695, 0.17], [s * 2.274, 1.643, 2.139], 'wood', trim);
    k.box([0.168, 2.704, 0.181], [s * 3.105, 1.486, 2.812], 'wood', trim);
    k.box([0.224, 0.332, 0.252], [s * 3.105, 0.304, 2.812], 'stone', 0x9f8063);
    for (const t of [-1, 1]) {
      k.box([0.071, 2.288, 0.079], [cx + t * 0.396 * Math.cos(yaw), 1.334, cz - t * 0.396 * Math.sin(yaw)], 'wood', trim, yaw);
      k.box([0.748, 0.11, 0.082], [cx, 1.334 + t * 1.093, cz], 'wood', trim, yaw);
    }
    k.box([0.048, 0.454, 0.119], [cx - s * 0.28 * Math.cos(yaw), 1.291, cz + s * 0.28 * Math.sin(yaw)], 'metal', brass, yaw);
    k.box([0.186, 0.379, 0.158], [s * 3.041, 2.066, 2.323], 'lamp', warm);
    k.box([0.247, 0.067, 0.203], [s * 3.041, 2.282, 2.337], 'metal', brass);
    k.box([0.187, 0.159, 5.036], [s * 3.197, 0.216, -0.246], 'wood', trim);
    if (!near) continue;
    k.beam([s * 3.105, 2.068, 2.812], [s * 2.407, 2.735, 2.812], 0.127, 0.133, 'wood', trim);
    for (let i = 0; i < 11; i++) {
      k.box([0.092, 2.618, 0.078], [s * 3.296, 1.532, -2.483 + i * 0.449], 'wood', tint(teak));
      k.box([0.052, 0.524, 0.163], [s * (1.072 + i * 0.163), 0.49, 2.212], 'wood', tint(teak));
    }
    for (let i = 0; i < 5; i++) {
      k.box([0.251, 0.025, 0.202], [s * 3.041, 1.884 + 0.082 * i, 2.327], 'metal', trim);
    }
  }
  if (!detail) return k.merge();

  k.box([6.557, 0.12, 0.276], [0, 2.486, 2.158], 'wood', trim);
  k.box([6.776, 0.163, 0.177], [0, 2.719, 2.819], 'wood', trim);
  k.box([2.891, 0.475, 0.092], [0, 2.65, 3.012], 'wood', 0x653721);

  const colors = [0xb94737, 0x397c80, 0xefc867, 0x7e9b6d, 0xe7d6b7, 0x405976, 0xd28b51, 0x965163];
  if (near) signLamp(k, { at: [0, 2.65, 3.058] }, 1, 0.21, 0.16);
  if (near) letters(k, NAMES.shop.en, { at: [0, 2.65, 3.058] }, { cap: 0.27, color: gold, mat: 'sign', depth: 0.02, space: 0.12 });

  // Rear display and two side units. Local +z is the front of a shelf.
  function shelves(x: number, z: number, yaw: number, span: number) {
    const at = (u: number, y: number, v: number): V3 =>
      [x + u * Math.cos(yaw) + v * Math.sin(yaw), y, z - u * Math.sin(yaw) + v * Math.cos(yaw)];
    k.box([span, 2.029, 0.098], at(0, 1.151, -0.179), 'wood', trim, yaw);
    for (const sign of [-1, 1])
      k.box([0.064, 2.052, 0.459], at(sign * span / 2, 1.158, 0), 'wood', teak, yaw);
    const levels = near ? 5 : 3;
    for (let j = 0; j < levels; j++) {
      const y = 0.347 + j * (near ? 0.379 : 0.606);
      k.box([span - 0.055, 0.062, 0.432], at(0, y, 0.035), 'wood', tint(teak), yaw);
      const n = near ? Math.floor(span / 0.302) : 4;
      for (let m = 0; m < n; m++) {
        const pitch = (span - 0.14) / n, u = (m + 0.5 - n / 2) * pitch;
        const shade = colors[Math.floor(random() * colors.length)];
        const h = 0.147 + random() * 0.158;
        if (near && j === 3 && m % 4 !== 0) {
          k.cylinder(0.067, 0.059, h * 0.79, at(u, y + 0.027, 0.099), 'paint', shade, 6);
          k.cylinder(0.041, 0.029, 0.061, at(u, y + h * 0.79 + 0.019, 0.099), 'metal', brass, 4);
        } else {
          k.box([pitch * 0.856, h, 0.225], at(u, y + 0.028 + h / 2, 0.069), 'paint', shade, yaw);
          if (near && j === 2)
            k.box([pitch * 0.661, h * 0.309, 0.012], at(u, y + 0.044 + h / 2, 0.183), 'paint', wall, yaw);
        }
      }
    }
  }
  shelves(0, -2.321, 0, 5.504);
  shelves(-2.821, -0.062, Math.PI / 2, 3.804);
  shelves(2.821, -0.613, -Math.PI / 2, 2.681);

  k.box([1.536, 0.879, 0.687], [1.821, 0.58, 1.482], 'wood', teak);
  k.box([1.659, 0.098, 0.79], [1.821, 1.061, 1.482], 'stone', 0xe3c998);
  k.box([0.496, 0.127, 0.387], [1.607, 1.169, 1.521], 'metal', 0x393935);
  k.box([0.403, 0.285, 0.096], [1.607, 1.355, 1.484], 'metal', 0x463f38);
  k.box([0.334, 0.196, 0.022], [1.607, 1.359, 1.535], 'glass', glass);
  if (near) {
    for (let i = 0; i < 12; i++)
      k.box([0.114, 0.841, 0.033], [1.127 + i * 0.126, 0.584, 1.833], 'wood', tint(teak));
    for (const x of [-1.66, 1.66]) {
      k.cylinder(0.016, 0.016, 0.584, [x, 2.235, -0.449], 'metal', trim, 5);
      k.cylinder(0.228, 0.085, 0.202, [x, 2.06, -0.449], 'wood', teak, 12);
      k.cylinder(0.143, 0.146, 0.037, [x, 2.031, -0.449], 'lamp', warm, 10);
    }
    // Stacks of beach towels and woven sun hats on the left window table.
    k.box([1.432, 0.703, 0.701], [-1.782, 0.49, 1.557], 'wood', trim);
    k.box([1.503, 0.061, 0.779], [-1.782, 0.865, 1.557], 'wood', teak);
    for (let j = 0; j < 5; j++)
      k.box([0.661, 0.082, 0.473], [-1.462, 0.934 + j * 0.081, 1.59], 'fabric', colors[j], 0.076 * Math.sin(j));
    for (let i = 0; i < 3; i++) {
      const h = 0.889 + i * 0.06;
      k.cylinder(0.26, 0.258, 0.038, [-2.137, h, 1.624], 'fabric', tint(0xd8b675), 12);
      k.cylinder(0.134, 0.106, 0.139, [-2.137, h + 0.026, 1.624], 'fabric', tint(0xc7a469), 12);
    }
    k.cylinder(0.137, 0.128, 0.047, [-2.137, 1.064, 1.624], 'fabric', trim, 12);
  }
  return k.merge();
}
