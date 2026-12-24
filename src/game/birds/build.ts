import * as THREE from 'three/webgpu';

/** 0 = far, 1 = middle, 2 = near. */
export type Detail = 0 | 1 | 2;
export type P2 = readonly [number, number];
type V3 = [number, number, number];

/**
 * A knot of a tube that runs along the middle plane of the animal: where it is at rest (a) and in flight (b), forward and up
 * in metres, half its height and half its width.
 */
export interface Knot { a: P2; b: P2; h: number; w: number }
export type Paint = (t: number, around: number) => number;
export interface WingShape {
  /** Where the wing starts, at rest and in flight. */ a: V3; b: V3;
  /** Half a span without the body, and the front and back edge along it: metres forward of the shoulder, `s` from 0 at the body to 1 at the tip. */
  span: number; lead(s: number): number; trail(s: number): number;
  /** The folded wing: length towards the tail, how far it reaches below and above the shoulder line, half width of the body under it, and the slope of the back. */
  fold: { length: number; low: number; high: number; width: number; slope: number };
  feathers: number; /** Depth of the gaps between the outer feathers, as a share of the chord. */ slots: number;
  /** Share of the span where the wrist bends, and how far the hand hangs down from there while gliding (radians). */ elbow: number; droop: number;
  upper(s: number, c: number): number; lower(s: number, c: number): number;
  /** Colour of the folded wing, where it differs: most of what the open wing shows lies hidden then. */ rest?(s: number, c: number): number;
  /** 0..1: how much sunlight comes through. */ through: number; skin?: boolean;
}
export interface TailShape { a: P2; b: P2; slopeA: number; length: number; /** Half width at the end, at rest and spread. */ narrow: number; wide: number; /** How much shorter the middle is. */ fork: number; feathers: number; upper(u: number, v: number): number; lower(u: number, v: number): number; through: number }
export interface LegShape { side: number; a: P2[]; b: P2[]; r: number[]; color(t: number): number; toe: number; toeColor: number }
export interface Ribbon { a: P2[]; b: P2[]; width: number; color: number; z: number; neck: number }
export interface BirdShape {
  body: Knot[]; bodyPaint: Paint;
  /** From inside the body to the tip of the bill. `head`: the knot in the middle of the head. */
  neck: Knot[]; neckPaint: Paint; head: number;
  eye: { forward: number; up: number; r: number; iris: number; pupil: number };
  wing: WingShape; tail?: TailShape; legs?: LegShape; ribbons?: Ribbon[]; ears?: { size: number; color: number };
  /** Height of the middle of the body, about which it turns in flight. */ hip: number;
  /** The neck bends about this point. */ bend: P2;
}

function curve(p: P2[], t: number): P2 {
  const n = p.length - 1, i = Math.min(n - 1, Math.floor(t * n)), u = t * n - i, at = (k: number) => p[Math.max(0, Math.min(n, k))];
  const c = (k: 0 | 1) => { const [a, b, d, e] = [at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k]]; return b + 0.5 * u * (d - a + u * (2 * a - 5 * b + 4 * d - e + u * (3 * (b - d) + e - a))); };
  return [c(0), c(1)];
}
const along = (v: number[], t: number) => { const n = v.length - 1, i = Math.min(n - 1, Math.floor(t * n)), u = t * n - i, s = u * u * (3 - 2 * u); return v[i] + (v[i + 1] - v[i]) * s; };
const tangent = (p: P2[], t: number): P2 => { const a = curve(p, Math.max(0, t - 0.01)), b = curve(p, Math.min(1, t + 0.01)), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };

/** Collects vertices that have two places each: at rest and in flight. Normals follow from the triangles. */
class Mesh {
  a: number[] = []; b: number[] = []; tint: number[] = []; tintRest: number[] = []; anim: number[] = []; skin: number[] = []; index: number[] = [];
  private c = new THREE.Color();
  get count() { return this.a.length / 3; }
  /** anim = wing side, share of the neck, leg (signed by side; 2 = toes), light through; skin = pattern coordinates, pattern, gloss. */
  add(a: V3, b: V3, color: number, anim: [number, number, number, number], skin: [number, number, number, number], rest = color) {
    this.a.push(...a); this.b.push(...b); this.c.set(color); this.tint.push(this.c.r, this.c.g, this.c.b); this.c.set(rest); this.tintRest.push(this.c.r, this.c.g, this.c.b); this.anim.push(...anim); this.skin.push(...skin); return this.count - 1;
  }
  grid(first: number, rows: number, cols: number, flip = false) {
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const p = first + i * cols + j, q = p + 1, r = p + cols, s = r + 1; if (flip) this.index.push(p, r, q, q, r, s); else this.index.push(p, q, r, q, s, r); }
  }
  normals(v: number[]) {
    const n = new Float32Array(v.length), p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3();
    for (let i = 0; i < this.index.length; i += 3) {
      const [x, y, z] = [this.index[i] * 3, this.index[i + 1] * 3, this.index[i + 2] * 3];
      p.fromArray(v, x); q.fromArray(v, y).sub(p); r.fromArray(v, z).sub(p); q.cross(r);
      for (const k of [x, y, z]) { n[k] += q.x; n[k + 1] += q.y; n[k + 2] += q.z; }
    }
    // the two sides of the seam of a tube are the same point
    const same = new Map<string, number[]>();
    for (let i = 0; i < v.length; i += 3) { const key = `${Math.round(v[i] * 2e4)},${Math.round(v[i + 1] * 2e4)},${Math.round(v[i + 2] * 2e4)}`, l = same.get(key); if (l) l.push(i); else same.set(key, [i]); }
    for (const l of same.values()) if (l.length > 1) {
      for (const i of l) for (const j of l) if (i < j && Math.abs(this.anim[(i / 3) * 4] - this.anim[(j / 3) * 4]) < 0.5) {
        p.fromArray(n, i); q.fromArray(n, j); if (p.dot(q) <= 0) continue; // the two faces of a wing stay apart
        p.add(q); p.toArray(n, i); p.toArray(n, j);
      }
    }
    for (let i = 0; i < n.length; i += 3) { const L = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= L; n[i + 1] /= L; n[i + 2] /= L; }
    return n;
  }
}

function tube(m: Mesh, k: Knot[], rings: number, sides: number, paint: Paint, neck: (t: number) => number, pattern: (t: number) => number, gloss: (t: number) => number, scale: number) {
  const pa = k.map((q) => q.a), pb = k.map((q) => q.b), h = k.map((q) => q.h), w = k.map((q) => q.w), first = m.count;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, ca = curve(pa, t), cb = curve(pb, t), ta = tangent(pa, t), tb = tangent(pb, t), rh = Math.max(0.0008, along(h, t)), rw = Math.max(0.0008, along(w, t));
    for (let j = 0; j <= sides; j++) {
      const f = (j / sides) * Math.PI * 2, up = Math.cos(f) * rh, z = Math.sin(f) * rw;
      m.add([ca[0] - ta[1] * up, ca[1] + ta[0] * up, z], [cb[0] - tb[1] * up, cb[1] + tb[0] * up, z], paint(t, f > Math.PI ? 2 * Math.PI - f : f), [0, neck(t), 0, 0], [(j / sides) * 14, t * scale, pattern(t), gloss(t)]);
    }
  }
  m.grid(first, rings + 1, sides + 1);
  // close the thin ends
  for (const end of [0, rings]) {
    const at = first + end * (sides + 1), c = end ? k[k.length - 1] : k[0], v = m.add([...c.a, 0], [...c.b, 0], paint(end ? 1 : 0, 1.5), [0, neck(end ? 1 : 0), 0, 0], [0, 0, 0, 0]);
    for (let j = 0; j < sides; j++) if (end) m.index.push(at + j, at + j + 1, v); else m.index.push(at + j + 1, at + j, v);
  }
}

function wing(m: Mesh, w: WingShape, side: number, detail: Detail) {
  const cols = [2, 4, 8][detail], rows = [4, 11, w.feathers * 2 + 1][detail], sl = Math.sin(w.fold.slope), cl = Math.cos(w.fold.slope);
  for (const top of [true, false]) {
    const first = m.count;
    for (let i = 0; i < rows; i++) {
      const s = i / (rows - 1), notch = detail === 2 && i % 2 === 0 && i < rows - 1 ? 1 : 0;
      const lead = w.lead(s), chord = lead - w.trail(s), outer = Math.max(0, (s - 0.55) / 0.45), cut = w.skin ? 0 : notch * (0.025 + w.slots * outer ** 2.2);
      const taper = Math.sqrt(Math.min(1, 0.1 + s * 5)) * Math.sqrt(Math.max(0, 1 - s ** 2.6));
      for (let j = 0; j < cols; j++) {
        const c = j / (cols - 1), full = chord * c * (1 - cut * c), thick = (top ? 1 : -1) * 0.02 * Math.min(0.4, chord) * (1 - c) + 0.045 * chord * 4 * c * (1 - c) * (1 - 0.6 * s) + (top ? 0.0012 : -0.0012);
        const b: V3 = [w.b[0] + lead - full, w.b[1] + thick, side * (w.b[2] + s * w.span)];
        // folded: the span runs to the tail and the chord from the lower edge up to the middle of the back
        const back = w.fold.length * (s + 0.06 * Math.sin(Math.PI * c) * (1 - s)), up = (-w.fold.low + (w.fold.low + w.fold.high) * c) * taper - 0.12 * w.fold.low * s;
        // it lies around the body like a slightly larger ellipse
        const limit = (up > 0 ? w.fold.high * 1.01 : w.fold.low * 1.7) * Math.max(0.12, taper), z = w.fold.width * (0.2 + 0.8 * taper) * Math.sqrt(Math.max(0.0004, 1 - (up / limit) ** 2)) + (top ? 0.002 : 0);
        const a: V3 = [w.a[0] - cl * back - sl * up, w.a[1] - sl * back + cl * up, side * z];
        m.add(a, b, top ? w.upper(s, c) : w.lower(s, c), [side, 0, 0, w.through * (0.3 + 0.7 * c)], [s * w.feathers, c, w.skin ? 0 : 2, 0.12], w.rest?.(s, c));
      }
    }
    m.grid(first, rows, cols, (side > 0) !== top);
  }
}

function tail(m: Mesh, t: TailShape, detail: Detail) {
  const cols = [3, 5, t.feathers * 2 + 1][detail], rows = [2, 3, 4][detail], c = Math.cos(t.slopeA), s = Math.sin(t.slopeA);
  for (const top of [true, false]) {
    const first = m.count;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const v = i / (rows - 1), u = (2 * j) / (cols - 1) - 1, notch = detail === 2 && j % 2 === 0 && Math.abs(u) < 1 ? 0.05 : 0, L = t.length * (1 - t.fork * (1 - Math.abs(u) ** 1.3)) * (1 - notch) * v, d = (top ? 1 : -1) * 0.0018;
      const width = (e: number) => u * (e * (0.35 + 0.65 * v));
      const a: V3 = [t.a[0] - c * L - s * d, t.a[1] - s * L + c * d - 0.35 * t.narrow * u * u, width(t.narrow)], b: V3 = [t.b[0] - L, t.b[1] + d - 0.12 * t.wide * u * u, width(t.wide)];
      m.add(a, b, top ? t.upper(u, v) : t.lower(u, v), [0, 0, 0, t.through], [(u + 1) * 0.5 * t.feathers, 0.5 + v * 0.5, 2, 0.1]);
    }
    m.grid(first, rows, cols, !top);
  }
}

function leg(m: Mesh, l: LegShape, side: number, detail: Detail) {
  const sides = [2, 4, 7][detail], rings = [2, 6, 12][detail], first = m.count, z = side * l.side;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, a = curve(l.a, t), b = curve(l.b, t), ta = tangent(l.a, t), tb = tangent(l.b, t), r = along(l.r, t);
    for (let j = 0; j <= sides; j++) { const f = (j / sides) * Math.PI * 2, p = Math.cos(f) * r, q = Math.sin(f) * r; m.add([a[0] - ta[1] * p, a[1] + ta[0] * p, z + q], [b[0] - tb[1] * p, b[1] + tb[0] * p, z + q], l.color(t), [0, 0, side * (0.002 + t), 0], [0, t * 40, t > 0.3 ? 3 : 0, 0.15]); }
  }
  m.grid(first, rings + 1, sides + 1);
  if (!detail) return;
  const fa = l.a[l.a.length - 1], fb = l.b[l.b.length - 1], r = l.r[l.r.length - 1] * 0.8;
  for (const [angle, k] of [[0, 1], [0.6, 0.9], [-0.6, 0.9], [Math.PI, 0.55]] as const) {
    const dx = Math.cos(angle), dz = Math.sin(angle) * side, L = l.toe * k, at = m.count;
    for (const [d, w, h] of [[0, 1, 1], [0.5, 0.95, 0.9], [1, 0.3, 0.25]]) for (const [o, y] of [[-1, 0], [0, 1.7], [1, 0]]) {
      const x = dx * d * L - dz * o * r * w, zz = dz * d * L + dx * o * r * w, y1 = y * r * h + 0.002;
      m.add([fa[0] + x, fa[1] + y1, z + zz], [fb[0] - Math.abs(d * L) * 0.9 - y1, fb[1] + dz * d * L * 0.15 + o * r * w * 0.5, z + zz * 0.35], l.toeColor, [0, 0, side * 2, 0], [0, d * 12, 3, 0.15]);
    }
    m.grid(at, 3, 3, true);
  }
}

/** Place and directions of a point of a tube, for what is fixed to it. */
function frame(k: Knot[], t: number, pose: 'a' | 'b') { const p = k.map((q) => q[pose]); return { c: curve(p, t), t: tangent(p, t) }; }

export function buildBird(s: BirdShape, detail: Detail) {
  const m = new Mesh(), last = s.neck.length - 1, headT = s.head / last;
  tube(m, s.body, [4, 9, 26][detail], [4, 8, 20][detail], s.bodyPaint, () => 0, () => 1, () => 0.06, 22);
  tube(m, s.neck, [last, last * 2 + 1, last * 5][detail], [3, 7, 16][detail], s.neckPaint, (t) => Math.min(1, t / headT), (t) => (t > (s.head + 0.8) / last ? 0 : 1), (t) => (t > (s.head + 0.8) / last ? 0.35 : 0.05), 34);
  for (const side of [1, -1]) { wing(m, s.wing, side, detail); if (s.legs) leg(m, s.legs, side, detail); }
  if (s.tail) tail(m, s.tail, detail);
  if (detail) {
    const e = s.eye, w = s.neck[s.head].w;
    for (const side of [1, -1]) {
      const [fa, fb] = (['a', 'b'] as const).map((p) => frame(s.neck, headT, p)), first = m.count, n = detail === 2 ? 14 : 6;
      const rings = [[0, 1, e.pupil], [0.5, 0.86, e.pupil], [0.56, 0.8, e.iris], [0.92, 0.36, e.iris], [1.1, 0.05, 0x17130f]] as const;
      for (const [r, out, color] of rings) for (let j = 0; j <= n; j++) {
        const f = (j / n) * Math.PI * 2, x = e.forward + Math.cos(f) * r * e.r, y = e.up + Math.sin(f) * r * e.r, z = side * (w * 0.86 + out * e.r * 0.62);
        const at = (g: typeof fa): V3 => [g.c[0] + g.t[0] * x - g.t[1] * y, g.c[1] + g.t[1] * x + g.t[0] * y, z];
        m.add(at(fa), at(fb), color, [0, 1, 0, 0], [0, 0, 0, 1]);
      }
      m.grid(first, rings.length, n + 1, side > 0);
    }
    for (const r of s.ribbons ?? []) {
      const n = detail === 2 ? 7 : 3;
      for (const face of [1, -1]) {
        const first = m.count;
        for (let i = 0; i <= n; i++) { const t = i / n, a = curve(r.a, t), b = curve(r.b, t), h = r.width * (1 - t) ** 0.7 * 0.5 + 0.0004; for (const o of [-1, 1]) m.add([a[0], a[1] + o * h, r.z], [b[0], b[1] + o * h, r.z], r.color, [0, r.neck, 0, 0], [0, 0, 0, 0.1]); }
        m.grid(first, n + 1, 2, face > 0);
      }
    }
    if (s.ears) for (const side of [1, -1]) {
      const [fa, fb] = (['a', 'b'] as const).map((p) => frame(s.neck, headT, p)), z = s.ears.size, at = (g: typeof fa, x: number, y: number, q: number): V3 => [g.c[0] + g.t[0] * x - g.t[1] * y, g.c[1] + g.t[1] * x + g.t[0] * y, side * q];
      for (const flip of [false, true]) {
        const p = [[-0.4, 0.5, w * 0.35], [0.3, 0.5, w * 0.6], [-0.35, 1.7, w * 0.95]].map(([x, y, q]) => m.add(at(fa, x * z, y * z, q), at(fb, x * z, y * z, q), s.ears!.color, [0, 1, 0, 0], [0, 0, 0, 0]));
        m.index.push(p[0], p[flip ? 2 : 1], p[flip ? 1 : 2]);
      }
    }
  }
  return pack(m, s);
}

function pack(m: Mesh, s: BirdShape) {
  const g = new THREE.BufferGeometry(), n = m.count, na = m.normals(m.a), nb = m.normals(m.b), e = s.wing.elbow * s.wing.span;
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.a, 3)); g.setAttribute('normal', new THREE.BufferAttribute(na, 3));
  const STRIDE = 28, d = new Float32Array(n * STRIDE);
  for (let i = 0; i < n; i++) {
    const k = i * STRIDE; for (let c = 0; c < 3; c++) { d[k + c] = m.b[i * 3 + c]; d[k + 3 + c] = nb[i * 3 + c]; d[k + 6 + c] = m.tint[i * 3 + c]; d[k + 25 + c] = m.tintRest[i * 3 + c]; }
    for (let c = 0; c < 4; c++) { d[k + 9 + c] = m.anim[i * 4 + c]; d[k + 13 + c] = m.skin[i * 4 + c]; }
    const head = curve(s.neck.map((q) => q.a), s.head / (s.neck.length - 1));
    d.set([s.bend[0], s.bend[1], head[0], s.hip, e, s.wing.b[1], s.wing.b[2], s.wing.droop], k + 17);
  }
  const buffer = new THREE.InterleavedBuffer(d, STRIDE);
  for (const [name, size, at] of [['fly', 3, 0], ['flyNormal', 3, 3], ['tint', 3, 6], ['anim', 4, 9], ['skin', 4, 13], ['pivot', 4, 17], ['joint', 4, 21], ['tintRest', 3, 25]] as const) g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, at));
  g.setIndex(m.index); return g;
}
