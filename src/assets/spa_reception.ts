import { ShapeUtils, Vector2 } from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { board, gold, letters, signLamp } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [27.2, 32.5], height: 7.23, overwater: true };
// Ring, spokes, rotunda, reception and arrival landing y = 1.70.
// Bridge edge x = 5.16..7.96 at z = -16.24. Hub centre (-3.11, 5.755).
// Frame: +z from (0,17) to the arrival walk. The reception wings are
// drawn in a frame of their own, then turned about the hub at merge.

type Plan = [number, number];
const trim = 0x513125, siding = 0x784835, deck = 0xa77655, pile = 0x59483b, shingle = 0x8d837c;
const mix = (a: V3, b: V3, t: number): V3 =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rise = ([x, , z]: V3, y: number): V3 => [x, y, z];
const step = Math.PI / 6, radius = 9.56;
const polar = (angle: number, r: number, y: number): V3 => [r * Math.sin(angle), y, r * Math.cos(angle)];

export function build(detail: Detail) {
  const k = new Kit(), near = detail === 2, random = rng(403);
  const tone = (base: number, spread = 8) => base + Math.round((2 * random() - 1) * spread) * 0x010101;

  // Split a roof slope into whole courses so adjacent slopes share the hip line.
  function roof(a: V3, b: V3, d: V3, c: V3, rows: number) {
    const n = near ? rows : 1, hip = c === d;
    for (let j = 0; j < n; j++) {
      const p = mix(a, d, j / n), q = mix(b, c, j / n), u = mix(a, d, (j + 1) / n), v = mix(b, c, (j + 1) / n);
      const count = near ? Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / 0.61)) : 1;
      const color = tone(shingle, near ? 6 : 3);
      let last = 0;
      for (let m = 1; m <= count; m++) {
        const t = m === count ? 1 : (m + random() * 0.5 - 0.25) / count;
        const tile = [mix(p, q, last), mix(p, q, t), mix(u, v, t)];
        if (j < n - 1 || !hip) tile.push(mix(u, v, last));
        k.face(tile, 'wood', near ? tone(color, 10) : color);
        last = t;
      }
    }
    const low = rise(a, 4.56), end = rise(b, 4.56);
    k.face([low, end, b, a], 'wood', trim);
    if (detail) k.beam(a, d, 0.122, 0.074, 'wood', 0x756c65);
    if (near) {
      k.beam(rise(mix(a, b, 0.012), 4.739), rise(mix(b, a, 0.012), 4.739), 0.058, 0.052, 'wood', tone(siding));
      const n = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 0.794);
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        k.beam(rise(mix(mix(a, b, t), mix(d, c, t), 0.017), 4.508), rise(mix(mix(a, b, t), mix(d, c, t), 0.38), 4.508),
          0.089, 0.135, 'wood', tone(siding));
      }
    }
  }

  function support(p: V3, r = 0.14) {
    const [x, , z] = p;
    if (near) {
      k.cylinder(r, r * 0.96, 4.42, [x, -3, z], 'wood', tone(pile), 6);

    } else if (detail) k.box([2 * r, 4.42, 2 * r], [x, -0.79, z], 'wood', pile);
    else shaft(p, -3, 1.42, r * 1.26, pile);
  }

  function shaft([x, , z]: V3, base: number, h: number, r: number, color: number) {
    const v = (i: number, y: number): V3 => [x + r * Math.sin(i * 4 * step), y, z + r * Math.cos(i * 4 * step)];
    for (let i = 0; i < 3; i++) k.face([v(i, base), v(i + 1, base), v(i + 1, h), v(i, h)], 'wood', color);
  }

  // Vertical boards wrap the walkways and the rotunda right down to the bearers.
  function skirt(a: V3, b: V3) {
    const count = near ? Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 0.19) : 1;
    for (let i = 0; i < count; i++) {
      const p = mix(a, b, i / count), q = mix(a, b, (i + 1) / count);
      k.face([rise(p, 1.286), rise(q, 1.286), q, p], 'wood', tone(0x825439, near ? 14 : 3));
    }
  }
  function boards(a: V3, b: V3, c: V3, d: V3, n: number) {
    const count = near ? n : 1;
    for (let j = 0; j < count; j++) {
      const t = j / count, u = (j + 1) / count;
      k.face([mix(a, d, t), mix(b, c, t), mix(b, c, u), mix(a, d, u)], 'wood', tone(deck, near?12: 3));
    }
  }
  function light([x, , z]: V3, angle: number) {
    k.box([0.164, 0.32, 0.164], [x, 1.851, z], 'wood', trim, angle);
    k.box([0.151, 0.164, 0.151], [x, 2.079, z], 'lamp', 0xffce85, angle);
    if (near) {
      for (const y of [2.021, 2.079, 2.137]) k.box([0.172, 0.027, 0.172], [x, y, z], 'wood', siding, angle);
      k.box([0.227, 0.04, 0.227], [x, 2.174, z], 'wood', trim, angle);
      k.hipRoof(0.234, 0.234, 0.094, 0, [x, 2.208, z], 'wood', teakCap, 0.018);
    }
  }
  const teakCap = 0x996649;

  // The boardwalk is a horseshoe, leaving the two service wings clear at its ends.
  for (let i = -7; i <= 7; i++) {
    const a = i * step / 2, l = a - step / 4, r = a + step / 4;
    const A = polar(l, radius + 0.93, 1.7), B = polar(r, radius + 0.93, 1.7);
    const C = polar(r, radius - 0.93, 1.7), D = polar(l, radius - 0.93, 1.7);
    boards(D, A, B, C, 15);
    k.face([rise(D, 1.286), rise(C, 1.286), rise(B, 1.286), rise(A, 1.286)], 'wood', trim);
    skirt(A, B);
    if (i % 4 !== 0) skirt(C, D);
    if (i === -7) skirt(D, A);
    if (i === 7) skirt(B, C);
    if (detail || i === 0) support(polar(l, near ? 10.23 : radius, 0), 0.118);
    if (near) {
      support(polar(l, 8.863, 0), 0.118);
      k.beam(polar(l, 8.73, 1.216), polar(l, 10.34, 1.216), 0.17, 0.185, 'wood', trim);
      k.beam(polar(l, 10.22, -0.63), polar(r, 10.22, 1.24), 0.104, 0.125, 'wood', pile);
      k.beam(polar(l, 10.076, 1.24), polar(r, 10.076, -0.63), 0.104, 0.125, 'wood', pile);
      k.beam(rise(mix(A, B, 0.004), 1.716), rise(mix(B, A, 0.004), 1.716), 0.074, 0.055, 'wood', siding);
      if (i % 4 !== 0) k.beam(rise(mix(D, C, 0.004), 1.716), rise(mix(C, D, 0.004), 1.716), 0.074, 0.055, 'wood', siding);
    }
    if (i % 4 === 0) {
      const p = polar(a, 6.78, 1.7), t = (radius - 0.93) * Math.sin(step / 4);
      const L: V3 = [p[0] - t * Math.cos(a), 1.7, p[2] + t * Math.sin(a)];
      const R: V3 = [p[0] + t * Math.cos(a), 1.7, p[2] - t * Math.sin(a)];
      boards(D, C, R, L, 12);
      skirt(C, R);
      skirt(L, D);
      k.face([rise(L, 1.286), rise(R, 1.286), rise(C, 1.286), rise(D, 1.286)], 'wood', trim);
      if (detail) {
        light(D, a); light(C, a);
        if (near) {
          light(L, a); light(R, a);
          for (const [p, q] of [[L, D], [R, C]]) k.beam(rise(p, 1.73), rise(q, 1.73), 0.083, 0.07, 'wood', siding);
        }
      }
    }
  }
  if (detail) support(polar(7.5 * step / 2, radius, 0));

  // Open twelve-sided lounge with a pale stretched crown and rolled blinds.
  const apex: V3 = [0, 6.684, 0], apothem = 6.78, half = apothem * Math.tan(step / 2);
  for (let i = 0; i < 12; i++) {
    const a = i * step, l = a - step / 2, r = a + step / 2;
    const pos = (x: number, y: number, z: number): V3 =>
      [Math.cos(a) * x + Math.sin(a) * z, y, Math.cos(a) * z - Math.sin(a) * x];
    const A = polar(l, 7.49, 4.79), B = polar(r, 7.49, 4.79);
    const U = polar(l, 4.53, 6.57), V = polar(r, 4.53, 6.57);
    roof(A, B, U, V, 12);
    k.face([U, V, apex], 'fabric', tone(0xece4dc, 3));
    k.face([rise(B, 4.56), rise(A, 4.56), [0, 4.56, 0]], 'wood', 0x78503b);
    const L = pos(-half, 1.7, apothem), R = pos(half, 1.7, apothem);
    skirt(L, R);
    k.face([rise(R, 1.286), rise(L, 1.286), [0, 1.286, 0]], 'wood', trim);
    if (near) {
      const p = mix(L, [0, 1.7, 0], 0.72), q = mix(R, [0, 1.7, 0], 0.72);
      boards(L, R, q, p, 31);
      k.face([p, q, [0, 1.7, 0]], 'wood', siding);
    } else k.face([L, R, [0, 1.7, 0]], 'wood', deck);
    const post = polar(l, 6.765, 1.7);
    if (detail || i % 2 === 0) {
      support(polar(l, 6.59, 0), 0.164);
      if (!detail) shaft(post, 1.69, 4.58, 0.175, siding);
    }
    if (!detail) continue;
    k.box([0.21, 2.91, 0.21], rise(post, 3.135), 'wood', siding, l);
    k.box([3.49, 0.368, 0.106], pos(0, 4.33, 6.588), 'fabric', 0xd8c4a7, a);
    k.box([3.445, 0.139, 0.152], pos(0, 4.106, 6.607), 'fabric', 0xb6a592, a);
    const passage = i === 0 || i === 2 || i === 10 || i === 6;
    if (!passage) {
      k.box([2.617, 0.55, 0.89], pos(0, 1.968, 5.391), 'fabric', 0xd7c6b7, a);
      k.box([2.602, 0.585, 0.176], pos(0, 2.478, 4.986), 'fabric', 0xcbb8ac, a);
    }
    if (i === 1) {
      // the name over the bay that looks at the jetty from the island
      const face = { at: pos(0, 4.2, 6.77), yaw: a };
      board(k, detail, face, { w: 1.7, h: 0.54, color: 0x4a2f22, rim: 0xb98d58 });
      if (near) letters(k, `${NAMES.spa.en} ${NAMES.spa.kind}`, face, { cap: 0.27, color: gold, mat: 'sign', depth: 0.009 });
      if (near) signLamp(k, face, 1, 0.31);
    }
    if (!near) continue;
    k.beam(polar(l, 6.59, -0.73), polar(r, 6.59, 1.26), 0.14, 0.167, 'wood', pile);
    k.beam(polar(l, 6.42, 1.26), polar(r, 6.42, -0.73), 0.14, 0.167, 'wood', pile);
    k.beam(polar(l + 0.008, 6.59, 1.218), polar(r - 0.008, 6.59, 1.218), 0.215, 0.206, 'wood', trim);
    for (const y of [1.826, 4.388]) k.box([0.253, 0.14, 0.253], rise(post, y), 'wood', trim, l);
    for (const x of [-1.46, 1.46]) {
      k.box([0.04, 0.564, 0.172], pos(x, 4.289, 6.602), 'fabric', 0xf1e2ca, a);
      if (passage) {
        k.box([0.485, 2.332, 0.099], pos(x, 2.871, 6.574), 'fabric', 0xbdb3a6, a);
        for (const y of [1.764, 2.198, 2.632, 3.066, 3.5, 3.934])
          k.box([0.498, 0.042, 0.133], pos(x, y, 6.579), 'fabric', 0xeedfcc, a);
      } else k.box([0.126, 0.376, 0.857], pos(x * 0.85, 2.353, 5.452), 'fabric', 0xe5d6c3, a);
    }
    if (!passage) {
      for (const x of [-0.79, 0, 0.79])
        k.box([0.771, 0.115, 0.741], pos(x, 2.281, 5.47), 'fabric', tone(0xf3e7d5, 5), a);
      k.box([1.59, 0.09, 0.762], pos(0, 2.116, 3.85), 'wood', teakCap, a);
      for (const x of [-0.655, 0.655]) k.box([0.108, 0.41, 0.596], pos(x, 1.901, 3.85), 'wood', trim, a);
    }
    k.beam(pos(0, 4.53, 3.92), pos(0, 3.792, 3.92), 0.02, 0.02, 'metal', trim);
    k.cylinder(0.178, 0.137, 0.289, pos(0, 3.588, 3.92), 'lamp', 0xffcd8b, 8);
    k.cylinder(0.19, 0.043, 0.112, pos(0, 3.872, 3.92), 'wood', trim, 8);
  }

  // Bent cross-wing and projecting entrance hip. The roof is one continuous
  // skin, with a common ridge and two valleys where the entrance meets it.
  const eaves: Plan[] = [[-12.7, -9.07], [-7, -4.97], [-3.45, -9.77], [1.18, -9.84],
    [6.78, -5.84], [11.8, -12.77], [5.67, -17.26], [2.25, -17.76], [2.25, -21.77],
    [-5.45, -21.77], [-5.45, -17.64], [-9.5, -14.32]];
  const walls: Plan[] = [[-11.89, -9.25], [-7.16, -5.84], [-3.73, -10.39], [1.38, -10.46],
    [6.63, -6.73], [10.92, -12.62], [5.43, -16.65], [1.83, -17.19], [1.83, -21.29],
    [-5.03, -21.29], [-5.03, -17.08], [-8.98, -13.91]];
  const platform: Plan[] = eaves.map(([x, z], i) => [x, i === 8 || i === 9 ? -22.42 : z]);
  const P = ([x, z]: Plan, y: number): V3 => [x, y, z];
  const L: V3 = [-8.19, 7.15, -10.52], B: V3 = [-5.11, 7.15, -13.7], M: V3 = [-1.6, 7.15, -13.7];
  const C: V3 = [3.41, 7.15, -13.7], R: V3 = [6.31, 7.15, -11.47], E: V3 = [-1.6, 7.15, -17.94];
  const ridge = [L, L, B, C, R, R, C, M, E, E, M, B];
  if (detail) for (const [p, q] of [[L, B], [B, C], [C, R], [M, E]])
    k.beam(p, q, 0.171, p === B ? 0.146 : 0.129, 'wood', 0x736862);

  function cap(shape: Plan[], y: number, up: boolean, color: number) {
    const tris = ShapeUtils.triangulateShape(shape.map(([x, z])=>new Vector2(x, z)), []);
    for (const [i, j, l] of tris) {
      const tri = [P(shape[i], y), P(shape[j], y), P(shape[l], y)];
      k.face(up ? tri.reverse() : tri, 'wood', color);
    }
  }
  cap(eaves, 4.56, false, siding);
  cap(platform, 1.286, false, trim);
  cap(near ? walls : platform, 1.7, true, deck);
  for (let i = 0; i < 12; i++) {
    const j = (i + 1) % 12;
    roof(P(eaves[i], 4.79), P(eaves[j], 4.79), ridge[i], ridge[j], 15);
    const a = P(platform[i], 1.7), b = P(platform[j], 1.7);
    const u = P(walls[i], 1.7), v = P(walls[j], 1.7);
    const w = Math.hypot(v[0] - u[0], v[2] - u[2]), angle = Math.atan2(u[2] - v[2], v[0] - u[0]);
    const point = (x: number, y: number, z: number): V3 =>
      [(u[0] + v[0]) / 2 + x * Math.cos(angle) + z * Math.sin(angle), y,
        (u[2] + v[2]) / 2 - x * Math.sin(angle) + z * Math.cos(angle)];
    skirt(a, b);
    if (near) {
      boards(a, b, v, u, i === 8 ? 8 : 4);
      const n = Math.ceil(w / 2.53);
      for (let t = 0; t < n; t++) {
        const p = mix(u, v, t / n), q = mix(u, v, (t + 1) / n);
        support(p);
        k.beam(rise(p, -0.563), rise(q, 1.253), 0.13, 0.152, 'wood', pile);
        k.beam(rise(p, 1.26), rise(q, -0.563), 0.106, 0.131, 'wood', pile);
      }
      k.beam(rise(mix(u, v, 0.036), 1.196), rise(mix(v, u, 0.036), 1.196), 0.209, 0.233, 'wood', trim);
    } else if (detail || i === 0 || i === 4 || i === 9) support(u);
    if (!detail) {
      const glazed = i === 0 || i === 4 || i === 5 || i === 11;
      k.face([u, v, rise(v, 4.58), rise(u, 4.58)], glazed ? 'glass' : 'wood', glazed ? 0x48443e : siding);
      continue;
    }
    k.box([0.178, 2.914, 0.178], rise(u, 3.134), 'wood', trim, angle);
    k.box([w - 0.163, 0.166, 0.16], point(0, 4.465, 0), 'wood', trim, angle);
    k.box([w - 0.163, 0.147, 0.149], point(0, 1.744, 0), 'wood', trim, angle);
    const entrance = i === 8 || i === 2, window = i === 0 || i === 4 || i === 5 || i === 11;
    const rowCount = near ? 20 : 1;
    function sidingPanel(x: number, width: number) {
      for (let row = 0; row < rowCount; row++) {
        const h = 2.74 / rowCount;
        const l = x - width / 2, r = x + width / 2, y = 1.74 + h * row;
        k.face([point(l, y, 0), point(r, y, 0), point(r, y + h, 0), point(l, y + h, 0)], 'wood', tone(siding, near?9: 2));
      }
    }
    if (!entrance && !window) { sidingPanel(0, w); continue; }
    const half = entrance ? 0.816 : w * 0.284;
    for (const s of [-1, 1]) {
      sidingPanel(s * (w / 2 + half) / 2, w / 2 - half);
      k.box([0.106, 2.681, 0.182], point(s * half, 3.114, 0.021), 'wood', teakCap, angle);
    }
    const panes = entrance ? 2 : 4, width = half * 2 / panes;
    for (let n = 0; n < panes; n++) {
      const x = -half + width * (n + 0.5);
      k.box([width - 0.033, 2.59, 0.064], point(x, 3.107, -0.047), 'glass', tone(0x264448, 4), angle);
      if (n) k.box([0.082, 2.643, 0.128], point(x - width / 2, 3.106, 0.021), 'wood', trim, angle);
      if (near) {
        for (const y of [2.023, 4.208])
          k.box([width - 0.068, 0.379, 0.113], point(x, y, 0.013), 'wood', tone(siding), angle);
        for (const s of [-1, 1]) k.box([0.061, 2.582, 0.104], point(x + s * (width / 2 - 0.065), 3.113, 0.016), 'wood', trim, angle);
        if (entrance) {
          const dx = Math.sign(x) * 0.129;
          k.box([0.041, 0.46, 0.035], point(dx, 2.825, 0.156), 'metal', 0xcd9656, angle);
          for (const y of [2.628, 3.022]) k.box([0.029, 0.034, 0.127], point(dx, y, 0.092), 'metal', 0xab7345, angle);
        }
      }
    }
    if (entrance) k.box([1.71, 0.043, 0.245], point(0, 1.719, 0.076), 'wood', teakCap, angle);
    if (i === 8 || window) for (const s of [-1, 1]) {
      const width = i === 8 ? 1.048 : w * 0.147, x = s * (w / 2 - width / 2 - 0.174);
      k.box([width, 2.57, 0.074], point(x, 3.116, 0.023), 'wood', trim, angle);
      if (!near) continue;
      for (let j = 0; j < 34; j++) {
        const y = 1.868 + j * 0.073, l = x - width / 2, r = x + width / 2;
        k.face([point(l, y, 0.116), point(r, y, 0.116), point(r, y + 0.064, 0.061), point(l, y + 0.064, 0.061)],
          'wood', tone(0x906143));
      }
      for (const t of [-1, 0, 1]) k.box([0.049, 2.586, 0.087], point(x + t * width / 2, 3.116, 0.097), 'wood', teakCap, angle);
    }
  }

  // A trapezoidal apron meets the straight bridge squarely, while preserving
  // the surveyed angle of the entrance wall. Work backwards from the bridge edge.
  const yaw = -0.545, co = Math.cos(yaw), si = Math.sin(yaw);
  const landing = (x: number, front: boolean): V3 => {
    const z = front ? -16.24 - 5.755 : (-22.42 - si * (x + 3.11)) / co;
    return [(x + 3.11) * co - z * si, 1.7, (x + 3.11) * si + z * co];
  };
  const a = landing(7.96, true), b = landing(5.16, true), c = landing(5.16, false), d = landing(7.96, false);
  boards(a, b, c, d, 12);
  skirt(a, b); skirt(b, c); skirt(d, a);
  k.face([rise(d, 1.286), rise(c, 1.286), rise(b, 1.286), rise(a, 1.286)], 'wood', trim);
  if (detail) for (const [p, q] of [[a, d], [b, c]]) {
    support(mix(p, q, 0.31));
    k.beam(rise(mix(p, q, 0.018), 1.746), rise(q, 1.746), 0.09, 0.115, 'wood', trim);
    light(mix(p, q, 0.22), -yaw);
  }

  // Level link through the sheltered gap between the buildings.
  const L0: V3 = [-1.09, 1.7, -6.78], R0: V3 = [1.09, 1.7, -6.78];
  const L1 = mix(P(eaves[2], 1.7), P(eaves[3], 1.7), 0.255);
  const R1 = mix(P(eaves[2], 1.7), P(eaves[3], 1.7), 0.725);
  boards(L0, R0, R1, L1, 19);
  skirt(R0, R1); skirt(L1, L0);
  k.face([rise(L1, 1.286), rise(R1, 1.286), rise(R0, 1.286), rise(L0, 1.286)], 'wood', trim);
  if (detail) {
    for (const [a, b] of [[L0, L1], [R0, R1]]) {
      k.beam(rise(a, 1.737), rise(b, 1.737), 0.094, 0.093, 'wood', trim);
      light(mix(a, b, 0.2), 0);
    }
    // Arrival: planters, wall sconces and the name in brass.
    for (const s of [-1, 1]) {
      const x = -1.6 + s * 1.98;
      k.cylinder(0.227, 0.317, 0.692, [x, 1.698, -21.76], 'stone', 0x605552, 8);
      k.box([0.163, 0.346, 0.183], [x, 3.47, -21.421], 'lamp', 0xffcd8b);
      if (!near) continue;
      for (const y of [3.287, 3.653]) k.box([0.208, 0.049, 0.217], [x, y, -21.427], 'metal', trim);
      for (let i = 0; i < 13; i++) {
        const u = i * 2.4, h = 0.36 + random() * 0.47, r = 0.19 + random() * 0.276;
        const at = (w: number, y: number, d: number): V3 =>
          [x + w * Math.cos(u) + d * Math.sin(u), y + 2.358, -21.76 - w * Math.sin(u) + d * Math.cos(u)];
        const root = at(0, 0, 0), tip = at(0, h * 0.83, r);
        for (const sign of [-1, 1]) {
          const edge = at(sign * 0.078, h * 0.683, r * 0.54), spine = at(0, h * 0.736, r * 0.49);
          const leaf = [root, edge, tip, spine];
          k.face(sign < 0 ? leaf : leaf.reverse(), 'foliage', tone(0x708440, 12));
        }
      }
    }
    if (near) {
      const face = { at: [-2.95, 3.42, -21.36] as V3, yaw: Math.PI };
      letters(k, NAMES.spa.en, face, { cap: 0.26, color: gold, mat: 'sign', depth: 0.009, space: 0.12, v: 0.1 });
      letters(k, NAMES.spa.kind, face, { cap: 0.13, color: gold, mat: 'sign', space: 0.24, v: -0.2 });
    }
  }
  return k.merge(-3.11, 0, 5.755, yaw);
}
