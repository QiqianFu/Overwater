import { rng } from '../../../spike/geometry';
import { noise } from '../species/paint';

/**
 * One shape of reef life at one detail level, about a metre across before it is scaled. Colour is given as two weights:
 * `shade` darkens the body colour, `tip` blends towards the second colour of the animal (growing tips, a mantle, tentacle
 * ends). `sway` controls motion in the surge. Static scrolls store growth distance here.
 */
export interface Proto { /** The shape lies on the bed and follows it. */ drape?: boolean; /** Lower tessellation at arm’s length for colonies under a metre. */ small?: Proto; /** Reef rock, not an animal: the material gives it the surface of the rock around it. */ rock?: boolean; /** 0..1: thin and translucent things are lit from all sides. */ lit?: number; /** Close detail codes shared with reefMaterial. */ skin?: number; pos: Float32Array; nor: Float32Array; shade: Float32Array; tip: Float32Array; sway: Float32Array; idx: Uint16Array; height: number; radius: number }

class Mesh {
  p: number[] = []; s: number[] = []; t: number[] = []; w: number[] = []; i: number[] = [];
  v(x: number, y: number, z: number, shade = 1, tip = 0, sway = 0) { this.p.push(x, y, z); this.s.push(shade); this.t.push(tip); this.w.push(sway); return this.s.length - 1; }
  tri(a: number, b: number, c: number) { this.i.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d); }
  /** Tube around a line of points; `sides` >= 3. The last ring closes into a tip. */
  tube(points: [number, number, number, number][], sides: number, shade: (k: number) => number, tip: (k: number) => number, sway: (k: number) => number, turn = 0) {
    let prev: number[] = [], ax = 0, ay = 0, az = 1;
    points.forEach(([x, y, z, r], k) => {
      const n = points[Math.min(points.length - 1, k + 1)], m = points[Math.max(0, k - 1)], dx = n[0] - m[0], dy = n[1] - m[1], dz = n[2] - m[2], L = Math.hypot(dx, dy, dz) || 1;
      // Transport the section along a bent branch without a sudden twist.
      const dot = (ax * dx + ay * dy + az * dz) / (L * L);
      ax -= dx * dot; ay -= dy * dot; az -= dz * dot;
      if (ax * ax + ay * ay + az * az < 0.002) {
        if (Math.abs(dx) < 0.8 * L) { ax = 0; ay = dz; az = -dy; }
        else { ax = dy; ay = -dx; az = 0; }
      }
      const al = Math.hypot(ax, ay, az); ax /= al; ay /= al; az /= al;
      const bx = (dy * az - dz * ay) / L, by = (dz * ax - dx * az) / L, bz = (dx * ay - dy * ax) / L, t = k / (points.length - 1), ring: number[] = [];
      if (k === points.length - 1) ring.push(this.v(x, y, z, shade(t), tip(t), sway(t)));
      else for (let j = 0; j < sides; j++) { const a = (j / sides) * Math.PI * 2 + turn, c = Math.cos(a) * r, sn = Math.sin(a) * r; ring.push(this.v(x + ax * c + bx * sn, y + ay * c + by * sn, z + az * c + bz * sn, shade(t), tip(t), sway(t))); }
      if (k) for (let j = 0; j < sides; j++) { const j1 = (j + 1) % sides; if (ring.length === 1) this.tri(prev[j], prev[j1], ring[0]); else this.quad(prev[j], prev[j1], ring[j1], ring[j]); }
      prev = ring;
    });
  }
  done(): Proto {
    const n = this.s.length, pos = Float32Array.from(this.p), nor = new Float32Array(n * 3); let height = 0, radius = 0;
    for (let k = 0; k < this.i.length; k += 3) {
      const [a, b, c] = [this.i[k] * 3, this.i[k + 1] * 3, this.i[k + 2] * 3];
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const q of [a, b, c]) { nor[q] += x; nor[q + 1] += y; nor[q + 2] += z; }
    }
    for (let k = 0; k < n; k++) {
      const L = Math.hypot(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]) || 1; nor[k * 3] /= L; nor[k * 3 + 1] /= L; nor[k * 3 + 2] /= L;
      height = Math.max(height, pos[k * 3 + 1]); radius = Math.max(radius, Math.hypot(pos[k * 3], pos[k * 3 + 2]));
    }
    return { pos, nor, shade: Float32Array.from(this.s), tip: Float32Array.from(this.t), sway: Float32Array.from(this.w), idx: Uint16Array.from(this.i), height, radius };
  }
}

/** A lumpy dome; `radius(a, h)` shapes it. Used for boulders, brains and for the far form of everything bushy. */
function dome(m: Mesh, rings: number, segs: number, r: (a: number, h: number) => number, height: number, shade: (a: number, h: number) => number, tip: (a: number, h: number) => number, cx = 0, cz = 0) {
  let prev: number[] = [], last = 0;
  for (let i = 0; i <= rings; i++) {
    const h = i / rings, lat = (h * Math.PI) / 2, ring: number[] = [];
    // the top is a shallow cap over the last ring, never a spike
    if (i === rings) ring.push(m.v(cx, last / segs + height * 0.07, cz, shade(0, 1), tip(0, 1)));
    else {
      last = 0;
      for (let j = 0; j < segs; j++) { const a = (j / segs) * Math.PI * 2, R = r(a, h) * Math.cos(lat) * (i ? 1 : 1.04), y = i ? height * Math.sin(lat) * (1 + (r(a, h) / r(a, 0.5) - 1) * (1 - h * h)) : -0.06; last += y; ring.push(m.v(cx + Math.cos(a) * R, y, cz + Math.sin(a) * R, shade(a, h), tip(a, h))); }
    }
    if (i) for (let j = 0; j < segs; j++) { const j1 = (j + 1) % segs; if (ring.length === 1) m.tri(prev[j1], prev[j], ring[0]); else m.quad(prev[j1], prev[j], ring[j], ring[j1]); }
    prev = ring;
  }
}

type Point = [number, number, number, number];
const tau = Math.PI * 2, { cos, sin, max, min } = Math;
const still = () => 0;
const shade = (t: number) => 0.74 + 0.35 * t;
const bud = (t: number) => t * t * 0.88;

// Stitch circles from the foot to the crown, returning down the bore on a sponge.
// Shared vertices across the seam and a single pole keep the normals continuous.
function lathe(m: Mesh, sides: number, last: number, point: (i: number, a: number) => number) {
  let lo: number[] = [];
  for (let i = 0; i <= last; i++) {
    const hi: number[] = [];
    if (i === last) hi.push(point(i, 0));
    else for (let j = 0; j < sides; j++) hi.push(point(i, tau * j / sides));
    if (i) for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      if (i === last) m.tri(lo[k], lo[j], hi[0]);
      else m.quad(lo[k], lo[j], hi[j], hi[k]);
    }
    lo = hi;
  }
}

// Sample the *direction* on a sphere, including at the pole. Round lobes merge
// into narrow valleys. Only the smaller pits are left to the material.
function mound(m: Mesh, kind: Kind, v: number, lod: number, o: number) {
  const rock = kind === 'knob' || kind === 'shelf', shelf = kind === 'shelf', brain = kind === 'brain';
  const sides = [44, 11, 5, 36][lod], rows = [22, 3, 2, 16][lod];
  const height = shelf ? 0.14 + v * 0.03 : rock ? 0.34 + v * 0.09 : brain ? 0.32 : 0.39 + v * 0.065;
  lathe(m, sides, rows, (i, a) => {
    const t = i / rows;
    const b = lod === 1 ? [-0.94, -0.11, 0.76, Math.PI / 2][i] : lod === 2 ? [-0.62, 0.41, Math.PI / 2][i]
      : i === 0 ? -1.16 : -0.78 + (i - 1) / (rows - 1) * (Math.PI / 2 + 0.78);
    const x = cos(a) * cos(b), z = sin(a) * cos(b), y = sin(b);
    const f = 3.1 + 0.45 * v, vein = sin(f * x + o + 1.8 * z) * cos(f * z - 2 * y) + 0.6 * sin(5 * y + 2 * x + o);
    const lobe = Math.sqrt(0.08 + vein * vein) - 0.63;
    const pore = noise(x * 7 + y * 3 + o, z * 7 + o) + noise(y * 8 - x * 3, z * 6 - o) - 1;
    const lump = 1 + (brain ? 0.055 : rock ? 0.165 : 0.14) * lobe + (rock ? 0.101 : 0.036) * pore + 0.067 * sin(3 * x + y + o);
    const R = (lod === 2 ? 0.55 : 0.5) * lump;
    const sh = ((lod === 1 || lod === 2 ? 0.993 : 0.94) + 0.12 * lobe + 0.12 * pore) * (i ? min(1, 0.78 + 0.5 * t) : 0.42);
    const lip = rock ? 0 : max(0, 1 - Math.abs(y + 0.31 + 0.14 * vein) * 4) * 0.55;
    return m.v(x * R, shelf ? height * (y * lump - 0.79 - 0.3 * z) : height * (y * lump + 0.45) - (i ? 0 : 0.08),
      shelf ? z * R * 0.86 + 0.085 : z * R * (0.95 + v * 0.04), sh, lip);
  });
}

// Overlapping scrolls. The axis of each new cup shifts along the previous
// rim. Parameterise the leading edge separately so it stays narrow at scale.
function scrolls(m: Mesh, v: number, lod: number, o: number) {
  const count = 3 + v % 2, steps = [57, 18, 3, 33][lod];
  const radii = [[0.18, 0.37, 0.55, 0.71, 0.83, 0.91, 0.97, 1], [1], [1], [0.28, 0.56, 0.78, 0.953, 1]][lod];
  for (let k = 0; k < count; k++) {
    if (lod === 2 && k !== 0 && k !== count - 1) continue;
    const phase = o + k * 2.39, y = 0.04 + k * (0.335 / (count - 1)), x = 0.13 * sin(phase);
    const radius = 0.431 + 0.04 * cos(phase) - 0.025 * k;
    const root = m.v(x, y - 0.06, -0.14, lod === 1 || lod === 2 ? 0.58 : 0.46);
    let prev: number[] = [];
    for (const u of radii) {
      const ring: number[] = [];
      for (let j = 0; j <= steps; j++) {
        const side = j / steps - 0.5, end = (2 * side) ** 10;
        const a = side * 5.16 + 1.57 + 0.35 * cos(phase) + u * 0.29;
        const reach = u * (1 - (lod === 1 || lod === 2 ? 0.26 : 0.55) * end);
        const ripple = sin(a * 5 + phase + u) + 0.46 * sin(a * 9 - u * 2) + 0.12 * cos(15 * a + phase);
        const r = radius * reach * (1 + 0.1 * sin(3 * a + phase) + 0.035 * ripple);
        const h = y - 0.06 + reach * (0.075 + 0.065 * cos(a + phase) + 0.101 * (j / steps - 0.5))
          + reach ** 3 * (0.111 + 0.031 * ripple + 0.023 * v);
        // Static scrolls use the motion channel for distance along the growth axis.
        ring.push(m.v(x + r * cos(a), h, -0.14 + reach * 0.244 + r * sin(a), 0.55 + 0.44 * u + 0.07 * ripple,
          u === 1 ? (lod === 1 || lod === 2 ? 0.29 : 0.99) : 0.06, reach * radius));
        if (j) {
          if (prev.length) m.quad(prev[j - 1], prev[j], ring[j], ring[j - 1]);
          else m.tri(root, ring[j], ring[j - 1]);
        }
      }
      prev = ring;
    }
  }
}

// Table Acropora. A fused interior gives way to open forks. The outermost
// branchlets turn upwards, exposing the radial scaffold from underneath.
function acropora(m: Mesh, v: number, lod: number, o: number, r: () => number) {
  const h = 0.205 + v * 0.032, close = lod === 0 || lod === 3;
  const rim = (a: number) => 0.46 + 0.036 * sin(3 * a + o) + 0.026 * sin(7 * a - o);
  const y = (a: number, t: number) => h + t * (0.021 * sin(a * 3 + o) + 0.03 * t - 0.012);
  if (lod === 2) {
    m.tube([[0, -0.11, 0, 0.13], [0, h + 0.08, 0, 0]], 4, shade, still, still);
    lathe(m, 6, 2, (i, a) => {
      const d = !i ? 0.085 : i === 1 ? rim(a) : 0;
      return m.v(d * cos(a), i ? y(a, 1) + 0.021 : h - 0.057, d * sin(a), i ? 0.92 : 0.62, i === 1 ? 0.23 : 0.06);
    });
    return;
  }
  const sides = close ? 18 : 8;
  const rings = close ? [0.224, 0.14, 0.39, 0.6, 0.7, 0.38] : [0.23, 0.145, 0.99, 0.88];
  lathe(m, sides, rings.length, (i, a) => {
    const u = rings[i] ?? 0;
    if (!close && i === 3) a += Math.PI / sides;
    const d = u * rim(a);
    const bottom = !i, stem = i === 1;
    const top = bottom ? -0.14 : stem ? h - 0.12 : y(a, u) + (close && i < 4 ? -0.067 : close ? -0.014 : i === 2 ? 0.008 : 0.055);
    return m.v(d * cos(a), top, d * sin(a), bottom || stem ? 0.55 : close ? 0.79 : 0.89, u > 0.9 ? 0.17 : 0);
  });
  if (!close) return;
  // Short central shoots break up the fused core.
  const n = lod === 3 ? 16 : 27;
  for (let j = 0; j < (lod === 3 ? 10 : 52); j++) {
    const a = j * 2.4 + o, d = 0.024 * Math.sqrt(j), x = cos(a) * d, z = sin(a) * d, top = h + 0.046 + sin(j) * 0.017;
    m.tube([[x, h - 0.055, z, 0.022], [x * 1.14, top, z * 1.14, 0.012], [x * 1.15, top + 0.009, z * 1.15, 0]], 3, shade, bud, still, a);
  }
  for (let j = 0; j < n; j++) {
    const a = tau * (j + r() * 0.47) / n, width = (lod === 3 ? 1.26 : 1) * (0.83 + r() * 0.25);
    const at = (b: number, u: number, lift: number, w: number): Point =>
      [cos(b) * rim(b) * u, y(b, u) + lift, sin(b) * rim(b) * u, w * width];
    m.tube([at(a, 0.16, -0.07, 0.046), at(a + 0.04, 0.58, -0.018, 0.036), at(a, 0.98, 0, 0.016), at(a, 1.008, 0.012, 0)], 4, shade, bud, still, a);
    const forks = lod === 3 ? 4 : 9;
    for (let k = 0; k < forks; k++) {
      const u = 0.24 + 0.61 * (k + r()) / forks, b = a + (k % 2 ? 1 : -1) * (0.045 + r() * 0.091);
      const up = 0.031 + r() * 0.031, end = u + 0.047 + r() * 0.089;
      m.tube([at(a, u, -0.026, 0.022), at(b, end, up - 0.008, 0.013), at(b, end + 0.006, up, 0)], 3, shade, bud, still, k);
    }
  }
}

function thicket(m: Mesh, v: number, lod: number, finger: boolean, r: () => number) {
  const n = finger ? 10 : 12, branches = rng(300 + v);
  if (finger && !lod) dome(m, 2, 11, () => 0.32, 0.074, () => 0.63, still);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + v + 0.35 * r(), t = Math.sqrt((i + 0.4) / n);
    const h = (finger ? 0.41 : 0.635) * (0.93 + 0.22 * r() - 0.37 * t * t), w = finger ? 0.057 : 0.032;
    const at = (u: number, rad: number): Point => {
      const d = t * (finger ? 0.24 + 0.15 * u : 0.09 + 0.365 * sin(u * 1.33));
      return [cos(a + u * 0.18) * d, h * u - 0.04, sin(a + u * 0.18) * d, w * rad];
    };
    if (lod === 1 || lod === 2) {
      if (lod === 2) {
        if (i % 2 || (finger && i === 0)) m.tube([at(0, 3.9), at(1.02, 0)], 3, shade, (u) => u * 0.47, still);
      } else if (finger) {
        m.tube(i < 8 ? [at(0, 1.36), at(0.87, 1.4), at(1.02, 0)] : [at(0, 1.64), at(1, 0)], 3, shade, (u) => u * 0.48, still);
      } else {
        // Crossed strips leave water between the forks, even at 66 triangles.
        const point = (u: number, side: number, angle: number, tip: number) => {
          const [x, y, z] = at(u, 0);
          return m.v(x + side * cos(angle), y, z + side * sin(angle), 0.74 + u * 0.23, tip);
        };
        for (const angle of [a, a + 1.57]) {
          const A = point(0, -0.059, angle, 0), B = point(0, 0.059, angle, 0);
          const C = point(1, 0.022, angle, 0.34), D = point(0.96, -0.025, angle, 0.31);
          m.quad(A, B, C, D);
          if (i > 2) {
            const side = angle === a ? 1 : -1;
            m.tri(point(0.46, 0, angle, 0), point(0.88, side * 0.146, angle, 0.39), point(0.81, side * 0.014, angle, 0.08));
          }
        }
      }
      continue;
    }
    m.tube([at(0, 1.22), at(0.37, 1), at(0.69, finger ? 1 : 0.76), at(0.955, finger ? 0.75 : 0.43), at(1.02, 0)],
      finger ? 10 : 7, shade, bud, still, a);
    for (let b = 0; b < (finger ? 2 : lod === 3 ? 3 : 6); b++) {
      const u = 0.24 + 0.57 * branches(), [x, y, z] = at(u, 0), ang = a + b * 2.4 + branches(), l = finger ? 0.093 : 0.08 + 0.155 * branches();
      const fork = (k: number, rad: number): Point => [x + cos(ang) * l * k * 0.7, y + l * k ** 1.45, z + sin(ang) * l * k * 0.7, rad * w];
      m.tube([fork(0, 0.83), fork(0.946, finger ? 0.57 : 0.4), fork(1, 0)], finger ? 7 : 5, shade, bud, still, ang);
      if (!finger && !lod) {
        const [X, Y, Z] = fork(0.46, 0);
        m.tube([[X, Y, Z, 0.018], [X + cos(ang + 1.5) * 0.047, Y + 0.048, Z + sin(ang + 1.5) * 0.047, 0.011],
          [X + cos(ang + 1.5) * 0.053, Y + 0.064, Z + sin(ang + 1.5) * 0.053, 0]], 3, shade, bud, still);
      }
    }
  }
}

// The major rays split as they grow. Anastomoses join neighbouring rays at
// unequal heights, all on the same gently buckled surface.
function gorgonian(m: Mesh, v: number, lod: number, o: number, r: () => number) {
  const wide = 0.53 + v * 0.035, spread = 1.18 + v * 0.095;
  const node = (u: number, t: number) => {
    const a = spread * u + 0.105 * sin(t * 5 + o) + t * 0.077 * sin(u * 8 + o);
    const length = 0.93 + 0.049 * sin(u * 7 + o) + 0.027 * sin(u * 19 - o);
    const x = wide * sin(a) * t * length + 0.012 * sin(19 * t + u * 8) * t;
    const y = 0.118 + t * (0.36 + 0.52 * cos(a)) * length;
    return [x, y];
  };
  const edge = (x: number, y: number, w: number) => {
    const z = 0.29 * x * x + 0.052 * sin(x * 8 + y * 4 + o) * y;
    return m.v(x, y, z, 0.68 + 0.35 * y + w, min(0.85, y * y * (lod === 1 || lod === 2 ? 0.56 : 0.8)), max(0, y * 0.74));
  };
  const vein = (a: number[], b: number[], w: number, w1: number) => {
    const [x, y] = a, [X, Y] = b, d = Math.hypot(X - x, Y - y) || 1, c = (Y - y) / d, s = (x - X) / d;
    m.quad(edge(x - c * w, y - s * w, -0.1), edge(x + c * w, y + s * w, 0.12),
      edge(X + c * w1, Y + s * w1, 0.12), edge(X - c * w1, Y - s * w1, -0.1));
  };
  if (lod === 2 || lod === 1) {
    const steps = lod === 1 ? 22 : 4;
    if (lod === 1) vein([0, -0.085], [0, 0.15], 0.024, 0.019);
    const root = edge(0, lod === 1 ? 0.115 : -0.04, 0);
    for (let i = 0; i < steps; i++) {
      const a = node(i * 2 / steps - 1, 1), b = node((i + 1) * 2 / steps - 1, 1);
      m.tri(root, edge(a[0], a[1], 0), edge(b[0], b[1], 0));
    }
    return;
  }
  vein([0, -0.09], [-0.008, 0.061], 0.023, 0.017);
  vein([-0.008, 0.058], [0, 0.132], 0.017, 0.012);
  const rows = lod === 3 ? 14 : 22;
  let prev = [[0, 0.118]];
  for (let k = 1; k <= rows; k++) {
    const t = k / rows, count = 4 + Math.floor(t * (lod === 3 ? 35 : 72));
    const row: number[][] = [];
    for (let j = 0; j < count; j++) {
      const u = j / (count - 1), parent = Math.round(u * (prev.length - 1));
      const p = node((u - 0.5) * 2 + (r() - 0.5) * 1.15 / count, t + (r() - 0.5) * 0.99 / rows);
      const w = (0.00255 + 0.006 * (1 - t) ** 3) * (0.68 + r() * 0.68) * (lod === 3 ? 1.22 : 1);
      vein(prev[parent], p, w * 1.25, w * (k === rows ? 0.25 : 1));
      if (j && k > 1 && k < rows && r() < 0.85) vein(row[j - 1], p, w * 0.89, w * 0.72);
      row.push(p);
    }
    prev = row;
  }
}

function carnation(m: Mesh, v: number, lod: number, r: () => number) {
  const florets = rng(v * 83 + 1);
  const root = (y: number, w: number): Point => [sin(5 * y) * 0.043, y, -0.086 * y, w];
  // Motion is a function of height, including at forks.
  const base = m.s.length;
  if (lod !== 2) m.tube([root(-0.11, 0.087), root(0.19, 0.067), root(0.395, 0.048), root(0.61, 0)], lod === 1 ? 3 : 8, shade, (u) => 0.06 + 0.45 * u, still);
  for (let k = 0; k < 6; k++) {
    const a = k * 2.4 + v, h = 0.128 + 0.057 * k, l = 0.257 - 0.028 * k + r() * 0.056;
    const [x, , z] = root(h, 0), y = h + 0.132 + r() * 0.07, X = x + l * cos(a), Z = z + l * sin(a);
    if (lod === 1 || lod === 2) {
      if (lod === 1) {
        m.tube([[x, h, z, 0.053], [X, y, Z, 0.061], [X, y + 0.1, Z, 0]], 3, shade, (u) => min(1, 0.16 + u * 1.12), still);
        for (let j = 0; j < 5; j++) {
          const fan = (b: number) => m.v(X + 0.117 * cos(b), y + 0.129 + sin(3 * b) * 0.04, Z + 0.117 * sin(b), 1, 0.89);
          m.tri(m.v(X, y - 0.015, Z, 0.78, 0.56), fan(a + j * tau / 5), fan(a + (j + 1) * tau / 5));
        }
      }
      else m.tube([[0, 0.02, 0, 0.1], [X, y + 0.122, Z, 0]], 3, shade, (u) => 0.29 + u * 0.71, still);
      continue;
    }
    m.tube([[x, h, z, 0.052], [x + 0.55 * l * cos(a), h + 0.078, z + 0.55 * l * sin(a), 0.04], [X, y, Z, 0.028], [X, y + 0.051, Z, 0]],
      6, shade, (u) => 0.22 + 0.52 * u, still);
    for (let j = 0; j < 4; j++) {
      const b = j * 2.4 + a, d = j ? 0.078 : 0.012, ex = X + cos(b) * d, ez = Z + sin(b) * d, ey = y + (j ? 0.045 : 0.105) + 0.041 * florets();
      m.tube([[X, y - 0.026, Z, 0.026], [ex, ey, ez, 0.021], [ex, ey + 0.032, ez, 0]], 3, shade, (u) => 0.48 + u * 0.51, still);
      for (let n = 0; n < 10; n++) {
        const c = n * 2.4 + b, w = 0.013 + florets() * 0.011, reach = 0.068 * Math.sqrt(n / 10);
        const px = ex + reach * cos(c), py = ey + 0.059 - reach * 0.65 + 0.027 * florets(), pz = ez + reach * sin(c);
        const foot = m.v(ex, ey - 0.019, ez, 0.66, 0.55);
        const tip = (a: number, t: number) => m.v(px + w * cos(a), py + 0.012 * sin(a + n), pz + w * sin(a), 1.24, t);
        const A = tip(c, 0.46), B = tip(c + 2.09, 1), C = tip(c - 2.09, 0.92);
        m.tri(foot, A, B); m.tri(foot, B, C); m.tri(foot, C, A);
        if (n === 0) m.tri(A, C, B);
      }
    }
  }
  for (let i = base; i < m.s.length; i++) m.w[i] = max(0, m.p[i * 3 + 1]) ** 1.3;
}

function leather(m: Mesh, v: number, lod: number, o: number) {
  // Rolled rim folds back into a shallow central depression.
  const profile = [[0.2, -0.1], [0.16, 0.14], [0.14, 0.31], [0.24, 0.39], [0.38, 0.43], [0.46, 0.49],
    [0.475, 0.54], [0.45, 0.57], [0.4, 0.56], [0.32, 0.51], [0.21, 0.49], [0.11, 0.485], [0, 0.48]];
  const pick = lod === 1 ? [0, 2, 4, 6, 9, 12] : lod === 2 ? [0, 6, 12] : profile.map((_, i) => i);
  lathe(m, [48, 11, 6][lod], pick.length - 1, (i, a) => {
    const k = pick[i], [w, y] = profile[k], f = sin(a * (4 + v) + o + w * 4) + 0.41 * sin(9 * a + o);
    const h = y + w * w * (0.32 * f + 0.18 * sin(a)), d = w * (1 + 0.103 * sin(3 * a) - 0.078 * f);
    return m.v(d * cos(a) + y * 0.13, h, d * sin(a), 0.78 + 0.085 * f + (k >= 6 ? 0.19 : -0.16), 0.09, max(0, h) * 0.66);
  });
}

function whip(m: Mesh, v: number, lod: number, r: () => number) {
  const steps = [20, 2, 1][lod];
  for (let k = 0; k < (lod === 2 ? 2 : 3); k++) {
    const a = k * 2.4 + v, h = 0.76 + 0.35 * r(), bend = 0.22 + 0.18 * r(), path: Point[] = [];
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, d = 0.044 + t * bend, b = a + t * (0.38 + 0.25 * v) + 0.28 * sin(t * 6 + k);
      path.push([d * cos(b), t * h - 0.065 + 0.046 * sin(t * 5), d * sin(b), 0.016 * (1 - 0.64 * t) * (lod ? 1.36 : 1)]);
    }
    m.tube(path, lod ? 3 : 6, shade, (t) => t * 0.62, (t) => t * t);
  }
}

function sponges(m: Mesh, v: number, lod: number, o: number, barrel: boolean, r: () => number) {
  const count = barrel ? 1 : 4;
  const profile = barrel ? [[0.56, -0.12], [0.75, 0.09], [0.95, 0.28], [1, 0.48], [0.96, 0.67], [0.83, 0.84],
    [0.79, 0.93], [0.74, 0.955], [0.66, 0.94], [0.61, 0.88], [0.6, 0.7], [0.46, 0.38], [0, 0.29]]
    : [[0.81, -0.12], [1, 0.34], [0.98, 0.69], [1.1, 0.94], [1, 0.976], [0.76, 0.974], [0.66, 0.94], [0.59, 0.79], [0, 0.58]];
  const pick = lod === 1 ? barrel ? [0, 2, 3, 5, 7, 9, 10, 12] : [0, 4, 8] :
    lod === 2 ? barrel ? [0, 3, 7, 12] : [0, 4, 8] : profile.map((_, i) => i);
  const sides = barrel ? [72, 7, 5, 48][lod] : [19, 7, 3][lod];
  for (let k = 0; k < count; k++) {
    if (lod === 2 && k > 1) continue;
    const b = 2.4 * k + v, lean = barrel ? 0.085 : k ? 0.309 + 0.12 * r() : 0.048;
    const h = barrel ? 0.88 + v * 0.095 : k ? 0.46 + r() * 0.23 : 0.75, w = barrel ? 0.445 : 0.101 + r() * 0.037;
    lathe(m, sides, pick.length - 1, (i, a) => {
      const q = pick[i], [rad, t] = profile[q], lip = barrel ? 7 : 4, inside = q > lip;
      const rib = sin(a * (barrel ? 14 + v : 7) + o + 1.51 * t + sin(4 * a)) * (inside ? 0.13 : 1);
      const d = w * rad * (1 + (q === lip ? 0.004 : 0.034) * rib + 0.033 * sin(3 * a + o + t) + 0.017 * sin(6 * a - 4 * t));
      const u = lean * (0.18 + t * (1.29 - 0.5 * t)), y = t * h + d * (0.054 * sin(4 * a + o) + 0.023 * cos(7 * a) - 0.73 * lean * cos(a - b));
      const sh = inside ? max(0.14, (barrel ? 0.92 : 0.98) - (q - lip) * 0.24) : 0.7 + 0.38 * t + 0.097 * rib;
      return m.v(u * cos(b) + d * cos(a), y, u * sin(b) + d * sin(a), sh, q === lip ? (lod === 2 ? 0.12 : lod === 1 ? 0.43 : 0.77) : q === lip - 1 ? 0.17 : 0, barrel ? 0 : max(0, y * 0.12));
    });
  }
}

export const KINDS = ['massive', 'brain', 'branching', 'table', 'finger', 'anemone', 'cucumber', 'starfish', 'clam', 'rubble', 'boulder', 'plates', 'tabletop', 'fan', 'soft', 'whip', 'barrel', 'tubes', 'knob', 'shelf'] as const;
/** Hard corals, which fish graze on. */
export const GRAZED = new Set<Kind>(['massive', 'brain', 'branching', 'table', 'finger', 'boulder', 'plates', 'tabletop']);
export type Kind = (typeof KINDS)[number];
// Three growth habits for each of the two soft genera. Share identical
// prototypes in the paired slots for kinds with just one genus.
export const VARIANTS = 6;

/** `level`: 0 = finest. */
export function buildForm(kind: Kind, variant: number, level: number): Proto {
  const m = new Mesh(), r = rng(KINDS.indexOf(kind) * 97 + variant * 13 + 5), o = variant * 17.3 + KINDS.indexOf(kind) * 5.1;
  // Level 3 is a smaller tessellation of the close model, for pieces under a metre.
  if (kind === 'anemone') {
    const count = [30, 14, 0][level];
    dome(m, level > 1 ? 2 : 1, level ? 6 : 9, () => 0.26, level > 1 ? 0.22 : 0.12, (_a, h) => 0.75 + 0.2 * h, (_a, h) => (level > 1 ? Math.min(1, h * 1.6) : 0));
    for (let k = 0; k < count; k++) {
      // tentacles in rings from the rim to the mouth, leaning outwards
      const ring = Math.sqrt((k + 0.5) / count), a = k * 2.399963 + variant, R = 0.24 * ring, len = 0.13 + 0.09 * r(), lean = 0.25 + ring * 0.9;
      const dx = Math.cos(a) * Math.sin(lean), dz = Math.sin(a) * Math.sin(lean), dy = Math.cos(lean), x = Math.cos(a) * R, z = Math.sin(a) * R, y = 0.12 * Math.cos((ring * Math.PI) / 2) + 0.01;
      m.tube([[x, y, z, 0.022], [x + dx * len * 0.55, y + dy * len * 0.55, z + dz * len * 0.55, 0.018], [x + dx * len * 0.95, y + dy * len * 0.95, z + dz * len * 0.95, 0.024], [x + dx * len * 1.08, y + dy * len * 1.08, z + dz * len * 1.08, 0]].filter((_, n) => !level || n !== 1) as [number, number, number, number][], 3,
        (t) => 0.8 + 0.3 * t, (t) => 0.55 + 0.45 * t, (t) => 0.25 + 0.75 * t, k);
    }
  } else if (kind === 'cucumber') {
    const n = [9, 5, 3][level], sides = [6, 4, 3][level], pts: [number, number, number, number][] = [];
    for (let k = 0; k <= n; k++) { const t = k / n, x = (t - 0.5) * 0.9; pts.push([x, 0.085 + 0.012 * Math.sin(t * 9 + o), 0.05 * Math.sin(t * 2.6 + o), k === n ? 0 : 0.1 * Math.sin(Math.PI * (0.08 + 0.87 * t)) ** 0.6]); }
    pts.unshift([-0.47, 0.08, pts[0][2], 0.02]);
    m.tube(pts, sides, (t) => 0.75 + 0.5 * noise(t * 14 + o, 2), (t) => Math.max(0, noise(t * 23 + o, 7) - 0.55) * 2, () => 0);
  } else if (kind === 'starfish') {
    const n = [4, 2, 1][level], centre = m.v(0, 0.06, 0, 1.05, 0.2), arms = 5; const first: number[][] = [], last: number[][] = [];
    for (let a = 0; a < arms; a++) {
      const ang = (a / arms) * Math.PI * 2 + variant, c = Math.cos(ang), s = Math.sin(ang), curl = 0.25 * (r() - 0.5); let prev: number[] = [];
      for (let k = 0; k <= n; k++) {
        const t = k / n, d = 0.1 + 0.4 * t, w = 0.085 * (1 - t) ** 0.7 + 0.012, x = c * d - s * curl * t * t * 0.4, z = s * d + c * curl * t * t * 0.4;
        const row = [m.v(x - s * w, 0, z + c * w, 0.7, 0), m.v(x, 0.055 * (1 - 0.6 * t), z, 1.05, 0.15 + 0.3 * noise(d * 20, a)), m.v(x + s * w, 0, z - c * w, 0.7, 0)];
        if (k) { m.quad(prev[0], row[0], row[1], prev[1]); m.quad(prev[1], row[1], row[2], prev[2]); } else first.push(row);
        prev = row;
      }
      last.push(prev);
    }
    for (let a = 0; a < arms; a++) { const b = (a + 1) % arms; m.tri(centre, first[a][0], first[a][1]); m.tri(centre, first[a][1], first[a][2]); m.tri(centre, first[b][2], first[a][0]); }
  } else if (kind === 'rubble') {
    // dead coral and rubble that a patch of reef stands on: a low mound whose rim dips into the sand
    const segs = [12, 8, 5][level], centre = m.v(0, 0.022, 0, 0.8 + 0.3 * noise(o, 3), 0), inner: number[] = [], outer: number[] = [];
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), R = 0.5 * (0.7 + 0.6 * noise(c * 1.7 + o, sn * 1.7 + 4));
      if (level < 2) inner.push(m.v(c * R * 0.62, 0.016 + 0.012 * noise(c * 4 + o, sn * 4), sn * R * 0.62, 0.65 + 0.55 * noise(c * 5 + o, sn * 5 + 2), 0.12 * noise(c * 9, sn * 9 + o)));
      outer.push(m.v(c * R, -0.02, sn * R, 1, 0.9));
    }
    for (let j = 0; j < segs; j++) { const k = (j + 1) % segs; if (level < 2) { m.tri(centre, inner[k], inner[j]); m.quad(inner[j], inner[k], outer[k], outer[j]); } else m.tri(centre, outer[k], outer[j]); }
    const out = m.done(); out.drape = true; return out;
  } else if (kind === 'clam') {
    // giant clam: two fluted shells that gape, and the mantle between their lips
    const ribs = [10, 5, 3][level], lips: number[][] = [[], []], mantle: number[][] = [[], []];
    for (const side of [0, 1]) {
      const sg = side ? 1 : -1, hinge = m.v(0, 0.02, sg * 0.03, 0.6, 0); let prevLip = -1, prevMid = -1;
      for (let k = 0; k <= ribs; k++) {
        const t = k / ribs, a = (t - 0.5) * 2.2, flute = (k % 2 ? 0.05 : -0.02) * (level > 1 ? 0 : 1), x = Math.sin(a) * 0.5, up = Math.cos(a) * 0.42;
        const mid = m.v(x * 0.6, up * 0.55, sg * (0.2 + flute * 0.5), 0.75 + 0.25 * (k % 2), 0), lip = m.v(x, up + 0.02 + flute, sg * (0.15 + flute), 0.95, 0);
        if (k) { if (side) { m.tri(hinge, mid, prevMid); m.quad(prevMid, mid, lip, prevLip); } else { m.tri(hinge, prevMid, mid); m.quad(prevMid, prevLip, lip, mid); } }
        prevLip = lip; prevMid = mid; lips[side].push(lip);
        mantle[side].push(m.v(x * 0.96, up - 0.01 + flute * 0.6, sg * (0.1 + flute * 0.5), 0.9 + 0.3 * noise(t * 9 + o, side), 1, 0.15));
      }
    }
    for (let k = 0; k < ribs; k++) {
      const mid0 = m.v((mantle[0][k] && m.p[mantle[0][k] * 3]) * 0.9, m.p[mantle[0][k] * 3 + 1] - 0.05, 0, 0.5, 1), mid1 = m.v(m.p[mantle[0][k + 1] * 3] * 0.9, m.p[mantle[0][k + 1] * 3 + 1] - 0.05, 0, 0.5, 1);
      m.quad(mantle[0][k], mantle[0][k + 1], mid1, mid0); m.quad(mid0, mid1, mantle[1][k + 1], mantle[1][k]);
    }
  } else {
    const cap = kind === 'soft' && variant >= 3;
    switch (kind) {
      case 'massive': case 'boulder': case 'brain': case 'knob': case 'shelf': mound(m, kind, variant, level, o); break;
      case 'tabletop': case 'table': acropora(m, variant, level, o, r); break;
      case 'plates': scrolls(m, variant, level, o); break;
      case 'branching': case 'finger': thicket(m, variant, level, kind === 'finger', r); break;
      case 'fan': gorgonian(m, variant, level, o, r); break;
      case 'soft': if (cap) leather(m, variant - 3, level, o); else carnation(m, variant, level, r); break;
      case 'whip': whip(m, variant, level, r); break;
      case 'barrel': case 'tubes': sponges(m, variant, level, o, kind === 'barrel', r); break;
    }
    const out = m.done();
    out.rock = kind === 'knob' || kind === 'shelf';
    out.lit = kind === 'finger' || kind === 'branching' || kind === 'tabletop' || kind === 'table' ? 0.16 : kind === 'fan' ? (level === 1 || level === 2 ? 0.81 : 0.73) : kind === 'whip' ? 0.53 : kind === 'soft' ? (cap ? 0.21 : 0.52) : kind === 'plates' ? 0.17 : 0;
    out.skin = kind === 'brain' ? 0.5 : kind === 'plates' ? 0.7 : kind === 'boulder' || kind === 'massive' ? 0.3 :
      kind === 'fan' || kind === 'whip' || kind === 'soft' ? 1 : kind === 'barrel' || kind === 'tubes' ? 0.85 : 0.1;
    if (!level && out.idx.length > 3600) out.small = buildForm(kind, variant, 3);
    return out;
  }
  return m.done();
}

// A coarse sample can miss an entire outer branch. Match the footprint
// and crown once per prototype, before any chunk jobs. Transform normals
// by the inverse scale. A shelf grows below its origin, so keep its depth.
function fit(p: Proto, big: Proto) {
  const xz = big.radius / p.radius, y = big.height > 0.12 ? big.height / p.height : 1;
  for (let i = 0; i < p.pos.length; i += 3) {
    p.pos[i] *= xz; p.pos[i + 1] *= y; p.pos[i + 2] *= xz;
    const a = p.nor[i], b = p.nor[i + 1] * xz / y, c = p.nor[i + 2];
    const length = Math.sqrt(a * a + b * b + c * c) || 1;
    p.nor[i] = a / length; p.nor[i + 1] = b / length; p.nor[i + 2] = c / length;
  }
  p.radius = big.radius;
  p.height *= y;
}

let cache: Proto[][][] | null = null;
/** All shapes, indexed by kind, variant and level. */
export const forms = () => (cache ??= KINDS.map(k => {
  const models = Array.from({ length: k === 'soft' ? VARIANTS : VARIANTS / 2 }, (_, v) => [0, 1, 2].map(l => buildForm(k, v, l)));
  for (const [big, mid, far] of models) {
    if (big.skin === undefined) continue;
    fit(mid, big); fit(far, big);
    if (big.small) fit(big.small, big);
  }
  return k === 'soft' ? models : models.flatMap(p => [p, p]);
}));

/** Body and second colours that each kind comes in, sRGB. */
export const PALETTE: Record<Kind, [number, number][]> = {
  massive: [[0xb09a52, 0xd9c98a], [0x8f8a5a, 0xc9c090], [0x9a86a8, 0xcfc0da], [0xa8764a, 0xd8b088]],
  brain: [[0x7d8a4a, 0xb8c070], [0xa08848, 0xd0c080], [0x6a8a7a, 0xa8c8b0]],
  branching: [[0x947651, 0xe0cfab], [0x847555, 0xd9cfb5], [0x806958, 0xc6adca], [0x9d865c, 0xe5dcbd], [0x677758, 0xcacfb1]],
  table: [[0x8a7858, 0xe0d4b0], [0x76805a, 0xd0dca8], [0x8a6a78, 0xe8c8d8]],
  finger: [[0x88694e, 0xd6b99a], [0x91865a, 0xede1bc], [0x76657e, 0xc4aebd]],
  anemone: [[0x8a3a8a, 0xd8cf9a], [0xb04a5a, 0xcfd8a0], [0x4a5ab0, 0xe0d0a8]],
  cucumber: [[0x1c1a18, 0xcfc4a8], [0x6a4a3a, 0xd8c8a8]],
  starfish: [[0x2456c8, 0x5a8af0], [0xc8482a, 0xf0a060]],
  clam: [[0xb8ae98, 0x1f6fe0], [0xb0a690, 0x2ab080], [0xbab09c, 0x7a3ac0], [0xb4aa94, 0xc09a2a]],
  rubble: [[0x6b6650, 0xd9d2bd], [0x5e5f49, 0xd9d2bd], [0x776d55, 0xd9d2bd], [0x62594d, 0xd9d2bd]],
  boulder: [[0x9a8a58, 0xc4b88c], [0x857f5c, 0xb8b28e], [0x8f7a5a, 0xc0aa88], [0x7c8468, 0xb0b896], [0xa0906a, 0xcfc29c], [0x8c8296, 0xbcb4c4]],
  plates: [[0x8a7a56, 0xc2b68e], [0x767c5c, 0xaeb490], [0x94805c, 0xc8b68c], [0x7d7466, 0xb4aa9a], [0x8c747a, 0xc0a8ae], [0x5f7f86, 0x9cbcc0]],
  tabletop: [[0x8a7858, 0xcabf9c], [0x7a7c5c, 0xb9bf9a], [0x8c7a68, 0xc8b8a4], [0x847078, 0xc4b0b8], [0x6d7f8c, 0xb8c8d4]],
  fan: [[0x923f2c, 0xd6804f], [0x956031, 0xd49d58], [0x80485a, 0xbe8890], [0xac7a31, 0xdabe72], [0x753e66, 0xab709a]],
  soft: [[0xb99674, 0xac4a54], [0xb6a178, 0xc37242], [0xb59687, 0x944d79], [0xcab478, 0xd2983b], [0xc39379, 0xc84f43]],
  whip: [[0x6a7040, 0xb4b870], [0x8a7a5a, 0xd0c8a4], [0x94503a, 0xd08a64]],
  barrel: [[0x74503e, 0xa47c60], [0x6a5a4a, 0xa09078], [0x80606a, 0xb0909a]],
  tubes: [[0xa08a3c, 0xd4c070], [0x8a6a4a, 0xc0a078], [0x70537e, 0xac91ac], [0xb0623a, 0xdc9c6c], [0x4a849c, 0x8cc4d4]],
  knob: [[0xf0f0f0, 0xf0f0f0], [0xd8d8d8, 0xd8d8d8]],
  shelf: [[0xf0f0f0, 0xf0f0f0], [0xdcdcdc, 0xdcdcdc]],
};
