// Head space in millimetres. The origin is between the eyes, +y up and +z towards the face.
// The ears are at (±78, -12, 1), the nape at (0, -80, -74). The face mesh ends inside the hair.
import * as THREE from 'three/webgpu';
import type { Detail } from '../../../assets/kit';
import { BONE, PART } from './rig';
import { HAIR, type Ink, type Pt, type Sculpt } from './sculpt';

const { sin, cos, PI, abs, exp, max, min } = Math;
const { smoothstep, lerp } = THREE.MathUtils;
const bell = (x: number, width: number) => exp(-((x / width) ** 2));

/** Parts shown together. Staff choose tidy styles and the brimmed hats require a flat crown. */
export interface Style { parts: number[]; tidy: boolean; flat: boolean }
export const STYLES: { male: Style[]; female: Style[] } = {
  male: [
    { parts: [PART.hairBob], tidy: true, flat: false }, // side part
    { parts: [PART.hairLong], tidy: true, flat: false }, // tight curls
    { parts: [PART.hairShort], tidy: true, flat: true }, // close crop
    { parts: [PART.hairTail], tidy: true, flat: false }, // brushed back, greying temples
  ],
  female: [
    { parts: [PART.hairLong], tidy: false, flat: false }, // straight
    { parts: [PART.hairBob], tidy: true, flat: false }, // side-parted bob
    { parts: [PART.hairShort, PART.hairBun], tidy: true, flat: false }, // high knot
    { parts: [PART.hairShort, PART.hairTail], tidy: true, flat: true }, // low ponytail
    { parts: [PART.beard], tidy: false, flat: false }, // loose waves
  ],
};

export function hair(S: Sculpt, female: boolean, detail: Detail, place: (x: number, y: number, z: number) => [number, number, number]) {
  const near = detail === 2;
  const lod = (far: number, mid: number, close: number) => near ? close : detail ? mid : far;
  S.ink = HAIR;
  S.bones = [BONE.head, BONE.head, 1];
  const P = (x: number, y: number, z: number, shade: number, ink = HAIR): Pt => {
    const [px, py, pz] = place(x, y, z);
    return { x: px, y: py, z: pz, shade, ink, w: y < -90 ? [BONE.head, BONE.chest, 1 - smoothstep(-y, 95, 195)] : S.bones };
  };

  // Close a ring with one shared pole. In particular the distant crowns only need six triangles here.
  function fan(start: number, n: number, pole: Pt, reverse = false) {
    const end = S.count;
    S.push(pole);
    for (let i = 0; i < n; i++) {
      const a = start + i, b = start + (i + 1) % n;
      S.index.push(reverse ? b : a, reverse ? a : b, end);
    }
  }

  // A folded lock. The edges sink into the neighbouring hair and the central ridge catches light.
  type Lock = [number, number, number, number]; // centre, half width
  function lock(path: Lock[], across: [number, number, number], lift: [number, number, number]) {
    S.grid(2, path.length - 1, (i, j) => {
      const [x, y, z, w] = path[j], u = i - 1, h = i === 1 ? 0.26 : -0.23;
      const offset = (k: number) => w * (u * across[k] + h * lift[k]);
      return P(x + offset(0), y + offset(1), z + offset(2), i === 1 ? 1.07 : 0.94);
    });
  }

  // Follow a bundle as it bends. Two scales drift in and out of phase along its length.
  function grain(a: number, t: number) {
    if (!near) return 0;
    const bend = 0.65 * sin(3 * a + 4 * t);
    return 0.58 * sin(9 * a + bend + 2 * t) * cos(4 * t - 2 * a) + 0.42 * sin(13 * a - bend - 5 * t);
  }

  // Approximate the face sections just below the open crown. The first few millimetres
  // of hair grow out through this surface, including where the forehead slopes back.
  function scalp(a: number, y: number, thickness: number) {
    const low = smoothstep(-y, 12, 72), brow = smoothstep(y, 0, 36);
    const w = 72 + 3 * brow - 10 * low;
    const front = 92 + 3 * brow - 0.32 * max(0, y - 34);
    const back = -95 - 8 * brow + 0.32 * max(0, -y) + 0.78 * max(0, -y - 42) + 0.32 * max(0, y - 49);
    const mid = (front + back) / 2;
    return [(w + thickness) * sin(a), mid + (front - mid + thickness) * cos(a)];
  }

  function roots(skin: number, silver = 0): Ink {
    return { a: skin, b: 1 - skin + silver, c: 0, code: 0, k: [0, 0, 0] };
  }

  function cropped(cut: 'crop' | 'part' | 'curl' | 'sweep' | 'gathered', part: number) {
    S.part = part;
    const tied = cut === 'gathered', crop = cut === 'crop', flat = tied || crop;
    const curl = cut === 'curl', sweep = cut === 'sweep', parted = cut === 'part';
    const n = lod(6, curl ? 20 : 16, curl ? 32 : 24);
    const rows = lod(tied ? 1 : 2, curl ? 6 : 4, tied ? 5 : crop ? 5 : curl ? 9 : 6);
    const height = crop ? 123 : tied ? 121 : sweep ? 148 : 143;
    const base = near ? 3 : 1, spring = tied && !detail ? 92 : sweep ? 73 : tied ? 63 : 60;
    // Start the close cut's dome lower so it hugs the skull all the way up.
    const centre = flat ? 37 : curl ? 48 : spring;
    const startAngle = Math.asin((spring - centre) / (height - centre));
    const first = S.count;
    S.grid(n, rows, (i, j) => {
      const angle = (i > n / 2 ? i - n : i) * 2 * PI / n;
      const u = abs(angle), side = Math.sign(angle);
      const a = detail ? angle + side * (0.074 * bell(u - 1.18, 0.13) - 0.06 * bell(u - 1.57, 0.12)) : angle;
      const v = abs(a);
      const forehead = parted ? 45 + 7 * sin(3 * a) : curl ? 39 + 4 * cos(5 * a)
        : (tied ? 46 : sweep ? 49 : 42) + (sweep ? 13 : 8) * bell(v - 0.55, 0.26) - 3 * bell(a - 0.1, 0.17);
      const line = lerp(forehead, 34, smoothstep(v, 0.62, 1)) - 21 * smoothstep(v, 1, 1.24)
        - (tied ? 19 : 28) * bell(v - 1.25, 0.12) + 6 * bell(v - 1.52, 0.2)
        - 81 * smoothstep(v, 1.7, 2.76) + (near ? 1.8 * sin(13 * angle + 0.6) + 1.1 * sin(7 * angle) : 0);

      const rim = detail ? line : max(tied ? 15 : -68, min(line, 44));
      const t = max(0, (j - base) / (rows - base + 1));
      const arch = lerp(startAngle, PI / 2, t);
      const rear = smoothstep(v, 1.65, 2.68);
      const y = j === 0 ? rim : j === 1 && near ? rim + 5 + 11 * rear
        : j < base ? lerp(rim + 5, spring, 0.5 - 0.11 * rear) : centre + (height - centre) * sin(arch);
      const high = smoothstep(y, 38, 115), growth = smoothstep(y - rim, 0, flat ? 20 : 30);
      const turn = parted ? -0.29 * (1 + cos(angle)) : tied ? 0.52 * sin(angle) : sweep ? 0.43 * sin(angle) : 0.24 * sin(angle + 0.5);
      const theta = detail ? a + turn * high + (curl ? (j % 2 - 0.5) * PI / n : 0) : a;
      const flow = grain(angle, (y + 60) / 210 + 0.25 * t);
      const wave = parted ? bell(theta + 0.45, 0.72) : sweep ? bell(theta + 0.22, 1.08) : 0;
      const groove = near && parted && i === 2 ? smoothstep(y, 42, 68) : 0;

      // Overlapping curls share the dome's vertices. Stagger the rows and let the
      // amplitude die away at the sides and at the pole where the spacing closes up.
      const coil = curl ? (0.48 * sin(12 * angle + 1.7 * j + sin(5 * angle + 0.7 * j))
        + 0.52 * cos(17 * angle - 1.5 * j + sin(3 * angle + j)))
        * smoothstep(y, 12, 60) * (1 - smoothstep(t, 0.45, 0.88)) : 0;
      const brush = sweep && near ? (3.6 * sin(9 * angle + 0.6 * sin(5 * angle) + t) + 2 * sin(5 * angle - 2 * t))
        * wave * growth * (1 - t) : 0;
      const relief = (flat ? 0.85 : 2) * flow * (1 - t) + (near ? 7 : 4) * coil - groove * 5 * (1 - t) + brush;
      const puff = curl ? 12 * smoothstep(y, 8, 88) : high * (flat ? 0 : 4 + 7 * wave);
      const length = (crop ? 5 + 2 * high : tied ? 6 : 8) + puff + relief;
      const root = near && j === 0;
      const thickness = root ? -0.65 : near ? lerp(1.8, length, growth) + 2.5 * rear
        : detail && j === 0 ? lerp(1.8, length, smoothstep(v, 0.75, 1.6)) : length;
      let x: number, z: number;
      if (j < base) {
        [x, z] = scalp(theta, near ? y : max(y, -36), thickness);
      } else {
        const r = tied && !detail ? 0.91 : cos(arch);
        const full = flat ? length : lerp(thickness, length, max(t, 0.4));
        const taper = near && flat ? (2 + 3 * (1 - growth)) * bell(theta, 0.9) * (1 - t) : 0;
        x = (75 + full) * r * sin(theta) - (parted ? 11 * high : 0);
        z = -6 + (97 + full - taper) * r * cos(theta) - (sweep ? 14 : flat ? 5 : 0) * high;
      }
      const lift = (relief + 7 * wave * (1 - t)) * sin(PI / 2 * t);
      // Scale the hair pigment itself so the temple still matches dark hair.
      const silver = sweep ? 0.24 * bell(v - 1.62, 0.78) * (1 - smoothstep(y, 6, 106)) : 0;
      const fade = root ? 0.45 + 0.19 * sin(11 * a) : near && j === 1 ? 0.062 + 0.045 * sin(7 * a) : 0;
      const shade = 1 + 0.29 * (groove ? -1 : curl ? coil : flow);
      return P(x * (detail ? 1 : flat ? 1.025 : 1.16), y + lift, z, shade, roots(fade, silver));
    }, true);
    fan(S.count - n, n, P(parted ? -11 : 0, height, sweep ? -20 : flat ? -11 : -6, 1));
    if (tied && !detail) {
      // At distance the hexagon has to surround the open skull at y=49. Drop just its back to the nape.
      const nape = S.count;
      S.push(P(0, -74, -78, 0.94));
      S.index.push(nape, first + 3, first + 2, nape, first + 4, first + 3);
    }

    if (near && tied) {
      for (const side of [-1, 1]) {
        lock([[side * 46, 55, 73, 2], [side * 57, 42, 68, 6], [side * 68, 26, 49, 7],
          [side * 72, 8, 32, 4], [side * 71, -18, 28, 0.3]], [side * 0.4, 0, -1], [side, 0.25, 0.5]);
      }
    }
    if (near && parted) {
      for (const h of [0, 16]) {
        lock([[24 - 0.8 * h, 55 + h, 84 + 0.35 * h, 3], [6 - h, 55 + h, 95 + 0.12 * h, 9],
          [-25 - 0.6 * h, 48 + h, 92 - 0.06 * h, 12], [-53 - 0.4 * h, 42 + h, 75 - 0.14 * h, 9],
          [-72 - 0.2 * h, 30 + h, 36, 1]], [0, 1, -0.2], [0, 0.28, 1]);
      }
    }
    if (near && sweep) {
      // A few broad sections lift off the forehead and sweep over the crown.
      for (const [x, w] of [[-39, 9], [-15, 15], [9, 11], [31, 13]]) {
        const f = (x / 40) ** 2;
        lock([[x, 59 + 7 * f, 88 - 15 * f, 2], [x * 1.12, 79, 95 - 17 * f, w],
          [x * 1.12 + 2, 108 - 4 * f, 85 - 15 * f, w + 2], [x + 6, 132 - 7 * f, 57 - 9 * f, w],
          [x * 0.91 + 7, 146 - 10 * f, 19, w * 0.7], [x * 0.78 + 5, 144 - 8 * f, -28, 1]],
        [1, 0, -0.007 * x], [0.01 * x, 0.74, 0.84]);
      }
    }
  }

  if (!female) {
    cropped('part', PART.hairBob);
    cropped('curl', PART.hairLong);
    cropped('crop', PART.hairShort);
    cropped('sweep', PART.hairTail);
    return;
  }

  // Continue the sides of the crown down past the ears, leaving the face open.
  function loose(cut: 'straight' | 'bob' | 'waves', part: number) {
    S.part = part;
    const bob = cut === 'bob', waves = cut === 'waves';
    const n = lod(6, 12, 22), front = lod(1, 2, 5), span = n - 2 * front;
    const split = !detail ? 0 : bob ? 0.46 : waves ? -0.26 : 0.04;
    const height = waves ? 151 : bob ? 146 : 141;
    const first = S.count, rows = lod(1, 2, 4);
    const temple = bob ? 1.06 : 1.19;
    const spacing = [0, 0.026, 0.2, 0.52, 0.79, 1];
    function crown(i: number, j: number, tuck = false) {
      const k = i > n / 2 ? i - n : i, u = abs(k);
      const t = j / (rows + 1), arch = PI * t / 2;
      // Pin the split from forehead to crown. Space the first pair of columns
      // closely on either side, then fan the sections towards the ears.
      const v = near && u <= front ? spacing[u] : min(1, u / front);
      const a = Math.sign(k) * (temple * v + (PI - temple) * 2 * max(0, u - front) / span);
      const angle = a + split * (1 - v) * (1 - t);
      const theta = angle + sin(a) * t * (0.3 + 0.18 * cos(a));
      const edge = bob ? 56 - 20 * smoothstep(-a, 0, 0.8) - 16 * smoothstep(v, 0.54, 1)
        : 54 - 34 * v ** 1.7 + 2 * sin(5 * angle);
      const line = u >= front ? 20 : edge + (near ? 1.6 * sin(11 * a + 0.4) : 0);
      const y = j ? 38 + (height - 38) * sin(arch) + (near ? 7 * bell(a, 0.6) * (1 - t) : 0) : min(line, detail ? 59 : 44);
      const flow = grain(a, t);
      const valley = near && u <= 1 ? 1 : 0, bank = near && u === 2 ? 1 : 0;
      const sweep = bob ? bell(a + 0.46, 0.58) : 0;
      const roll = (2.4 * flow + 6 * bank - 5 * valley + 7 * sweep) * (1 - t * t);
      const volume = (waves ? 7 : 0) + roll - (near ? (waves ? 20 : 14) * bell(a, 0.85) * (1 - t) : 0);
      const r = cos(arch);
      let x = (91 + volume) * r * sin(theta) * (detail ? 1 : 1.13) + 63 * split * t;
      let z = -6 + (115 + volume) * r * cos(theta);
      if (!j && detail && u <= front) {
        const [sx, sz] = scalp(angle, line, tuck ? -4 : 1.5 + 6 * sweep);
        const fullness = tuck ? 0 : smoothstep(v, 0.37, 1);
        x = lerp(sx, x, fullness);
        z = lerp(sz, z, fullness);
      }
      // A thin glimpse of scalp along the base of the part, fading towards the crown.
      const skin = tuck ? 0.55 : near && u === 0 ? 0.18 * (1 - smoothstep(t, 0.28, 0.92)) : 0;
      return P(x, y + roll * sin(arch) - (tuck ? 3 : 0), z, valley ? 0.92 : 1 + 0.075 * flow, skin ? roots(skin) : HAIR);
    }
    S.grid(n, rows, crown, true);
    fan(S.count - n, n, P(63 * split, height - 1, -6, 1));
    if (detail) S.grid(front * 2, 1, (i, j) => crown((n + i - front) % n, 0, j === 0));

    const steps = lod(1, 4, bob ? 6 : 8);
    // Stitch each open row directly to the row above it, sharing the normals at the temples.
    let above = first + front;
    for (let j = 1; j <= steps; j++) {
      const start = S.count, t = j / steps;
      for (let i = 0; i <= span; i++) {
        const s = i / span * 2 - 1, a = s * (PI - temple);
        const flow = grain(PI + a, -t), end = smoothstep(t, 0.74, 1);
        const phase = 4 * PI * t + 4 * s + 0.9 * sin(9 * s);
        const ripple = waves && detail ? smoothstep(t, 0, 0.23) : 0;
        const wave = ripple * sin(phase) * 10;
        const length = bob ? 123 + 10 * s * s : (waves ? 291 : 321) - 74 * s * s;
        const y = 20 - length * t + end * (near ? (bob ? 4 : 19) * sin(i * 2.32) - 5 * flow : 0);
        const fall = bob ? 0 : smoothstep(-y, 48, 210);
        const turn = bob ? smoothstep(t, 0.54, 1) : 0;
        const w = (waves ? 103 : bob ? 95 : 98) + (waves ? 19 : 8) * fall - 36 * turn + 3 * flow + wave;
        const x = -w * sin(a * (1 - 0.34 * fall)) + 6 * ripple * cos(phase);
        const depth = 115 + 3 * flow + wave + (waves ? 8 : 0) - 41 * turn;
        const z = lerp(-6 - depth * cos(a), -156 + 50 * s * s + wave - 4 * flow, fall)
          - 14 * smoothstep(-y, 135, 270) + 9 * turn * s * s;
        S.push(P(x, y, z, 1 + 0.31 * flow));
        if (i) S.index.push(start + i - 1, start + i, above + i - 1, start + i, above + i, above + i - 1);
      }
      above = start;
    }

    if (!near) return;
    // Layer tapered sections over the fall. Each follows a column of the
    // underlying mesh, including its head/chest blend and the waves.
    if (!bob) for (let col = 1; col<span; col += 2) {
      const rows = steps - (col%3 === 0 ? 1 : 0), side = col / span * 2 - 1;
      S.grid(2, rows - 1, (i, j) => {
        const id = above - (steps - 1 - j) * (span + 1) + col, h = j / (rows - 1), u = i - 1;
        const taper = smoothstep(h, 0, 0.42), width = taper * (1 - h ** 4) * (10 + 4 * cos(col)), drift = taper * sin(h * 5 + col) * 6;
        const lift = (i === 1 ? 9 : 0) * taper + h * 4 - 2;
        return {x: S.pos[id * 3] + u * width + drift - side * lift,
          y: S.pos[id * 3 + 1] + 8 - 24 * h ** 4, z: S.pos[id * 3 + 2] - lift - u * side * width * 0.48,
          shade: i === 1 ? 1.32 : 0.79, w: [BONE.head, BONE.chest, S.skin[4 * id + 2]]};
      });
    }
    // Fold back the open edges for thickness, with a darker underside at the ends.
    const fold = (ids: number[], sign: number) => S.grid(ids.length - 1, 1, (i, j) => {
      const id = ids[i], p = 3 * id;
      const angle = (2 * i / span - 1) * (PI - temple);
      const dx = sign ? -14 * sign : bob ? 7 * sin(angle) : 0;
      const dz = sign ? -10 : bob ? 9 * cos(angle) : 14;
      return { x: S.pos[p] + dx * j, y: S.pos[p + 1] + (sign ? 0 : 8 * j), z: S.pos[p + 2] + dz * j,
        shade: j ? 0.92 : S.paint[id * 4 + 1], w: [BONE.head, BONE.chest, S.skin[4 * id + 2]] };
    });
    fold(Array.from({ length: span + 1 }, (_, i) => above + i), 0);
    for (const side of [-1, 1]) {
      const col = side > 0 ? 0 : span;
      fold(Array.from({ length: steps + 1 }, (_, j) => j ? above - (steps - j) * (span + 1) + col : first + front + col), side);
      if (bob) {
        lock([[side * 72, 49, 50, 3], [side * 80, 11, 51, 11], [side * 85, -37, 48, 14],
          [side * 74, -74, 47, 12], [side * 59, -95, 45, 10], [side * 43, -109, 38, 1]],
        [0.5 * side, 0, -0.88], [side, 0, 0.58]);
        lock([[side * 88, 30, 12, 4], [side * 97, -24, 5, 14], [side * 92, -60, -7, 12],
          [side * 70, -89, -11, 11], [side * 55, -105, -4, 2]], [0, 0, -1], [side, 0, 0]);
      }
    }
    if (bob) {
      lock([[35, 58, 84, 3], [9, 54, 100, 12], [-26, 43, 97, 13], [-56, 30, 80, 11],
        [-76, 5, 54, 9], [-80, -48, 45, 2]], [0.42, 1, 0], [0, 0, 1]);
    }
  }

  loose('straight', PART.hairLong);
  loose('bob', PART.hairBob);
  loose('waves', PART.beard);
  cropped('gathered', PART.hairShort);

  // A coiled knot with the ends tucked back into its centre.
  S.part = PART.hairBun;
  const m = lod(4, 8, 12), rings = lod(1, 3, 6), knot = S.count;
  S.grid(m, rings - 1, (i, j) => {
    const b = PI * ((j + 1) / (rings + 1) - 0.5), a = i * 2 * PI / m + b * 0.81;
    const lobe = near ? 0.6 * sin(a * 3 - b) + 0.4 * sin(a * 5 - 6 * b) : 0;
    const r = cos(b) * (1 + 0.055 * lobe);
    return P(50 * r * sin(a), 115 + 41 * sin(b) + 6 * r * cos(a), -79 + 45 * r * cos(a), 1 + 0.075 * lobe);
  }, true);
  fan(knot, m, P(0, 73, -79, 0.93), true);
  fan(knot + m * (rings - 1), m, P(0, near ? 149 : 156, -79, 0.94));

  // Turn each round section perpendicular to the fall of the ponytail. The
  // first rings run back through the elastic before the hair drops and spreads.
  S.part = PART.hairTail;
  const tail = [[8, -89, 24], [10, -112, 16], [9, -123, 16], [2, -139, 22],
    [-18, -153, 29], [-49, -158, 34], [-90, -153, 32], [-132, -149, 27],
    [-166, -155, 22], [-195, -165, 14], [-216, -170, 7]];
  const use = near ? tail : (detail ? [0, 2, 4, 6, 8, 9] : [0, 6]).map(i => tail[i]);
  const count = lod(4, 6, 10);
  S.grid(count, use.length - 1, (i, j) => {
    const [y, z, radius] = use[j], t = j / (use.length - 1);
    const before = use[max(0, j - 1)], after = use[min(use.length - 1, j + 1)];
    const slope = Math.atan2(before[1] - after[1], before[0] - after[0]);
    const a = 2 * PI * i / count + t * 1.2;
    const strand = near ? 0.62 * sin(3 * a - 4 * t) + 0.38 * sin(5 * a - 7 * t) : 0;
    const r = radius * (1 + 0.085 * strand), band = near && (j === 1 || j === 2);
    return P(r * sin(a) + 6 * sin(t * 5), y - r * cos(a) * sin(slope),
      z + r * cos(a) * cos(slope), band ? 0.23 : 1 + 0.075 * strand);
  }, true);
  fan(S.count - count, count, P(-8, -232, -169, 0.94), true);
}
