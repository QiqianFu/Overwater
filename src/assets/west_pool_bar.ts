import * as THREE from 'three/webgpu';
import { Kit, MAT, type AssetMeta, type Detail, type Mat, type PoolSpec, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { board, letters, gold } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [38, 30], height: 7.172, overwater: true };
/** The infinity pool, a fan that opens towards the lagoon with steps along its back, and the round whirlpool on the deck. */
export const pools: PoolSpec[] = [{
  outline: [[-4, 3.585], ...Array.from({ length: 25 }, (_, i): [number, number] => { const t = i / 12 - 1; return [13 * t, 15 - 3.57 * t * t]; }), [4, 3.585]],
  level: 1.48, depth: 1.2, tile: 0x3aa6d0, floor: 0x3398cc, pale: 0xa5dbe4, steps: [{ edge: 26, from: 0, to: 1, count: 3, run: 0.36 }],
}, {
  outline: Array.from({ length: 20 }, (_, i): [number, number] => [13.04 + 1.57 * Math.sin(Math.PI * i / 10), 5.45 + 1.57 * Math.cos(Math.PI * i / 10)]),
  level: 1.55, depth: 0.95, tile: 0x3f86c4, pale: 0x8cc4dc, bench: { below: 0.45, width: 0.42 }, stir: [[13.04, 5.45]],
}];
// Rear approach y = 1.4, deck and bar floor 1.52, pool 1.48, spa 1.55.

const wood = 0x613a2b, dark = 0x422b23, deck = 0xa38b73, shingle = 0x797573;
const ivory = 0xf5f1e6, blue = 0x1695b6, copper = 0x935539;
const mix = (a: V3, b: V3, t: number): V3 =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const down = ([x, y, z]: V3, h: number): V3 => [x, y - h, z];

export function build(detail: Detail): THREE.BufferGeometry {
  const k = new Kit(), near = detail === 2, random = rng(837);
  const tone = (c: number, n = 8) => c + Math.round((random() * 2 - 1) * n) * 0x010101;
  const floor = 1.52, sides = [-1, 1], tau = 2 * Math.PI;

  // The ridge follows the two 45 degree returns and branches at the rear.
  const eave = [[-9, 4], [-3, -2], [3, -2], [9, 4], [14.6, -1.6], [5.8, -10.4],
    [3.8, -10.4], [3.8, -15], [-3.8, -15], [-3.8, -10.4], [-5.8, -10.4], [-14.6, -1.6]]
    .map(([x, z]): V3 => [x, 4.74, z]);
  const peaks = [[-9, -1.6], [-4.6, -6], [4.6, -6], [9, -1.6], [0, -6], [0, -11.3]]
    .map(([x, z]): V3 => [x, 7.1, z]);
  const ridge = [0, 1, 2, 3, 3, 2, 4, 5, 5, 4, 1, 0].map(i => peaks[i]);
  const soffit = (p: V3) => down(p, 0.23);
  eave.forEach((a, i) => {
    const j = (i + 1) % eave.length, b = eave[j], c = ridge[j], d = ridge[i];
    const rows = near ? 19 : 1;
    for (let row = 0; row < rows; row++) {
      const lo = row / rows, hi = (row + 1) / rows;
      const p = mix(a, d, lo), q = mix(b, c, lo), u = mix(a, d, hi), v = mix(b, c, hi);
      const n = near ? Math.ceil(Math.hypot(p[0] - q[0], p[2] - q[2]) / 0.83) : 1;
      const color = tone(shingle, near ? 7 : 2);
      let left = p, top = u;
      for (let t = 1; t <= n; t++) {
        const f = t === n ? 1 : (t - random() * 0.52) / n;
        const right = mix(p, q, f), next = mix(u, v, f);
        k.face(c === d && hi === 1 ? [left, right, next] : [left, right, next, top], 'wood', tone(color, near ? 6 : 1));
        left = right;
        top = next;
      }
    }
    k.face([soffit(a), soffit(b), b, a], 'wood', wood);
    k.face((c === d ? [d, b, a] : [d, c, b, a]).map(soffit), 'paint', 0xe4d7bf);
    if (!detail) return;
    k.beam(a, d, 0.135, 0.087, 'wood', 0x605d59);
    if (near) {
      k.beam(down(mix(a, b, 0.021), 0.2), down(mix(a, b, 0.979), 0.2), 0.14, 0.081, 'wood', dark);
      const n = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 0.81);
      for (let r = 0; r < n; r++) {
        const f = (r + 0.5) / n;
        k.beam(down(mix(a, b, f), 0.255), down(mix(d, c, f), 0.25), 0.078, 0.118, 'wood', tone(wood));
      }
    }
  });
  if (detail) {
    for (const [i, j] of [[0, 1], [1, 2], [2, 3], [4, 5]]) k.beam(peaks[i], peaks[j], 0.21, i === 1 ? 0.143 : 0.13, 'wood', 0x69635f);
    k.cylinder(0.17, 0.17, 0.83, [1.7, 6, -10.2], 'metal', 0x494a48);
    k.cylinder(0.26, 0.11, 0.16, [1.7, 6.82, -10.2], 'metal', 0x6a706f);
  }

  // Continuous timber apron. Cut each plank to the inner pool line and the beach edge.
  const boundary = [[-19, 5.43], [-13, 11.43], [-4, 3.6], [4, 3.6], [13, 11.43], [19, 5.43],
    [5.3, -10], [3.3, -10], [3.3, -14.3], [-3.3, -14.3], [-3.3, -10], [-5.3, -10]];
  const rear = (x: number) => -10 + (x - 5.3) * 15.43 / 13.7;
  // The very last strip on each side comes to a point.
  function plank(points: V3[], color: number) {
    const vertices = points.filter(([x, , z], i) => {
      const p = points[(i + 1) % points.length];
      return Math.abs(x - p[0]) + Math.abs(z - p[2]) > 1e-5;
    });
    k.face(vertices, 'wood', color);
  }
  const band = (l: number, r: number, back: (x: number) => number, front: (x: number) => number) => {
    const top = (x: number): V3 => [x, floor, front(Math.abs(x))];
    const end = (x: number): V3 => [x, floor, back(Math.abs(x))];
    const n = near ? Math.ceil((r - l) / 0.155) : 1;
    for (let i = 0; i < n; i++) {
      const a = l + (r - l) * i / n, b = l + (r - l) * (i + 1) / n;
      const edge = near ? b - 0.007 : b;
      plank([top(a), top(edge), end(edge), end(a)], tone(deck, near ? 10 : 1));
      if (near) plank([top(edge), top(b), end(b), end(edge)], dark);
    }
    plank([end(l), end(r), top(r), top(l)].map(p => down(p, 0.37)), dark);
  };
  band(-3.3, 3.3, () => -14.3, () => 3.6);
  for (const s of sides) {
    const wing = (a: number, b: number, back: (x: number) => number, front: (x: number) => number) =>
      band(s > 0 ? a : -b, s > 0 ? b : -a, back, front);
    const inner = (x: number) => 3.6 + 0.87 * (x - 4);
    wing(3.3, 4, () => -10, () => 3.6);
    wing(4, 5.3, () => -10, inner);
    wing(5.3, 13, rear, inner);
    wing(13, 19, rear, x => 24.43 - x);
  }
  boundary.forEach(([x, z], i) => {
    const [u, v] = boundary[(i + 1) % boundary.length];
    const depth = 0.37, rows = near ? 3 : 1;
    for (let j = 0; j < rows; j++) {
      const h = floor - depth * j / rows, y = floor - depth * (j + 1) / rows;
      k.face([[x, y, z], [u, y, v], [u, h, v], [x, h, z]], 'wood', tone(0x887260));
    }
  });
  for (const s of sides) {
    for (const x of detail ? [4, 7, 10, 12.9, 15.5, 18.4] : [15.5]) {
      const front = x <= 13 ? 3.15 + (x - 4) * 0.87 : 24 - x;
      const back = Math.max(-10, rear(x)) + 0.6;
      const rows = near ? Math.max(1, Math.ceil((front - back) / 3.6)) : 1;
      for (let j = 0; j <= rows; j++) {
        const z = front + (back - front) * j / rows;
        if (j && (front - back < 0.6 || !detail)) continue;
        k.box([0.32, 3.2, 0.32], [s * x, -0.4, z], 'wood', 0x64584a);
        if (near && j) {
          const prev = z + (front - back) / rows;
          for (const t of sides) k.beam([s * x + t * 0.1, t > 0 ? -0.76 : 1.12, z], [s * x + t * 0.1, t > 0 ? 1.12 : -0.76, prev],
            0.1, 0.15, 'wood', wood);
        }
      }
    }
    const point = (t: number, y: number): V3 => [s * (12.88 + 5.56 * t), y, 10.98 - 5.56 * t];
    if (detail) k.beam(point(0, 0.86), point(1, 0.86), 0.29, 0.66, 'wood', 0x978573);
    if (near) {
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        k.box([0.059, 0.69, 0.059], point(t, 1.855), 'metal', dark);
        if (i) for (const f of [0, 0.5]) {
          const a = (i - 1 + f) / 6;
          k.beam(point(a, f ? 2.035 : 2.15), point(a + 1 / 12, f ? 2.15 : 2.035), f ? 0.022 : 0.021, 0.022, 'fabric', 0xe5d7b8);
        }
      }
    }
  }

  // Fascia boards on the seaward faces of the two sun decks.
  if (near) for (const s of sides) {
    for (let j = 0; j < 5; j++) {
      k.box([8.345, 0.122, 0.094], [s * 15.97, 0.823 + j * 0.129, 8.4], 'wood', tone(0xaea08c), s * Math.PI / 4);
    }
  }

  // Water fans out from the shallow shelf to the overflow lip.
  const segments = [10, 26, 64][detail];
  const rim = (i: number, y: number, inset = 0): V3 => {
    const t = i * 2 / segments - 1;
    return [13 * t, y, 15 - 3.57 * t * t - inset];
  };
  // A 15 mm return under the coping keeps the pool shell independent
  // of the adjoining timber fascia, including where the wings turn.
  const water: V3[] = [[-4, 1.48, 3.585]];
  for (let i = 0; i <= segments; i++) water.push(rim(i, 1.48));
  water.push([4, 1.48, 3.585]);
  k.face(water, 'poolWater', 0x138fd0);
  k.face(water.map(p => down(p, 3.48)).reverse(), 'stone', 0x51797c);
  water.forEach((a, i) => {
    const b = water[(i + 1) % water.length];
    k.face([down(a, 3.48), down(b, 3.48), b, a], 'stone', 0x26c6c8);
    if (!detail || !i || i > segments) return;
    k.face([rim(i - 1, 1.49), rim(i, 1.49), rim(i, 1.49, 0.14), rim(i - 1, 1.49, 0.14)], 'stone', 0x96d7e1);
    k.face([rim(i - 1, 1.17, -0.013), rim(i, 1.17, -0.013), rim(i, 1.49), rim(i - 1, 1.49)], 'stone', 0x609fb4);
  });
  if (detail) for (let i = 1; i <= 3; i++) {
    const [x, z] = boundary[i], [u, v] = boundary[i + 1];
    const len = Math.hypot(x - u, z - v);
    k.box([len - 0.123, 0.1, 0.29], [(x + u) / 2, 1.482, (z + v) / 2], 'stone', 0xcad9d8, Math.atan2(z - v, u - x));
  }

  // Tiled spa inset between the two banks of chaise longues.
  const steps = [8, 20, 52][detail];
  const circle = (r: number, y: number) => Array.from({ length: steps }, (_, i): V3 =>
    [13.04 + r * Math.sin(tau * i / steps), y, 5.45 + r * Math.cos(tau * i / steps)]);
  const spa = circle(1.57, 1.55);
  k.face(spa, 'poolWater', 0x14619b);
  function surround(inner: V3[], outer: V3[], mat: Mat, color: number) {
    inner.forEach((a, i) => {
      const j = (i + 1) % steps;
      k.face([a, outer[i], outer[j], inner[j]], mat, near ? tone(color, 4) : color);
    });
  }
  const lip = circle(1.87, 1.568);
  if (detail) {
    const grout = circle(1.73, 1.58);
    surround(spa, grout, 'stone', 0x91b9cf);
    surround(grout, lip, 'stone', ivory);
  } else surround(spa, lip, 'stone', ivory);
  surround(lip, circle(1.87, 1.51), 'stone', 0xd3c8b8);

  if (near) for (let i = 0; i < 2 * steps; i++) {
    const a = tau * i / (2 * steps);
    const r = 1.798 + 0.035 * (random() - 0.5);
    const stone = new THREE.OctahedronGeometry(0.051).scale(1, 0.56, 0.83)
      .rotateY(a + random()).translate(13.04 + r * Math.sin(a), 1.582, 5.45 + r * Math.cos(a));
    k.add(stone, 'stone', tone(0xe7dece, 12));
  }

  // Bronze scrolls. The strips curl in opposite halves of a deep outer hoop.
  k.box([1.35, 0.53, 1.26], [0, 1.765, 3.66], 'stone', 0xd2dfd9);
  if (detail) {
    k.box([0.91, 0.105, 0.8], [0, 2.078, 3.66], 'metal', copper);
    k.cylinder(0.125, 0.085, 0.335, [0, 2.11, 3.66], 'metal', 0x6c3f30);
  } else k.face([[-0.1, 2.02, 3.66], [0.1, 2.02, 3.66], [0.1, 2.45, 3.66], [-0.1, 2.45, 3.66]], 'metal', copper);
  function scroll(sign: number) {
    const n = [7, 12, 38][detail];
    const section = (i: number): V3[] => {
      const t = i / n, a = t * tau * (sign ? 1.14 : 1) + (sign < 0 ? Math.PI : 0);
      const r = sign ? 0.51 - 0.45 * t : 0.875, w = sign ? 0.19 - 0.1 * t : 0.175;
      const shift = sign * 0.095 * Math.sin(t * tau);
      return [[0.025, w], [0.025, -w], [-0.025, -w], [-0.025, w]].map(([dr, z]): V3 =>
        [0.34 * sign + (r + dr) * Math.cos(a), 3.28 + (r + dr) * Math.sin(a), 3.66 + z + shift]);
    };
    for (let i = 0; i < n; i++) {
      const a = section(i), b = section(i + 1);
      if (!detail) {
        k.face([a[0], b[0], b[3], a[3]], 'metal', copper);
        continue;
      }
      for (let j = 0; j < 4; j++) {
        const l = (j + 1) % 4;
        k.face([a[j], a[l], b[l], b[j]], 'metal', j === 2 ? 0x714030 : copper);
      }
      if (sign && !i) k.face(a.reverse(), 'metal', copper);
      if (sign && i + 1 === n) k.face(b, 'metal', copper);
    }
  }
  scroll(0);
  if (detail) sides.forEach(scroll);

  // Intersect each post with the pitched ceiling, including the valley
  // behind the counter where the heights differ most between adjacent posts.
  function postTop([x, , z]: V3) {
    for (let i = 0; i < eave.length; i++) {
      const j = (i + 1) % eave.length;
      const a = eave[i], b = eave[j], d = ridge[i];
      const run = (p: number, q: number) => (p - a[0]) * (b[2] - a[2]) - (q - a[2]) * (b[0] - a[0]);
      const t = run(x, z) / run(d[0], d[2]);
      if (t < 0 || t > 1) continue;
      const left = mix(a, d, t), right = mix(b, ridge[j], t);
      if ((x - left[0]) * (x - right[0]) <= 1e-5 && (z - left[2]) * (z - right[2]) <= 1e-5)
        return left[1] - 0.15;
    }
    return 5.16;
  }

  // Folding door stacks, paired jambs, valances and post lights.
  function frontage(x: number, z: number, u: number, v: number, bays: number, seaside = false) {
    const len = Math.hypot(u - x, v - z), ry = Math.atan2(z - v, u - x);
    const at = (t: number, h: number, offset = 0): V3 =>
      [x + (u - x) * t + offset * Math.sin(ry), h, z + (v - z) * t + offset * Math.cos(ry)];
    if (detail) k.box([len - 0.263, 0.27, 0.24], at(0.5, 4.685), 'wood', wood, ry);
    const count = detail ? bays : 1;
    for (let j = 0; j < count; j++) {
      const t = j / count;
      const top = postTop(at(t, 0));
      if (!detail) {
        const p = [at(t - 0.15 / len, floor, 0.1), at(t + 0.15 / len, floor, 0.1), at(t, floor, -0.17)];
        p.forEach((a, i) => {
          const b = p[(i + 1) % 3];
          k.face([a, b, down(b, floor - top), down(a, floor - top)], 'wood', dark);
        });
        continue;
      }
      k.box([0.245, top - 1.5, 0.245], at(t, (top + 1.5) / 2), 'wood', dark, ry);
      if (seaside && (bays === 2 || j !== (x > 0 ? 0 : 2))) {
        k.box([len / count - 0.36, 0.078, 1.69], at(t + 0.5 / count, 4.27, 1.013), 'fabric', ivory, ry);
        if (near) {
          k.box([len / count - 0.37, 0.17, 0.05], at(t + 0.5 / count, 4.18, 1.843), 'fabric', 0xe6dac3, ry);
          for (const s of sides) {
            const f = t + 0.5 / count + s * (0.5 / count - 0.225 / len);
            k.beam(at(f, 4.629, 0.088), at(f, 4.21, 1.61), 0.045, 0.052, 'metal', 0x806855);
          }
        }
      }
      if (!near) {
        k.box([0.22, 3, 0.65], at(t + 0.28 / len, 3.012), 'wood', wood, ry);
        continue;
      }
      for (const leaf of [0.205, 0.326]) {
        const f = t + leaf / len;
        k.box([0.043, 2.78, 0.658], at(f, 3.04), 'glass', 0x21494c, ry);
        for (const s of sides) {
          k.box([0.088, 3, 0.068], at(f, 3.04, s * 0.348), 'wood', tone(wood), ry);
          k.box([0.085, 0.128, 0.644], at(f, 3.04 + 1.432 * s), 'wood', dark, ry);
        }
      }
      k.box([0.108, 0.245, 0.073], at(t, 2.195, 0.15), 'metal', dark, ry);
      k.box([0.081, 0.165, 0.039], at(t, 2.2, 0.195), 'lamp', 0xffd498, ry);
    }
  }
  frontage(-9, 2.57, -3.38, -3.05, 3, true);
  frontage(-3.38, -3.05, 3.38, -3.05, 2, true);
  frontage(3.38, -3.05, 9, 2.57, 3, true);
  frontage(9, 2.57, 12.61, -1.17, 2);
  frontage(12.61, -1.17, 4.8, -9.22, 3);
  frontage(4.8, -9.22, -4.8, -9.22, 3);
  frontage(-4.8, -9.22, -12.61, -1.17, 3);
  frontage(-12.61, -1.17, -9, 2.57, 2);
  k.box([5.9, 2.89, 0.21], [0, 2.95, -13.54], 'wood', wood);
  // The name: on the wall towards the path.
  const back = { at: [0, 3.35, -13.7] as V3, yaw: Math.PI };
  board(k, detail, back, { w: 3.9, h: 1, color: 0x33221b, rim: 0xb98d58, lamp: true });
  if (near) {
    letters(k, NAMES.westPool.en, back, { cap: 0.42, color: gold, mat: 'sign', depth: 0.009, v: 0.12 });
    letters(k, NAMES.westPool.kind, back, { cap: 0.15, color: gold, mat: 'sign', v: -0.31, space: 0.16 });
  }
  if (detail) for (const s of sides) {
    k.box([0.23, 3.29, 4.37], [s * 2.86, 3.14, -11.48], 'wood', wood);
    if (near) {
      for (let j = 0; j < 23; j++) k.box([0.057, 3.21, 0.173],
        [s * 2.99, 3.12, -13.47 + j * 0.18], 'wood', tone(0x754833));
      k.box([0.12, 1.42, 2.1], [s * 3.02, 3.28, -11.45], 'wood', dark);
      k.box([0.035, 1.26, 1.93], [s * 3.081, 3.28, -11.45], 'glass', 0x244346);
      for (const z of [-10.5, -11.45, -12.4]) k.box([0.074, 1.31, 0.081], [s * 3.1, 3.28, z], 'wood', wood);
    }
  }

  // Oval counter with an open working well and stone lip.
  const arcs = [5, 18, 40][detail];
  const oval = (i: number, y: number, offset: number): V3 =>
    [(3.45 + offset) * Math.sin(tau * i / arcs), y, -6.11 + (1.95 + offset) * Math.cos(tau * i / arcs)];
  for (let i = 0; i < arcs; i++) {
    const profile = detail ? [[1.51, 0], [2.52, 0], [2.52, 0.12], [2.615, 0.12],
      [2.615, -0.61], [1.51, -0.61]] : [[1.51, 0], [2.615, 0], [2.615, -0.61]];
    profile.forEach(([y, r], j) => {
      const [h, o] = profile[(j + 1) % profile.length];
      k.face([oval(i, y, r), oval(i + 1, y, r), oval(i + 1, h, o), oval(i, h, o)],
        'stone', !j ? tone(0xdbceb9, 4) : ivory);
    });
  }
  if (near) {
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.306;
      const x = 4 * Math.sin(a), z = -6.11 + 2.55 * Math.cos(a);
      k.box([0.48, 0.102, 0.45], [x, 2.265, z], 'wood', dark, a);
      k.box([0.44, 0.405, 0.067], [x + 0.2 * Math.sin(a), 2.51, z + 0.2 * Math.cos(a)], 'wood', dark, a);
      for (const s of sides) for (const t of sides) k.box([0.046, 0.72, 0.046],
        [x + s * 0.18 * Math.cos(a) + t * 0.16 * Math.sin(a), 1.875, z - s * 0.18 * Math.sin(a) + t * 0.16 * Math.cos(a)], 'wood', dark, a);
    }
    // Equipment island in the oval well, below the guest-facing stone lip.
    k.box([2.58, 0.867, 0.546], [0, 1.945, -6.11], 'wood', dark);
    k.box([2.68, 0.064, 0.61], [0, 2.4, -6.11], 'metal', 0xb2b9b5);
    for (const s of sides) {
      for (let i = 0; i < 12; i++) {
        const x = s * (i + 0.5) * 0.195;
        k.box([0.022, 2.044, 0.022], [x, 5.906, -5.88], 'metal', dark);
        k.cylinder(0.072, 0.055, 0.35 + 0.36 * random(), [x, 4.79 - random() * 0.24, -5.88], 'lamp', 0xffdfa3, 6);
      }
    }
  }

  // Dining tables under the end hips. The fan blades are pitched about
  // their long axes, leaving headroom above the dining chairs.
  if (near) for (const s of sides) {
    const x = s * 7.38, z = -3.2;
    k.cylinder(0.236, 0.173, 0.722, [x, 1.51, z], 'wood', dark, 8);
    k.cylinder(0.817, 0.81, 0.075, [x, 2.219, z], 'wood', 0xa27350, 16);
    for (let i = 0; i < 4; i++) {
      const a = tau * i / 4 + 0.36;
      const at = (u: number, y: number, r: number): V3 =>
        [x + r * Math.sin(a) + u * Math.cos(a), y, z + r * Math.cos(a) - u * Math.sin(a)];
      k.box([0.542, 0.128, 0.525], at(0, 1.947, 1.102), 'fabric', 0xe0d1b3, a);
      k.box([0.546, 0.493, 0.08], at(0, 2.172, 1.35), 'wood', wood, a);
      for (const t of sides) {
        k.box([0.058, 0.456, 0.453], at(0.224 * t, 1.74, 1.103), 'wood', wood, a);
        k.box([0.499, 0.04, 0.052], at(0, 2.03 + 0.169 * (t + 1), 1.39), 'wood', dark, a);
      }
    }
    const top = postTop([x, 0, z]);
    k.cylinder(0.024, 0.024, top - 4.67, [x, 4.67, z], 'metal', dark, 6);
    k.cylinder(0.14, 0.106, 0.164, [x, 4.556, z], 'metal', 0x3a3432, 10);
    for (let i = 0; i < 4; i++) {
      k.add(new THREE.BoxGeometry(0.177, 0.021, 0.96).rotateZ(0.14).translate(0, 0, 0.591)
        .rotateY(i * tau / 4 + 0.27).translate(x, 4.613, z), 'wood', 0x8a5e41);
    }
  }

  // Pool-facing wicker sofas and low tables.
  for (const s of sides) for (const [x, z, a] of [[1.64, -1.99, 0], [4.32, -0.46, -0.7854], [6.81, 2.03, -0.7854]]) {
    const at = (u: number, y: number, v: number): V3 =>
      [s * (x + u * Math.cos(a) + v * Math.sin(a)), floor + y, z - u * Math.sin(a) + v * Math.cos(a)];
    if (detail) {
      k.box([2.21, 0.365, 0.84], at(0, 0.181, 0), 'wood', dark, s * a);
      k.box([2.08, 0.36, 0.19], at(0, 0.67, -0.326), 'fabric', ivory, s * a);
    }
    if (!detail) {
      k.face([at(-s, 0.5, 0.4), at(s, 0.5, 0.4), at(s, 0.5, -0.4), at(-s, 0.5, -0.4)], 'fabric', ivory);
      continue;
    }
    k.box([1.98, 0.15, 0.63], at(0, 0.43, 0.082), 'fabric', ivory, s * a);
    if (near) {
      for (const t of sides) k.box([0.145, 0.59, 0.87], at(t * 1.05, 0.36, 0), 'wood', wood, s * a);
      k.box([1.33, 0.071, 0.53], at(0, 0.38, 1.09), 'wood', dark, s * a);
      for (const t of sides) k.box([0.095, 0.364, 0.485], at(t * 0.57, 0.18, 1.09), 'wood', wood, s * a);
      k.box([1.24, 0.018, 0.47], at(0, 0.42, 1.09), 'glass', 0x284445, s * a);
    }
  }

  function shade(x: number, z: number) {
    const n = detail ? 8 : 4;
    if (detail) k.box([0.055, 2.51, 0.055], [x, 2.76, z], 'wood', dark);
    else k.face([[x - 0.049, floor, z], [x + 0.049, floor, z], [x + 0.049, 4.08, z], [x - 0.049, 4.08, z]], 'wood', dark);
    const tip: V3 = [x, 4.09, z];
    const hem = (i: number, h: number): V3 => [x + 1.17 * Math.sin(i * tau / n), h, z + 1.17 * Math.cos(i * tau / n)];
    for (let i = 0; i < n; i++) {
      k.face([hem(i, 3.64), hem(i + 1, 3.64), tip], 'fabric', ivory);
      if (detail) k.face([hem(i + 1, 3.64), hem(i, 3.64), down(tip, 0.068)], 'fabric', 0xe3ddce);
      if (near) k.beam(mix(down(tip, 0.07), hem(i, 3.628), 0.039), hem(i, 3.628), 0.022, 0.028, 'metal', 0x887866);
    }
    if (near) k.cylinder(0.26, 0.056, 0.118, [x, 4.025, z], 'fabric', ivory, 8);
  }
  for (const s of sides) {
    const a = s * Math.PI / 4;
    // u runs along each row, v is the distance back from the sea.
    const pos = (u: number, v: number, h: number): V3 => [s * (13 + (u + v) * Math.SQRT1_2),
      floor + h, 11.43 + (u - v) * Math.SQRT1_2];
    for (const u of s < 0 ? [-1.75, -4.57, -7.39] : [-1.25, -7.15]) {
      for (const v of s < 0 ? [1.64, 4.25, 6.86] : [2.67, 5.62]) {
        const [x, , z] = pos(u - 0.12, v, 0);
        shade(x, z);
        for (const offset of [-0.52, 0.52]) {
          const w = v + offset;
          if (!detail) {
            const p = (l: number, t: number) => pos(u + l, w + s * t, 0.42);
            k.face([p(1, -0.4), p(1, 0.4), p(-1, 0.4), p(-1, -0.4)], 'fabric', blue);
            continue;
          }
          k.box([0.845, 0.126, 2.03], pos(u, w, 0.245), 'wood', tone(0x906847), a);
          k.box([0.78, 0.126, 1.2], pos(u + 0.39, w, 0.363), 'fabric', blue, a);
          const [bx, by, bz] = pos(u - 0.571, w, 0.557);
          k.add(new THREE.BoxGeometry(0.774, 0.136, 0.801).rotateX(0.54).rotateY(a).translate(bx, by, bz), 'fabric', blue);
          if (near) {
            for (const t of sides) {
              k.box([0.72, 0.194, 0.084], pos(u + t * 0.807, w, 0.095), 'wood', wood, a);
              k.beam(pos(u - 0.87, w + t * 0.305, 0.29), pos(u - 0.69, w + t * 0.305, 0.58), 0.044, 0.046, 'wood', wood);
            }
            if (random() > 0.52) k.box([0.664, 0.065, 0.34], pos(u + 0.64, w, 0.452), 'fabric', ivory, a);
          }
        }
      }
    }
  }

  const g = k.merge();
  // Interpolate the change in tile colour from the pale steps to the deep blue weir.
  const { position, mat, tint } = g.attributes;
  const c = new THREE.Color(), pale = new THREE.Color(0x27cbe0), deep = new THREE.Color(0x084798);
  for (let i = 0; i < position.count; i++) {
    if (mat.getX(i) !== MAT.poolWater || position.getY(i) > 1.5) continue;
    const t = THREE.MathUtils.smoothstep(position.getZ(i), 4, 14);
    c.copy(pale).lerp(deep, t);
    tint.setXYZ(i, c.r, c.g, c.b);
  }
  return g;
}
