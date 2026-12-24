import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { board, letters, gold } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [23.5, 22.3], height: 6.39, overwater: false };
// Sand floor y = 0.15. Turn the plan half a turn at merge to face the lounge towards +z.

const timber = 0x613927, trim = 0x88563b, white = 0xeee9da, sand = 0xd5be9b;
const glass = 0x244348, brass = 0xb49460, warm = 0xffdc96;

export function build(detail: Detail) {
  const k = new Kit(), near = detail === 2, random = rng(8186);
  const tint = (c: number, spread = 7) => c + Math.round((random() * 2 - 1) * spread) * 0x010101;
  const mix = (a: V3, b: V3, t: number): V3 =>
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const down = ([x, y, z]: V3, dy: number): V3 => [x, y - dy, z];

  // The outline, squared to the two roof axes. The valley and the
  // opposite hip meet at the elbow of the two ridges.
  const w = 11.75, d = 11.15, ix = -1.8, iz = -0.95;
  const rx = (w + ix) / 2, rz = (iz - d) / 2, left = -w + (d + iz) / 2;
  const plan = (inset: number, y: number): V3[] => [
    [-w + inset, y, iz - inset], [ix + inset, y, iz - inset],
    [ix + inset, y, d - inset], [w - inset, y, d - inset],
    [w - inset, y, -d + inset], [-w + inset, y, -d + inset],
  ];
  const edge = plan(0, 3.35), base = plan(0.6, 0.15), posts = plan(1.12, 3.488);
  const a: V3 = [left, 6.3, rz], b: V3 = [rx, 6.3, rz], c: V3 = [rx, 6.3, d - (w - ix) / 2];
  const ridge = [a, b, c, c, b, a];
  const courses = near ? 13 : detail ? 5 : 1;
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    const p = edge[i], q = edge[j], r = ridge[j], s = ridge[i];
    // Separate shingle courses without stacking overlapping sheets.
    for (let row = 0; row < courses; row++) {
      const u = mix(p, s, row / courses), v = mix(q, r, row / courses);
      const top = mix(p, s, (row + 1) / courses), end = mix(q, r, (row + 1) / courses);
      const n = near ? Math.ceil(Math.hypot(v[0] - u[0], v[2] - u[2]) / 0.91) : 1;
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
    k.face((s === r ? [p, s, q] : [p, s, r, q]).map(underside), 'wood', 0xc0996d);
    k.face([underside(p), underside(q), q, p], 'wood', timber);
    if (detail) {
      // Trim the long corner hip at the junction of the two ridge caps.
      const hip = i === 4 ? mix(p, s, 0.994) : s;
      k.beam(down(p, 0.04), down(hip, 0.04), 0.19 + i * 0.001, i % 2 ? 0.143 : 0.15, 'wood', 0x726457);
      k.beam(underside(p), underside(hip), 0.16 + i * 0.001, i % 2 ? 0.196 : 0.19, 'wood', 0x663f2c);
      k.beam(posts[i], posts[j], 0.24, i % 2 ? 0.575 : 0.562, 'wood', timber);
      if (near) {
        const n = Math.ceil(Math.hypot(p[0] - q[0], p[2] - q[2]) / 1.18);
        for (let m = 1; m < n; m++)
          k.beam(underside(mix(p, q, m / n)), underside(mix(s, r, m / n)), 0.073, 0.11, 'wood', tint(0x663f2c));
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
  const bays = [2, 3, 3, 5, 5, 2];
  for (let i = 0; i < 6; i++) {
    const from = posts[i], to = posts[(i + 1) % 6];
    const angle = Math.atan2(from[2] - to[2], to[0] - from[0]);
    for (let j = 0; j < bays[i]; j++) {
      const [x, , z] = mix(from, to, j / bays[i]);
      if (detail) {
        k.cylinder(0.184, 0.184, 3.21, [x, 0.135, z], 'plaster', white, near ? 12 : 6);
        const folded = j % 2 === 0;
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

  // The main circular bar has an open service gate to the rear.
  const centre = 0.47;
  const polar = (a: number, radius: number, y: number): V3 =>
    [rx + radius * Math.sin(a), y, centre - radius * Math.cos(a)];
  const steps = near ? 40 : detail ? 20 : 9;
  for (let i = 0; i < steps; i++) {
    const at = (j: number, r: number, h: number) => polar((j / steps - 0.5) * 5.92, r, h);
    // Section runs up the cabinet, out around the light band and stone
    // nosing, across the worktop, then down the inside of the counter.
    const section = detail ? [[3.23, 0.14], [3.23, 1.134], [3.23, 1.187],
      [3.29, 1.187], [3.29, 1.283], [2.584, 1.283], [2.584, 1.187], [2.61, 1.187],
      [2.61, 0.14]] : [[3.23, 0.14], [3.23, 1.283], [2.61, 1.283], [2.61, 0.14]];
    const point = (j: number, n: number) => at(j, section[n][0], section[n][1]);
    for (let n = 0; n < section.length; n++) {
      const m = (n + 1) % section.length;
      const lit = detail && n === 1;
      k.face([point(i, n), point(i, m), point(i + 1, m), point(i + 1, n)], lit ? 'lamp' : 'stone',
        lit ? warm : n < 2 ? 0xe2d2b5 : n >= section.length - 2 ? trim : white);
    }
    if (!i || i === steps - 1) {
      const ends = detail ? [[0, 1, 7, 8], [1, 2, 7], [3, 4, 5, 6]] : [[0, 1, 2, 3]];
      for (const indices of ends) {
        const cap = indices.map(n => point(i ? steps : 0, n));
        k.face(i ? cap : cap.reverse(), 'stone', white);
      }
    }
  }
  if (!detail) return k.merge(0, 0, 0, Math.PI);

  const dark = 0x382522, linen = 0xe0c8a4;
  // Raised illuminated bottle display and stepped presentation shelves.
  k.box([3.24, 0.813, 1.43], [rx, 0.55, centre], 'wood', timber);
  for (let tier = 0; tier < 3; tier++) {
    const y = 0.976 + tier * 0.347, w = 3.35 - 0.43 * tier;
    k.box([w, 0.069, 1.58 - tier * 0.446], [rx, y, centre], 'stone', white);
    k.box([w - 0.45, 0.303, 1.123 - tier * 0.44], [rx, y + 0.17, centre], 'lamp', 0x73d9ef);
  }

  // Concentric pearl strands hung from a timber canopy. Faceted beads share
  // the string axis and alternate in size like drops of shell.
  k.cylinder(2.47, 2.41, 0.135, [rx, 4.558, centre], 'wood', 0x98663d, near ? 32 : 12);
  k.cylinder(0.137, 0.137, 1.5, [rx, 4.66, centre], 'metal', brass);
  const strands = near ? 48 : 18;
  for (let j = 0; j < strands; j++) {
    const angle = j * Math.PI * 2 / strands;
    const [x, , z] = polar(angle, j % 3 ? 2.269 : 1.851, 0);
    const y = 2.66 + random() * 0.37;
    if (!near) {
      k.box([0.075, 4.59 - y, 0.075], [x, (4.59 + y) / 2, z], 'lamp', warm);
      continue;
    }
    const n = 10;
    for (let i = 0; i < n; i++) {
      const low = y + i * (4.57 - y) / n, high = low + (4.57 - y) / n;
      const rad = (i % 2 ? 0.043 : 0.057), mid = (low + high) / 2;
      const bead: V3[] = [[x - rad, mid, z], [x, mid, z + rad], [x + rad, mid, z], [x, mid, z - rad]];
      const color = tint(0xf6e3be, 6);
      for (let m = 0; m < 4; m++) {
        const p = bead[m], q = bead[(m + 1) % 4];
        k.face([p, q, [x, high, z]], j % 4 === 0 ? 'lamp' : 'plaster', color);
        k.face([q, p, [x, low, z]], 'plaster', color);
      }
    }
  }
  for (let j = -6; j <= 6; j++) {
    const angle = j * 0.389, [x, , z] = polar(angle, 3.736, 0);
    k.box([0.493, 0.699, 0.453], [x, 0.491, z], 'wood', dark, -angle);
    k.box([0.54, 0.108, 0.502], [x, 0.89, z], 'fabric', 0x52362c, -angle);
    if (near) {
      k.box([0.391, 0.041, 0.473], [x, 0.371, z], 'metal', brass, -angle);
      if (j % 2) {
        const [tx, , tz] = polar(angle, 2.958, 0);
        k.cylinder(0.069, 0.069, 0.04, [tx, 1.28, tz], 'metal', brass);
        k.cylinder(0.054, 0.063, 0.161, [tx, 1.314, tz], 'lamp', warm);
      }
    }
  }
  const sofa = (x: number, z: number, angle: number) => {
    const at = (u: number, y: number, v: number): V3 =>
      [x + u * Math.cos(angle) + v * Math.sin(angle), y, z - u * Math.sin(angle) + v * Math.cos(angle)];
    k.box([2.32, 0.243, 0.878], at(0, 0.434, 0), 'wood', dark, angle);
    k.box([2.18, 0.465, 0.197], at(0, 0.786, -0.37), 'fabric', linen, angle);
    if (near) {
      for (const sign of [-1, 1]) {
        k.box([1.061, 0.163, 0.699], at(sign * 0.537, 0.621, 0.089), 'fabric', tint(linen), angle);
        k.box([0.093, 0.102, 0.93], at(sign * 1.114, 0.771, 0), 'wood', timber, angle);
        for (const side of [-1, 1])
          k.box([0.079, 0.641, 0.074], at(sign * 1.113, 0.454, side * 0.398), 'wood', dark, angle);
        k.box([0.413, 0.391, 0.136], at(sign * 0.743, 0.891, -0.175), 'fabric', tint(0x837547), angle + sign * 0.26);
      }
    } else k.box([2.15, 0.15, 0.724], at(0, 0.621, 0.081), 'fabric', linen, angle);
  };
  for (const [x, z, angle] of [[2.14, -7, 0], [7.25, -7, 0], [2.55, 7.58, 0],
    [7.2, 7.58, 0], [-4.33, -5.55, 0], [-8.14, -5.55, 0]]) {
    for (const s of [-1, 1]) sofa(x, z + s * 1.414, angle + (s > 0 ? Math.PI : 0));
    k.cylinder(0.54, 0.607, 0.299, [x, 0.139, z], 'wood', dark, near ? 12 : 6);
    if (near) {
      k.cylinder(0.634, 0.634, 0.051, [x, 0.432, z], 'stone', 0x9b8467);
    }
  }
  if (near) {
    fan(rx, centre, 4.595, 3.84);
    for (const x of [2.14, 7.25, -4.33, -8.14]) fan(x, -6.12, x < -6 ? 5.25 : x > 7 ? 5.112 : 6.086, 3.26);
    for (const x of [2.55, 7.2]) fan(x, 7.1, 4.901, 3.24);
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

  // The name hangs below the beam on the side of the lobby and on the side of the beach.
  for (const face of [{ at: [-10.78, 2.96, -4.06] as V3, yaw: -Math.PI / 2 }, { at: [4.25, 2.96, -10.18] as V3, yaw: Math.PI }]) {
    board(k, detail, face, { w: 2.3, h: 0.46, color: 0x35211a, rim: brass, lamp: true });
    if (near) letters(k, NAMES.lobbyBar.en, face, { cap: 0.26, color: gold, mat: 'sign', depth: 0.009 });
  }

  return k.merge(0, 0, 0, Math.PI);
}
