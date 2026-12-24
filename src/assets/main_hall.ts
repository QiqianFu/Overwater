import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { board, letters, gold } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [29, 30], height: 6.24, overwater: false };
// Sand y = 0.15, terrace boards y = 0.168. Hall shifted 4.1 m towards -z at merge.

const timber = 0x613927, trim = 0x88563b, white = 0xeee9da, sand = 0xd5be9b;
const glass = 0x244348, brass = 0xb49460, warm = 0xffdc96;

export function build(detail: Detail) {
  const k = new Kit(), near = detail === 2, random = rng(9201);
  const tint = (c: number, spread = 7) => c + Math.round((random() * 2 - 1) * spread) * 0x010101;
  const mix = (a: V3, b: V3, t: number): V3 =>
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const down = ([x, y, z]: V3, dy: number): V3 => [x, y - dy, z];

  // The outline, squared to the two roof axes. The valley and the
  // opposite hip meet at the elbow of the two ridges.
  const w = 13.725, d = 10.9, ix = 1.7, iz = -0.6;
  const rx = (w + ix) / 2, rz = (iz - d) / 2, left = -w + (d + iz) / 2;
  const plan = (inset: number, y: number): V3[] => [
    [-w + inset, y, iz - inset], [ix + inset, y, iz - inset],
    [ix + inset, y, d - inset], [w - inset, y, d - inset],
    [w - inset, y, -d + inset], [-w + inset, y, -d + inset],
  ];
  const edge = plan(0, 3.35), posts = plan(1.12, 3.488);
  const a: V3 = [left, 6.15, rz], b: V3 = [rx, 6.15, rz], c: V3 = [rx, 6.15, d - (w - ix) / 2];
  const ridge = [a, b, c, c, b, a];
  const courses = near ? 15 : detail ? 5 : 1;
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    const p = edge[i], q = edge[j], r = ridge[j], s = ridge[i];
    // Separate shingle courses without stacking overlapping sheets.
    for (let row = 0; row < courses; row++) {
      const u = mix(p, s, row / courses), v = mix(q, r, row / courses);
      const top = mix(p, s, (row + 1) / courses), end = mix(q, r, (row + 1) / courses);
      const n = near ? Math.ceil(Math.hypot(v[0] - u[0], v[2] - u[2]) / 0.93) : 1;
      const shade = tint(0x827467, near ? 6 : 3);
      let lo = u, hi = top;
      for (let l = 1; l <= n; l++) {
        const t = l === n ? 1 : (l - random() * 0.42) / n;
        const next = mix(u, v, t), upper = mix(top, end, t);
        k.face(s === r && row === courses - 1 ? [lo, next, upper] : [lo, next, upper, hi],
          'wood', near ? tint(shade) : shade);
        lo = next;
        hi = upper;
      }
    }
    const underside = (pt: V3) => down(pt, 0.24);
    k.face((s === r ? [p, s, q] : [p, s, r, q]).map(underside), 'wood', 0xc48c60);
    k.face([underside(p), underside(q), q, p], 'wood', timber);
    if (detail) {
      // Trim the long corner hip at the junction of the two ridge caps.
      const hip = i === 4 ? mix(p, s, 0.994) : s;
      k.beam(down(p, 0.04), down(hip, 0.04), 0.19 + i * 0.001, i % 2 ? 0.143 : 0.15, 'wood', 0x726457);
      k.beam(underside(p), underside(hip), 0.16 + i * 0.001, i % 2 ? 0.196 : 0.19, 'wood', timber);
      k.beam(posts[i], posts[j], 0.24, i % 2 ? 0.575 : 0.562, 'wood', timber);
      if (near) {
        const n = Math.ceil(Math.hypot(p[0] - q[0], p[2] - q[2]) / 1.18);
        for (let m = 1; m < n; m++)
          k.beam(underside(mix(p, q, m / n)), underside(mix(s, r, m / n)), 0.073, 0.11, 'wood', tint(timber));
      }
    }
  }
  // Sand continues out into the inside corner and around the front wing.
  k.box([29, 0.15, 29.4], [0, 0.075, 4.4], 'stone', sand);
  for (const [p, q] of [[a, b], [c, b]]) k.beam(p, q, 0.24, p === a ? 0.18 : 0.166, 'wood', 0x726457);

  // Stacked pairs of folding doors leave the full centre of each bay open.
  const bays = [4, 3, 2, 5, 6, 2];
  for (let i = 0; i < 6; i++) {
    const from = posts[i], to = posts[(i + 1) % 6];
    const angle = Math.atan2(from[2] - to[2], to[0] - from[0]);
    for (let j = 0; j < bays[i]; j++) {
      const [x, , z] = mix(from, to, j / bays[i]);
      if (detail) {
        k.cylinder(0.184, 0.184, 3.21, [x, 0.135, z], 'plaster', white, near ? 12 : 6);
        const folded = i !== 4 && j % 2 === 0;
        if (!near) {
          if (folded) k.box([0.318, 2.981, 0.86], [x + 0.39 * Math.cos(angle), 1.681,
            z - 0.39 * Math.sin(angle)], 'glass', glass, angle);
          continue;
        }
        k.cylinder(0.208, 0.208, 0.29, [x, 0.14, z], 'wood', timber, 10);
        k.cylinder(0.205, 0.205, 0.13, [x, 3.11, z], 'wood', trim, 10);
        if (!folded) continue;
        for (const side of [-1, 1]) {
          const leaf = angle + side * 1.43;
          const cx = x + (0.39 + side * 0.11) * Math.cos(angle);
          const cz = z - (0.39 + side * 0.11) * Math.sin(angle);
          k.box([0.78, 2.8, 0.035], [cx, 1.67, cz], 'glass', glass, leaf);
          for (const sign of [-1, 1]) {
            k.box([0.076, 2.99, 0.07], [cx + sign * 0.41 * Math.cos(leaf), 1.68,
              cz - sign * 0.41 * Math.sin(leaf)], 'wood', tint(timber), leaf);
            k.box([0.76, 0.13, 0.068], [cx, 1.68 + sign * 1.426, cz], 'wood', trim, leaf);
          }
        }
      } else if (j % 2 === 0 || i === 3 || i === 0) k.cylinder(0.231, 0.231, 3.46, [x, 0.14, z], 'plaster', white, 3);
    }
  }

  const dark = 0x3c2820, silver = 0xbab4a5, blue = 0x70beed;
  k.box([23.87, 3.23, 0.24], [0, 1.75, -9.83], 'plaster', white);
  if (detail) k.box([4.53, 2.91, 0.43], [0, 1.585, -9.54], 'wood', timber);
  if (detail) k.box([3.67, 2.15, 0.137], [0, 1.436, -9.267], 'glass', glass);
  const islands = [[-9.36, -5.51, 4.3], [-3.07, -5.51, 4.09], [3.32, -5.51, 4.19], [9.33, -5.51, 3.79]];
  for (const [x, z, len] of islands) {
    k.box([len, 0.82, 1.658], [x, 0.549, z], 'plaster', white);
    if (detail) k.box([len + 0.19, 0.164, 1.84], [x, 1.037, z], 'stone', 0xeee3cd);
    if (!detail) continue;
    k.box([len + 0.053, 0.395, 1.72], [x, 0.722, z], 'lamp', blue);
    k.box([len + 0.033, 0.093, 1.68], [x, 0.197, z], 'metal', silver);
    if (!near) continue;
    // Suspended amber pin lights over the chafing dishes.
    for (let j = 0; j < 17; j++) {
      const tx = x + (random() - 0.5) * len * 0.825, tz = z + (random() - 0.5) * 0.82;
      const h = 2.29 + random() * 0.73;
      k.box([0.014, 3.48 - h, 0.014], [tx, (3.48 + h) / 2, tz], 'metal', dark);
      k.cylinder(0.026, 0.023, 0.083, [tx, h - 0.072, tz], 'lamp', warm, 4);
    }
    k.box([len * 0.91, 0.086, 1.03], [x, 3.474, z], 'wood', dark);
    for (const side of [-1, 1]) {
      k.box([0.048, 0.786, 0.048], [x + side * len * 0.389, 1.504, z - 0.187], 'metal', brass);
      const tx = x + side * 0.91;
      const ceiling = 3.11 + 2.8 * Math.min(0.97, (tx + w) / 5.15, (w - tx) / (w - rx));
      k.box([0.044, ceiling - 3.43, 0.044], [tx, (ceiling + 3.49) / 2, z], 'metal', dark);
    }
    k.box([len * 0.822, 0.044, 0.979], [x, 1.891, z + 0.14], 'metal', silver);
    k.box([len * 0.784, 0.032, 0.081], [x, 1.859, z + 0.531], 'lamp', warm);
  }
  const outdoor: [number, number][] = [];
  for (const x of [-11.45, -7.42, -3.51, 3.51, 7.42, 11.45]) outdoor.push([x, 15.723]);
  for (const x of [-11.45, -7.42, -3.51]) for (const z of [2.136, 7.253]) outdoor.push([x, z]);
  if (!detail) {
    for (const [x, z] of outdoor) k.box([1.36, 0.763, 1.127], [x, 0.52, z], 'fabric', 0xe0d1b8);
    return k.merge(0, 0, -4.1);
  }

  for (const side of [-1, 1]) {
    k.box([8.98, 0.932, 0.913], [side * 7.19, 0.606, -9.045], 'plaster', white);
    k.box([9.14, 0.092, 1.063], [side * 7.19, 1.112, -9.045], 'stone', 0xb79669);
    k.box([8.97, 0.31, 0.052], [side * 7.19, 0.751, -8.568], 'lamp', blue);
    k.box([9.03, 0.6, 0.675], [side * 7.19, 2.917, -9.41], 'wood', dark);
    if (near) {
      k.box([8.89, 0.043, 0.102], [side * 7.19, 2.606, -9.166], 'lamp', warm);
      // Raised serving shelves in two bays between the wall piers.
      for (const centre of [4.16, 7.25]) {
        const x = side * centre;
        k.box([2.42, 0.026, 0.402], [x, 1.502, -9.332], 'glass', 0x90b3b1);
        for (const dx of [-1.13, 1.13]) for (const dz of [-0.15, 0.15])
          k.cylinder(0.019, 0.019, 0.331, [x + dx, 1.158, -9.332 + dz], 'metal', silver);
      }
      for (let j = 0; j < 4; j++) {
        const x = side * (2.616 + 3.091 * j);
        k.box([0.396, 3.262, 0.442], [x, 1.766, -9.36], 'plaster', white);
        k.box([0.181, 0.296, 0.124], [x, 2.297, -9.084], 'lamp', warm);
      }
    }
  }
  if (near) {
    for (let j = 0; j < 6; j++) {
      const y = 0.529 + j * 0.346;
      k.box([3.769, 0.046, 0.242], [0, y, -9.132], 'wood', trim);
      for (let m = 0; m < 13; m++)
        k.face([[-0.079, 0], [0.079, 0], [0.056, 0.173], [-0.056, 0.173]].map(
          ([dx, dy]): V3 => [(m - 6) * 0.28 + dx, y + 0.021 + dy, -9.17]), 'glass', tint(0x183333, 12));
    }
  }

  // Dark scissor trusses in the main span and returning over the dining bays.
  function truss(x: number, z: number, alongX: boolean) {
    const pt = (u: number, y: number): V3 => alongX ? [x + u, y, z] : [x, y, z + u];
    const half = alongX ? 4.92 : 4.05;
    for (const s of [-1, 1]) {
      k.beam(pt(s * half, 3.47), pt(0, 5.817), 0.163 + s * 0.003, 0.211, 'wood', timber);
      k.beam(pt(s * half, 3.47), pt(0, 4.385), 0.147 + s * 0.003, 0.189, 'wood', timber);
      if (near) {
        k.beam(pt(s * half * 0.53, 3.916), pt(-s * half * 0.277, 5.197), 0.116 + s * 0.003, 0.158, 'wood', trim);
        k.box([0.138, 0.778, 0.138], pt(s * half * 0.53, 4.254), 'wood', timber);
      }
    }
    k.box([0.187, 1.687, 0.187], pt(0, 5.027), 'wood', dark);
    if (near) fan(x, z + (alongX ? 0 : 2.37), alongX ? 4.31 : 3.945, 3.066);
  }
  for (const x of [-8.41, -5.235, -2.08, 1.095, 4.265, 7.425]) truss(x, rz, false);
  for (const z of [-0.53, 2.153, 4.844]) truss(rx, z, true);
  function fan(x: number, z: number, top: number, y: number) {
    k.cylinder(0.022, 0.022, top - y, [x, y, z], 'metal', 0x564438, 5);
    k.cylinder(0.142, 0.12, 0.15, [x, y - 0.08, z], 'metal', 0x5c5044);
    k.cylinder(0.149, 0.149, 0.023, [x, y - 0.031, z], 'metal', brass);
    const phase = random() * Math.PI;
    for (let i = 0; i < 4; i++) {
      const a = phase + i * Math.PI / 2;
      k.box([0.63, 0.026, 0.129], [x + Math.cos(a) * 0.425, y, z - Math.sin(a) * 0.425], 'wood', timber, a);
    }
  }

  // Crosswalk and approach boards over sand.
  for (let i = 0, n = near ? 52 : 1; i < n; i++) {
    const pitch = 11.61 / n;
    k.box([2.264, 0.048, pitch - 0.005], [0, 0.144, -1.31 + (i + 0.5) * pitch], 'wood', tint(0xa37a58));
  }
  for (let i = 0, n = near ? 12 : 1; i < n; i++) {
    const pitch = 2.064 / n;
    k.box([28.95, 0.05, pitch - 0.005], [0, 0.143, 10.31 + (i + 0.5) * pitch], 'wood', tint(0xa37a58));
  }

  function table(x: number, z: number, outside: boolean) {
    const cloth = outside ? tint(0xede5d5) : 0x62412d;
    k.box([1.37, 0.116, 1.126], [x, 0.846, z], outside ? 'fabric' : 'wood', cloth);
    if (near) {
      for (const s of [-1, 1]) {
        for (const t of [-1, 1]) k.box([0.077, 0.691, 0.077], [x + s * 0.57, 0.468, z + t * 0.467], 'wood', dark);
        if (outside) k.box([0.031, 0.389, 1.121], [x + s * 0.668, 0.663, z], 'fabric', cloth);
      }
      k.cylinder(0.071, 0.069, 0.161, [x, 0.9, z], 'lamp', warm, 6);
      k.cylinder(0.078, 0.078, 0.023, [x, 1.055, z], 'metal', brass, 6);
    } else k.box([0.413, 0.682, 0.389], [x, 0.47, z], 'wood', dark);
    for (const s of [-1, 1]) {
      const cz = z + s * 0.868;
      k.box([0.559, near ? 0.114 : 0.47, 0.537], [x, near ? 0.557 : 0.378, cz], 'fabric', 0x967859);
      k.box([0.568, 0.569, 0.097], [x, 0.788, cz + s * 0.266], 'wood', dark);
      if (!near) continue;
      for (const t of [-1, 1]) {
        k.box([0.05, 0.653, 0.053], [x + t * 0.254, 0.464, cz - s * 0.228], 'wood', trim);
        k.box([0.054, 0.385, 0.052], [x + t * 0.253, 0.322, cz + s * 0.253], 'wood', dark);
        k.box([0.061, 0.049, 0.532], [x + t * 0.257, 0.795, cz], 'wood', trim);
      }
    }
  }
  // The name on a board between two posts, at the edge of the terrace by the beach path.
  const sign = { at: [0, 1.62, 18.6] as V3 };
  for (const s of [-1, 1]) k.box([0.12, 2.02, 0.12], [s * 1.2, 1.12, 18.57], 'wood', timber);
  board(k, detail, sign, { w: 2.28, h: 0.72, t: 0.07, color: 0x4a2f22, rim: 0xb98d58, lamp: true });
  if (near) {
    letters(k, NAMES.buffet.en, sign, { cap: 0.27, color: gold, mat: 'sign', v: 0.1, depth: 0.009 });
    letters(k, NAMES.buffet.kind, sign, { cap: 0.12, color: gold, mat: 'sign', v: -0.21, space: 0.2 });
  }
  for (const [x, z] of outdoor) table(x, z, true);
  for (const x of [4.78, 10.691]) for (const z of [0.316, 4.271, 8.039]) table(x, z, false);
  return k.merge(0, 0, -4.1);
}
