import * as THREE from 'three/webgpu';
import { MAT, type Detail, type V3 } from '../../assets/kit';
import { rng } from '../../spike/geometry';

const { sin, cos, PI, abs, sqrt, exp } = Math;
const { lerp, smoothstep } = THREE.MathUtils;
const V = THREE.Vector3, M = THREE.Matrix4, C = THREE.Color;
type Colour = THREE.Color;
type Vec = THREE.Vector3;
const tone = (c: Colour, light: number) => c.clone().multiplyScalar(light);
const bell = (x: number, width: number) => exp(-((x / width) ** 2));
const sides = [-1, 1] as const;

export interface Person {
  skin: number;
  hair: number;
  /** Shoulder, torso and upper arm girth multiplier, typically 0.9 to 1.12. */
  build: number;
  outfit: { shirt: number; trim: number; trousers: number; sandals: number };
  cap: number | null;
  pose: 'standing' | 'seated';
}

export interface Pose {
  /** Radians, positive yaw towards +x and positive pitch down. */
  yaw?: number;
  pitch?: number;
  gaze?: number;
  blink?: number;
  breath?: number;
  /** Grip frames in model metres, in order -x, +x.
   * Local y runs along the handle towards the thumb, z through the palm to the far side. */
  grips?: THREE.Matrix4[];
}

// Sculpt in millimetres. Each patch shares normals internally, including across
// its seam. Only expand the indices when writing the island's four attributes.
type Point = [number, number, number, Colour?, number?, number?];
type Ring = [number, number, number, number, number?]; // height, radii, forward, shade
class Surface {
  xyz: number[] = [];
  rgb: number[] = [];
  index: number[] = [];
  close: number[] = [];
  bones: THREE.Matrix4[] = [];
  bone = new M();
  irises: THREE.Matrix4[] = [];

  grid(n: number, rows: number, colour: Colour, sample: (i: number, j: number) => Point, wrap = false, flip = false) {
    const first = this.bones.length, stride = wrap ? n : n + 1;
    for (let j = 0; j <= rows; j++) for (let i = 0; i < stride; i++) {
      const [x, y, z, c = colour, dy = 0, dz = 0] = sample(i, j);
      this.xyz.push(x, y, z);
      this.rgb.push(c.r, c.g, c.b);
      this.close.push(dy, dz);
      this.bones.push(this.bone);
      if (j && i < n) {
        const a = first + (j - 1) * stride + i, b = i + 1 === stride ? a - i : a + 1;
        if (flip) this.index.push(a, a + stride, b, b, a + stride, b + stride);
        else this.index.push(a, b, a + stride, b, b + stride, a + stride);
      }
    }
  }

  loft(n: number, rings: Ring[], colour: Colour, x = 0) {
    this.grid(n, rings.length - 1, colour, (i, j) => {
      const [y, w, d, z, light = 1] = rings[j], a = i * 2 * PI / n;
      return [x + w * sin(a), y, z + d * cos(a), tone(colour, light)];
    }, true);
  }

  // Sections perpendicular to a centreline, using the projected across axis.
  tube(n: number, path: [Vec, number, number, number?][], colour: Colour, across = new V(1, 0, 0)) {
    const rings = path.map(([p, w, d, light = 1], j) => {
      const dir = path[Math.min(path.length - 1, j + 1)][0].clone().sub(path[Math.max(j - 1, 0)][0]).normalize();
      const u = across.clone().projectOnPlane(dir).normalize(), v = u.clone().cross(dir);
      return { p, u: u.multiplyScalar(w), v: v.multiplyScalar(d), c: tone(colour, light) };
    });
    this.grid(n, path.length - 1, colour, (i, j) => {
      const { p, u, v, c } = rings[j], a = i * 2 * PI / n;
      const q = p.clone().addScaledVector(u, sin(a)).addScaledVector(v, cos(a));
      return [q.x, q.y, q.z, c];
    }, true);
  }
}

// Skull sections from the underside of the chin to the crown. Front and
// occipital depths are independent. Last two columns lift and widen the nose.
const skull = [
  [-110, 0.1, 59, 58], [-107, 25, 81, 30], [-102, 39, 87, 12], [-94, 49, 89, -9],
  [-85, 57, 87, -26], [-78, 60, 86, -39], [-70, 62, 89, -50], [-63, 63.6, 90, -60],
  [-55, 65, 91, -69], [-49, 66, 92, -74], [-44, 66.7, 92, -78, 5, 6],
  [-41, 67.2, 92, -80, 14, 9], [-37, 67.9, 92, -82, 20, 11], [-32, 68.9, 92, -84, 22, 11],
  [-27, 70, 92, -86, 21, 10], [-22, 71, 92, -88, 19, 10], [-15, 72, 92, -91, 17, 9],
  [-8, 72, 92, -93, 13, 9], [0, 72, 92, -95, 9, 10], [7, 72, 93, -97, 6, 11],
  [13, 72, 95, -99, 4, 12], [19, 73, 96, -101, 2, 13], [26, 74, 95, -102],
  [36, 75, 94, -103], [49, 75, 91, -103], [63, 74, 86, -99], [80, 69, 74, -92],
];

function face(g: Surface, skin: Colour, hair: Colour, detail: Detail) {
  const near = detail === 2;
  // Cluster meridians round the bridge, eyes and lips, widening at the back.
  const angles = near ? [0, 3, 6, 9, 12, 15, 19, 23, 27, 32, 37, 43, 50, 59, 69, 80, 94, 111, 132, 156]
    : detail ? [0, 10, 28, 47, 70, 98, 137] : [0, 60, 120];
  // The crown is covered by the hair shell. Stop inside it to avoid a
  // second, nearly coincident silhouette through the short hair.
  const rows = near ? skull : (detail ? [1, 4, 7, 11, 13, 17, 20, 24, 26] : [2, 14, 24]).map(i => skull[i]);
  const n = angles.length * 2;
  const mottling = rng(915);
  const start = g.xyz.length;
  g.grid(n, rows.length - 1, skin, (i, j) => {
    const a = (i === n / 2 ? 180 : i < n / 2 ? angles[i] : -angles[n - i]) * PI / 180;
    const [y, w, front, back, bridge = 0, width = 1] = rows[j];
    const crown = detail ? 1 - 0.12 * smoothstep(y, 50, 80) : 1;
    const x = w * sin(a) * crown, u = abs(x), c = cos(a), mid = (front + back) / 2;
    let z = mid + (front - mid) * c * crown;
    if (c <= 0) return [x, y, z, tone(skin, 0.78)];
    const socket = bell(u - 32, 20) * bell(y - 1, 12);
    const cheek = bell(u - 43, 21) * bell(y + 24, 22);
    const wing = bell(u - 14, 5.8) * bell(y + 36, 6.8);
    const muzzle = bell(u, 31) * bell(y + 62, 18);
    const crease = bell(u - 19 + (y + 41) * 0.47, 4) * bell(y + 51, 13);
    z += (bridge * bell(u, width) + 12 * wing - 6 * socket + 9 * cheek
      + 4 * bell(u - 30, 22) * bell(y - 16, 8) + 3.7 * muzzle - 2.1 * crease
      + 1.1 * bell(u - 5, 2.8) * bell(y + 50, 6)) * smoothstep(c, 0, 0.45);
    const beard = smoothstep(-y, 59 - 0.38 * u, 88 - 0.32 * u) * (1 - muzzle * 0.78);
    const stubble = beard + 0.62 * bell(y + 54 + u * 0.18, 6) * bell(u - 13, 14);
    const tint = skin.clone().lerp(new C(0xc25e45), 0.14 * cheek + 0.1 * wing).lerp(hair, stubble * 0.43);
    return [x, y, z, tint.multiplyScalar(1 - 0.26 * socket - 0.1 * crease - 0.28 * bell(y + 43, 4) * bell(u, 18)
      + (0.05 + 0.085 * stubble) * (mottling() - 0.5) - 0.12 * smoothstep(y, 27, 55))];
  }, true);
  if (!detail) return;

  // Interpolate the triangulated cheek itself so small details follow it
  // even near a steep slope (outer eyebrow, nostrils and corners of the mouth).
  const depth = (x: number, y: number) => {
    const row = rows.findIndex(r => r[0] >= y) - 1;
    const u = abs(x), at = start + 3 * n * row;
    const t = (y - rows[row][0]) / (rows[row + 1][0] - rows[row][0]);
    const a = g.xyz, stride = n * 3;
    let k = at;
    while (k < at + 3 * Math.floor(n / 4) && lerp(a[k + 3], a[k + 3 + stride], t) < u) k += 3;
    // The diagonal runs from the top left to bottom right on the +x side.
    const lower = u < lerp(a[k + 3], a[k + stride], t);
    const i = lower ? k : k + stride, j = lower ? k : k + 3;
    const dx = u - lerp(a[j], a[j + stride], t);
    return lerp(a[j + 2], a[j + stride + 2], t) + dx * (a[i + 5] - a[i + 2]) / (a[i + 3] - a[i]);
  };

  if (!near) {
    for (const s of sides) {
      g.loft(7, [[-38, 2, 2, 5], [-16, 11, 15, 1], [14, 3, 4, -3]], skin, s * 73);
      for (const brow of [false, true]) g.grid(6, 2, hair, (i, j) => {
        const t = i / 6, x = brow ? 13 + t * 40 : 18 + 28 * t;
        const y = (brow ? 14 + sin(t * PI) * 5 : 0) + (j - 1) * (0.2 + 4 * sin(t * PI));
        return [s * x, y, depth(x, y) + 1.2, !brow && (i === 1 || i === 5) ? new C(0xbe9985) : hair];
      }, false, s < 0);
    }
    g.grid(8, 2, skin, (i, j) => {
      const t = (i - 4) / 4, y = -64 + 5 * t * t + (j - 1) * (6 - 5 * t * t);
      return [26 * t, y, depth(26 * t, y) + 1, tone(skin, j === 1 ? 0.25 : 0.85)];
    });
    return;
  }

  // Lip rolls share a slightly upturned line. Two peaks at the philtrum.
  const lip = skin.clone().lerp(new C(0x994544), 0.48);
  g.grid(20, 8, lip, (i, j) => {
    const t = (i - 10) / 10, u = abs(t), span = 1.012 - t * t;
    const seam = -64 + 0.65 * t + 5.1 * t * t - 0.8 * bell(u - 0.36, 0.25);
    const y = seam + [-10, -7, -4, -1.1, 0, 1.1, 4.4, 6.7 + 2 * bell(u - 0.26, 0.18), 10][j] * span;
    const z = depth(28 * t, y) + 0.23 + [-0.6, 1.5, 3.6, 2.4, 1.5, 2.8, 3.7, 1.6, -0.55][j] * span;
    const shade = [0.96, 0.89, 1.13, 0.8, 0.13, 0.54, 0.77, 0.91, 1][j];
    return [t * 28, y, z, tone(j === 0 || j === 8 ? skin : lip, shade * (1 - 0.44 * u ** 6))];
  });
  for (const s of sides) {
    // Nares curve into the lower surface of each ala.
    g.grid(8, 2, skin, (i, j) => {
      const a = i * PI / 4, r = [0.006, 0.7, 1][j], x = 10.6 + 4.45 * r * cos(a);
      const y = -40.35 + 1.18 * r * sin(a) + (x - 10.6) * 0.16;
      return [s * x, y, depth(x, y) + 0.6,
        tone(skin, [0.06, 0.16, 0.62][j])];
    }, true, s > 0);
    // Helix, recessed concha and lobe, tilted back towards the temple.
    g.grid(16, 8, skin, (i, j) => {
      const a = i * PI / 8, r = [0.06, 0.32, 0.48, 0.62, 0.76, 0.9, 1, 0.92, 0.2][j];
      const h = r * sin(a), d = r * cos(a) * (1 + 0.23 * h);
      const x = [74, 77, 81, 80, 83, 84, 80, 74, 66][j] + 3.5 * h - 6 * d + 3 * bell(h + 0.38, 0.19) * bell(d - 0.32, 0.25);
      return [s * x, -12 + 29 * h, 1 + d * 17 - h * 6, tone(skin, [0.3, 0.6, 0.94, 0.65, 0.95, 1.11, 0.95, 0.76, 0.62][j])];
    }, true, s < 0);
    g.irises.push(eye(g, skin, hair, s, depth));
  }
}

function eye(g: Surface, skin: Colour, hair: Colour, s: number, depth: (x: number, y: number) => number) {
  const white = new C(0xcfc1b1);
  // The aperture and both lid margins follow the same curved cornea.
  const cornea = (x: number, y: number) => 85 - 0.43 * x - 0.032 * x * x - 0.033 * y * y;
  g.grid(14, 12, skin, (i, j) => {
    const t = (i - 7) / 7, x = t * 15, arch = (1.009 - t * t) ** 0.85;
    const axis = 1.1 * t - 0.35;
    const y = axis + [-13, -8.7, -4.7, -3.5, -3.05, 0, 4.25, 4.4, 5.4, 7.8, 9.3, 11.3, 16][j] * arch;
    const dy = [0, 0.5, 1.1, 1.35, 0, 0, 0, -6.95, -6.95, -5, -4, -3, 0][j] * arch;
    const rim = cornea(x, y) + [0, 0.35, 1.05, 1.01, 0, 0, 0, 1, 1.6, 2.1, 1, 2, 0][j] * arch;
    const blend = [0, 0.18, 1, 1, 1, 1, 1, 1, 1, 1, 0.8, 0.47, 0][j];
    const z = lerp(depth(32 + x, y) - 0.3, rim, blend);
    const shade = [0.95, 0.94, 1.03, 0.73, 0.68, 0.92, 0.5, 0.1, 0.36, 0.91, 0.52, 0.81, 1][j];
    const base = j >= 4 && j <= 6 ? white : skin;
    return [s * (32 + x), y, z, tone(base, shade * (0.73 + 0.27 * arch)), dy,
      dy ? cornea(x, y + dy) - cornea(x, y) : j >= 4 && j <= 6 ? -7 : 0];
  }, false, s < 0);
  const head = g.bone;
  g.bone = new M();
  const iris = g.bone;
  for (const glint of [false, true]) {
    const n = glint ? 6 : 16;
    g.grid(n, glint ? 1 : 4, white, (i, j) => {
      const a = i * 2 * PI / n, r = glint ? [0.08, 0.92][j] : [0.1, 2.6, 3.2, 5.2, 6][j];
      const x = r * cos(a) + (glint ? s * 1.7 : 0), y = r * sin(a) + (glint ? 2.7 : 0.98);
      const c = glint ? new C(0xfffaf2) : new C([0x0c0808, 0x110b09, 0x553223, 0x46291a, 0x1e1511][j]);
      return [s * (32 + x), y, cornea(x, y) + (glint ? 0.99 : 0.45), c, 0, -6];
    }, true, s > 0);
  }
  g.bone = head;
  g.grid(12, 2, hair, (i, j) => {
    const t = i / 12, x = 12.5 + 44 * t, y = 15 + 5.7 * sin(t * PI) - 3.1 * t;
    const w = (0.11 + 0.89 * sin(t ** 0.62 * PI)) * (j - 1);
    return [s * x, y + w * 3.1, depth(x, y + w * 3.1) + (j === 1 ? 1.3 : 0.61),
      tone(hair, j === 1 ? 1.7 : 3.4)];
  }, false, s < 0);
  return iris;
}

function crown(g: Surface, p: Person, detail: Detail) {
  const near = detail === 2, hair = new C(p.hair);
  const n = near ? 32 : detail ? 12 : 6;
  if (detail || p.cap === null) {
    const rows = !detail ? 3 : p.cap !== null ? near ? 6 : 3 : 9;
    g.grid(n, rows, hair, (i, j) => {
      const a = i * 2 * PI / n, u = Math.min(a, 2 * PI - a), c = cos(a);
      const line = 54 - 13 * smoothstep(u, 0.2, 0.95) - 35 * smoothstep(u, 0.9, 1.25)
        - 20 * bell(u - 1.19, 0.18) + 10 * bell(u - 1.54, 0.26) - 66 * smoothstep(u, 1.65, 2.72);
      const fraction = j / rows;
      const y = p.cap !== null ? lerp(line, 63, near ? fraction ** 1.48 : fraction)
        : lerp(line, 128, sin(fraction * PI / 2) ** 2);
      const scale = sqrt(Math.max(0.000001, 1 - (Math.max(0, y - 40) / 88) ** 2));
      const r = scale * (1 + (p.cap === null ? 0.035 : 0) + 0.007 * cos(41 * a + 0.2 * y));
      const fade = j === 0 ? 4 : 1.65 + 0.83 * sin(7 * i + j * 13);
      const tuck = 1 - smoothstep(-y, -10, 85) * 0.44 - (j === 0 ? 0.09 : 0);
      return [78 * r * sin(a) * tuck, y, -6 + 101.5 * r * c * tuck, tone(hair, fade)];
    }, true);
  }
  if (p.cap === null) return;
  const teal = new C(p.cap);
  const dome = near ? [[33, 0.85], [32, 0.98], [34, 1.01], [40, 1], [60, 1.01], [83, 0.96], [105, 0.84], [123, 0.6], [134, 0.3], [137, 0.02]]
    : detail ? [[32, 1], [86, 0.97], [121, 0.65], [137, 0.03]] : [[32, 1], [117, 0.72], [136, 0.03]];
  const panels = near ? 24 : n;
  g.grid(panels, dome.length - 1, teal, (i, j) => {
    const a = i * PI * 2 / panels, [y, r] = dome[j], seam = near && i % 4 === 0;
    const k = seam ? r * 0.986 : r;
    return [83 * k * sin(a), y + 13 * cos(a) * r, -5 + 106 * k * cos(a),
      tone(teal, (j === 0 ? 0.62 : 1) * (seam ? 0.76 : 1))];
  }, true);
  // Curved peak with a dark underside and bound edge.
  const m = near ? 16 : detail ? 8 : 2;
  const cross = near ? [[0, -2], [0.7, -2], [1, -2], [1, 1], [0.95, 2], [0.9, 2], [0, 2]]
    : [[0, -2], [1, 0], [0, 2]];
  g.grid(m, cross.length - 1, teal, (i, j) => {
    const t = i * 2 / m - 1, [v, h] = cross[j], z = 47 + v * (38 + 84 * sqrt(1 - t * t));
    return [t * 76, 53 + h - 20 * t * t - 0.082 * (z - 55), z, tone(teal, h < 0 ? 0.52 : j === 4 ? 1.37 : 1)];
  });
  if (near) for (const s of sides) {
    g.grid(3, 1, teal, (i, j) => {
      const z = 47 + 38 * i / 3;
      return [s * 76, 31 + 4 * j - 0.082 * (z - 55), z];
    }, false, s > 0);
  }
  if (!near) return;
  g.loft(8, [[135, 7, 7, -5], [140, 6, 6, -5], [141, 0.1, 0.1, -5]], teal);
  // Adjustable tape following the cap band, and a small brass slide at the back.
  const slide = new C(0xb79560);
  g.grid(12, 3, teal, (i, j) => {
    const a = (i - 6) * 0.089, r = j === 0 || j === 3 ? 1.002 : 1.038;
    return [83 * r * sin(a), [20, 22, 33, 35][j] + 13 * (1 - cos(a)),
      -5 - 106 * r * cos(a), tone(teal, j === 0 || j === 3 ? 0.4 : 0.85)];
  }, false, true);
  g.grid(4, 3, slide, (i, j) => {
    const x = [9, 12, 18, 24, 27][i], y = [19, 22, 33, 36][j];
    return [x, y, -117 + 0.008 * x * x, i === 2 && j > 0 && j < 3 ? teal : slide];
  }, false, true);
}

function shirt(g: Surface, p: Person, detail: Detail) {
  const { build: b, outfit } = p, cloth = new C(outfit.shirt), trim = new C(outfit.trim);
  const near = detail === 2;
  const torso: Ring[] = [
    [42, 149, 109, -8, 0.61], [61, 158, 116, -10, 0.83], [77, 167, 124, -12],
    [90, 156, 116, -13, 0.79], [116, 166, 123, -19], [143, 159, 114, -24, 0.9],
    [213, 164, 116, -34], [295, 177, 119, -43], [358, 185, 123, -51],
    [398, 192, 115, -55], [439, 182, 97, -58], [465, 149, 82, -58],
    [484, 98, 69, -57, 0.89], [495, 55, 54, -55, 0.78],
  ];
  const sections = near ? torso : (detail ? [0, 2, 6, 8, 10, 12, 13] : [0, 9, 12]).map(i => torso[i]);
  const n = near ? 18 : detail ? 10 : 6;
  const start = g.xyz.length;
  g.grid(n, sections.length - 1, cloth, (i, j) => {
    const a = 2 * PI * i / n, c = cos(a), s = sin(a);
    const [h, w, d, z, shade = 1] = sections[j];
    const wave = sin(8 * a + h * 0.018) * 4.1 + sin(5 * a - h * 0.04) * 2.8;
    const fold = near ? wave * abs(s) : 0;
    return [(b * w + fold) * s, h + (h < 185 ? 17 * sin(2 * a + j * 0.4) + 7 * sin(5 * a) : 0),
      z + (d + fold) * Math.sign(c) * abs(c) ** 0.82, tone(cloth, shade * (1 + fold * 0.018))];
  }, true);
  const skin = new C(p.skin);
  g.loft(near ? 16 : detail ? 8 : 4, near
    ? [[454, 75, 66, -53, 0.62], [491, 62, 58, -52, 0.81], [524, 53, 53, -47, 0.91],
      [564, 49, 52, -38, 0.76], [615, 52, 56, -33, 0.7]]
    : [[467, 64, 58, -53], [612, 50, 53, -32]], skin);
  if (!detail) return;
  // A standing band and two turned-down leaves with piped edges.
  for (const s of sides) {
    const count = near ? 10 : 5;
    g.grid(count, 1, cloth, (i, j) => {
      const a = 0.23 * j + (PI - 0.23 * j) * i / count;
      return [s * (68 - j * 5) * sin(a), 463 + j * 47 - 8 * cos(a), -51 + (65 - j * 4) * cos(a)];
    }, false, s < 0);
    g.grid(count, 3, cloth, (i, j) => {
      const t = i / count, a = 0.23 + t * (PI - 0.23), point = (1 - t) ** 9;
      const r = [63, 75, 94, 94][j], fold = [0, 0.34, 0.93, 1][j];
      return [s * (r * sin(a) + 21 * point * fold),
        510 - 8 * cos(a) - fold * (48 + point * 46),
        -51 + (r - 2) * cos(a) + point * (3 + 20 * fold) - 12 * t * fold * cos(a),
        j === 3 ? trim : tone(cloth, 1.06 - 0.23 * fold)];
    }, false, s > 0);
  }
  if (!near) return;
  // Follow the actual back vertices at shoulder height, including the folds.
  const yoke = sections.findIndex(r => r[0] === 398);
  g.grid(6, 2, cloth, (i, j) => {
    const k = start + 3 * (n * yoke + n / 2 + i - 3);
    return [g.xyz[k], g.xyz[k + 1] + (j - 1) * 2.4, g.xyz[k + 2] - 1.25,
      tone(cloth, [1, 0.71, 1.04][j])];
  });
  const placket = [[130, 100], [213, 82], [295, 76], [358, 72], [398, 60], [439, 39], [458, 29]];
  g.grid(3, placket.length - 1, cloth, (i, j) => {
    const [y, z] = placket[j];
    return [[-15, -12, 11, 14][i], y, z + [0, 3, 3, 0][i], tone(cloth, i === 0 ? 0.66 : 1)];
  });
  for (const [y, z] of placket.slice(1, 6)) {
    g.grid(7, 1, cloth, (i, j) => {
      const a = i * 2 * PI / 7, r = j ? 5 : 0.4;
      return [r * cos(a), y + r * sin(a), z + (j ? 4 : 7), j ? tone(trim, 1.4) : cloth];
    }, true, true);
  }
  g.grid(4, 3, trim, (i, j) => {
    const x = [57, 60, 85, 110, 113][i], y = [344, 347, 364, 367][j];
    return [x, y, 78 - 0.00165 * (x / b) ** 2 - (y - 350) * 0.12, i && i < 4 && j && j < 3 ? new C(0xedd8ac) : trim];
  });
}

function legs(g: Surface, p: Person, detail: Detail) {
  const near = detail === 2, sit = p.pose === 'seated', cloth = new C(p.outfit.trousers), shoe = new C(p.outfit.sandals);
  const skin = new C(p.skin), b = p.build;
  if (!detail) g.loft(6, [[-71, 150 * b, 98, 4], [65, 149 * b, 107, -8]], cloth);
  else g.loft(near ? 12 : 8, [[-84, 119 * b, 96, 4], [-27, 171 * b, 124, 0], [69, 153 * b, 112, -8]], cloth);
  for (const s of sides) {
    const x = s * (sit ? 112 : 101), z = sit ? 420 - 15 * s : 0;
    const floor = sit ? -509 : -885;
    const hip = new V(83 * s * b, 0, 0), knee = new V(x, sit ? 8 : -410, sit ? 364 : 18);
    const ankle = new V(x, floor + (detail ? 83 : 8), z);
    const leg: [Vec, number, number, number?][] = [
      [hip.clone().add(new V(0, 15, -49)), 80, 74], [hip, 91 * b, 87],
      [hip.clone().lerp(knee, 0.65), 76, 73], [hip.clone().lerp(knee, 0.91), 66, 68],
      [knee, 64, 69], [knee.clone().lerp(ankle, 0.1), 60, 60, 0.77],
      [knee.clone().lerp(ankle, 0.35), 63, 64], [knee.clone().lerp(ankle, 0.88), 49, 49],
      [ankle.clone().add(new V(0, 22, 0)), 53, 53, 0.75], [ankle, 50, 51],
    ];
    g.tube(near ? 9 : detail ? 7 : 4, near ? leg : (detail ? [0, 2, 4, 6, 9] : [1, 4, 9]).map(i => leg[i]), cloth);
    if (!detail) continue;
    const foot = (y: number, w: number, d: number, f: number): Ring => [floor + y, w, d, z + f];
    g.loft(near ? 10 : 6, [foot(0, 52, 128, 50), foot(16, 55, 132, 50), foot(17, 3, 4, 50)], shoe, x);
    g.loft(near ? 10 : 6, [foot(13, 45, 119, 51), foot(37, 49, 117, 52), foot(60, 42, 80, 19), foot(106, 31, 36, 0)], skin, x);
    for (const f of [35, 103]) {
      const steps = near ? 8 : 4;
      g.grid(steps, 1, shoe, (i, j) => {
        const a = i * PI / steps;
        return [x + 52 * cos(a), floor + 15 + (f > 50 ? 49 : 68) * sin(a), z + f + j * 31];
      });
    }
  }
}

// Grip space is centred on a 32 mm diameter handle. The knuckles sit
// outside it, four pads return underneath and the thumb comes from behind.
function hand(g: Surface, p: Person, detail: Detail, s: number) {
  const skin = new C(p.skin), near = detail === 2;
  const point = (x: number, y: number, z: number) => new V(s * x, y, z);
  const palm: [Vec, number, number, number?][] = [
    [point(20, -43, -70), 10, 14], [point(21, -35, -52), 21, 29],
    [point(25, -18, -31), 21, 39], [point(30, -5, -12), 17, 42],
    [point(30, 0, 5), 15, 40], [point(23, 0, 15), 7, 35], [point(20, 0, 17), 1, 21],
  ];
  if (!near) {
    const fist: [Vec, number, number][] = [[point(20, -37, -57), 31, 22],
      [point(29, 0, -9), 41, 22], [point(13, 0, 22), 40, 23], [point(-23, 0, 9), 36, 15]];
    g.tube(detail ? 6 : 3, detail ? fist : [fist[0], fist[1], fist[3]], skin, new V(0, 1, 0));
    return;
  }
  g.tube(10, palm, skin);
  const pad = skin.clone().lerp(new C(0xce7858), 0.16);
  for (let i = 0; i < 4; i++) {
    const y = 29 - i * 19, r = [9.8, 10, 9.6, 8.5][i];
    const path = [[30, -4], [30, 10], [17, 23], [-3, 26], [-18, 20], [-25, 7], [-25, -5], [-22, -12], [-19, -15]];
    g.tube(6, path.map(([x, z], j) => {
      const w = r * [1.13, 1.13, 1, 1, 0.96, 0.92, 0.86, 0.64, 0.01][j];
      return [point(x - y * y / 330, y + (j > 3 ? 1 : 0), z - (i === 3 ? 4 : 0)), w, w, j < 3 ? 1 : 0.92];
    }), pad, new V(0, 1, 0));
    g.grid(3, 2, pad, (k, j) => {
      const t = k / 3, w = j - 1;
      const x = -25 - y * y / 330 + 3.6 * t - r * (0.93 - 0.25 * t - 0.17 * w * w);
      return [s * x, y + 1 + w * 4.8, -1 - 10.7 * t - (i === 3 ? 4 : 0), tone(pad, 1.14)];
    }, false, s > 0);
  }
  g.tube(7, [
    [point(22, 0, -40), 19, 19], [point(11, 16, -35), 17, 17], [point(-5, 29, -30), 14, 14],
    [point(-21, 36, -20), 12, 12], [point(-30, 39, -5), 11, 10], [point(-30, 39, 5), 7, 7],
    [point(-29, 39, 8), 0.1, 0.1],
  ], pad, new V(0, 1, 0));
}

function arm(g: Surface, p: Person, detail: Detail, s: number) {
  const near = detail === 2, skin = new C(p.skin), cloth = new C(p.outfit.shirt);
  const upper = g.bone = new M();
  // Local +y runs down each bone. Overlap the rounded ends inside
  // the sleeve and at the elbow so the joint can bend without a gap.
  const sleeve: Ring[] = [
    [-57, 0.1, 0.1, 0], [-44, 45, 52, 0], [-15, 65, 69, 0], [23, 69, 72, 0],
    [97, 62, 67, 0], [144, 60, 62, 0, 0.87], [164, 64, 64, 0],
    [170, 63, 63, 0, 0.83], [171, 42, 43, 0, 0.53],
  ];
  g.loft(near ? 11 : detail ? 7 : 3, (near ? sleeve : (detail ? [0, 2, 4, 7, 8] : [1, 7]).map(i => sleeve[i]))
    .map(([y, w, d, z, shade]) => [y, w * p.build, d * p.build, z, shade]), cloth);
  if (near) g.loft(11, [[157, 63 * p.build, 64 * p.build, 0], [162, 65 * p.build, 65 * p.build, 0]], new C(p.outfit.trim));
  g.loft(near ? 10 : detail ? 7 : 3, near ? [
    [129, 48, 50, 0, 0.61], [174, 48, 48, 0, 0.85], [217, 46, 48, 0],
    [275, 40, 42, 0], [300, 38, 38, 0], [324, 30, 31, 0], [338, 0.1, 0.1, 0],
  ] : [[145, 48, 48, 0], [316, 37, 38, 0]], skin);
  const fore = g.bone = new M();
  const lower: Ring[] = [
    [-34, 0.1, 0.1, 0], [-21, 32, 31, 0], [0, 39, 39, 0], [45, 43, 41, 0],
    [90, 41, 39, 0], [170, 32, 31, 0], [232, 27, 23, 0], [261, 28, 22, 0], [273, 16, 16, 0], [281, 0.1, 0.1, 0],
  ];
  g.loft(near ? 10 : detail ? 7 : 3, near ? lower : (detail ? [1, 3, 6, 8] : [1, 7]).map(i => lower[i]), skin);
  const grip = g.bone = new M();
  hand(g, p, detail, s);

  const shoulder = new V(), wrist = new V(), elbow = new V(), axis = new V();
  const up = new V(0, 1, 0), q = new THREE.Quaternion();
  function align(m: THREE.Matrix4, a: Vec, b: Vec, length: number) {
    axis.subVectors(b, a);
    const scale = axis.length() / length;
    m.makeRotationFromQuaternion(q.setFromUnitVectors(up, axis.normalize())).setPosition(a);
    const e = m.elements;
    e[4] *= scale; e[5] *= scale; e[6] *= scale;
  }
  return (root: Vec, rise: number, target?: THREE.Matrix4) => {
    shoulder.set(173 * s * p.build, 412 + rise, -51).add(root);
    if (target) {
      grip.copy(target);
      grip.setPosition(wrist.setFromMatrixPosition(target).multiplyScalar(1000));
    } else {
      grip.makeRotationX(PI / 2).setPosition(wrist.set(236 * s * p.build, -201, 32).add(root));
    }
    wrist.set(20 * s, -41, -57).applyMatrix4(grip);
    // Solve the two-link reach in the plane containing the outward elbow pole.
    axis.subVectors(wrist, shoulder);
    const d = axis.length(), along = (d * d + 300 ** 2 - 260 ** 2) / (2 * d);
    axis.normalize();
    elbow.set(0.41 * s, -1, -0.37).projectOnPlane(axis).setLength(sqrt(Math.max(0, 300 ** 2 - along ** 2)));
    elbow.add(shoulder).addScaledVector(axis, along);
    align(upper, shoulder, elbow, 300);
    align(fore, elbow, wrist, 260);
  };
}

/** One mesh, facing +z. Origin in metres is at the standing floor or the
 * seated hip joint (80 mm above the cushion). Call pose on the same model
 * to animate it. Each call supplies the full pose relative to rest. */
export function buildPerson(p: Person, detail: Detail, origin: V3 = [0, 0, 0]) {
  const g = new Surface(), pelvis = g.bone;
  legs(g, p, detail);
  const chest = g.bone = new M();
  shirt(g, p, detail);
  const arms = sides.map(s => arm(g, p, detail, s));
  const head = g.bone = new M();
  face(g, new C(p.skin), new C(p.hair), detail);
  crown(g, p, detail);

  const source = new THREE.BufferGeometry();
  source.setAttribute('position', new THREE.Float32BufferAttribute(g.xyz, 3));
  source.setAttribute('tint', new THREE.Float32BufferAttribute(g.rgb, 3));
  source.setAttribute('mat', new THREE.Float32BufferAttribute(new Float32Array(g.bones.length).fill(MAT.fabric), 1));
  source.setIndex(g.index);
  source.computeVertexNormals();
  const geometry = source.toNonIndexed(), normals = source.getAttribute('normal');
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const nor = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const root = new V(...origin).multiplyScalar(1000);
  root.y += p.pose === 'standing' ? 885 : 0;
  pelvis.makeTranslation(root.x, root.y, root.z);
  const xyz = new Float32Array(g.xyz.length), directions = new Float32Array(g.xyz.length);
  const v = new V(), euler = new THREE.Euler(0, 0, 0, 'YXZ');
  function pose({ yaw = 0, pitch = 0, gaze = 0, blink = 0, breath = 0, grips }: Pose) {
    const rise = breath * 2.6;
    chest.copy(pelvis).setPosition(root.x, root.y + rise, root.z + breath * 1.6);
    head.makeRotationFromEuler(euler.set(pitch, yaw, -yaw * 0.045))
      .setPosition(root.x, root.y + 655 + rise, root.z - 24 + breath * 1.6);
    // Translation across the quadratic cornea also changes depth. Shear
    // by the change in slope so the iris stays just above the sclera.
    g.irises.forEach((m, i) => {
      const dx = 12 * sin(gaze);
      m.makeTranslation(dx, 0, -sides[i] * 0.43 * dx - 0.032 * dx * dx + 0.064 * dx * 32 * sides[i]);
      m.elements[2] = -0.064 * dx;
      m.premultiply(head);
    });
    arms.forEach((place, i) => place(root, rise, grips?.[i]));
    for (let i = 0; i < g.bones.length; i++) {
      const m = g.bones[i];
      v.fromArray(g.xyz, i * 3);
      v.y += g.close[i * 2] * blink;
      v.z += g.close[i * 2 + 1] * blink;
      v.applyMatrix4(m).multiplyScalar(0.001).toArray(xyz, i * 3);
      v.fromBufferAttribute(normals, i).transformDirection(m).toArray(directions, i * 3);
    }
    for (let i = 0; i < g.index.length; i++) {
      const k = g.index[i] * 3;
      pos.setXYZ(i, xyz[k], xyz[k + 1], xyz[k + 2]);
      nor.setXYZ(i, directions[k], directions[k + 1], directions[k + 2]);
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }
  pose({});
  return { geometry, pose };
}

/** The sculpted parts on their own, for figures that are posed elsewhere (src/game/people/body). Millimetres.
 * Head and crown: origin between the eyes. Hand: grip space, see `hand`. Colours are affine in skin, hair and cap. */
export function sculptPart(p: Person, detail: Detail, part: 'face' | 'crown' | 'hand', side = 1) {
  const g = new Surface(), base = g.bone;
  if (part === 'face') face(g, new C(p.skin), new C(p.hair), detail);
  else if (part === 'crown') crown(g, p, detail);
  else hand(g, p, detail, side);
  return { xyz: g.xyz, rgb: g.rgb, index: g.index, close: g.close, iris: g.bones.map(b => b === base ? -1 : g.irises.indexOf(b)) };
}
