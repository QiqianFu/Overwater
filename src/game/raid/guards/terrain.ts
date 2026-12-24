import * as THREE from 'three/webgpu';
import type { Layout } from '../../../world/layout';
import type { CollisionWorld } from '../../../world/physics';
import { Ground, Net, finish, type Edge, type Lane, type Route } from '../../people/life/net';
import { barred, closed } from '../zone';
import { BEAM, RANGE } from './fan';

// What the guards know of the island, worked out once: the net of ways that the people of the island walk on (people/life/net.ts),
// places on it where a guard stops and looks around, short ways off the paths into the gardens, and what stops the light.

/** A place where a guard stops. */
export interface Post {
  id: number; x: number; y: number; z: number;
  /** The sample of the net it lies on; a place in a garden hangs on the sample where one leaves the path. */
  edge: number; k: number;
  kind: Edge['kind'] | 'garden';
  /** Which part of the net: the ways do not all hang together, and nobody walks from one part to another. */
  part: number;
  /** Nothing goes on from here: the door of a villa, the head of a jetty, the far end of a garden. */
  end: boolean;
  /** Into the garden and back. */
  out?: Route; back?: Route;
  /** A post from which one looks at the doors of villas: the directions to turn the light to. */
  faces?: number[];
  /** A place on the lane behind the villas where the man of that lane stops on his round; nobody else is sent there. */
  round?: boolean;
}
/** The door of a house that can be broken into: where somebody stands at its lock, and the direction out of the house. */
export interface Doorstep { x: number; y: number; z: number; ox: number; oz: number }
export interface Trunk { x: number; z: number; r: number; top: number }
export interface Spot { edge: number; k: number; x: number; y: number; z: number }

const CELL = 8;
/** Metres between two posts in the gardens. */
const GARDENS = 15;
/** Metres of a lane that one guard walks up and down. */
const ROUND = 125;
const key = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);

export class Terrain {
  readonly ground: Ground; readonly net: Net; readonly posts: Post[] = [];
  /** Metres of ways that guards walk, by kind. */
  readonly lengths: Record<string, number> = {};
  private samples = new Map<number, number[]>(); private trunks: Map<string, Trunk[]>; private a = new THREE.Vector3(); private b = new THREE.Vector3();
  /** Per edge: the part of the net it belongs to, or -1 for scraps too short to patrol. */
  readonly part: Int32Array;

  constructor(readonly physics: CollisionWorld, readonly layout: Layout, bushes: { x: number; z: number; r: number }[], net?: Net, doors: Doorstep[] = []) {
    this.net = net ?? new Net(new Ground(physics, bushes, []), layout, []); this.ground = this.net.ground;
    // the trunks are kept by the collision world for its own use only
    this.trunks = (physics as unknown as { trunks: Map<string, Trunk[]> }).trunks;
    const { edges, nodes } = this.net, part = new Int32Array(nodes.length).fill(-1), size: number[] = [];
    for (let n = 0; n < nodes.length; n++) { if (part[n] >= 0) continue; const id = size.push(0) - 1, open = [n]; part[n] = id;
      while (open.length) { const m = open.pop()!; for (const e of nodes[m].edges) { const E = edges[e]; if (E.length === Infinity) continue; size[id] += E.length; const o = E.a === m ? E.b : E.a; if (part[o] < 0) { part[o] = id; open.push(o); } } } }
    this.part = new Int32Array(edges.length).fill(-1);
    edges.forEach((e, i) => { if (e.length === Infinity || size[part[e.a]] < 160 /* every edge was counted from both its ends */) return;
      // the villas in the sea are shut in a raid (zone.ts): their walkways are no ways of the guards, from the landing on
      for (let k = 0; k < e.n; k++) if (closed(e.x[k], e.z[k])) return;
      this.part[i] = part[e.a]; this.lengths[e.kind] = (this.lengths[e.kind] ?? 0) + e.length;
      for (let k = 0; k < e.n; k += 2) { const c = key(e.x[k], e.z[k]), l = this.samples.get(c); if (l) l.push(i, k); else this.samples.set(c, [i, k]); } });
    this.place(); this.gardens(); this.doors(doors);
  }

  /** Posts on the net: where ways meet or end, and every 30 metres or so in between. */
  private place() {
    const { edges, nodes } = this.net, degree = nodes.map((n) => n.edges.filter((e) => this.part[e] >= 0).length), taken: Post[] = [];
    const add = (edge: number, k: number, end: boolean) => {
      const e = edges[edge], x = e.x[k], z = e.z[k]; if (!end && taken.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) return;
      const p: Post = { id: this.posts.length, x, y: e.y[k], z, edge, k, kind: e.kind, end, part: this.part[edge] }; this.posts.push(p); taken.push(p);
    };
    // ends first, then crossings, then the long stretches
    edges.forEach((e, i) => { if (this.part[i] < 0) return; if (degree[e.a] === 1 && e.length > 2) add(i, 0, true); if (degree[e.b] === 1 && e.length > 2) add(i, e.n - 1, true); });
    edges.forEach((e, i) => { if (this.part[i] < 0 || e.kind === 'link') return; if (degree[e.a] > 2) add(i, 0, false); if (degree[e.b] > 2) add(i, e.n - 1, false); });
    edges.forEach((e, i) => { if (this.part[i] < 0 || e.kind === 'link' || e.length < 24) return; const m = Math.max(1, Math.round(e.length / 26)); for (let j = 0; j < m; j++) add(i, Math.min(e.n - 1, Math.round(((j + 0.5) * (e.n - 1)) / m)), false); });
  }

  /** Every square of two metres that one can walk to from the ways: its floor, the square one comes from, and how many squares it is from a way. */
  readonly grid = { size: 2, x0: 0, z0: 0, w: 0, h: 0, level: new Float32Array(0), parent: new Int32Array(0), hops: new Uint8Array(0), edge: new Int32Array(0), k: new Int32Array(0) };

  /** Floods the island from the ways outwards, square by square, as far as one can walk. */
  private flood() {
    const { edges } = this.net, g = this.grid, S = g.size; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    edges.forEach((e, i) => { if (this.part[i] < 0) return; for (let k = 0; k < e.n; k += 4) { x0 = Math.min(x0, e.x[k]); x1 = Math.max(x1, e.x[k]); z0 = Math.min(z0, e.z[k]); z1 = Math.max(z1, e.z[k]); } });
    g.x0 = Math.floor(x0 - 24); g.z0 = Math.floor(z0 - 24); g.w = Math.ceil((x1 + 24 - g.x0) / S); g.h = Math.ceil((z1 + 24 - g.z0) / S); const n = g.w * g.h;
    g.level = new Float32Array(n).fill(NaN); g.parent = new Int32Array(n).fill(-1); g.hops = new Uint8Array(n); g.edge = new Int32Array(n).fill(-1); g.k = new Int32Array(n);
    let open: number[] = []; this.ways = new Uint8Array(n);
    edges.forEach((e, i) => { if (this.part[i] < 0) return; for (let k = 0; k < e.n; k++) {
      const c = Math.floor((e.x[k] - g.x0) / S) + Math.floor((e.z[k] - g.z0) / S) * g.w; this.ways[c] = 1; if (!Number.isNaN(g.level[c])) continue;
      const cx = g.x0 + ((c % g.w) + 0.5) * S, cz = g.z0 + (Math.floor(c / g.w) + 0.5) * S; if (this.walk(e.x[k], e.z[k], e.y[k], cx, cz) < 1) continue; g.level[c] = this.height; g.edge[c] = i; g.k[c] = k; open.push(c);
    } });
    while (open.length) { const next: number[] = [];
      for (const c of open) { const ci = c % g.w, cj = Math.floor(c / g.w), cx = g.x0 + (ci + 0.5) * S, cz = g.z0 + (cj + 0.5) * S;
        for (let d = 0; d < 4; d++) { const i = ci + [1, -1, 0, 0][d], j = cj + [0, 0, 1, -1][d]; if (i < 0 || j < 0 || i >= g.w || j >= g.h) continue; const m = i + j * g.w; if (!Number.isNaN(g.level[m])) continue;
          const mx = g.x0 + (i + 0.5) * S, mz = g.z0 + (j + 0.5) * S; if (closed(mx, mz) || barred(cx, cz, mx, mz) || this.walk(cx, cz, g.level[c], mx, mz) < 1) continue; g.level[m] = this.height; g.parent[m] = c; g.hops[m] = Math.min(255, g.hops[c] + 1); g.edge[m] = g.edge[c]; g.k[m] = g.k[c]; next.push(m); } }
      open = next; }
  }

  /** Places that no way leads to, between the villas and under the palms, each with the way there from the nearest path and back. */
  private gardens() {
    this.flood(); const g = this.grid, S = g.size, far: number[] = [], made: Post[] = [];
    for (let c = 0; c < g.level.length; c++) if (g.hops[c] >= 3 && g.hops[c] <= 16) far.push(c);
    // the remotest first, so that the far corners get their post
    far.sort((a, b) => g.hops[b] - g.hops[a] || a - b);
    for (const c of far) {
      const x = g.x0 + ((c % g.w) + 0.5) * S, z = g.z0 + (Math.floor(c / g.w) + 0.5) * S, y = g.level[c];
      if (made.some((p) => Math.hypot(p.x - x, p.z - z) < GARDENS) || this.nearest(x, z, y, 6.5) || this.physics.ground.shoreAt(x, z) < 4) continue;
      const p = this.branch(c, x, y, z, 10); if (p) made.push(p);
    }
  }

  /** A post off the ways, at a place in the square c: the way there from where the island was flooded from, and back. */
  private branch(c: number, x: number, y: number, z: number, least: number): Post | null {
    const g = this.grid, S = g.size;
    // back along the squares to the way, then straightened wherever one can walk straight
    const e = this.net.edges[g.edge[c]], k = g.k[c], pts: number[][] = []; for (let m = c; m >= 0; m = g.parent[m]) pts.unshift([g.x0 + ((m % g.w) + 0.5) * S, g.z0 + (Math.floor(m / g.w) + 0.5) * S]); pts.unshift([e.x[k], e.z[k]]); if (Math.hypot(pts[pts.length - 1][0] - x, pts[pts.length - 1][1] - z) > 0.2) pts.push([x, z]);
    const line: number[][] = [[e.x[k], e.y[k], e.z[k]]]; let ok = true;
    for (let i = 0; i < pts.length - 1 && ok;) {
      const [ax, , az] = line[line.length - 1], ay = line[line.length - 1][1]; let j = pts.length - 1; while (j > i + 1 && this.walk(ax, az, ay, pts[j][0], pts[j][1], 0.4) < 1) j--;
      const L = Math.hypot(pts[j][0] - ax, pts[j][1] - az), n = Math.max(1, Math.ceil(L / 0.5)); let h = ay;
      for (let q = 1; q <= n && ok; q++) { const px = ax + ((pts[j][0] - ax) * q) / n, pz = az + ((pts[j][1] - az) * q) / n, s = this.ground.stand(px, pz, h, 0.3); if (s === null) ok = false; else { h = s; line.push([px, s, pz]); } }
      i = j;
    }
    const n = line.length - 1; if (!ok || n < least) return null;
    const lane: Lane = { n: n + 1, x: new Float32Array(n + 1), y: new Float32Array(n + 1), z: new Float32Array(n + 1), l: new Float32Array(n + 1).fill(0.2), r: new Float32Array(n + 1).fill(0.2) };
    for (let i = 0; i <= n; i++) { lane.x[i] = line[i][0]; lane.y[i] = line[i][1]; lane.z[i] = line[i][2]; }
    const out = finish([[lane, 0, n]], this.ground), back = finish([[lane, n, 0]], this.ground); if (!out || !back) return null;
    const p: Post = { id: this.posts.length, x: line[n][0], y: line[n][1], z: line[n][2], edge: g.edge[c], k, kind: 'garden', end: true, out, back, part: this.part[g.edge[c]] }; this.posts.push(p); return p;
  }

  /**
   * Before the doors that can be broken into: a place some metres out of the house from which the light falls on whoever
   * works at the lock. The villas stand wall to wall and their doors lie in the gaps between them, which no way passes.
   */
  private doors(doors: Doorstep[]) {
    const g = this.grid, S = g.size, a = this.a, b = this.b, made: Post[] = [];
    // the lanes behind the villas: where the path passes a door or the gap that leads to one, the man of that lane stops and turns his light on it
    const { edges } = this.net, lanes = new Map<string, { edge: number; k: number; doors: Doorstep[] }[]>(), sees = (edge: number, k: number, d: Doorstep) => { const e = edges[edge], far = Math.hypot(e.x[k] - d.x, e.z[k] - d.z); return far < 10.8 && far > 2.5 && this.physics.clear(a.set(e.x[k], e.y[k] + 1.2, e.z[k]), b.set(d.x, d.y + 1.2, d.z), false) ? far : Infinity; };
    for (const d of doors) {
      if (closed(d.x, d.z)) continue; let best = Infinity, at: { edge: number; k: number } | null = null;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const l = this.samples.get(key(d.x + i * CELL, d.z + j * CELL)); if (!l) continue;
        for (let q = 0; q < l.length; q += 2) { if (edges[l[q]].kind !== 'path') continue; const far = sees(l[q], l[q + 1], d); if (far < best) { best = far; at = { edge: l[q], k: l[q + 1] }; } } }
      if (!at) continue; const id = edges[at.edge].id, lane = lanes.get(id); if (lane) lane.push({ ...at, doors: [d] }); else lanes.set(id, [{ ...at, doors: [d] }]);
    }
    const covered = new Set<Doorstep>();
    for (const lane of lanes.values()) {
      const P = (o: { edge: number; k: number }) => [edges[o.edge].x[o.k], edges[o.edge].z[o.k]], far = (p: { edge: number; k: number }, q: { edge: number; k: number }) => Math.hypot(P(p)[0] - P(q)[0], P(p)[1] - P(q)[1]);
      // in the order in which they lie along the path, from one end of it
      let end = lane[0]; for (const o of lane) if (far(o, lane[0]) > far(end, lane[0])) end = o; lane.sort((p, q) => far(p, end) - far(q, end));
      // two doors near each other are looked at from one place between them, if both can be seen from there
      const stops: typeof lane = [];
      for (const o of lane) { const last = stops[stops.length - 1];
        if (last && last.edge === o.edge && far(last, o) < 12.5) { const k = Math.round((last.k + o.k) / 2), all = [...last.doors, ...o.doors]; if (all.every((d) => sees(o.edge, k, d) < Infinity)) { last.k = k; last.doors = all; continue; } }
        if (last && far(last, o) < 1) { last.doors.push(...o.doors); continue; } stops.push(o); }
      let run: Post[] = []; const close = () => { if (run.length >= 3) this.rounds.push(run); run = []; };
      for (const o of stops) { const e = edges[o.edge], x = e.x[o.k], z = e.z[o.k];
        const p: Post = { id: this.posts.length, x, y: e.y[o.k], z, edge: o.edge, k: o.k, kind: 'path', end: false, part: this.part[o.edge], round: true, faces: o.doors.map((d) => Math.atan2(d.x - x, d.z - z)) }; this.posts.push(p); for (const d of o.doors) covered.add(d);
        if (run.length && (Math.hypot(x - run[run.length - 1].x, z - run[run.length - 1].z) > 48 || Math.hypot(x - run[0].x, z - run[0].z) > ROUND)) close(); run.push(p); }
      close();
    }
    // the doors that no lane passes: a place off the ways for whoever roams there
    for (const d of doors) {
      if (closed(d.x, d.z) || covered.has(d)) continue;
      // one post serves two doors that face each other
      if (made.some((p) => { const far = Math.hypot(p.x - d.x, p.z - d.z), seen = far < 10.5 && this.physics.clear(a.set(p.x, p.y + 1.2, p.z), b.set(d.x, d.y + 1.2, d.z), false); if (seen) p.faces!.push(Math.atan2(d.x - p.x, d.z - p.z)); return seen; })) continue;
      let post: Post | null = null;
      for (const far of [5, 6, 4, 7, 3, 8]) for (const side of [0, 1, -1, 2, -2]) {
        if (post) break; const x = d.x + d.ox * far + d.oz * side, z = d.z + d.oz * far - d.ox * side, i = Math.floor((x - g.x0) / S), j = Math.floor((z - g.z0) / S); if (i < 0 || j < 0 || i >= g.w || j >= g.h) continue;
        const c = i + j * g.w, y = g.level[c]; if (Number.isNaN(y) || this.ground.stand(x, z, y, 0.3) === null || this.walk(g.x0 + (i + 0.5) * S, g.z0 + (j + 0.5) * S, y, x, z) < 1) continue;
        if (!this.physics.clear(a.set(x, this.height + 1.2, z), b.set(d.x, d.y + 1.2, d.z), false)) continue;
        post = this.branch(c, x, this.height, z, 2);
      }
      // a door in the gap between two villas: the nearest place that one can walk to and that looks into the gap
      if (!post) { const R = 10.5, n = Math.ceil(R / S), ci = Math.floor((d.x - g.x0) / S), cj = Math.floor((d.z - g.z0) / S), seen: { c: number; v: number }[] = [];
        for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) { if (i < 0 || j < 0 || i >= g.w || j >= g.h) continue; const c = i + j * g.w, y = g.level[c], x = g.x0 + (i + 0.5) * S, z = g.z0 + (j + 0.5) * S, far = Math.hypot(x - d.x, z - d.z); if (Number.isNaN(y) || far > R || far < 3) continue;
          if (Math.abs(y - d.y) < 1.2 && this.physics.clear(a.set(x, y + 1.2, z), b.set(d.x, d.y + 1.2, d.z), false)) seen.push({ c, v: far }); }
        seen.sort((p, q) => p.v - q.v);
        for (const { c } of seen.slice(0, 4)) { const x = g.x0 + ((c % g.w) + 0.5) * S, z = g.z0 + (Math.floor(c / g.w) + 0.5) * S; if (this.ground.stand(x, z, g.level[c], 0.3) === null) continue; post = this.branch(c, x, g.level[c], z, 2); if (post) break; }
      }
      if (post) { post.faces = [Math.atan2(d.x - post.x, d.z - post.z)]; made.push(post); }
    }
  }
  /** Rounds: posts along a lane of villas in their order. */
  readonly rounds: Post[][] = [];

  /** The sample of the net nearest to a point, on about the same level, within `most` metres. */
  nearest(x: number, z: number, y: number, most = 30, clear = false): Spot | null {
    const { edges } = this.net, r = Math.ceil(most / CELL); let best: Spot | null = null, d = most;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const l = this.samples.get(key(x + i * CELL, z + j * CELL)); if (!l) continue;
      for (let q = 0; q < l.length; q += 2) { const e = edges[l[q]], k = l[q + 1], dd = Math.hypot(e.x[k] - x, e.z[k] - z); if (dd >= d || Math.abs(e.y[k] - y) > 1.2) continue; if (clear && this.walk(x, z, y, e.x[k], e.z[k]) < 1) continue; d = dd; best = { edge: l[q], k, x: e.x[k], y: e.y[k], z: e.z[k] }; }
    }
    return best;
  }

  /**
   * From any place that can be reached on foot to the ways: square by square as the island was flooded, so every step of it
   * has been walked before. Returns the points to walk through (x and z in turns) and the sample of the net at their end.
   */
  way(x: number, z: number, y: number): { points: number[]; spot: Spot } | null {
    const g = this.grid, S = g.size, ci = Math.floor((x - g.x0) / S), cj = Math.floor((z - g.z0) / S);
    for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= g.w || j >= g.h) continue; const c = i + j * g.w; if (Number.isNaN(g.level[c]) || Math.abs(g.level[c] - y) > 1) continue;
      if (this.walk(x, z, y, g.x0 + (i + 0.5) * S, g.z0 + (j + 0.5) * S) < 1) continue;
      const points: number[] = []; for (let m = c; m >= 0; m = g.parent[m]) points.push(g.x0 + ((m % g.w) + 0.5) * S, g.z0 + (Math.floor(m / g.w) + 0.5) * S);
      const e = this.net.edges[g.edge[c]], k = g.k[c]; return { points, spot: { edge: g.edge[c], k, x: e.x[k], y: e.y[k], z: e.z[k] } };
    }
    return null;
  }

  /** Per square: which of its four neighbours has been tried (bits 0-3) and can be walked to (bits 4-7). */
  private links = new Uint8Array(0); private cost = new Float32Array(0); private came = new Int32Array(0); private mark = new Int32Array(0); private run = 0;
  /**
   * A way over the squares from one place to another, where the ways of the net do not help: from the beach to a path that
   * has no link to it, or out of a corner. Which squares are joined is found out as it is needed and kept. Null if there is
   * none within `most` squares looked at.
   */
  path(ax: number, az: number, ay: number, bx: number, bz: number, most = 500): number[] | null {
    const g = this.grid, S = g.size, n = g.level.length; if (this.links.length !== n) { this.links = new Uint8Array(n); this.cost = new Float32Array(n); this.came = new Int32Array(n); this.mark = new Int32Array(n); }
    const cell = (x: number, z: number, y: number | null) => { const ci = Math.floor((x - g.x0) / S), cj = Math.floor((z - g.z0) / S);
      for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= g.w || j >= g.h) continue; const c = i + j * g.w; if (Number.isNaN(g.level[c])) continue; if (y === null || this.walk(x, z, y, g.x0 + (i + 0.5) * S, g.z0 + (j + 0.5) * S) === 1) return c; } return -1; };
    const from = cell(ax, az, ay), to = cell(bx, bz, null); if (from < 0 || to < 0) return null;
    const { links, cost, came, mark } = this, run = ++this.run, open = [from], ti = to % g.w, tj = Math.floor(to / g.w), DI = [1, -1, 0, 0], DJ = [0, 0, 1, -1]; cost[from] = 0; came[from] = -1; mark[from] = run;
    for (let looked = 0; open.length && looked < most; looked++) {
      let b = 0, best = Infinity; for (let i = 0; i < open.length; i++) { const c = open[i], f = cost[c] + Math.hypot((c % g.w) - ti, Math.floor(c / g.w) - tj); if (f < best) { best = f; b = i; } }
      const c = open[b]; open[b] = open[open.length - 1]; open.pop();
      if (c === to) { const out: number[] = []; for (let m = c; m >= 0; m = came[m]) out.unshift(g.x0 + ((m % g.w) + 0.5) * S, g.z0 + (Math.floor(m / g.w) + 0.5) * S); return out; }
      const ci = c % g.w, cj = Math.floor(c / g.w);
      for (let d = 0; d < 4; d++) { const i = ci + DI[d], j = cj + DJ[d]; if (i < 0 || j < 0 || i >= g.w || j >= g.h) continue; const m = i + j * g.w; if (Number.isNaN(g.level[m])) continue;
        if (!(links[c] & (1 << d))) { links[c] |= 1 << d; if (this.walk(g.x0 + (ci + 0.5) * S, g.z0 + (cj + 0.5) * S, g.level[c], g.x0 + (i + 0.5) * S, g.z0 + (j + 0.5) * S) === 1 && Math.abs(this.height - g.level[m]) < 0.4) { links[c] |= 16 << d; links[m] |= 17 << (d ^ 1); } }
        if (!(links[c] & (16 << d))) continue; const v = cost[c] + 1; if (mark[m] === run && cost[m] <= v) continue; if (mark[m] !== run) open.push(m); mark[m] = run; cost[m] = v; came[m] = c; }
    }
    return null;
  }

  /** Is a place in a square that the ways can be reached from? Guards keep to those, so that they always find back. */
  known(x: number, z: number) { const g = this.grid, i = Math.floor((x - g.x0) / g.size), j = Math.floor((z - g.z0) / g.size), c = i + j * g.w; return i >= 0 && j >= 0 && i < g.w && j < g.h && (!Number.isNaN(g.level[c]) || this.ways[c] === 1); }
  /** Squares that a way runs through; on a narrow jetty the middle of the square may lie beside the planks. */
  private ways = new Uint8Array(0);

  /** How far one can walk straight from a to b, as a share of the way (1 = all of it). `end` gets the height reached. */
  walk(ax: number, az: number, ay: number, bx: number, bz: number, radius = 0.3) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 0.5)); let y = ay;
    for (let i = 1; i <= n; i++) { const h = this.ground.stand(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, y, radius); if (h === null) return (i - 1) / n; y = h; }
    this.height = y; return 1;
  }
  height = 0;

  /** Trunks that could stand in a guard's light. */
  trunksNear(x: number, z: number, into: Trunk[]) {
    into.length = 0; const R = RANGE + 1;
    for (let i = Math.floor((x - R) / 16); i <= Math.floor((x + R) / 16); i++) for (let j = Math.floor((z - R) / 16); j <= Math.floor((z + R) / 16); j++) for (const t of this.trunks.get(`${i},${j}`) ?? []) if (Math.hypot(t.x - x, t.z - z) < R + t.r) into.push(t);
    return into;
  }

  /** Metres that the light of a torch reaches from a point at the height of the beam in a direction, at most `range`. */
  light(x: number, y: number, z: number, angle: number, trunks: Trunk[], range: number = RANGE) {
    const { a, b, physics } = this, s = Math.sin(angle), c = Math.cos(angle), h = y + BEAM, half = range / 2; let best: number = range;
    // the collision world looks into the cells at both ends of a line only, so the line is taken in two halves
    a.set(x, h, z); b.set(x + s * half, h, z + c * half); let d = physics.reach(a, b);
    if (d < half) best = d; else { a.copy(b); b.set(x + s * range, h, z + c * range); d = physics.reach(a, b); if (d < half) best = half + d; }
    for (const t of trunks) {
      if (h > t.top) continue; const tx = t.x - x, tz = t.z - z, along = tx * s + tz * c; if (along <= 0 || along - t.r >= best) continue;
      const off = tx * c - tz * s, q = t.r * t.r - off * off; if (q <= 0) continue; const hit = along - Math.sqrt(q); if (hit < best) best = Math.max(0, hit);
    }
    return best;
  }

  /** Nothing solid between two points? Trunks count. */
  clear(a: THREE.Vector3, b: THREE.Vector3, trunks: Trunk[]) {
    if (!this.physics.clear(a, b, false)) return false;
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz); if (L < 1e-3) return true;
    for (const t of trunks) { const tx = t.x - a.x, tz = t.z - a.z, along = (tx * dx + tz * dz) / L; if (along <= 0 || along >= L) continue; if (Math.abs(tx * dz - tz * dx) / L < t.r && a.y + ((b.y - a.y) * along) / L < t.top) return false; }
    return true;
  }
}
