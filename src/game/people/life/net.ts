import * as THREE from 'three/webgpu';
import { MAT } from '../../../assets/kit';
import type { Layout, P2 } from '../../../world/layout';
import type { CollisionWorld } from '../../../world/physics';

// Where people walk: the paths, the piers and a line along the beach. Every line is probed once while the game loads: each of
// its samples knows how far one can step to the left and to the right, so that a walker who keeps within these limits needs no
// collision tests later, cannot run through a wall and cannot fall off a pier.

const STEP = 0.5, SIDE = 0.3, MOST = 1.8, BODY = 0.33;
/** Samples every half metre: place, and free width to the left and right of it. */
export interface Lane { n: number; x: Float32Array; y: Float32Array; z: Float32Array; l: Float32Array; r: Float32Array }
export interface Edge extends Lane { id: string; kind: 'path' | 'pier' | 'spur' | 'beach' | 'link'; a: number; b: number; length: number }
/** A finished way to walk; `at` is the distance from its start and (lx, lz) points to the left. */
export interface Route extends Lane { at: Float32Array; lx: Float32Array; lz: Float32Array; length: number;
  /** Where each sample comes from, to go on from there. */ lanes: Lane[]; part: Int16Array; index: Int32Array }

const lane = (n: number): Lane => ({ n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), l: new Float32Array(n), r: new Float32Array(n) });

export class Ground {
  private p = new THREE.Vector3(); private bushes = new Map<number, { x: number; z: number; r: number }[]>();
  constructor(readonly physics: CollisionWorld, bushes: { x: number; z: number; r: number }[], /** Places where somebody stands all day, or that must stay free. */ readonly blocked: { x: number; z: number; r: number }[]) {
    for (const b of bushes) for (let i = Math.floor((b.x - b.r - 1) / 8); i <= Math.floor((b.x + b.r + 1) / 8); i++) for (let j = Math.floor((b.z - b.r - 1) / 8); j <= Math.floor((b.z + b.r + 1) / 8); j++) { const k = i * 4096 + j, c = this.bushes.get(k); if (c) c.push(b); else this.bushes.set(k, [b]); }
  }
  /** Floor for somebody who comes from the height y, or null where nobody can stand. */
  stand(x: number, z: number, y: number, radius = BODY) {
    const { y: h, mat } = this.physics.under(x, z, y + 0.95); /* a lounger is not a floor, and neither is a table */ if (Math.abs(h - y) > 0.3 || h < 0.22 || mat === MAT.poolWater) return null;
    for (const b of this.blocked) if (Math.hypot(b.x - x, b.z - z) < b.r + radius) return null;
    if (mat === null) { // on the ground: neither in the wash of the waves nor in a bush
      if (this.physics.ground.shoreAt(x, z) < 1.3) return null;
      for (const b of this.bushes.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)) ?? []) if (Math.hypot(b.x - x, b.z - z) < b.r * 0.75 + 0.15) return null;
    }
    return this.physics.push(this.p.set(x, h, z), 0.2, 1.75, radius, true) > 0.012 ? null : h;
  }
  /** Free width on one side: every step of the way there must be free, and the ground must go on a little beyond it. */
  private side(x: number, z: number, y: number, ux: number, uz: number) {
    let h = y, d = 0; for (; d < MOST - 1e-6; d += SIDE) { const q = d + SIDE, n = this.stand(x + ux * q, z + uz * q, h); if (n === null) break; h = n; }
    if (d > 0 && Math.abs(this.physics.floor(x + ux * (d + 0.24), z + uz * (d + 0.24), h + 0.3) - h) > 0.25) d -= SIDE;
    return Math.max(0, d - 0.08);
  }

  /** Probes a line. Returns the runs of it on which one can walk. */
  probe(points: readonly P2[], from: number, least = 3): Lane[] {
    const pts: [number, number][] = []; let rest = 0;
    for (let i = 1; i < points.length; i++) { const [ax, az] = points[i - 1], [bx, bz] = points[i], L = Math.hypot(bx - ax, bz - az); for (let s = rest; s < L; s += STEP) pts.push([ax + ((bx - ax) * s) / L, az + ((bz - az) * s) / L]); rest = (STEP - ((L - rest) % STEP)) % STEP; }
    const end = points[points.length - 1], tail = pts[pts.length - 1]; if (!tail || Math.hypot(tail[0] - end[0], tail[1] - end[1]) > 0.1) pts.push([end[0], end[1]]);
    const out: Lane[] = []; let run: number[][] = [], y = from;
    const close = () => { if (run.length >= least) { const e = lane(run.length); run.forEach((v, i) => { e.x[i] = v[0]; e.y[i] = v[1]; e.z[i] = v[2]; e.l[i] = v[3]; e.r[i] = v[4]; }); out.push(e); } run = []; };
    pts.forEach(([x, z], i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[1] - a[1]) / L, uz = -(b[0] - a[0]) / L;
      // after a gap the height is unknown again: the highest floor below head height above the last one
      let h = this.stand(x, z, y), px = x, pz = z; if (h === null) { const g = this.physics.floor(x, z, y + 1.2); h = this.stand(x, z, g); }
      if (h === null) for (const o of [0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) { const q = this.stand(x + ux * o, z + uz * o, y); if (q !== null) { h = q; px = x + ux * o; pz = z + uz * o; break; } }
      if (h === null) { close(); return; }
      if (run.length && Math.abs(h - run[run.length - 1][1]) > 0.3) close();
      y = h; run.push([px, h, pz, this.side(px, pz, h, ux, uz), this.side(px, pz, h, -ux, -uz)]);
    });
    close(); return out;
  }
}

/** All lanes as a graph. */
export class Net {
  readonly edges: Edge[] = []; readonly nodes: { x: number; y: number; z: number; edges: number[] }[] = [];
  private cost: Float64Array = new Float64Array(0); private back: Int32Array = new Int32Array(0); private open: number[] = [];

  constructor(readonly ground: Ground, l: Layout, closed: { x: number; z: number }[]) {
    const lines: { id: string; kind: Edge['kind']; lane: Lane }[] = [];
    for (const p of l.piers) for (const e of ground.probe(p.points, p.y)) lines.push({ id: p.id, kind: /spur|spoke/.test(p.id) ? 'spur' : 'pier', lane: e });
    for (const p of l.paths) for (const e of ground.probe(p.points, ground.physics.floor(p.points[0][0], p.points[0][1], 2.7))) lines.push({ id: p.id, kind: 'path', lane: e });
    for (const e of this.beach(l.shoreline)) lines.push({ id: 'beach', kind: 'beach', lane: e });
    // cut lines where another one begins, then join what is near
    const cuts = lines.map(() => new Set<number>()), near = (e: Lane, x: number, z: number, y: number, dy = 0.6) => { let k = -1, d = Infinity; for (let i = 0; i < e.n; i++) { const q = Math.hypot(e.x[i] - x, e.z[i] - z); if (q < d && Math.abs(e.y[i] - y) < dy) { d = q; k = i; } } return { k, d }; };
    const joints: [number, number, number, number][] = []; // line, sample, line, sample
    lines.forEach(({ lane: e, kind }, i) => { for (const end of [0, e.n - 1]) {
      const found = lines.map((o, j) => (j === i ? { k: -1, d: Infinity, j } : { ...near(o.lane, e.x[end], e.z[end], e.y[end], 1.3), j })).filter((f) => f.k >= 0 && f.d < (kind === 'beach' ? 0 : 9)).sort((a, b) => a.d - b.d);
      for (const f of found.slice(0, 4)) { if (f.d > 1.2 && !this.clear(e, end, lines[f.j].lane, f.k)) continue; joints.push([i, end, f.j, f.k]); cuts[f.j].add(f.k); if (f.d > 1.2) break; }
    } });
    // ways between the beach and the paths, about every 25 metres
    lines.forEach(({ lane: b, kind }, i) => { if (kind !== 'beach') return; let last = -Infinity;
      for (let k = 2; k < b.n - 2; k += 4) { if (k - last < 50) continue;
        let best: [number, number, number] | null = null; lines.forEach((o, j) => { if (o.kind !== 'path') return; const f = near(o.lane, b.x[k], b.z[k], b.y[k]); if (f.k >= 0 && f.d < 32 && (!best || f.d < best[2])) best = [j, f.k, f.d]; });
        const c = best as [number, number, number] | null; if (c && this.clear(b, k, lines[c[0]].lane, c[1])) { joints.push([i, k, c[0], c[1]]); cuts[i].add(k); cuts[c[0]].add(c[1]); last = k; }
      }
    });
    const ids = lines.map(() => new Map<number, number>());
    lines.forEach(({ id, kind, lane: e }, i) => {
      const at = [...new Set([0, ...cuts[i], e.n - 1])].sort((a, b) => a - b); for (const k of at) ids[i].set(k, this.nodes.push({ x: e.x[k], y: e.y[k], z: e.z[k], edges: [] }) - 1);
      for (let j = 1; j < at.length; j++) { const part = lane(at[j] - at[j - 1] + 1); for (const f of ['x', 'y', 'z', 'l', 'r'] as const) part[f].set(e[f].subarray(at[j - 1], at[j] + 1)); this.join({ ...part, id, kind, a: ids[i].get(at[j - 1])!, b: ids[i].get(at[j])!, length: 0 }); }
    });
    for (const [i, a, j, b] of joints) {
      const p = lines[i].lane, q = lines[j].lane, d = Math.hypot(p.x[a] - q.x[b], p.z[a] - q.z[b]); let part = lane(2);
      if (d > 1.2) { part = ground.probe([[p.x[a], p.z[a]], [q.x[b], q.z[b]]], p.y[a])[0]; if (!part) continue; /* beside a ramp there is a rail: keep to the middle */ for (const v of [part.l, part.r]) for (let q = 0; q < v.length; q++) v[q] = Math.min(v[q], 0.25); } else { part.x.set([p.x[a], q.x[b]]); part.y.set([p.y[a], q.y[b]]); part.z.set([p.z[a], q.z[b]]); part.l.set([0.3, 0.3]); part.r.set([0.3, 0.3]); }
      this.join({ ...part, id: 'link', kind: 'link', a: ids[i].get(a)!, b: ids[j].get(b)!, length: 0 });
    }
    // nobody calls at the player's own two houses
    for (const e of this.edges) if (e.kind === 'spur' && closed.some((c) => Math.min(Math.hypot(e.x[0] - c.x, e.z[0] - c.z), Math.hypot(e.x[e.n - 1] - c.x, e.z[e.n - 1] - c.z)) < 11)) e.length = Infinity;
    this.cost = new Float64Array(this.nodes.length); this.back = new Int32Array(this.nodes.length);
  }
  private join(e: Edge) { e.length = 0; for (let i = 1; i < e.n; i++) e.length += Math.hypot(e.x[i] - e.x[i - 1], e.z[i] - e.z[i - 1]); const k = this.edges.push(e) - 1; this.nodes[e.a].edges.push(k); this.nodes[e.b].edges.push(k); }

  /** Can one walk straight from one sample to the other? */
  private clear(a: Lane, i: number, b: Lane, j: number) {
    const L = Math.hypot(b.x[j] - a.x[i], b.z[j] - a.z[i]), n = Math.max(1, Math.ceil(L / 0.4)); let y = a.y[i];
    for (let k = 1; k < n; k++) { const h = this.ground.stand(a.x[i] + ((b.x[j] - a.x[i]) * k) / n, a.z[i] + ((b.z[j] - a.z[i]) * k) / n, y, 0.42); if (h === null) return false; y = h; }
    return Math.abs(y - b.y[j]) < 0.35;
  }

  /**
   * A line round the island on the dry sand, near the water but round everything that stands there. Of ten rows parallel to the
   * shore it takes, step by step, the cheapest one that can be reached without a jump.
   */
  private beach(shore: P2[]): Lane[] {
    const { ground } = this.ground.physics, pts: P2[] = [], ROWS = 10; let rest = 0;
    for (let i = 0; i < shore.length; i++) { const [ax, az] = shore[i], [bx, bz] = shore[(i + 1) % shore.length], L = Math.hypot(bx - ax, bz - az), n = Math.floor((L - rest) / 0.75); for (let k = 0; k <= n; k++) { const s = rest + k * 0.75; if (s < L) pts.push([ax + ((bx - ax) * s) / L, az + ((bz - az) * s) / L]); } rest = (0.75 - ((L - rest) % 0.75)) % 0.75; }
    const N = pts.length, place = new Float32Array(N * ROWS * 2), cost = new Float64Array(N * ROWS).fill(Infinity), from = new Int8Array(N * ROWS).fill(-1);
    for (let i = 0; i < N; i++) {
      const [x, z] = pts[i], e = 3, gx = ground.shoreAt(x + e, z) - ground.shoreAt(x - e, z), gz = ground.shoreAt(x, z + e) - ground.shoreAt(x, z - e), L = Math.hypot(gx, gz) || 1;
      for (let k = 0; k < ROWS; k++) {
        const d = 1.8 + k * 0.7, px = x + (gx / L) * d, pz = z + (gz / L) * d, o = i * ROWS + k; place[o * 2] = px; place[o * 2 + 1] = pz;
        if (this.ground.stand(px, pz, ground.at(px, pz), 0.46) === null) continue;
        let best = Infinity, b = -1; if (i) for (let j = Math.max(0, k - 1); j <= Math.min(ROWS - 1, k + 1); j++) { const c = cost[(i - 1) * ROWS + j] + (j === k ? 0 : 0.5); if (c < best) { best = c; b = j; } }
        // a new start is dear, so an obstacle is passed where that is possible
        if (best === Infinity) { best = i ? 1e3 * i : 0; b = -1; } cost[o] = best + Math.abs(k - 2.5) * 0.12; from[o] = b;
      }
    }
    const out: Lane[] = [];
    for (let i = N - 1; i > 0;) {
      let k = -1, best = Infinity; for (let j = 0; j < ROWS; j++) if (cost[i * ROWS + j] < best) { best = cost[i * ROWS + j]; k = j; } if (k < 0) { i--; continue; }
      const line: P2[] = []; for (; i >= 0 && k >= 0; i--) { const o = i * ROWS + k; line.push([place[o * 2], place[o * 2 + 1]]); k = from[o]; }
      if (line.length < 12) continue;
      for (let pass = 0; pass < 3; pass++) for (let j = 1; j < line.length - 1; j++) line[j] = [(line[j - 1][0] + 2 * line[j][0] + line[j + 1][0]) / 4, (line[j - 1][1] + 2 * line[j][1] + line[j + 1][1]) / 4];
      out.push(...this.ground.probe(line, ground.at(...line[0]), 16));
    }
    return out;
  }

  /** The shortest way between two samples, or null. `mind` makes some edges dearer. */
  route(e0: number, k0: number, e1: number, k1: number): Route | null {
    const { edges, nodes, cost, back, open } = this, A = edges[e0], B = edges[e1]; if (A.length === Infinity || B.length === Infinity) return null;
    if (e0 === e1) return finish([[A, k0, k1]], this.ground);
    cost.fill(Infinity); back.fill(-1); open.length = 0; cost[A.a] = k0 * STEP; cost[A.b] = (A.n - 1 - k0) * STEP; open.push(A.a, A.b);
    while (open.length) {
      let b = 0; for (let i = 1; i < open.length; i++) if (cost[open[i]] < cost[open[b]]) b = i; const n = open[b]; open[b] = open[open.length - 1]; open.pop();
      if (n === B.a || n === B.b) { if (cost[B.a] < Infinity && cost[B.b] < Infinity) break; }
      for (const k of nodes[n].edges) { const e = edges[k], m = e.a === n ? e.b : e.a, c = cost[n] + e.length + 0.1; if (c < cost[m]) { cost[m] = c; back[m] = k; if (!open.includes(m)) open.push(m); } }
    }
    const byA = cost[B.a] + k1 * STEP, byB = cost[B.b] + (B.n - 1 - k1) * STEP; if (Math.min(byA, byB) === Infinity) return null;
    const parts: [Lane, number, number][] = []; let n = byA <= byB ? B.a : B.b; parts.push(byA <= byB ? [B, 0, k1] : [B, B.n - 1, k1]);
    while (back[n] >= 0) { const e = edges[back[n]]; if (e.b === n) { parts.unshift([e, 0, e.n - 1]); n = e.a; } else { parts.unshift([e, e.n - 1, 0]); n = e.b; } if (parts.length > 200) return null; }
    parts.unshift(n === A.a ? [A, k0, 0] : [A, k0, A.n - 1]);
    return finish(parts, this.ground);
  }
}

/** Joins pieces of lanes to one way, rounds its corners and works out the directions. `loop` closes it. */
export function finish(parts: [Lane, number, number][], ground: Ground, loop = false): Route | null {
  const x: number[] = [], y: number[] = [], z: number[] = [], l: number[] = [], r: number[] = [], part: number[] = [], index: number[] = [];
  for (const [pi, [e, from, to]] of parts.entries()) for (let i = from, d = to >= from ? 1 : -1; ; i += d) {
    const n = x.length; if (!n || Math.hypot(e.x[i] - x[n - 1], e.z[i] - z[n - 1]) > 0.12) { x.push(e.x[i]); y.push(e.y[i]); z.push(e.z[i]); l.push(d > 0 ? e.l[i] : e.r[i]); r.push(d > 0 ? e.r[i] : e.l[i]); part.push(pi); index.push(i); }
    if (i === to) break;
  }
  const n = x.length; if (n < 3) return null;
  // a closed round ends at the point where it begins
  const m = loop ? n - 1 : n;
  const X = Float32Array.from(x), Z = Float32Array.from(z), ox = Float32Array.from(x), oz = Float32Array.from(z);
  for (let pass = 0; pass < 5; pass++) { let px = X[loop ? m - 1 : 0], pz = Z[loop ? m - 1 : 0]; for (let i = loop ? 0 : 1; i < (loop ? m : n - 1); i++) { const k = (i + 1) % n, nx = (px + 2 * X[i] + X[k]) / 4, nz = (pz + 2 * Z[i] + Z[k]) / 4; px = X[i]; pz = Z[i]; X[i] = nx; Z[i] = nz; } if (loop) { X[m] = X[0]; Z[m] = Z[0]; } }
  for (let i = 0; i < n; i++) { const d = Math.hypot(X[i] - ox[i], Z[i] - oz[i]); if (d > 0.06) { const h = ground.stand(X[i], Z[i], y[i], 0.26); if (h === null) { X[i] = ox[i]; Z[i] = oz[i]; } else { y[i] = h; l[i] = Math.max(0, l[i] - d); r[i] = Math.max(0, r[i] - d); } } }
  // where a corner was rounded, the line between two samples is new ground too
  for (let i = 1; i < n; i++) if (Math.hypot(X[i] - ox[i], Z[i] - oz[i]) + Math.hypot(X[i - 1] - ox[i - 1], Z[i - 1] - oz[i - 1]) > 0.1 && ground.stand((X[i] + X[i - 1]) / 2, (Z[i] + Z[i - 1]) / 2, y[i], 0.24) === null) for (const k of [i - 1, i]) { X[k] = ox[k]; Z[k] = oz[k]; l[k] = r[k] = 0; }
  const out: Route = { n, x: X, y: Float32Array.from(y), z: Z, l: Float32Array.from(l), r: Float32Array.from(r), at: new Float32Array(n), lx: new Float32Array(n), lz: new Float32Array(n), length: 0, lanes: parts.map((q) => q[0]), part: Int16Array.from(part), index: Int32Array.from(index) };
  for (let i = 1; i < n; i++) out.at[i] = out.at[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]);
  for (let i = 0; i < n; i++) {
    const a = loop ? (i + m - 2) % m : Math.max(0, i - 2), b = loop ? (i + 2) % m : Math.min(n - 1, i + 2), L = Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1; out.lx[i] = (Z[b] - Z[a]) / L; out.lz[i] = -(X[b] - X[a]) / L;
    // on the inner side of a bend the lines run together, and beside a corner the limits were measured in another direction
    const ux = X[i] - X[a], uz = Z[i] - Z[a], wx = X[b] - X[i], wz = Z[b] - Z[i], bend = Math.abs(Math.atan2(ux * wz - uz * wx, ux * wx + uz * wz));
    if (bend > 0.12) { const most = Math.max(0, 0.75 / bend - 0.35); out.l[i] = Math.min(out.l[i], most); out.r[i] = Math.min(out.r[i], most); }
  }
  // limits hold over the whole step between two samples
  const lo = out.l.slice(), hi = out.r.slice(); for (let i = 0; i < n; i++) for (const k of [i - 1, i + 1]) if (k >= 0 && k < n) { out.l[i] = Math.min(out.l[i], lo[k]); out.r[i] = Math.min(out.r[i], hi[k]); }
  out.length = out.at[n - 1]; return out;
}
