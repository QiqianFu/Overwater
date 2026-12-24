import * as THREE from 'three/webgpu';
import { LEAF, PLAIN, type Cell } from './atlas';
import { MATT, Mesher, STILL, v, type Skin, type V, type Wind } from './mesh';

export type Random = () => number;
export const UP = v(0, 1, 0);
export const hex = (c: number) => new THREE.Color(c);
export const blend = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, t);
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/** A unit vector at right angles to `d`, at `azimuth` around it. */
export function across(d: V, azimuth: number) {
  const x = (Math.abs(d.y) < 0.95 ? UP : v(1, 0, 0)).clone().cross(d).normalize(), z = d.clone().cross(x);
  return x.multiplyScalar(Math.cos(azimuth)).addScaledVector(z, Math.sin(azimuth));
}
/** `d` turned by `angle` towards the side at `azimuth`. */
export const turned = (d: V, angle: number, azimuth: number) => d.clone().multiplyScalar(Math.cos(angle)).addScaledVector(across(d, azimuth), Math.sin(angle)).normalize();

export interface LeafLook {
  cell: Cell; color: THREE.Color; shade: number; /** Shade at the tip; default a little lighter. */ tip?: number;
  /** How far the tip hangs, as a share of the length. */ bend?: number; segs?: number; /** 1 = runs out into a point. */ taper?: number;
  wind: Wind; /** Extra trembling at the tip, metres. */ flutter: number; skin: Skin; /** Extra palm motion, or sway, at the tip. */ palm?: number; swing?: number;
  /** Moves the strip sideways by this many half widths: 1 or -1 gives one half of a frond. */ shift?: number;
  /** The texture starts anew in every segment. */ repeat?: boolean; /** Width along the leaf, 0..1, instead of `taper`. */ outline?: (t: number) => number;
  /** Direction out of the crown: the shading normal is half this, half the leaf's own face. */ out: V; own?: number;
}
/** One leaf as a strip of quads: foot at `foot`, growing along `axis`, upper face towards `up`. The cut-out gives the outline. */
export function leaf(m: Mesher, foot: V, axis: V, up: V, length: number, width: number, o: LeafLook) {
  const segs = o.segs ?? 1, bend = o.bend ?? 0, a = axis.clone().normalize(), u = up.clone().addScaledVector(a, -up.dot(a)).normalize(), side = a.clone().cross(u), own = o.own ?? 0.5;
  const row = (i: number) => {
    const t = i / segs, c = foot.clone().addScaledVector(a, length * (t - 0.3 * bend * t * t)).addScaledVector(u, -bend * length * t * t);
    const n = u.clone().addScaledVector(a, 1.6 * bend * t).normalize().multiplyScalar(own).addScaledVector(o.out, 1 - own), w = width * 0.5 * (o.outline ? o.outline(t) : 1 - (o.taper ?? 0) * t);
    const wind = { ...o.wind, flutter: o.wind.flutter + o.flutter * t * Math.sqrt(t), palm: o.wind.palm + (o.palm ?? 0) * t * t, sway: o.wind.sway + (o.swing ?? 0) * t * t }, shade = o.shade + ((o.tip ?? o.shade * 1.12) - o.shade) * t;
    return [-1, 1].map((s) => ({ p: c.clone().addScaledVector(side, (s + (o.shift ?? 0)) * w), n: n.clone().addScaledVector(side, s * 0.3 * own).normalize(), u: (s + 1) / 2, t, wind, shade }));
  };
  let r0 = row(0);
  for (let i = 1; i <= segs; i++) {
    const r1 = row(i);
    for (const q of [r0[0], r0[1], r1[0], r0[1], r1[1], r1[0]]) m.put(q.p, q.n, o.color, q.shade, q.wind, o.cell, q.u, o.repeat ? (q === r0[0] || q === r0[1] ? 0 : 1) : q.t, o.skin);
    r0 = r1;
  }
}

/** A flat card: `right` and `up` are its half sizes. */
export function card(m: Mesher, c: V, right: V, up: V, cell: Cell, color: THREE.Color, shade: number | [number, number], wind: Wind, flutter: number, skin: Skin, normal: V) {
  const s = Array.isArray(shade) ? shade : [shade, shade];
  const q = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => ({ p: c.clone().addScaledVector(right, x).addScaledVector(up, y), u: (x + 1) / 2, t: (y + 1) / 2, w: { ...wind, flutter: wind.flutter + (y > 0 ? flutter : 0) }, s: s[y > 0 ? 1 : 0] }));
  for (const i of [0, 1, 2, 1, 3, 2]) m.put(q[i].p, normal, color, q[i].s, q[i].w, cell, q[i].u, q[i].t, skin);
}

export interface RosetteLook {
  count: number; length: number; width: number; cells: Cell[]; color: THREE.Color; young: THREE.Color; old: THREE.Color; shade: number;
  wind: Wind; flutter: number; skin: Skin; out: V; /** Angle of the outermost leaves from the twig, radians. */ open?: number; bend?: number; segs?: number; stem?: number; taper?: number;
}
/** Leaves in a spiral around the end of a twig: young ones stand in the middle, old ones spread and hang. */
export function rosette(m: Mesher, random: Random, tip: V, axis: V, o: RosetteLook) {
  const a = axis.clone().normalize(), start = random() * 6.3, open = o.open ?? 1.5;
  for (let i = 0; i < o.count; i++) {
    const age = (i + 0.5) / o.count, az = start + i * 2.39996 + (random() - 0.5) * 0.5, angle = 0.3 + (open - 0.3) * age ** 0.8 + (random() - 0.5) * 0.25, radial = across(a, az);
    const dir = a.clone().multiplyScalar(Math.cos(angle)).addScaledVector(radial, Math.sin(angle)), up = a.clone().multiplyScalar(Math.sin(angle)).addScaledVector(radial, -Math.cos(angle));
    const size = (0.5 + 0.5 * Math.sin(Math.PI * Math.min(0.5, age * 0.9 + 0.12))) * (0.85 + 0.3 * random());
    const pick = random(), c = pick < 0.05 ? blend(o.old, hex(0xc9b040), 0.7) : age < 0.3 ? blend(o.young, o.color, age / 0.3) : blend(o.color, o.old, ((age - 0.3) / 0.7) * (0.5 + 0.5 * random()));
    leaf(m, tip.clone().addScaledVector(a, -(o.stem ?? 0.08) * age), dir, up, o.length * size, o.width * size, {
      cell: o.cells[Math.floor(random() * o.cells.length)], color: c, shade: o.shade * (0.78 + 0.3 * (1 - age) + 0.12 * random()), bend: (o.bend ?? 0.12) * (0.4 + age), segs: o.segs, taper: o.taper,
      wind: o.wind, flutter: o.flutter, skin: o.skin, out: o.out,
    });
  }
}

/** Half of a lumpy ball, for the far detail: `keep` = how far below its middle the faces go (share of the radius). */
export function lobe(m: Mesher, c: V, rx: number, ry: number, color: THREE.Color, shade: (p: V, n: V) => number, wind: (p: V) => Wind, keep = 0.3, up = 0.3) {
  const g = new THREE.IcosahedronGeometry(1, 0).getAttribute('position');
  const lump = (p: V) => 1 + 0.16 * Math.sin(p.x * 5.1 + c.x * 3) * Math.cos(p.z * 4.3 + c.z * 2) + 0.1 * Math.sin(p.y * 6 + rx * 9);
  for (let i = 0; i < g.count; i += 3) {
    const n = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(g, i + j)), p = n.map((q) => v(q.x * rx, q.y * ry, q.z * rx).multiplyScalar(lump(q)).add(c));
    if ((n[0].y + n[1].y + n[2].y) / 3 < -keep) continue;
    // every face a little lighter or darker than its neighbours, like clumps of leaves: a smooth ball reads as a balloon
    const patch = 0.84 + 0.3 * Math.abs(Math.sin(i * 12.9898 + c.x * 78.233 + c.z * 37.719) * 43758.5453 % 1);
    for (let j = 0; j < 3; j++) { const out = n[j].clone().add(v(0, up, 0)).normalize(); m.put(p[j], out, color, shade(p[j], out) * patch, wind(p[j]), PLAIN, 0.5, 0.5); }
  }
}

export interface Wood {
  cell: Cell; color: THREE.Color; sides: number; /** Radius of a twig that carries one tip, and the exponent of the pipe model. */ twig: number; power?: number; thickest?: number;
  /** Share of the way to the middle of its tips at which a branch forks, per level. */ reach: number[]; /** Branches per fork, per level. */ split: number[];
  /** Sideways wander of a branch, as a share of its length. */ gnarl: number; /** Keep fine shoots connected with a tapered strip. */ thinTwigs?: boolean; /** Thinner tubes are left out (middle detail). */ skip?: number;
  sway: (p: V) => number; shade?: (p: V) => number; around?: number; along?: number; /** Round the thick branches off (fine detail). */ smooth?: boolean;
}
export interface Tip { p: V; dir: V; phase: number; group: number }
/**
 * Joins the tips of a crown back to `root` like a real plant: tips that lie together share a branch, and a branch is as
 * thick as the twigs it feeds. Deciding the outline first and growing the wood into it keeps the silhouette under control.
 */
export function branches(m: Mesher | null, random: Random, root: V, tips: V[], o: Wood, from?: V): Tip[] {
  const out: Tip[] = [], power = o.power ?? 0.42;
  const radius = (n: number) => Math.min(o.thickest ?? 9, o.twig * n ** power);
  const tube = (a: V, b: V, before: V, n0: number, n1: number, phase: number, level: number) => {
    const d = b.clone().sub(a), l = d.length(), bow = across(d.clone().normalize(), random() * 6.3).multiplyScalar(l * o.gnarl * (0.4 + random()));
    // leave the fork in the direction of the parent, then turn: no kinks at the joints
    const lead = before.clone().multiplyScalar(l * 0.3), mid1 = a.clone().addScaledVector(d, 0.33).addScaledVector(lead, 0.5).addScaledVector(bow, 0.8), mid2 = a.clone().addScaledVector(d, 0.7).add(bow);
    const r0 = radius(n0), r1 = radius(n1), v0 = random();
    const fine = level > o.split.length || level > 2;
    const path = fine ? [a, mid2, b] : o.smooth && level < 2 ? new THREE.CatmullRomCurve3([a, mid1, mid2, b]).getPoints(level ? 5 : 7) : [a, mid1, mid2, b];
    if (m && r0 >= (o.skip ?? 0)) m.tube(path, (t) => r0 + (r1 - r0) * t, fine ? 3 : level > 1 ? Math.max(3, o.sides - 1) : o.sides, o.color, (p) => ({ sway: o.sway(p), flutter: 0, phase: level ? phase : 0, palm: 0 }), o.cell, { around: o.around ?? 1, along: o.along ?? 0.6, shade: o.shade ? (p) => o.shade!(p) : undefined, v0 });
    else if (m && o.thinTwigs) {
      const side = across(d.normalize(), v0 * 6.28), n = d.cross(side);
      if (n.y < 0) n.negate();
      for (const i of [0, 1, 2, 1, 3, 2]) {
        const p = i < 2 ? a : b, r = i < 2 ? r0 : r1;
        m.put(p.clone().addScaledVector(side, i % 2 ? r : -r), n, o.color, o.shade?.(p) ?? 1,
          { ...STILL, sway: o.sway(p), phase }, PLAIN, 0.5, 0.5);
      }
    }
    return b.clone().sub(mid2).normalize();
  };
  const grow = (at: V, before: V, set: V[], level: number, phase: number, group: number) => {
    const k = level < o.split.length ? Math.min(o.split[level], set.length) : set.length;
    if (level >= o.split.length || set.length <= 2) {
      for (const p of set) { const dir = tube(at, p, before, 1, 0.6, phase, level + 1); out.push({ p, dir, phase: (phase + random() * 0.15) % 1, group }); }
      return;
    }
    // sort the tips around the line to their middle and cut the circle into k uneven sectors
    const c = set.reduce((s, p) => s.add(p), v(0, 0, 0)).divideScalar(set.length), axis = c.clone().sub(at).normalize(), x = across(axis, 0), z = axis.clone().cross(x);
    const sorted = set.map((p) => ({ p, a: Math.atan2(p.clone().sub(at).dot(z), p.clone().sub(at).dot(x)) })).sort((p, q) => p.a - q.a);
    const turn = Math.floor(random() * sorted.length), ring = [...sorted.slice(turn), ...sorted.slice(0, turn)], cuts = Array.from({ length: k - 1 }, (_, i) => Math.round(((i + 1 + (random() - 0.5) * 0.5) * ring.length) / k));
    [0, ...cuts].forEach((start, i) => {
      const part = ring.slice(start, i < k - 1 ? cuts[i] : ring.length).map((q) => q.p); if (!part.length) return;
      const pc = part.reduce((s, p) => s.add(p), v(0, 0, 0)).divideScalar(part.length), node = at.clone().lerp(pc, o.reach[Math.min(level, o.reach.length - 1)] * (0.85 + 0.3 * random()));
      const ph = level === 0 ? random() : (phase + (random() - 0.5) * 0.25 + 1) % 1, g = level === 0 ? i : group;
      const dir = tube(at, node, before, part.length, part.length * 0.8, ph, level);
      grow(node, dir, part, level + 1, ph, g);
    });
  };
  grow(root, from ?? UP, tips, 0, 0, 0);
  return out;
}

/** Points over a dome of the given size, no two closer than `gap`: the tips of the outermost twigs. `low`..1 is the range of heights. */
export function dome(random: Random, count: number, spread: number, height: number, low: number, gap: number, o: { lumps?: number; flat?: number; inner?: number; centre?: V } = {}) {
  const tips: V[] = [], lumps = o.lumps ?? 0.18, p1 = random() * 6.3, p2 = random() * 6.3, c = o.centre ?? v(0, 0, 0);
  for (let tries = 0; tips.length < count && tries < count * 30; tries++) {
    const az = random() * 6.283, h = low + (1 - low) * random() ** 0.85, inner = random() < (o.inner ?? 0.15) ? 0.6 + 0.25 * random() : 1;
    // the outline of an umbrella (flat = 1) or of half a ball (flat = 0), with a few bulges and dents
    const round = Math.sqrt(Math.max(0, 1 - h ** (2 + 3 * (o.flat ?? 0)))), bulge = 1 + lumps * (Math.sin(az * 2 + p1) + 0.7 * Math.sin(az * 3 + p2 + h * 3)) + 0.08 * (random() - 0.5);
    const r = spread * Math.max(0.12, round) * bulge * inner, p = v(Math.cos(az) * r, height * h * (0.94 + 0.12 * random()) * (inner < 1 ? 0.92 : 1), Math.sin(az) * r).add(c);
    if (tips.every((q) => q.distanceToSquared(p) > gap * gap)) tips.push(p);
  }
  return tips;
}

export interface BladeLook {
  color: THREE.Color; shade: number; /** Shade at the tip; default a little lighter. */ tip?: number; /** How far the tip hangs, as a share of the length. */ bend?: number; segs?: number;
  wind: Wind; /** Extra trembling and extra sway at the tip, metres. */ flutter: number; swing?: number; skin?: Skin; out: V; own?: number;
  /** Share of the length at which the blade is widest; 0 = at the foot. */ belly?: number;
}
/**
 * A blade of grass or a leaflet as real triangles: a narrow strip that runs out into a point. Nothing is cut out of a
 * texture, so no pixel is shaded and then thrown away, and the outline stays sharp from any distance.
 */
export function blade(m: Mesher, foot: V, axis: V, up: V, length: number, width: number, o: BladeLook) {
  const segs = o.segs ?? 2, bend = o.bend ?? 0, a = axis.clone().normalize(), u = up.clone().addScaledVector(a, -up.dot(a)).normalize(), side = a.clone().cross(u), own = o.own ?? 0.4, belly = o.belly ?? 0, skin = o.skin ?? MATT;
  const row = (i: number) => {
    const t = i / segs, c = foot.clone().addScaledVector(a, length * (t - 0.3 * bend * t * t)).addScaledVector(u, -bend * length * t * t);
    const n = u.clone().addScaledVector(a, 1.6 * bend * t).normalize().multiplyScalar(own).addScaledVector(o.out, 1 - own).normalize(), w = width * 0.5 * (t < belly ? 0.5 + 0.5 * (t / belly) : (1 - t) / (1 - belly));
    const wind = { ...o.wind, flutter: o.wind.flutter + o.flutter * t * Math.sqrt(t), sway: o.wind.sway + (o.swing ?? 0) * t * t }, shade = o.shade + ((o.tip ?? o.shade * 1.12) - o.shade) * t;
    return { l: c.clone().addScaledVector(side, -w), r: c.clone().addScaledVector(side, w), n, wind, shade };
  };
  let r0 = row(0);
  for (let i = 1; i <= segs; i++) {
    const r1 = row(i), corners: [V, typeof r0][] = i < segs ? [[r0.l, r0], [r0.r, r0], [r1.l, r1], [r0.r, r0], [r1.r, r1], [r1.l, r1]] : [[r0.l, r0], [r0.r, r0], [r1.l, r1]];
    for (const [p, q] of corners) m.put(p, q.n, o.color, q.shade, q.wind, PLAIN, 0.5, 0.5, skin);
    r0 = r1;
  }
}

const DRY = hex(0xa88a5c), STRAW = hex(0xb0a468), GRASS = hex(0x6f9040);
export interface TuftLook {
  blades: number; /** Length of the longest blades and width of a blade at its foot, metres. */ height: number; width: number; color: THREE.Color; /** Share of dry blades. */ dry?: number;
  /** How far the outer blades lean out, radians. */ open?: number; segs?: number; /** Radius of the foot. */ foot?: number;
}
/** A tuft of grass: blades of unequal length from one foot, upright in the middle and leaning out at the rim, a few of them dry. */
export function tuft(m: Mesher, random: Random, c: V, o: TuftLook) {
  const phase = random(), open = o.open ?? 0.9;
  for (let i = 0; i < o.blades; i++) {
    const az = random() * 6.283, lean = random(), tilt = 0.06 + open * lean ** 1.4, radial = v(Math.cos(az), 0, Math.sin(az)), L = o.height * (0.55 + 0.45 * random()) * (1 - 0.2 * lean);
    const dir = UP.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(radial, Math.sin(tilt)), up = UP.clone().multiplyScalar(Math.sin(tilt)).addScaledVector(radial, -Math.cos(tilt));
    const dry = random() < (o.dry ?? 0.1), col = dry ? blend(STRAW, DRY, random() * 0.6) : blend(o.color, random() < 0.5 ? GRASS : STRAW, 0.45 * random());
    blade(m, c.clone().addScaledVector(radial, (o.foot ?? 0.006 * Math.sqrt(o.blades)) * random()), dir, up, L, o.width * (0.7 + 0.6 * random()), {
      color: col, shade: 0.42 + 0.1 * random(), tip: 0.78 + 0.2 * random(), bend: 0.12 + 0.5 * random() * (0.4 + lean), segs: o.segs ?? 2, belly: 0.3,
      wind: { sway: 0, flutter: 0, phase: (phase + 0.2 * random()) % 1, palm: 0 }, swing: L * (0.1 + 0.06 * random()), flutter: L * 0.035, skin: { gloss: dry ? 0 : 0.12, through: dry ? 0.2 : 0.4 }, out: UP.clone().addScaledVector(radial, 0.35).normalize(), own: 0.2,
    });
  }
}

/** What lies and grows around the foot of a plant, so that it does not meet the sand in a hard line: fallen leaves, grass, seedlings. */
export function skirt(m: Mesher, random: Random, radius: number, o: { litter: number; grass: number; detail: number; lush?: THREE.Color }) {
  if (o.detail === 0) return;
  const litter = o.detail === 2 ? o.litter : Math.ceil(o.litter / 2), grass = o.detail === 2 ? o.grass : Math.ceil(o.grass / 2);
  for (let i = 0; i < litter; i++) {
    const a = random() * 6.3, d = radius * Math.sqrt(random()), s = 0.16 + 0.16 * random(), turn = random() * 6.3, c = v(Math.cos(a) * d, 0.025 + 0.02 * random(), Math.sin(a) * d);
    card(m, c, v(Math.cos(turn) * s, (random() - 0.5) * 0.04, Math.sin(turn) * s), v(-Math.sin(turn) * s, (random() - 0.5) * 0.04, Math.cos(turn) * s), LEAF.litter, blend(DRY, STRAW, random()), 0.75 + 0.4 * random(), STILL, 0, MATT, UP);
  }
  for (let i = 0; i < grass; i++) {
    const a = random() * 6.3, d = radius * (0.35 + 0.75 * Math.sqrt(random())), col = o.lush && random() < 0.6 ? blend(o.lush, GRASS, 0.5) : blend(GRASS, STRAW, random());
    tuft(m, random, v(Math.cos(a) * d, -0.02, Math.sin(a) * d), { blades: o.detail === 2 ? 10 : 3, height: 0.16 + 0.2 * random(), width: o.detail === 2 ? 0.016 : 0.036, color: col, dry: 0.15, segs: o.detail === 2 ? 2 : 1 });
  }
}
