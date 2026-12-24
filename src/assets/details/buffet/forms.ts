import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Mat, type V3 } from '../../kit';
import { rng } from '../../../spike/geometry';

// Dimensions within the individual pieces are in millimetres.
export const cream = 0xfffaeb, steel = 0xd5d8d3, brass = 0xc68e48, iron = 0x332e2c;
export const tau = Math.PI * 2;
export function size(w: number, d: number, h: number): AssetMeta {
  return { footprint: [w / 1000, d / 1000], height: h / 1000, overwater: false };
}

export class Dish extends Kit {
  readonly random: () => number;
  constructor(seed = 17) {
    super();
    this.random = rng(seed);
  }
  shade(rgb: number, amount = 10) {
    const delta = Math.round((this.random() * 2 - 1) * amount);
    return [16, 8, 0].reduce((c, shift) =>
      c + (Math.max(0, Math.min(255, ((rgb >> shift) & 255) + delta)) << shift), 0);
  }
  finish() { return this.merge().scale(0.001, 0.001, 0.001); }

  // Open profile, traced up the outside and down the inside. A zero radius
  // closes a cap without doubled triangles. Each change of slope has a crisp lip.
  turn(at: V3, profile: [number, number][], mat: Mat, color: number, n = 12, depth = 1) {
    for (let j = 1; j < profile.length; j++) {
      const [r, y] = profile[j - 1], [s, h] = profile[j];
      const vertices: number[] = [], normals: number[] = [], indices: number[] = [];
      for (let i = 0; i < n; i++) {
        const a = tau * i / n, x = Math.sin(a), z = Math.cos(a);
        const normal = new THREE.Vector3(x * (h - y), r - s, z * (h - y) / depth).normalize();
        vertices.push(x * r, y, z * r * depth, x * s, h, z * s * depth);
        normals.push(...normal.toArray(), ...normal.toArray());
        const u = 2 * i, v = 2 * ((i + 1) % n);
        if (r) indices.push(u, v, u + 1);
        if (s) indices.push(u + 1, v, v + 1);
      }
      const g = new THREE.BufferGeometry().setIndex(indices);
      g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      this.add(g.translate(...at), mat, color);
    }
  }

  // Ellipsoids with smooth normals, including small garnishes.
  oval(at: V3, radii: V3, color: number, n = 7, rings = 3, yaw = 0, mat: Mat = 'paint') {
    this.add(new THREE.SphereGeometry(1, n, rings).scale(...radii).rotateY(yaw).translate(...at), mat, color);
  }
  leaf([x, y, z]: V3, length: number, width: number, rise: number, angle: number, color = 0x529435) {
    const p = (u: number, v: number, h: number): V3 => [
      x + u * Math.cos(angle) + v * Math.sin(angle), y + h, z - u * Math.sin(angle) + v * Math.cos(angle)];
    const a = p(0, 0, 0), b = p(length, 0, rise), m = p(length * 0.48, 0, rise * 0.55 + width * 0.3);
    for (const side of [-1, 1]) {
      const c = p(length * 0.43, side * width / 2, rise * 0.48);
      const pts = side > 0 ? [a, c, b, m] : [b, c, a, m];
      this.face([pts[3], pts[0], pts[1], pts[2]], 'paint', this.shade(color));
      this.face([pts[3], pts[2], pts[1], pts[0]], 'paint', this.shade(color));
    }
  }
  // Thin porcelain serving platter. Food rests at y=13.
  platter(radius: number, depth: number, color = cream) {
    this.turn([0, 0, 0], [[radius * 0.73, 0], [radius, 26], [radius * 0.97, 31],
      [radius * 0.8, 13], [0, 13]], 'paint', color, 16, depth / radius);
  }
}
