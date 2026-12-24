import { bounds, rectDistance, type Rect } from '../../world/geo';
import type { Layout, P2 } from '../../world/layout';
import type { CollisionWorld } from '../../world/physics';

export interface Edge { id: string; points: P2[]; at: number[]; length: number; width: number; wood: boolean; paved: boolean; a: number; b: number }
/** A place on the network. */
export interface Spot { edge: number; s: number }
/** A run without a change of gear, as points for the middle of the buggy. */
export interface Leg { reverse: boolean; points: { x: number; z: number; width: number; wood: boolean }[] }
export interface Route { legs: Leg[]; length: number }
export type Footing = 'wood' | 'paved' | 'path' | 'soft';

interface Strip { points: P2[]; half: number; kind: Footing | 'ramp'; b: ReturnType<typeof bounds>; y: number }
const CELL = 12, SWING = 8, BACK = 4;

/** The drivable paths and piers as a graph, and what lies under a wheel. */
export class Roads {
  readonly edges: Edge[] = [];
  readonly nodes: { x: number; z: number; edges: number[] }[] = [];
  private cells = new Map<number, Strip[]>(); private decks: Rect[];
  private hit = { d: 0, x: 0, z: 0, past: 0 };

  constructor(l: Layout, private physics: CollisionWorld, decks: Rect[]) {
    this.decks = decks;
    const node = ([x, z]: P2) => { let i = this.nodes.findIndex((n) => Math.hypot(n.x - x, n.z - z) < 0.3); if (i < 0) i = this.nodes.push({ x, z, edges: [] }) - 1; return i; };
    for (const [list, wood] of [[l.paths, false], [l.piers, true]] as const) for (const p of list) {
      const strip = (points: P2[], half: number, kind: Strip['kind'], y = 0) => {
        const s: Strip = { points, half, kind, y, b: bounds(points) }, m = half + 1;
        for (let i = Math.floor((s.b.x0 - m) / CELL); i <= Math.floor((s.b.x1 + m) / CELL); i++) for (let j = Math.floor((s.b.z0 - m) / CELL); j <= Math.floor((s.b.z1 + m) / CELL); j++) { const k = i * 4096 + j, c = this.cells.get(k); if (c) c.push(s); else this.cells.set(k, [s]); }
      };
      strip(p.points, p.width / 2, wood ? 'wood' : 'surface' in p && p.surface === 'paved' ? 'paved' : 'path', 'y' in p ? (p.y as number) : 0);
      if (!p.drivable) continue;
      const at = [0]; for (let i = 1; i < p.points.length; i++) at.push(at[i - 1] + Math.hypot(p.points[i][0] - p.points[i - 1][0], p.points[i][1] - p.points[i - 1][1]));
      const e: Edge = { id: p.id, points: p.points, at, length: at[at.length - 1], width: p.width, wood, paved: 'surface' in p && p.surface === 'paved', a: node(p.points[0]), b: node(p.points[p.points.length - 1]) }, i = this.edges.push(e) - 1;
      this.nodes[e.a].edges.push(i); this.nodes[e.b].edges.push(i);
      // the sloping end of a pier lies on the path that goes on from it
      if (wood) for (const n of [e.a, e.b]) for (const q of l.paths) for (const pts of [q.points, [...q.points].reverse()]) if (Math.hypot(pts[0][0] - this.nodes[n].x, pts[0][1] - this.nodes[n].z) < 1.5) strip(pts, p.width / 2, 'ramp');
    }
  }

  private near(points: P2[], x: number, z: number) {
    const h = this.hit; h.d = Infinity;
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1], [bx, bz] = points[i], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1, u = ((x - ax) * dx + (z - az) * dz) / L, t = Math.max(0, Math.min(1, u)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
      if (d < h.d) { h.d = d; h.x = px; h.z = pz; h.past = (i === 1 && u < 0) || (i === points.length - 1 && u > 1) ? Math.abs(u - t) * Math.sqrt(L) : 0; }
    }
    return h;
  }

  /**
   * How far a wheel at this height may still go sideways before it leaves the pier or reaches the water, and the way back.
   * Null where the plan does not know what the wheel stands on.
   */
  support(x: number, z: number, y: number, out: { m: number; nx: number; nz: number }) {
    const f = this.physics.ground, high = y - f.at(x, z); out.m = -Infinity; out.nx = out.nz = 0;
    if (high < 0.5) {
      const m = f.shoreAt(x, z) - 1.1; out.m = m;
      if (m < 1) { const e = 1.5, gx = f.shoreAt(x + e, z) - f.shoreAt(x - e, z), gz = f.shoreAt(x, z + e) - f.shoreAt(x, z - e), L = Math.hypot(gx, gz) || 1; out.nx = gx / L; out.nz = gz / L; } else return true;
    }
    for (const s of this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) ?? []) {
      if (s.kind === 'ramp' ? high < 0.4 : s.kind !== 'wood' || y < s.y - 0.6) continue;
      const h = this.near(s.points, x, z), m = s.half - h.d - (h.past > 0.02 ? s.half : 0);
      if (m > out.m) { const L = h.d || 1; out.m = m; out.nx = (h.x - x) / L; out.nz = (h.z - z) / L; }
    }
    for (const r of this.decks) if (Math.abs(r.x - x) + Math.abs(r.z - z) < r.w + r.d) {
      const m = -rectDistance(r, x, z); if (m > out.m) { const L = Math.hypot(r.x - x, r.z - z) || 1; out.m = m; out.nx = (r.x - x) / L; out.nz = (r.z - z) / L; }
    }
    return out.m > -0.4;
  }

  footing(x: number, z: number, wood: boolean): Footing {
    if (wood) return 'wood';
    for (const s of this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) ?? []) if (s.kind === 'path' || s.kind === 'paved') { if (this.near(s.points, x, z).d < s.half + 0.25) return s.kind; }
    return 'soft';
  }

  point(p: Spot) {
    const e = this.edges[p.edge]; let i = 1; while (i < e.at.length - 1 && e.at[i] < p.s) i++;
    const t = (p.s - e.at[i - 1]) / (e.at[i] - e.at[i - 1] || 1), [ax, az] = e.points[i - 1], [bx, bz] = e.points[i], L = Math.hypot(bx - ax, bz - az) || 1;
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: (bx - ax) / L, dz: (bz - az) / L };
  }

  /** The nearest place on the network. */
  nearest(x: number, z: number): Spot & { distance: number } {
    let best = { edge: 0, s: 0, distance: Infinity };
    this.edges.forEach((e, k) => { for (let i = 1; i < e.points.length; i++) {
      const [ax, az] = e.points[i - 1], [bx, bz] = e.points[i], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - ax - t * dx, z - az - t * dz);
      if (d < best.distance) best = { edge: k, s: e.at[i - 1] + (e.at[i] - e.at[i - 1]) * t, distance: d };
    } });
    return best;
  }

  /** Direction at the end of an edge when leaving that node. */
  private leaving(edge: number, node: number) { const k = edge * 2 + (this.edges[edge].a === node ? 0 : 1); return (this.starts[k] ??= this.start(edge, node)); }
  private starts: number[][] = [];
  private start(edge: number, node: number) { const e = this.edges[edge], p = e.a === node ? e.points : [...e.points].reverse(), i = Math.min(p.length - 1, 2), L = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]) || 1; return [(p[i][0] - p[0][0]) / L, (p[i][1] - p[0][1]) / L]; }

  /**
   * The cheapest way for a buggy that faces along (`facing` 1) or against (-1) its edge. It never turns on the spot: where it
   * has to turn round it backs into a side road, and it leaves dead ends in reverse, as a driver would.
   */
  route(from: Spot, facing: 1 | -1, to: Spot): Route | null {
    interface Step { node: number; edge: number; gear: 1 | -1; cost: number; prev: Step | null; pieces: { edge: number; s0: number; s1: number; gear: 1 | -1 }[] }
    const e0 = this.edges[from.edge], open: Step[] = [], done = new Set<number>(); let best = null as Step | null;
    const weight = (g: number) => (g > 0 ? 1 : BACK), finish = (s: Step) => { if (!best || s.cost < best.cost) best = s; };
    for (const gear of [1, -1] as const) {
      const forward = facing * gear > 0, end = forward ? e0.length : 0;
      if (to.edge === from.edge && (forward ? to.s >= from.s : to.s <= from.s)) finish({ node: -1, edge: from.edge, gear, cost: Math.abs(to.s - from.s) * weight(gear) + (gear < 0 ? 20 : 0), prev: null, pieces: [{ edge: from.edge, s0: from.s, s1: to.s, gear }] });
      open.push({ node: forward ? e0.b : e0.a, edge: from.edge, gear, cost: Math.abs(end - from.s) * weight(gear) + (gear < 0 ? 10 : 0), prev: null, pieces: [{ edge: from.edge, s0: from.s, s1: end, gear }] });
    }
    while (open.length) {
      let k = 0; for (let i = 1; i < open.length; i++) if (open[i].cost < open[k].cost) k = i;
      const n = open.splice(k, 1)[0], key = n.node * 1000 + n.edge * 2 + (n.gear > 0 ? 1 : 0);
      if (best && n.cost >= best.cost) break; if (done.has(key)) continue; done.add(key);
      const [ux, uz] = this.leaving(n.edge, n.node);
      for (const f of this.nodes[n.node].edges) {
        if (f === n.edge) continue;
        const [vx, vz] = this.leaving(f, n.node), turn = Math.acos(Math.max(-1, Math.min(1, -(ux * vx + uz * vz)))); if (turn > (this.edges[n.edge].wood ? 2.15 : 1.82)) continue;
        const e = this.edges[f], start = e.a === n.node, s0 = start ? 0 : e.length, s1 = start ? e.length : 0, w = weight(n.gear), bend = turn * 3 * w;
        if (to.edge === f) finish({ node: -1, edge: f, gear: n.gear, cost: n.cost + bend + Math.abs(to.s - s0) * w + (n.gear < 0 ? 20 : 0), prev: n, pieces: [{ edge: f, s0, s1: to.s, gear: n.gear }] });
        open.push({ node: start ? e.b : e.a, edge: f, gear: n.gear, cost: n.cost + bend + e.length * w, prev: n, pieces: [{ edge: f, s0, s1, gear: n.gear }] });
        if (e.length > SWING + 2) { const sm = start ? SWING : e.length - SWING; open.push({ node: n.node, edge: f, gear: -n.gear as 1 | -1, cost: n.cost + bend + SWING * (1 + BACK) + 12, prev: n, pieces: [{ edge: f, s0, s1: sm, gear: n.gear }, { edge: f, s0: sm, s1: s0, gear: -n.gear as 1 | -1 }] }); }
      }
    }
    if (!best) return null;
    const pieces: Step['pieces'] = []; for (let s: Step | null = best; s; s = s.prev) pieces.unshift(...s.pieces);
    const legs: Leg[] = []; let length = 0;
    for (const p of pieces) {
      const reverse = p.gear < 0, e = this.edges[p.edge]; let leg = legs[legs.length - 1]; if (!leg || leg.reverse !== reverse) legs.push((leg = { reverse, points: [] }));
      const n = Math.max(1, Math.round(Math.abs(p.s1 - p.s0) / STEP)); length += Math.abs(p.s1 - p.s0);
      for (let i = leg.points.length ? 1 : 0; i <= n; i++) {
        const q = this.point({ edge: p.edge, s: p.s0 + ((p.s1 - p.s0) * i) / n }), way = p.s1 >= p.s0 ? 1 : -1;
        // the right-hand side of a wide road, the middle of a narrow one
        const side = e.width >= 3.2 && !reverse ? Math.min(0.42, e.width / 2 - 1.35) : 0;
        leg.points.push({ x: q.x - q.dz * way * side, z: q.z + q.dx * way * side, width: e.width, wood: e.wood });
      }
    }
    for (const leg of legs) round(leg.points);
    return { legs, length };
  }
}

export const STEP = 0.5;
/** Rounds the corners of a line of points and keeps its ends. */
export function round(p: { x: number; z: number }[]) {
  for (let pass = 0; pass < 14; pass++) { let x = p[0].x, z = p[0].z; for (let i = 1; i < p.length - 1; i++) { const nx = (x + 2 * p[i].x + p[i + 1].x) / 4, nz = (z + 2 * p[i].z + p[i + 1].z) / 4; x = p[i].x; z = p[i].z; p[i].x = nx; p[i].z = nz; } }
}
