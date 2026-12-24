import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tint(geometry: THREE.BufferGeometry, hex: number) {
  const c = new THREE.Color(hex);
  const n = geometry.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geometry.setAttribute('tint', new THREE.BufferAttribute(a, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

/** Coconut palm, about 10 m tall. `detail` 2 = near, 1 = mid, 0 = far. */
export function palmGeometry(detail: 0 | 1 | 2) {
  const random = rng(7);
  const height = 9;
  const bend = (t: number) => new THREE.Vector3(1.6 * t * t, height * t, 0);
  const curve = new THREE.CatmullRomCurve3([0, 0.33, 0.66, 1].map(bend));
  const trunk = new THREE.TubeGeometry(curve, [2, 6, 14][detail], 0.16, [3, 6, 10][detail]);
  const parts = [tint(trunk.toNonIndexed(), 0x8a7560)];

  const fronds = [9, 16, 22][detail];
  const leaflets = [3, 14, 40][detail];
  const segments = [1, 1, 2][detail];
  const pos: number[] = [];
  const top = bend(1);
  const up = new THREE.Vector3(0, 1, 0);

  for (let f = 0; f < fronds; f++) {
    const azimuth = f * 2.39996 + random() * 0.2;
    const lift = 0.9 - 1.5 * (f / fronds);
    const length = 3.6 + random() * 0.9;
    const dir = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth));
    const side = new THREE.Vector3().crossVectors(up, dir);
    const spine = (t: number) => top.clone().addScaledVector(dir, length * t).addScaledVector(up, length * (lift * t - 0.95 * t * t));
    for (let l = 0; l < leaflets; l++) {
      const t0 = 0.12 + (0.88 * l) / leaflets;
      const t1 = t0 + (0.88 / leaflets) * 0.8;
      const reach = 1.05 * Math.sin(Math.PI * Math.min(0.97, 0.18 + 0.8 * t0));
      for (const s of [-1, 1]) {
        const a = spine(t0), b = spine(t1);
        for (let k = 0; k < segments; k++) {
          const u0 = k / segments, u1 = (k + 1) / segments;
          const at = (p: THREE.Vector3, u: number) => p.clone()
            .addScaledVector(side, s * reach * u).addScaledVector(dir, 0.35 * reach * u).addScaledVector(up, -0.45 * reach * u * u);
          const p0 = at(a, u0), p1 = at(b, u0), p2 = at(a, u1), p3 = at(b, u1);
          p2.lerp(p3, u1 * 0.4); p3.lerp(p2, u1 * 0.4);
          for (const p of [p0, p1, p2, p1, p3, p2]) pos.push(p.x, p.y, p.z);
        }
      }
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  crown.computeVertexNormals();
  parts.push(tint(crown, 0x4f7a2c));
  return mergeGeometries(parts);
}

export function bushGeometry(detail: 0 | 1 | 2) {
  const random = rng(11);
  const pos: number[] = [];
  for (let i = 0; i < [24, 90, 320][detail]; i++) {
    const c = new THREE.Vector3().randomDirection();
    c.set(random() * 2 - 1, random(), random() * 2 - 1).normalize().multiplyScalar(0.55 + 0.45 * random());
    const size = [0.5, 0.28, 0.16][detail];
    const u = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(size);
    const v = new THREE.Vector3().crossVectors(u, c).normalize().multiplyScalar(size * 0.6);
    for (const p of [c.clone().add(u), c.clone().add(v), c.clone().sub(u), c.clone().sub(u), c.clone().sub(v), c.clone().add(u)]) pos.push(p.x, p.y, p.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return tint(g, 0x3f6d2a);
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, seg = 1) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg).toNonIndexed();
  g.translate(x, y, z);
  return tint(g, hex);
}

/** Block-out overwater villa: stilts, planked deck, walls, glass front, thatched roof. */
export function villaGeometry(detail: 0 | 1 | 2) {
  const parts = [
    box(12, 0.3, 15, 0, 1.75, 0, 0x9a7a55),
    box(9, 3, 8.5, 0, 3.4, -2.2, 0xe9dfcd),
    box(7.4, 2.4, 0.1, 0, 3.2, 2.1, 0x2d4a55),
  ];
  const roof = new THREE.ConeGeometry(8.6, 3.8, 4, 1).toNonIndexed();
  roof.rotateY(Math.PI / 4); roof.translate(0, 6.7, -2.2);
  parts.push(tint(roof, 0x7b6547));
  if (detail > 0) {
    for (const x of [-5.4, 0, 5.4]) for (const z of [-6.8, 0, 6.8]) parts.push(box(0.35, 4.2, 0.35, x, -0.4, z, 0x6b5540));
    for (const x of [-5.9, 5.9]) parts.push(box(0.08, 0.9, 15, x, 2.4, 0, 0x7a6047));
  }
  if (detail > 1) {
    for (let i = 0; i < 60; i++) parts.push(box(11.8, 0.04, 0.2, 0, 1.93, -7.35 + i * 0.249, i % 2 ? 0xa4835c : 0x94734f));
    for (let i = 0; i < 60; i++) for (const x of [-5.9, 5.9]) parts.push(box(0.06, 0.9, 0.06, x, 2.4, -7.3 + i * 0.248, 0x7a6047));
    const straw = rng(3);
    for (let i = 0; i < 900; i++) {
      const a = straw() * Math.PI * 2, r = 1 + straw() * 5;
      parts.push(box(0.05, 0.05, 0.9, Math.cos(a) * r, 8.45 - r * 0.63, -2.2 + Math.sin(a) * r, 0x84704f));
    }
  }
  return mergeGeometries(parts);
}

export function jettySegment(length: number) {
  const parts = [box(length, 0.2, 2.6, 0, 1.75, 0, 0x9a7a55)];
  for (const z of [-1.1, 1.1]) for (const x of [-length / 3, length / 3]) parts.push(box(0.25, 4, 0.25, x, -0.3, z, 0x6b5540));
  return mergeGeometries(parts);
}
