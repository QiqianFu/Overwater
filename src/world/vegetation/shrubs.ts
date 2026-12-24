import * as THREE from 'three/webgpu';
import type { Detail } from '../../assets/kit';
import { rng } from '../../spike/geometry';
import { LEAF, PALM_BARK, SPRAY, SPRIG, TREE_BARK } from './atlas';
import { MATT, Mesher, STILL, v, type V, type Wind } from './mesh';
import { UP, across, blend, blade, branches, card, clamp, dome, hex, leaf, lobe, rosette, skirt, turned, type Tip } from './parts';

export type ShrubKind = 'scaevola' | 'garden' | 'pandanus' | 'youngPalm' | 'lily' | 'creeper' | 'litter' | 'grass' | 'bunch' | 'hedge';
/**
 * `coast` = share among the plants at the beach edge, `inland` = share in the gardens; `low` = ground cover that nobody has to walk around;
 * `grass` = sown by its own pass in scatter.ts, on top of the undergrowth, and no obstacle to anything;
 * `border` = low planting along the paths, sown by another pass of its own, no obstacle either.
 */
export interface ShrubShape { kind: ShrubKind; seed: number; height: number; spread: number; coast: number; inland: number; low?: boolean; grass?: boolean; border?: boolean }
/** Undergrowth of a Maldivian resort island, several shapes per species. */
export const SHRUBS: ShrubShape[] = [
  { kind: 'scaevola', seed: 21, height: 1.75, spread: 1.3, coast: 5, inland: 1.2 },
  { kind: 'scaevola', seed: 22, height: 1.25, spread: 1.05, coast: 5, inland: 1.5 },
  { kind: 'scaevola', seed: 23, height: 0.8, spread: 0.95, coast: 4, inland: 1.2 },
  { kind: 'garden', seed: 31, height: 1.35, spread: 0.8, coast: 0.3, inland: 3.5 },
  { kind: 'garden', seed: 32, height: 0.9, spread: 0.7, coast: 0.3, inland: 3.5 },
  { kind: 'pandanus', seed: 41, height: 3.1, spread: 1.3, coast: 1.6, inland: 0.5 },
  { kind: 'pandanus', seed: 42, height: 2.1, spread: 1.1, coast: 1.4, inland: 0.5 },
  { kind: 'youngPalm', seed: 51, height: 3.2, spread: 1.9, coast: 0.8, inland: 1.5 },
  { kind: 'youngPalm', seed: 52, height: 2.2, spread: 1.4, coast: 0.8, inland: 1.5 },
  { kind: 'lily', seed: 61, height: 0.75, spread: 0.7, coast: 0.6, inland: 3, low: true },
  { kind: 'creeper', seed: 71, height: 0.15, spread: 1.7, coast: 3, inland: 0.6, low: true },
  { kind: 'creeper', seed: 72, height: 0.15, spread: 1.1, coast: 2.4, inland: 0.6, low: true },
  { kind: 'litter', seed: 81, height: 0.3, spread: 1.3, coast: 1.2, inland: 2.4, low: true },
  { kind: 'grass', seed: 91, height: 0.32, spread: 0.6, coast: 2, inland: 3, grass: true },
  { kind: 'grass', seed: 92, height: 0.42, spread: 0.9, coast: 1, inland: 2.4, grass: true },
  { kind: 'grass', seed: 93, height: 0.25, spread: 0.45, coast: 3, inland: 2.5, grass: true },
  { kind: 'grass', seed: 94, height: 0.38, spread: 0.75, coast: 1.5, inland: 2.5, grass: true },
  { kind: 'bunch', seed: 96, height: 0.5, spread: 0.4, coast: 1.4, inland: 0.7, grass: true },
  { kind: 'bunch', seed: 97, height: 0.38, spread: 0.55, coast: 1, inland: 0.7, grass: true },
  { kind: 'hedge', seed: 101, height: 0.62, spread: 0.6, coast: 1, inland: 1, border: true },
  { kind: 'hedge', seed: 102, height: 0.42, spread: 0.7, coast: 1, inland: 1, border: true },
];

// a card is flat: with the gloss of a single leaf the whole of it would flash at once
const SPRIGGY = { gloss: 0.1, through: 0.55 }, GLOSSY = { gloss: 0.85, through: 0.9 }, SOFT = { gloss: 0.3, through: 1 }, WAXY = { gloss: 0.6, through: 0.6 };
const TWIG = hex(0x7b6a4c), GREEN_TWIG = hex(0x7d8a4a);

/** Shade of a leaf by its place in the crown: dark inside and below, bright outside and on top. */
const depth = (p: V, spread: number, height: number, floor = 0.5) => floor + (1.08 - floor) * clamp(0.55 * Math.hypot(p.x, p.z) / spread + 0.6 * (p.y / height) - 0.08);
const sectors = (tips: Tip[] | V[], n: number) => { const out: V[][] = Array.from({ length: n }, () => []); for (const t of tips) { const p = (t as Tip).p ?? (t as V); out[Math.min(n - 1, Math.floor(((Math.atan2(p.z, p.x) + Math.PI) / (2 * Math.PI)) * n))].push(p); } return out.filter((s) => s.length); };
// Distant shrubs have no translucent leaves. Their lighting follows the upward-facing
// leaf clusters so a change of detail doesn't turn the whole back of a shrub dark.
const SHRUB_UP = 2.4;
/** Far detail of a crown: one lumpy half ball per sector of tips, and one in the middle. */
function hull(m: Mesher, tips: V[], n: number, color: THREE.Color, shade: (p: V) => number, wind: (p: V) => Wind, pad: number) {
  for (const s of sectors(tips, n)) {
    const c = s.reduce((a, p) => a.add(p), v(0, 0, 0)).divideScalar(s.length), rx = Math.max(...s.map((p) => Math.hypot(p.x - c.x, p.z - c.z))) * 0.8 + pad, y0 = Math.min(...s.map((p) => p.y)), y1 = Math.max(...s.map((p) => p.y));
    lobe(m, v(c.x * 0.86, (y0 + y1) / 2, c.z * 0.86), rx, (y1 - y0) / 2 + pad, color, shade, wind, 0.3, SHRUB_UP);
  }
}

// Four triangles meeting at a low midrib. The rounded outline comes from the single-leaf mask.
// Tilt the two halves independently so only a sliver of the wax catches a glint.
function paddle(m: Mesher, t: Tip, axis: V, age: number, az: number, wind: Wind, color: THREE.Color, shade: number, random: () => number) {
  const angle = 0.39 + 1.42 * age + (random() - 0.5) * 0.42, radial = across(axis, az);
  const dir = axis.clone().multiplyScalar(Math.cos(angle)).addScaledVector(radial, Math.sin(angle));
  const face = axis.clone().multiplyScalar(Math.sin(angle)).addScaledVector(radial, -Math.cos(angle)).applyAxisAngle(dir, random() - 0.5);
  const side = dir.clone().cross(face), foot = t.p.clone().addScaledVector(axis, -0.053 * age);
  const len = (0.094 + 0.024 * random()) * (age < 0.18 ? 0.8 : 1), half = len * (0.163 + 0.051 * random());
  const end = foot.clone().addScaledVector(dir, len), fold = 0.19 + 0.3 * random();
  const lit = face.clone().addScaledVector(UP, 0.5).addScaledVector(axis, 0.1).normalize();
  const skin = { gloss: (2.3 - 1.15 * age) * (0.8 + random()), through: 0.54 - age * 0.34 };
  const cell = random() < 0.3 ? LEAF.paddle2 : LEAF.wax;
  const tipWind = { ...wind, flutter: wind.flutter + 0.014 };
  for (const sign of [-1, 1]) {
    const edge = side.clone().multiplyScalar(sign * half).addScaledVector(face, half * fold);
    for (const i of [0, 1, 2, 1, 3, 2]) {
      const top = i >= 2, outer = i % 2, p = (top ? end : foot).clone().addScaledVector(edge, outer);
      const n = lit.clone().addScaledVector(side, -sign * (fold * 0.52 + outer * 0.25)).addScaledVector(dir, top ? 0.34 : -0.15).normalize();
      m.put(p, n, color, shade * (top ? 1.4 : 0.71) * (1 + sign * fold * 0.65), top ? tipWind : wind, cell, 0.5 + sign * outer * 0.34, top ? 0.95 : 0.05, skin);
    }
  }
}

/** Sea lettuce. All distances share the twig tips and the same recessed, shaded boughs. */
function scaevola(m: Mesher, s: ShrubShape, detail: Detail) {
  const random = rng(s.seed * 137), H = s.height, S = s.spread;
  const leafC = hex(s.seed === 21 ? 0x89a74e : s.seed === 22 ? 0x799f49 : 0x90a34e), young = hex(0xb1c65d), old = hex(0x425d38);
  const sway = (p: V) => 0.1 * clamp(p.y / H, 0, 1.2) ** 1.4 * Math.min(1.3, H / 1.2);
  const tips = dome(random, Math.round(39 * S * (S + H)), S, H, 0.055, 0.14, { lumps: 0.22, flat: 0.25, inner: 0.1 });
  // some shoots have grown past the rest: the outline is ragged
  for (const t of tips) if (random() < 0.14) { const k = 1.08 + 0.14 * random(); t.set(t.x * k, t.y * (1 + (k - 1) * 0.7), t.z * k); }
  const ends = branches(detail ? m : null, random, v(0, -0.05, 0), tips, { cell: TREE_BARK, color: blend(TWIG, GREEN_TWIG, 0.5), sides: 3, twig: 0.007, power: 0.5, thickest: 0.05, reach: [0.22, 0.5, 0.6], split: [Math.round(4 + S * 2), 3, 2], gnarl: 0.12, skip: detail === 2 ? 0.016 : 0.035, thinTwigs: detail === 2, sway, shade: (p) => depth(p, S, H, 0.45) * 0.8, along: 0.5 });
  // The crown is a dome. Its top is exposed even directly above the trunk.
  const shade = (p: V) => {
    const h = clamp(p.y / H), shell = clamp((Math.hypot(p.x / S, p.z / S, h) - 0.38) * 2);
    return (0.33 + 0.71 * shell) * (0.45 + 0.66 * clamp(h / 0.63));
  };
  if (detail === 0) {
    const still = (p: V): Wind => ({ sway: sway(p), flutter: 0, phase: 0, palm: 0 });
    // The solid hull fills gaps, particularly on the squat, spreading variety.
    const farShade = (p: V) => shade(p) * (0.31 + 0.08 * H / S);
    // Include the pale highlights that disappear with the individual leaves.
    const crown = blend(leafC, hex(0x85816d), 0.18);
    hull(m, tips, 3, crown, farShade, still, 0.2);
    lobe(m, v(0, H * 0.42, 0), S * 0.62, H * 0.5, blend(leafC, old, 0.35), farShade, still, 0.3, SHRUB_UP);
    return;
  }
  const shoots = rng(s.seed * 503);
  for (const t of ends) {
    const out = t.p.clone().sub(v(0, H * 0.28, 0)).normalize();
    const axis = t.dir.clone().multiplyScalar(0.72).add(out).addScaledVector(UP, 0.06 + random() * 1.13).normalize();
    const wind = { sway: sway(t.p), flutter: 0.004, phase: t.phase, palm: 0 };
    const sh = shade(t.p) * (0.66 + 0.68 * random()), lit = out.clone().addScaledVector(UP, 0.62).normalize();
    const facing = turned(out, 0.22 + random() * 0.7, random() * 6.28), right = across(facing, random() * 6.28);
    const r = 0.175 + random() * 0.039, behind = t.p.clone().addScaledVector(out, detail === 2 ? -0.16 : -0.052);
    const base = blend(leafC, old, random() * 0.25);
    card(m, behind, right.clone().multiplyScalar(r), facing.clone().cross(right).multiplyScalar(r),
      detail === 2 ? SPRIG.sprig : SPRIG.mass, base, sh * (detail === 2 ? 0.87 : 0.95), wind, 0.01, SPRIGGY, lit);
    if (detail === 1) continue;
    const count = 8 + Math.floor(shoots() * 4), start = shoots() * 6.28;
    const flush = blend(leafC, young, shoots() ** 2 * clamp(t.p.y / H + 0.15));
    for (let i = 0; i < count; i++) {
      const age = (i + 0.5) / count, az = start + i * 2.4 + shoots() * 0.46;
      const c = age < 0.32 ? blend(flush, leafC, age * 2.6) : blend(leafC, old, age * shoots() * 0.74);
      if (age > 0.79 && shoots() < 0.06) c.lerp(hex(0xbf833b), 0.7);
      paddle(m, t, axis, age, az, wind, c, sh * (1.12 - 0.08 * age) * (0.76 + 1.06 * shoots()), shoots);
    }
  }
  // Dark boughs seen through the gaps. Keep the heart well inside the leaf envelope.
  for (let i = 0; i < 12 * S * (S + H); i++) {
    const a = random() * 6.28, d = S * (0.12 + 0.54 * random());
    const p = v(Math.cos(a) * d, H * (0.18 + 0.53 * random()), Math.sin(a) * d);
    const n = turned(UP, 0.55 + random(), a), x = across(n, random() * 6.28);
    const exposure = clamp((p.y / H + d / S - 0.68) * 1.45);
    card(m, p, x.clone().multiplyScalar(0.302), n.clone().cross(x).multiplyScalar(0.302), SPRIG.mass,
      blend(old, leafC, exposure), 0.43 + 0.28 * exposure,
      { sway: sway(p), flutter: 0, phase: random(), palm: 0 }, 0.008, MATT, n);
  }
  // Low suckers and arching grasses root the overhanging branches in the sand.
  for (let i = 0; i < 16 * S; i++) {
    const a = i * 2.4 + random() * 0.7, side = v(Math.cos(a), 0, Math.sin(a));
    const p = side.clone().multiplyScalar(S * (0.38 + 0.39 * random())).addScaledVector(UP, -0.03);
    const h = Math.min(0.49, H * 0.43) * (0.72 + random() * 0.48), w = { ...STILL, phase: random() };
    const n = side.clone().add(UP).normalize(), dir = UP.clone().addScaledVector(side, 0.55).normalize();
    leaf(m, p, dir, UP, h, h * 1.14, { cell: SPRIG.mass, color: blend(old, leafC, 0.46), shade: 0.22, tip: 0.65,
      wind: w, flutter: 0.009, swing: 0.024, skin: SPRIGGY, out: n });
    if (i % 2 === 0) leaf(m, p.addScaledVector(side, 0.27), dir, UP, 0.27, 0.43, {
      cell: SPRIG.sedge, color: TURF_LUSH, shade: 0.2, tip: 0.92, wind: w, flutter: 0.009, swing: 0.035, skin: SOFT, out: UP,
    });
  }
  skirt(m, random, S * 0.95, { litter: 4, grass: 0, detail });

}

/** Garden shrub in the manner of ixora: dense small pointed leaves in pairs, heads of red flowers. */
function garden(m: Mesher, s: ShrubShape, detail: Detail) {
  const random = rng(s.seed * 137), H = s.height, S = s.spread, red = s.seed % 2 ? hex(0xd8402a) : hex(0xe8742a);
  const leafC = hex(0x578a40), young = hex(0x94b151), old = hex(0x3f6731);
  const sway = (p: V) => 0.075 * clamp(p.y / H, 0, 1.2) ** 1.4;
  const tips = dome(random, Math.round(30 * S * (S + H)), S, H, 0.2, 0.17, { lumps: 0.14, flat: 0.5, inner: 0.3 });
  const ends = branches(detail ? m : null, random, v(0, -0.05, 0), tips, { cell: TREE_BARK, color: TWIG, sides: 3, twig: 0.006, power: 0.5, thickest: 0.04, reach: [0.3, 0.5, 0.6], split: [5, 3, 2], gnarl: 0.1, skip: detail === 2 ? 0.014 : 0.02, thinTwigs: detail === 2, sway, shade: (p) => depth(p, S, H, 0.4) * 0.8, along: 0.5 });
  const shade = (p: V) => depth(p, S, H, 0.42);
  const still = (p: V): Wind => ({ sway: sway(p), flutter: 0, phase: 0, palm: 0 });
  if (detail === 0) {
    hull(m, tips, 3, blend(leafC, old, 0.4), (p) => shade(p) * 0.57, still, 0.16);
    lobe(m, v(0, H * 0.45, 0), S * 0.66, H * 0.5, blend(leafC, old, 0.5), (p) => shade(p) * 0.55, still, 0.3, SHRUB_UP);
    return;
  }
  const shoots = rng(s.seed * 743);
  for (const t of ends) {
    const out = t.p.clone().sub(v(0, H * 0.3, 0)).normalize(), n = out.clone().addScaledVector(UP, 0.4).normalize(), wind = { sway: sway(t.p), flutter: 0.003, phase: t.phase, palm: 0 }, sh = shade(t.p);
    const bloom = t.p.y > H * 0.55 && random() < 0.22;
    const r = detail === 2 ? 0.199 : 0.24, x = across(n, random() * 6.3);
    const p = t.p.clone().addScaledVector(out, detail === 2 ? -0.115 : -0.025);
    card(m, p, x.clone().multiplyScalar(r), n.clone().cross(x).multiplyScalar(r), SPRAY.ovates,
      detail === 2 ? leafC : blend(leafC, young, 0.06), sh * (detail === 2 ? 0.88 : 0.63), wind, 0.01, SPRIGGY, n);
    if (detail === 2) {
      // leaves in opposite pairs down the last hand's width of the twig, each pair turned a quarter
      const pairs = 4 + Math.floor(shoots() * 3), axis = t.dir.clone().add(out.clone().multiplyScalar(0.6)).normalize();
      for (let i = 0; i < pairs; i++) for (const side of [0, Math.PI]) {
        const az = i * 1.57 + side + shoots() * 0.4, radial = across(axis, az), tilt = 0.75 + 0.5 * shoots(), dir = axis.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(radial, Math.sin(tilt));
        leaf(m, t.p.clone().addScaledVector(axis, -0.032 * i), dir, axis.clone().multiplyScalar(Math.sin(tilt)).addScaledVector(radial, -Math.cos(tilt)), 0.115 * (0.8 + 0.4 * shoots()), 0.055, { cell: shoots() < 0.5 ? LEAF.ovate : LEAF.ovate2, color: i < 1 ? blend(young, leafC, shoots()) : blend(leafC, old, shoots()), shade: sh * (0.8 + 0.3 * shoots()), bend: 0.15, wind, flutter: 0.012, skin: GLOSSY, out: n });
      }
    }
    if (bloom) { const x = across(n, random() * 6.3), r = 0.075 + 0.03 * random(); card(m, t.p.clone().addScaledVector(n, 0.05), x.clone().multiplyScalar(r), n.clone().cross(x).multiplyScalar(r), LEAF.bloom, red, 1.1, wind, 0.006, MATT, UP); }
  }
  // sprays inside, so that the gaps between the outer leaves show more leaves and not the far side of the garden
  for (let i = 0; i < (detail === 2 ? 22 : 8); i++) {
    const a = random() * 6.3, h = H * (0.3 + 0.45 * random()), d = S * 0.5 * random(), p = v(Math.cos(a) * d, h, Math.sin(a) * d), n = turned(UP, 0.9 * random(), a), x = across(n, random() * 6.3), r = 0.26;
    card(m, p, x.clone().multiplyScalar(r), n.clone().cross(x).multiplyScalar(r), SPRAY.ovates, blend(leafC, old, 0.6), 0.5 + 0.2 * random(), { sway: sway(p), flutter: 0, phase: random(), palm: 0 }, 0.008, MATT, n);
  }
  skirt(m, random, S * 0.9, { litter: 3, grass: 1, detail, lush: hex(0x4b8055) });
}

/** Screw pine (Pandanus): ringed stem on stilt roots, a few arms, each with a spiral tuft of long sword leaves that fold over. */
function pandanus(m: Mesher, s: ShrubShape, detail: Detail) {
  const random = rng(s.seed * 137), H = s.height, bark = hex(0x9a8c74), leafC = hex(0x4f8434), young = hex(0x86b048), old = hex(0x6f7a34);
  const sway = (p: V) => 0.09 * clamp(p.y / H, 0, 1.2) ** 1.6;
  const wood = (p: V): Wind => ({ sway: sway(p), flutter: 0, phase: 0, palm: 0 });
  const lean = random() * 6.3, fork = v(Math.cos(lean) * 0.25, H * 0.42, Math.sin(lean) * 0.25), sides = [3, 4, 6][detail];
  m.tube([v(0, 0.25, 0), v(Math.cos(lean) * 0.08, H * 0.22, Math.sin(lean) * 0.08), fork], (t) => 0.075 - 0.015 * t, sides, bark, wood, PALM_BARK, { around: 1, along: 0.35, shade: (p) => 0.7 + 0.3 * clamp(p.y / 1.2) });
  if (detail) for (let i = 0; i < (detail === 2 ? 7 : 4); i++) {
    const a = i * (6.283 / (detail === 2 ? 7 : 4)) + random() * 0.5, r = 0.32 + 0.22 * random(), top = v(Math.cos(a) * 0.03, 0.3 + 0.4 * random(), Math.sin(a) * 0.03);
    m.tube([top, v(Math.cos(a) * r * 0.6, top.y * 0.45, Math.sin(a) * r * 0.6), v(Math.cos(a) * r, -0.08, Math.sin(a) * r)], () => 0.022, 3, bark, () => STILL, PALM_BARK, { along: 0.35, shade: () => 0.72 });
  }
  const heads = s.height > 2.5 ? 4 : 3, tops: V[] = [];
  for (let i = 0; i < heads; i++) {
    const a = lean + i * (6.283 / heads) + random() * 0.6, up = i === 0, d = up ? 0.15 : s.spread * (0.4 + 0.2 * random()), top = v(fork.x + Math.cos(a) * d, H * (up ? 0.82 : 0.6 + 0.16 * random()), fork.z + Math.sin(a) * d), phase = random();
    const mid = fork.clone().lerp(top, 0.5).add(v(Math.cos(a) * 0.12, -0.08, Math.sin(a) * 0.12));
    m.tube([fork, mid, top], (t) => 0.055 - 0.012 * t, Math.max(3, sides - 1), bark, (p) => ({ ...wood(p), phase }), PALM_BARK, { along: 0.35 });
    tops.push(top);
    const axis = top.clone().sub(mid).normalize().add(v(0, 0.6, 0)).normalize(), wind = { sway: sway(top), flutter: 0.003, phase, palm: 0 };
    if (detail === 0) { lobe(m, top.clone().add(v(0, 0.1, 0)), 0.72, 0.5, blend(leafC, old, 0.3), (p) => 0.5 + 0.35 * clamp((p.y - top.y + 0.4) / 0.9), wood, 0.45); continue; }
    rosette(m, random, top, axis, { count: detail === 2 ? 38 : 10, length: 1.2 * (0.9 + 0.2 * random()), width: detail === 2 ? 0.1 : 0.2, cells: [LEAF.strap], color: leafC, young, old, shade: 0.98, wind, flutter: 0.05, skin: WAXY, out: UP, open: 2.0, bend: 0.75, segs: detail === 2 ? 3 : 2, stem: 0.3, taper: 0.8 });
  }
  skirt(m, random, 0.9, { litter: 5, grass: 2, detail });
}

/** Coconut seedling of a few years: no trunk yet, feathered fronds straight from the ground, every leaflet a narrow blade of its own. */
function youngPalm(m: Mesher, s: ShrubShape, detail: Detail) {
  // `height` and `spread` in the table are what the scatter spaces the plants by; the plant itself is built smaller
  const random = rng(s.seed * 137), H = s.height * 0.74, leafC = hex(0x548432), young = hex(0x8aa844), rib = hex(0x8f9a4c), n = s.height > 2.6 ? 9 : 7;
  for (let i = 0; i < n; i++) {
    const age = i / n, az = i * 2.39996 + random() * 0.4, tilt = 0.16 + 0.8 * age, L = H * (0.8 + 0.45 * age) * (0.9 + 0.2 * random()), bend = 0.3 + 0.45 * age;
    const a = v(Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt)), u = v(-Math.cos(az) * Math.cos(tilt), Math.sin(tilt), -Math.sin(az) * Math.cos(tilt)), side = a.clone().cross(u);
    const c = blend(young, leafC, clamp(age * 2)), foot = v(Math.cos(az) * 0.05, 0, Math.sin(az) * 0.05), phase = random(), shade = 0.72 + 0.25 * (1 - age);
    // the same arch as a leaf of parts.ts; a frond swings as a whole, so everything on it takes its wind from its place along the rib
    const at = (t: number) => foot.clone().addScaledVector(a, L * (t - 0.3 * bend * t * t)).addScaledVector(u, -bend * L * t * t), along = (t: number) => a.clone().multiplyScalar(1 - 0.6 * bend * t).addScaledVector(u, -2 * bend * t).normalize();
    const wind = (t: number): Wind => ({ sway: 0.004 + 0.16 * t * t * (H / 2.4), flutter: 0.025 * t * Math.sqrt(t), phase, palm: 0 });
    if (detail === 0) { leaf(m, foot, a, u, L, 0.3, { cell: LEAF.plain, color: c, shade: shade * 0.82, tip: 0.95, bend, segs: 2, taper: 0.7, wind: wind(0), flutter: 0.025, swing: 0.16 * (H / 2.4), skin: MATT, out: UP.clone().addScaledVector(a, 0.4).normalize(), own: 0.4 }); continue; }
    const ribs = detail === 2 ? 7 : 4, path = Array.from({ length: ribs }, (_, k) => at(k / (ribs - 1)));
    m.tube(path, (t) => (detail === 2 ? 0.011 : 0.016) * (1 - 0.8 * t), 3, blend(rib, c, 0.4), (_, t) => wind(t), LEAF.plain, { shade: () => shade * 0.9 });
    // leaflets in two rows that stand in a V over the rib and hang at their ends; longest at a third of the way, short and forward at the tip
    const gap = detail === 2 ? 0.058 : 0.16, count = Math.max(6, Math.round((L * 0.86) / gap)), out = UP.clone().addScaledVector(a, 0.4).normalize();
    for (let k = 0; k < count; k++) for (const sgn of [-1, 1]) {
      const t = 0.12 + 0.88 * ((k + (sgn > 0 ? 0.5 : 0) + 0.3 * (random() - 0.5)) / count), d = along(t), size = Math.sin(Math.PI * Math.min(1, 0.1 + 0.9 * t) ** 0.75) * 0.9 + 0.12;
      const forward = 0.45 + 0.75 * t * t + 0.2 * (random() - 0.5), lift = 0.32 + 0.25 * random() - 0.25 * age, up = u.clone().addScaledVector(a, 1.6 * bend * t).normalize();
      const dir = d.clone().multiplyScalar(Math.sin(forward)).addScaledVector(side, sgn * Math.cos(forward)).addScaledVector(up, lift).normalize(), w = wind(t);
      blade(m, at(t), dir, up, L * 0.27 * size * (0.85 + 0.3 * random()), (detail === 2 ? 0.034 : 0.09) * (0.6 + 0.5 * size), {
        color: blend(c, random() < 0.5 ? young : leafC, 0.35 * random()), shade: shade * (0.8 + 0.25 * random()), tip: 1.05, bend: 0.25 + 0.35 * random(), segs: detail === 2 ? 2 : 1, belly: 0.22,
        wind: w, flutter: 0.012, swing: 0.02, skin: { gloss: 0.35, through: 0.8 }, out, own: 0.45,
      });
    }
  }
  skirt(m, random, 0.7, { litter: 3, grass: 2, detail });
}

// Keep the original spacing and obstacle of the lily bed. Most beds are now low, grassy ground cover.
function lily(m: Mesher, s: ShrubShape, detail: Detail) {
  if (!detail) return;
  const random = rng(s.seed * 137);
  for (let i = 0; i < (detail === 2 ? 22 : 10); i++) {
    const a = i * 2.4 + random() * 0.6, age = random(), tilt = 0.15 + 0.72 * age;
    const radial = v(Math.cos(a), 0, Math.sin(a)), axis = radial.clone().multiplyScalar(Math.sin(tilt)).addScaledVector(UP, Math.cos(tilt));
    blade(m, radial.clone().multiplyScalar(0.055), axis, UP, 0.34 + 0.18 * random(), 0.014 + random() * 0.009, {
      color: blend(hex(0x577742), hex(0x293f2b), age), shade: 0.32, tip: 0.93, segs: detail === 2 ? 4 : 2, bend: 0.42 + age * 0.5,
      wind: { ...STILL, phase: random() }, flutter: 0.017, swing: 0.03, belly: 0.38, skin: WAXY, out: UP,
    });
  }
  skirt(m, random, s.spread, { litter: 2, grass: 2, detail });
}

/** Beach morning glory: runners over the sand with two-lobed leaves standing on short stalks, a few pink trumpets. */
function creeper(m: Mesher, s: ShrubShape, detail: Detail) {
  const random = rng(s.seed * 137), leafC = hex(0x447958), young = hex(0x93ae61), pink = hex(0xc75fa6);
  if (detail === 0) return;
  const runners = Math.round(5 + s.spread * 2);
  for (let i = 0; i < runners; i++) {
    let a = i * (6.283 / runners) + random() * 0.6; const p = v(0, 0.02, 0), points = [p.clone()], L = s.spread * (0.55 + 0.5 * random()), steps = Math.ceil(L / 0.13);
    for (let k = 0; k < steps; k++) {
      a += (random() - 0.5) * 0.5; p.add(v(Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13)); if (k % 4 === 3) points.push(p.clone());
      if (detail === 1 && k % 3) { random(); random(); random(); continue; }
      const side = k % 2 ? 1 : -1, out = v(Math.cos(a + side * 1.2), 0, Math.sin(a + side * 1.2)), size = (detail === 2 ? 0.085 : 0.16) * (0.75 + 0.5 * random()), lift = 0.03 + 0.07 * random();
      leaf(m, p.clone().add(v(out.x * 0.03, lift, out.z * 0.03)), out.clone().add(v(0, 0.35 + 0.5 * random(), 0)).normalize(), UP, size, size * 0.95, { cell: LEAF.creeper, color: blend(leafC, young, random()), shade: 0.8 + 0.3 * random(), wind: { sway: 0, flutter: 0.002, phase: random(), palm: 0 }, flutter: 0.012, skin: WAXY, out: UP, own: 0.6 });
    }
    points.push(p.clone());
    if (detail === 2) m.tube(points, () => 0.006, 3, hex(0x8a6a4a), () => STILL, LEAF.plain);
    if (i % 2 === 0) { const q = points[Math.floor(points.length / 2)], turn = random() * 6.3, r = 0.045; card(m, q.clone().add(v(0, 0.09, 0)), v(Math.cos(turn) * r, 0.01, Math.sin(turn) * r), v(-Math.sin(turn) * r, 0.02, Math.cos(turn) * r), LEAF.flower, pink, 1.1, { sway: 0, flutter: 0.004, phase: random(), palm: 0 }, 0.004, MATT, UP); }
  }
  skirt(m, random, s.spread * 0.8, { litter: 2, grass: 2, detail });
}

/** Fallen leaves, grass and seedlings between the bigger plants. */
function litter(m: Mesher, s: ShrubShape, detail: Detail) {
  const random = rng(s.seed * 137), leafC = hex(0x5a8c34);
  skirt(m, random, s.spread, { litter: 9, grass: 6, detail, lush: leafC });
  if (detail === 0) return;
  for (let i = 0; i < 4; i++) { const a = random() * 6.3, d = s.spread * 0.8 * random(), p = v(Math.cos(a) * d, 0.04, Math.sin(a) * d); rosette(m, random, p, turned(UP, 0.2, a), { count: detail === 2 ? 6 : 3, length: 0.16, width: 0.09, cells: [LEAF.ovate, LEAF.paddle], color: leafC, young: hex(0x8ab84a), old: hex(0x44702a), shade: 0.95, wind: { sway: 0.005, flutter: 0.003, phase: random(), palm: 0 }, flutter: 0.012, skin: SOFT, out: UP, open: 1.3 }); }
}

const TURF = hex(0x91a457), TURF_LUSH = hex(0x668352), TURF_PALE = hex(0xc5ad71);

/** A loose drift of grass. The same roots and colour on both sides of the detail switch.
 * Close up, individual arching blades break through the outer edge of each knot. */
function grass(m: Mesher, s: ShrubShape, detail: Detail) {
  if (!detail) return;
  const random = rng(s.seed * 137), fine = rng(s.seed * 239), S = s.spread, bunch = s.kind === 'bunch';
  const tone = blend(TURF, TURF_LUSH, random()), tufts = Math.round(10 + S * S * 16);
  const drift = random() * 6.28;
  for (let i = 0; i < tufts; i++) {
    const a = i * 2.4 + random(), rim = (i + 0.5) / tufts, d = S * rim ** 0.76 * (0.42 + 0.48 * random());
    const p = v(Math.cos(a) * d, -0.027, Math.sin(a) * d * 0.84);
    const h = Math.min(0.365, s.height * 1.06) * (0.86 + 0.36 * random()) * (1 - 0.54 * rim ** 2);
    const col = blend(tone, TURF_PALE, random() * (0.16 + 0.27 * rim));
    const phase = random(), az = drift + random() * 3.14, radial = v(Math.cos(az), 0, Math.sin(az));
    const axis = UP.clone().addScaledVector(radial, 0.06 + 0.21 * random()).normalize();
    leaf(m, p, axis, radial.negate(), h, h * (1.37 + 0.4 * random()), {
      cell: SPRIG.sedge, color: col, shade: 0.21, tip: 1.27, bend: 0.22, segs: 1,
      wind: { ...STILL, phase }, flutter: h * 0.035, swing: h * 0.13, skin: SOFT, out: UP, own: 0.15,
    });
    if (rim < 0.72 && (detail === 2 || i % 3 === 0)) {
      // Smaller shoots fill in between the toes of a tuft and its neighbours.
      const foot = p.clone().addScaledVector(radial, h * 0.28);
      const lean = v(radial.z, 0, -radial.x);
      leaf(m, foot, UP.clone().addScaledVector(lean, 0.43), lean.negate(), h * 0.8, h * 1.58, {
        cell: SPRIG.sedge, color: blend(col, TURF_LUSH, 0.55), shade: 0.14, tip: 1.05,
        wind: { ...STILL, phase }, flutter: h * 0.03, swing: h * 0.1, skin: SOFT, out: UP, own: 0.25,
      });
    }
    if (detail !== 2) continue;
    const blades = bunch ? 6 : 4;
    for (let j = 0; j < blades; j++) {
      const angle = j * 2.4 + az + fine() * 0.85, spread = fine(), reach = Math.min(0.43, h * (0.76 + 0.56 * fine()));
      const side = v(Math.cos(angle), 0, Math.sin(angle)), dry = fine() < 0.14 + rim * 0.13;
      const root = p.clone().addScaledVector(side, h * 0.2 * fine());
      const dir = UP.clone().addScaledVector(side, 0.05 + spread * 0.65).normalize();
      blade(m, root, dir, UP, reach, 0.005 + fine() * 0.004, {
        color: dry ? hex(0xc6aa73) : blend(col, TURF_LUSH, fine()), shade: 0.18, tip: 1.05 + fine() * 0.48,
        bend: 0.44 + 0.82 * spread + 0.24 * fine(), segs: spread < 0.48 ? 2 : 3, belly: 0.26,
        wind: { ...STILL, phase: phase + fine() * 0.2 }, swing: 0.13 * h, flutter: 0.035 * h,
        skin: dry ? MATT : SOFT, out: UP, own: 0.28,
      });
    }
  }
}

/** Low clipped planting beside the paths: a mound of very small dark leaves, with the pale tips of new growth. */
function hedge(m: Mesher, s: ShrubShape, detail: Detail) {
  const random = rng(s.seed * 137), H = s.height, S = s.spread, leafC = hex(s.seed === 101 ? 0x5a7b38 : 0x607e42), young = hex(0xa5b857), old = hex(0x253f29);
  const sway = (p: V): Wind => ({ sway: 0.035 * clamp(p.y / H) ** 1.5, flutter: 0, phase: 0, palm: 0 });
  if (detail === 0) { lobe(m, v(0, H * 0.4, 0), S * 0.9, H * 0.62, blend(leafC, old, 0.26), (p) => 0.4 + 0.37 * clamp(p.y / H), sway, 0.5, SHRUB_UP); return; }
  // Little upright shoots stand at different angles. The dark inner shoots are still perforated.
  const tips = dome(random, Math.round(76 * S * (S + H)), S * 0.82, H * 0.85, 0.16, 0.076, { lumps: 0.2, flat: 0.45, inner: 0.26 });
  const fine = rng(s.seed * 211);
  for (const [i, p] of tips.entries()) {
    const out = p.clone().sub(v(0, H * 0.25, 0)).normalize(), n = out.clone().addScaledVector(UP, 0.76).normalize();
    const sh = depth(p, S, H, 0.4), w = { ...sway(p), flutter: 0.002, phase: random() };
    const c = blend(leafC, young, 0.46 * random() ** 3 + (detail === 1 ? 0.04 : 0));
    const axis = turned(n, 0.2 + random() * 0.64, random() * 6.28).addScaledVector(UP, 0.54).normalize();
    const side = UP.clone().cross(axis).normalize().applyAxisAngle(axis, (random() - 0.5) * 0.95);
    const r = 0.148 + 0.044 * random();
    if (detail === 2 || i % 2 === 0) {
      const scale = detail === 2 ? r : r * 1.21;
      leaf(m, p.clone().addScaledVector(axis, -scale), axis, side.clone().cross(axis), 2 * scale, 2 * scale, {
        cell: SPRIG.hedge, color: c, shade: sh * 0.32, tip: sh * 1.35, segs: detail === 2 ? 2 : 1, bend: 0.31,
        wind: w, flutter: 0.008, skin: SPRIGGY, out: n, own: 0.28,
      });
    }
    if (i % 3 === 0) {
      const inner = p.clone().multiplyScalar(0.58);
      card(m, inner, axis.clone().cross(side).multiplyScalar(0.22), axis.clone().multiplyScalar(0.23),
        SPRIG.hedge, leafC, [0.19, 0.54], sway(inner), 0.005, SPRIGGY, n);
    }
    if (detail === 2 && i % 3 === 0) {
      const tip = p.clone().addScaledVector(axis, r * 0.39).addScaledVector(side.clone().cross(axis), -r * 0.29);
      for (let j = 0; j < 4; j++) {
        const dir = turned(axis, 0.56 + j * 0.21, j * 2.4 + fine());
        leaf(m, tip, dir, axis, 0.054 + fine() * 0.028, 0.043, {
          cell: LEAF.ovate2, color: blend(c, young, fine() * 0.72), shade: sh * 0.73, tip: sh * 1.34,
          wind: w, flutter: 0.009, bend: 0.22, skin: SOFT, out: n,
        });
      }
    }
  }
}

const BUILD: Record<ShrubKind, (m: Mesher, s: ShrubShape, detail: Detail) => void> = { scaevola, garden, pandanus, youngPalm, lily, creeper, litter, grass, bunch: grass, hedge };
export function shrub(shape: ShrubShape, detail: Detail) { const m = new Mesher(); BUILD[shape.kind](m, shape, detail); return m.build(); }
