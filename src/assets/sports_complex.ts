import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [14, 10], height: 6.07, overwater: false };
// Floor and porch y = 0.28, entrance step y = 0.14.
const timber = 0x573827, plaster = 0xeee6d4, glass = 0x23454a;
const trim = 0x382d25, iron = 0x889191, rubber = 0x222b30;
// Successive courses step up at the exposed butt. At the hips all four
// planes use the same section, including the short vertical shadow edges.
function roof(k: Kit, detail: Detail) {
  const a = 7, b = 5, eave = 3.85, rise = 2.15;
  const random = rng(417), colors = [0xa45b41, 0xa05842, 0xa65c42, 0x98503a, 0xae6348, 0xa55b44];
  if (!detail) {
    k.hipRoof(2 * a, 2 * b, rise, 2 * (a - b), [0, eave, 0], 'paint', 0xa4583f, 0.19);
    return;
  }
  const near = detail === 2, rows = near ? 17 : 5;
  const ring = (r: number, y: number): V3[] => [
    [r - a, y, b - r], [a - r, y, b - r], [a - r, y, r - b], [r - a, y, r - b]
  ];
  const under = ring(0, eave - 0.19);
  k.face([...under].reverse(), 'wood', timber);
  let last = under;
  const band = (next: V3[], tiles: boolean) => {
    for (let side = 0; side < 4; side++) {
      const j = (side + 1) % 4, p = last[side], q = last[j], u = next[side], v = next[j];
      const span = Math.hypot(p[0] - q[0], p[2] - q[2]);
      const count = near && tiles ? Math.max(1, Math.round(span / 0.34)) : 1;
      const mix = (l: V3, r: V3, t: number): V3 =>
        [l[0] + (r[0] - l[0]) * t, l[1], l[2] + (r[2] - l[2]) * t];
      for (let i = 0; i < count; i++) {
        const lo = i / count, hi = (i + 1) / count;
        const pts = [mix(p, q, lo), mix(p, q, hi), mix(u, v, hi)];
        if (u[0] !== v[0] || u[2] !== v[2]) pts.push(mix(u, v, lo));
        if (tiles) k.face(pts, 'paint', colors[Math.floor(random() * colors.length)]);
        else k.face(pts, 'wood', timber);
      }
    }
    last = next;
  };
  band(ring(0, eave), false);
  for (let i = 1; i <= rows; i++) {
    const r = b * i / rows, y = eave + rise * i / rows;
    band(ring(r, y - (i === rows ? 0 : 0.024)), true);
    if (i < rows) band(ring(r, y), false);
  }
  const ridge = a - b;
  k.box([ridge * 2 + 0.11, 0.142, 0.19], [0, eave + rise, 0], 'paint', 0xa4583f);
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    k.beam([a * s, eave, b * t], [ridge * s, eave + rise - 0.03, 0], 0.139, 0.119, 'paint', 0xa4583f);
  }
  // Raised rolls of the interlocking pantiles.
  if (near) for (let side = 0; side < 4; side++) {
    const s = side < 2 ? 1 : -1, end = side % 2, half = end ? b : a;
    for (let i = 0.13; i < half - 0.08; i += 0.237) for (const t of [-1, 1]) {
      const run = Math.min(b - 0.03, half - i);
      const at = (r: number): V3 => end ? [s * (a - r), eave + rise * r / b, t * i] : [t * i, eave + rise * r / b, s * (b - r)];
      k.beam(at(0), at(run), 0.068, 0.048, 'paint', colors[Math.floor(random() * colors.length)]);
    }
  }
}

// The central doors and the sliders behind the cardio machines are stacked open.
function facade(k: Kit, detail: Detail) {
  const near = detail === 2, random = rng(621);
  k.box([12.36, 3.4, 0.19], [0, 1.974, -4], 'plaster', plaster);
  k.box([12.31, 0.32, 0.21], [0, 3.538, 4], 'wood', timber);
  for (const s of [-1, 1]) {
    k.box([0.18, 3.39, 7.825], [6.06 * s, 1.968, 0], 'plaster', plaster);
    k.box([1.12, 3.38, 0.24], [5.61 * s, 1.971, 4], 'plaster', plaster);
    k.box([1.88, 2.48, 0.059], [s * 4.08, 1.52, 3.992], 'glass', glass);
    k.box([5.03, 0.59, 0.061], [s * 2.53, 3.085, 3.998], 'glass', 0x335458);
    if (!detail) {
      for (const x of [1.183, 5.607]) k.box([0.185, 3.397, 0.191], [s * x, 1.976, 4.575], 'wood', timber);
      k.box([0.073, 1.63, 6.52], [s * 6.176, 1.994, 0], 'glass', glass);
      const x = s * 3.402;
      k.face([[x + 1.93, 1.735, -4.12], [x - 1.93, 1.735, -4.12], [x - 1.93, 2.815, -4.12], [x + 1.93, 2.815, -4.12]], 'glass', glass);
      continue;
    }
    for (const y of [0.338, 2.765, 3.36]) k.box([5.12, 0.104, 0.138], [s * 2.568, y, 4.02], 'wood', trim);
    for (const x of [1.09, 3.15, 4.08, 5.06]) k.box([0.093, 3.15, 0.129], [s * x, 1.854, 4.029], 'wood', trim);
    k.box([1.04, 2.38, 0.045], [s * 4.49, 1.543, 4.121], 'glass', 0x19393e);
    for (const x of [3.98, 4.98]) k.box([0.063, 2.42, 0.081], [s * x, 1.55, 4.125], 'metal', trim);
    k.box([0.043, 0.53, 0.052], [s * 4.067, 1.467, 4.22], 'metal', iron);
    // Narrow louvred light above the solid return panel.
    k.box([0.83, 0.63, 0.08], [5.6 * s, 2.95, 4.148], 'wood', trim);
    if (near) {
      for (let i = 0; i < 7; i++) k.box([0.783, 0.042, 0.096], [s * 5.6, 2.706 + i * 0.082, 4.197], 'wood', 0x81533b);
      for (let i = 0; i < 9; i++) k.box([0.115, 2.29, 0.054], [s * (5.128 + i * 0.121), 1.433, 4.133],
        'wood', random() < 0.5 ? 0x825138 : 0x754834);
      for (const y of [1.24, 1.7]) k.box([0.039, 0.037, 0.082], [s * 4.067, y, 4.188], 'metal', iron);
    }
    // High side windows with deep dark casings and projecting drip sills.
    for (const z of [-2.35, 0, 2.35]) {
      k.box([0.092, 1.67, 1.875], [s * 6.18, 1.994, z], 'wood', trim);
      k.box([0.032, 1.51, 1.7], [s * 6.23, 2, z], 'glass', glass);
      if (near) {
        for (const dz of [-0.9, 0, 0.9]) k.box([0.135, 1.62, 0.067], [s * 6.229, 2, z + dz], 'wood', timber);
        for (const y of [1.179, 2.808]) k.box([0.236, 0.087, 2.015], [s * 6.237, y, z], 'wood', 0x744b33);
      }
    }
    for (const z of [-4.04, 4.04]) k.box([0.236, 3.409, 0.261], [s * 6.114, 1.98, z], 'wood', timber);
    for (const x of [1.183, 5.607]) {
      k.box([0.185, 3.397, 0.191], [s * x, 1.976, 4.575], 'wood', timber);
      if (near) {
        k.box([0.274, 0.345, 0.27], [s * x, 0.447, 4.575], 'stone', 0xb6a587);
        for (const t of [-1, 1]) k.beam([s * x, 2.941, 4.575], [s * x + t * 0.676, 3.579, 4.575], t < 0 ? 0.089 : 0.094, 0.121, 'wood', timber);
      }
    }
    k.box([0.168, 0.314, 0.127], [s * 5.61, 2.052, 4.219], 'metal', trim);
    k.box([0.137, 0.206, 0.078], [s * 5.61, 2.045, 4.27], 'lamp', 0xffd091);
    k.box([3.86, 1.08, 0.094], [s * 3.402, 2.275, -4.12], 'wood', timber);
    k.box([3.68, 0.915, 0.036], [s * 3.402, 2.275, -4.172], 'glass', glass);
    if (near) for (let i = 0; i < 6; i++) {
      k.box([0.065, 1.02, 0.105], [s * (1.86 + 0.61 * i), 2.275, -4.18], 'wood', timber);
    }
  }
  if (!detail) return;
  k.box([13.38, 0.184, 0.184], [0, 3.562, 4.574], 'wood', timber);
  k.box([1.48, 2.385, 0.114], [0, 1.464, -4.124], 'wood', timber);
  if (near) {
    for (let i = -5; i <= 5; i++) k.box([0.103, 2.176, 0.049], [i * 0.116, 1.461, -4.199], 'wood', i % 2 ? 0x76503a : 0x714931);
    k.box([0.165, 0.036, 0.081], [0.477, 1.348, -4.24], 'metal', iron);
    for (const s of [-1, 1]) {
      for (let i = -10; i <= 10; i++) k.box([0.091, 0.137, 1.156], [i * 0.637, 3.62, s * 4.388], 'wood', timber);
      for (let i = -6; i <= 6; i++) k.box([1.08, 0.136, 0.094], [s * 6.41, 3.621, i * 0.628], 'wood', timber);
      for (let i = -4; i <= 4; i++) k.box([0.095, 0.843, 0.142], [s * 6.156, 0.686, i * 0.857], 'wood', 0x795339);
      k.box([0.134, 0.113, 7.91], [s * 6.166, 1.102, 0], 'wood', timber);
    }
  }
}

function cardio(k: Kit, s: number, near: boolean) {
  const x = 2.36 * s;
  k.box([0.91, 0.183, 1.97], [x, 0.426, 2.521], 'metal', iron);
  k.box([0.685, 0.069, 1.72], [x, 0.515, 2.44], 'fabric', rubber);
  k.box([0.82, 0.176, 0.38], [x, 0.563, 3.35], 'metal', rubber);
  for (const t of [-1, 1]) {
    const u = x + 0.389 * t;
    k.beam([u, 0.499, 3.32], [u, 1.495, 3.067], 0.064, 0.102, 'metal', iron);
    k.beam([u, 1.415, 3.12], [u, 1.35, 2.506], 0.07, 0.065, 'fabric', rubber);
    if (near) for (const z of [1.682, 3.36]) k.box([0.087, 0.102, 0.16], [u, 0.321, z], 'metal', rubber);
  }
  k.box([0.882, 0.09, 0.124], [x, 1.456, 3.062], 'metal', rubber);
  k.beam([x, 1.395, 2.98], [x, 1.696, 3.134], 0.467, 0.121, 'metal', rubber);
  if (near) {
    k.beam([x, 1.487, 2.952], [x, 1.676, 3.049], 0.353, 0.033, 'glass', glass);
    k.box([0.045, 0.035, 0.036], [x, 1.482, 2.959], 'paint', 0xbe352c);
  }

  // Stationary bike, flywheel, crank, saddle and drop bars.
  const u = s * 1.469;
  for (const z of [1.34, 2.41]) k.box([0.548, 0.083, 0.119], [u, 0.328, z], 'metal', rubber);
  k.box([0.095, 0.093, 1.17], [u, 0.39, 1.875], 'metal', iron);
  k.add(new THREE.CylinderGeometry(0.235, 0.235, 0.091, near ? 20 : 8).rotateZ(Math.PI / 2).translate(u, 0.632, 2.247), 'metal', rubber);
  k.beam([u, 0.397, 1.357], [u, 1.094, 2.295], 0.084, 0.098, 'paint', 0xb34628);
  k.beam([u, 0.575, 2.257], [u, 1.276, 2.403], 0.071, 0.067, 'metal', iron);
  k.beam([u, 0.524, 1.91], [u, 1.155, 1.557], 0.069, 0.063, 'metal', iron);
  k.box([0.227, 0.084, 0.318], [u, 1.181, 1.576], 'fabric', rubber);
  k.box([0.52, 0.039, 0.052], [u, 1.259, 2.394], 'metal', rubber);
  if (!near) return;
  for (const t of [-1, 1]) {
    k.beam([u + t * 0.231, 1.256, 2.404], [u + t * 0.23, 1.362, 2.163], 0.041, 0.039, 'fabric', rubber);
    k.beam([u + 0.073 * t, 0.64, 1.88], [u + 0.073 * t, 0.64 + t * 0.15, 1.84], 0.034, 0.031, 'metal', iron);
    k.box([0.144, 0.035, 0.085], [u + 0.134 * t, 0.64 + t * 0.15, 1.84], 'metal', rubber);
  }
}

export function build(detail: Detail) {
  const k = new Kit();
  k.box([12.71, 0.28, 8.91], [0, 0.14, 0.185], 'stone', 0xb5a589);
  k.box([3.42, 0.134, 0.38], [0, 0.073, 4.81], 'stone', 0xd4c6ae);
  facade(k, detail);
  roof(k, detail);
  if (detail) {
    for (const s of [-1, 1]) cardio(k, s, detail === 2);
    k.box([11.89, 0.022, 6.64], [0, 0.285, -0.29], 'fabric', 0x52504c);
    // Framed strip of glazing behind the free weights.
    k.box([7.14, 1.735, 0.073], [0, 1.885, -3.897], 'wood', trim);
    for (let j = -2; j <= 2; j++) {
      k.box([1.348, 1.59, 0.043], [j * 1.404, 1.885, -3.852], 'glass', 0x305258);
    }
    if (detail === 1) {
      k.box([2.58, 0.921, 0.245], [0, 0.864, -1.894], 'metal', rubber);
    }
    if (detail === 2) {
      // Weight rack visible through the doorway.
      for (const x of [-1.26, 1.26]) k.beam([x, 0.31, -1.73], [x, 1.36, -2.088], 0.061, 0.072, 'metal', iron);
      for (let i = 0; i < 3; i++) {
        const y = 0.594 + i * 0.343, z = -1.828 - i * 0.112;
        k.box([2.64, 0.047, 0.278], [0, y, z], 'metal', iron);
        for (let j = -3; j <= 3; j++) {
          const x = j * 0.358, r = 0.101 - i * 0.016;
          k.box([0.258, 0.034, 0.032], [x, y + r + 0.023, z], 'metal', iron);
          for (const t of [-1, 1]) k.add(new THREE.CylinderGeometry(r, r, 0.074, 8)
            .rotateZ(Math.PI / 2).translate(x + 0.116 * t, y + r + 0.022, z), 'metal', rubber);
        }
      }
      for (const x of [-3, 0, 3]) k.box([0.31, 0.043, 1.393], [x, 3.654, 1.336], 'lamp', 0xffefd7);
    }
  }
  return k.merge();
}
