import { offline } from './offline';
import * as THREE from 'three/webgpu';
import { texture, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { rng } from '../spike/geometry';

/** Smooth value noise in 0..1 that repeats every `period` cells. */
export function makeNoise(seed: number, period = 256) {
  const r = rng(seed), v = Float32Array.from({ length: period * period }, () => r());
  const w = (i: number) => ((i % period) + period) % period;
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
    const p = v[w(j) * period + w(i)], q = v[w(j) * period + w(i + 1)], s = v[w(j + 1) * period + w(i)], z = v[w(j + 1) * period + w(i + 1)];
    return (p + (q - p) * u) * (1 - t) + (s + (z - s) * u) * t;
  };
}

/**
 * One tiling noise texture, computed at start, that every material samples. Mipmaps keep the detail from shimmering far away.
 * r = cloudy, g = medium grain, b = streaks along v, a = fine grain. All average about 0.5.
 */
export const noiseTexture = (() => {
  const n = 256, data = new Uint8Array(n * n * 4);
  const layers = [8, 16, 32, 64, 128].map((p, i) => ({ p, f: makeNoise(31 + i, p) }));
  const fbm = (u: number, v: number, from: number, count: number) => {
    let s = 0, a = 1, t = 0;
    for (let i = from; i < from + count; i++) { s += a * layers[i].f(u * layers[i].p, v * layers[i].p); t += a; a *= 0.55; }
    return s / t;
  };
  const streak = makeNoise(77, 64), streak2 = makeNoise(78, 128), grain = rng(5);
  const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = i / n, v = j / n, k = (j * n + i) * 4;
    data[k] = byte((fbm(u, v, 0, 4) - 0.5) * 1.7 + 0.5);
    data[k + 1] = byte((fbm(u, v, 2, 3) - 0.5) * 1.6 + 0.5);
    data[k + 2] = byte((0.6 * streak(u * 64, v * 4) + 0.4 * streak2(u * 128, v * 8) - 0.5) * 1.4 + 0.5);
    data[k + 3] = byte(0.5 + (grain() - 0.5) * 0.9);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = offline.on ? 16 : 4;
  t.needsUpdate = true;
  return t;
})();

/** Samples the noise texture; `scale` is the number of repeats per metre. */
export const noiseAt = (p: Node<'vec2'>, scale: number, offset = 0) => texture(noiseTexture, p.mul(scale).add(vec2(offset)));

const once = <T>(make: () => T) => { let v: T | undefined; return () => (v ??= make()); };
const tiling = (data: Uint8Array, n: number, srgb = false, anisotropy = 8) => {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = offline.on ? 16 : anisotropy;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};
/** Slopes -dh/du and -dh/dv of a tiling height map in metres whose side is `size` metres, as bytes: 128 = level, `range` = steepest slope stored. */
function slopes(h: Float32Array, n: number, size: number, range: number, out: Uint8Array, channel: number) {
  const k = n / size / 2 / range, w = (i: number) => (i + n) % n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = (h[j * n + w(i - 1)] - h[j * n + w(i + 1)]) * k, dz = (h[w(j - 1) * n + i] - h[w(j + 1) * n + i]) * k, o = (j * n + i) * 4 + channel;
    out[o] = Math.max(0, Math.min(255, Math.round(128 + dx * 127))); out[o + 1] = Math.max(0, Math.min(255, Math.round(128 + dz * 127)));
  }
}

export const SAND_DETAIL = { size: 3.2, range: 1 }, SAND_RELIEF = { size: 13.7, range: 0.5 }, DEBRIS = { size: 2.71 };

/**
 * Small forms of loose sand, as slopes; mipmaps flatten them once they are smaller than a pixel.
 * r, g = wind ripples, about 10 cm apart, crests across u. b, a = soft footprints, in trails that cross each other.
 */
export const sandDetailTexture = once(() => {
  const n = 512, S = SAND_DETAIL.size, data = new Uint8Array(n * n * 4), ripple = new Float32Array(n * n), feet = new Float32Array(n * n);
  const w1 = makeNoise(41, 3), w2 = makeNoise(42, 7), w3 = makeNoise(43, 5), w4 = makeNoise(44, 23);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = i / n, v = j / n;
    // crests wander and now and then fork where the warp stretches them
    const phase = 2 * Math.PI * (30 * u + 1.5 * (w1(u * 3, v * 3) - 0.5) + 0.7 * (w2(u * 7, v * 7) - 0.5) + 0.12 * (w4(u * 23, v * 23) - 0.5));
    ripple[j * n + i] = 0.0045 * (0.45 + 0.75 * w3(u * 5, v * 5)) * Math.sin(phase + 0.55 * Math.sin(phase));
  }
  const r = rng(12), px = S / n;
  const dent = (x: number, z: number, a: number, long: number, wide: number, deep: number, rim: number) => {
    const R = Math.ceil((Math.max(long, wide) * 2.6) / px), ci = Math.round(x / px), cj = Math.round(z / px), c = Math.cos(a), s = Math.sin(a);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const dx = (ci + i) * px - x, dz = (cj + j) * px - z, q = ((dx * c + dz * s) / long) ** 2 + ((dz * c - dx * s) / wide) ** 2;
      // a dish with a low pushed-up rim around it
      feet[((cj + j + 4 * n) % n) * n + ((ci + i + 4 * n) % n)] += -deep * Math.exp(-q * 1.4) + rim * Math.exp(-((Math.sqrt(q) - 1.55) ** 2) * 5);
    }
  };
  for (let t = 0; t < 9; t++) {
    let x = r() * S, z = r() * S, a = r() * 6.283;
    const stride = 0.6 + r() * 0.14, deep = 0.012 + r() * 0.014;
    for (let k = 0, steps = 9 + Math.floor(r() * 8); k < steps; k++) {
      a += (r() - 0.5) * 0.3; x += Math.cos(a) * stride; z += Math.sin(a) * stride;
      const side = k % 2 ? 0.1 : -0.1, fx = x - Math.sin(a) * side, fz = z + Math.cos(a) * side, turn = a + (k % 2 ? 0.14 : -0.14);
      dent(fx - Math.cos(turn) * 0.085, fz - Math.sin(turn) * 0.085, turn, 0.055, 0.045, deep * 1.1, deep * 0.22); // heel
      dent(fx + Math.cos(turn) * 0.05, fz + Math.sin(turn) * 0.05, turn, 0.085, 0.058, deep, deep * 0.28); // ball
    }
  }
  // older prints that wind and feet have blurred into shallow dishes
  for (let k = 0; k < 46; k++) dent(r() * S, r() * S, r() * 6.283, 0.13 + r() * 0.08, 0.08 + r() * 0.05, 0.007 + r() * 0.008, 0.002);
  slopes(ripple, n, S, SAND_DETAIL.range, data, 0); slopes(feet, n, S, SAND_DETAIL.range, data, 2);
  return tiling(data, n);
});

/** Mounds and dishes of 0.5 to 5 m, too small for the height grid. r, g = slopes, b = height, a = unrelated cloudy noise. */
export const sandReliefTexture = once(() => {
  const n = 256, data = new Uint8Array(n * n * 4), h = new Float32Array(n * n);
  const layers = [3, 6, 12, 25].map((p, i) => ({ p, f: makeNoise(51 + i, p), a: [0.05, 0.03, 0.014, 0.006][i] })), other = [4, 9, 17].map((p, i) => ({ p, f: makeNoise(61 + i, p) }));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = i / n, v = j / n, k = j * n + i;
    for (const l of layers) h[k] += l.a * (l.f(u * l.p, v * l.p) - 0.5) * 2;
    data[k * 4 + 2] = Math.max(0, Math.min(255, Math.round(128 + h[k] * 1400)));
    data[k * 4 + 3] = Math.max(0, Math.min(255, Math.round(255 * (0.5 + 0.8 * other.reduce((s, l, q) => s + (l.f(u * l.p, v * l.p) - 0.5) * [0.55, 0.3, 0.15][q], 0) * 1.6))));
  }
  slopes(h, n, SAND_RELIEF.size, SAND_RELIEF.range, data, 0);
  return tiling(data, n);
});

/**
 * What the sea and the trees leave on the sand: coral rubble, shell, dry leaves, twigs and weed. rgb = colour.
 * a = rank of the piece, 0 where there is none: showing ranks above 1 - d shows the share d of all pieces.
 */
export const debrisTexture = once(() => {
  const n = 512, data = new Uint8Array(n * n * 4), r = rng(77);
  const put = (x: number, y: number, long: number, wide: number, a: number, color: number, rank: number, vein = 0) => {
    const R = Math.ceil(Math.max(long, wide)) + 1, c = Math.cos(a), s = Math.sin(a), q = Math.max(1, Math.round(rank * 255));
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const u = (i * c + j * s) / long, v = (j * c - i * s) / wide, d = u * u + v * v;
      if (d > 1) continue;
      const k = (((Math.round(y) + j + 4 * n) % n) * n + ((Math.round(x) + i + 4 * n) % n)) * 4, shade = (vein && Math.abs(v) < 0.22 ? 1.25 : 1) * (0.86 + 0.28 * (0.5 - v * 0.5 - u * 0.2));
      data[k] = Math.min(255, ((color >> 16) & 255) * shade); data[k + 1] = Math.min(255, ((color >> 8) & 255) * shade); data[k + 2] = Math.min(255, (color & 255) * shade); data[k + 3] = q;
    }
  };
  const pick = (list: number[]) => list[Math.floor(r() * list.length)];
  // `most` caps the rank: large pieces rank low, so they show only where debris is dense, and thin litter is all small bits
  const piece = (long: number, wide: number, colors: number[], most = 1, vein = 0) => {
    const x = r() * n, y = r() * n, a = r() * 6.283, rank = 0.03 + r() * (most - 0.03);
    put(x + 1.2, y + 1.4, long + 0.6, wide + 0.6, a, 0x8f8672, rank); // its shadow on the sand
    put(x, y, long, wide, a, pick(colors), rank, vein);
  };
  // one texel is about 5 mm; sizes are skewed towards the small end
  for (let i = 0; i < 80; i++) piece(4 + r() * r() * 9, 1.6 + r() * 2.8, [0x7d5a34, 0x94703f, 0x5e4630, 0xa98a4e, 0x6f6a3a, 0x4d3b2a], 0.72, 1); // leaves
  for (let i = 0; i < 70; i++) piece(3 + r() * r() * 12, 0.5 + r() * 0.6, [0x4d4033, 0x66533b, 0x3f3a2f, 0x7a6849], 0.8); // twigs, weed
  for (let i = 0; i < 30; i++) piece(1.5 + r() * 2, 1.2 + r() * 1.6, [0x4f4537, 0x5d4d38, 0x41443a], 0.8); // husk and weed clumps
  for (let i = 0; i < 1100; i++) { const k = r() * r(); piece(0.6 + k * 3.2, 0.5 + k * 2, [0xe4ddcf, 0xc9c2b3, 0xb1aa9b, 0x9d968a, 0xd8c7b0, 0x8b8478, 0x6e6558]); } // coral rubble and grit
  for (let i = 0; i < 220; i++) piece(0.8 + r() * r() * 2, 0.7 + r() * 1.1, [0xe9cfc2, 0xd9a58c, 0xf0e6dc, 0xb98a6a, 0xcbb7c0]); // shell
  return tiling(data, n, true, 4);
});
