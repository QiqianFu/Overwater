import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [18, 34], height: 6.4, overwater: false };
// Green apron y = 0.03, blue playing surface y = 0.036. Gate centred on +z.

const frame = 0x195c49, white = 0xf2f2e8;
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

function fence(k: Kit, detail: Detail) {
  const near = detail === 2;
  const panel = (side: boolean, plane: number, a: number, b: number) => {
    const p = (t: number, y: number): V3 => side ? [plane, y, -t] : [t, y, plane];
    const bays = Math.ceil((b - a) / (near ? 2.94 : 4.35));
    if (!detail) return;
    for (let i = side ? 1 : 0; i <= bays - (side ? 1 : 0); i++) {
      const t = a + i * (b - a) / bays;
      if (near) {
        k.cylinder(0.043, 0.042, 3.18, p(t, 0), 'metal', frame, 6);
        k.cylinder(0.055, 0.035, 0.05, p(t, 3.155), 'metal', 0x397957, 6);
      } else k.box([0.083, 3.18, 0.083], p(t, 1.59), 'metal', frame);
    }
    for (const y of near ? [0.12, 1.66, 3.14] : [3.14]) k.beam(p(a, y), p(b, y), 0.052, side ? 0.05 : 0.052, 'metal', frame);
    mesh(k, side, plane, a, b, 0.12, 3.14, near ? (side ? 0.221 : 0.135) : (side ? 1.18 : 0.64), near ? 0.01 : 0.028);
  };
  panel(false, -16.92, -8.56, 8.56);
  panel(false, 16.92, -8.56, -0.83);
  panel(false, 16.92, 0.83, 8.56);
  const random = rng(35);
  for (const s of [-1, 1]) {
    panel(true, s * 8.56, -16.92, 16.92);
    k.box([0.48, 2.22, 33.54], [s * 8.74, 1.16, 0], 'foliage', 0x415a22);
    if (detail) {
      const count = near ? 54 : 11;
      for (let i = 0; i < count; i++) {
        const z = (i + 0.5) * 33 / count - 16.5;
        const y = (i % 2 && near ? 1.32 : 2.03) + random() * 0.52;
        const color = y < 2 ? 0x446424 : [0x729039, 0x67832a, 0x79903b, 0x56742b][i % 4];
        k.add(new THREE.OctahedronGeometry(1, near ? 1 : 0).scale(0.36, y < 2 ? 1.16 : 0.62, near ? 0.79 : 1.7)
          .translate(s * (8.57 + random() * 0.07), y, z), 'foliage', color);
        if (near && random() < 0.23) k.add(new THREE.IcosahedronGeometry(0.082)
          .translate(s * 8.31, y + 0.073, z), 'foliage', 0xc23b68);
      }
    }
    // Pole-mounted, cantilevered lights.
    for (const z of [-10, 0, 10]) {
      const x = 8.34 * s;
      if (near) k.cylinder(0.089, 0.056, 6.27, [x, 0, z], 'metal', frame, 8);
      else k.box([0.126, 6.27, 0.126], [x, 3.135, z], 'metal', frame);
      k.box([0.72, 0.24, 0.62], [7.99 * s, 6.28, z], 'metal', 0x24685a);
      if (detail) k.box([0.52, 0.044, 0.51], [7.936 * s, 6.146, z], 'lamp', 0xffedcd);
      if (near) k.beam([x, 5.72, z], [s * 8.01, 6.24, z], 0.053, 0.053, 'metal', frame);
    }
    if (near) {
      k.box([0.1, 0.102, 0.2], [s * 0.83, 1.02, 16.88], 'metal', 0x47655b);
      k.beam([s * 0.83, 1.8, 16.92], [s * 1.95, 0.12, 16.92], 0.04, 0.04, 'metal', frame);
    }
  }
}

function net(k: Kit, detail: Detail) {
  const post = 6.399, near = detail === 2;
  const top = (x: number) => 0.036 + 0.914 + 0.156 * (x / post)**2;
  for (const x of [-post, post]) {
    k.box([0.085, 1.09, 0.085], [x, 0.58, 0], 'metal', frame);
    if (near) {
      k.cylinder(0.115, 0.093, 0.075, [x, 0.032, 0], 'metal', frame);
      k.cylinder(0.071, 0.049, 0.03, [x, 1.118, 0], 'metal', 0x889792);
    }
  }
  const parts = [1, 2, 8][detail];
  for (let i = 0; i < parts; i++) {
    const a = (2 * i / parts - 1) * post, b = (2 * (i + 1) / parts - 1) * post;
    k.beam([a, top(a) - 0.029, 0], [b, top(b) - 0.029, 0], i % 2 ? 0.028 : 0.026, 0.058, 'fabric', white);
    if (!detail) continue;
    // Black mesh follows the drop in the tape, with a straight weighted hem.
    const rows = near ? 18 : 5;
    for (let j = 0; j < rows; j++) {
      const y = (x: number) => 0.067 + (top(x) - 0.12) * j / rows;
      for (const s of [-1, 1]) {
        const z = s * 0.002, h = s * (near ? 0.003 : 0.014);
        k.face([[a, y(a) - h, z], [b, y(b) - h, z], [b, y(b) + h, z], [a, y(a) + h, z]], 'fabric', 0x202b2c);
      }
    }
  }
  if (!detail) return;
  const n = near ? 242 : 48;
  for (let i = 1; i < n; i++) for (const s of [-1, 1]) {
    const x = (2 * i / n - 1) * post, y = top(x) - 0.046, z = s * 0.007, w = s * (near ? 0.003 : 0.01);
    k.face([[x - w, 0.064, z], [x + w, 0.064, z], [x + w, y, z], [x - w, y, z]], 'fabric', 0x1b2728);
  }
  k.box([0.049, 0.91, 0.036], [0, 0.497, 0], 'fabric', white);
}

export function build(detail: Detail) {
  const k = new Kit();
  k.box([18, 0.029, 34], [0, 0.0155, 0], 'paint', 0x65795c);
  // Doubles width 10.97, singles 8.23, baseline to baseline 23.77.
  const line = (x: number, z: number, w: number, d: number, y = 0.047, color = white) =>
    k.face([[x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]], 'paint', color);
  line(0, 0, 10.97, 23.77, 0.036, 0x3684bc);
  for (const s of [-1, 1]) {
    line(0, s * 11.845, 10.97, 0.08);
    for (const x of [5.46, 4.09]) line(x * s, 0, 0.05, 23.61);
    line(0, s * 6.375, 8.13, 0.05);
    line(0, s * 11.755, 0.05, 0.1);
    if (detail) {
      const z = s * 1.92;
      k.box([0.69, 0.39, 0.86], [7.6, 0.22, z], 'fabric', 0x383b39);
      k.box([0.705, 0.092, 0.87], [7.6, 0.45, z], 'fabric', 0xd3d1bc);
      k.box([0.116, 0.53, 0.85], [7.906, 0.639, z], 'fabric', 0x505553);
    }
  }
  line(0, 0, 0.05, 12.7);
  net(k, detail);
  fence(k, detail);
  if (detail === 2) for (const [x, z] of [[7.13, 1.78], [7.02, 1.94], [-6.47, -10.3]]) {
    k.add(new THREE.IcosahedronGeometry(0.034, 1).translate(x, 0.064, z), 'fabric', 0xcfdb33);
  }
  return k.merge();
}
