import { MathUtils } from 'three/webgpu';
import { BONE } from './rig';
import { HAIR, SKIN, fixed, type Ink, type Pt, type Sculpt } from './sculpt';

const { abs, cos, exp, PI, sin } = Math;
const { lerp, smoothstep } = MathUtils;
const bell = (x: number, scale: number) => exp(-((x / scale) ** 2));

// Height, half-width, front and back, bridge projection and width (mm from eye level).
// Different mandibular arcs, malar widths, nasal profiles and forehead slopes.
const woman = [
  [-100, 1, 61, 58], [-97, 21, 78, 30], [-91, 33, 84, 7], [-84, 42, 85, -17], [-74, 51, 84, -39],
  [-67, 55, 87, -50], [-60, 58, 89, -60], [-50, 62, 90, -72], [-42, 65, 91, -78, 2, 7],
  [-38, 66, 91, -81, 11, 9], [-34, 67, 92, -83, 17, 10], [-29, 69, 92, -85, 18, 10], [-22, 71, 92, -88, 15, 9],
  [-14, 72, 92, -91, 12, 8], [-7, 72, 92, -93, 9, 8], [0, 72, 93, -95, 6, 9], [8, 72, 94, -97, 4, 10],
  [16, 72, 95, -100, 2, 11], [26, 74, 95, -102], [38, 75, 94, -103], [53, 75, 90, -101], [76, 68, 77, -93],
];
const man = [
  [-109, 1, 60, 58], [-105, 29, 82, 28], [-97, 45, 89, -5], [-86, 56, 88, -24], [-77, 59, 86, -41],
  [-69, 62, 89, -51], [-61, 64, 90, -61], [-52, 65, 91, -72], [-44, 67, 92, -78, 5, 6],
  [-41, 67, 92, -80, 14, 9], [-37, 68, 92, -82, 20, 11], [-32, 69, 92, -84, 22, 11], [-24, 71, 92, -87, 20, 10],
  [-15, 72, 92, -91, 17, 9], [-8, 72, 92, -93, 13, 9], [0, 72, 92, -95, 9, 10], [8, 72, 93, -97, 6, 11],
  [16, 73, 96, -100, 3, 12], [26, 74, 95, -102], [38, 75, 94, -103], [53, 75, 90, -101], [76, 68, 77, -93],
];

export function face(S: Sculpt, female: boolean, place: (x: number, y: number, z: number) => [number, number, number]) {
  const originZ = place(0, 0, 0)[2];
  const rows = female ? woman : man, first = S.count, angles = [0, 5, 9, 13, 17, 22, 27, 33, 40, 49, 61, 78, 100, 125, 152], n = angles.length * 2;
  const mouth = female ? -60 : -64, nose = female ? -37 : -40;
  S.cheeks = [first, n, rows.length];
  S.ink = SKIN; S.bones = [BONE.head, BONE.head, 1];
  function point(x: number, y: number, z: number, shade = 1, ink = SKIN): Pt {
    const [px, py, pz] = place(x, y, z);
    const u = abs(x), front = smoothstep(z, 42, 80);
    const lift = bell(y - mouth, 15) * bell(u - 26, 14) * front;
    const cheek = bell(y + 23, 19) * bell(u - 40, 18) * front;
    // Keep surface details and the skin below them on one expression field.
    return {x: px, y: py, z: pz, shade, ink, tailor: [Math.sign(x) * lift * 2.5, 6 * lift + 2 * cheek, 1.6 * cheek - lift, front * bell(y - nose, 18) * bell(u, 14)]};
  }
  const flush = (k: number): Ink => ({...SKIN, a: 1 - k * 0.18, k: [k * 0.045, k * 0.005, k * 0.004]});
  S.grid(n, rows.length - 1, (i, j) => {
    const a = (i === n / 2 ? 180 : i<n / 2 ? angles[i]: -angles[n - i]) * PI / 180;
    const [y, w, f, b, bridge = 0, width = 1] = rows[j], c = cos(a), crown = 1 - 0.12 * smoothstep(y, 50, 76);
    const x = w * sin(a) * crown, u = abs(x), mid = (f + b) / 2;
    let z = mid + (f - mid) * c * crown;
    if (c <= 0) return point(x, y, z, 0.83);
    const socket = bell(u - 32, 20) * bell(y, 12), cheek = bell(u - 43, 22) * bell(y + 23, 22);
    const wing = bell(u - (female ? 12 : 14), 5.4) * bell(y - nose - 4, 6.4), lip = bell(u, 31) * bell(y - mouth, 17);
    const brow = bell(u - 31, 23) * bell(y - 16, 9);
    z += (bridge * bell(u, width) + (female ? 8 : 10) * wing - (female ? 4.8 : 6) * socket + (female ? 8 : 7) * cheek +
      (female ? 1.6 : 3.6) * brow + 3.7 * lip + bell(u - 5, 3) * bell(y - nose + 9, 6)) * smoothstep(c, 0, 0.48);
    const blush = cheek * 0.85 + wing * 0.46 + 0.38 * bell(u, 13) * bell(y - nose - 6, 10);
    const ink = flush(blush);
    if (!female) {
      const beard = 0.31 * smoothstep(-y, 59 - 0.38 * u, 89 - 0.32 * u) * (1 - lip * 0.8);
      ink.a -= beard; ink.b = beard;
    }
    return point(x, y, z, 1 - 0.21 * socket - 0.14 * bell(y - nose - 1, 4) * bell(u, 17) - 0.16 * smoothstep(y, 28, 54)
      -0.13 * bell(y - mouth + 10, 4) * bell(u, 17) + 0.018 * sin(i * 18 + j * 53), ink);
  }, true);
  // Find the two neighbouring meridians at this height, then interpolate
  // along the diagonal used by the mesh. Small features sit on the cheek.
  function depth(x: number, y: number) {
    const row = rows.findIndex(r => r[0] >= y) - 1, t = (y - rows[row][0]) / (rows[row + 1][0] - rows[row][0]);
    const p = S.pos, stride = n * 3, u = abs(x);
    let k = (first + n * row) * 3;
    while (lerp(p[k + 3], p[k + 3 + stride], t)<u) k += 3;
    const left = u<lerp(p[k + 3], p[k + stride], t), a = left ? k: k + stride, b = left ? k: k + 3;
    return -originZ + lerp(p[b + 2], p[b + stride + 2], t) + (u - lerp(p[b], p[b + stride], t)) * (p[a + 5] - p[a + 2]) / (p[a + 3] - p[a]);
  }
  const lip: Ink = {...SKIN, a: female ? 0.54 : 0.68, k: female ? [0.103, 0.013, 0.019]: [0.061, 0.012, 0.011]};
  S.grid(14, 8, (i, j) => {
    const t = i / 7 - 1, u = abs(t), x = t * (female ? 25.5 : 27), taper = 1.01 - t * t;
    const seam = mouth + 0.53 * t + 1.75 * t * t - 0.68 * bell(u - 0.32, 0.2);
    const y = seam + [-9, -6.4, -3.8, -1, 0, 1, 3.6, 5.2 + 2 * bell(u - 0.25, 0.17), 9][j] * taper * (female ? 1 : 0.86);
    const z = depth(x, y) + 0.31 + [-0.6, 1.3, 3, 2, 1.6, 2.5, 3.6, 1.6, -0.6][j] * taper;
    const p = point(x, y, z, [0.98, 0.96, 1.13, 0.82, 0.2, 0.6, 0.8, 0.95, 1][j] * (1 - 0.3 * u ** 6), j === 0||j === 8 ? SKIN: lip);
    // Extension of the lower lip when calling. The dark seam opens with it.
    p.cut = [0,.003,.008,.011,.01,0,0,0,0][j]*taper;
    return p;
  });
  for (const s of [-1, 1]) {
    S.grid(7, 2, (i, j) => {
      const a = i * 2 * PI / 7, r = [0.01, 0.62, 1][j], x = (female ? 9 : 10.5) + 4 * r * cos(a), y = nose + 1.1 * r * sin(a) + 0.13 * (x - 10);
      return point(s * x, y, depth(x, y) + 0.98, [0.06, 0.17, 0.55][j]);
    }, true);
    S.grid(12, 6, (i, j) => {
      const a = i * PI / 6, r = [0.08, 0.41, 0.59, 0.78, 0.93, 1, 0.24][j], h = r * sin(a), d = r * cos(a) * (1 + 0.2 * h);
      const x = [73, 77, 79, 82, 83, 79, 64][j] + 3 * h - 5 * d - (female ? 2 : 0);
      return point(s * x, -12 + (female ? 25 : 28) * h, 1 + 16 * d - 6 * h, [0.49, 0.72, 0.62, 0.94, 1.05, 0.9, 0.65][j], flush(0.64));
    }, true);
    const white = fixed(0xcab8a6), lash = {...HAIR, a: 0.045, b: 0.78};
    const cornea = (x: number, y: number) => 85 - 0.43 * x - 0.032 * x * x - 0.033 * y * y;
    S.grid(12, 11, (i, j) => {
      const t = i / 6 - 1, x = t * (female ? 16.4 : 15), arch = (1.005 - t * t) ** 0.83;
      const y = (female ? 1.6 : 1) * t - 0.26 + [-12, -7, -4.1, -3.35, -3.1, 0, 4.5, 4.7, 6.1, 8.1, 10.2, 15][j] * arch;
      const dy = [0, 0.36, 1, 1.3, 0, 0, 0, -6.9, -6.9, -4.8, -3, 0][j] * arch;
      const rim = cornea(x, y) + [0, 0.45, 1.18, 1.12, 0, 0, 0, 1.14, female ? 2.6 : 1.6, 2.1, 1, 0][j] * arch;
      const z = lerp(depth(32 + x, y) - 0.32, rim, [0, 0.44, 1, 1, 1, 1, 1, 1, 1, 1, 0.74, 0][j]);
      const eye = j >= 4&&j <= 6;
      const p = point(s * (32 + x), y, z, [1, 0.94, 1, 0.76, 0.68, 0.97, 0.54, 0.75, 0.72, 0.94, 0.62, 1][j] * (0.72 + 0.28 * arch),
        eye ? white: j === 7||j === 8&&female ? lash: SKIN);
      p.lid = [dy, eye ? -8 : cornea(x, y + dy) - cornea(x, y)];
      return p;
    });
    const iris = s<0 ? BONE.irisR: BONE.irisL;
    for (const glint of [false, true]) {
      const count = glint ? 5 : 12;
      S.grid(count, glint ? 1 : 4, (i, j) => {
        const a = i * 2 * PI / count, r = glint ? [0.08, 1][j]: [0.05, 2.9, 3.5, 5.35, 6.2][j];
        const x = r * cos(a) + (glint ? s * 1.7 : 0), y = r * sin(a) + (glint ? 2.4 : 0.82);
        const ink = glint ? fixed(0xfff9dd, 1.5): fixed([0x090606, 0x120e0b, 0x61402e, 0x472c1a, 0x211811][j]);
        const p = point(s * (32 + x), y, cornea(x, y) + (glint ? 1 : 0.48), 1, ink);
        p.w = [iris, iris, 1]; p.lid = [0, -7]; return p;
      }, true);
    }
    if (female) {
      // The lash tapers into the corner, following the moving lid margin.
      S.grid(7, 1, (i, j) => {
        const t = i / 7, x = 16.4 * t, arch = (1.005 - t * t) ** 0.83, y = 1.6 * t - 0.26 + 4.7 * arch;
        const dy = -6.9 * arch;
        const p = point(s * (32 + x + j * 2.4 * t), y + j * (1.15 + t), cornea(x, y) + (j ? 3.6 : 1.14) * arch, 0.9, lash);
        p.lid = [dy, cornea(x, y + dy) - cornea(x, y)];
        return p;
      });
    }
    S.grid(10, 2, (i, j) => {
      const t = i * 0.1, x = 13 + 41 * t, arch = sin(t * PI);
      const y = (female ? 16 : 13) + (female ? 6 : 4.7) * arch - 2 * t + (j - 1) * (0.2 + (female ? 2.1 : 3.05) * sin(t ** 0.64 * PI));
      return point(s * x, y, depth(x, y) + (j === 1 ? 1.48 : 0.68), 1, {...HAIR, a: j === 1 ? 0.036 : 0.19, b: 1.35});
    });
  }
}
