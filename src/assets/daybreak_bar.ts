import * as THREE from 'three/webgpu';
import { Kit, MAT, type AssetMeta, type Detail, type Mat, type PoolSpec, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { board, gold, letters, signLamp } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [32, 34], height: 6.36, overwater: false };
/** The family pool: 9 x 18 m, broad steps down from the end by the bar, water falling in from the stone wall. */
export const pools: PoolSpec[] = [{
  outline: [[-5.5, -2], [3.5, -2], [3.5, 16], [-5.5, 16]], level: 0.275, depth: 1.2, tile: 0x4f9bd6, floor: 0x4a93d2, pale: 0xa9d3e2,
  steps: [{ edge: 0, from: 0, to: 1, count: 3, run: 0.34 }], stir: [[2.55, 4.99], [2.55, 7.45]],
}];
// Terrace and restaurant y = 0.30, access steps 0.15, pool surface 0.275, coping 0.325.

const teak = 0x845035, frame = 0x623a27, dark = 0x462e25, grey = 0x938a7d;
const linen = 0xf7f3e9, sand = 0xcab28c, silver = 0xb3bcbb, aqua = 0x1a93b7;
const tau = 2 * Math.PI;
const lerp = (a: V3, b: V3, t: number): V3 =>
  [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
const below = ([x, y, z]: V3, drop: number): V3 => [x, y - drop, z];

export function build(detail: Detail): THREE.BufferGeometry {
  const k = new Kit(), near = detail === 2, random = rng(78307);
  const tone = (c: number, n = 8) => c + Math.round((2 * random() - 1) * n) * 0x010101;
  const sides = [-1, 1];
  function surface(l: number, r: number, back: number, front: number, y: number, mat: Mat, color: number) {
    k.face([[l, y, front], [r, y, front], [r, y, back], [l, y, back]], mat, color);
  }

  // The outline in its local axes, turned half a revolution. Keep the
  // slight skew of the west wing but straighten the small notches at the join.
  const corners = [[4.43, 2], [15.04, 2], [15.04, -17], [4.43, -17],
    [4.43, -12.8], [-6.6, -12.08], [-6.08, -2.43], [4.43, -3.06]];
  const eaves = corners.map(([x, z]): V3 => [x, 3.64, z]);
  const front: V3 = [9.735, 6.28, -3.31], rear: V3 = [9.735, 6.28, -11.7];
  const hub: V3 = [9.735, 6.28, -7.89], end: V3 = [-1.56, 6.28, -7.31];
  const ridges = [front, front, rear, rear, hub, end, end, hub];
  const ceiling = (p: V3) => below(p, 0.235);
  eaves.forEach((a, i) => {
    const j = (i + 1) % eaves.length, b = eaves[j], c = ridges[j], d = ridges[i];
    const rows = near ? 23 : 1;
    for (let row = 0; row < rows; row++) {
      const lo = row / rows, hi = (row + 1) / rows;
      const l = lerp(a, d, lo), r = lerp(b, c, lo), u = lerp(a, d, hi), v = lerp(b, c, hi);
      const n = near ? Math.ceil(Math.hypot(l[0] - r[0], l[2] - r[2]) / 0.81) : 1;
      const shade = tone(grey, near ? 8 : 2);
      // A narrow darker butt on each course, staggered shingle joints above it.
      const p = near ? lerp(l, u, 0.065) : l, q = near ? lerp(r, v, 0.065) : r;
      if (near) k.face([l, r, q, p], 'wood', 0x71695e);
      let x = p, y = u;
      for (let m = 1; m <= n; m++) {
        const f = m === n ? 1 : (m - random() * 0.56) / n;
        const next = lerp(p, q, f), top = lerp(u, v, f);
        k.face(hi === 1 && c === d ? [x, next, top] : [x, next, top, y], 'wood', tone(shade, near ? 5 : 2));
        x = next;
        y = top;
      }
    }
    k.face([ceiling(a), ceiling(b), b, a], 'wood', frame);
    k.face((c === d ? [d, b, a] : [d, c, b, a]).map(ceiling), 'wood', 0xc29971);
    if (!detail) return;
    k.beam(a, d, 0.187, 0.097, 'wood', 0x756b5f);
    if (near) {
      const count = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.923);
      k.beam(below(lerp(a, b, 0.014), 0.18), below(lerp(a, b, 0.986), 0.18), 0.1, 0.112, 'metal', 0x69645c);
      for (let t = 0; t < count; t++) {
        const f = (t + 0.5) / count;
        k.beam(below(lerp(a, b, f), 0.267), below(lerp(d, c, f), 0.268), 0.088, 0.148, 'wood', tone(frame));
      }
      k.beam(below(a, 0.29), below(d, 0.29), 0.135, 0.177, 'wood', frame);
    }
  });
  if (detail) {
    k.beam(front, rear, 0.245, 0.154, 'wood', 0x796f65);
    k.beam(hub, end, 0.218, 0.133, 'wood', 0x796f65);
  }

  // Stepped outline of the plinth and sun deck. No deck boards under the water.
  const outline = [[-11.5, 17], [11.5, 17], [11.5, 2], [15.45, 2], [15.45, -16.54],
    [4.7, -16.54], [4.7, -12.64], [-6.15, -12.64], [-6.15, -10.8], [-16, -10.8], [-16, 1], [-11.5, 1]];
  outline.forEach(([x, z], i) => {
    const [u, v] = outline[(i + 1) % outline.length];
    k.face([[x, 0, z], [u, 0, v], [u, 0.3, v], [x, 0.3, z]], 'wood', 0x806450);
  });
  function boards(l: number, r: number, back: number, front: number, color: number) {
    k.face([[l, 0, back], [r, 0, back], [r, 0, front], [l, 0, front]], 'stone', 0x857762);
    const n = near ? Math.ceil((front - back) / 0.153) : 1;
    for (let i = 0; i < n; i++) {
      const p = back + (front - back) * i / n, q = back + (front - back) * (i + 1) / n;
      const edge = near ? q - 0.007 : q;
      const split = near ? l + (r - l) * (0.2 + 0.6 * random()) : r;
      surface(l, split, p, edge, 0.3, 'wood', tone(color, near ? 8 : 2));
      if (near) {
        surface(split, r, p, edge, 0.3, 'wood', tone(color));
        surface(l, r, edge, q, 0.3, 'wood', 0x584336);
      }
    }
  }
  boards(4.7, 15.45, -16.54, -12.64, 0xaa764e);
  boards(-6.15, 15.45, -12.64, -2.6, 0xaa764e);
  boards(4.7, 15.45, -2.6, 2, 0xaa764e);
  boards(-16, -6.15, -10.8, 1, 0x998675);
  boards(-6.15, 4.7, -2.6, -2, 0xa69177);
  boards(-6.15, -5.5, -2, 1, 0x998675);
  boards(-11.5, -5.5, 1, 16, 0x998675);
  boards(3.5, 4.7, -2, 2, 0x998675);
  boards(3.5, 11.5, 2, 16, 0x998675);
  boards(-11.5, 11.5, 16, 17, 0x998675);
  k.box([0.57, 0.148, 5.8], [15.715, 0.076, -6.6], 'wood', teak);
  if (detail) {
    k.box([0.44, 0.148, 4.2], [11.7, 0.076, 11], 'wood', teak);
    k.box([3.6, 0.148, 0.48], [-13.7, 0.076, 1.22], 'wood', teak);
    k.box([4.5, 0.148, 0.43], [9.8, 0.076, -16.745], 'wood', teak);
  }

  // Pool lining, broad mosaic entry treads and washed coral gravel channel.
  const water = (dx: number, dz: number, inset: number): V3 =>
    [-1 + dx * (4.5 - inset), 0.275, 7 + dz * (9 - inset)];
  const rim = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  for (const inset of [0, 0.56]) {
    rim.forEach(([x, z], i) => {
      const [u, v] = rim[(i + 1) % 4];
      k.face([water(x, z, inset), water(u, v, inset), water(u, v, inset + 0.56), water(x, z, inset + 0.56)], 'poolWater', 0x157fb9);
    });
  }
  surface(-4.38, 2.38, -0.88, 14.88, 0.275, 'poolWater', 0x157fb9);
  if (detail) {
    for (let i = 0; i < 3; i++) {
      const z = -2 + i * 0.31;
      surface(-5.49, 3.49, z, z + 0.31, 0.282, 'poolWater', [0x89c7d7, 0x5fb0d0, 0x3996c6][i]);
      if (near) surface(-5.49, 3.49, z + 0.294, z + 0.31, 0.285, 'poolWater', 0x316e9e);
    }
    surface(-5.5, -5.08, -1.04, 2.6, 0.281, 'poolWater', 0x68b3d6);
  }
  function border(x: number, z: number, length: number, angle: number) {
    const at = (t: number, h: number, v: number): V3 =>
      [x + Math.cos(angle) * t + Math.sin(angle) * v, h, z - Math.sin(angle) * t + Math.cos(angle) * v];
    k.box([length, 0.073, 0.215], at(0, 0.2885, 0.005), 'stone', 0xb3d1d9, angle);
    if (!detail) return;
    k.box([length, 0.019, 0.21], at(0, 0.302, 0.226), 'stone', 0xe3dace, angle);
    if (!near) return;
    const count = Math.floor(length / 0.112);
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) * length / count - length / 2;
      const h = 0.338 + random() * 0.031, v = 0.175 + random() * 0.1;
      const stones = [at(t - 0.053, 0.31, v), at(t, 0.31, v + 0.052), at(t + 0.053, 0.31, v), at(t, 0.31, v - 0.055)];
      const cap = at(t, h, v);
      for (let i = 0; i < 4; i++) k.face([stones[i], stones[(i + 1) % 4], cap], 'stone', tone(0xeae4d9, 13));
      if (j % 2 === 0) {
        const l = t - 0.047, r = t + 0.047;
        k.face([at(l, 0.327, 0.057), at(r, 0.327, 0.057), at(r, 0.327, -0.082), at(l, 0.327, -0.082)],
          'stone', tone(0x97bfd4, 19));
      }
    }
  }
  border(-1, 16, 9.21, 0);
  border(-1, -2, 9.21, Math.PI);
  border(-5.5, 7, 17.78, -Math.PI / 2);
  border(3.5, 7, 17.78, Math.PI / 2);

  // Stacked stone wall. Two sheet falls taper as they accelerate towards the pool.
  k.box([1.02, 1.37, 6.28], [3.98, 0.98, 6.22], 'stone', 0x938979);
  if (detail) {
    k.box([0.93, 0.21, 6.14], [4, 1.738, 6.22], 'foliage', 0x638133);
    k.box([0.18, 1.28, 6.18], [4.52, 0.948, 6.22], 'wood', 0xb0895b);
  }
  if (near) {
    for (let row = 0; row < 16; row++) {
      const n = 12 + Math.floor(random() * 7);
      let start = 3.08;
      for (let i = 1; i <= n; i++) {
        const end = i === n ? 9.36 : 3.08 + (i - 0.56 * random()) * 6.28 / n;
        const x = 3.446 - random() * 0.016, y = 0.301 + row * 0.085;
        k.face([[x, y, start], [x, y, end - 0.005], [x, y + 0.08, end - 0.005], [x, y + 0.08, start]], 'stone', tone(0xab9e89, 23));
        start = end;
      }
    }
    for (let i = 0; i < 120; i++) {
      const z = 3.2 + 6 * random(), x = 3.63 + random() * 0.7;
      const root: V3 = [x, 1.74, z], tip: V3 = [x + random() - 0.56, 1.76 + random() * 0.46, z + random() - 0.5];
      const spine = lerp(root, tip, 0.53);
      const a: V3 = [spine[0], spine[1] + 0.09, spine[2] - 0.087], b: V3 = [a[0], a[1], a[2] + 0.17];
      const color = tone(0x769339, 26);
      k.face([root, a, tip], 'foliage', color).face([root, tip, b], 'foliage', color);
    }
  }
  for (const z of [4.99, 7.45]) {
    if (detail) k.box([0.277, 0.06, 0.54], [3.39, 1.317, z], 'metal', 0x525855);
    const point = (t: number, s: number): V3 => [3.29 - t * 0.67, 1.356 - 1.087 * t * t, z + s * (0.248 - t * 0.066)];
    const n = [1, 4, 12][detail];
    for (let i = 0; i < n; i++) {
      const a = point(i / n, -1), b = point(i / n, 1), c = point((i + 1) / n, 1), d = point((i + 1) / n, -1);
      k.face([a, d, c, b], 'poolWater', 0x92d9e1);
      if (detail) {
        const low = (p: V3): V3 => [p[0] + 0.018, p[1] - 0.024, p[2]];
        k.face([b, c, d, a].map(low), 'poolWater', 0x68b9ce);
        k.face([a, low(a), low(d), d], 'poolWater', linen);
        k.face([b, c, low(c), low(b)], 'poolWater', linen);
      }
    }
    if (near) {
      for (let i = 0; i < 15; i++) {
        const x = 2.6 + 0.34 * (random() - 0.5), v = z + 0.58 * (random() - 0.5);
        k.cylinder(0.033 + random() * 0.062, 0.013, 0.026 + 0.084 * random(), [x, 0.263 - i * 0.0006, v], 'poolWater', 0xe1faf8, 4);
      }
    }
  }
  if (detail) for (const s of sides) {
    const path = [[0.51, 0.3], [0.51, 0.8], [0.43, 0.93], [0.28, 0.99], [0.04, 0.954], [-0.22, 0.72], [-0.32, 0.55], [-0.32, 0.24]];
    for (const z of [11.24, 11.86]) {
      const points = path.map(([x, y]) => new THREE.Vector3(-1 + s * (4.5 + x), y, z + s * 0.25));
      k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), near ? 12 : 6, 0.028, near ? 6 : 4, false), 'metal', silver);
    }
  }

  // Posts are set in from the eaves. Folded leaves expose the whole corner facing the pool.
  const posts = [[5.24, 1.12], [14.22, 1.12], [14.22, -16.02], [5.24, -16.02],
    [5.24, -11.88], [-5.63, -11.25], [-5.24, -3.36], [5.24, -3.95]];
  posts.forEach(([x, z], i) => {
    const [u, v] = posts[(i + 1) % posts.length];
    const len = Math.hypot(u - x, v - z), a = Math.atan2(z - v, u - x);
    const n = detail ? Math.round(len / 3.43) : 1;
    const at = (t: number, y: number, out = 0): V3 =>
      [x + (u - x) * t + out * Math.sin(a), y, z + (v - z) * t + out * Math.cos(a)];
    if (detail) k.box([len - 0.26, 0.34, 0.231], at(0.5, 3.62), 'wood', frame, a);
    for (let j = 0; j < n; j++) {
      const t = j / n;
      if (!detail) {
        const p = [at(t - 0.18 / len, 0.29, 0.14), at(t + 0.18 / len, 0.29, 0.14), at(t, 0.29, -0.17)];
        p.forEach((r, m) => {
          const q = p[(m + 1) % 3];
          k.face([r, q, below(q, -3.61), below(r, -3.61)], 'wood', frame);
        });
        continue;
      }
      k.box([0.268, 3.638, 0.268], at(t, 2.102), 'wood', tone(teak), a);
      if (!near) {
        k.box([0.27, 3.08, 0.67], at(t + 0.31 / len, 1.833), 'wood', frame, a);
        continue;
      }
      k.box([len / n - 0.235, 0.087, 0.176], at(t + 0.5 / n, 3.171), 'wood', frame, a);
      for (let m = 1; m < 11; m++) {
        // Triangular louvres housed in both rails.
        const f = t + m / (11 * n);
        const slat = [at(f - 0.031 / len, 3.205, 0.038), at(f + 0.031 / len, 3.205, 0.038), at(f, 3.205, -0.035)];
        slat.forEach((p, index) => {
          const q = slat[(index + 1) % 3];
          k.face([p, q, below(q, -0.26), below(p, -0.26)], 'wood', teak);
        });
      }
      k.box([0.31, 0.125, 0.31], at(t, 0.356), 'metal', dark, a);
      k.box([0.22, 2.84, 0.634], at(t + 0.29 / len, 1.718), 'wood', tone(teak), a);
      for (const s of sides) {
        k.box([0.036, 2.62, 0.506], at(t + (0.29 + s * 0.111) / len, 1.735), 'glass', 0x244447, a);
        k.box([0.319, 2.843, 0.066], at(t + 0.29 / len, 1.719, 0.299 * s), 'wood', frame, a);
      }
    }
  });

  // The name on the side where the path from the island arrives.
  const arrival = { at: [14.43, 3.02, -10.88] as V3, yaw: Math.PI / 2 };
  board(k, detail, arrival, { w: 2.4, h: 0.6, color: 0x3a241b, rim: 0xb98d58, lamp: true });
  if (near) {
    letters(k, NAMES.eastPool.en, arrival, { cap: 0.25, color: gold, mat: 'sign', v: 0.08 });
    letters(k, NAMES.eastPool.kind, arrival, { cap: 0.1, color: gold, mat: 'sign', v: -0.19, space: 0.16 });
  }

  // Long woven bar, timber hood, illuminated niches and bottle display.
  k.box([8.74, 1.02, 0.86], [0.38, 0.803, -8.59], 'wood', 0x865632);
  k.box([9.1, 0.154, 1.105], [0.38, 1.382, -8.59], 'wood', 0xbb8650);
  k.box([8.85, 3.51, 0.29], [0.38, 2.043, -11.05], 'wood', frame);
  if (detail) {
    k.box([9.23, 1.39, 1.57], [0.38, 3.822, -8.68], 'wood', 0xc19769);
    k.box([9.26, 0.093, 1.595], [0.38, 3.12, -8.68], 'wood', dark);
    k.box([8.62, 0.92, 0.057], [0.38, 0.838, -8.166], 'wood', 0x996b46);
    k.box([8.41, 1.98, 0.11], [0.38, 2.04, -10.88], 'stone', 0x9d9983);
    for (const x of [-3.45, -2.55, -1.65, 2.41, 3.31, 4.21]) {
      k.box([0.465, 0.088, 0.445], [x, 1.083, -7.62], 'fabric', dark);
      k.box([0.45, 0.35, 0.079], [x, 1.274, -7.414], 'fabric', dark);
      if (near) {
        for (const s of sides) for (const t of sides) {
          k.beam([x + s * 0.21, 0.3, -7.62 + t * 0.186], [x + s * 0.135, 1.05, -7.62 + t * 0.136], 0.052, 0.052, 'wood', frame);
        }
        k.box([0.375, 0.035, 0.045], [x, 0.6, -7.79], 'metal', 0xb2905e);
      } else k.box([0.265, 0.761, 0.266], [x, 0.674, -7.62], 'wood', frame);
    }
  }
  if (near) {
    // Inlaid herringbone on the hood and the name in timber letters.
    for (const x of [-3.52, 4.3]) k.box([0.065, 1.44, 0.065], [x, 5.16, -8.69], 'metal', dark);
    for (let i = 0; i < 35; i++) {
      const x = -4.06 + i * 0.26;
      for (const y of [3.19, 3.8]) {
        const z = -7.891;
        k.face([[x, y, z], [x + 0.011, y, z], [x + 0.255, y + 0.24, z], [x + 0.244, y + 0.24, z]], 'wood', 0xaa8156);
        k.face([[x + 0.244, y + 0.24, z], [x + 0.255, y + 0.24, z], [x + 0.011, y + 0.48, z], [x, y + 0.48, z]], 'wood', 0xaa8156);
      }
    }
    signLamp(k, { at: [0.38, 3.82, -7.89] }, 1.4, 0.48, 0.24);
    letters(k, NAMES.eastPool.en, { at: [0.38, 3.82, -7.89] }, { cap: 0.42, color: dark, mat: 'wood', depth: 0.009 });
    // A prep bench below the staggered display boxes leaves a staff aisle.
    k.box([8.4, 0.858, 0.51], [0.38, 0.72, -10.58], 'wood', dark);
    k.box([8.46, 0.061, 0.602], [0.38, 1.17, -10.53], 'stone', 0xdacdae);
    for (let i = 0; i < 11; i++) {
      const x = -3.27 + i * 0.73, y = 1.33 + (i % 2) * 0.216;
      k.box([0.671, 1.192, 0.073], [x, y + 0.554, -10.799], 'wood', dark);
      for (let j = 0; j < 3; j++) {
        const h = y + j * 0.51;
        k.box([0.698, 0.054, 0.325], [x, h, -10.655], 'wood', frame);
      }
      k.box([0.62, 0.03, 0.05], [x, y + 0.98, -10.55], 'lamp', 0xffc065);
    }
    for (let j = 0; j < 10; j++) {
      k.box([8.595, 0.024, 0.033], [0.38, 0.44 + j * 0.088, -8.133], 'wood', tone(0x69452a));
    }
  }

  // Grouped sofas with timber arm frames and occasional tables.
  function sofa(x: number, z: number, a: number) {
    const at = (u: number, y: number, v: number): V3 =>
      [x + u * Math.cos(a) + v * Math.sin(a), 0.3 + y, z - u * Math.sin(a) + v * Math.cos(a)];
    if (!detail) return;
    k.box([2.21, 0.28, 0.92], at(0, 0.287, 0), 'fabric', 0x625046, a);
    k.box([2.215, 0.437, 0.213], at(0, 0.626, -0.362), 'fabric', 0x59483f, a);
    if (!near) return;
    for (const s of sides) {
      k.box([0.078, 0.69, 0.971], at(s * 1.115, 0.339, 0), 'wood', 0xe2cca5, a);
      k.box([0.453, 0.35, 0.125], at(s * 0.708, 0.598, -0.195), 'fabric', s < 0 ? sand : 0xeedec0, a);
    }
    k.box([1.43, 0.073, 0.556], at(0, 0.377, 1.053), 'wood', sand, a);
    for (const s of sides) k.box([0.067, 0.37, 0.516], at(s * 0.661, 0.178, 1.053), 'wood', 0xd8bb8f, a);
  }

  for (const x of [-3.35, 0.27]) sofa(x, -4.71, Math.PI);
  for (const x of [6.73, 12.73]) for (const z of [-0.13, -5.28]) sofa(x, z, z < -1 ? 0 : Math.PI);
  for (const z of [-10.85, -14.3]) {
    sofa(6.26, z, Math.PI / 2);
    sofa(13.43, z, -Math.PI / 2);
  }
  k.box([0.68, 5.96, 0.69], [9.735, 3.26, -7.89], 'wood', frame);
  if (near) {
    for (let i = 0; i < 24; i++) {
      const a = tau * i / 24, x = 9.735 + Math.cos(a) * (0.73 + random() * 0.77);
      const z = -7.89 + 1.21 * Math.sin(a), h = 2.77 + random() * 1.29;
      k.box([0.014, 5.96 - h, 0.014], [x, (5.96 + h) / 2, z], 'metal', dark);
      k.cylinder(0.093, 0.051, 0.15, [x, h - 0.128, z], 'lamp', 0xffba5b, 6);
    }
  }

  // Tied curtains flare towards the rails, pinch at the tie and open again at the foot.
  for (const z of [1.64, 9.06]) {
    const x = -8.11;
    k.hipRoof(3.39, 3.26, 0.696, 0, [x, 2.778, z], 'fabric', linen, 0.067);
    k.box([2.34, 0.386, 2.59], [x, 0.485, z], 'fabric', linen);
    if (detail) {
      k.hipRoof(1.37, 1.34, 0.302, 0, [x, 3.242, z], 'fabric', linen, 0.049);
      k.box([0.48, 0.278, 2.42], [x - 0.924, 0.799, z], 'fabric', 0xede0c7);
    }
    for (const s of sides) for (const t of sides) {
      const u = x + s * 1.264, v = z + t * 1.386;
      if (!detail) {
        k.face([[u, 0.3, v + s * 0.098], [u, 0.3, v - s * 0.098], [u, 2.74, v - s * 0.228], [u, 2.74, v + s * 0.228]], 'fabric', linen);
        continue;
      }
      k.box([0.06, 2.54, 0.06], [u, 1.55, v], 'paint', linen);
      const rings = [[0.339, 0.19], [1.237, 0.084], [1.366, 0.075], [2.74, 0.27]];
      const n = near ? 12 : 4;
      for (let m = 0; m < 3; m++) {
        const at = (i: number, j: number): V3 => {
          const [y, radius] = rings[j], a = tau * i / n;
          const r = radius * (near && i % 2 ? 0.65 : 1);
          return [u + r * Math.sin(a), y, v + r * Math.cos(a) - t * (radius - 0.072) * 0.8];
        };
        for (let i = 0; i < n; i++) {
          k.face([at(i, m), at(i + 1, m), at(i + 1, m + 1), at(i, m + 1)], 'fabric',
            m === 1 ? 0xbfa689 : i % 2 ? 0xe3dbce : linen);
        }
      }
    }
  }

  function parasol(x: number, z: number, color: number) {
    const n = detail ? 8 : 5;
    const top: V3 = [x, 3.105, z];
    const at = (i: number): V3 => [x + 1.49 * Math.sin(tau * i / n), 2.53, z + 1.49 * Math.cos(tau * i / n)];
    if (detail) k.box([0.066, 2.78, 0.066], [x, 1.677, z], 'wood', frame);
    else {
      const foot: V3[] = [[x - 0.06, 0.29, z + 0.042], [x + 0.06, 0.29, z + 0.042], [x, 0.29, z - 0.06]];
      foot.forEach((a, i) => {
        const b = foot[(i + 1) % 3];
        k.face([a, b, below(b, -2.8), below(a, -2.8)], 'wood', frame);
      });
    }
    for (let i = 0; i < n; i++) {
      k.face([at(i), at(i + 1), top], 'fabric', color);
      if (detail) k.face([at(i + 1), at(i), below(top, 0.081)], 'fabric', color);
      if (near) k.beam(lerp(below(top, 0.091), below(at(i), 0.01), 0.032), below(at(i), 0.01), 0.029, 0.031, 'wood', frame);
    }
    if (near) k.cylinder(0.327, 0.087, 0.14, [x, 3.019, z], 'fabric', color, 8);
  }
  for (const [x, z] of [[-8.03, 5.38], [-8.03, 13.29], [8.78, 4.536], [8.78, 9.064], [8.78, 13.56]]) {
    const s = Math.sign(x);
    parasol(x, z, s < 0 ? linen : 0x84472d);
    if (near) {
      // Small teak drinks table between the foot ends and the pool path.
      const tx = x - s * 1.415;
      k.box([0.61, 0.052, 0.56], [tx, 0.739, z], 'wood', teak);
      for (const side of sides)
        k.box([0.051, 0.428, 0.506], [tx + side * 0.25, 0.508, z], 'wood', frame);
    }
    for (const t of sides) {
      const v = z + t * 0.625;
      if (!detail) {
        surface(x - 1, x + 1, v - 0.422, v + 0.422, 0.724, 'fabric', s < 0 ? aqua : sand);
        continue;
      }
      k.box([2.04, 0.141, 0.925], [x, 0.55, v], 'wood', teak);
      k.box([1.216, 0.128, 0.864], [x - 0.393 * s, 0.684, v], 'fabric', s < 0 ? aqua : sand);
      k.add(new THREE.BoxGeometry(0.795, 0.134, 0.86).rotateZ(s * 0.571)
        .translate(x + 0.582 * s, 0.892, v), 'fabric', s < 0 ? aqua : sand);
      if (near) for (const h of sides) {
        k.box([0.086, 0.211, 0.756], [x + h * 0.814, 0.399, v], 'wood', frame);
        k.beam([x + s * 0.826, 0.589, v + h * 0.3], [x + s * 0.662, 0.95, v + h * 0.3], 0.044, 0.05, 'wood', teak);
      }
    }
  }

  // Beach-facing dining terrace.
  for (const x of [-13.71, -8.89]) for (const z of [-8.15, -3.29]) {
    parasol(x, z, 0x82442f);
    if (!detail) continue;
    k.box([1.55, 0.083, 1.214], [x, 1.052, z], 'wood', tone(teak));
    k.box([0.326, 0.732, 0.326], [x, 0.66, z], 'wood', dark);
    for (const s of sides) for (const t of sides) {
      k.box([0.492, 0.428, 0.49], [x + s * 0.414, 0.51, z + t * 0.899], 'wood', frame);
      k.box([0.495, 0.469, 0.088], [x + s * 0.414, 0.949, z + t * 1.111], 'wood', dark);
      if (near) k.box([0.444, 0.074, 0.407], [x + s * 0.414, 0.75, z + t * 0.866], 'fabric', linen);
    }
  }
  // Pale ceramic planters between the cabanas and beside the open doors.
  if (detail) for (const [x, z] of [[-7.24, 3.815], [-7.24, 6.99], [-7.24, 11.19], [-4.96, -2.69], [4.83, 1.66]]) {
    k.cylinder(0.253, 0.37, 0.727, [x, 0.292, z], 'paint', linen, 9);
    for (let i = 0; i < 9; i++) {
      const a = tau * i / 9, r = 0.17 + random() * 0.35, h = 2.063 - r * 1.2;
      const at = (u: number, y: number, v: number): V3 =>
        [x + Math.sin(a) * v + u * Math.cos(a), y, z + Math.cos(a) * v - u * Math.sin(a)];
      const base = at(0, 0.989, 0.042), tip = at(0, h, r), mid = at(0, h - 0.16, r * 0.47);
      for (const s of sides) {
        const edge = at(s * 0.092, h - 0.192, 0.62 * r);
        k.face(s > 0 ? [edge, base, mid, tip] : [edge, tip, mid, base], 'foliage', tone(0x92a33b, 21));
      }
    }
  }
  const g = k.merge();
  const { position, tint, mat } = g.attributes;
  const c = new THREE.Color(), shallow = new THREE.Color(0x56c3da), deep = new THREE.Color(0x137ab6);
  for (let i = 0; i < position.count; i++) {
    if (mat.getX(i) !== MAT.poolWater || Math.abs(position.getY(i) - 0.275) > 0.0001) continue;
    const inset = Math.min(4.5 - Math.abs(position.getX(i) + 1), 9 - Math.abs(position.getZ(i) - 7));
    c.copy(shallow).lerp(deep, THREE.MathUtils.smoothstep(inset, 0, 1.12));
    tint.setXYZ(i, c.r, c.g, c.b);
  }
  return g;
}
