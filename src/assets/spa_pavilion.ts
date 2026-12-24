import { Kit, type AssetMeta, type Detail, type PoolSpec, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [7, 10], height: 6.42, overwater: true };
/** The round tub on the treatment deck. */
export const pools: PoolSpec[] = [{
  outline: Array.from({ length: 16 }, (_, i): [number, number] => [0.86 * Math.sin(Math.PI * i / 8), 2.86 + 0.86 * Math.cos(Math.PI * i / 8)]),
  level: 1.737, depth: 0.55, tile: 0xb9dcd8, floor: 0xa9d2d0,
}];
// Door landing, treatment room and pointed sun deck y = 1.70. Door centred at -z.

const teak = 0x95664d, siding = 0x704433, trim = 0x4a3029, pile = 0x604d3e;
const slate = 0x867e79, glass = 0x22434a;
const mix = (a: V3, b: V3, t: number): V3 =>
  [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];

export function build(detail: Detail) {
  const k = new Kit(), near = detail === 2, random = rng(397);
  const tone = (base: number, spread = 8) => base + Math.round((random() * 2 - 1) * spread) * 0x010101;

  // Stations along the gunwale, from the jetty to the bow. The two last
  // screen posts leave a view of the water from the sunken bath.
  const stations = [[-5, 2.82], [-3.5, 3.27], [-1.4, 3.5], [0.45, 3.42],
    [1.85, 3.08], [3.06, 2.32], [4.06, 1.32], [5, 0]];
  const hull = detail ? stations : stations.filter((_, i) => [0, 2, 4, 6, 7].includes(i));
  const outline = (y: number): V3[] => [
    ...[...hull].reverse().map(([z, x]): V3 => [x, y, z]),
    ...hull.slice(0, -1).map(([z, x]): V3 => [-x, y, z]),
  ];
  // Start at the tip and descend the starboard side, including both transom corners.
  const top = outline(1.7), low = outline(1.36);
  k.face([...low].reverse(), 'wood', trim);
  for (let i = 0; i < low.length; i++) {
    const j = (i + 1) % low.length;
    const n = near ? Math.ceil(Math.hypot(low[j][0] - low[i][0], low[j][2] - low[i][2]) / 0.13) : 1;
    for (let p = 0; p < n; p++) {
      const a = p / n, b = (p + 1) / n;
      k.face([mix(low[i], low[j], a), mix(low[i], low[j], b), mix(top[i], top[j], b), mix(top[i], top[j], a)],
        'wood', tone(siding, near ? 13 : 3));
    }
  }
  if (!near) k.face(top, 'wood', teak);
  else for (let i = 1; i < hull.length; i++) {
    const [z, w] = hull[i - 1], [end, width] = hull[i], n = Math.ceil((end - z) / 0.15);
    const row = (s: number, t: number): V3 => [s * (w + (width - w) * t), 1.7, z + (end - z) * t];
    for (let j = 0; j < n; j++) {
      const a = j / n, b = (j + 0.955) / n, c = (j + 1) / n;
      k.face([row(-1, b), row(1, b), row(1, a), row(-1, a)], 'wood', tone(teak, 12));
      k.face(!width && j === n - 1 ? [row(0, c), row(1, b), row(-1, b)] :
        [row(-1, c), row(1, c), row(1, b), row(-1, b)], 'wood', trim);
    }
  }

  for (const s of [-1, 1]) {
    for (const [x, z] of (detail ? [[2.5, -4.6], [2.95, -1.6], [2.86, 1.4], [1.72, 3.32]] : [[2.5, -4.6], [2.86, 1.4]])) {
      if (near) {
        k.cylinder(0.15, 0.136, 4.42, [s * x, -3, z], 'wood', pile);
        k.cylinder(0.155, 0.15, 0.59, [s * x, -0.18, z], 'wood', 0x544f3c);
        k.beam([s * x, -0.6, z + s * 0.084], [-s * x, 1.28, z + s * 0.084], 0.14, 0.16, 'wood', pile);
        if (s > 0 && z < 2) k.box([2 * x + 0.45, 0.21, 0.31], [0, 1.28, z], 'wood', trim);
      } else k.box([0.27, 4.4, 0.27], [s * x, -0.8, z], 'wood', pile);
    }
    if (near) {
      k.beam([s * 2.7, -0.58, -4.6], [s * 3.1, 1.31, -1.6], 0.14, 0.16, 'wood', pile);
      k.beam([s * 2.72, -0.62, 1.4], [s * 2.8, 1.3, -1.6], 0.14, 0.16, 'wood', pile);
    }
    const screen = detail ? stations.slice(1, -1) : [stations[1], stations[4], stations[6]];
    for (let i = 0; i < screen.length; i++) {
      const [z, x] = screen[i], a: V3 = [s * (x - 0.08), 1.7, z];
      if (detail) k.box([0.11, 2.11, 0.11], [a[0], 2.745, z], 'wood', trim);
      if (!i) continue;
      const [pz, px] = screen[i - 1], b: V3 = [s * (px - 0.08), 1.7, pz];
      const inset = 0.034 / Math.hypot(a[0] - b[0], z - pz);
      const start = mix(a, b, inset), end = mix(b, a, inset);
      const rail = (y: number, h: number, w: number, color: number) =>
        k.beam([start[0], y, start[2]], [end[0], y, end[2]], w, h, 'wood', color);
      if (near) {
        for (let j = 0; j < 15; j++) rail(1.81 + j * 0.13, 0.113, 0.048, tone(0x775344, 12));
        const m = mix(a, b, 0.5);
        k.box([0.077, 2, 0.075], [m[0], 2.75, m[2]], 'wood', siding);
      } else if (detail) rail(2.75, 1.97, 0.055, 0x735040);
      else {
        const A: V3 = [a[0], 3.8, z], B: V3 = [b[0], 3.8, pz];
        k.face([a, b, B, A], 'wood', siding);
        k.face([[a[0] - s * 0.06, 1.7, z], [A[0] - s * 0.06, 3.8, z], [B[0] - s * 0.06, 3.8, pz], [b[0] - s * 0.06, 1.7, pz]], 'wood', siding);
      }
      if (detail) rail(3.804, 0.065, 0.127, 0x986e53);
    }
  }
  if (detail) k.cylinder(0.115, 0.11, 4.39, [0, -3, 4.61], 'wood', pile, 6);

  // Low ceramic lip and inset water, with a darker inner step and spa jets.
  const sides = [6, 14, 32][detail];
  if (!detail) {
    k.cylinder(1.02, 1.02, 0.088, [0, 1.69, 2.86], 'stone', 0xeee3cc, sides);
    k.cylinder(0.885, 0.885, 0.012, [0, 1.774, 2.86], 'poolWater', 0x55bfc1, sides);
  } else {
    const circle = (r: number, y: number): V3[] => Array.from({length: sides}, (_, i) => {
      const t = 2 * Math.PI * i / sides;
      return [r * Math.sin(t), y, 2.86 + r * Math.cos(t)];
    });
    const base = circle(1.02, 1.688), lip = circle(1.02, 1.798), edge = circle(0.884, 1.813);
    const water = circle(0.86, 1.737), deep = circle(0.695, 1.737);
    k.face([...base].reverse(), 'stone', 0xc9bca6);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      k.face([base[i], base[j], lip[j], lip[i]], 'stone', 0xd1c4ac);
      k.face([lip[i], lip[j], edge[j], edge[i]], 'stone', 0xf0e8d5);
      k.face([edge[i], edge[j], water[j], water[i]], 'stone', 0xc9dace);
      k.face([water[i], water[j], deep[j], deep[i]], 'poolWater', 0x62c6c4);
    }
    k.face(deep, 'poolWater', 0x46afb6);
  }
  if (near) {
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      k.cylinder(0.031, 0.026, 0.012, [0.78 * Math.cos(a), 1.734, 2.86 + 0.78 * Math.sin(a)], 'metal', 0xb2ccc9, 4);
    }
  }

  // Clad side walls and recessed end bays. The rear double doors are louvred.
  if (!detail) {
    k.box([5.46, 2.73, 5.66], [0, 3.07, -1.81], 'wood', siding);
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 0.88;
      k.face([[x - 0.406, 1.86, 1.03], [x + 0.406, 1.86, 1.03], [x + 0.406, 4.28, 1.03], [x - 0.406, 4.28, 1.03]],
        'glass', i === 2 || i === 3 ? glass : 0xc9b99d);
    }
  }
  else {
    for (const s of [-1, 1]) {
      const rows = near ? 19 : 1;
      for (let j = 0; j < rows; j++) {
        const h = 2.72 / rows;
        k.box([0.136, h - (near ? 0.006 : 0), 5.7], [s * 2.71, 1.7 + (j + 0.5) * h, -1.8], 'wood', tone(siding));
      }
      if (near) k.box([0.06, 2.72, 5.68], [s * 2.62, 3.06, -1.8], 'wood', trim);
      for (const z of [-4.64, 1.05]) k.box([0.18, 2.78, 0.18], [s * 2.7, 3.08, z], 'wood', trim);
      for (const x of [1.2, 2.27]) k.box([x < 2 ? 0.712 : 0.682, 2.696, 0.14], [s * x, 3.063, -4.565], 'wood', siding);
      k.box([0.38, 2.23, 0.066], [s * 1.75, 2.92, -4.59], 'glass', glass);
      k.box([0.371, 0.399, 0.12], [s * 1.75, 4.222, -4.56], 'wood', siding);
      k.box([0.47, 0.15, 0.1], [s * 1.75, 1.758, -4.58], 'wood', trim);
      for (const x of [0.84, 1.56, 1.94]) k.box([0.087, 2.732, 0.13], [s * x, 3.066, -4.63], 'wood', trim);
      k.box([0.79, 2.64, 0.085], [s * 0.4, 3.02, -4.58], 'wood', 0x865738);
      if (near) {
        for (const x of [0.065, 0.744]) k.box([0.082, 2.62, 0.052], [s * x, 3.02, -4.645], 'wood', teak);
        for (let j = 0; j < 33; j++) k.box([0.608, 0.054, 0.048], [s * 0.4, 1.83 + j * 0.074, -4.641], 'wood', tone(0x986747));
        for (const y of [1.753, 2.95, 4.276]) k.box([0.62, 0.099, 0.06], [s * 0.4, y, -4.648], 'wood', teak);
        k.box([0.035, 0.34, 0.044], [s * 0.121, 2.8, -4.73], 'metal', 0xc79a61);
        for (const y of [2.66, 2.94]) k.box([0.025, 0.025, 0.082], [s * 0.121, y, -4.691], 'metal', 0x9e7548);
        k.box([0.44, 0.12, 0.115], [s * 1.75, 4.02, -4.66], 'wood', trim);
        k.box([0.2, 0.32, 0.1], [s * 1.75, 3.71, -4.71], 'lamp', 0xffcf86);
        for (const y of [3.54, 3.88]) k.box([0.27, 0.048, 0.2], [s * 1.75, y, -4.74], 'metal', 0x3f3733);
        for (let j = 0; j < 19; j++) for (const x of [1.2, 2.29])
          k.box([0.63, 0.128, 0.022], [s * x, 1.78 + j * 0.139, -4.645], 'wood', tone(siding));
      }
    }
    k.box([1.73, 0.12, 0.175], [0, 4.368, -4.611], 'wood', trim);
    k.box([1.72, 0.055, 0.29], [0, 1.725, -4.68], 'wood', teak);
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 0.88;
      k.box([0.864, 2.5, 0.054], [x, 3.04, 0.992], 'glass', i === 2 || i === 3 ? glass : tone(0xd6c6a9));
      if (near) {
        k.box([0.87, 2.51, 0.036], [x, 3.04, 0.891], 'fabric', 0xe9dfc9);
        k.box([0.06, 2.51, 0.092], [x, 3.04, 1.032], 'wood', siding);
      }
      if (i) k.box([0.084, 2.68, 0.12], [x - 0.44, 3.05, 1.046], 'wood', trim);
    }
    for (const y of [1.754, 4.34]) k.box([5.37, 0.158, 0.155], [0, y, 1.023], 'wood', siding);
  }

  // Seven planes run into a short raised spine. Narrow staggered weathered shakes.
  const eave: V3[] = [[0, 4.64, 2.42], [3.47, 4.64, 1.12], [3.47, 4.64, -2.51],
    [2.9, 4.64, -4.99], [-2.9, 4.64, -4.99], [-3.47, 4.64, -2.51], [-3.47, 4.64, 1.12]];
  const ridge: V3[] = eave.map((_, i) => [0, 6.35, i >= 2 && i <= 5 ? -2.31 : 1.23]);
  const soffit: V3[] = eave.map(([x, , z]) => [x, 4.419, z]);
  k.face([...soffit].reverse(), 'wood', trim);
  for (let i = 0; i < eave.length; i++) {
    const j = (i + 1) % eave.length, a = eave[i], b = eave[j], c = ridge[j], d = ridge[i];
    k.face([soffit[i], soffit[j], b, a], 'wood', siding);
    const n = near ? 13 : 1;
    for (let r = 0; r < n; r++) {
      const p = mix(a, d, r / n), q = mix(b, c, r / n), u = mix(a, d, (r + 1) / n), v = mix(b, c, (r + 1) / n);
      const count = near ? Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / 0.45)) : 1;
      const color = tone(slate, near?6: 2);
      let prev = 0;
      for (let m = 1; m <= count; m++) {
        const t = m === count ? 1 : (m + random() * 0.5 - 0.25) / count;
        const face = [mix(p, q, prev), mix(p, q, t), mix(u, v, t)];
        if (r < n - 1 || c[2] !== d[2]) face.push(mix(u, v, prev));
        k.face(face, 'wood', near ? tone(color, 10) : color);
        prev = t;
      }
    }
    if (detail) k.beam(a, d, 0.125, 0.068, 'wood', 0x756b65);
    if (near) {
      const count = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 0.53);
      for (let m = 0; m < count; m++) {
        const [x, , z] = mix(a, b, (m + 0.5) / count);
        k.beam([x * 0.983, 4.372, z * 0.983 - 0.027], [x * 0.68, 4.372, z * 0.68 - 0.51], 0.087, 0.121, 'wood', tone(siding));
      }
    }
  }
  if (detail) k.beam(ridge[0], ridge[2], 0.19, 0.14, 'wood', 0x756e68);
  return k.merge();
}
