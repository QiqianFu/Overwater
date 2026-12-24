import type { BirdShape, P2 } from './build';
import { t } from '../../world/language';

export type BirdId = 'heron' | 'tern' | 'frigate' | 'koel' | 'waterhen' | 'turnstone' | 'bat';
export interface Species {
  id: BirdId; name: string; latin: string; shape: BirdShape;
  /** Distance over all, for choosing the detail level. */ size: number;
  /** Wing beats per second, their size in radians, share of the time in level flight with beating wings, and the angle at which the wings are held in a glide. */
  beat: number; stroke: number; flapping: number; hold: number;
  /** Level flight in m/s. */ speed: number;
  /** Walking in m/s, and the length of one step at that speed. */ walk: number; step: number;
  /** How close somebody who walks may come before it looks up, walks off and flies off, in metres. */ alert: number; shy: number; flush: number;
  /** Farther than this it is not drawn. */ far: number;
  /**
   * The legs in the air, in seconds and shares of the way from standing (0) to stretched out behind or tucked under the tail (1).
   * After the push-off they trail by `hang`, start to fold at `wait` and are away `fold` later. Before landing they begin to come
   * down at `lower[0]` before touchdown and hang straight from `lower[1]` on.
   */
  gear: { hang: number; wait: number; fold: number; lower: [number, number] };
}

const mix = (a: number, b: number, t: number) => { t = Math.max(0, Math.min(1, t)); const c = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t); return (c(16) << 16) | (c(8) << 8) | c(0); };
const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Pseudo-random but fixed speckle. */
const grain = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const k = (ax: number, ay: number, bx: number, by: number, h: number, w: number) => ({ a: [ax, ay] as P2, b: [bx, by] as P2, h, w });
/** An edge through points at equal distances along the span. */
const edge = (...p: number[]) => (s: number) => { const n = p.length - 1, i = Math.min(n - 1, Math.floor(s * n)), u = s * n - i, a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(n, i + 2)]; return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a))); };

/** Grey heron, Ardea cinerea: 90-98 cm, span 1.55-1.95 m. */
const heron: BirdShape = {
  hip: 0.58, bend: [0.13, 0.66],
  body: [k(-0.31, 0.445, -0.32, 0.585, 0.012, 0.018), k(-0.22, 0.495, -0.22, 0.592, 0.05, 0.042), k(-0.1, 0.55, -0.1, 0.592, 0.085, 0.066), k(0.02, 0.605, 0.02, 0.59, 0.095, 0.072), k(0.11, 0.655, 0.12, 0.59, 0.07, 0.056), k(0.165, 0.7, 0.19, 0.592, 0.035, 0.032)],
  bodyPaint: (t, f) => mix(mix(0x8d969d, 0xe9e8e3, step(1.5, 2.3, f)), 0x24272b, step(0.35, 0.6, t) * step(1.95, 2.15, f) * step(2.55, 2.35, f) * 0.85),
  neck: [k(0.09, 0.64, 0.12, 0.59, 0.06, 0.05), k(0.165, 0.705, 0.225, 0.565, 0.045, 0.036), k(0.225, 0.775, 0.3, 0.57, 0.03, 0.026), k(0.222, 0.85, 0.315, 0.62, 0.0225, 0.021), k(0.192, 0.925, 0.262, 0.652, 0.0205, 0.0185), k(0.197, 0.99, 0.262, 0.678, 0.022, 0.019), k(0.243, 1.028, 0.318, 0.69, 0.028, 0.0215), k(0.297, 1.027, 0.375, 0.686, 0.0165, 0.0135), k(0.352, 1.013, 0.43, 0.675, 0.009, 0.0075), k(0.422, 0.992, 0.5, 0.659, 0.0014, 0.0014)], head: 6,
  neckPaint: (t, f) => {
    const n = t * 9;
    if (n > 6.72) return mix(mix(0xa88a4a, 0xc9a55a, step(1, 2.4, f)), 0x6b5a34, step(8.2, 9, n) * 0.5);
    const stripe = step(5.35, 5.7, n) * step(0.25, 0.5, f) * step(1.5, 1.15, f), dashes = step(2.55, 2.85, f) * step(1.2, 1.8, n) * step(5.4, 5, n) * (Math.sin(n * 17) > -0.1 ? 1 : 0.15);
    return mix(mix(mix(0x9aa2a8, 0xf3f1ec, step(0.5, 1.7, f + n * 0.22 - 0.25) + step(5, 5.6, n)), 0x1d2023, stripe), 0x2a2c30, dashes * 0.9);
  },
  eye: { forward: 0.012, up: 0.004, r: 0.0062, iris: 0xf0c828, pupil: 0x050505 },
  wing: {
    a: [0.125, 0.665, 0.05], b: [0.12, 0.625, 0.055], span: 0.8, lead: edge(0.03, 0.055, 0.075, 0.05, 0.01, -0.06, -0.2), trail: edge(-0.24, -0.27, -0.28, -0.275, -0.29, -0.31, -0.27),
    fold: { length: 0.46, low: 0.066, high: 0.099, width: 0.079, slope: 0.46 }, feathers: 22, slots: 0.62, elbow: 0.42, droop: -0.16, through: 0.1,
    upper: (s, c) => { const flight = Math.max(step(0.5, 0.62, c) * step(0.05, 0.2, s), step(0.56, 0.66, s)); return mix(mix(mix(0x8f989f, 0xa9b1b6, c * 1.4), 0x2b3036, flight), 0xeceae4, step(0.09, 0, c) * step(0.3, 0.5, s) * step(0.62, 0.55, s)); },
    lower: (s, c) => mix(0x8b9298, 0x4a4f55, Math.max(step(0.5, 0.65, c), step(0.55, 0.7, s))),
    rest: (s, c) => mix(mix(mix(0x868f96, 0x9ea6ac, c), 0x23272c, step(0.66, 0.8, s) * step(0.75, 0.55, c)), 0x202327, step(0.09, 0.02, s) * step(0.45, 0.3, c)),
  },
  tail: { a: [-0.27, 0.465], b: [-0.29, 0.59], slopeA: 0.5, length: 0.15, narrow: 0.028, wide: 0.075, fork: 0, feathers: 6, upper: () => 0x868f97, lower: () => 0xa4abb0, through: 0.05 },
  legs: { side: 0.032, a: [[-0.03, 0.56], [-0.005, 0.44], [-0.02, 0.31], [-0.012, 0.16], [0, 0.012]], b: [[-0.12, 0.575], [-0.24, 0.57], [-0.37, 0.565], [-0.52, 0.56], [-0.66, 0.555]], r: [0.036, 0.014, 0.0078, 0.0056, 0.0062], color: (t) => mix(0xd9d9d4, mix(0x9b8654, 0x7d6c48, step(0.5, 0.9, t)), step(0.17, 0.27, t)), toe: 0.085, toeColor: 0x7a6a48 },
  ribbons: [
    { a: [[0.2, 1.035], [0.13, 1.0], [0.085, 0.94]], b: [[0.275, 0.698], [0.2, 0.69], [0.13, 0.672]], width: 0.008, color: 0x15171a, z: 0.004, neck: 1 }, { a: [[0.2, 1.032], [0.14, 0.99], [0.105, 0.925]], b: [[0.275, 0.695], [0.2, 0.682], [0.15, 0.662]], width: 0.007, color: 0x15171a, z: -0.004, neck: 1 },
    ...[-1, 0, 1].map((i) => ({ a: [[0.2, 0.735], [0.208 + i * 0.008, 0.66], [0.185 + i * 0.012, 0.575]] as P2[], b: [[0.24, 0.55], [0.17, 0.52], [0.09, 0.515 + i * 0.004]] as P2[], width: 0.013, color: 0xe8e8e4, z: i * 0.014, neck: 0 })),
    ...[-1, 1].map((i) => ({ a: [[-0.05, 0.62], [-0.18, 0.55], [-0.31, 0.445]] as P2[], b: [[-0.05, 0.66], [-0.18, 0.645], [-0.31, 0.612]] as P2[], width: 0.012, color: 0xc4c9cc, z: i * 0.05, neck: 0 })),
  ],
};

/** Black-naped tern, Sterna sumatrana: 30-35 cm with long tail streamers, span 66 cm; breeds in the Maldives. */
const tern: BirdShape = {
  hip: 0.06, bend: [0.055, 0.07],
  body: [k(-0.1, 0.055, -0.105, 0.06, 0.004, 0.005), k(-0.05, 0.06, -0.05, 0.06, 0.021, 0.018), k(0, 0.064, 0, 0.06, 0.028, 0.024), k(0.045, 0.068, 0.045, 0.06, 0.023, 0.021), k(0.075, 0.073, 0.075, 0.061, 0.014, 0.014)],
  bodyPaint: (_, f) => mix(0xd4dbdf, 0xffffff, step(0.8, 1.6, f)),
  neck: [k(0.05, 0.068, 0.05, 0.06, 0.02, 0.018), k(0.075, 0.08, 0.077, 0.063, 0.016, 0.0145), k(0.097, 0.088, 0.102, 0.064, 0.0165, 0.0135), k(0.119, 0.086, 0.124, 0.061, 0.0075, 0.006), k(0.158, 0.079, 0.163, 0.055, 0.0008, 0.0008)], head: 2,
  neckPaint: (t, f) => (t * 4 > 2.8 ? 0x14151a : mix(0xffffff, 0x101114, step(1.0, 1.25, t * 4) * step(2.6, 2.4, t * 4) * step(1.35, 1.2, f) * step(0.75 * step(1.3, 1.9, t * 4) - 0.12, 0.75 * step(1.3, 1.9, t * 4) + 0.02, f))),
  eye: { forward: 0.006, up: 0.003, r: 0.0032, iris: 0x0d0b0a, pupil: 0x050505 },
  wing: {
    a: [0.05, 0.075, 0.02], b: [0.045, 0.07, 0.018], span: 0.32, lead: edge(0.008, 0.03, 0.042, 0.03, 0.005, -0.035, -0.095), trail: edge(-0.07, -0.062, -0.05, -0.05, -0.06, -0.078, -0.1),
    fold: { length: 0.22, low: 0.019, high: 0.03, width: 0.027, slope: 0.12 }, feathers: 18, slots: 0.12, elbow: 0.4, droop: -0.12, through: 1.35,
    upper: (s, c) => mix(0xc9d1d7, 0xb6bfc6, step(0.6, 1, s) * (1 - c)), lower: () => 0xffffff,
  },
  tail: { a: [-0.09, 0.056], b: [-0.092, 0.06], slopeA: 0.05, length: 0.15, narrow: 0.012, wide: 0.045, fork: 0.62, feathers: 6, upper: () => 0xf4f7f8, lower: () => 0xffffff, through: 0.6 },
  legs: { side: 0.01, a: [[-0.005, 0.045], [-0.002, 0.022], [0, 0.003]], b: [[-0.03, 0.045], [-0.05, 0.044], [-0.07, 0.044]], r: [0.004, 0.0022, 0.002], color: () => 0x17171a, toe: 0.014, toeColor: 0x17171a },
};

/** Lesser frigatebird, Fregata ariel: about 75 cm, span 1.75-1.9 m, the lightest load on its wings of all birds. */
const frigate: BirdShape = {
  hip: 0.1, bend: [0.13, 0.11],
  body: [k(-0.2, 0.1, -0.2, 0.1, 0.008, 0.012), k(-0.1, 0.1, -0.1, 0.1, 0.045, 0.04), k(0.01, 0.1, 0.01, 0.1, 0.06, 0.052), k(0.1, 0.1, 0.1, 0.1, 0.045, 0.04), k(0.16, 0.105, 0.16, 0.103, 0.028, 0.026)],
  bodyPaint: (t, f) => mix(0x26272d, 0xe4e0d8, step(1.75, 2.1, f) * step(0.42, 0.55, t) * step(0.98, 0.85, t)),
  neck: [k(0.12, 0.1, 0.12, 0.1, 0.04, 0.035), k(0.17, 0.11, 0.17, 0.108, 0.027, 0.024), k(0.215, 0.118, 0.215, 0.115, 0.03, 0.023), k(0.255, 0.113, 0.255, 0.11, 0.013, 0.011), k(0.31, 0.105, 0.31, 0.102, 0.007, 0.006), k(0.335, 0.092, 0.335, 0.089, 0.0015, 0.0015)], head: 2,
  neckPaint: (t, f) => (t * 5 > 2.75 ? 0x9a9ba4 : mix(0x23242a, 0x6d2a24, step(2.5, 2.9, f) * 0.5)),
  eye: { forward: 0.01, up: 0.005, r: 0.006, iris: 0x1a1310, pupil: 0x050505 },
  wing: {
    a: [0.09, 0.13, 0.04], b: [0.08, 0.125, 0.04], span: 0.89, lead: edge(0.02, 0.09, 0.15, 0.13, 0.05, -0.08, -0.26), trail: edge(-0.12, -0.08, -0.035, -0.05, -0.12, -0.2, -0.285),
    fold: { length: 0.5, low: 0.04, high: 0.062, width: 0.058, slope: 0.1 }, feathers: 22, slots: 0.12, elbow: 0.36, droop: -0.36, through: 0.04,
    upper: (s, c) => mix(0x24252b, 0x5e5148, step(0.12, 0.3, s) * step(0.6, 0.45, s) * step(0.5, 0.2, c)), lower: (s, c) => mix(0x2c2d33, 0xd8d4cc, step(0.1, 0.03, s) * step(0.7, 0.5, c)),
  },
  tail: { a: [-0.18, 0.1], b: [-0.18, 0.1], slopeA: 0, length: 0.36, narrow: 0.03, wide: 0.075, fork: 0.6, feathers: 6, upper: () => 0x222329, lower: () => 0x2b2c32, through: 0.04 },
};

/** Asian koel, Eudynamys scolopaceus, a male: 43 cm, glossy blue-black, pale green bill, red eye, long tail. */
const koel: BirdShape = {
  hip: 0.075, bend: [0.055, 0.1],
  body: [k(-0.09, 0.045, -0.1, 0.075, 0.012, 0.014), k(-0.045, 0.062, -0.05, 0.077, 0.036, 0.033), k(0.005, 0.08, 0, 0.078, 0.045, 0.041), k(0.05, 0.1, 0.05, 0.078, 0.038, 0.035), k(0.08, 0.12, 0.09, 0.08, 0.022, 0.022)],
  bodyPaint: (_, f) => mix(0x232c44, 0x1a1e28, step(1.2, 2.2, f)),
  neck: [k(0.045, 0.1, 0.05, 0.078, 0.034, 0.031), k(0.075, 0.128, 0.09, 0.083, 0.025, 0.023), k(0.1, 0.147, 0.12, 0.087, 0.0245, 0.0205), k(0.127, 0.147, 0.147, 0.085, 0.0125, 0.0095), k(0.147, 0.143, 0.167, 0.08, 0.008, 0.006), k(0.16, 0.133, 0.18, 0.071, 0.001, 0.001)], head: 2,
  neckPaint: (t, f) => (t * 5 > 2.75 ? mix(0x9fb08a, 0xc3cdaa, step(3, 5, t * 5)) : mix(0x263049, 0x1b202b, step(1.4, 2.4, f))),
  eye: { forward: 0.007, up: 0.003, r: 0.0046, iris: 0xc81d14, pupil: 0x050505 },
  wing: {
    a: [0.06, 0.108, 0.032], b: [0.05, 0.092, 0.03], span: 0.27, lead: edge(0.01, 0.025, 0.033, 0.025, 0.005, -0.03, -0.085), trail: edge(-0.095, -0.1, -0.1, -0.1, -0.105, -0.115, -0.11),
    fold: { length: 0.2, low: 0.032, high: 0.047, width: 0.044, slope: 0.42 }, feathers: 18, slots: 0.3, elbow: 0.42, droop: -0.08, through: 0.03,
    upper: (s, c) => mix(0x25304e, 0x1a2136, c + s * 0.3), lower: () => 0x2a2e38,
  },
  tail: { a: [-0.08, 0.05], b: [-0.09, 0.076], slopeA: 0.42, length: 0.2, narrow: 0.02, wide: 0.085, fork: -0.16, feathers: 7, upper: () => 0x1e2740, lower: () => 0x23262f, through: 0.03 },
  legs: { side: 0.016, a: [[-0.005, 0.055], [0.006, 0.028], [0, 0.003]], b: [[-0.03, 0.06], [-0.05, 0.055], [-0.07, 0.055]], r: [0.012, 0.004, 0.0035], color: (t) => (t < 0.35 ? 0x11141c : 0x59646c), toe: 0.024, toeColor: 0x59646c },
};

/** White-breasted waterhen, Amaurornis phoenicurus maldivus: 32 cm, slate above, white face and breast, rusty under the tail. */
const waterhen: BirdShape = {
  hip: 0.165, bend: [0.06, 0.18],
  body: [k(-0.1, 0.175, -0.11, 0.165, 0.014, 0.012), k(-0.055, 0.163, -0.06, 0.165, 0.042, 0.028), k(0, 0.165, 0, 0.165, 0.052, 0.035), k(0.05, 0.18, 0.05, 0.165, 0.044, 0.031), k(0.085, 0.2, 0.09, 0.168, 0.026, 0.021)],
  bodyPaint: (t, f) => mix(mix(0x39413f, 0xf6f5f0, step(1.75, 1.95, f) * step(0.28, 0.42, t)), 0xa8552a, step(1.6, 1.9, f) * step(0.34, 0.2, t)),
  neck: [k(0.05, 0.18, 0.05, 0.166, 0.04, 0.028), k(0.08, 0.213, 0.095, 0.173, 0.024, 0.019), k(0.094, 0.248, 0.135, 0.18, 0.0165, 0.0145), k(0.11, 0.272, 0.165, 0.184, 0.017, 0.0135), k(0.131, 0.271, 0.187, 0.182, 0.0082, 0.006), k(0.158, 0.264, 0.214, 0.176, 0.001, 0.001)], head: 3,
  neckPaint: (t, f) => { const n = t * 5; return n > 3.7 ? mix(mix(0xa9ab4c, 0xbdbb6c, step(4, 5, n)), 0xc2402a, step(0.8, 0.4, f) * step(4.2, 3.9, n)) : mix(0x353d3b, 0xfaf9f5, step(0.75, 1.0, f - 0.25 * step(2.6, 3.3, n) + 0.05)); },
  eye: { forward: 0.004, up: 0.0025, r: 0.0038, iris: 0x6b2416, pupil: 0x050505 },
  wing: {
    a: [0.07, 0.195, 0.028], b: [0.05, 0.185, 0.028], span: 0.22, lead: edge(0.01, 0.02, 0.025, 0.02, 0.005, -0.02, -0.055), trail: edge(-0.085, -0.095, -0.1, -0.1, -0.1, -0.1, -0.085),
    fold: { length: 0.165, low: 0.03, high: 0.05, width: 0.038, slope: 0.12 }, feathers: 16, slots: 0.2, elbow: 0.42, droop: -0.1, through: 0.05,
    upper: (_, c) => mix(0x424b47, 0x353b36, c), lower: () => 0x4a4f4c,
  },
  tail: { a: [-0.09, 0.18], b: [-0.1, 0.166], slopeA: -0.45, length: 0.065, narrow: 0.012, wide: 0.035, fork: 0, feathers: 5, upper: () => 0x323a36, lower: () => 0xa34f26, through: 0.05 },
  legs: { side: 0.019, a: [[-0.005, 0.145], [0.012, 0.105], [-0.018, 0.075], [0, 0.004]], b: [[-0.05, 0.145], [-0.08, 0.14], [-0.11, 0.135], [-0.17, 0.13]], r: [0.017, 0.0055, 0.0042, 0.0036], color: (t) => (t < 0.2 ? 0xb9b4a8 : 0xb5a63c), toe: 0.055, toeColor: 0xb0a03c },
};

/** Ruddy turnstone, Arenaria interpres, in winter plumage: 23 cm, brown and black above, white below, orange legs. */
const turnstone: BirdShape = {
  hip: 0.075, bend: [0.045, 0.085],
  body: [k(-0.075, 0.068, -0.075, 0.075, 0.007, 0.009), k(-0.038, 0.072, -0.038, 0.076, 0.028, 0.025), k(0.004, 0.078, 0.004, 0.076, 0.035, 0.031), k(0.042, 0.086, 0.044, 0.076, 0.029, 0.026), k(0.066, 0.095, 0.07, 0.078, 0.018, 0.018)],
  bodyPaint: (t, f) => mix(mix(0x5b4a3c, 0xfbfaf6, step(1.6, 1.85, f)), 0x231d1b, step(1.55, 1.75, f) * step(2.75, 2.5, f) * step(0.62, 0.75, t) * 0.95),
  neck: [k(0.04, 0.086, 0.044, 0.076, 0.026, 0.023), k(0.062, 0.102, 0.07, 0.08, 0.019, 0.017), k(0.079, 0.114, 0.092, 0.084, 0.0165, 0.014), k(0.096, 0.112, 0.109, 0.082, 0.0065, 0.005), k(0.116, 0.112, 0.129, 0.08, 0.001, 0.001)], head: 2,
  neckPaint: (t, f) => { const n = t * 4; return n > 2.75 ? 0x18171a : mix(mix(0x65554a, 0xf4f1ea, step(2.2, 2.5, f) * step(0.9, 1.4, n)), 0x2c2422, step(1.1, 1.5, f) * step(1.9, 1.5, n) * step(2.9, 2.6, f) * 0.8); },
  eye: { forward: 0.005, up: 0.003, r: 0.003, iris: 0x120d0b, pupil: 0x050505 },
  wing: {
    a: [0.045, 0.092, 0.024], b: [0.04, 0.086, 0.022], span: 0.235, lead: edge(0.006, 0.018, 0.024, 0.016, -0.004, -0.035, -0.08), trail: edge(-0.062, -0.058, -0.052, -0.055, -0.065, -0.08, -0.092),
    fold: { length: 0.135, low: 0.017, high: 0.034, width: 0.034, slope: 0.12 }, feathers: 16, slots: 0.1, elbow: 0.4, droop: -0.1, through: 0.12,
    upper: (s, c) => mix(mix(mix(0x6b5545, 0x3b2f28, grain(Math.floor(s * 12), Math.floor(c * 6)) * 0.9), 0xf6f4ee, step(0.4, 0.48, c) * step(0.62, 0.54, c) * step(0.2, 0.3, s)), 0x2a2523, step(0.62, 0.7, c) * step(0.3, 0.5, s)),
    lower: () => 0xf3f1ec, rest: (s, c) => mix(mix(0x7a6250, 0x33291f, grain(Math.floor(s * 11), Math.floor(c * 6))), 0x211c1a, step(0.75, 0.95, s)),
  },
  tail: { a: [-0.066, 0.069], b: [-0.066, 0.076], slopeA: 0.08, length: 0.05, narrow: 0.009, wide: 0.028, fork: 0, feathers: 5, upper: (_, v) => (v > 0.5 ? 0x201c1b : 0xf4f2ec), lower: () => 0xf4f2ec, through: 0.15 },
  legs: { side: 0.013, a: [[-0.002, 0.062], [0.004, 0.036], [0, 0.003]], b: [[-0.03, 0.062], [-0.05, 0.061], [-0.075, 0.06]], r: [0.009, 0.0031, 0.0027], color: (t) => (t < 0.25 ? 0xf0eee8 : 0xe0692a), toe: 0.019, toeColor: 0xd9642a },
};

/** Indian flying fox, Pteropus medius ariel: body 22 cm, span 1.2 m. At rest it hangs, head down, wrapped in its wings. */
const bat: BirdShape = {
  hip: -0.13, bend: [0.01, -0.2],
  body: [k(0, -0.035, -0.105, -0.13, 0.016, 0.02), k(0, -0.075, -0.06, -0.13, 0.037, 0.038), k(0.002, -0.125, -0.005, -0.13, 0.046, 0.046), k(0.006, -0.175, 0.045, -0.128, 0.043, 0.042), k(0.012, -0.21, 0.08, -0.124, 0.03, 0.03)],
  bodyPaint: (t, f) => mix(mix(0x3a2b23, 0x5b3e2b, step(1.2, 2.4, f)), 0xa8702f, step(0.6, 0.85, t)),
  neck: [k(0.008, -0.19, 0.06, -0.126, 0.036, 0.036), k(0.014, -0.222, 0.092, -0.12, 0.028, 0.027), k(0.026, -0.25, 0.122, -0.116, 0.025, 0.0215), k(0.048, -0.27, 0.147, -0.122, 0.0145, 0.0115), k(0.066, -0.281, 0.166, -0.128, 0.0085, 0.0075), k(0.074, -0.285, 0.174, -0.131, 0.002, 0.002)], head: 2,
  neckPaint: (t) => (t * 5 > 4.3 ? 0x17110f : mix(0xb27a35, 0x4d2f1e, step(0.9, 2, t * 5))),
  eye: { forward: 0.012, up: 0.003, r: 0.0055, iris: 0x4a2412, pupil: 0x080505 },
  wing: {
    a: [0.0, -0.205, 0.03], b: [0.045, -0.118, 0.034], span: 0.57, lead: edge(0.02, 0.075, 0.1, 0.09, 0.05, -0.02, -0.12),
    trail: (s) => { const f = [0, 0.4, 0.58, 0.78, 1], y = [-0.17, -0.2, -0.205, -0.19, -0.125]; let i = 0; while (i < 3 && s > f[i + 1]) i++; const u = (s - f[i]) / (f[i + 1] - f[i]); return y[i] + (y[i + 1] - y[i]) * u + Math.sin(Math.PI * u) * (i ? 0.045 : 0.03); },
    fold: { length: 0.17, low: 0.056, high: 0.049, width: 0.052, slope: -Math.PI / 2 }, feathers: 20, slots: 0, elbow: 0.4, droop: -0.14, through: 0.4, skin: true,
    upper: (s, c) => mix(0x3b2a21, 0x5a3d2d, Math.max(...[0.4, 0.58, 0.78].map((f) => step(0.022, 0.006, Math.abs(s - f + (1 - c) * (f - 0.38) * 0.75))), step(0.08, 0.02, c)) * 0.9),
    lower: (s, c) => mix(0x4a3529, 0x6b4a37, Math.max(...[0.4, 0.58, 0.78].map((f) => step(0.022, 0.006, Math.abs(s - f + (1 - c) * (f - 0.38) * 0.75))), step(0.08, 0.02, c))),
  },
  legs: { side: 0.017, a: [[0, -0.05], [0.004, -0.028], [0, -0.002]], b: [[-0.09, -0.132], [-0.115, -0.134], [-0.14, -0.137]], r: [0.01, 0.0055, 0.0045], color: () => 0x241813, toe: 0.012, toeColor: 0x1c1410 },
  ears: { size: 0.02, color: 0x20150f },
};

/**
 * What lives on or passes over a resort island in the Maldives. Sources: Status of common breeding and migratory birds of the Maldives
 * (OCPP / JNCC 2025) for grey heron, black-naped tern, waterhen and koel (all breeding there), frigatebirds (visitors) and
 * ruddy turnstone (common winter visitor); sizes from the standard descriptions. Beats per second are typical values for birds of that size.
 */
export const SPECIES: Species[] = [
  { id: 'heron', name: t('苍鹭', 'Grey heron'), latin: 'Ardea cinerea', shape: heron, size: 1.05, beat: 2.4, stroke: 0.62, flapping: 0.8, hold: 0.06, speed: 9.5, walk: 0.34, step: 0.26, alert: 11, shy: 6.2, flush: 3.1, far: 330, gear: { hang: 0.24, wait: 0.4, fold: 0.85, lower: [1.35, 0.5] } },
  { id: 'tern', name: t('黑枕燕鸥', 'Black-naped tern'), latin: 'Sterna sumatrana', shape: tern, size: 0.5, beat: 3.6, stroke: 0.6, flapping: 0.75, hold: 0.1, speed: 8.5, walk: 0.2, step: 0.05, alert: 8, shy: 6, flush: 5, far: 420, gear: { hang: 0, wait: 0.02, fold: 0.25, lower: [0.7, 0.3] } },
  { id: 'frigate', name: t('小军舰鸟', 'Lesser frigatebird'), latin: 'Fregata ariel', shape: frigate, size: 1.5, beat: 2.1, stroke: 0.5, flapping: 0.05, hold: 0.2, speed: 9, walk: 0, step: 0.1, alert: 0, shy: 0, flush: 0, far: 700, gear: { hang: 0, wait: 0.05, fold: 0.4, lower: [0.8, 0.3] } },
  { id: 'koel', name: t('噪鹃', 'Asian koel'), latin: 'Eudynamys scolopaceus', shape: koel, size: 0.42, beat: 5, stroke: 0.7, flapping: 0.72, hold: 0.05, speed: 9, walk: 0, step: 0.1, alert: 13, shy: 0, flush: 7.5, far: 130, gear: { hang: 0, wait: 0.03, fold: 0.32, lower: [0.7, 0.3] } },
  { id: 'waterhen', name: t('白胸苦恶鸟', 'White-breasted waterhen'), latin: 'Amaurornis phoenicurus', shape: waterhen, size: 0.32, beat: 8, stroke: 0.75, flapping: 1, hold: 0.1, speed: 7, walk: 0.42, step: 0.13, alert: 9, shy: 5.5, flush: 2.7, far: 90, gear: { hang: 0.34, wait: 0.55, fold: 0.9, lower: [1.3, 0.5] } },
  { id: 'turnstone', name: t('翻石鹬', 'Ruddy turnstone'), latin: 'Arenaria interpres', shape: turnstone, size: 0.24, beat: 8.5, stroke: 0.62, flapping: 0.85, hold: 0, speed: 11, walk: 0.5, step: 0.07, alert: 9, shy: 5.5, flush: 3.4, far: 85, gear: { hang: 0, wait: 0.02, fold: 0.26, lower: [0.75, 0.32] } },
  { id: 'bat', name: t('印度狐蝠', 'Indian flying fox'), latin: 'Pteropus medius ariel', shape: bat, size: 0.7, beat: 2.9, stroke: 0.72, flapping: 0.86, hold: 0.08, speed: 7, walk: 0, step: 0.1, alert: 11, shy: 0, flush: 5.5, far: 220, gear: { hang: 0, wait: 0, fold: 0.35, lower: [0.6, 0.15] } },
];
