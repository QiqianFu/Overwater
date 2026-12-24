import * as THREE from 'three/webgpu';
import { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';
import { MAT } from '../assets/kit';
import type { Heightfield } from './heightfield';

export interface Collider { source: THREE.BufferGeometry; bvh: MeshBVH; matrix: THREE.Matrix4; normal: THREE.Matrix3; inverse: THREE.Matrix4; box: THREE.Box3 }
const CELL = 16;
/**
 * Water above the sea, such as a pool: a box in the space of a building and the height of its surface in the world.
 * `outline` ([x, z] in the same space) narrows the box to a pool that is not a rectangle. `pit`: the floor lies below the
 * ground, which has a hole there.
 */
export interface Basin { level: number; bottom: number; box: THREE.Box3; inverse: THREE.Matrix4; outline?: [number, number][]; pit?: boolean }

const within = (o: [number, number][], x: number, z: number) => {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) if (o[i][1] > z !== o[j][1] > z && x < ((o[j][0] - o[i][0]) * (z - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) c = !c;
  return c;
};

/** Everything solid: the ground, meshes (one search tree per geometry, shared by its copies) and tree trunks. */
export class CollisionWorld {
  private trees = new WeakMap<THREE.BufferGeometry, MeshBVH>();
  private cells = new Map<string, Collider[]>();
  private trunks = new Map<string, { x: number; z: number; r: number; top: number }[]>();
  private ray = new THREE.Ray(); private sight = new THREE.Ray(); private p = new THREE.Vector3(); private q = new THREE.Vector3(); private n = new THREE.Vector3();
  private seg = new THREE.Line3(); private box = new THREE.Box3(); private local = new THREE.Box3(); private tri = new ExtendedTriangle();
  constructor(readonly ground: Heightfield) {
    // the rock over the caves and under the overhangs of the outer reef (reef/slope.ts)
    for (const lid of ground.slope?.lids ?? []) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(lid.position, 3)); g.setIndex(new THREE.BufferAttribute(lid.index, 1)); this.add(g); }
  }

  readonly basins: Basin[] = [];
  private pits = new Map<string, Basin[]>(); private sunk = new Map<string, Basin[]>();

  private holds(b: Basin, x: number, z: number) {
    const q = this.q.set(x, 0, z).applyMatrix4(b.inverse);
    return q.x > b.box.min.x && q.x < b.box.max.x && q.z > b.box.min.z && q.z < b.box.max.z && (!b.outline || within(b.outline, q.x, q.z));
  }

  /** The pool that holds this point; a little above its surface still counts. */
  basin(x: number, y: number, z: number) {
    for (const b of this.basins) if (y <= b.level + 0.6 && y >= b.bottom - 0.3 && this.holds(b, x, z)) return b;
    return null;
  }

  /** The pool over or under a place, whatever the height; the highest when one lies above another. */
  basinAt(x: number, z: number) {
    let best: Basin | null = null;
    for (const b of this.basins) if ((!best || b.level > best.level) && this.holds(b, x, z)) best = b;
    return best;
  }

  /** Is a pool that was registered with addBasin within `r` metres of a place? For routes that should keep off the edge. */
  poolWithin(x: number, z: number, r: number) {
    const list = this.sunk.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`); if (!list) return false;
    for (const b of list) for (let k = 0; k < 9; k++) if (this.holds(b, x + (k ? Math.cos(k * 0.7854) * r : 0), z + (k ? Math.sin(k * 0.7854) * r : 0))) return true;
    return false;
  }

  /** Registers a pool. `around`: its box in the world, needed when its floor lies below the ground. */
  addBasin(b: Basin, around?: THREE.Box3) {
    this.basins.push(b);
    if (around) for (let i = Math.floor((around.min.x - 1) / CELL); i <= Math.floor((around.max.x + 1) / CELL); i++) for (let j = Math.floor((around.min.z - 1) / CELL); j <= Math.floor((around.max.z + 1) / CELL); j++) {
      const k = `${i},${j}`, list = this.sunk.get(k); if (list) list.push(b); else this.sunk.set(k, [b]);
    }
    if (b.pit && around) for (let i = Math.floor(around.min.x / CELL); i <= Math.floor(around.max.x / CELL); i++) for (let j = Math.floor(around.min.z / CELL); j <= Math.floor(around.max.z / CELL); j++) {
      const k = `${i},${j}`, list = this.pits.get(k); if (list) list.push(b); else this.pits.set(k, [b]);
    }
    return b;
  }

  /** `reach`: matrices of other places the thing will move to, see move(). */
  add(geometry: THREE.BufferGeometry, matrix = new THREE.Matrix4(), reach: THREE.Matrix4[] = []) {
    let bvh = this.trees.get(geometry);
    if (!bvh) {
      // the tree reorders its index, so give it a geometry of its own over the same positions
      const g = new THREE.BufferGeometry(); g.setAttribute('position', geometry.getAttribute('position'));
      if (geometry.index) g.setIndex(geometry.index.clone());
      this.trees.set(geometry, (bvh = new MeshBVH(g)));
    }
    const box = bvh.getBoundingBox(new THREE.Box3()).applyMatrix4(matrix), c = { source: geometry, bvh, matrix: matrix.clone(), inverse: matrix.clone().invert(), normal: new THREE.Matrix3().getNormalMatrix(matrix), box }, all = box.clone();
    for (const m of reach) all.union(bvh.getBoundingBox(new THREE.Box3()).applyMatrix4(m));
    for (let i = Math.floor(all.min.x / CELL); i <= Math.floor(all.max.x / CELL); i++) for (let j = Math.floor(all.min.z / CELL); j <= Math.floor(all.max.z / CELL); j++) {
      const k = `${i},${j}`, list = this.cells.get(k); if (list) list.push(c); else this.cells.set(k, [c]);
    }
    return c as Collider;
  }

  /** Puts a thing, such as a door leaf, somewhere else within the reach given to add(). */
  move(c: Collider, matrix: THREE.Matrix4) {
    c.matrix.copy(matrix); c.inverse.copy(matrix).invert(); c.normal.getNormalMatrix(matrix); c.bvh.getBoundingBox(c.box).applyMatrix4(matrix);
  }

  /** Two versions of a building use the same spatial index. Keep the swept bounds of moving doors. */
  switchable(sources: Set<THREE.BufferGeometry>) {
    const entries: [Collider[], Collider][] = [];
    for (const cell of this.cells.values()) for (const c of cell) if (sources.has(c.source)) entries.push([cell,c]);
    let active = true;
    return (on: boolean) => {
      if (active === on) return;
      for (const [cell,c] of entries) { if (on) cell.push(c); else cell.splice(cell.indexOf(c),1); }
      active = on;
    };
  }

  /** Takes a thing out again. Only for things added without `reach`. */
  remove(c: Collider) {
    for (let i = Math.floor(c.box.min.x / CELL); i <= Math.floor(c.box.max.x / CELL); i++) for (let j = Math.floor(c.box.min.z / CELL); j <= Math.floor(c.box.max.z / CELL); j++) { const l = this.cells.get(`${i},${j}`), k = l ? l.indexOf(c) : -1; if (k >= 0) l!.splice(k, 1); }
  }

  addTrunk(t: { x: number; z: number; r: number; top: number }) {
    const k = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`, list = this.trunks.get(k); if (list) list.push(t); else this.trunks.set(k, [t]);
  }

  trunkWithin(x: number, z: number, r: number) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (this.trunks.get(`${Math.floor(x / CELL) + i},${Math.floor(z / CELL) + j}`)?.some((t) => Math.hypot(t.x - x, t.z - z) < r)) return true;
    return false;
  }

  private found: { source: THREE.BufferGeometry; vertex: number } | null = null;

  /** The floor below a point, with its surface class (a value of MAT, or null for the bare ground) and colour. */
  under(x: number, z: number, from: number) {
    const y = this.floor(x, z, from), f = this.found, mat = f?.source.getAttribute('mat'), tint = f?.source.getAttribute('tint');
    return { y, mat: f && mat ? Math.floor(mat.getX(f.vertex) + 0.5) : null, tint: f && tint ? [tint.getX(f.vertex), tint.getY(f.vertex), tint.getZ(f.vertex)] : [0, 0, 0] };
  }

  /** Can one see from a to b? The ground and plants are ignored; with `glass`, panes do not block the view. */
  clear(a: THREE.Vector3, b: THREE.Vector3, glass = true) {
    const seen = new Set<Collider>(), n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 6)), world = this.sight.set(a, this.q.subVectors(b, a).normalize()), length = a.distanceTo(b);
    for (let i = 0; i <= n; i++) for (const c of this.cells.get(`${Math.floor((a.x + ((b.x - a.x) * i) / n) / CELL)},${Math.floor((a.z + ((b.z - a.z) * i) / n) / CELL)}`) ?? []) {
      if (seen.has(c)) continue; seen.add(c);
      if (!c.box.containsPoint(a) && (!world.intersectBox(c.box, this.p) || this.p.distanceTo(a) > length)) continue;
      const from = this.p.copy(a).applyMatrix4(c.inverse), mat = c.source.getAttribute('mat');
      this.ray.direction.copy(b).applyMatrix4(c.inverse).sub(from); let left = this.ray.direction.length(); this.ray.direction.normalize(); this.ray.origin.copy(from);
      for (let k = 0; k < 6; k++) {
        const hit = c.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, left);
        if (!hit) break;
        if (!glass || !mat || Math.floor(mat.getX(hit.face!.a) + 0.5) !== MAT.glass) return false;
        this.ray.origin.addScaledVector(this.ray.direction, hit.distance + 0.005); left -= hit.distance + 0.005;
      }
    }
    return true;
  }

  /** Metres from a to the first solid thing on the way to b and `beyond`, panes included; Infinity when there is none. */
  reach(a: THREE.Vector3, b: THREE.Vector3, beyond = 0) {
    const way = this.n.subVectors(b, a), length = way.length() + beyond; way.normalize(); let best = Infinity; const world = this.sight.set(a, way), x = way.x, y = way.y, z = way.z;
    const cell = (px: number, pz: number) => `${Math.floor(px / CELL)},${Math.floor(pz / CELL)}`, near = cell(a.x, a.z), far = cell(a.x + x * length, a.z + z * length);
    for (const k of near === far ? [near] : [near, far]) for (const c of this.cells.get(k) ?? []) {
      if (!c.box.containsPoint(a) && (!world.intersectBox(c.box, this.p) || this.p.distanceTo(a) > Math.min(length, best))) continue;
      const from = this.ray.origin.copy(a).applyMatrix4(c.inverse), to = this.ray.direction.set(a.x + x * length, a.y + y * length, a.z + z * length).applyMatrix4(c.inverse).sub(from), left = to.length(); to.normalize();
      const hit = c.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, left); if (hit) best = Math.min(best, (hit.distance / left) * length);
    }
    return best;
  }

  /** Height of the highest walkable surface at or below `from`. */
  floor(x: number, z: number, from: number) {
    let best = this.ground.at(x, z); this.found = null;
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`, pits = this.pits.get(key);
    // the ground is cut away where a pool is sunk into it: there the lining of the pool is the floor
    if (pits) for (const b of pits) if (b.bottom < best && this.holds(b, x, z)) { best = b.bottom - 0.05; break; }
    for (const c of this.cells.get(key) ?? []) {
      if (x < c.box.min.x || x > c.box.max.x || z < c.box.min.z || z > c.box.max.z || c.box.min.y > from) continue;
      let start = from;
      // step past steep faces such as the edge of a railing
      for (let i = 0; i < 4 && start > best; i++) {
        this.ray.origin.set(x, start, z).applyMatrix4(c.inverse); this.ray.direction.set(0, -1, 0).transformDirection(c.inverse);
        const hit = c.bvh.raycastFirst(this.ray, THREE.DoubleSide);
        if (!hit) break;
        const y = this.p.copy(hit.point).applyMatrix4(c.matrix).y;
        this.n.copy(hit.face!.normal).applyMatrix3(c.normal).normalize();
        if (Math.abs(this.n.y) > 0.6) { if (y > best) { best = y; this.found = { source: c.source, vertex: hit.face!.a }; } break; }
        start = y - 0.01;
      }
    }
    return best;
  }

  /** Is there a roof within `reach` metres above this point? */
  covered(x: number, y: number, z: number, reach = 9) {
    return (this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []).some((c) => {
      if (c.box.max.y < y) return false;
      this.ray.origin.set(x, y, z).applyMatrix4(c.inverse); this.ray.direction.set(0, 1, 0).transformDirection(c.inverse);
      const hit = c.bvh.raycastFirst(this.ray, THREE.DoubleSide);
      return !!hit && this.p.copy(hit.point).applyMatrix4(c.matrix).y < y + reach;
    });
  }

  /** Pushes an upright capsule out of everything solid. `flat` keeps the push horizontal. Returns the distance moved. */
  push(position: THREE.Vector3, bottom: number, top: number, radius: number, flat: boolean) {
    const x0 = position.x, y0 = position.y, z0 = position.z;
    for (let pass = 0; pass < 3; pass++) {
      const x = position.x, z = position.z, seen = new Set<Collider>();
      this.seg.start.set(x, position.y + bottom + radius, z); this.seg.end.set(x, position.y + top - radius, z);
      const cells = [];
      for (const i of new Set([Math.floor((x - radius) / CELL), Math.floor((x + radius) / CELL)])) for (const j of new Set([Math.floor((z - radius) / CELL), Math.floor((z + radius) / CELL)])) cells.push(`${i},${j}`);
      for (const k of cells) {
        for (const c of this.cells.get(k) ?? []) {
          if (seen.has(c)) continue; seen.add(c);
          this.box.makeEmpty().expandByPoint(this.seg.start).expandByPoint(this.seg.end).expandByScalar(radius);
          if (!this.box.intersectsBox(c.box)) continue;
          this.local.copy(this.box).applyMatrix4(c.inverse);
          c.bvh.shapecast({
            intersectsBounds: (b) => b.intersectsBox(this.local),
            intersectsTriangle: (t) => {
              this.tri.a.copy(t.a).applyMatrix4(c.matrix); this.tri.b.copy(t.b).applyMatrix4(c.matrix); this.tri.c.copy(t.c).applyMatrix4(c.matrix); this.tri.needsUpdate = true;
              const d = this.tri.closestPointToSegment(this.seg, this.p, this.q);
              if (d >= radius) return false;
              const dir = this.q.sub(this.p);
              if (d < 1e-6) this.tri.getNormal(dir);
              if (flat) { dir.y = 0; if (dir.length() < 0.3 * d) return false; }
              if (dir.lengthSq() < 1e-12) return false;
              dir.normalize().multiplyScalar(radius - d);
              this.seg.start.add(dir); this.seg.end.add(dir);
              return false;
            },
          });
        }
        for (const t of this.trunks.get(k) ?? []) {
          const dx = this.seg.start.x - t.x, dz = this.seg.start.z - t.z, d = Math.hypot(dx, dz), r = t.r + radius;
          if (d >= r || d < 1e-6 || position.y > t.top) continue;
          this.p.set((dx / d) * (r - d), 0, (dz / d) * (r - d)); this.seg.start.add(this.p); this.seg.end.add(this.p);
        }
      }
      const moved = Math.hypot(this.seg.start.x - x, this.seg.start.z - z) + Math.abs(this.seg.start.y - position.y - bottom - radius);
      position.set(this.seg.start.x, this.seg.start.y - bottom - radius, this.seg.start.z);
      if (moved < 1e-4) break;
    }
    return Math.hypot(position.x - x0, position.y - y0, position.z - z0);
  }
}
