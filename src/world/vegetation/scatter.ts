import * as THREE from 'three/webgpu';
import { rng } from '../../spike/geometry';
import { CAMERA_ONLY, MIRRORED } from '../chunks';
import { placeMixed } from './place';
import { area, bounds, inside, lineDistance, rectDistance, signedDistance, type Rect } from '../geo';
import type { Heightfield } from '../heightfield';
import type { Layout } from '../layout';
import { foliageMaterial, leafShade } from './material';
import { PALMS, palm } from './palm';
import { crownPoints, type Roofs } from './roofs';
import { SHRUBS, shrub } from './shrubs';
import { TREES, tree } from './tree';

export interface Trunk { x: number; z: number; r: number; top: number }
/** Patches of grass per 100 square metres of planted ground, on the medium and high tiers; the low tier sows the square of its `share` of them. */
const GRASS_PER_100 = 4.2;

/** Plants the density areas. The same layout and seed always give the same plants. */
export function plant(parent: THREE.Object3D, l: Layout, f: Heightfield, footprints: Rect[], o: { wind: boolean; lod: number; share: number; seed?: number; /** Buildings that crowns must keep out of. */ roofs?: Roofs }) {
  const random = rng(o.seed ?? 20), trunks: Trunk[] = [], bushes: Trunk[] = [], grid = new Map<string, { x: number; z: number; kind: number }[]>();
  const near = (x: number, z: number) => { const out = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(grid.get(`${Math.floor(x / 5) + i},${Math.floor(z / 5) + j}`) ?? [])); return out; };
  const roads = [...l.paths, ...l.piers].map((p) => ({ p, b: bounds(p.points) }));
  // [clearance to buildings, to paths, inside the vegetation line, spacing to the same kind]
  const rules = [[0.9, 0.5, 0.5, 2], [2, 0.9, 1.6, 3.6], [1.2, 1.1, -0.6, 1], [0.5, 0.83, 0.4, 0.98], [0.5, 0.68, 0.5, 0]];
  const free = (x: number, z: number, kind: number, slack: number) => {
    const [wall, road, edge, gap] = rules[kind];
    if (f.at(x, z) < 0.6 || signedDistance(l.vegetation, x, z) < edge) return false;
    if (l.clearings.some((c) => inside(c.points, x, z) || lineDistance(c.points, x, z, true) < road)) return false;
    for (const r of footprints) if (Math.abs(r.x - x) + Math.abs(r.z - z) < r.w + r.d + 4 && rectDistance(r, x, z) < wall) return false;
    for (const { p, b } of roads) { const m = p.width / 2 + road; if (x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m && lineDistance(p.points, x, z) < m) return false; }
    return !near(x, z).some((q) => Math.hypot(q.x - x, q.z - z) < (q.kind === kind ? gap * slack : kind < 2 && q.kind < 2 ? 1.1 : 0));
  };
  // a buggy needs room to drive off its place; what would grow there is left out without moving any other plant
  const parking = l.props.filter((p) => p.asset === 'buggy').map((p) => ({ x: p.x, z: p.z, angle: p.angle, w: 2.4, d: 10 })), parked = (x: number, z: number, r: number) => parking.some((p) => rectDistance(p, x, z) < r);
  const plants: THREE.Matrix4[][] = Array.from({ length: PALMS.length + TREES.length + SHRUBS.length }, () => []);
  const first = PALMS.length + TREES.length, tall = SHRUBS.map((s, i) => (s.low || s.grass || s.border ? -1 : i)).filter((i) => i >= 0), low = SHRUBS.map((s, i) => (s.low ? i : -1)).filter((i) => i >= 0), turf = SHRUBS.map((s, i) => (s.grass ? i : -1)).filter((i) => i >= 0);
  // the undergrowth has its own random numbers, so that palms and trees stand where they always stood
  const dice = rng((o.seed ?? 20) + 7919);
  const noise = (x: number, z: number, k: number) => {
    const h = (i: number, j: number) => { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32; };
    const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    return (h(x0, z0) * (1 - sx) + h(x0 + 1, z0) * sx) * (1 - sz) + (h(x0, z0 + 1) * (1 - sx) + h(x0 + 1, z0 + 1) * sx) * sz;
  };
  /** Which plant grows here: species come in patches, and the beach edge has other plants than the gardens. */
  const species = (x: number, z: number, from: number[]) => {
    const coast = Math.max(0, Math.min(1, 1 - (signedDistance(l.vegetation, x, z) - 2) / 10));
    const w = from.map((i) => (SHRUBS[i].coast * coast + SHRUBS[i].inland * (1 - coast)) * (0.12 + 3 * noise(x / 9 + SHRUBS[i].seed * 7.3, z / 9, Math.floor(SHRUBS[i].seed / 10)) ** 3) * (0.7 + 0.6 * dice()));
    let pick = dice() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < from.length; i++) if ((pick -= w[i]) <= 0) return from[i];
    return from[from.length - 1];
  };
  const hedges = SHRUBS.map((s, i) => s.border ? i : -1).filter((i) => i >= 0);
  const put = (type: number, x: number, z: number, s: number, tilt: number) => {
    q.setFromEuler(e.set((dice() - 0.5) * tilt, dice() * Math.PI * 2, (dice() - 0.5) * tilt));
    // Retain the bed footprint and the original random sequence for the route planner.
    const shape = SHRUBS[type - first], height = s * (0.9 + dice() * 0.2);
    if (parked(x, z, shape.spread * s * 0.7)) return;
    const mat = shape.kind === 'lily' && (noise(x, z, 73) < 0.77 || roads.some(({ p }) => lineDistance(p.points, x, z) < p.width / 2 + 2.2));
    const model = mat ? first + hedges[1] : type;
    plants[model].push(new THREE.Matrix4().compose(new THREE.Vector3(x, f.at(x, z), z), q, new THREE.Vector3(s, height * (mat ? 0.48 : 1), s)));
    bushes.push({ x, z, r: shape.spread * s, top: shape.height * s });
  };
  /** Undergrowth stands in clumps: thickets of one species with a companion or two, and ground cover in the gaps between them. */
  const undergrowth = (x: number, z: number) => {
    if (noise(x / 6.5 + 31, z / 6.5 + 17, 5) < 0.4) { const i = species(x, z, low); put(first + i, x, z, 0.75 + 0.6 * dice(), 0.03); return; }
    const i = species(x, z, tall), kind = SHRUBS[i].kind; put(first + i, x, z, 0.8 + 0.45 * dice(), 0.05);
    for (let k = 0, n = dice() < 0.5 ? 1 : 0; k < n; k++) {
      const a = dice() * 6.3, d = SHRUBS[i].spread * (0.7 + 0.5 * dice()), cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d, same = tall.filter((j) => SHRUBS[j].kind === kind);
      if (free(cx, cz, 2, 0)) put(first + same[Math.floor(dice() * same.length)], cx, cz, 0.7 + 0.4 * dice(), 0.05);
    }
  };
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  const three = (g: (d: 0 | 1 | 2) => THREE.BufferGeometry) => [g(2), g(1), g(0)];
  const shapes = [...PALMS.map((s) => three((d) => palm(s, d))), ...TREES.map((s) => three((d) => tree(s, d))), ...SHRUBS.map((s) => three((d) => shrub(s, d)))];
  const crowns = shapes.slice(0, first).map((g) => crownPoints(g[2], 2.4)), moved = { turned: 0, other: 0, shifted: 0, dropped: 0 };
  /**
   * Keeps the crown of a palm or tree out of the roofs: turns the plant, so that it leans away from the building, else takes
   * another shape of its kind, else sets it up to 5 m further off. Null if nothing helps.
   */
  const clearOfRoofs = (type: number, m: THREE.Matrix4, kind: number): { type: number; m: THREE.Matrix4 } | null => {
    const x = m.elements[12], z = m.elements[14], near = o.roofs?.near(x, z, 12) ?? []; if (!near.length || !o.roofs!.hits(crowns[type], m, near, 1)) return { type, m };
    const turn = new THREE.Matrix4(), t = new THREE.Matrix4(), own = kind ? TREES.map((_, i) => PALMS.length + i) : PALMS.map((_, i) => i), types = [type, ...own.filter((i) => i !== type).sort((a, b) => (kind ? 1 : -1) * ((kind ? TREES[a - PALMS.length].spread : PALMS[a].height) - (kind ? TREES[b - PALMS.length].spread : PALMS[b].height)))];
    const house = near.sort((a, b) => Math.hypot(a.x - x, a.z - z) - a.r - Math.hypot(b.x - x, b.z - z) + b.r)[0], away = Math.atan2(z - house.z, x - house.x);
    for (const d of [0, 0.7, 1.4, 2.1, 2.8, 3.5, 4.2, 5]) for (const a of d ? [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9] : [0]) {
      const u = x + Math.cos(away + a) * d, w = z + Math.sin(away + a) * d; if (d && !free(u, w, kind, 0.5)) continue;
      for (const k of types) for (let i = 0; i < 12; i++) {
        t.copy(m).setPosition(0, 0, 0).premultiply(turn.makeRotationY((i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 6))).setPosition(u, d ? f.at(u, w) : m.elements[13], w);
        if (o.roofs!.hits(crowns[k], t, near, 1)) continue;
        moved[d ? 'shifted' : k === type ? 'turned' : 'other']++; return { type: k, m: t };
      }
    }
    moved.dropped++; return null;
  };
  for (const d of l.density) {
    const b = bounds(d.points), size = area(d.points) / 100;
    [d.palms, d.trees, d.bushes].forEach((per, kind) => {
      const want = Math.round(per * size * (kind ? o.share : 1));
      for (let made = 0, tries = 0; made < want && tries < want * 25; tries++) {
        const x = b.x0 + random() * (b.x1 - b.x0), z = b.z0 + random() * (b.z1 - b.z0);
        if (!inside(d.points, x, z) || !free(x, z, kind, 1 - (0.6 * tries) / (want * 25))) continue;
        made++;
        const key = `${Math.floor(x / 5)},${Math.floor(z / 5)}`, cell = grid.get(key); if (cell) cell.push({ x, z, kind }); else grid.set(key, [{ x, z, kind }]);
        const pick = random(), type = kind === 0 ? (pick < 0.38 ? 0 : pick < 0.62 ? 1 : pick < 0.82 ? 2 : 3) : 4 + Math.floor(pick * TREES.length);
        const s = kind === 2 ? 0.75 + random() * 0.75 : 0.82 + random() * 0.36, tilt = kind === 0 ? 0.07 : 0.03;
        q.setFromEuler(e.set((random() - 0.5) * tilt, random() * Math.PI * 2, (random() - 0.5) * tilt));
        const high = s * (0.92 + random() * 0.16);
        if (kind === 2) { undergrowth(x, z); continue; }
        const stands = clearOfRoofs(type, new THREE.Matrix4().compose(new THREE.Vector3(x, f.at(x, z), z), q, new THREE.Vector3(s, high, s)), kind); if (!stands) continue;
        const [tx, ty, tz] = stands.m.elements.slice(12, 15); if (parked(tx, tz, 0.35)) continue; plants[stands.type].push(stands.m); trunks.push({ x: tx, z: tz, r: (kind ? 0.26 : 0.19) * s, top: ty + 5 });
      }
    });
  }
  // Grass comes last and has its own random numbers, so that every other plant stands where it stood without it. The island is
  // sand: grass grows in patches of a few metres at the edge of thickets and under the trees, thick in the middle of a patch
  // and thinning out, with bare sand between the patches. It is no obstacle and does not count as a bush.
  const sow = rng((o.seed ?? 20) + 104729), grass: { x: number; z: number; r: number }[] = [];
  for (const d of l.density) {
    const b = bounds(d.points), want = Math.round(GRASS_PER_100 * (area(d.points) / 100) * o.share * o.share);
    for (let made = 0, tries = 0; made < want && tries < want * 40; tries++) {
      const x = b.x0 + sow() * (b.x1 - b.x0), z = b.z0 + sow() * (b.z1 - b.z0), patch = noise(x / 7 + 53, z / 7 + 11, 9) * 0.7 + noise(x / 2.3 + 5, z / 2.3 + 29, 10) * 0.3;
      if (sow() > Math.max(0.03, Math.min(1, (patch - 0.44) / 0.12)) || !inside(d.points, x, z) || !free(x, z, 3, 1 - (0.5 * tries) / (want * 40))) continue;
      const i = species(x, z, turf), shape = SHRUBS[i], s = 0.75 + 0.6 * sow(); if (parked(x, z, shape.spread * s)) continue;
      made++;
      const key = `${Math.floor(x / 5)},${Math.floor(z / 5)}`, cell = grid.get(key); if (cell) cell.push({ x, z, kind: 3 }); else grid.set(key, [{ x, z, kind: 3 }]);
      q.setFromEuler(e.set(0, sow() * Math.PI * 2, 0));
      plants[first + i].push(new THREE.Matrix4().compose(new THREE.Vector3(x, f.at(x, z), z), q, new THREE.Vector3(s, 0.72 + 0.44 * sow(), s))); grass.push({ x, z, r: shape.spread * s });
    }
  }
  // more grass where it is shady and sheltered: at the foot of bushes and around trunks
  const patch = (x: number, z: number) => {
    if (!free(x, z, 3, 0.6)) return;
    const i = species(x, z, turf), shape = SHRUBS[i], s = 0.75 + 0.6 * sow(); if (parked(x, z, shape.spread * s)) return;
    const key = `${Math.floor(x / 5)},${Math.floor(z / 5)}`, cell = grid.get(key); if (cell) cell.push({ x, z, kind: 3 }); else grid.set(key, [{ x, z, kind: 3 }]);
    q.setFromEuler(e.set(0, sow() * Math.PI * 2, 0));
    plants[first + i].push(new THREE.Matrix4().compose(new THREE.Vector3(x, f.at(x, z), z), q, new THREE.Vector3(s, 0.86 + 0.37 * sow(), s))); grass.push({ x, z, r: shape.spread * s });
  };
  for (const b of bushes) if (sow() < 0.88 * o.share * o.share) { const a = sow() * 6.283, d = b.r * (0.67 + 0.49 * sow()); patch(b.x + Math.cos(a) * d, b.z + Math.sin(a) * d); }
  for (const t of trunks) if (sow() < 0.95 * o.share * o.share) { const a = sow() * 6.283, d = 0.35 + 0.64 * sow(); patch(t.x + Math.cos(a) * d, t.z + Math.sin(a) * d); }
  // Low planting along the sand paths, as the gardeners keep it: stretches of small-leaved hedge and grass on one side
  // or both, with gaps. It stands clear of the path itself, is no obstacle and does not count as a bush, so routes are as before.
  const line = rng((o.seed ?? 20) + 15485863);
  let lined = 0;
  for (const p of l.paths) for (let k = 1; k < p.points.length; k++) {
    const [ax, az] = p.points[k - 1], [bx, bz] = p.points[k], L = Math.hypot(bx - ax, bz - az), steps = Math.floor(L / 0.73);
    for (let j = 0; j < steps; j++) for (const side of [-1, 1]) {
      const t = (j + line()) / steps, off = p.width / 2 + 0.69 + 0.41 * line() ** 2, x = ax + (bx - ax) * t + (side * (bz - az) * off) / L, z = az + (bz - az) * t - (side * (bx - ax) * off) / L, pick = line(), size = 0.78 + 0.3 * line(), turn = line() * 6.283;
      if (noise(x / 8 + 71, z / 8 + 13, side > 0 ? 12 : 13) < 0.29 || line() > 0.9 * o.share || !free(x, z, 4, 1) || parked(x, z, 0.8)) continue;
      // only where the path runs through planting: an open forecourt or the beach stays bare
      if (!near(x, z).some((n) => n.kind < 3 && Math.hypot(n.x - x, n.z - z) < 4)) continue;
      const kind = noise(x / 5 + 7, z / 5 + 91, 14), from = kind < 0.87 ? hedges : turf, i = from[Math.floor(pick * from.length)];
      const height = kind > 0.55 && from === hedges ? 0.55 : 1;
      q.setFromEuler(e.set(0, turn, 0));
      plants[first + i].push(new THREE.Matrix4().compose(new THREE.Vector3(x, f.at(x, z), z), q, new THREE.Vector3(size, size * height * (0.73 + 0.4 * pick), size))); grass.push({ x, z, r: SHRUBS[i].spread * size * 0.8 }); lined++;
      if (pick < 0.62) patch(x, z);
    }
  }
  // undergrowth stands behind the beach and is too low to show in the water
  // a 40 m square switches as a whole and its corners are 28 m from its middle, so the fine detail must reach beyond that
  // on every tier: the middle detail is cards, which do not hold up at arm's length
  const kinds = shapes.map((levels, i) => ({ levels, matrices: plants[i], layer: i < PALMS.length + TREES.length ? MIRRORED : CAMERA_ONLY, merge: i >= PALMS.length + TREES.length, shadowless: i >= first && !!SHRUBS[i - first].grass }));
  const lods = placeMixed(parent, kinds, foliageMaterial(o.wind), foliageMaterial(o.wind, true), leafShade, { near: Math.max(32, 44 * o.lod), far: 115 * o.lod });
  return { trunks, bushes, grass, moved, lods, counts: { palms: plants.slice(0, 4).flat().length, trees: plants.slice(4, 4 + TREES.length).flat().length, bushes: bushes.length, grass: grass.length - lined, border: lined } };
}
