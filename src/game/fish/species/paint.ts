import type { Paint } from './build';

export type RGB = [number, number, number];
export const hex = (h: number): RGB => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
export const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** 1 inside a band of half width w around c, with a soft edge. */
export const band = (x: number, c: number, w: number, soft = 0.012) => 1 - ss(w - soft, w + soft, Math.abs(x - c));
export const out = (c: RGB, shine = 0): Paint => [c[0], c[1], c[2], shine];
const fr = (x: number) => x - Math.floor(x);
export const rand = (i: number, j: number) => fr(Math.sin(i * 127.1 + j * 311.7) * 43758.5453);
/** Smooth noise in 0..1. */
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (rand(i, j) * (1 - u) + rand(i + 1, j) * u) * (1 - v) + (rand(i, j + 1) * (1 - u) + rand(i + 1, j + 1) * u) * v;
}
/** Round spots on a jittered grid: 1 inside a spot. */
export function spots(x: number, y: number, size: number, share = 1) {
  const i = Math.floor(x), j = Math.floor(y); let m = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    if (rand(i + a + 31, j + b + 7) > share) continue;
    const cx = i + a + 0.25 + 0.5 * rand(i + a, j + b), cy = j + b + 0.25 + 0.5 * rand(j + b + 13, i + a), r = size * (0.6 + 0.5 * rand(i + a + 5, j + b + 3));
    m = Math.max(m, 1 - ss(r * 0.75, r, Math.hypot(x - cx, y - cy)));
  }
  return m;
}
/** Edges of overlapping scales: 1 on an edge. */
export function scales(u: number, v: number, nu: number, nv: number) {
  const row = Math.floor(v * nv), x = fr(u * nu + (row % 2) * 0.5), y = fr(v * nv);
  return ss(0.72, 1, Math.hypot((x - 0.5) * 1.6, y * 0.9 + 0.1));
}
