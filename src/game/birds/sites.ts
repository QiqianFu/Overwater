import * as THREE from 'three/webgpu';
import { inside, lineDistance, rectDistance, signedDistance, walkLine, type Rect } from '../../world/geo';
import type { Layout, P2 } from '../../world/layout';
import { PALMS } from '../../world/vegetation/palm';
import { windTime } from '../../world/wind';
import type { World } from '../../world/world';

const CELL = 2;
/** A place on a palm frond. `g` = the same place in the space of the plant and `n` its number, from which the wind moves it. */
export interface Perch { x: number; y: number; z: number; gx: number; gz: number; n: number; palm: number; /** Direction away from the trunk. */ out: number; taken: boolean }
export interface Spot { x: number; y: number; z: number; kind: 'shallow' | 'jetty' | 'rock'; /** Direction to the open water. */ sea: number; taken: boolean }

const pcg = (seed: number) => { const s = (Math.imul(seed, 747796405) + 2891336453) >>> 0, w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0; return (((w >>> 22) ^ w) >>> 0) / 2 ** 32; };

/** Piers come down to the beach on ramps that the plan does not draw: the line is made 8 m longer at both ends. */
const ramped = (p: P2[]): P2[] => { const on = (a: P2, b: P2): P2 => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [b[0] + ((b[0] - a[0]) / L) * 8, b[1] + ((b[1] - a[1]) / L) * 8]; }; return [on(p[1], p[0]), ...p, on(p[p.length - 2], p[p.length - 1])]; };

/** What birds need to know of the island: how high everything stands, where they can sit, stand and feed. */
export class Sites {
  /** Height of the highest thing at a place: ground, building, jetty, furniture; plants are left out. */
  private top: Float32Array; /** 1 where something has been built. */ private built: Uint8Array; readonly x0: number; readonly z0: number; readonly nx: number; readonly nz: number;
  private trunks = new Map<number, { x: number; z: number; r: number; top: number }[]>();
  readonly perches: Perch[] = []; readonly spots: Spot[] = []; readonly beaches: { x: number; z: number }[] = []; readonly covers: { x: number; z: number }[] = [];
  private probe = new THREE.Vector3();

  constructor(private world: World, private layout: Layout, random: () => number) {
    const f = world.field; this.x0 = f.x0; this.z0 = f.z0; this.nx = Math.ceil(((f.nx - 1) * 2) / CELL) + 1; this.nz = Math.ceil(((f.nz - 1) * 2) / CELL) + 1;
    const built = (this.built = new Uint8Array(this.nx * this.nz)), top = (this.top = new Float32Array(this.nx * this.nz)); for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) top[j * this.nx + i] = Math.max(0, f.at(this.x0 + i * CELL, this.z0 + j * CELL));
    const raise = (x0: number, x1: number, z0: number, z1: number, y: number, hit: (x: number, z: number) => boolean) => {
      for (let j = Math.max(0, Math.floor((z0 - this.z0) / CELL)); j <= Math.min(this.nz - 1, Math.ceil((z1 - this.z0) / CELL)); j++) for (let i = Math.max(0, Math.floor((x0 - this.x0) / CELL)); i <= Math.min(this.nx - 1, Math.ceil((x1 - this.x0) / CELL)); i++)
        { const k = j * this.nx + i; if (y > top[k] - 0.3 && hit(this.x0 + i * CELL, this.z0 + j * CELL)) { top[k] = Math.max(top[k], y); built[k] = 1; } }
    };
    for (const p of world.placed) { const r: Rect = p.rect, R = Math.hypot(r.w, r.d) / 2 + 2; raise(r.x - R, r.x + R, r.z - R, r.z + R, p.matrix.elements[13] + p.asset.meta.height * p.matrix.elements[5], (x, z) => rectDistance(r, x, z) < 1.6); }
    for (const p of [...layout.piers.map((q) => ({ ...q, points: ramped(q.points), y: q.y + (q.rail ? 1.2 : 0.1) })), ...layout.breakwaters.map((q) => ({ ...q, y: q.height + 0.5 }))]) {
      const xs = p.points.map((q) => q[0]), zs = p.points.map((q) => q[1]), m = p.width / 2 + 1.5; raise(Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...zs) - m, Math.max(...zs) + m, p.y, (x, z) => lineDistance(p.points, x, z) < m);
    }
    // trunks of palms and broadleaf trees as the walker meets them; findPalms adds the bent upper parts
    for (const l of (world.physics as unknown as { trunks: Map<string, { x: number; z: number; r: number; top: number }[]> }).trunks.values()) for (const t of l) this.addTrunk(t);
    this.findPalms(random); this.findSpots(random);
  }

  private key(x: number, z: number) { return (Math.floor(x / 4) + 2048) * 8192 + Math.floor(z / 4) + 2048; }
  private addTrunk(t: { x: number; z: number; r: number; top: number }) { const k = this.key(t.x, t.z), l = this.trunks.get(k); if (l) l.push(t); else this.trunks.set(k, [t]); }
  /** Height of whatever stands here, without plants. Takes the highest of the four corners. */
  height(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); if (i < 0 || j < 0 || i + 1 >= this.nx || j + 1 >= this.nz) return 0;
    const k = j * this.nx + i, t = this.top; return Math.max(t[k], t[k + 1], t[k + this.nx], t[k + this.nx + 1]);
  }
  private near(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); if (i < 0 || j < 0 || i + 1 >= this.nx || j + 1 >= this.nz) return 0;
    const k = j * this.nx + i, b = this.built; return b[k] | b[k + 1] | b[k + this.nx] | b[k + this.nx + 1];
  }
  ground(x: number, z: number) { return this.world.field.at(x, z); }
  shore(x: number, z: number) { return this.world.field.shoreAt(x, z); }
  trunk(x: number, y: number, z: number, r: number) {
    const i = Math.floor(x / 4), j = Math.floor(z / 4);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.trunks.get((i + a + 2048) * 8192 + j + b + 2048); if (l) for (const t of l) if (y < t.top + 0.2 && Math.hypot(t.x - x, t.z - z) < t.r + r) return true; }
    return false;
  }
  /** Can a bird stand here on the ground: nothing solid within `r` metres up to its height? */
  free(x: number, z: number, r: number, tall: number) {
    const y = this.ground(x, z); if (this.trunk(x, y + 0.5, z, r)) return false;
    if (!this.near(x, z)) return true; // far from everything built
    if (this.world.physics.covered(x, y + 0.2, z)) return false;
    return this.world.physics.push(this.probe.set(x, y, z), -0.04, Math.max(tall, 2 * r + 0.01), r, false) < 0.01;
  }
  /** Is something built within `r` metres of this point in the air? */
  solid(x: number, y: number, z: number, r: number) { return !!this.near(x, z) && y < this.height(x, z) + r && this.world.physics.push(this.probe.set(x, y - r, z), 0, 2 * r + 0.001, r, false) > 0.005; }
  /** A straight walk over the ground. `ok` is asked for the height of the ground at every step. */
  walkable(x0: number, z0: number, x1: number, z1: number, r: number, tall: number, ok: (ground: number) => boolean) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 0.22)); let before = this.ground(x0, z0);
    for (let i = 1; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n, g = this.ground(x, z); if (!ok(g) || Math.abs(g - before) > 0.14 || !this.free(x, z, r, tall)) return false; before = g; }
    return true;
  }

  private findPalms(random: () => number) {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), ribs = new Map<THREE.BufferGeometry, { palm: number; at: THREE.Vector3[]; hub: THREE.Vector3 } | null>();
    this.world.scenery.traverse((o) => {
      if (!(o instanceof THREE.LOD) || !(o.levels[0]?.object instanceof THREE.Group)) return;
      for (const mesh of o.levels[0].object.children) {
        if (!(mesh instanceof THREE.InstancedMesh) || !mesh.geometry.getAttribute('wind')) continue;
        let known = ribs.get(mesh.geometry);
        if (known === undefined) {
          // a palm is recognised by the many ribs that start where one of the known shapes has its crown
          const pos = mesh.geometry.getAttribute('position'), wind = mesh.geometry.getAttribute('wind'); known = null; mesh.geometry.computeBoundingBox();
          if (mesh.geometry.boundingBox!.max.y > 4) PALMS.forEach((s, palm) => {
            if (known) return; const hub = new THREE.Vector3(s.bend, s.height, 0.25 * s.bend * Math.sin(2.2)), at: THREE.Vector3[] = []; let close = 0;
            for (let i = 0; i < pos.count; i += 3) { p.fromBufferAttribute(pos, i); const d = p.distanceTo(hub); if (d < 0.08) close++; if (Math.abs(wind.getW(i) - 0.25) < 1e-4 && d > 1.7 && d < 2.6) at.push(p.clone()); }
            if (close > 20) known = { palm, at, hub };
          });
          ribs.set(mesh.geometry, known);
        }
        if (!known) continue;
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m); p.copy(known.hub).applyMatrix4(m).add(o.position); const hub = p.clone();
          // the trunk bends: note where it stands further up as well
          for (const u of [0.4, 0.7, 1]) { const s = PALMS[known.palm]; p.set(s.bend * (0.35 * u + 0.65 * u * u), s.height * u, 0.25 * s.bend * Math.sin(u * 2.2)).applyMatrix4(m).add(o.position); this.addTrunk({ x: p.x, z: p.z, r: 0.18, top: p.y - 0.2 }); }
          for (let k = 0; k < 2; k++) {
            const g = known.at[Math.floor(random() * known.at.length)]; p.copy(g).applyMatrix4(m).add(o.position);
            this.perches.push({ x: p.x, y: p.y, z: p.z, gx: g.x, gz: g.z, n: i, palm: known.palm, out: Math.atan2(-(p.z - hub.z), p.x - hub.x), taken: false });
          }
        }
      }
    });
    for (const t of this.world.bushes) if (t.r > 0.5) this.covers.push({ x: t.x, z: t.z });
  }

  /** Where a frond is now: foliageMaterial in vegetation/material.ts moves it the same way. */
  sway(p: Perch, out: { x: number; y: number; z: number }) {
    const t = windTime(), h = pcg(p.n + 3), k = pcg(p.n + 91), phase = t * 1.2 + h * 6.28, flutter = Math.sin(t * 3.1 + p.gx * 1.9 + p.gz * 2.3 + h * 20) * 0.28, lull = Math.sin(t * 0.31 + k * 1.5) * 0.35 + 0.75;
    out.x = p.x + (Math.sin(phase) + flutter) * lull * 0.25; out.y = p.y + flutter * 0.125; out.z = p.z + Math.sin(phase * 0.83 + 1) * lull * 0.25;
  }

  private findSpots(random: () => number) {
    const { layout: l, world: w } = this, f = w.field, line = walkLine([...l.shoreline, l.shoreline[0]] as P2[], 3);
    const seaward = (x: number, z: number) => { const e = 3; return Math.atan2(f.shoreAt(x, z + e) - f.shoreAt(x, z - e), -(f.shoreAt(x + e, z) - f.shoreAt(x - e, z))); };
    for (const q of line) {
      const a = seaward(q.x, q.z), nx = Math.cos(a), nz = -Math.sin(a);
      for (const d of [1, 2, 3.5, 5, 7, 9]) { const x = q.x + nx * d, z = q.z + nz * d, g = this.ground(x, z); if (g < -0.06 && g > -0.26 && this.free(x, z, 0.35, 1.1)) { this.spots.push({ x, y: g, z, kind: 'shallow', sea: a, taken: false }); break; } }
      for (const d of [2, 3, 4.5]) { const x = q.x - nx * d, z = q.z - nz * d, g = this.ground(x, z); if (g > 0.12 && g < 0.7 && this.free(x, z, 0.4, 0.5)) { this.beaches.push({ x, z }); break; } }
    }
    for (const p of l.piers) {
      if (!/jetty|walkway_stem|walkway_south|walkway_nw|dive/.test(p.id) || p.rail) continue;
      for (const q of walkLine(p.points, 7)) for (const s of [-1, 1]) {
        const x = q.x - q.dz * s * (p.width / 2 - 0.22), z = q.z + q.dx * s * (p.width / 2 - 0.22), y = w.physics.floor(x, z, p.y + 0.5);
        if (this.ground(x, z) < -0.2 && Math.abs(y - p.y) < 0.12 && !w.physics.covered(x, y + 0.3, z) && w.physics.push(this.probe.set(x, y, z), 0.1, 1.1, 0.15, false) < 0.01) this.spots.push({ x, y, z, kind: 'jetty', sea: Math.atan2(-q.dx * s, -q.dz * s), taken: false });
      }
    }
    for (const b of l.breakwaters) if (b.height > 0.6) for (const q of walkLine(b.points, 11)) {
      let best = -1, bx = 0, bz = 0; for (let k = 0; k < 6; k++) { const x = q.x + (random() - 0.5) * 1.2, z = q.z + (random() - 0.5) * 1.2, y = w.physics.floor(x, z, 3); if (y > best && y < 2) { best = y; bx = x; bz = z; } }
      if (best > 0.45 && this.shore(bx, bz) < -2) this.spots.push({ x: bx, y: best, z: bz, kind: 'rock', sea: random() * 6.28, taken: false });
    }
  }
  onLand(x: number, z: number) { return inside(this.layout.shoreline, x, z); }
  growth(x: number, z: number) { return signedDistance(this.layout.vegetation, x, z); }

  /** A closed smooth line `out` metres outside an outline, with the height that is clear of everything near it. */
  ring(outline: P2[], out: number, soft: number, clear: number): Ring {
    const raw = walkLine([...outline, outline[0]], 4), n = raw.length - 1, area = outline.reduce((s, [x, z], i) => { const [u, v] = outline[(i + 1) % outline.length]; return s + x * v - u * z; }, 0), sign = area > 0 ? 1 : -1;
    let x: Float64Array = Float64Array.from({ length: n }, (_, i) => raw[i].x + raw[i].dz * out * sign), z: Float64Array = Float64Array.from({ length: n }, (_, i) => raw[i].z - raw[i].dx * out * sign);
    const blur = (v: Float64Array, times: number) => { for (let k = 0; k < times; k++) { const q = v.slice(); for (let i = 0; i < n; i++) v[i] = 0.25 * q[(i + n - 1) % n] + 0.5 * q[i] + 0.25 * q[(i + 1) % n]; } return v; };
    x = blur(x, soft); z = blur(z, soft);
    const y = new Float64Array(n); for (let i = 0; i < n; i++) for (let a = -16; a <= 16; a += 4) for (let b = -16; b <= 16; b += 4) y[i] = Math.max(y[i], this.height(x[i] + a, z[i] + b) + (this.onLand(x[i] + a, z[i] + b) ? 14 : 0));
    const high = y.slice(); for (let i = 0; i < n; i++) for (let k = -8; k <= 8; k++) y[i] = Math.max(y[i], high[(i + k + n) % n]); blur(y, 20);
    let length = 0; for (let i = 0; i < n; i++) length += Math.hypot(x[(i + 1) % n] - x[i], z[(i + 1) % n] - z[i]);
    return { x, z, y: y.map((v) => v + clear), n, length, clear };
  }
}
export interface Ring { x: Float64Array; z: Float64Array; y: Float64Array; n: number; length: number; clear: number }
/** A point of a ring at distance s along it, with its direction. */
export function onRing(r: Ring, s: number, out: { x: number; y: number; z: number; dx: number; dz: number }) {
  let u = ((s / r.length) % 1) * r.n; if (u < 0) u += r.n; const i = Math.floor(u) % r.n, j = (i + 1) % r.n, h = (i + r.n - 1) % r.n, k = (j + 1) % r.n, t = u - Math.floor(u);
  out.x = r.x[i] + (r.x[j] - r.x[i]) * t; out.z = r.z[i] + (r.z[j] - r.z[i]) * t; out.y = r.y[i] + (r.y[j] - r.y[i]) * t;
  const ax = r.x[j] - r.x[h], az = r.z[j] - r.z[h], bx = r.x[k] - r.x[i], bz = r.z[k] - r.z[i], dx = ax + (bx - ax) * t, dz = az + (bz - az) * t, L = Math.hypot(dx, dz) || 1; out.dx = dx / L; out.dz = dz / L;
}
