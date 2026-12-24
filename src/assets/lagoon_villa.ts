import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [9, 17], height: 6.94, overwater: true };
// Bedroom, bath court, entry landing and lagoon deck y = 1.60. Water stair at x = -3.73.

const timber = 0x744333, teak = 0x915a40, dark = 0x492c26, frame = 0x302928;
const lime = 0xe9e1cc, tile = 0x945f50, linen = 0xe9e7dc, concrete = 0xc4b9a6;

export function build(detail: Detail) {
  const k = new Kit(), near = detail === 2, random = rng(216);
  const tone = (c: number, v = 7) => c + Math.round((random() * 2 - 1) * v) * 0x010101;

  // Long hip over one key. At each course a vertical clay nose stands proud
  // of the course below it. The last ring collapses onto the longitudinal ridge.
  function contour(t: number, drop = 0): V3[] {
    const a = 4.46 * (1 - t), b = 6.38 - 4.46 * t, y = 4.69 + (detail ? 2.16 : 2.25) * t - drop;
    return [[-a, y, 0.87 + b], [a, y, 0.87 + b], [a, y, 0.87 - b], [-a, y, 0.87 - b]];
  }
  const eave = contour(0), soffit = contour(0, 0.21), ridge = contour(1);
  const rows = near ? 15 : 1;
  k.face([...soffit].reverse(), 'wood', 0x6c4836);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    k.face([soffit[i], soffit[j], eave[j], eave[i]], 'wood', dark);
    for (let row = 0; row < rows; row++) {
      const a = contour(row / rows), b = contour((row + 1) / rows);
      const lip = near && row < rows - 1;
      const c = lip ? contour((row + 1) / rows, 0.027) : b;
      if (lip) k.face([c[i], c[j], b[j], b[i]], 'stone', 0x704436);
      const count = near ? Math.ceil(Math.hypot(a[i][0] - a[j][0], a[i][2] - a[j][2]) / 0.34) : 1;
      const at = (ring: V3[], t: number): V3 => [
        ring[i][0] + t * (ring[j][0] - ring[i][0]), ring[i][1], ring[i][2] + t * (ring[j][2] - ring[i][2]),
      ];
      const shade = near ? tone(tile, 5) : tile;
      for (let n = 0; n < count; n++) {
        const u = n / count, v = (n + 1) / count;
        const face = [at(a, u), at(a, v), at(c, v)];
        if (row < rows - 1 || i % 2) face.push(at(c, u));
        k.face(face, 'stone', near ? tone(shade) : shade);
      }
    }
    if (detail) k.beam(eave[i], ridge[i], 0.17, 0.115, 'stone', 0x805143);
  }
  if (detail) k.box([0.19, 0.15, 3.94], [0, 6.865, 0.87], 'stone', 0x805143);
  if (near) {
    for (let i = -7; i <= 7; i++) {
      k.box([0.085, 0.14, 3.97], [i * 0.57, 4.424, 5.15], 'wood', tone(dark));
      k.box([0.085, 0.14, 1.16], [i * 0.57, 4.424, -4.82], 'wood', tone(dark));
    }
    for (const s of [-1, 1]) for (let i = -7; i <= 6; i++)
      k.box([0.59, 0.13, 0.08], [s * 4.095, 4.428, i * 0.57 - 0.2], 'wood', tone(dark));
  }

  // The stair is cut into the outside corner. Split only the horizontal
  // surfaces, so there is no internal wall between the two parts of the deck.
  const edge = [[-4.5, 6.06], [-3, 6.06], [-3, 8.5], [4.5, 8.5], [4.5, -4.52], [-4.5, -4.52]];
  for (const [x, back, front] of [[-4.5, -4.52, 6.06], [-3, 6.06, 8.5]]) {
    const across = (y: number, z: number): V3[] => [[x, y, z], [4.5, y, z]];
    k.face([...across(1.22, back), ...across(1.22, front).reverse()], 'wood', dark);
    const n = near ? Math.ceil((front - back) / 0.15) : 1;
    for (let i = 0; i < n; i++) {
      const z = back + i * (front - back) / n, end = back + (i + 1) * (front - back) / n;
      const seam = near ? end - 0.007 : end;
      k.face([...across(1.6, seam), ...across(1.6, z).reverse()], 'wood', near ? tone(timber, 10) : timber);
      if (near) k.face([...across(1.6, end), ...across(1.6, seam).reverse()], 'wood', dark);
    }
  }
  edge.forEach(([x, z], i) => {
    const [u, v] = edge[(i + 1) % edge.length];
    const n = near ? 4 : 1;
    for (let j = 0; j < n; j++) {
      const y = 1.22 + 0.38 * j / n, top = y + 0.38 / n;
      k.face([[x, y, z], [u, y, v], [u, top, v], [x, top, z]], 'wood', near ? tone(timber) : timber);
    }
  });
  k.box([8.39, 1.56, 5.82], [0, 0.69, -1.87], 'stone', 0xb4a189);
  const piles = detail ? [[-4.14, 5.66], [-2.65, 8.09], [0.7, 8.09], [4.13, 8.09],
    [-3.96, 2.37], [0.7, 2.37], [4.13, 2.37], [-2.65, 5.66], [0.7, 5.66], [4.13, 5.66]]
    : [[-4.14, 5.66], [-2.65, 8.09], [0.7, 8.09], [4.13, 8.09]];
  for (const [x, z] of piles) {
    if (near) {
      k.cylinder(0.174, 0.161, 2.79, [x, -1.5, z], 'stone', tone(concrete), 10);
      k.box([0.56, 0.23, 0.56], [x, -0.12, z], 'stone', 0x938a72);
      k.cylinder(0.181, 0.175, 0.19, [x, -0.02, z], 'stone', 0x827866);
    } else if (detail) k.box([0.31, 2.79, 0.31], [x, -0.105, z], 'stone', concrete);
    else {
      // Caps are buried in the sand and inside the deck.
      const ring = [[x - 0.173, z + 0.11], [x + 0.173, z + 0.11], [x, z - 0.19]];
      ring.forEach(([u, v], i) => {
        const [a, b] = ring[(i + 1) % 3];
        k.face([[u, -1.5, v], [a, -1.5, b], [a, 1.25, b], [u, 1.25, v]], 'stone', concrete);
      });
    }
  }
  if (detail) {
    for (const x of [-2.65, 4.13]) {
      k.beam([x - 0.09, 0.09, 5.66], [x - 0.09, 1.14, 8.09], 0.087, 0.13, 'wood', dark);
      k.beam([x + 0.09, 1.14, 5.66], [x + 0.09, 0.09, 8.09], 0.087, 0.13, 'wood', dark);
    }
    for (let i = 0; i < 9; i++)
      k.box([1.21, 0.067, 0.248], [-3.73, 1.39 - i * 0.18, 6.21 + i * 0.268], 'wood', near ? tone(teak) : teak);
    for (const x of [-4.35, -3.11]) {
      k.beam([x, 1.51, 6.01], [x, -0.13, 8.43], 0.085, 0.16, 'wood', timber);
      for (const [y, z] of [[1.51, 6.04], [-0.04, 8.33]])
        k.box([0.069, 0.97, 0.069], [x, y + 0.43, z], 'wood', timber);
      k.beam([x, 2.45, 6.01], [x, 0.84, 8.39], 0.087, 0.07, 'wood', teak);
    }
  } else k.beam([-3.73, 1.54, 6.02], [-3.73, -0.09, 8.43], 1.29, 0.15, 'wood', timber);

  // Enclosed bedroom. The fabric sits inside the reveal, behind opaque panes.
  k.box([8.04, 2.98, 7.68], [0, 3.08, -0.64], 'plaster', lime);
  for (const s of [-1, 1]) {
    const x = s * 3.54;
    k.box([0.215, 2.86, 0.215], [x, 3, 5.73], 'wood', timber);
    if (detail) {
      k.box([0.16, 2.83, 0.28], [s * 3.11, 3, 3.29], 'wood', dark);
      k.box([0.16, 0.21, 4.012], [x, 4.29, 5.11], 'wood', dark);
    }
    if (!near) {
      const xSide = s * 4.046;
      const side: V3[] = [[xSide, 1.6, 3.19], [xSide, 1.6, -4.47], [xSide, 4.46, -4.47], [xSide, 4.46, 3.19]];
      k.face(s > 0 ? side : side.reverse(), 'wood', timber);
    }
    if (near) {
      k.box([0.27, 0.13, 0.27], [x, 1.66, 5.73], 'wood', teak);
      for (let i = 0; i < 19; i++)
        k.box([0.054, 0.144, 7.63], [s * 4.028, 1.68 + i * 0.151, -0.64], 'wood', tone(timber));
      for (const z of [-4.39, -0.7, 3.13])
        k.box([0.125, 2.89, 0.15], [s * 4.044, 3.03, z], 'wood', dark);
      k.box([0.18, 0.32, 0.15], [x, 3.51, 3.235], 'metal', 0x493b32);
      k.box([0.117, 0.22, 0.118], [x, 3.51, 3.317], 'lamp', 0xffd195);
    }
  }
  if (detail) {
    k.box([6.24, 0.29, 0.34], [0, 4.3, 3.24], 'plaster', lime);
    k.box([6.2, 2.48, 0.043], [0, 2.876, 3.247], 'fabric', linen);
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 1.02, pale = i !== 1 && i !== 4;
      const n = near && pale ? 10 : 1;
      for (let j = 0; j < n; j++) {
        const a = x - 0.51 + 1.02 * j / n, b = a + 1.02 / n;
        k.face([[a, 1.64, 3.35], [b, 1.64, 3.35], [b, 4.14, 3.35], [a, 4.14, 3.35]],
          'glass', pale ? (near ? tone(0xc1ced0, 10) : 0xc1ced0) : 0x22434b);
      }
    }
    for (let i = -3; i <= 3; i++)
      k.box([0.069, 2.52, 0.163], [i * 1.02, 2.89, 3.354], 'wood', frame);
    for (const y of [1.643, 4.14]) k.box([6.17, 0.09, 0.19], [0, y, 3.35], 'wood', frame);
    if (near) for (const s of [-1, 1]) {
      k.box([0.034, 0.36, 0.036], [s * 0.102, 2.64, 3.45], 'metal', 0xb49b72);
      for (const y of [2.49, 2.79]) k.box([0.044, 0.038, 0.105], [s * 0.102, y, 3.408], 'metal', 0x957955);
    }
  } else k.face([[-3.08, 1.61, 3.35], [3.08, 1.61, 3.35], [3.08, 4.16, 3.35], [-3.08, 4.16, 3.35]], 'glass', 0x93a9ae);

  // Full-height divider and a shorter ventilated privacy screen by the stairs.
  for (const s of [-1, 1]) {
    const height = s > 0 ? 2.79 : 1.89, length = s > 0 ? 4.92 : 2.55;
    const x = s * 4.393, z = 3.38 + length / 2;
    if (near) {
      const n = s > 0 ? 19 : 23;
      for (let i = 0; i < n; i++) k.box([0.076, height / n - (s > 0 ? 0.005 : 0.023), length],
        [x, 1.6 + height * (i + 0.5) / n, z], 'wood', tone(s > 0 ? teak : timber));
      for (const offset of [-0.49, 0, 0.49])
        k.box([0.127, height + 0.03, 0.105], [x, 1.6 + height / 2, z + length * offset], 'wood', dark);
    } else k.box([0.112, height + 0.018, length], [x, 1.6 + height / 2, z], 'wood', timber);
  }

  // Rear entry beside the walled, open-air bath.
  k.box([5.21, 1.74, 4.01], [1.54, 0.725, -6.495], 'stone', 0xb3a28c);
  if (!detail) k.box([5.13, 2.21, 3.97], [1.54, 2.69, -6.48], 'plaster', lime);
  else {
    for (const x of [-0.94, 4.02]) k.box([0.16, 2.26, 3.92], [x, 2.695, -6.394], 'plaster', lime);
    k.box([5.14, 2.24, 0.158], [1.54, 2.69, -8.402], 'plaster', lime);
    k.box([2.58, 1.41, 1.09], [-2.36, 0.89, -5.035], 'stone', concrete);
    k.box([1.28, 2.32, 0.13], [-2.34, 2.74, -4.52], 'wood', dark);
    k.box([1.11, 2.2, 0.08], [-2.34, 2.71, -4.566], 'wood', teak);
    for (let i = 0; i < 5; i++)
      k.box([1.72 - i * 0.002, 0.89, 0.293], [-2.34, 0.975 - 0.18 * i, -5.73 - i * 0.3], 'stone', concrete);
    if (near) {
      k.box([5.23, 0.077, 0.23], [1.54, 3.841, -8.38], 'stone', 0x9c8672);
      for (const x of [-0.94, 4.02]) k.box([0.215, 0.08, 3.88], [x, 3.85, -6.37], 'stone', 0x9c8672);
      k.box([2.61, 0.48, 1.38], [1.5, 1.82, -7.52], 'stone', 0xf1eddb);
      k.box([2.28, 0.035, 1.04], [1.5, 2.055, -7.52], 'stone', 0xbac8bd);
      for (let i = 0; i < 13; i++) k.box([0.98, 0.077, 0.04], [-2.34, 2.68 + i * 0.087, -4.612], 'wood', tone(timber));
      k.box([0.066, 0.26, 0.082], [-2.75, 2.56, -4.632], 'metal', 0xb99661);
      k.box([0.15, 0.265, 0.17], [-3.31, 3.45, -4.531], 'lamp', 0xffcd85);
    }
  }

  // Paired steamer loungers and the tea setting to the left of the sliders.
  for (const x of [1.08, 2.28]) {
    if (!detail) {
      const ends = (y: number, z: number): V3[] => [[x - 0.432, y, z], [x + 0.432, y, z]];
      k.face([...ends(2.09, 6.69), ...ends(2.09, 5.4).reverse()], 'fabric', linen);
      k.face([...ends(2.09, 5.4), ...ends(2.69, 4.81).reverse()], 'fabric', linen);
      k.face([...ends(1.78, 6.69), ...ends(2.09, 6.69).reverse()], 'wood', teak);
      continue;
    }
    k.box([0.91, 0.134, 1.97], [x, 1.91, 5.71], 'wood', teak);
    k.box([0.84, 0.122, 1.31], [x, 2.033, 6.03], 'fabric', linen);
    k.beam([x, 2.047, 5.41], [x, 2.67, 4.81], 0.83, 0.135, 'fabric', linen);
    if (near) {
      for (const u of [-0.39, 0.39]) for (const z of [4.82, 6.57])
        k.box([0.083, 0.32, 0.085], [x + u, 1.74, z], 'wood', tone(teak));
      k.box([0.62, 0.084, 0.32], [x, 2.13, 5.71], 'fabric', 0xca7049);
      k.box([0.53, 0.053, 0.26], [x, 2.19, 5.72], 'fabric', 0xf6ecdc);
    }
  }
  if (!detail) {
    for (const x of [-2.51, -1.46]) {
      k.face([[x - 0.36, 2.08, 4.82], [x + 0.36, 2.08, 4.82], [x + 0.36, 2.08, 4.17], [x - 0.36, 2.08, 4.17]], 'fabric', linen);
      k.face([[x - 0.36, 1.95, 4.17], [x + 0.36, 1.95, 4.17], [x + 0.36, 2.57, 4.17], [x - 0.36, 2.57, 4.17]], 'wood', teak);
    }
  } else {
    k.box([7.33, 0.22, 0.172], [0, 4.281, 5.73], 'wood', dark);
    for (const x of [-2.51, -1.46]) {
      k.box([0.76, 0.1, 0.72], [x, 1.96, 4.48], 'wood', teak);
      k.box([0.67, 0.11, 0.63], [x, 2.055, 4.5], 'fabric', linen);
      if (!near) {
        k.box([0.74, 0.62, 0.07], [x, 2.27, 4.154], 'wood', teak);
        continue;
      }
      for (const u of [-0.34, 0.34]) {
        for (const z of [4.18, 4.78]) k.box([0.058, 0.665, 0.058], [x + u, 1.93, z], 'wood', teak);
        k.box([0.077, 0.05, 0.77], [x + u, 2.272, 4.48], 'wood', teak);
      }
      for (let i = -3; i <= 3; i++) k.box([0.072, 0.6, 0.048], [x + i * 0.093, 2.283, 4.154], 'wood', tone(teak));
      k.box([0.46, 0.385, 0.157], [x, 2.275, 4.267], 'fabric', 0xb74032);
    }
    k.box([1.17, 0.054, 0.61], [-2, 2.053, 5.35], 'wood', teak);
    for (const x of [-2.51, -1.49]) for (const z of [5.11, 5.59])
      k.box([0.051, 0.47, 0.052], [x, 1.815, z], 'wood', teak);
    k.cylinder(0.17, 0.263, 0.48, [-2.53, 1.59, 7.98], 'stone', 0x383438, 12);
    k.cylinder(0.275, 0.275, 0.05, [-2.53, 2.028, 7.98], 'stone', 0x53494a, 12);
    if (!near) k.cylinder(0.059, 0.371, 0.83, [-2.53, 2.071, 7.98], 'foliage', 0x8d9d32, 6);
    if (near) for (let i = 0; i < 13; i++) {
      const a = i * 2.4, r = 0.23 + random() * 0.36, h = 3.34 - r * 1.27;
      const leaf = (t: number, side: number, y: number): V3 =>
        [-2.53 + r * t * Math.cos(a) - side * Math.sin(a), y, 7.98 + r * t * Math.sin(a) + side * Math.cos(a)];
      const base = leaf(0, 0, 2.052), tip = leaf(1, 0, h), mid = leaf(0.55, 0, h - 0.084);
      const l = leaf(0.52, -0.073, h - 0.14), rgt = leaf(0.52, 0.073, h - 0.14);
      const shade = tone(i % 2 ? 0xa4b33a : 0x778e31, 13);
      for (const face of [[base, mid, l], [mid, tip, l], [base, rgt, mid], [mid, rgt, tip],
        [base, l, rgt], [l, tip, rgt]]) k.face(face, 'foliage', shade);
    }
  }
  return k.merge();
}
