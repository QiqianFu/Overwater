import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [21, 36], height: 7.6, overwater: false };
// Turf y = 0.03. Entrance at x = 6 at the +z end.

const green = 0x20644c, white = 0xf5f3e7;
// Clip each diagonal to the panel. The two wire directions pass on opposite
// sides of the frame centreline. Each ribbon has separate front and back skins.
function mesh(k: Kit, side: boolean, plane: number, start: number, end: number,
  bottom: number, top: number, spacing: number, width: number) {
  const height = top - bottom;
  for (const dir of [-1, 1]) {
    for (let u = start - height + spacing / 2; u < end; u += spacing) {
      const a = Math.max(u, start), b = Math.min(u + height, end);
      if (b - a < width) continue;
      for (const face of [-1, 1]) {
        const depth = plane + dir * 0.009 + face * 0.002;
        const point = (x: number, off: number): V3 => {
          const y = (dir > 0 ? bottom : top) + dir * (x - u) + off;
          return side ? [depth, y, -x] : [x, y, depth];
        };
        const r = face * width / 2;
        k.face([point(a, -r), point(b, -r), point(b, r), point(a, r)], 'metal', 0x36745a);
      }
    }
  }
}

function perimeter(k: Kit, detail: Detail) {
  const near = detail === 2;
  const panel = (side: boolean, plane: number, a: number, b: number) => {
    const point = (x: number, y: number): V3 => side ? [plane, y, -x] : [x, y, plane];
    const bays = Math.ceil((b - a) / (near ? 2.9 : detail ? 3.6 : 40));
    for (let i = side ? 1 : 0; i <= bays - (side ? 1 : 0); i++) {
      const x = a + (b - a) * i / bays;
      if (near) {
        k.cylinder(0.048, 0.046, 4, point(x, 0), 'metal', green);
        k.cylinder(0.077, 0.077, 0.18, point(x, 0.013), 'metal', 0x325448);
        k.cylinder(0.053, 0.04, 0.043, point(x, 3.975), 'metal', 0x347a59);
      } else k.box([0.094, 4, 0.094], point(x, 2), 'metal', green);
    }
    for (const y of near ? [0.15, 2.06, 3.96] : detail ? [0.15, 3.96] : [3.96]) {
      k.beam(point(a, y), point(b, y), 0.058, side ? 0.056 : 0.058, 'metal', green);
    }
    if (!detail) return;
    mesh(k, side, plane, a, b, 0.16, 3.96, near ? 0.105 : 0.70, near ? 0.009 : 0.027);
    if (near) {
      k.beam(point(a + 0.01, 0.21), point(a + 1.42, 2.03), 0.034, 0.034, 'metal', green);
      k.beam(point(b - 0.01, 0.21), point(b - 1.42, 2.03), 0.034, 0.034, 'metal', green);
      k.beam(point(a + 0.05, 0.072), point(b - 0.05, 0.072), 0.11, side ? 0.132 : 0.128, 'stone', 0xb5b4a6);
    }
  };
  for (const s of [-1, 1]) panel(true, s * 10.42, -17.92, 17.92);
  panel(false, -17.92, -10.42, 10.42);
  if (detail) {
    panel(false, 17.92, -10.42, 5.2);
    panel(false, 17.92, 6.8, 10.42);
  } else {
    panel(false, 17.92, -10.42, 10.42);
    for (const x of [5.2, 6.8]) k.box([0.094, 4, 0.094], [x, 2, 17.92], 'metal', green);
  }

  // The permeable windscreens cover just the corners behind the goals.
  if (detail) for (const s of [-1, 1]) {
    const rows = near ? 47 : 5;
    for (let i = 0; i < rows; i++) {
      k.box([6.1, 2.1 / rows * 0.67, 0.009], [-6.98, 0.24 + (i + 0.5) * 2.1 / rows, s * 17.86],
        'fabric', i % 3 ? 0x17624e : 0x205e4a);
    }
  }
  if (near) {
    // Gate swung in against the right-hand return.
    for (const y of [0.18, 1.1, 2.22]) k.box([1.53, 0.05, 0.04], [7.55, y, 17.8], 'metal', green);
    for (const x of [6.81, 8.29]) k.box([0.052, 2.1, 0.05], [x, 1.2, 17.8], 'metal', green);
    mesh(k, false, 17.8, 6.81, 8.29, 0.2, 2.2, 0.134, 0.01);
    for (const y of [0.4, 1.94]) k.box([0.07, 0.1, 0.16], [6.8, y, 17.86], 'metal', 0x76817a);
  }
}

function goal(k: Kit, s: number, detail: Detail) {
  const p = (x: number, y: number, d = 0): V3 => [x, 0.03 + y, s * (17 + d)];
  k.beam(p(-1.58, 2.04), p(1.58, 2.04), 0.08, 0.08, 'paint', white);
  for (const x of [-1.54, 1.54]) {
    k.box([0.08, 2, 0.08], p(x, 1), 'paint', white);
    if (!detail) continue;
    k.beam(p(x, 2.035), p(x, 1.99, 0.49), 0.043, 0.043, 'metal', white);
    k.beam(p(x, 1.99, 0.49), p(x, 0.04, 0.8), 0.044, 0.041, 'metal', white);
    k.beam(p(x, 0.04, 0.009), p(x, 0.04, 0.796), 0.046, 0.0465, 'metal', white);
  }
  if (!detail) return;
  const r = detail === 2 ? 0.009 : 0.022;
  const cord = (a: V3, b: V3) => k.beam(a, b, r, r, 'fabric', 0xd4d9c6);
  const count = detail === 2 ? 22 : 4;
  for (let i = 1; i < count; i++) {
    const x = -1.54 + 3.08 * i / count;
    cord(p(x, 0.04, 0.8), p(x, 1.99, 0.49));
    if (detail === 2) cord(p(x, 1.996, 0.487), p(x, 2.04));
  }
  const rows = detail === 2 ? 14 : 3;
  for (let i = 0; i <= rows; i++) {
    const y = 0.04 + 1.95 * i / rows, d = 0.8 - 0.31 * i / rows;
    cord(p(-1.54, y, d + 0.007), p(1.54, y, d + 0.007));
    if (detail === 2 && i < rows) for (const x of [-1.53, 1.53]) cord(p(x, y, d), p(x, y));
  }
  if (detail === 2) for (let i = 1; i < 5; i++) {
    for (const x of [-1.54, 1.54]) cord(p(x, 0.047, i * 0.16), p(x, 2.036 - i * 0.01, i * 0.098));
    cord(p(-1.54, 2.045 - i * 0.01, i * 0.098), p(1.54, 2.045 - i * 0.01, i * 0.098));
  }
}

export function build(detail: Detail) {
  const k = new Kit(), random = rng(157);
  k.box([21, 0.024, 36], [0, 0.013, 0], 'turf', 0x46622a);
  const mark = (x: number, z: number, w: number, d: number, y = 0.041, color = white, mat: 'paint' | 'turf' = 'paint') =>
    k.face([[x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]], mat, color);
  const strips = detail ? 17 : 1;
  for (let i = 0; i < strips; i++) {
    mark(0, -17 + (i + 0.5) * 34 / strips, 19, 34 / strips, 0.03,
      0x4a6a2c + (detail ? Math.floor(random() * 6 - 2) * 0x010101 : 0), 'turf');
  }
  const n = [12, 32, 64][detail];
  const arc = (i: number, r: number): V3 => [r * Math.cos(i * 2 * Math.PI / n), 0.042, r * Math.sin(i * 2 * Math.PI / n)];
  for (let i = 0; i < n; i++) k.face([arc(i, 2.96), arc(i + 1, 2.96), arc(i + 1, 3.04), arc(i, 3.04)], 'paint', white);
  mark(0, 0, 18.84, 0.08);
  if (detail) k.cylinder(0.11, 0.11, 0.009, [0, 0.036, 0], 'paint', white, 12);
  for (const s of [-1, 1]) {
    mark(9.46 * s, 0, 0.08, 33.84);
    mark(0, 16.96 * s, 19, 0.08);
    mark(0, 12.5 * s, 10, 0.08);
    for (const x of [-4.96, 4.96]) mark(x, 14.73 * s, 0.08, 4.38);
    if (detail) k.cylinder(0.1, 0.1, 0.009, [0, 0.035, 11 * s], 'paint', white);
    goal(k, s, detail);
    const x = s * 10.17, z = -s * 6.6;
    if (detail === 2) {
      k.cylinder(0.097, 0.059, 7.38, [x, 0, z], 'metal', green, 10);
      k.box([0.31, 0.24, 0.32], [x, 0.14, z], 'stone', 0xb0af99);
      k.box([0.15, 0.33, 0.26], [x - s * 0.115, 1.31, z], 'metal', 0x34604e);
    } else k.box([0.14, 7.38, 0.14], [x, 3.69, z], 'metal', green);
    k.box([0.55, 0.38, 1.18], [x - 0.24 * s, 7.41, z], 'metal', 0x245648);
    if (detail) for (const dz of [-0.285, 0.285]) {
      if (detail === 2) k.beam([x - 0.557 * s, 7.506, z + dz], [x - 0.378 * s, 7.149, z + dz], 0.541, 0.183, 'metal', green);
      k.beam([x - 0.639 * s, 7.44, z + dz], [x - 0.489 * s, 7.138, z + dz], 0.48, 0.068, 'lamp', 0xffe6b6);
    }
  }
  perimeter(k, detail);
  if (detail === 2) {
    for (const s of [-1, 1]) {
      // Eyelets and tie cords hold the windbreak strips to the mesh.
      for (let i = 0; i <= 10; i++) {
        const x = -10.014 + i * 0.606;
        k.box([0.017, 2.123, 0.012], [x, 1.291, 17.852 * s], 'fabric', 0x1d5c44);
        for (const y of [0.262, 2.32]) k.box([0.022, 0.015, 0.098], [x, y, 17.884 * s], 'fabric', 0x58735b);
      }
    }
  }
  if (detail) {
    for (const z of [-1.12, 1.12]) k.box([0.38, 0.43, 0.095], [-9.92, 0.24, z], 'metal', green);
    const boards = detail === 2 ? 4 : 1;
    for (let i = 0; i < boards; i++) k.box([0.48 / boards - 0.009, 0.06, 2.88],
      [-10.16 + (i + 0.5) * 0.48 / boards, 0.48, 0], 'wood', i % 2 ? 0xa07852 : 0x997451);
    if (detail === 2) {
      for (const z of [-1.12, 1.12]) k.beam([-10.09, 0.3, z], [-10.23, 0.95, z], 0.042, 0.053, 'metal', green);
      for (const y of [0.73, 0.87]) k.box([0.055, 0.119, 2.85], [-10.154, y, 0], 'wood', 0x966c4a);
    }
  }
  return k.merge();
}
