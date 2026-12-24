import type { P2 } from './layout';

/**
 * Long outlines such as the shoreline are asked about millions of times while the island is built. Their edges are sorted once:
 * into strips by z for `inside`, and into runs of neighbours with a box around each for the distance. The answers are the same
 * to the last bit as from going through all the edges.
 */
interface Edges { n: number; z0: number; step: number; strips: Int32Array[]; /** Four numbers per edge j -> i, i = 0 being the one that closes the ring. */ e: Float64Array; boxes: Float64Array }
const RUN = 6, LONG = 24, known = new WeakMap<P2[], Edges>();
function edges(poly: P2[]) {
  let k = known.get(poly); if (k && k.n === poly.length) return k;
  const n = poly.length, e = new Float64Array(n * 4), boxes = new Float64Array(Math.ceil(n / RUN) * 4); let z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) { const [ax, az] = poly[(i || n) - 1], [bx, bz] = poly[i]; e.set([ax, az, bx, bz], i * 4); z0 = Math.min(z0, bz); z1 = Math.max(z1, bz); }
  const count = Math.min(512, n * 2), step = (z1 - z0) / count || 1, lists: number[][] = Array.from({ length: count }, () => []), at = (z: number) => Math.max(0, Math.min(count - 1, Math.floor((z - z0) / step)));
  for (let i = 0; i < n; i++) { const a = e[i * 4 + 1], b = e[i * 4 + 3]; if (a !== b) for (let s = at(Math.min(a, b)); s <= at(Math.max(a, b)); s++) lists[s].push(i); }
  for (let r = 0; r * RUN < n; r++) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    // the closing edge is not part of an open line: it is looked at by itself
    for (let i = Math.max(1, r * RUN); i < Math.min(n, (r + 1) * RUN); i++) for (const o of [0, 2]) { const x = e[i * 4 + o], z = e[i * 4 + o + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, z); y1 = Math.max(y1, z); }
    boxes.set([x0, x1, y0, y1], r * 4);
  }
  known.set(poly, (k = { n, z0, step, strips: lists.map((l) => Int32Array.from(l)), e, boxes })); return k;
}

export function inside(poly: P2[], x: number, z: number) {
  let c = false;
  if (poly.length >= LONG) {
    const k = edges(poly), strip = k.strips[Math.floor((z - k.z0) / k.step)] ?? (z >= k.z0 ? k.strips[k.strips.length - 1] : undefined), { e } = k; if (!strip) return false;
    for (let s = 0; s < strip.length; s++) {
      const o = strip[s] * 4, bx = e[o], bz = e[o + 1], ax = e[o + 2], az = e[o + 3];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c;
    }
    return c;
  }
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c;
  }
  return c;
}

export function segmentDistance(ax: number, az: number, bx: number, bz: number, x: number, z: number) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

export function lineDistance(points: P2[], x: number, z: number, closed = false) {
  let d = Infinity;
  if (points.length >= LONG) {
    const { n, e, boxes } = edges(points), near = (i: number) => { const o = i * 4; d = Math.min(d, segmentDistance(e[o], e[o + 1], e[o + 2], e[o + 3], x, z)); };
    if (closed) near(0);
    const gap = (o: number) => { const u = Math.max(boxes[o] - x, 0, x - boxes[o + 1]), v = Math.max(boxes[o + 2] - z, 0, z - boxes[o + 3]); return u * u + v * v; };
    const run = (r: number) => { for (let i = Math.max(1, r * RUN); i < Math.min(n, (r + 1) * RUN); i++) near(i); };
    let first = 0, least = Infinity; const runs = boxes.length / 4;
    for (let r = 0; r < runs; r++) { const g = gap(r * 4); if (g < least) { least = g; first = r; } }
    run(first);
    // a hair of tolerance: the box test must never lose the nearest edge to rounding
    for (let r = 0; r < runs; r++) if (r !== first && gap(r * 4) < d * d * 1.000001 + 1e-9) run(r);
    return d;
  }
  for (let i = closed ? 0 : 1; i < points.length; i++) {
    const a = points[(i || points.length) - 1], b = points[i];
    d = Math.min(d, segmentDistance(a[0], a[1], b[0], b[1], x, z));
  }
  return d;
}

/** Distance to the outline, positive inside. */
export const signedDistance = (poly: P2[], x: number, z: number) => (inside(poly, x, z) ? 1 : -1) * lineDistance(poly, x, z, true);

export const area = (poly: P2[]) => Math.abs(poly.reduce((s, [x, z], i) => { const [u, v] = poly[(i + 1) % poly.length]; return s + x * v - u * z; }, 0)) / 2;

export function bounds(points: P2[]) {
  const b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const [x, z] of points) { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); }
  return b;
}

/** A rectangle on the ground, turned by `angle` about +y as three.js does. */
export interface Rect { x: number; z: number; angle: number; w: number; d: number }

/** Distance from a rectangle, negative inside. */
export function rectDistance(r: Rect, x: number, z: number) {
  const c = Math.cos(r.angle), s = Math.sin(r.angle), dx = x - r.x, dz = z - r.z;
  const u = Math.abs(dx * c - dz * s) - r.w / 2, v = Math.abs(dx * s + dz * c) - r.d / 2;
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0);
}

export const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Points along a polyline: position, direction and distance from the start. */
export function walkLine(points: P2[], step: number) {
  const out: { x: number; z: number; dx: number; dz: number; s: number }[] = [];
  let s0 = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i], L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const n = Math.max(1, Math.ceil(L / step));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n, dx: (bx - ax) / L, dz: (bz - az) / L, s: s0 + (L * k) / n });
    s0 += L;
  }
  return out;
}
