import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { board, letters, onSign, signLamp } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [7, 7], height: 4.79, overwater: false };
// Sand floor y = 0. Seat tops y = 0.77, bar top y = 1.10.
const timber = 0x63432e, cane = 0x9f7046, brass = 0xc59c61;
const straw = [0x947349, 0xa28255, 0x9d7c52, 0x90724e, 0x8a6843, 0xab895d];
const turn = Math.PI * 2;
function p(a: number, r: number, y: number): V3 {
  return [Math.sin(a) * r, y, Math.cos(a) * r];
}

function canopy(k: Kit, detail: Detail) {
  const near = detail === 2, random = rng(6741);
  if (!detail) {
    k.add(new THREE.ConeGeometry(3.5, 2.275, 12).translate(0, 3.6525, 0), 'thatch', 0x99774e);
    return;
  }
  const sides = near ? 80 : 24, rows = near ? 6 : 4;
  const ring = (r: number, y: number, ragged: number) =>
    Array.from({length:sides}, (_, i) => p(turn * i / sides, r, y - ragged * random()));
  let last = ring(3.465, 2.53, near ? 0.119 : 0.026);
  // Hollow underside and the thick thatch fascia share one irregular edge.
  for (let i = 0; i < sides; i++) {
    k.face([last[i], [0, 4.373, 0], last[(i + 1) % sides]], 'thatch', i % 3 ? 0x705135 : 0x775639);
  }
  function layer(next: V3[], lip: boolean) {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const color = lip ? 0x8f7049 : straw[Math.floor(random() * straw.length)];
      k.face([last[i], last[j], next[j], next[i]], 'thatch', color);
    }
    last = next;
  }
  for (let j = 0; j < rows; j++) {
    const t = j / rows, r = 3.5 - 3.38 * t, y = 2.766 + 1.938 * t;
    if (j) layer(ring(r - 0.024, y - 0.087, 0.02), false);
    layer(ring(r, y, near ? 0.053 : 0.028), true);
  }
  for (let i = 0; i < sides; i++) k.face([last[i], last[(i + 1) % sides], [0, 4.79, 0]], 'thatch', 0x97744c);
  if (!near) return;
  // Loose overlapping bundles have staggered tips, darker below the drip line.
  for (let i = 0; i < 360; i++) {
    const a = turn * (i + random() * 0.41) / 360, r = 3.408 + random() * 0.078;
    const w = 0.004 + random() * 0.006, y = 2.398 + random() * 0.187;
    const base = p(a, 3.294, 2.83 + random() * 0.022);
    const tip = p(a, r, y);
    k.face([p(a - w, r, y + 0.027), tip, base], 'thatch', straw[i % 6]);
    k.face([tip, p(a + w, r, y + 0.018), base], 'thatch', straw[(i + 2) % 6]);
  }
}

// Leave one short bay open at the back for staff access.
function counter(k: Kit, detail: Detail) {
  const near = detail === 2, random = rng(192);
  if (!detail) {
    k.cylinder(1.919, 1.919, 1.095, [0, 0.005, 0], 'wood', 0x92623c, 10);
    return;
  }
  const count = near ? 24 : 16;
  const start = -Math.PI + 0.281, arc = -2 * start / count;
  // Continuous, hollow annuli, closed at both cut ends.
  const band = (inner: number, outer: number, low: number, high: number, color: number) => {
    const section = (i: number) => {
      const a = start + i * arc;
      return [p(a, outer, low), p(a, outer, high), p(a, inner, high), p(a, inner, low)];
    };
    let left = section(0);
    k.face(left, 'wood', color);
    for (let i = 1; i <= count; i++) {
      const right = section(i);
      for (let j = 0; j < 4; j++) {
        const n = (j + 1) % 4;
        k.face([left[j], right[j], right[n], left[n]], 'wood', j === 1 ? color + 0x0b0805 : color);
      }
      left = right;
    }
    k.face(left.reverse(), 'wood', color);
  };
  band(1.388, 1.807, 0.016, 1.011, 0x835638);
  band(1.284, 2.058, 1.011, 1.10, 0x95603c);
  if (!near) return;
  for (let j = 0; j < count; j++) {
    const a = start + arc * (j + 0.5);
    for (const t of [-1, 1]) {
      const angle = a + t * arc / 4;
      k.box([0.207, 0.832, 0.049], p(angle, 1.811, 0.517), 'wood', random() < 0.5 ? 0xa77950 : 0x9a6b43, angle);
    }
    for (const y of [0.119, 0.928]) k.beam(p(a - arc / 2, 1.844, y), p(a + arc / 2, 1.844, y), 0.068, j % 2 ? 0.074 : 0.071, 'wood', timber);
    k.beam(p(a - arc / 2, 1.988, 0.243), p(a + arc / 2, 1.988, 0.243), 0.036, j % 2 ? 0.033 : 0.031, 'metal', brass);
    if (j % 3 === 0) k.beam(p(a, 1.788, 0.242), p(a, 1.998, 0.242), 0.034, 0.045, 'metal', brass);
  }
}

function structure(k: Kit, detail: Detail) {
  const near = detail === 2, posts = detail ? 6 : 4;
  for (let i = 0; i < posts; i++) {
    const a = (i + 0.5) * turn / posts;
    if (near) k.cylinder(0.092, 0.077, 3.471, p(a, 1.602, 0), 'wood', timber, 9);
    else k.box([0.161, 3.475, 0.161], p(a, 1.602, 1.7375), 'wood', timber, a);
    if (!detail) continue;
    k.beam(p(a, 1.602, 3.215), p(a + turn / posts, 1.602, 3.215), 0.119, i % 2 ? 0.163 : 0.16, 'wood', timber);
    k.beam(p(a, 1.602, 2.557), p(a, 2.534, 2.939), 0.113, 0.129, 'wood', timber);
    for (const offset of near ? [0, 1, 2, 3] : [0]) {
      const u = a + offset * turn / 24;
      k.beam(p(u, 3.373, 2.531), p(u, 0.088, 4.262), 0.087, 0.132, 'wood', timber);
    }
    if (near) {
      k.cylinder(0.096, 0.096, 0.067, p(a, 1.602, 2.506), 'fabric', 0xba975e, 9);
      const b = a + Math.PI / 6;
      k.cylinder(0.013, 0.013, 0.763, p(b, 1.812, 2.601), 'metal', timber, 5);
      k.cylinder(0.185, 0.088, 0.196, p(b, 1.812, 2.414), 'wood', cane, 10);
      k.cylinder(0.122, 0.139, 0.112, p(b, 1.812, 2.321), 'lamp', 0xffd394, 10);
    }
  }
}

function stools(k: Kit, detail: Detail) {
  const count = detail ? 9 : 6;
  for (let i = 0; i < count; i++) {
    const a = (i - (count - 1) / 2) * 5.32 / (count - 1);
    const [x, , z] = p(a, 2.474, 0);
    if (!detail) {
      k.cylinder(0.145, 0.216, 0.77, [x, 0, z], 'wood', cane, 3);
      continue;
    }
    k.cylinder(0.219, 0.227, 0.093, [x, 0.677, z], 'wood', 0xb27c50, detail === 2 ? 12 : 6);
    if (detail === 1) {
      k.box([0.23, 0.681, 0.23], [x, 0.3405, z], 'wood', timber, a);
      continue;
    }
    for (let j = 0; j < 4; j++) {
      const u = a + Math.PI * (j + 0.5) / 2;
      const pt = (v: number, y: number): V3 => [x + Math.sin(v) * (0.229 - y * 0.118), y, z + Math.cos(v) * (0.229 - y * 0.118)];
      k.beam(pt(u, 0.005), pt(u, 0.687), 0.053, 0.054, 'wood', timber);
      k.beam(pt(u, 0.253), pt(u + Math.PI / 2, 0.253), 0.029, j % 2 ? 0.033 : 0.031, 'wood', cane);
    }
  }
}

function display(k: Kit, near: boolean) {
  k.cylinder(0.477, 0.48, 1.241, [0, 0, 0], 'wood', timber, 8);
  k.cylinder(0.612, 0.612, 0.084, [0, 1.224, 0], 'wood', cane, 10);
  if (!near) return;
  k.cylinder(0.118, 0.118, 3.03, [0, 1.255, 0], 'wood', timber);
  k.cylinder(0.476, 0.476, 0.067, [0, 1.745, 0], 'wood', cane, 12);
}

/** Weathered planks on the edge of the roof, one towards the path and one towards the beach. */
function names(k: Kit, detail: Detail) {
  for (const yaw of [Math.PI * 0.55, Math.PI * 0.06]) {
    const face = { at: p(yaw, 3.42, 3.12), yaw };
    if (detail) for (const s of [-1, 1]) k.beam(onSign(face, s * 0.7, 0.16, -0.05), onSign(face, s * 0.7, -0.1, -0.75), 0.05, 0.05, 'wood', timber);
    board(k, detail, face, { w: 2, h: 0.24, color: 0xe9dfc8 });
    if (detail) k.box([1.86, 0.2, 0.045], onSign(face, 0.05, 0.225, -0.026), 'wood', 0xddd0b4, yaw).box([1.9, 0.2, 0.045], onSign(face, -0.04, -0.225, -0.026), 'wood', 0xe3d8be, yaw);
    if (detail < 2) continue;
    letters(k, NAMES.beachBar.en, face, { font: 'ROUND', cap: 0.27, color: 0x1f666c, mat: 'paint', depth: 0.008 });
    signLamp(k, face, 0.9, 0.45);
  }
}

export function build(detail: Detail) {
  const k = new Kit();
  canopy(k, detail);
  names(k, detail);
  counter(k, detail);
  structure(k, detail);
  stools(k, detail);
  if (detail) display(k, detail === 2);
  return k.merge();
}
