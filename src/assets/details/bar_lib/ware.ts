import * as THREE from 'three/webgpu';
import { Kit, type Mat, type V3 } from '../../kit';

export const brass = 0xd8ae62, steel = 0xc2ced1, china = 0xfff6e3, ink = 0x263336;
export const rim = 0xe4faf5, crystal = 0x9dc2c5, teal = 0x147879;
export const tau = Math.PI * 2;

// Work in millimetres. Each station describes the surface up to that station.
// Split normals at lips and steps, but keep the circumference smooth.
type Station = [radius: number, height: number, color?: number, mat?: Mat];
export function turn(k: Kit, x: number, z: number, n: number, mat: Mat, color: number,
  path: Station[], transform?: (g: THREE.BufferGeometry) => void) {
  for (let i = 1; i < path.length; i++) {
    const [r, y] = path[i - 1], [s, h, tint = color, surface = mat] = path[i];
    const slope = Math.atan2(r - s, h - y);
    const pos: number[] = [], norm: number[] = [];
    const vertex = (j: number, radius: number, height: number) => {
      const a = (j - 0.5) * tau / n, u = Math.sin(a), v = Math.cos(a);
      pos.push(x + radius * u, height, z + radius * v);
      norm.push(u * Math.cos(slope), Math.sin(slope), v * Math.cos(slope));
    };
    for (let j = 0; j < n; j++) {
      if (r) { vertex(j, r, y); vertex(j + 1, r, y); vertex(j, s, h); }
      if (s) { vertex(j, s, h); vertex(j + 1, r, y); vertex(j + 1, s, h); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    transform?.(g);
    k.add(g, surface, tint);
  }
}

export function finish(k: Kit) {
  const g = k.merge().scale(0.001, 0.001, 0.001);
  // Box feet and flat folds need no downward faces on the supporting surface.
  const pos = g.getAttribute('position');
  let dst = 0;
  for (let i = 0; i < pos.count; i += 3) {
    if (pos.getY(i) === 0 && pos.getY(i + 1) === 0 && pos.getY(i + 2) === 0) continue;
    if (dst !== i) {
      for (const attr of Object.values(g.attributes)) {
        const n = attr.itemSize;
        attr.array.copyWithin(dst * n, i * n, (i + 3) * n);
      }
    }
    dst += 3;
  }
  if (dst < pos.count) for (const [key, attr] of Object.entries(g.attributes)) {
    g.setAttribute(key, new THREE.BufferAttribute(attr.array.subarray(0, dst * attr.itemSize), attr.itemSize));
  }
  return g;
}

export function oval(k: Kit, at: V3, radii: V3, color: number, n = 7, rows = 4, mat: Mat = 'paint') {
  k.add(new THREE.SphereGeometry(1, n, rows).scale(...radii).translate(...at), mat, color);
}

// Narrow folded blade, with thickness so that both sides catch the light.
export function leaf(k: Kit, [x, y, z]: V3, a: number, length: number, lift: number, color: number) {
  const p = (u: number, v: number, h: number): V3 =>
    [x + u * Math.cos(a) + v * Math.sin(a), y + h, z - u * Math.sin(a) + v * Math.cos(a)];
  const root: V3 = [x, y, z], tip = p(0, length, lift);
  const edge = [root, p(length * 0.28, length * 0.48, lift / 2), tip, p(-length * 0.28, length * 0.48, lift / 2)];
  const mid = p(0, length * 0.5, lift / 2 + 0.16 * length);
  const low = p(0, length * 0.5, lift / 2 - 0.06 * length);
  edge.forEach((v, i) => {
    const w = edge[(i + 1) % 4];
    k.face([v, mid, w], 'paint', color).face([v, w, low], 'paint', color - 0x101010);
  });
}

export function plate(k: Kit, n = 18) {
  turn(k, 0, 0, n, 'paint', china, [[88, 0], [145, 14], [146, 19, teal], [137, 19], [106, 9], [0, 9]]);
}
