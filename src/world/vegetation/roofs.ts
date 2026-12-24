import * as THREE from 'three/webgpu';
import type { Placed } from '../assets';

const CELL = 0.5, MARGIN = 0.45;
interface Plan { x0: number; z0: number; nx: number; nz: number; top: Float32Array }
const plans = new WeakMap<THREE.BufferGeometry, Plan>();

/** Height of the highest part of a model over every half metre of its plan, widened by the distance that fronds sway. */
function planOf(g: THREE.BufferGeometry): Plan {
  const known = plans.get(g); if (known) return known;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!, pos = g.getAttribute('position'), x0 = b.min.x - 1, z0 = b.min.z - 1, nx = Math.ceil((b.max.x + 1 - x0) / CELL) + 1, nz = Math.ceil((b.max.z + 1 - z0) / CELL) + 1;
  const raw = new Float32Array(nx * nz).fill(-Infinity), top = new Float32Array(nx * nz).fill(-Infinity);
  for (let i = 0; i < pos.count; i += 3) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2].flatMap((k) => [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)]), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-6) continue; // upright
    for (let v = Math.ceil((Math.min(az, bz, cz) - z0) / CELL); v <= (Math.max(az, bz, cz) - z0) / CELL; v++) for (let u = Math.ceil((Math.min(ax, bx, cx) - x0) / CELL); u <= (Math.max(ax, bx, cx) - x0) / CELL; u++) {
      const x = x0 + u * CELL, z = z0 + v * CELL, s = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, t = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (s < -1e-3 || t < -1e-3 || s + t > 1.001) continue;
      raw[v * nx + u] = Math.max(raw[v * nx + u], s * ay + t * by + (1 - s - t) * cy);
    }
  }
  const r = Math.ceil(MARGIN / CELL);
  for (let v = 0; v < nz; v++) for (let u = 0; u < nx; u++) for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) {
    if (u + a >= 0 && u + a < nx && v + c >= 0 && v + c < nz) top[v * nx + u] = Math.max(top[v * nx + u], raw[(v + c) * nx + u + a]);
  }
  const plan = { x0, z0, nx, nz, top }; plans.set(g, plan); return plan;
}

/** Tells whether leaves of a plant would hang into a building. */
export class Roofs {
  private list: { plan: Plan; inverse: THREE.Matrix4; x: number; z: number; r: number; base: number }[];
  private p = new THREE.Vector3(); private q = new THREE.Vector3();
  constructor(placed: Placed[]) {
    this.list = placed.filter((h) => !h.prop && h.asset.meta.height > 2.5).map((h) => ({ plan: planOf(h.asset.levels[1]), inverse: h.matrix.clone().invert(), x: h.rect.x, z: h.rect.z, r: Math.hypot(h.rect.w, h.rect.d) / 2 + 1, base: h.matrix.elements[13] }));
  }
  near(x: number, z: number, reach: number) { return this.list.filter((h) => Math.hypot(h.x - x, h.z - z) < h.r + reach); }
  /** Number of the points that lie inside or under a roof, but above head height. */
  hits(points: THREE.Vector3[], m: THREE.Matrix4, near: ReturnType<Roofs['near']>, enough = Infinity) {
    let n = 0;
    for (const v of points) {
      this.p.copy(v).applyMatrix4(m);
      for (const h of near) {
        const q = this.q.copy(this.p).applyMatrix4(h.inverse), u = Math.round((q.x - h.plan.x0) / CELL), w = Math.round((q.z - h.plan.z0) / CELL);
        if (u < 0 || w < 0 || u >= h.plan.nx || w >= h.plan.nz) continue;
        const top = h.plan.top[w * h.plan.nx + u];
        if (top > 2.2 && q.y < top + 0.25) { if (++n >= enough) return n; break; }
      }
    }
    return n;
  }
}

/** The leaves of a plant's far model: few points that still outline the crown. */
export function crownPoints(g: THREE.BufferGeometry, above: number) {
  const pos = g.getAttribute('position'), seen = new Set<string>(), out: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(pos, i), key = `${Math.round(p.x * 4)},${Math.round(p.y * 4)},${Math.round(p.z * 4)}`;
    if (p.y < above || seen.has(key)) continue; seen.add(key); out.push(p);
  }
  return out;
}
