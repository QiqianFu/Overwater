import { FULL, START, swellHeight } from './swell';
import { CELL, type Heightfield } from '../heightfield';

// The sea is a closed-form function of place, depth and time. The same formulas run in three places and must agree to the
// frame: the vertex and fragment shaders of the water (surf.ts), the shader of the sand (wet and dry), and this file for
// everything on the CPU (swimmer, fish, boats, sound). Change them together.
//
// The surf follows web-ocean-3d's its Surf.ts (MIT, see THIRD_PARTY.md): numbered crests whose phase is the travel
// time to the shore, and a swash front whose crossing times invert in closed form, so that sand knows how long ago it was
// last covered without any history buffer. Different here: the travel time is not derived from a nominal beach slope but
// marched over the real depth grid (`bakeSurf`), because a lagoon floor is flat for hundreds of metres.

export const GRAVITY = 9.81;
/** Seconds between two waves on the beach. */
export const PERIOD = 4.6;
/** Seconds of travel from the shore over which the shore waves exist. */
export const TAU_MAX = 12;
/** Share of a period the swash front spends on the sand, and the warp that makes the uprush faster than the backwash. */
export const SWASH_SPAN = 0.86, SWASH_SKEW = 0.7;
/** The surface of the swash sheet leans this far towards the sand below it. */
export const SHEET_LEAN = 0.25;
/** Bores that the ocean swell sends over the reef rim: period, and metres between them on the rim. */
export const RIM_PERIOD = 7.3, RIM_LENGTH = 17, RIM_HEIGHT = 0.26, RIM_REACH = 10;
/** Seconds in which the film of water on the sand drains, and in which damp sand dries. */
export const FILM_SECONDS = 1.7, DAMP_SECONDS = 14;

/** One sine of the open water: kx, kz in radians per metre, speed in radians per second, height in metres. */
export interface Sine { kx: number; kz: number; w: number; a: number; length: number }
const sine = (length: number, a: number, angle: number, depth: number): Sine => {
  // the swell runs to the north-east, like the trade wind of the plants
  const k = (2 * Math.PI) / length, d = angle + 0.62;
  return { kx: Math.cos(d) * k, kz: -Math.sin(d) * k, w: Math.sqrt(GRAVITY * k * Math.tanh(k * depth)), a, length };
};
/** Swell and wind chop on the reef flat. Lengths and headings share no common multiple, so the pattern never repeats. */
export const LAGOON: Sine[] = [
  sine(11.3, 0.021, 0.35, 1.2), sine(7.1, 0.017, -0.29, 1.2), sine(4.3, 0.011, 0.93, 1.2),
  sine(2.9, 0.0075, -0.77, 1.2), sine(1.73, 0.0045, 1.71, 1.2), sine(1.07, 0.0028, 0.13, 1.2),
];
/** The swell outside the reef. */
export const OCEAN: Sine[] = [sine(43, 0.2, 0.5, 40), sine(27.1, 0.13, 0.17, 40), sine(16.7, 0.08, 0.97, 40), sine(9.3, 0.04, -0.4, 40)];
/** Depths between which the lagoon set gives way to the ocean set. */
export const DEEP = [2.6, 9];

/** Slow change of the arrival time along the shore, in periods: the whole coast is not hit by one wave at once. */
export const ALONG = [{ kx: 0.0102, kz: 0.0067, a: 1.5, p: 1.3 }, { kx: -0.019, kz: 0.024, a: 0.5, p: 4.1 }];
export const along = (x: number, z: number) => ALONG[0].a * Math.sin(x * ALONG[0].kx + z * ALONG[0].kz + ALONG[0].p) + ALONG[1].a * Math.sin(x * ALONG[1].kx + z * ALONG[1].kz + ALONG[1].p);

const fract = (v: number) => v - Math.floor(v), clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** A number in 0..1 for each wave. Kept to small products so that 32-bit floats on the GPU give the same value. */
export const hash = (n: number) => fract(fract(n * 0.61803) * 7.31 + 0.137);

/** Height of wave number `n` in metres, trough to crest, before it breaks: sets of five or six, 10 to 35 cm. */
export const waveHeight = (n: number) => 0.1 + 0.25 * clamp01(0.5 + 0.3 * Math.sin((n * 2 * Math.PI) / 5.5) + 0.2 * Math.sin((n * 2 * Math.PI) / 13.7 + 1) + 0.16 * (hash(n) - 0.5));
/** Tongues along the front of one wave, a few to twenty metres apart, different for every wave. */
export const lobes = (n: number, x: number, z: number) => {
  const h = hash(n + 0.5) * 6.283;
  return 1 + 0.2 * Math.sin(x * 0.31 + z * 0.19 + h) + 0.13 * Math.sin(x * -0.83 + z * 1.07 + h * 3) + 0.07 * Math.sin(x * 2.3 + z * 1.9 + h * 5);
};
/** How high above the mean sea level wave `n` climbs the sand at a place. Hunt: it grows with the root of the wave height. */
export const runup = (n: number, x: number, z: number) => 0.52 * Math.sqrt(waveHeight(n)) * lobes(n, x, z) - 0.04;
/** Height of the front of the swash, `u` periods after its wave reached the shoreline. */
export const swashFront = (u: number, reach: number) => (u < SWASH_SPAN ? reach * Math.sin(Math.PI * Math.pow(u / SWASH_SPAN, SWASH_SKEW)) : 0);

export interface SurfField {
  /** Square of the seconds a wave still travels from here to the shoreline; the square is nearly linear near the shore. */
  sigma: Float32Array;
  /** Metres inward from deep water. Negative values encode offshore exposure. */
  rim: Float32Array;
}

/** Fast marching: arrival times of a front that starts at the seeded cells and moves at 1 / slowness. */
function march(f: Heightfield, time: Float32Array, slowness: (k: number) => number, limit: number) {
  const { nx, nz } = f, done = new Uint8Array(nx * nz), heapT: number[] = [], heapK: number[] = [];
  const push = (t: number, k: number) => {
    let i = heapT.length; heapT.push(t); heapK.push(k);
    while (i > 0) { const p = (i - 1) >> 1; if (heapT[p] <= t) break; heapT[i] = heapT[p]; heapK[i] = heapK[p]; i = p; }
    heapT[i] = t; heapK[i] = k;
  };
  const pop = () => {
    const k = heapK[0], t = heapT.pop()!, q = heapK.pop()!, n = heapT.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heapT[c + 1] < heapT[c]) c++; if (heapT[c] >= t) break; heapT[i] = heapT[c]; heapK[i] = heapK[c]; i = c; }
      heapT[i] = t; heapK[i] = q;
    }
    return k;
  };
  for (let k = 0; k < nx * nz; k++) if (time[k] < Infinity) push(time[k], k);
  while (heapT.length) {
    const t = heapT[0], k = pop();
    if (done[k] || t > time[k]) continue;
    done[k] = 1; if (t > limit) break;
    const i = k % nx, j = (k - i) / nx;
    for (let d = 0; d < 4; d++) {
      const a = i + (d === 0 ? 1 : d === 1 ? -1 : 0), b = j + (d === 2 ? 1 : d === 3 ? -1 : 0), m = b * nx + a;
      if (a < 0 || b < 0 || a >= nx || b >= nz || done[m]) continue;
      const s = slowness(m) * CELL; if (!(s < Infinity)) continue;
      const tx = Math.min(a > 0 ? time[m - 1] : Infinity, a < nx - 1 ? time[m + 1] : Infinity), tz = Math.min(b > 0 ? time[m - nx] : Infinity, b < nz - 1 ? time[m + nx] : Infinity);
      const lo = Math.min(tx, tz), hi = Math.max(tx, tz);
      const v = hi - lo >= s ? lo + s : (lo + hi + Math.sqrt(2 * s * s - (hi - lo) ** 2)) / 2;
      if (v < time[m]) { time[m] = v; push(v, m); }
    }
  }
}

/** Works out, once, how long a wave travels to the beach from every place near it, over the real depths. */
export function bakeSurf(f: Heightfield): SurfField {
  const n = f.nx * f.nz, tau = new Float32Array(n).fill(Infinity), rim = new Float32Array(n).fill(Infinity);
  // On the first metres the bed falls at 1 in 8, where the time to the shoreline is 2 sqrt(x / (g slope)).
  for (let k = 0; k < n; k++) { if (f.shore[k] >= 0) tau[k] = 0; else if (f.shore[k] > -3.2) tau[k] = 1.806 * Math.sqrt(-f.shore[k]); }
  march(f, tau, (k) => (f.shore[k] > -3.2 ? Infinity : 1 / Math.sqrt(GRAVITY * Math.max(0.08, -f.height[k]))), TAU_MAX + 1);
  // The deep water starts where the bed, evened out over some 25 m, falls below 8 m: the ledges and gullies of the reef
  // slope would otherwise give the line on which the swell breaks every one of their corners.
  const R = 6, capped = Float32Array.from(f.height, (h) => Math.max(-16, Math.min(0, h))), rows = new Float32Array(n), even = new Float32Array(n);
  for (const [from, to, step, count] of [[capped, rows, 1, f.nx], [rows, even, f.nx, f.nz]] as const) for (let k = 0; k < n; k++) {
    const at = step === 1 ? k % f.nx : Math.floor(k / f.nx); let sum = 0, m = 0;
    for (let d = -R; d <= R; d++) if (at + d >= 0 && at + d < count) { sum += from[k + d * step]; m++; }
    to[k] = sum / m;
  }
  for (let k = 0; k < n; k++) if (even[k] < -8) rim[k] = 0;
  march(f, rim, (k) => (even[k] < -8 ? Infinity : 1), 70);
  const sigma = new Float32Array(n);
  for (let k = 0; k < n; k++) { sigma[k] = Math.min(TAU_MAX, tau[k]) ** 2; rim[k] = rim[k] === 0 ? -smooth(START, FULL, f.slope.out[k]) : Math.min(70, rim[k]); }
  return { sigma, rim };
}

/** The sea on the CPU. Cheap: one call reads three grid cells and a few sines. */
export class SeaModel {
  /** Seconds on the clock of the sea, as drawn by the last frame. */
  time = 0;
  /** 0 = flat sea. */
  strength = 1;
  constructor(readonly field: Heightfield, readonly surf: SurfField) {}

  private grid(v: Float32Array, x: number, z: number) {
    const f = this.field, a = Math.max(0, Math.min(f.nx - 1.001, (x - f.x0) / CELL)), c = Math.max(0, Math.min(f.nz - 1.001, (z - f.z0) / CELL));
    const i = Math.floor(a), j = Math.floor(c), k = j * f.nx + i, u = a - i, w = c - j;
    return (v[k] * (1 - u) + v[k + 1] * u) * (1 - w) + (v[k + f.nx] * (1 - u) + v[k + f.nx + 1] * u) * w;
  }
  exposure(x: number, z: number) { return Math.max(0, -this.grid(this.surf.rim, x, z)); }
  /** Phase of the waves at the shoreline beside a place: the whole part numbers the wave, the fraction is its age in periods. */
  phase(x: number, z: number, t = this.time) { return t / PERIOD + along(x, z); }

  /** Height of the water surface above the mean sea level, in metres. Meaningless under dry land. */
  height(x: number, z: number, t = this.time) {
    const rim = this.grid(this.surf.rim, x, z), s = this.strength;
    if (rim <= -1) return s * swellHeight(x, z, t);
    const bed = this.field.at(x, z), depth = Math.max(0, -bed);
    // open water: the lagoon set fades out towards the waterline and gives way to the ocean set over deep water
    const out = smooth(DEEP[0], DEEP[1], depth), calm = smooth(0, 0.9, depth) * (1 - out);
    let y = 0;
    if (calm > 0) for (const w of LAGOON) y += w.a * calm * Math.sin(x * w.kx + z * w.kz - t * w.w);
    if (out > 0) for (const w of OCEAN) y += w.a * out * Math.sin(x * w.kx + z * w.kz - t * w.w);
    const tau = Math.sqrt(this.grid(this.surf.sigma, x, z)), base = this.phase(x, z, t);
    if (tau < TAU_MAX && depth > 0) y += shoreWave(base + tau / PERIOD, tau, depth, 0).y;
    if (rim < 0) y += (swellHeight(x, z, t) - y) * -rim;
    if (rim > 0 && rim < 60 && depth < 8) y += rimBore(t / RIM_PERIOD - rim / RIM_LENGTH + along(z, x) * 0.6, rim, 0).y;
    // the sheet that runs up the sand
    if (bed > -0.8) {
      const front = swashFront(fract(base), runup(Math.floor(base), x, z));
      if (front > 0.004) y = Math.max(y, front - Math.max(0, front - bed) * SHEET_LEAN);
    }
    return y * s;
  }

  /** Slope of the surface: dy/dx and dy/dz. */
  slope(x: number, z: number, t = this.time): [number, number] {
    const e = 0.25, h = this.height(x, z, t);
    return [(this.height(x + e, z, t) - h) / e, (this.height(x, z + e, t) - h) / e];
  }

  /**
   * The edge of the water on the beach nearest to a place, right now: where it is, how high above the mean sea level the
   * front stands, whether it is rising, and the number of the wave that drives it. Null far from any beach.
   */
  runupEdge(x: number, z: number, t = this.time) {
    const f = this.field; let px = x, pz = z, front = 0, n = 0, u = 0;
    for (let i = 0; i < 6; i++) {
      const s = f.shoreAt(px, pz); if (Math.abs(s) > 55) return null;
      const base = this.phase(px, pz, t); n = Math.floor(base); u = base - n; front = swashFront(u, runup(n, px, pz)) * this.strength;
      const gx = (f.shoreAt(px + 1, pz) - f.shoreAt(px - 1, pz)) / 2, gz = (f.shoreAt(px, pz + 1) - f.shoreAt(px, pz - 1)) / 2, g = Math.hypot(gx, gz) || 1;
      // the sand climbs at about 1 in 8 at the waterline; step along the gradient of the shore distance until the sand is as high as the front
      const miss = (front - f.at(px, pz)) / 0.125, step = Math.max(-12, Math.min(12, i === 0 ? -s + front / 0.125 : miss * 0.8));
      px += (gx / g) * step; pz += (gz / g) * step;
      if (i > 0 && Math.abs(miss) < 0.05) break;
    }
    return { x: px, z: pz, height: front, wave: n, age: u * PERIOD, rising: u < SWASH_SPAN * 0.3715 };
  }
}

/** Height and foam of the waves that run to the beach. `soft` widens the crest where the mesh is too coarse to hold it. */
export function shoreWave(phase: number, tau: number, depth: number, soft: number) {
  const n = Math.round(phase), s = phase - n, tall = waveHeight(n) * smooth(TAU_MAX, TAU_MAX * 0.4, tau);
  // a wave cannot stand taller than about 0.78 of the depth: from there on it breaks and shrinks with the water
  const limit = 0.6 * depth + 0.015, a = Math.min(tall * 0.62, limit) * smooth(0, 0.45, tau), broken = smooth(1.15, 0.8, limit / Math.max(0.01, tall * 0.62));
  // crests steepen and lean forward as the water shoals; the front (s < 0) is the steep side
  const shoal = smooth(1.3, 0.25, depth), w = Math.max(soft, (0.2 - 0.1 * shoal) * (s < 0 ? 1 - 0.45 * shoal : 1)), bump = Math.exp(-((s / w) ** 2));
  return { y: a * (bump - 0.2), crest: bump, broken, n, s, a };
}

/** Bores on the reef rim. `rim` is metres inward from the deep water. */
export function rimBore(phase: number, rim: number, soft: number) {
  const n = Math.round(phase), s = phase - n, set = 0.55 + 0.45 * hash(n + 0.25);
  const a = RIM_HEIGHT * set * smooth(0, 4, rim) * Math.exp(-rim / RIM_REACH), w = Math.max(soft, s < 0 ? 0.075 : 0.16), bump = Math.exp(-((s / w) ** 2));
  return { y: a * (bump - 0.15), crest: bump, a, s, set };
}
