import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { mark } from './signs/board';

export const meta: AssetMeta = { footprint: [27.2, 24], height: 6.12, overwater: false };
// Sand floor y = 0.15. Entry from +z centred at x = 8.7.

const timber = 0x613927, trim = 0x88563b, white = 0xeee9da, sand = 0xd5be9b;
const glass = 0x244348, brass = 0xb49460, warm = 0xffdc96;

export function build(detail: Detail) {
  const k = new Kit(), near = detail === 2, random = rng(9202);
  const tint = (c: number, spread = 7) => c + Math.round((random() * 2 - 1) * spread) * 0x010101;
  const mix = (a: V3, b: V3, t: number): V3 =>
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const down = ([x, y, z]: V3, dy: number): V3 => [x, y - dy, z];

  // The outline, squared to the two roof axes. The valley and the
  // opposite hip meet at the elbow of the two ridges.
  const w = 13.6, d = 12, ix = 3.8, iz = -0.3;
  const rx = (w + ix) / 2, rz = (iz - d) / 2, left = -w + (d + iz) / 2;
  const plan = (inset: number, y: number): V3[] => [
    [-w + inset, y, iz - inset], [ix + inset, y, iz - inset],
    [ix + inset, y, d - inset], [w - inset, y, d - inset],
    [w - inset, y, -d + inset], [-w + inset, y, -d + inset],
  ];
  const edge = plan(0, 3.35), base = plan(0.6, 0.15), posts = plan(1.12, 3.488);
  const a: V3 = [left, 6.03, rz], b: V3 = [rx, 6.03, rz], c: V3 = [rx, 6.03, d - (w - ix) / 2];
  const ridge = [a, b, c, c, b, a];
  const courses = near ? 20 : detail ? 5 : 1;
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    const p = edge[i], q = edge[j], r = ridge[j], s = ridge[i];
    // Separate shingle courses without stacking overlapping sheets.
    for (let row = 0; row < courses; row++) {
      const u = mix(p, s, row / courses), v = mix(q, r, row / courses);
      const top = mix(p, s, (row + 1) / courses), end = mix(q, r, (row + 1) / courses);
      const n = near ? Math.ceil(Math.hypot(v[0] - u[0], v[2] - u[2]) / 0.739) : 1;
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
    k.face((s === r ? [p, s, q] : [p, s, r, q]).map(underside), 'plaster', 0xf1e4ce);
    k.face([underside(p), underside(q), q, p], 'wood', timber);
    if (detail) {
      // Trim the long corner hip at the junction of the two ridge caps.
      const hip = i === 4 ? mix(p, s, 0.994) : s;
      k.beam(down(p, 0.04), down(hip, 0.04), 0.19 + i * 0.001, i % 2 ? 0.143 : 0.15, 'wood', 0x726457);
      k.beam(underside(p), underside(hip), 0.16 + i * 0.001, i % 2 ? 0.196 : 0.19, 'wood', 0xa27551);
      k.beam(posts[i], posts[j], 0.24, i % 2 ? 0.575 : 0.562, 'wood', timber);
      if (near) {
        const n = Math.ceil(Math.hypot(p[0] - q[0], p[2] - q[2]) / 1.18);
        for (let m = 1; m < n; m++)
          k.beam(underside(mix(p, q, m / n)), underside(mix(s, r, m / n)), 0.073, 0.11, 'wood', tint(0xa27551));
      }
    }
    k.face([down(base[i], 0.15), down(base[j], 0.15), base[j], base[i]], 'stone', 0xb9a07b);
  }
  for (const points of [[base[0], base[1], base[4], base[5]], [base[1], base[2], base[3], base[4]]]) {
    k.face(points, 'stone', sand);
    k.face(points.map(p => down(p, 0.15)).reverse(), 'stone', sand);
  }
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
        const folded = i !== 3 && i !== 4;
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
      } else k.box([0.34, 3.46, 0.34], [x, 1.87, z], 'plaster', white);
    }
  }

  // Reception along the east side. Return rooms terminate at a panelled wall.
  k.box([0.21, 3.224, 11.9], [12.48, 1.75, -1.6], 'wood', timber);
  k.box([0.14, 2.97, 6.6], [12.33, 1.68, -1.6], 'plaster', white);
  k.box([0.89, 0.99, 9.4], [10.66, 0.64, -1.6], 'plaster', white);
  k.box([1.05, 0.098, 9.6], [10.66, 1.17, -1.6], 'wood', trim);
  k.box([0.17, 3.28, 0.25], [10.66, 1.78, -4.9], 'plaster', white);
  k.box([0.17, 3.28, 0.25], [10.66, 1.78, 1.7], 'plaster', white);
  k.box([2.37, 0.27, 11.8], [11.41, 3.25, -1.6], 'plaster', white);
  k.box([0.2, 3.35, 13.6], [0, 1.79, -10.89], 'wood', timber, Math.PI / 2);
  // Bowed guest relations desk faces the pair of visitor chairs.
  const curvedDesk = (width: number, depth: number, y: number, height: number, top: boolean) => {
    const segments = near ? 10 : 1;
    const section = (n: number): V3[] => {
      const t = 2 * n / segments - 1, x = -3.3 + t * width / 2, z = (top ? -7.06 : -6.99) - t * t * 0.29;
      return [[x, y, z + depth], [x, y + height, z + depth], [x, y + height, z], [x, y, z]];
    };
    const panel = (pts: V3[]) => k.face(pts, top ? 'wood' : 'plaster', top ? trim : white);
    panel(section(0));
    for (let n = 0; n < segments; n++) {
      const l = section(n), r = section(n + 1);
      for (let m = 0; m < 4; m++) panel([l[m], r[m], r[(m + 1) % 4], l[(m + 1) % 4]]);
    }
    panel(section(segments).reverse());
  };
  curvedDesk(3.5, 0.853, 0.138, 0.969, false);
  curvedDesk(3.71, 0.928, 1.098, 0.089, true);
  if (!detail) return k.merge();

  // Timber insert across the high central section of the vaulted ceiling.
  k.box([3.53, 0.12, 16.4], [rx, 4.84, 0.44], 'wood', 0xbb916c);
  for (const sign of [-1, 1]) {
    k.box([0.09, 0.12, 16.48], [rx + sign * 1.75, 4.77, 0.44], 'wood', trim);
    k.box([0.08, 0.075, 16.38], [rx + sign * 1.69, 4.83, 0.44], 'lamp', warm);
    k.box([0.14, 2.89, 1.66], [12.28, 1.61, -1.6 + sign * 4.52], 'glass', glass);
    k.box([0.19, 0.39, 0.18], [10.53, 2.19, -1.6 + sign * 3.3], 'lamp', warm);
  }
  k.box([0.052, 0.052, 9.31], [10.19, 1.091, -1.6], 'lamp', warm);
  k.box([0.93, 0.134, 9.45], [10.66, 0.207, -1.6], 'wood', timber);
  for (let j = 0; j < 4; j++) {
    const x = -5.1 + j * 3.4;
    k.box([2.85, 1.82, 0.084], [x, 1.74, -10.752], 'glass', glass);
    if (near) for (let n = 0; n < 17; n++)
      k.box([2.99, 0.075, 0.14], [x, 0.9 + n * 0.105, -10.65], 'wood', tint(trim));
  }

  if (near) {
    for (let i = 0; i < 21; i++)
      k.box([0.164, 0.053, 16.32], [rx + (i - 10) * 0.166, 4.764, 0.44], 'wood', tint(0xb98a61));
    for (const z of [-5.8, -1.6, 2.6, 6.6]) {
      k.box([3.634, 0.158, 0.094], [rx, 4.87, z], 'wood', trim);
      for (const s of [-1, 1])
        k.box([0.072, 0.402, 0.087], [rx + s * 1.54, 5.084, z], 'wood', timber);
      fan(rx, z, 4.8, 3.49);
      for (const x of [5.91, 11.49]) fan(x, z, 4.385, 3.104);
    }
    for (const x of [-8, -3, 2]) fan(x, -6.1, 5.81, 3.44);
    for (const z of [-5.7, -3.2, 0.3, 2.32]) {
      k.box([0.24, 0.036, 0.43], [10.73, 1.234, z], 'metal', brass);
      k.box([0.052, 0.31, 0.46], [10.62, 1.379, z], 'metal', 0x413e39);
      k.box([0.021, 0.25, 0.415], [10.648, 1.389, z], 'glass', glass);
    }
    // The mark of the island on the white stone panel.
    mark(k, { at: [12.26, 2.1, -1.6], yaw: -Math.PI / 2 }, 1.7, 0xd9a759, brass, 0.02);
  }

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

  // Bent cane tub chairs, with a padded seat inside the continuous curved rail.
  function chair(x: number, z: number, yaw: number) {
    const tan = tint(0xc5b39b), cane = tint(0xd8ceb6);
    if (!near) {
      k.box([0.93, 0.49, 0.88], [x, 0.388, z], 'fabric', tan, yaw);
      k.box([0.95, 0.44, 0.19], [x - 0.36 * Math.sin(yaw), 0.842, z - 0.36 * Math.cos(yaw)], 'wood', cane, yaw);
      return;
    }
    k.cylinder(0.51, 0.51, 0.11, [x, 0.14, z], 'wood', cane, 12);
    k.cylinder(0.435, 0.445, 0.335, [x, 0.241, z], 'fabric', tan, 12);
    k.cylinder(0.45, 0.433, 0.029, [x, 0.554, z], 'fabric', white, 12);
    const arc = (j: number, r: number, level: number): V3 => {
      const t = (j - 6) * 0.339;
      return [x - r * Math.sin(yaw + t), level + (level > 0.7 ? 0.159 * Math.cos(t) : 0), z - r * Math.cos(yaw + t)];
    };
    const rail = (j: number) => [arc(j, 0.51, 0.243), arc(j, 0.539, 0.909), arc(j, 0.444, 0.909), arc(j, 0.43, 0.243)];
    for (let j = 0; j < 12; j++) {
      const l = rail(j), r = rail(j + 1);
      for (let n = 0; n < 4; n++) {
        const m = (n + 1) % 4;
        k.face([l[n], r[n], r[m], l[m]], 'wood', tint(cane, 3));
      }
      if (!j) k.face(l, 'wood', cane);
      if (j === 11) k.face(r.reverse(), 'wood', cane);
    }
    k.box([0.54, 0.405, 0.163], [x - 0.28 * Math.sin(yaw), 0.778, z - 0.28 * Math.cos(yaw)], 'fabric', tint(0xab967a), yaw);
  }
  for (const [x, z, angle, count] of [[6.24, 6.89, 0.4, 3], [6.48, 2.28, 0.28, 3],
    [6.86, -2.72, 0.14, 3], [6.51, -7.52, 0, 4], [0.8, -4.83, 0.84, 4],
    [-8.81, -4.49, 0.49, 4], [-8.82, -8.46, 0.3, 3]]) {
    k.cylinder(0.41, 0.39, 0.38, [x, 0.139, z], 'wood', 0xb69f80, near ? 12 : 6);
    if (near) {
      k.cylinder(0.482, 0.482, 0.052, [x, 0.51, z], 'stone', 0x958973, 14);
      k.cylinder(0.074, 0.101, 0.16, [x, 0.559, z], 'plaster', white);
      for (let i = 0; i < 5; i++)
        k.beam([x, 0.68, z], [x + 0.136 * Math.cos(i * 1.27), 0.84, z + 0.136 * Math.sin(i * 1.27)], 0.066, 0.034, 'foliage', tint(0x50662c));
    }
    for (let n = 0; n < count; n++) {
      const t = angle + n * Math.PI * 2 / count;
      chair(x - Math.sin(t) * 1.21, z - Math.cos(t) * 1.21, t);
    }
  }
  for (const x of [-4.36, -2.26]) chair(x, -5.37, Math.PI);

  // The ridged giant clam at the entrance, filled with sand and flowers.
  const lobes = near ? 40 : 16;
  const shell = (j: number, r: number, h: number): V3 => {
    const a = j * Math.PI * 2 / lobes, wave = Math.cos(8 * a);
    return [8.84 + r * (1 + 0.053 * wave) * Math.sin(a), h + r * r * 0.09 * wave, 7.09 + r * 0.73 * Math.cos(a)];
  };
  for (let j = 0; j < lobes; j++) {
    const profile = (i: number) => [shell(i, 0.47, 0.136), shell(i, 0.88, 0.306), shell(i, 1, 0.56), shell(i, 0.93, 0.555), shell(i, 0.75, 0.371)];
    const l = profile(j), r = profile(j + 1);
    for (let n = 0; n < 4; n++) k.face([l[n], r[n], r[n + 1], l[n + 1]], 'stone', tint(white));
    k.face([[8.84, 0.136, 7.09], r[0], l[0]], 'stone', white);
    k.face([[8.84, 0.387, 7.09], l[4], r[4]], 'stone', sand);
  }
  if (near) for (let i = 0; i < 7; i++)
    k.cylinder(0.033, 0.065, 0.054, [8.84 + 0.51 * Math.sin(i * 0.9), 0.39, 7.09 + 0.235 * Math.cos(i * 0.9)], 'foliage', 0xc03938, 5);

  const carving = 0x784229;
  k.cylinder(0.356, 0.247, 0.78, [8.84, 0.131, 5.64], 'wood', carving);
  k.cylinder(0.153, 0.244, 0.55, [8.84, 0.895, 5.64], 'wood', carving);
  k.cylinder(0.127, 0.163, 0.328, [8.84, 1.42, 5.64], 'wood', carving);
  k.cylinder(0.342, 0.068, 0.181, [8.84, 1.704, 5.64], 'wood', trim);
  if (near) {
    for (const s of [-1, 1]) {
      const knee: V3 = [8.84 + s * 0.15, 0.89, 6];
      k.beam([8.84 + s * 0.112, 0.93, 5.64], knee, 0.138, 0.164, 'wood', carving);
      k.beam(knee, [knee[0], 0.454, 5.92], 0.101, 0.105, 'wood', carving);
      k.beam([8.84 + s * 0.201, 1.397, 5.64], [8.84 + s * 0.29, 1.136, 5.76], 0.111, 0.113, 'wood', trim);
      k.beam([8.84 + s * 0.29, 1.136, 5.76], knee, 0.096, 0.098, 'wood', trim);
    }
    for (const [x, z] of [[10.79, 3.91], [10.79, -7.12], [-11.55, -2], [-5.62, -7.23], [4.98, 9.95], [11.87, 9.95]]) {
      k.cylinder(0.272, 0.401, 0.61, [x, 0.134, z], 'plaster', white, 12);
      k.cylinder(0.37, 0.365, 0.051, [x, 0.718, z], 'stone', 0x4b392b);
      for (let i = 0; i < 9; i++) {
        const t = i * 2.4, dx = Math.sin(t), dz = Math.cos(t);
        const height = 1.2 + random() * 0.45, reach = 1.89 - height;
        k.beam([x, 0.74, z], [x + 0.6 * reach * dx, height - 0.1, z + 0.6 * reach * dz], 0.108, 0.032, 'foliage', tint(0x35532e, 14));
        k.beam([x + 0.59 * reach * dx, height - 0.11, z + 0.59 * reach * dz], [x + reach * dx, height, z + reach * dz], 0.086, 0.023, 'foliage', tint(0x537536, 14));
      }
    }
  }
  return k.merge();
}
