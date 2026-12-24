import { Kit, type AssetMeta, type Detail, type Mat, type PoolSpec, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [13.8, 13], height: 7.26, overwater: true };
/** The plunge pool on the sun deck; the villa that can be entered (rooms/water_deck.ts) has the same one modelled by hand. */
export const pools: PoolSpec[] = [{
  outline: [[2.625, 4.405], [6.64, 4.405], [6.64, 6.464], [2.625, 6.464]], level: 1.878, depth: 1.1, tile: 0x5fa7c5, floor: 0x3f7fb4, pale: 0x84c3d6,
  steps: [{ edge: 1, from: 0, to: 0.32, count: 3, run: 0.38 }],
}];
// Entry, floor and sun deck y = 1.70. Pool rim 1.94. From x = 1.14
// the sea stairs descend towards -x, via a landing at y = 0.62.

const siding = 0x382f2a, dark = 0x241f1d, teak = 0x946443, pile = 0x675949;
const shingle = 0x706e69, cream = 0xeee6d6, frame = 0x61412c;

export function build(detail: Detail) {
  const k = new Kit(), near = detail === 2, random = rng(412);
  const tone = (base: number, range = 8) => base + Math.round((2 * random() - 1) * range) * 0x010101;

  // Opposing cross hips over the bedroom and the screened service court.
  const eaves: V3[] = [
    [-6.5, 4.82, 3.15], [0.35, 4.82, 3.15], [0.35, 4.82, 2.22], [6.5, 4.82, 2.22],
    [6.5, 4.82, -6.23], [-0.35, 4.82, -6.23], [-0.35, 4.82, -5.5], [-6.5, 4.82, -5.5],
  ];
  // Fold the ridge cap into the distant roof so its peak stays at the same height.
  const peakY = detail ? 7.2 : meta.height;
  const front: V3 = [-3.075, peakY, -0.27], left: V3 = [-3.075, peakY, -1.64];
  const right: V3 = [3.075, peakY, -1.64], rear: V3 = [3.075, peakY, -2.81];
  const peaks = [front, front, left, right, rear, rear, right, left];
  const valleys = [2, 6], soffit = 4.6;
  const ridges = [[front, left], [left, right], [right, rear]];
  const underside = [[-6.5, 6.5, -5.5, 2.22], [-6.5, 0.35, 2.22, 3.15], [-0.35, 6.5, -6.23, -5.5]];

  const mix = (a: V3, b: V3, t: number): V3 =>
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const low = ([x, , z]: V3): V3 => [x, soffit, z];
  eaves.forEach((a, i) => {
    const j = (i + 1) % eaves.length, b = eaves[j], c = peaks[j], d = peaks[i];
    const rows = near ? 18 : 1;
    for (let row = 0; row < rows; row++) {
      const u = row / rows, v = (row + 1) / rows;
      const p = mix(a, d, u), q = mix(b, c, u), r = mix(b, c, v), s = mix(a, d, v);
      const n = near ? Math.ceil(Math.hypot(p[0] - q[0], p[2] - q[2]) / 0.48) : 1;
      const color = tone(shingle, near ? 6 : 2);
      // Thin dark butt line, then stagger the joints in the shingle course.
      const l = near ? mix(p, s, 0.054) : p, h = near ? mix(q, r, 0.054) : q;
      if (near) k.face([p, q, h, l], 'wood', 0x484542);
      let start = l, top = s;
      for (let t = 1; t <= n; t++) {
        const f = t === n ? 1 : (t - 0.27 + random() * 0.54) / n;
        const end = mix(l, h, f), next = mix(s, r, f);
        k.face(c === d && row === rows - 1 ? [start, end, next] : [start, end, next, top],
          'wood', near ? tone(color, 11) : color);
        start = end;
        top = next;
      }
    }
    k.face([low(a), low(b), b, a], 'wood', 0x44352c);
    if (detail) {
      const valley = valleys.includes(i);
      k.beam(a, d, valley ? 0.23 : 0.16, valley ? 0.043 : 0.091,
        valley ? 'metal' : 'wood', valley ? 0x4c4945 : 0x827e76);
    }
    if (near) {
      const length = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.ceil(length / 0.64);
      const dx = (b[2] - a[2]) / length, dz = (a[0] - b[0]) / length;
      for (let t = 0; t < n; t++) {
        const [x, , z] = mix(a, b, (t + 0.5) / n);
        k.beam([x + 0.05 * dx, soffit - 0.11, z + 0.05 * dz], [x + 1.23 * dx, soffit, z + 1.23 * dz],
          0.092, 0.155, 'wood', tone(siding));
      }
    }
  });
  for (const [l, r, a, b] of underside)
    k.face([[l, soffit, a], [r, soffit, a], [r, soffit, b], [l, soffit, b]], 'wood', dark);
  if (detail) for (const [a, b] of ridges) k.beam(a, b, 0.22, a[0] === b[0] ? 0.103 : 0.12, 'wood', 0x78746e);

  // Adjacent strips share their edges. Only the exposed ends get fascia boards.
  function deck(l: number, r: number, back: number, front: number) {
    k.face([[l, 1.43, back], [r, 1.43, back], [r, 1.43, front], [l, 1.43, front]], 'wood', dark);
    const n = near ? Math.ceil((r - l) / 0.15) : 1;
    for (let i = 0; i < n; i++) {
      const a = l + (r - l) * i / n, b = l + (r - l) * (i + 1) / n;
      const edge = near ? b - 0.007 : b;
      k.face([[a, 1.7, front], [edge, 1.7, front], [edge, 1.7, back], [a, 1.7, back]],
        'wood', tone(teak, near ? 9 : 2));
      if (near) k.face([[edge, 1.7, front], [b, 1.7, front], [b, 1.7, back], [edge, 1.7, back]],
        'wood', dark);
    }
  }
  deck(-6.9, 6.9, -4.95, 4.22);
  deck(1.14, 2.43, 4.22, 6.5);
  deck(-1.16, 6.9, -6.5, -4.95);
  const outline = [[-6.9, 4.22], [1.14, 4.22], [1.14, 6.5], [2.43, 6.5], [2.43, 4.22],
    [6.9, 4.22], [6.9, -6.5], [-1.16, -6.5], [-1.16, -4.95], [-6.9, -4.95]];
  const xs = [-6.45, -3.72, -1.5, 1.69, 4.12, 6.45], zs = [-4.53, -1.51, 1.29, 3.88];
  const poolL = 2.445, poolR = 6.82, poolBack = 4.225, poolFront = 6.464, rim = 1.94;
  const stairX = 1.14, direction = -1, stairZ = 5.24, width = 1.24;
  outline.forEach(([x, z], i) => {
    const [u, v] = outline[(i + 1) % outline.length];
    k.face([[x, 1.43, z], [u, 1.43, v], [u, 1.7, v], [x, 1.7, z]], 'wood', 0x634533);
  });

  function post(x: number, z: number, y: number, radius = 0.17) {
    if (near) k.cylinder(radius + 0.02, radius, y + 3, [x, -3, z], 'wood', tone(pile), 6);
    else if (detail) k.box([2 * radius, y + 3, 2 * radius], [x, (y - 3) / 2, z], 'wood', pile);
    else {
      const r = radius * 1.3;
      const foot = [[x - r, z + r * 0.6], [x + r, z + r * 0.6], [x, z - r]];
      foot.forEach(([a, b], i) => {
        const [u, v] = foot[(i + 1) % 3];
        k.face([[a, -3, b], [u, -3, v], [u, y, v], [a, y, b]], 'wood', pile);
      });
    }
  }
  for (const z of detail ? zs : [zs[0], zs[3]]) {
    for (const x of detail ? xs : [-6.45, 6.45]) post(x, z, detail ? 1.33 : 1.45);
    if (detail) {
      k.box([13.55, 0.25, 0.31], [0, 1.325, z], 'wood', dark);
      if (z === zs[0] || z === zs[3]) for (const i of [0, xs.length - 2])
        for (const s of [-1, 1]) k.beam([xs[i], 0.45 - s * 0.78, z + 0.17 * s],
          [xs[i + 1], 0.45 + s * 0.78, z + 0.17 * s], 0.095, 0.165, 'wood', pile);
    }
  }
  if (near) for (const x of [xs[0], xs[xs.length - 1]]) {
    for (let i = 0; i < 3; i++) for (const s of [-1, 1])
      k.beam([x + 0.17 * s, 0.43 - s * 0.78, zs[i]], [x + 0.17 * s, 0.43 + s * 0.78, zs[i + 1]],
        0.095, 0.17, 'wood', pile);
  }
  if (detail) {
    for (const x of [0.91, 3.8, 6.45]) post(x, -6.17, 1.46);
    post(1.81, 6.13, 1.46);
  }

  // Free-standing pool tank with a low overflow lip facing the lagoon.
  const pw = poolR - poolL, pd = poolFront - poolBack, cx = (poolL + poolR) / 2, cz = (poolBack + poolFront) / 2;
  const base = rim - 1.24, water = rim - 0.062, inset = 0.18;
  for (const x of [poolL + 0.34, poolR - 0.34]) {
    post(x, poolFront - 0.32, base + 0.055);
    if (detail) {
      post(x, poolBack + 0.32, base + 0.055);
      k.box([0.23, 0.19, pd - 0.12], [x, base - 0.067, cz], 'wood', pile);
    }
  }
  k.box([pw, water - base - 0.012, pd], [cx, (water + base - 0.012) / 2, cz], 'plaster', 0xeadcca);
  k.face([[poolL + inset, water, poolFront], [poolR - inset, water, poolFront],
    [poolR - inset, water, poolBack + inset], [poolL + inset, water, poolBack + inset]], 'poolWater', 0x208fa6);
  if (detail) {
    for (const x of [poolL + inset / 2, poolR - inset / 2])
      k.box([inset + 0.016, 0.154, pd + 0.03], [x, rim - 0.077, cz], 'stone', cream);
    k.box([pw - 2 * inset, 0.148, inset + 0.016], [cx, rim - 0.075, poolBack + inset / 2], 'stone', cream);
    k.box([pw - 2 * inset, 0.264, 0.054], [cx, water - 0.137, poolFront + 0.009], 'glass', 0x96bbb9);
    if (near) {
      for (const x of [poolL + inset, poolR - inset]) {
        for (let i = 0; i < 18; i++) {
          const a = poolBack + inset + (pd - inset) * i / 18, b = a + (pd - inset) / 18 - 0.005;
          const u = x + Math.sign(cx - x) * 0.012;
          const tile: V3[] = [[u, water, b], [u, water, a], [u, water + 0.052, a], [u, water + 0.052, b]];
          k.face(u < cx ? tile : tile.reverse(), 'stone', tone(0x88b5bb, 16));
        }
      }
    }
  }

  // Two flights run across the villa frontage. The inner side stays open to the deck.
  const sx = (run: number) => stairX + direction * run, midZ = stairZ + width / 2;
  const landing = 0.62, run = 1.74, resume = 3.32;
  k.box([resume - run, 0.178, width], [sx((run + resume) / 2), landing - 0.089, midZ], 'wood', teak);
  for (const u of [run + 0.16, resume - 0.16]) post(sx(u), midZ, 0.48, 0.125);
  if (near) for (let i = 1; i < 10; i++) {
    const x = sx(run + (resume - run) * i / 10);
    k.face([[x, landing + 0.003, stairZ + width], [x + 0.009, landing + 0.003, stairZ + width],
      [x + 0.009, landing + 0.003, stairZ], [x, landing + 0.003, stairZ]], 'wood', dark);
  }
  for (const [start, height, count] of [[0, 1.7, 6], [resume, landing, 7]]) {
    const end = start + count * 0.29, bottom = height - count * 0.18;
    if (!detail) {
      const p = (u: number, y: number, s: number): V3 => [sx(u), y, midZ + direction * s * width / 2];
      k.face([p(start, height, 1), p(end, bottom, 1), p(end, bottom, -1), p(start, height, -1)], 'wood', teak);
      for (const s of [-1, 1]) {
        const flank = [p(start, height - 0.2, s), p(end, bottom - 0.2, s), p(end, bottom, s), p(start, height, s)];
        k.face(s > 0 ? flank : flank.reverse(), 'wood', frame);
      }
      continue;
    }
    for (let i = 0; i < count; i++)
      k.box([0.282, 0.09, width - 0.06], [sx(start + (i + 0.5) * 0.29), height - (i + 1) * 0.18 - 0.045, midZ],
        'wood', tone(teak));
    for (const z of [stairZ + 0.069, stairZ + width - 0.069])
      k.beam([sx(start), height - 0.175, z], [sx(end), bottom - 0.175, z], 0.104, 0.203, 'wood', pile);
  }
  if (detail) {
    const z = stairZ + width - 0.084;
    const rail = [[-1.02, 1.7], [0, 1.7], [run, landing], [resume, landing], [resume + 2.03, -0.64]];
    rail.forEach(([u, y], i) => {
      k.box([0.085, 1.12, 0.085], [sx(u), y + 0.321, z], 'wood', frame);
      if (i) k.beam([sx(rail[i - 1][0]), rail[i - 1][1] + 0.89, z], [sx(u), y + 0.89, z], i % 2 ? 0.092 : 0.081, 0.088, 'wood', teak);
    });
  }

  const walls = [[-5.65, 2.08], [-0.56, 2.08], [-0.56, 1.22], [5.65, 1.22],
    [5.65, -4.78], [-5.65, -4.78]];
  walls.forEach(([x, z], i) => {
    const [u, v] = walls[(i + 1) % walls.length];
    const n = near ? 21 : 1;
    for (let j = 0; j < n; j++) {
      const y = 1.68 + (soffit - 1.65) * j / n, top = 1.68 + (soffit - 1.65) * (j + 1) / n;
      const edge = near ? top - 0.011 : top;
      k.face([[x, y, z], [u, y, v], [u, edge, v], [x, edge, z]], 'wood', near ? tone(siding, 5) : siding);
      if (near) k.face([[x, edge, z], [u, edge, v], [u, top, v], [x, top, z]], 'wood', dark);
    }
    if (near) k.box([0.136, 3.04, 0.136], [x, 3.18, z], 'wood', dark);
  });

  // Sliding panels sit back from the jambs. The opaque glass picks up the
  // colour of the drawn drapes, including alternating light and shade on the folds.
  function bay(x: number, z: number, w: number, count: number, entrance = false) {
    const side = entrance ? -1 : 1, angle = entrance ? Math.PI : 0;
    const at = (u: number, y: number, d: number): V3 => [x + side * u, y, z + side * d];
    const bar = (u: number, y: number, d: number, size: V3, color: number, mat: Mat = 'wood') =>
      k.box(size, at(u, y, d), mat, color, angle);
    const panel = (l: number, r: number, d: number, mat: Mat, color: number) =>
      k.face([at(l, 1.76, d), at(r, 1.76, d), at(r, 4.26, d), at(l, 4.26, d)], mat, color);
    if (!detail) {
      if (!entrance) panel(-w / 2, w / 2, 0.03, 'fabric', cream);
      panel(-w / 2, w / 2, 0.13, entrance ? 'wood' : 'glass', entrance ? dark : 0xa9b1ab);
      return;
    }
    for (let i = 0; i < count; i++) {
      const a = w * (i / count - 0.5), b = a + w / count, d = 0.13 + (i % 2) * 0.016;
      if (entrance) {
        panel(a, b, 0.09, 'wood', dark);
        if (near) for (let j = 0; j < 15; j++) {
          const y = 1.84 + j * 0.157;
          k.face([at(a + 0.05, y, 0.105), at(b - 0.05, y, 0.105),
            at(b - 0.05, y + 0.148, 0.105), at(a + 0.05, y + 0.148, 0.105)], 'wood', tone(0x302a27, 4));
        }
        continue;
      }
      panel(a, b, d - 0.1, 'fabric', cream);
      if (i === 1) panel(a, b, d, 'glass', tone(0x193940, 4));
      else {
        const n = near ? 15 : 1;
        for (let j = 0; j < n; j++) panel(a + (b - a) * j / n, a + (b - a) * (j + 1) / n, d,
          'glass', near ? tone([0xb8c5c4, 0xd5d9d0, 0xc9d1ca][j % 3], 4) : 0xc8cfca);
      }
    }
    for (let i = 0; i <= count; i++) {
      const u = w * (i / count - 0.5), outer = i === 0 || i === count;
      if (near) bar(u, 3.01, 0.102, [outer ? 0.135 : 0.084, 2.55, outer ? 0.248 : 0.176], entrance ? dark : frame);
      else panel(u - 0.052, u + 0.052, 0.175, 'wood', entrance ? dark : frame);
    }
    if (!near) return;
    for (const y of [1.765, 4.26]) bar(0, y, 0.112, [w + 0.196, 0.11, 0.26], entrance ? dark : frame);
    if (entrance) {
      bar(0.119, 2.79, 0.136, [0.098, 0.302, 0.084], 0x81776b, 'metal');
      bar(0.181, 2.803, 0.204, [0.2, 0.035, 0.085], 0xb9b5a6, 'metal');
    } else for (const s of [-1, 1]) {
      bar(s * 0.095, 2.77, 0.206, [0.035, 0.396, 0.036], 0xbb9866, 'metal');
      for (const y of [2.59, 2.95]) bar(s * 0.095, y, 0.17, [0.03, 0.033, 0.09], 0x987d51, 'metal');
    }
  }
  bay(-3.09, 2.08, 4.39, 4);
  bay(2.57, 1.22, 5.26, 6);
  bay(0, -4.78, 1.65, 2, true);
  const doorZ = -4.78;
  if (near) {
    // Low service hatches on the blank side of the entrance.
    for (const x of [-4.91, -2.02]) {
      k.box([1.086, 0.328, 0.064], [x, 2.81, doorZ - 0.011], 'wood', dark);
      k.box([0.978, 0.242, 0.041], [x, 2.81, doorZ - 0.044], 'wood', siding);
    }
    k.box([0.26, 0.128, 0.043], [1.27, 3.013, doorZ - 0.018], 'metal', 0xa28254);
    k.box([0.132, 0.246, 0.132], [2.54, 2.054, 6.317], 'lamp', 0xffd69c);
    k.box([0.171, 0.041, 0.171], [2.54, 2.182, 6.317], 'metal', dark);
  }

  if (detail) for (const s of [-1, 1]) {
    k.box([0.16, 0.34, 0.14], [s * 1.27, 3.43, doorZ - (near ? 0.094 : 0.061)], 'lamp', 0xffcf88);
    if (near) {
      for (const y of [3.25, 3.61]) k.box([0.21, 0.059, 0.192], [s * 1.27, y, doorZ - 0.1], 'metal', dark);
      k.box([0.192, 0.48, 0.054], [s * 1.27, 3.43, doorZ - 0.019], 'metal', dark);
    }
  }

  // Framed banks of narrow louvres, perpendicular to the bridge and beside the pool.
  function screen(x: number, z: number, length: number, alongZ: boolean, height: number) {
    const spans = Math.round(length / 0.94), n = Math.round(height / 0.086);
    const size = (w: number, h: number, d: number): V3 => alongZ ? [d, h, w] : [w, h, d];
    const at = (u: number, y: number): V3 => alongZ ? [x, y, z + u] : [x + u, y, z];
    if (!detail) {
      for (const s of [-1, 1]) {
        const a = s * length / 2, d = s * 0.065;
        const p = (u: number, y: number): V3 => alongZ ? [x + d, y, z - u] : [x + u, y, z + d];
        k.face([p(-a, 1.45), p(a, 1.45), p(a, 1.45 + height), p(-a, 1.45 + height)], 'wood', 0x372f2b);
      }
      return;
    }
    if (!near) {
      k.box(size(length, height, 0.13), at(0, 1.442 + height / 2), 'wood', 0x372f2b);
      return;
    }
    for (let i = 0; i <= spans; i++)
      k.box(size(0.081, height, 0.155), at((length - 0.09) * (i / spans - 0.5), 1.45 + height / 2), 'wood', dark);
    for (const y of [1.476, 1.43 + height]) k.box(size(length, 0.084, 0.17), at(0, y), 'wood', siding);
    // Tilted blades end inside the stiles.
    for (let i = 1; i < n; i++) {
      const y = 1.45 + height * i / n, half = length / 2 - 0.06;
      const section = [[-0.042, 0.019], [0.042, -0.046], [0.042, -0.019], [-0.042, 0.046]];
      const p = (u: number, j: number): V3 => {
        const [d, h] = section[j % 4];
        return alongZ ? [x + d, y + h, z - u] : [x + u, y + h, z + d];
      };
      const color = tone(0x443831, 5);
      for (let j = 0; j < 4; j++)
        k.face([p(-half, j), p(half, j), p(half, j + 1), p(-half, j + 1)], 'wood', color);
    }
  }
  screen(4.12, -6.39, 5.36, false, 2.91);
  screen(6.79, 3.83, 5.14, true, 2.43);
  const guardX = -6.76, guardZ = 3.1, guardLength = 2.12;
  if (detail) {
    if (near) for (let i = 0; i < 7; i++)
      k.box([0.105, 0.117, guardLength], [guardX, 1.759 + i * 0.126, guardZ], 'wood', tone(siding));
    else k.box([0.14, 0.88, guardLength], [guardX, 2.126, guardZ], 'wood', siding);
    for (const s of [-1, 1]) k.box([0.15, 0.96, 0.15], [guardX, 2.13, guardZ + s * (guardLength / 2 - 0.082)], 'wood', dark);
    k.box([0.175, 0.095, guardLength + 0.02], [guardX, 2.63, guardZ], 'wood', frame);
  }

  if (near) {
    // Small dining setting in front of the bedroom, clear of the stair approach.
    const tx = -1.69, tz = 3.47;
    k.box([0.84, 0.069, 0.82], [tx, 2.418, tz], 'wood', teak);
    k.box([0.143, 0.73, 0.143], [tx, 2.034, tz], 'wood', frame);
    k.box([0.55, 0.069, 0.55], [tx, 1.729, tz], 'wood', frame);
    for (const s of [-1, 1]) {
      const x = tx + s * 0.709;
      k.box([0.494, 0.091, 0.512], [x, 2.109, tz], 'wood', frame);
      k.box([0.071, 0.94, 0.472], [x + s * 0.225, 2.165, tz], 'wood', siding);
      k.box([0.058, 0.422, 0.438], [x - s * 0.188, 1.891, tz], 'wood', siding);
      k.box([0.414, 0.064, 0.496], [x - s * 0.03, 2.178, tz], 'fabric', 0xd2c4aa);
    }
    const pot: V3 = [-0.41, 1.69, 2.66];
    k.cylinder(0.146, 0.253, 0.76, pot, 'stone', 0xb5734b, 8);
    k.cylinder(0.23, 0.214, 0.098, [pot[0], 2.439, pot[2]], 'stone', 0x995939, 8);
  }

  const px = 4.45, pz = 3.02, radius = 1.46;
  if (!detail) {
    for (const s of [-1, 1])
      k.face([[px - s * 0.052, 1.68, pz + s * 0.02], [px + s * 0.052, 1.68, pz + s * 0.02], [px, 4.26, pz + s * 0.02]], 'wood', dark);
  } else {
    for (const x of [px - 0.69, px + 0.69]) {
      k.box([0.86, near ? 0.16 : 0.36, 2.01], [x, near ? 1.96 : 1.86, pz], 'wood', frame);
      k.box([0.82, 0.137, 1.32], [x, 2.097, pz + 0.33], 'fabric', cream);
      k.beam([x, 2.48, pz - 0.98], [x, 2.097, pz - 0.31], 0.812, 0.14, 'fabric', 0xe8dfd0);
      if (near) {
        for (const dz of [-0.84, 0.84]) k.box([0.755, 0.3, 0.09], [x, 1.815, pz + dz], 'wood', frame);
        k.beam([x, 2.52, pz - 0.83], [x, 2.407, pz - 0.63], 0.643, 0.127, 'fabric', 0xd5c6ae);
      }
    }
    k.box([0.063, 2.58, 0.063], [px, 2.96, pz], 'wood', dark);
    if (near) {
      k.box([0.38, 0.48, 0.44], [px, 1.92, pz], 'wood', siding);
      k.box([0.467, 0.055, 0.51], [px, 2.171, pz], 'wood', teak);
      k.cylinder(0.055, 0.04, 0.13, [px, 4.23, pz], 'metal', 0x987450, 6);
    }
  }

  const tip: V3 = [px, 4.28, pz], hub: V3 = [px, 4.239, pz];
  const edge = (i: number, y: number): V3 => {
    const a = i * Math.PI / 4 + 0.39;
    return [px + Math.sin(a) * radius, y, pz + Math.cos(a) * radius];
  };
  for (let i = 0; i < 8; i++) {
    const a = edge(i, 3.74), b = edge(i + 1, 3.74);
    k.face([tip, a, b], 'fabric', tone(0x79503a, 5));
    if (detail) {
      const c = edge(i, 3.696), d = edge(i + 1, 3.696);
      k.face([c, d, b, a], 'fabric', 0x573a29).face([hub, d, c], 'fabric', 0x694332);
      if (near) k.beam(mix(hub, c, 0.016), c, 0.037, 0.052, 'wood', dark);
    }
  }
  return k.merge();
}
