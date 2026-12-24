import * as THREE from 'three/webgpu';
import { PLAIN, type Cell } from './atlas';

export type V = THREE.Vector3;
export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * How a vertex moves in the wind, in metres: `sway` follows the gusts that cross the island, `flutter` is the quick
 * trembling of a leaf, `phase` (0..1) makes one branch lag behind the next, `palm` is the older motion of the coconut palms.
 */
export interface Wind { sway: number; flutter: number; phase: number; palm: number }
export const STILL: Wind = { sway: 0, flutter: 0, phase: 0, palm: 0 };
/** `gloss` = strength of the sun's glint, `through` = how much the leaf lights up when the sun stands behind it. */
export interface Skin { gloss: number; through: number }
export const MATT: Skin = { gloss: 0, through: 0 };

/** Collects triangles with position, normal, tint, wind, texture place and leaf surface. */
export class Mesher {
  private pos: number[] = []; private nor: number[] = []; private tint: number[] = []; private wind: number[] = []; private uvl: number[] = []; private leaf: number[] = [];
  get triangles() { return this.pos.length / 9; }

  /** A vertex with everything spelled out. `u`, `v` are positions inside `cell`. */
  put(p: V, n: V, c: THREE.Color, shade: number, w: Wind, cell: Cell, u: number, vv: number, skin: Skin = MATT) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.tint.push(c.r * shade, c.g * shade, c.b * shade);
    this.wind.push(w.sway, w.flutter, w.phase, w.palm);
    this.uvl.push(cell.u0 + (cell.u1 - cell.u0) * u, cell.v0 + (cell.v1 - cell.v0) * vv, cell.layer); this.leaf.push(skin.gloss, skin.through);
  }

  point(p: V, n: V, c: THREE.Color, shade: number, flex: number) { this.put(p, n, c, shade, { sway: 0, flutter: 0, phase: 0, palm: flex }, PLAIN, 0.5, 0.5); }

  /** Untextured triangle that moves like a palm frond. */
  tri(a: V, b: V, c: V, n: V | [V, V, V], color: THREE.Color, shade: number | [number, number, number], flex: number | [number, number, number]) {
    [a, b, c].forEach((p, i) => this.point(p, Array.isArray(n) ? n[i] : n, color, Array.isArray(shade) ? shade[i] : shade, Array.isArray(flex) ? flex[i] : flex));
  }

  /**
   * Tapered tube through points. `radius` and `wind` are asked per point (index, 0..1 along the tube); the bark texture
   * repeats `around` times around the tube and once per `along` metres.
   */
  tube(points: V[], radius: (t: number, i: number) => number, sides: number, color: THREE.Color, wind: (p: V, t: number) => Wind, cell: Cell, o: { around?: number; along?: number; shade?: (p: V, t: number) => number; lump?: (angle: number, t: number) => number; v0?: number } = {}) {
    const around = o.around ?? 1, along = o.along ?? 1;
    let length = o.v0 ?? 0; const lengths = points.map((p, i) => (i ? (length += p.distanceTo(points[i - 1])) : length));
    // one frame carried along the tube, so that the texture does not twist
    let x = v(0, 0, 1);
    const ring = (i: number) => {
      const p = points[i], d = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
      x = x.clone().addScaledVector(d, -x.dot(d)); if (x.lengthSq() < 1e-6) x = v(1, 0, 0).addScaledVector(d, -d.x); x.normalize();
      const z = d.clone().cross(x), t = i / (points.length - 1), r = radius(t, i);
      return Array.from({ length: sides + 1 }, (_, k) => {
        const a = (k / sides) * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, -Math.sin(a));
        return { p: p.clone().addScaledVector(n, r * (o.lump?.(a, t) ?? 1)), n, u: (k / sides) * around, v: lengths[i] / along, w: wind(p, t), s: o.shade?.(p, t) ?? 1 };
      });
    };
    let a = ring(0);
    for (let i = 1; i < points.length; i++) {
      const b = ring(i);
      for (let k = 0; k < sides; k++) for (const q of [a[k], a[k + 1], b[k], a[k + 1], b[k + 1], b[k]]) this.put(q.p, q.n, color, q.s, q.w, cell, q.u, q.v);
      a = b;
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 3)); g.setAttribute('wind', new THREE.Float32BufferAttribute(this.wind, 4));
    g.setAttribute('uvl', new THREE.Float32BufferAttribute(this.uvl, 3)); g.setAttribute('leaf', new THREE.Float32BufferAttribute(this.leaf, 2));
    return g;
  }
}
