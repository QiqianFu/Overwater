import * as THREE from 'three/webgpu';
import { MAT, type Mat, type V3 } from '../assets/kit';

/** Fast builder for generated structures, in the same vertex format as the assets. */
export class Solid {
  private pos: number[] = []; private nor: number[] = []; private tint: number[] = []; private mat: number[] = []; private plank: number[] = [];
  private c = new THREE.Color();
  get empty() { return !this.pos.length; }

  /** Quad whose corners run anticlockwise seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3, mat: Mat, hex: number, shade = 1, planks?: { across: [number, number]; along: [number, number] }) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz) || 1;
    this.c.set(hex).multiplyScalar(shade);
    for (const p of [a, b, c, a, c, d]) { this.pos.push(...p); this.nor.push(nx / L, ny / L, nz / L); this.tint.push(this.c.r, this.c.g, this.c.b); this.mat.push(MAT[mat]); }
    if (planks) { const [u0, u1] = planks.across, [v0, v1] = planks.along; this.plank.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1); } else for (let i = 0; i < 6; i++) this.plank.push(0, -9);
  }

  /** Slab between two cross sections, each given by its left and right top corner. */
  slab(l0: V3, r0: V3, l1: V3, r1: V3, thick: number, mat: Mat, hex: number, o: { shade?: number; ends?: boolean; bottom?: boolean; planks?: [number, number] } = {}) {
    const low = (p: V3): V3 => [p[0], p[1] - thick, p[2]], s = o.shade ?? 1;
    const half = Math.hypot(r0[0] - l0[0], r0[2] - l0[2]) / 2;
    this.quad(l0, r0, r1, l1, mat, hex, s, o.planks && { across: [-half, half], along: o.planks });
    this.quad(low(l0), l0, l1, low(l1), mat, hex, s * 0.8); this.quad(r0, low(r0), low(r1), r1, mat, hex, s * 0.8);
    if (o.bottom !== false) this.quad(low(l0), low(l1), low(r1), low(r0), mat, hex, s * 0.6);
    if (o.ends) { this.quad(low(l0), low(r0), r0, l0, mat, hex, s * 0.8); this.quad(l1, r1, low(r1), low(l1), mat, hex, s * 0.8); }
  }

  /** Upright post with a square section, turned to (dx, dz). */
  post(x: number, z: number, y0: number, y1: number, w: number, dx: number, dz: number, mat: Mat, hex: number, cap = true) {
    const h = w / 2, at = (a: number, b: number, y: number): V3 => [x + (dx * a - dz * b) * h, y, z + (dz * a + dx * b) * h];
    const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < 4; i++) { const [a, b] = c[i], [d, e] = c[(i + 1) % 4]; this.quad(at(d, e, y0), at(a, b, y0), at(a, b, y1), at(d, e, y1), mat, hex); }
    if (cap) this.quad(at(1, -1, y1), at(-1, -1, y1), at(-1, 1, y1), at(1, 1, y1), mat, hex);
  }

  /** `planks` adds the coordinates that buildingMaterial needs to draw boards on a deck: metres across, boards along. */
  build(planks = false) {
    const g = new THREE.BufferGeometry();
    for (const [k, v, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['tint', this.tint, 3], ['mat', this.mat, 1]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    if (planks) g.setAttribute('plank', new THREE.Float32BufferAttribute(this.plank, 2));
    return g;
  }
}
