import * as THREE from 'three/webgpu';
import { MAT } from '../../assets/kit';

/** Edge of a voxel in metres; one light probe stands in every second voxel along each axis. */
export const VOXEL = 0.1, STEP = 2;
/** Light passes these. A mirror or a screen is `glass` in the fixed model and does stop it; panes are handed over apart. */
const CLEAR = new Set<number>([MAT.poolWater, MAT.lamp]);

export interface LeafCells { at: Uint32Array; value: Uint32Array }

/**
 * A model as small cubes, each with its mean colour and how much of the light it stops. `opacity` follows from the area of
 * the surfaces inside a cube, so louvres, nets and thin poles let a part of the light through.
 */
export class VoxelGrid {
  readonly n: [number, number, number];
  readonly probes: [number, number, number];
  /** Red, green, blue and opacity, 8 bits each. `still` is the part without doors. */
  readonly data: Uint32Array; private still: Uint32Array;
  /** For every probe: 1 = inside a closed room, 2 = in the hollow between a ceiling and the roof, which must not shine through, 3 = under the house. */
  readonly indoor: Uint8Array;

  constructor(readonly min: THREE.Vector3, max: THREE.Vector3) {
    this.probes = [0, 1, 2].map((i) => Math.ceil((max.getComponent(i) - min.getComponent(i)) / (VOXEL * STEP)) + 1) as [number, number, number];
    this.n = this.probes.map((v) => v * STEP) as [number, number, number];
    const total = this.n[0] * this.n[1] * this.n[2];
    this.data = new Uint32Array(total); this.still = new Uint32Array(total);
    this.indoor = new Uint8Array(this.probes[0] * this.probes[1] * this.probes[2]);
  }

  /** Spreads points over the triangles and adds up their area per cube. `clear`: also what light passes, such as panes. */
  private splat(g: THREE.BufferGeometry, m: THREE.Matrix4 | null, clear: boolean, each: (cell: number, area: number, r: number, gr: number, b: number) => void) {
    const P = g.getAttribute('position').array, C = g.getAttribute('tint').array, M = g.getAttribute('mat').array, [nx, ny, nz] = this.n, e = m?.elements, v = new Float64Array(9), mx = this.min.x, my = this.min.y, mz = this.min.z;
    for (let t = 0; t < P.length / 9; t++) {
      if (!clear && CLEAR.has(Math.floor(M[t * 3] + 0.5))) continue;
      for (let k = 0; k < 9; k += 3) { const x = P[t * 9 + k], y = P[t * 9 + k + 1], z = P[t * 9 + k + 2]; if (e) { v[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; v[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; v[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } else { v[k] = x; v[k + 1] = y; v[k + 2] = z; } }
      const ax = (v[0] - mx) / VOXEL, ay = (v[1] - my) / VOXEL, az = (v[2] - mz) / VOXEL, bx = (v[3] - v[0]) / VOXEL, by = (v[4] - v[1]) / VOXEL, bz = (v[5] - v[2]) / VOXEL, cx = (v[6] - v[0]) / VOXEL, cy = (v[7] - v[1]) / VOXEL, cz = (v[8] - v[2]) / VOXEL;
      const area = Math.hypot(by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx) * 0.5 * VOXEL * VOXEL; if (area < 1e-7) continue;
      const k = Math.max(1, Math.ceil(Math.sqrt(Math.max(bx * bx + by * by + bz * bz, cx * cx + cy * cy + cz * cz, (bx - cx) ** 2 + (by - cy) ** 2 + (bz - cz) ** 2)) / 0.7)), part = area / (k * k), r = C[t * 9], gr = C[t * 9 + 1], bl = C[t * 9 + 2];
      for (let i = 0; i < k; i++) for (let j = 0; j < k - i; j++) for (let half = i + j < k - 1 ? 1 : 0; half >= 0; half--) {
        const u = (i + (half ? 2 / 3 : 1 / 3)) / k, w = (j + (half ? 2 / 3 : 1 / 3)) / k, ix = Math.floor(ax + bx * u + cx * w), iy = Math.floor(ay + by * u + cy * w), iz = Math.floor(az + bz * u + cz * w);
        if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) continue;
        each(ix + nx * (iy + ny * iz), part, r, gr, bl);
      }
    }
  }

  private pack(cells: Map<number, number[]> | Float32Array, out: Uint32Array | Map<number, number>) {
    const one = (area: number, r: number, g: number, b: number) => { const q = (v: number) => Math.min(235, Math.round((v / area) * 255)); return q(r) | (q(g) << 8) | (q(b) << 16) | (Math.min(255, Math.round((area / (VOXEL * VOXEL)) * 255)) << 24); };
    if (cells instanceof Map) { const m = out as Map<number, number>; for (const [i, v] of cells) m.set(i, one(v[0], v[1], v[2], v[3]) >>> 0); return; }
    if (out instanceof Map) return;
    for (let i = 0; i < out.length; i++) if (cells[i * 4] > 0) out[i] = one(cells[i * 4], cells[i * 4 + 1], cells[i * 4 + 2], cells[i * 4 + 3]);
  }

  /** `sheer`: cloth that lets about half of the light through. */
  build(fixed: THREE.BufferGeometry, sheer?: THREE.BufferGeometry) {
    const sum = new Float32Array(this.data.length * 4);
    this.splat(fixed, null, false, (i, a, r, g, b) => { const k = i * 4; sum[k] += a; sum[k + 1] += a * r; sum[k + 2] += a * g; sum[k + 3] += a * b; });
    if (sheer) this.splat(sheer, null, false, (i, a, r, g, b) => { const k = i * 4; a *= 0.3; sum[k] += a; sum[k + 1] += a * r; sum[k + 2] += a * g; sum[k + 3] += a * b; });
    this.pack(sum, this.still); this.data.set(this.still);
  }

  /** The cubes that a door leaf fills in a place; about 3 ms for a louvred one. */
  leaf(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): LeafCells {
    const cells = new Map<number, number[]>();
    this.splat(geometry, matrix, false, (i, a, r, g, b) => { const v = cells.get(i); if (v) { v[0] += a; v[1] += a * r; v[2] += a * g; v[3] += a * b; } else cells.set(i, [a, a * r, a * g, a * b]); });
    const at: number[] = [], value: number[] = [], out = new Map<number, number>(); for (const i of cells.keys()) if (this.still[i] >>> 24 >= 200) cells.delete(i);
    this.pack(cells, out); for (const [i, v] of out) { at.push(i); value.push(v); }
    return { at: Uint32Array.from(at), value: Uint32Array.from(value) };
  }

  /** Takes leaves out of their `old` cubes and puts `all` into theirs. Returns the ranges of the data that may have changed. */
  doors(old: LeafCells[], moved: LeafCells[], all: LeafCells[]) {
    const slab = this.n[0] * this.n[1], slabs = new Set<number>(); for (const l of [...old, ...moved]) for (const i of l.at) slabs.add(Math.floor(i / slab));
    for (const l of old) for (const i of l.at) this.data[i] = this.still[i];
    for (const l of all) for (let k = 0; k < l.at.length; k++) this.data[l.at[k]] = l.value[k];
    return [...slabs].sort((a, b) => a - b).map((s) => [s * slab, slab] as const);
  }

  /** For every cube: 2 = the open air reaches it while all doors are shut, 1 = it borders on such a cube, 0 = shut in. Set by findRooms(). */
  private air = new Uint8Array(0);
  private spread(wall: Uint8Array) {
    const [nx, ny, nz] = this.n, total = nx * ny * nz, air = new Uint8Array(total); for (let i = 0; i < total; i++) air[i] = wall[i] === 2 ? 2 : 0;
    // one cube further along each axis in turn, which reaches the diagonal neighbours too
    let from = air.slice(); for (const [step, n] of [[1, nx], [nx, ny], [nx * ny, nz]]) { for (let i = 0; i < total; i++) if (!air[i]) { const c = Math.floor(i / step) % n; if ((c > 0 && from[i - step]) || (c < n - 1 && from[i + step])) air[i] = 1; } from = air.slice(); }
    this.air = air;
  }
  /** How far the open air reaches a place in the building, as above. Whatever lies beyond the cubes is outside. */
  airAt(p: THREE.Vector3) { const c = [0, 1, 2].map((a) => this.voxelOf(p.getComponent(a), a as 0 | 1 | 2)); return c.some((v, a) => v < 0 || v >= this.n[a]) ? 2 : this.air[c[0] + this.n[0] * (c[1] + this.n[1] * c[2])]; }
  /** For every triangle: 1 = it touches the open air, 0 = nobody outside can see it while the doors are shut and the panes covered. */
  outer(g: THREE.BufferGeometry, m: THREE.Matrix4 | null = null) {
    const P = g.getAttribute('position'), out = new Uint8Array(P.count / 3), [nx, ny, nz] = this.n, { air } = this, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), v = [a, b, c], open = (x: number, y: number, z: number) => { x = Math.floor(x); y = Math.floor(y); z = Math.floor(z); return x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz || air[x + nx * (y + ny * z)] > 0; };
    for (let t = 0; t < out.length; t++) {
      for (let k = 0; k < 3; k++) { v[k].fromBufferAttribute(P, t * 3 + k); if (m) v[k].applyMatrix4(m); v[k].sub(this.min).divideScalar(VOXEL); }
      // points up to 1.4 cubes apart are enough, as `air` reaches one cube into whatever it touches
      const k = Math.max(1, Math.ceil(Math.sqrt(Math.max(a.distanceToSquared(b), a.distanceToSquared(c), b.distanceToSquared(c))) / 1.4));
      b.sub(a); c.sub(a);
      // a face that looks outwards is seen through a seam in the boards before it: one more cube along its normal counts too
      n.crossVectors(b, c).normalize().multiplyScalar(1.2);
      look: for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
        const x = a.x + (b.x * i + c.x * j) / k, y = a.y + (b.y * i + c.y * j) / k, z = a.z + (b.z * i + c.z * j) / k;
        if (open(x, y, z) || open(x + n.x, y + n.y, z + n.z)) { out[t] = 1; break look; }
      }
    }
    return out;
  }

  voxelOf(p: number, axis: 0 | 1 | 2) { return Math.floor((p - this.min.getComponent(axis)) / VOXEL); }
  probeIndex(p: THREE.Vector3) {
    const c = [0, 1, 2].map((a) => Math.round(((p.getComponent(a) - this.min.getComponent(a)) / VOXEL - 0.5) / STEP));
    return c.some((v, a) => v < 0 || v >= this.probes[a]) ? -1 : c[0] + this.probes[0] * (c[1] + this.probes[1] * c[2]);
  }

  /**
   * Finds the rooms: what the outside air cannot reach when all doors are shut and panes are walls. Returns for every room
   * its box and a free point near its middle at eye height.
   */
  findRooms(panes: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 | null }[], used: THREE.Vector3[], floor: number) {
    const [nx, ny, nz] = this.n, total = nx * ny * nz, wall = new Uint8Array(total);
    for (let i = 0; i < total; i++) wall[i] = this.data[i] >>> 24 > 50 ? 1 : 0;
    for (const p of panes) this.splat(p.geometry, p.matrix, true, (i) => { wall[i] = 1; });
    const queue = new Int32Array(total);
    const flood = (start: number[], mark: number) => {
      let head = 0, tail = 0; for (const s of start) if (!wall[s]) { wall[s] = mark; queue[tail++] = s; }
      while (head < tail) {
        const i = queue[head++], x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
        if (x > 0 && !wall[i - 1]) { wall[i - 1] = mark; queue[tail++] = i - 1; } if (x < nx - 1 && !wall[i + 1]) { wall[i + 1] = mark; queue[tail++] = i + 1; }
        if (y > 0 && !wall[i - nx]) { wall[i - nx] = mark; queue[tail++] = i - nx; } if (y < ny - 1 && !wall[i + nx]) { wall[i + nx] = mark; queue[tail++] = i + nx; }
        const s = nx * ny; if (z > 0 && !wall[i - s]) { wall[i - s] = mark; queue[tail++] = i - s; } if (z < nz - 1 && !wall[i + s]) { wall[i + s] = mark; queue[tail++] = i + s; }
      }
      return queue.subarray(0, tail);
    };
    const border: number[] = []; for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (!x || !y || !z || x === nx - 1 || y === ny - 1 || z === nz - 1) border.push(x + nx * (y + ny * z));
    flood(border, 2); this.spread(wall);
    const rooms: { box: THREE.Box3; eye: THREE.Vector3; litres: number }[] = []; let mark = 3; const top = new Int16Array(nx * nz).fill(-1);
    const at = (i: number) => new THREE.Vector3((i % nx) + 0.5, (Math.floor(i / nx) % ny) + 0.5, Math.floor(i / (nx * ny)) + 0.5).multiplyScalar(VOXEL).add(this.min);
    for (let i = 0; i < total; i++) if (!wall[i]) {
      const cells = flood([i], mark), held = used.some((p) => { const c = [0, 1, 2].map((a) => this.voxelOf(p.getComponent(a), a as 0 | 1 | 2)); for (let y = 0; y < 4; y++) if (wall[c[0] + nx * (c[1] + y + ny * c[2])] === mark) return true; return false; });
      if (cells.length < 4000 || !held) { for (const c of cells) wall[c] = 1; continue; } // hollows below 4 cubic metres
      // its walls are looked for at the height of people: gaps in the model may join a room to the space under the roof
      const box = new THREE.Box3(), mean = new THREE.Vector3(), low = this.voxelOf(floor + 0.3, 1), high = this.voxelOf(floor + 2.2, 1); let count = 0;
      for (const c of cells) { const y = Math.floor(c / nx) % ny; if (y < low || y > high) continue; const p = at(c); box.expandByPoint(p); mean.add(p); count++; if (y === high) { let u = c; while (wall[u + nx] === mark && Math.floor(u / nx) % ny < ny - 1) u += nx; const k = Math.floor(u / nx) % ny, xz = (c % nx) + nx * Math.floor(c / (nx * ny)); top[xz] = k; box.max.y = Math.max(box.max.y, at(u).y); } }
      if (!count) continue; box.min.y = floor;
      box.expandByScalar(VOXEL / 2); mean.divideScalar(count); mean.y = floor + 1.6;
      let eye = mean, best = Infinity; for (const c of cells) { const p = at(c), d = p.distanceToSquared(mean); if (d < best) { best = d; eye = p; } }
      rooms.push({ box, eye, litres: cells.length }); mark++;
    }
    // the highest ceiling within a metre; above it lies the roof
    const ceiling = (x: number, z: number) => { let h = -1; for (let j = -10; j <= 10; j += 5) for (let i = -10; i <= 10; i += 5) if (x + i >= 0 && x + i < nx && z + j >= 0 && z + j < nz) h = Math.max(h, top[x + i + nx * (z + j)]); return h; };
    const [px, py, pz] = this.probes;
    for (let z = 0; z < pz; z++) for (let y = 0; y < py; y++) for (let x = 0; x < px; x++) this.indoor[x + px * (y + py * z)] = wall[x * STEP + nx * (y * STEP + ny * z * STEP)] > 2 && y * STEP <= ceiling(x * STEP, z * STEP) + 1 ? 1 : 0;
    // walls, furniture and doors belong to the room that they stand in or border on
    const grown = this.indoor.slice(), s = [1, px, px * py];
    for (let i = 0; i < grown.length; i++) if (!grown[i]) { const x = i % px, y = Math.floor(i / px) % py, z = Math.floor(i / (px * py)), v = x * STEP + nx * (y * STEP + ny * z * STEP); if (wall[v] === 1 && ((x && grown[i - s[0]]) || (x < px - 1 && grown[i + s[0]]) || (y && grown[i - s[1]]) || (y < py - 1 && grown[i + s[1]]) || (z && grown[i - s[2]]) || (z < pz - 1 && grown[i + s[2]]))) this.indoor[i] = 1; }
    const low = this.voxelOf(floor + 2, 1);
    for (let z = 0; z < pz; z++) for (let x = 0; x < px; x++) {
      let roofed = false; const col = x * STEP + nx * ny * z * STEP, full = (y: number) => this.data[col + nx * y] >>> 24 > 90;
      for (let y = ny - 1, below = -1; y >= low; y--) {
        if (full(y)) { roofed = true; continue; }
        if (!roofed) continue;
        if (below < 0 || below >= y) { below = y; while (below > 0 && !full(below)) below--; }
        const i = x + px * ((y >> 1) + py * z); if (below >= low && !(y % STEP) && !(this.indoor[i] && rooms.some((r) => r.box.containsPoint(at(col + nx * y))))) this.indoor[i] = 2; // also where a gap in the model joins it to a room
      }
      if (roofed) for (let y = 0; (y + 0.5) * STEP * VOXEL + this.min.y < floor - 0.1; y++) this.indoor[x + px * (y + py * z)] = 3;
    }
    return rooms.sort((a, b) => b.litres - a.litres);
  }
}
