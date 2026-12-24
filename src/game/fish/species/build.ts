import * as THREE from 'three/webgpu';

/** sRGB colour 0..1 and how much the spot mirrors light (silvery scales). */
export type Paint = [number, number, number, number];
export type Part = 'body' | 'tail' | 'dorsal' | 'dorsal2' | 'anal' | 'pectoral' | 'pelvic' | 'under' | 'head' | 'limb';
/** Colour of one spot. u runs from the front to the back of the part, v from its lower (or right) edge to the upper (left) one. */
export type Painter = (part: Part, u: number, v: number) => Paint;
export type P = [number, number];
export interface Fin { from: number; to: number; /** [share of the base, height] */ height: P[]; /** how far the tip trails behind its base, per unit of height */ lean: number }

/** A fish seen from the side. All lengths are in body lengths; s runs from the nose (0) to the tip of the tail (1). */
export interface SideShape {
  kind: 'side';
  /** Upper and lower outline of the body without fins, and its half width, as [s, value]. */
  top: P[]; bottom: P[]; width: P[];
  /** Where the tail fin starts. */
  body: number;
  /** Tips of the tail fin as [s, y] and the s of the notch between them. */
  tail: { upper: P; lower: P; notch: number };
  dorsal?: Fin[]; anal?: Fin[];
  /** s and height (0 belly .. 1 back) of the root, length, width at the root, splay angle and droop. */
  pectoral?: { s: number; h: number; length: number; chord: number; splay: number; droop: number };
  pelvic?: { s: number; length: number };
  eye: { s: number; h: number; r: number; iris: number };
}
/** A ray or a turtle, drawn from above. Built by its own function into the same format. */
export interface Model {
  /** Detail 2, 1, 0. Attributes: position, normal, uv (inside the tile, 0..1), anim (wave, flap, phase of the flap). */
  levels: { position: number[]; uv: number[]; anim: number[]; index: number[] }[];
  /** Triangles of the picture: three corners as x, y in the tile's own 0..1 space with the painter's u, v. */
  picture: { part: Part; x: number[]; y: number[]; u: number[]; v: number[] }[];
  eyes: { x: number; y: number; r: number; iris: number; aspect: number }[];
  /** Width over height of what the tile shows, for the catch log. */
  aspect: number;
  /** Half the height and half the width of the animal in body lengths, for keeping it inside the water. */
  halfHeight: number; halfWidth: number;
}

/** Smooth curve through points, flat beyond the ends. */
export function curve(points: P[]) {
  return (s: number) => {
    const n = points.length;
    if (s <= points[0][0]) return points[0][1];
    if (s >= points[n - 1][0]) return points[n - 1][1];
    let i = 1; while (points[i][0] < s) i++;
    const p0 = points[Math.max(0, i - 2)], p1 = points[i - 1], p2 = points[i], p3 = points[Math.min(n - 1, i + 1)];
    const t = (s - p1[0]) / (p2[0] - p1[0]), d = p2[0] - p1[0];
    // slopes of a Catmull-Rom spline, limited so that it never overshoots between two points
    let m1 = i > 1 ? (p2[1] - p0[1]) / (p2[0] - p0[0]) : (p2[1] - p1[1]) / d, m2 = i < n - 1 ? (p3[1] - p1[1]) / (p3[0] - p1[0]) : (p2[1] - p1[1]) / d;
    const k = (p2[1] - p1[1]) / d;
    if (k === 0) m1 = m2 = 0; else { m1 = Math.sign(k) * Math.min(Math.abs(m1), 3 * Math.abs(k)); m2 = Math.sign(k) * Math.min(Math.abs(m2), 3 * Math.abs(k)); if (m1 * k < 0) m1 = 0; if (m2 * k < 0) m2 = 0; }
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * d * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * d * m2;
  };
}

/** Corner of the tile that holds the picture of a fin which the side view cannot show. */
const PECTORAL = { x0: 0.005, x1: 0.105, y0: 0.015, y1: 0.135 }, PELVIC = { x0: 0.005, x1: 0.085, y0: 0.875, y1: 0.985 };
export const SWATCH = PECTORAL, SWATCH2 = PELVIC;
/** How far the wave of the body throws a point that lies s body lengths behind the nose. */
export const sway = (s: number) => 0.06 + 0.94 * Math.min(1.3, s) ** 2;

export function buildSide(sh: SideShape): Model {
  const top = curve(sh.top), bottom = curve(sh.bottom), width = curve(sh.width);
  const fins = [...(sh.dorsal ?? []).map((f, i) => ({ f, up: 1, part: (i ? 'dorsal2' : 'dorsal') as Part })), ...(sh.anal ?? []).map((f) => ({ f, up: -1, part: 'anal' as Part }))];
  const finPoint = (f: Fin, up: number, t: number, k: number): P => {
    const s = f.from + (f.to - f.from) * t, h = curve(f.height)(t) * k, edge = up > 0 ? top(s) : bottom(s);
    return [s + f.lean * h, edge + up * (h - 0.006 * (1 - k))];
  };
  // the tile shows everything from the nose to the tail tip and from the lowest to the highest fin tip
  let y0 = Infinity, y1 = -Infinity, s1 = 1;
  for (let i = 0; i <= 40; i++) { const s = (sh.body * i) / 40; y0 = Math.min(y0, bottom(s)); y1 = Math.max(y1, top(s)); }
  for (const { f, up } of fins) for (let i = 0; i <= 16; i++) { const p = finPoint(f, up, i / 16, 1); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); s1 = Math.max(s1, p[0]); }
  for (const p of [sh.tail.upper, sh.tail.lower]) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); s1 = Math.max(s1, p[0]); }
  const pad = 0.03 * (y1 - y0); y0 -= pad; y1 += pad;
  const U = (s: number) => 0.01 + (0.98 * s) / s1, V = (y: number) => (y - y0) / (y1 - y0);

  const tailPoints = (n: number) => {
    // upper lobe, notch, lower lobe: each edge bulges a little
    const a: P = [sh.body, top(sh.body)], b: P = [sh.body, bottom(sh.body)], u = sh.tail.upper, l = sh.tail.lower, mid: P = [sh.tail.notch, (u[1] + l[1]) / 2 * 0.3 + (a[1] + b[1]) / 2 * 0.7];
    const out: { p: P; u: number; v: number }[] = [];
    const span = (y: number) => (y - l[1]) / (u[1] - l[1]);
    for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + (u[0] - a[0]) * t, y = a[1] + (u[1] - a[1]) * t ** 1.25; out.push({ p: [x, y], u: (x - sh.body) / (1 - sh.body), v: span(y) }); }
    for (let i = 1; i <= n; i++) { const t = i / n, x = u[0] + (mid[0] - u[0]) * t ** 0.8, y = u[1] + (mid[1] - u[1]) * t; out.push({ p: [x, y], u: (x - sh.body) / (1 - sh.body), v: span(y) }); }
    for (let i = 1; i <= n; i++) { const t = i / n, x = mid[0] + (l[0] - mid[0]) * t ** 1.25, y = mid[1] + (l[1] - mid[1]) * t; out.push({ p: [x, y], u: (x - sh.body) / (1 - sh.body), v: span(y) }); }
    for (let i = 1; i < n; i++) { const t = i / n, x = l[0] + (b[0] - l[0]) * t, y = l[1] + (b[1] - l[1]) * (1 - (1 - t) ** 1.25); out.push({ p: [x, y], u: (x - sh.body) / (1 - sh.body), v: span(y) }); }
    out.push({ p: b, u: 0, v: span(b[1]) });
    return out;
  };

  const picture: Model['picture'] = [];
  const tri = (part: Part, pts: { p: P; u: number; v: number }[]) => picture.push({ part, x: pts.map((q) => U(q.p[0])), y: pts.map((q) => V(q.p[1])), u: pts.map((q) => q.u), v: pts.map((q) => q.v) });
  for (const { f, up, part } of fins) for (let i = 0; i < 20; i++) {
    const q = (t: number, k: number) => ({ p: finPoint(f, up, t, k), u: t, v: k }), a = q(i / 20, 0), b = q((i + 1) / 20, 0), c = q((i + 1) / 20, 1), d = q(i / 20, 1);
    tri(part, [a, b, c]); tri(part, [a, c, d]);
  }
  { const t = tailPoints(6); for (let i = 1; i + 1 < t.length; i++) tri('tail', [t[0], t[i], t[i + 1]]); }
  for (let i = 0; i < 48; i++) {
    const q = (s: number, v: number) => ({ p: [s, bottom(s) + (top(s) - bottom(s)) * v] as P, u: s / sh.body, v }), sa = (sh.body * i) / 48, sb = (sh.body * (i + 1)) / 48;
    tri('body', [q(sa, 0), q(sb, 0), q(sb, 1)]); tri('body', [q(sa, 0), q(sb, 1), q(sa, 1)]);
  }
  for (const [part, r] of [['pectoral', PECTORAL], ['pelvic', PELVIC]] as const) {
    picture.push({ part, x: [r.x0, r.x1, r.x1], y: [r.y0, r.y0, r.y1], u: [0, 1, 1], v: [0, 0, 1] }, { part, x: [r.x0, r.x1, r.x0], y: [r.y0, r.y1, r.y1], u: [0, 1, 0], v: [0, 1, 1] });
  }
  const eyeS = sh.eye.s, eyeY = bottom(eyeS) + (top(eyeS) - bottom(eyeS)) * sh.eye.h;
  const aspect = s1 / (y1 - y0);

  const levels = [2, 1, 0].map((detail) => {
    const position: number[] = [], uv: number[] = [], anim: number[] = [], index: number[] = [];
    const vert = (s: number, y: number, z: number, flap = 0, u = U(s), v = V(y)) => { position.push(0.5 - s, y, z); uv.push(u, v); anim.push(sway(s), flap, 0); return position.length / 3 - 1; };
    const rings = [16, 8, 4][2 - detail], sides = [10, 6, 4][2 - detail];
    const nose = vert(0, (top(0) + bottom(0)) / 2, 0);
    let prev: number[] = [];
    for (let i = 1; i <= rings; i++) {
      // more rings where the head curves
      const s = sh.body * (i / rings) ** 1.35, t = top(s), b = bottom(s), w = Math.max(i === rings ? 0.004 : 0.008, width(s)), ring: number[] = [];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
        // a cross-section between an ellipse and a lens; the side view always spans the full height
        ring.push(vert(s, (t + b) / 2 + ((t - b) / 2) * c, w * Math.sign(sn) * Math.abs(sn) ** (sides > 4 ? 0.85 : 1)));
      }
      for (let k = 0; k < sides; k++) {
        const k1 = (k + 1) % sides;
        if (i === 1) index.push(nose, ring[k], ring[k1]); else index.push(prev[k], ring[k], ring[k1], prev[k], ring[k1], prev[k1]);
      }
      prev = ring;
    }
    { const n = [4, 2, 1][2 - detail], t = tailPoints(n), ids = t.map((q) => vert(q.p[0], q.p[1], 0)); for (let i = 1; i + 1 < ids.length; i++) index.push(ids[0], ids[i], ids[i + 1]); }
    for (const { f, up } of fins) {
      const n = Math.max(1, Math.round([10, 4, 2][2 - detail] * Math.min(1, (f.to - f.from) / 0.35 + 0.3)));
      let a = -1, d = -1;
      for (let i = 0; i <= n; i++) {
        const p0 = finPoint(f, up, i / n, 0), p1 = finPoint(f, up, i / n, 1), b = vert(p0[0], p0[1], 0), c = vert(p1[0], p1[1], 0);
        if (i) index.push(a, b, c, a, c, d);
        a = b; d = c;
      }
    }
    if (sh.pectoral && detail > 0) {
      const f = sh.pectoral, r = PECTORAL, yr = bottom(f.s) + (top(f.s) - bottom(f.s)) * f.h;
      for (const side of [1, -1]) {
        // root on the flank, tip behind, below and outside it
        const z0 = width(f.s) * 0.92 * side, dx = Math.cos(f.splay) * f.length, dz = Math.sin(f.splay) * f.length * side;
        const a = vert(f.s, yr + f.chord / 2, z0, 0, r.x0, r.y1), b = vert(f.s, yr - f.chord / 2, z0, 0, r.x0, r.y0);
        const c = vert(f.s + dx, yr - f.droop * f.length - f.chord * 0.2, z0 + dz, f.length * 0.5, r.x1, r.y0), d = vert(f.s + dx * 0.92, yr - f.droop * f.length + f.chord * 0.22, z0 + dz * 0.92, f.length * 0.5, r.x1, r.y1);
        index.push(a, b, c, a, c, d);
      }
    }
    if (sh.pelvic && detail > 1) {
      const f = sh.pelvic, r = PELVIC, yb = bottom(f.s), w = width(f.s) * 0.35;
      for (const side of [1, -1]) index.push(vert(f.s, yb + 0.01, w * side, 0, r.x0, r.y1), vert(f.s + f.length * 0.35, yb + 0.004, w * side, 0, r.x0, r.y0), vert(f.s + f.length * 0.9, yb - f.length * 0.75, w * side * 2.2, 0, r.x1, (r.y0 + r.y1) / 2));
    }
    return { position, uv, anim, index };
  });
  let w = 0; for (let i = 0; i <= 20; i++) w = Math.max(w, width((sh.body * i) / 20));
  return { levels, picture, eyes: [{ x: U(eyeS), y: V(eyeY), r: sh.eye.r / s1 * 0.98, iris: sh.eye.iris, aspect }], aspect, halfHeight: Math.max(y1, -y0), halfWidth: w };
}

/** Geometry of one detail level. `tile` = x, y, width and height of the model's tile inside the atlas, in 0..1. */
export function toGeometry(level: Model['levels'][number], tile: [number, number, number, number]) {
  const g = new THREE.BufferGeometry(), n = level.position.length / 3, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = tile[0] + level.uv[i * 2] * tile[2]; uv[i * 2 + 1] = tile[1] + level.uv[i * 2 + 1] * tile[3]; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(level.position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('anim', new THREE.Float32BufferAttribute(level.anim, 3));
  g.setIndex(level.index);
  g.computeVertexNormals();
  return g;
}

/**
 * An animal that is flat and seen from above: a ray or a turtle. s runs from the nose backwards and may pass 1 along a tail.
 * `plates` are lens-shaped bodies, `limbs` flat flippers that exist on both sides.
 */
export interface TopShape {
  kind: 'top';
  plates: { part: Part; from: number; to: number; /** half width and height above the axis as [s, value] */ half: P[]; top: P[]; /** depth below the axis as a share of the height */ keel: number; /** metres per body length that the rim beats, and how far the beat lags towards the rim and the back */ flap?: [number, number, number]; y?: number }[];
  limbs?: { root: P; tip: P; chord: P; y: number; flap: number }[];
  tail?: { from: number; to: number; r: number };
  eyes: { s: number; z: number; r: number }[]; iris: number;
}

export function buildTop(sh: TopShape): Model {
  let zMax = 0, sMax = 1, hMax = 0;
  for (const p of sh.plates) { for (const q of p.half) zMax = Math.max(zMax, q[1]); for (const q of p.top) hMax = Math.max(hMax, q[1] + (p.y ?? 0)); sMax = Math.max(sMax, p.to); }
  for (const l of sh.limbs ?? []) { zMax = Math.max(zMax, l.tip[1] + l.chord[1], l.root[1]); sMax = Math.max(sMax, l.tip[0] + l.chord[1]); }
  if (sh.tail) sMax = Math.max(sMax, sh.tail.to);
  const U = (s: number) => 0.01 + (0.98 * s) / sMax, V = (z: number) => 0.5 + (0.47 * z) / zMax, under = PELVIC;
  const picture: Model['picture'] = [];
  const levels = [2, 1, 0].map((detail) => {
    const position: number[] = [], uv: number[] = [], anim: number[] = [], index: number[] = [];
    const vert = (s: number, y: number, z: number, a: [number, number, number], u = U(s), v = V(z)) => { position.push(0.5 - s, y, z); uv.push(u, v); anim.push(...a); return position.length / 3 - 1; };
    for (const pl of sh.plates) {
      const half = curve(pl.half), top = curve(pl.top), n = [14, 7, 3][2 - detail], m = [5, 3, 1][2 - detail], peak = Math.max(...pl.half.map((q) => q[1])), y0 = pl.y ?? 0;
      // stations at the given points of the outline, so that a wing tip stays a tip at every detail level
      const stations = detail === 2 ? Array.from({ length: n + 1 }, (_, i) => pl.from + ((pl.to - pl.from) * i) / n) : pl.half.filter((q, i, all) => detail === 1 || i === 0 || i === all.length - 1 || q[1] === peak || i % 2 === 0).map((q) => q[0]);
      if (detail === 2) for (const q of pl.half) { const k = stations.reduce((b, s, i) => (Math.abs(s - q[0]) < Math.abs(stations[b] - q[0]) ? i : b), 0); stations[k] = q[0]; }
      const rows: number[][][] = [];
      stations.forEach((s, i) => {
        const w = half(s), h = top(s), row: number[][] = [[], []];
        for (let j = -m; j <= m; j++) {
          const r = j / m, z = w * r, dome = (1 - Math.abs(r) ** 2.2) ** 0.75, rim = Math.abs(z) / zMax;
          const a: [number, number, number] = pl.flap ? [0, pl.flap[0] * rim ** 1.6, -pl.flap[1] * rim - pl.flap[2] * s] : [0, 0, 0];
          row[0].push(vert(s, y0 + h * dome, z, a));
          row[1].push(vert(s, y0 - h * dome * pl.keel, z, a, (under.x0 + under.x1) / 2, (under.y0 + under.y1) / 2));
        }
        rows.push(row);
        if (i) for (let j = 0; j < 2 * m; j++) {
          const p = rows[i - 1], q = row;
          index.push(p[0][j], q[0][j], q[0][j + 1], p[0][j], q[0][j + 1], p[0][j + 1], p[1][j], q[1][j + 1], q[1][j], p[1][j], p[1][j + 1], q[1][j + 1]);
        }
      });
      if (detail === 2) for (let i = 0; i < 28; i++) {
        const sa = pl.from + ((pl.to - pl.from) * i) / 28, sb = pl.from + ((pl.to - pl.from) * (i + 1)) / 28;
        const q = (s: number, side: number) => ({ x: U(s), y: V(half(s) * side), u: (s - pl.from) / (pl.to - pl.from), v: 0.5 + (0.5 * half(s) * side) / peak });
        for (const t of [[q(sa, -1), q(sb, -1), q(sb, 1)], [q(sa, -1), q(sb, 1), q(sa, 1)]]) picture.push({ part: pl.part, x: t.map((c) => c.x), y: t.map((c) => c.y), u: t.map((c) => c.u), v: t.map((c) => c.v) });
      }
    }
    for (const l of sh.limbs ?? []) for (const side of [1, -1]) {
      const n = [4, 2, 1][2 - detail], dx = l.tip[0] - l.root[0], dz = l.tip[1] - l.root[1], len = Math.hypot(dx, dz);
      let a = -1, b = -1; const corners: { x: number; y: number; u: number; v: number }[][] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, c = (l.chord[0] + (l.chord[1] - l.chord[0]) * t) * (1 - 0.6 * t ** 4), s = l.root[0] + dx * t, z = l.root[1] + dz * t, fl: [number, number, number] = [0, l.flap * len * t ** 1.5, -1.4 * t];
        // the chord lies across the limb
        const ox = (-dz / len) * c * 0.5, oz = (dx / len) * c * 0.5;
        const p = vert(s + ox, l.y, (z + oz) * side, fl), q = vert(s - ox, l.y, (z - oz) * side, fl);
        corners.push([{ x: U(s + ox), y: V((z + oz) * side), u: t, v: 0 }, { x: U(s - ox), y: V((z - oz) * side), u: t, v: 1 }]);
        if (i) { index.push(a, b, q, a, q, p); if (detail === 2) { const [c0, c1] = [corners[i - 1], corners[i]]; for (const tr of [[c0[0], c0[1], c1[1]], [c0[0], c1[1], c1[0]]]) picture.push({ part: 'limb', x: tr.map((k) => k.x), y: tr.map((k) => k.y), u: tr.map((k) => k.u), v: tr.map((k) => k.v) }); } }
        a = p; b = q;
      }
    }
    if (sh.tail) {
      const t = sh.tail, n = [8, 4, 2][2 - detail]; let prev: number[] = [];
      for (let i = 0; i <= n; i++) {
        const k = i / n, s = t.from + (t.to - t.from) * k, r = Math.max(0.0015, t.r * (1 - k) ** 1.3), a: [number, number, number] = [0.5 * (s - t.from) ** 2, 0, 0];
        const ring = [vert(s, r, 0, a), vert(s, -r * 0.6, r, a), vert(s, -r * 0.6, -r, a)];
        if (i) for (let j = 0; j < 3; j++) { const j1 = (j + 1) % 3; index.push(prev[j], ring[j], ring[j1], prev[j], ring[j1], prev[j1]); }
        prev = ring;
      }
      if (detail === 2) { const w = Math.max(t.r, 0.012); picture.push({ part: 'tail', x: [U(t.from), U(t.to), U(t.to)], y: [V(-w), V(-w * 0.3), V(w * 0.3)], u: [0, 1, 1], v: [0, 0, 1] }, { part: 'tail', x: [U(t.from), U(t.to), U(t.from)], y: [V(-w), V(w * 0.3), V(w)], u: [0, 1, 0], v: [0, 1, 1] }); }
    }
    return { position, uv, anim, index };
  });
  picture.push({ part: 'under', x: [under.x0, under.x1, under.x1], y: [under.y0, under.y0, under.y1], u: [0, 1, 1], v: [0, 0, 1] }, { part: 'under', x: [under.x0, under.x1, under.x0], y: [under.y0, under.y1, under.y1], u: [0, 1, 0], v: [0, 1, 1] });
  const aspect = sMax / (2 * zMax / 0.94);
  return { levels, picture, eyes: sh.eyes.flatMap((e) => [1, -1].map((side) => ({ x: U(e.s), y: V(e.z * side), r: e.r / sMax * 0.98, iris: sh.iris, aspect }))), aspect, halfHeight: hMax, halfWidth: zMax };
}
