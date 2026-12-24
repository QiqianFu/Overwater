import * as THREE from 'three/webgpu';
import type { Detail } from '../../assets/kit';
import { rng } from '../../spike/geometry';
import { LEAF, SPRAY, TREE_BARK, type Cell } from './atlas';
import { Mesher, v, type V, type Wind } from './mesh';
import { UP, across, blend, branches, card, clamp, dome, hex, lobe, rosette, skirt, type Tip } from './parts';

/**
 * `hibiscus` = sea hibiscus: low, leaning, gnarled, wide crown of heart-shaped leaves. `laurel` = beach laurel and its like:
 * straight trunk, tall dense dark crown. `almond` = sea almond: branches in flat storeys, large leaves, some of them red.
 */
export interface TreeShape { seed: number; form: 'hibiscus' | 'laurel' | 'almond'; height: number; spread: number }
/** Broadleaf trees whose lowest leaves stay above head height. */
export const TREES: TreeShape[] = [
  { seed: 11, form: 'hibiscus', height: 7.4, spread: 4.3 },
  { seed: 12, form: 'hibiscus', height: 6.4, spread: 3.8 },
  { seed: 13, form: 'laurel', height: 10.2, spread: 3.7 },
  { seed: 14, form: 'laurel', height: 8.6, spread: 3.9 },
  { seed: 15, form: 'almond', height: 9.4, spread: 3.6 },
];
const FORM = {
  hibiscus: { leaf: 0x5a8a32, young: 0x8fb84a, old: 0x4a7030, bark: 0x8a7c68, cells: [LEAF.heart, LEAF.heart, LEAF.heart2], spray: SPRAY.hearts, base: 0.42, flat: 0.9, lean: 0.5, gnarl: 0.16, length: 0.3, width: 0.27, count: 6, gap: 0.6, density: 3.6, cards: 2, card: 0.58, skin: { gloss: 0.25, through: 1 }, trunk: 0.19 },
  laurel: { leaf: 0x3d6f2c, young: 0x6f9f3c, old: 0x2f5a26, bark: 0x7d7262, cells: [LEAF.ovate, LEAF.ovate2], spray: SPRAY.ovates, base: 0.36, flat: 0.25, lean: 0.15, gnarl: 0.08, length: 0.24, width: 0.13, count: 7, gap: 0.58, density: 3.8, cards: 2, card: 0.54, skin: { gloss: 0.8, through: 0.7 }, trunk: 0.21 },
  almond: { leaf: 0x56883a, young: 0x8eb648, old: 0x4c7630, bark: 0x857a66, cells: [LEAF.almond, LEAF.paddle], spray: SPRAY.rosette, base: 0.34, flat: 0.5, lean: 0.1, gnarl: 0.05, length: 0.36, width: 0.2, count: 8, gap: 0.6, density: 3.0, cards: 2, card: 0.4, skin: { gloss: 0.55, through: 0.9 }, trunk: 0.18 },
};

export function tree(shape: TreeShape, detail: Detail) {
  const m = new Mesher(), random = rng(shape.seed * 131), f = FORM[shape.form], H = shape.height, S = shape.spread;
  const bark = hex(f.bark), leafC = hex(f.leaf), young = hex(f.young), old = hex(f.old);
  const sway = (p: V) => 0.24 * clamp(p.y / H, 0, 1.2) ** 1.8;
  const wood = (p: V): Wind => ({ sway: sway(p), flutter: 0, phase: 0, palm: 0 });
  // the trunk leans and winds up to the fork; the crown stands over the point it leans to
  const az = random() * 6.3, lean = f.lean * (0.6 + 0.8 * random()), base = H * f.base, off = v(Math.cos(az) * lean, 0, Math.sin(az) * lean);
  const fork = v(off.x, base * 0.72, off.z), bow = across(UP, az + 1.4).multiplyScalar(lean * 0.5);
  const trunk = [v(0, -0.3, 0), v(0, 0.12, 0), fork.clone().multiplyScalar(0.3).add(bow), fork.clone().multiplyScalar(0.68).addScaledVector(bow, 0.6), fork];
  const r0 = f.trunk * Math.sqrt(H / 8);
  m.tube(detail === 2 ? [trunk[0], ...new THREE.CatmullRomCurve3(trunk.slice(1)).getPoints(8)] : detail ? trunk : [trunk[0], trunk[2], fork], (t) => r0 * (1 - 0.42 * t) * (1 + 0.75 * Math.max(0, 1 - t * 5) ** 2), [3, 5, 8][detail], bark, wood, TREE_BARK, { around: 2, along: 1.1, shade: (p) => 0.62 + 0.38 * clamp(p.y / 1.5), lump: (a, t) => 1 + 0.16 * Math.max(0, 1 - t * 3) * Math.sin(a * 5 + shape.seed) + 0.05 * Math.sin(a * 3 + t * 9) });
  const centre = v(off.x * 1.5, base, off.z * 1.5), crown = H - base;
  let tips: V[];
  if (shape.form === 'almond') {
    // storeys: flat whorls of branches that get smaller towards the top
    tips = [];
    for (let k = 0; k < 4; k++) { const r = S * (1 - 0.17 * k), y = base + crown * (0.1 + 0.27 * k), n = Math.round(f.density * r * r * 1.1); for (let i = 0, tries = 0; i < n && tries < n * 20; tries++) { const a = random() * 6.3, d = r * Math.sqrt(0.08 + 0.92 * random()), p = v(off.x + Math.cos(a) * d, y + (random() - 0.5) * 0.5 + 0.35 * (1 - d / r), off.z + Math.sin(a) * d); if (tips.every((q) => q.distanceToSquared(p) > f.gap * f.gap)) { tips.push(p); i++; } } }
  } else tips = dome(random, Math.round(f.density * S * (S + crown * 1.3)), S, crown, 0.04, f.gap, { lumps: 0.2, flat: f.flat, inner: 0.3, centre });
  const ends: Tip[] = branches(detail ? m : null, random, fork, tips, { cell: TREE_BARK, color: bark, sides: detail === 2 ? 5 : 3, twig: (r0 * 0.6) / (tips.length / 4.5) ** 0.6, power: 0.6, thickest: r0 * 0.66, reach: [0.42, 0.5, 0.55, 0.6], split: [shape.form === 'almond' ? 4 : 4 + Math.floor(random() * 2), 3, 3, 2], gnarl: f.gnarl, skip: detail === 2 ? 0 : 0.045, smooth: detail === 2, sway, around: 1, along: 0.9 }, fork.clone().sub(trunk[3]).normalize());
  // dark inside and underneath, bright on top and at the rim
  const shade = (p: V) => 0.5 + 0.6 * clamp(0.45 * Math.hypot(p.x - centre.x, p.z - centre.z) / S + 0.75 * ((p.y - base) / crown) - 0.05);
  if (detail === 0) {
    const groups = new Map<number, V[]>(); for (const t of ends) groups.set(t.group, [...(groups.get(t.group) ?? []), t.p]);
    for (const g of groups.values()) {
      const c = g.reduce((a, p) => a.add(p), v(0, 0, 0)).divideScalar(g.length), rx = Math.max(...g.map((p) => Math.hypot(p.x - c.x, p.z - c.z))) * 0.72 + 0.35, y0 = Math.min(...g.map((p) => p.y)), y1 = Math.max(...g.map((p) => p.y));
      lobe(m, v(c.x, (y0 + y1) / 2, c.z), rx, (y1 - y0) / 2 + 0.35, blend(leafC, young, 0.1), (p) => shade(p) * 0.9, wood, 0.55);
    }
    return m.build();
  }
  const leafWind = (t: Tip): Wind => ({ sway: sway(t.p), flutter: 0.006, phase: t.phase, palm: 0 });
  for (const t of ends) {
    const out = t.p.clone().sub(v(centre.x, base + crown * 0.3, centre.z)).normalize(), n = out.clone().addScaledVector(UP, 0.45).normalize(), sh = shade(t.p), wind = leafWind(t);
    // the mass of the crown: sprays of leaves on cards around the last half metre of every twig, the same in both details
    for (let k = 0; k < f.cards; k++) {
      const at = t.p.clone().addScaledVector(t.dir, -0.3 * k).add(v((random() - 0.5) * 0.5, (random() - 0.5) * 0.3 - 0.08 * k, (random() - 0.5) * 0.5)), r = f.card * (0.8 + 0.4 * random());
      const face = out.clone().multiplyScalar(0.5).addScaledVector(UP, 0.3 + 0.9 * random()).add(v(random() - 0.5, 0, random() - 0.5)).normalize(), x = across(face, random() * 6.3);
      card(m, at, x.clone().multiplyScalar(r), face.clone().cross(x).multiplyScalar(r), f.spray, blend(leafC, k ? old : young, 0.1 + 0.3 * random()), [sh * (k ? 0.8 : 0.95), sh * (k ? 0.9 : 1.05)], wind, 0.03, { gloss: f.skin.gloss * 0.3, through: f.skin.through }, n);
    }
    if (detail < 2) continue;
    // single leaves at the end of the twig, which is what one sees from close by
    const hang = shape.form === 'almond' ? UP.clone().addScaledVector(t.dir, 0.3).normalize() : t.dir.clone().add(out.clone().multiplyScalar(0.5)).addScaledVector(UP, shape.form === 'hibiscus' ? -0.15 : 0.25).normalize();
    rosette(m, random, t.p.clone().addScaledVector(t.dir, 0.05), hang, { count: f.count, length: f.length * (0.85 + 0.3 * random()), width: f.width, cells: f.cells as Cell[], color: leafC, young, old: shape.form === 'almond' && random() < 0.25 ? hex(0xb8502a) : old, shade: sh * 1.05, wind, flutter: 0.035, skin: f.skin, out: n, open: shape.form === 'almond' ? 1.35 : 1.75, bend: 0.22, stem: 0.14 });
  }
  skirt(m, random, 2.4, { litter: 12, grass: 3, detail });
  return m.build();
}
