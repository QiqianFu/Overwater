import * as THREE from 'three/webgpu';
import type { Detail } from '../../assets/kit';
import { rng } from '../../spike/geometry';
import { PALM_BARK, PLAIN } from './atlas';
import { Mesher, v, type Wind } from './mesh';
import { skirt } from './parts';

export interface PalmShape { seed: number; height: number; bend: number; fronds: number; length: number }
export const PALMS: PalmShape[] = [
  { seed: 1, height: 11.5, bend: 1.4, fronds: 24, length: 4.6 },
  { seed: 2, height: 9, bend: 3.4, fronds: 22, length: 4.4 },
  { seed: 3, height: 13.5, bend: 0.6, fronds: 22, length: 4.3 },
  { seed: 4, height: 6, bend: 1.1, fronds: 20, length: 4.4 },
];

/** Coconut palm: grey trunk with close leaf scars and a swollen foot, and drooping fronds made of narrow leaflets. */
export function palm(shape: PalmShape, detail: Detail) {
  const m = new Mesher(), random = rng(shape.seed * 97);
  const bark = new THREE.Color(0x918c86), leaf = new THREE.Color(0x5f7f33), young = new THREE.Color(0x7f9840), old = new THREE.Color(0xa08a4e), husk = new THREE.Color(0x7d7a35);
  const spine = (t: number) => v(shape.bend * (0.35 * t + 0.65 * t * t), shape.height * t, 0.25 * shape.bend * Math.sin(t * 2.2));
  const sway = (y: number) => 0.2 * Math.max(0, y / shape.height) ** 2;
  const n = [2, 5, 16][detail], sides = [3, 5, 8][detail];
  // one tube from the buried foot to the crown: swollen and darker at the foot, where old roots show; the bark texture draws the leaf scars
  const foot = detail === 2 ? [0.012, 0.03, 0.055] : detail === 1 ? [0.03] : [], ts = [...foot, ...Array.from({ length: n }, (_, i) => (i + 1) / n)].filter((t, i, a) => !i || t > a[i - 1] + 1e-4);
  const still = (y: number): Wind => ({ sway: 0, flutter: 0, phase: 0, palm: sway(y) });
  m.tube([v(0, -0.3, 0), ...ts.map(spine)], (_, i) => { const y = i ? ts[i - 1] * shape.height : -0.3; return 0.17 - 0.06 * (y / shape.height) + 0.15 * Math.exp(-Math.max(0, y + 0.3) / 0.3); }, sides, bark, (p) => still(p.y), PALM_BARK, {
    around: 2, along: 0.6, v0: shape.seed * 0.37, shade: (p) => (0.6 + 0.4 * Math.min(1, Math.max(0, p.y) / 0.9) ** 0.7) * (1 - 0.12 * Math.max(0, p.y / shape.height - 0.85) / 0.15),
    lump: detail === 2 ? (a, t) => 1 + 0.1 * Math.max(0, 1 - t * 30) * Math.sin(a * 7 + shape.seed) : undefined,
  });
  const top = spine(1), up = v(0, 1, 0);
  const count = [Math.round(shape.fronds * 0.5), Math.round(shape.fronds * 0.75), shape.fronds][detail];
  for (let f = 0; f < count; f++) {
    const age = f / count, az = f * 2.39996 + random() * 0.3, L = shape.length * (0.82 + 0.3 * random()) * (age < 0.12 ? 0.75 : 1);
    const dir = v(Math.cos(az), 0, Math.sin(az)), side = up.clone().cross(dir).normalize();
    const lift = 1.25 - 1.75 * age, droop = 0.55 + 0.55 * age;
    // the frond leaves the crown at angle `lift` and bends down under its weight
    const at = (t: number) => top.clone().addScaledVector(dir, L * (t - 0.18 * t * t) * Math.cos(lift * 0.7)).addScaledVector(up, L * (Math.sin(lift) * t * 0.8 - droop * 0.75 * t * t));
    const c = age > 0.88 ? old : age < 0.25 ? young : leaf, shadeRoot = 0.55 + 0.25 * (1 - age);
    const normal = (s: number, t: number) => up.clone().multiplyScalar(0.8).addScaledVector(dir, 0.35 * t + 0.1).addScaledVector(side, s * 0.35).normalize();
    const flex = (t: number) => 0.2 + 0.16 * t * t;
    if (detail === 0) {
      // two bent blades that cover what the leaflets cover from afar
      const w = 0.62, p0 = at(0.05), p1 = at(0.5), p2 = at(1);
      for (const s of [-1, 1]) {
        const e = at(0.55).addScaledVector(side, s * w).addScaledVector(up, -0.3);
        m.tri(p0, e, p1, normal(s, 0.3), c, [shadeRoot, 0.82, 0.8], [0.2, 0.25, 0.25]);
        m.tri(p1, e, p2, normal(s, 0.8), c, [0.8, 0.82, 0.95], [0.25, 0.25, 0.36]);
      }
      continue;
    }
    const pairs = detail === 2 ? 30 : 9;
    if (detail === 2) {
      const rib: THREE.Vector3[] = [0, 0.2, 0.45, 0.7, 0.96].map(at);
      m.tube(rib, (t) => 0.035 - 0.027 * t, 3, young, () => ({ sway: 0, flutter: 0, phase: 0, palm: 0.25 }), PLAIN);
    }
    for (let l = 0; l < pairs; l++) {
      const t = 0.1 + (0.9 * l) / pairs, step = 0.9 / pairs;
      const reach = 0.95 * Math.sin(Math.PI * Math.min(0.96, 0.2 + 0.78 * t)) * (0.9 + 0.2 * random());
      const a = at(t), b = at(t + step * (detail === 2 ? 0.55 : 0.92));
      for (const s of [-1, 1]) {
        const tip = at(Math.min(1, t + step)).addScaledVector(side, s * reach * 0.86).addScaledVector(dir, 0.4 * reach).addScaledVector(up, -reach * (0.3 + 0.35 * age));
        const shade = shadeRoot + (1.05 - shadeRoot) * Math.min(1, t * 1.6);
        if (detail === 2) {
          const mid = a.clone().add(b).multiplyScalar(0.5).lerp(tip, 0.5).addScaledVector(up, 0.1 * reach), w = b.clone().sub(a).multiplyScalar(0.75);
          m.tri(a, b, mid.clone().add(w), normal(s, t), c, shade * 0.92, flex(t));
          m.tri(a, mid.clone().add(w), tip, normal(s, t), c, [shade * 0.92, shade, shade * 1.1], [flex(t), flex(t), flex(t) + 0.05]);
        } else m.tri(a, b, tip, normal(s, t), c, [shade * 0.88, shade * 0.88, shade * 1.02], flex(t));
      }
    }
  }
  if (detail === 2) for (let i = 0; i < 9; i++) {
    const a = i * 2.4, c = top.clone().add(v(Math.cos(a) * 0.26, -0.22 - 0.1 * (i % 3), Math.sin(a) * 0.26)), g = new THREE.IcosahedronGeometry(0.12, 0).getAttribute('position');
    for (let k = 0; k < g.count; k += 3) {
      const [p, q, r] = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(g, k + j));
      m.tri(p.clone().add(c), q.clone().add(c), r.clone().add(c), [p.normalize(), q.normalize(), r.normalize()], husk, 0.8, 0.2);
    }
  }
  skirt(m, rng(shape.seed * 53), 1.1, { litter: 6, grass: 2, detail });
  return m.build();
}
