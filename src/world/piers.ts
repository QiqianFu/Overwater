import * as THREE from 'three/webgpu';
import { rng } from '../spike/geometry';
import { lod, placeChunked } from './chunks';
import type { V3 } from '../assets/kit';
import { inside, lerp, lineDistance, rectDistance, walkLine, type Rect } from './geo';
import type { Heightfield } from './heightfield';
import type { Layout, P2, Pier } from './layout';
import type { CollisionWorld } from './physics';
import { bakeSurface } from './materials';
import { Solid } from './solid';

// weathered grey-brown timber
const DECK = 0x988b80, SIDE = 0x7d7065, STILT = 0x5f554b, THICK = 0.14, BOARD = 0.155;
interface Knot { x: number; z: number; y: number }
interface Station extends Knot { s: number; dx: number; dz: number; l: P2; r: P2 }

/** Points of the deck centre line with their heights, including ramps down to land and slopes to piers of another height. */
function profile(p: Pier, l: Layout, f: Heightfield, footprints: Rect[]): Knot[] {
  let k: Knot[] = p.points.map(([x, z]) => ({ x, z, y: p.y }));
  for (let end = 0; end < 2; end++) {
    k.reverse(); // the end being treated is now k[0]; two rounds restore the order
    const [x, z] = [k[0].x, k[0].z], tip = (q: { points: P2[] }) => [q.points[0], q.points[q.points.length - 1]].some((e) => Math.hypot(e[0] - x, e[1] - z) < 0.6);
    let slope = p.drivable ? 1 / 9 : 1 / 5;
    const twin = l.piers.find((q) => q !== p && q.y !== p.y && tip(q));
    if (twin) {
      const y = (twin.y + p.y) / 2, L = Math.hypot(k[1].x - x, k[1].z - z), t = Math.min(0.9, Math.abs(y - p.y) / slope / L);
      k = [{ x, z, y }, { x: lerp(x, k[1].x, t), z: lerp(z, k[1].z, t), y: p.y }, ...k.slice(1)];
      continue;
    }
    if (l.piers.some((q) => q !== p && lineDistance(q.points, x, z) < q.width / 2 + 0.3) || footprints.some((r) => rectDistance(r, x, z) < 0.3)) continue;
    // a ramp follows the path that starts here, or runs straight on
    const path = l.paths.find((q) => Math.min(...[q.points[0], q.points[q.points.length - 1]].map((e) => Math.hypot(e[0] - x, e[1] - z))) < 1.5);
    const L = Math.hypot(x - k[1].x, z - k[1].z), ahead: P2 = [x + ((x - k[1].x) / L) * 20, z + ((z - k[1].z) / L) * 20];
    let line: P2[] = [[x, z], ahead];
    if (path) { const q = path.points; line = Math.hypot(q[0][0] - x, q[0][1] - z) < 1.5 ? [...q] : [...q].reverse(); }
    // a footbridge that ends beside a road comes down before the road instead of lying across it
    if (!path && !p.drivable) {
      const road = walkLine(line, 0.2).find((q) => l.paths.some((r) => lineDistance(r.points, q.x, q.z) < r.width / 2));
      if (road) slope = Math.max(slope, (p.y - f.at(road.x, road.z)) / Math.max(0.4, road.s - 0.2));
    }
    const ramp: Knot[] = [];
    let landed = f.at(x, z) >= p.y;
    for (const q of walkLine(line, 0.8).slice(1)) {
      if (landed || q.s > 20) break;
      const y = p.y - q.s * slope, g = f.at(q.x, q.z) + 0.015;
      landed = y <= g;
      ramp.push({ x: q.x, z: q.z, y: Math.max(y, g) });
    }
    if (landed && ramp.length) k = [...ramp.reverse(), ...k];
  }
  return k;
}

/** Cross sections every `step` metres; corners are mitred, so planks fan out and never overlap. */
function stations(k: Knot[], width: number, step: number): Station[] {
  const dir = (i: number) => { const a = k[i], b = k[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / L, (b.z - a.z) / L]; };
  const side = k.map((_, i) => {
    const a = dir(Math.max(0, i - 1)), b = dir(Math.min(k.length - 2, i)), nx = -(a[1] + b[1]), nz = a[0] + b[0], L = Math.hypot(nx, nz) || 1;
    const c = Math.max(0.55, (-a[1] * nx + a[0] * nz) / L);
    return [(nx / L / c) * (width / 2), (nz / L / c) * (width / 2)];
  });
  const out: Station[] = [];
  let s = 0;
  for (let i = 1; i < k.length; i++) {
    const a = k[i - 1], b = k[i], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(L / step)), [dx, dz] = dir(i - 1);
    if (L < 1e-4) continue;
    for (let j = out.length ? 1 : 0; j <= n; j++) {
      const t = j / n, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t), ox = lerp(side[i - 1][0], side[i][0], t), oz = lerp(side[i - 1][1], side[i][1], t);
      out.push({ x, z, y: lerp(a.y, b.y, t), s: s + L * t, dx, dz, r: [x + ox, z + oz], l: [x - ox, z - oz] });
    }
    s += L;
  }
  return out;
}

export function buildPiers(parent: THREE.Object3D, l: Layout, f: Heightfield, footprints: Rect[], material: THREE.Material, world: CollisionWorld, o: { lod: number }) {
  l.piers.forEach((p, index) => {
    const k = profile(p, l, f, footprints), lift = (index % 6) * 0.005; // piers that cross must not share one plane
    for (const q of k) q.y += lift;
    const at = (q: P2, y: number): V3 => [q[0], y, q[1]];
    const solid = new Solid(), coarse = stations(k, p.width, 1.8);
    const others = l.piers.filter((q) => q !== p);
    const open = (x: number, z: number) => others.some((q) => lineDistance(q.points, x, z) < q.width / 2 + 0.45) || footprints.some((r) => rectDistance(r, x, z) < 0.5);
    for (let i = 1; i < coarse.length; i++) { const a = coarse[i - 1], b = coarse[i]; solid.slab(at(a.l, a.y), at(a.r, a.y), at(b.l, b.y), at(b.r, b.y), THICK, 'wood', DECK, { ends: true }); }

    const total = coarse[coarse.length - 1].s, parts = Math.max(1, Math.round(total / 36));
    for (let part = 0; part < parts; part++) {
      const s0 = (part / parts) * total, s1 = ((part + 1) / parts) * total, within = (a: Station, b: Station) => { const m = (a.s + b.s) / 2; return m >= s0 && m < s1; };
      const levels = [2, 1, 0].map((detail) => {
        const m = new Solid();
        for (let i = 1; i < coarse.length; i++) {
          const a = coarse[i - 1], b = coarse[i];
          if (!within(a, b)) continue;
          m.slab(at(a.l, a.y), at(a.r, a.y), at(b.l, b.y), at(b.r, b.y), detail === 2 ? 0.05 : THICK + 0.1, 'wood', DECK, { bottom: detail > 0, planks: [a.s / BOARD, b.s / BOARD] });
        }
        for (let i = 0; i < coarse.length; i++) {
          const a = coarse[i], b = coarse[i + 1];
          if (a.s < s0 || (a.s >= s1 && part < parts - 1)) continue;
          for (const [e, sign] of [['l', -1], ['r', 1]] as const) {
            const nx = -a.dz * sign, nz = a.dx * sign, bed = f.at(a.x, a.z);
            if (detail === 2 && b) {
              // bearer under the plank ends
              const q0: P2 = [a[e][0] - nx * 0.2, a[e][1] - nz * 0.2], q1: P2 = [b[e][0] - nx * 0.2, b[e][1] - nz * 0.2], w = 0.05;
              const c = (q: P2, t: number): P2 => [q[0] - nx * sign * t, q[1] - nz * sign * t];
              m.slab(at(c(q0, w), a.y - 0.05), at(c(q0, -w), a.y - 0.05), at(c(q1, w), b.y - 0.05), at(c(q1, -w), b.y - 0.05), 0.17, 'wood', SIDE);
            }
            if (i % 2 === 0 && bed < a.y - 0.45) m.post(a[e][0] - nx * 0.22, a[e][1] - nz * 0.22, bed - 0.5, a.y - 0.1, 0.19, a.dx, a.dz, 'wood', STILT, false);
            if (!b) continue;
            // Where a landing for buggies stands a high step above the sand, neither walker nor finder of ways can tell whether the
            // side can be climbed, and people get stuck below it. A short handrail there leaves only the end of the ramp as way up.
            const drop = [a, b].map((q) => q.y - f.at(q[e][0] + nx * 0.25, q[e][1] + nz * 0.25)), landing = p.drivable && Math.max(...drop) > 0.24 && Math.min(...drop) < 0.62;
            if (!landing && (!p.rail || a.y - bed < 0.5)) continue;
            const mx = (a[e][0] + b[e][0]) / 2, mz = (a[e][1] + b[e][1]) / 2;
            if (open(mx, mz) || open(a[e][0], a[e][1])) continue;
            const inset = 0.06, q0: P2 = [a[e][0] - nx * inset, a[e][1] - nz * inset], q1: P2 = [b[e][0] - nx * inset, b[e][1] - nz * inset];
            m.post(q0[0], q0[1], a.y - 0.1, a.y + 1, 0.09, a.dx, a.dz, 'wood', SIDE);
            const bar = (y: number, w: number, h: number) => {
              const c = (q: P2, t: number): P2 => [q[0] - nx * sign * t, q[1] - nz * sign * t];
              m.slab(at(c(q0, w), a.y + y), at(c(q0, -w), a.y + y), at(c(q1, w), b.y + y), at(c(q1, -w), b.y + y), h, 'wood', SIDE);
            };
            bar(1.05, 0.06, 0.05); if (detail) { bar(0.7, 0.02, 0.05); bar(0.38, 0.02, 0.05); }
            if (detail === 2) solid.slab(at(q0, a.y + 1.05), at([q0[0] - nx * 0.05, q0[1] - nz * 0.05], a.y + 1.05), at(q1, b.y + 1.05), at([q1[0] - nx * 0.05, q1[1] - nz * 0.05], b.y + 1.05), 1.05, 'wood', SIDE, { ends: true });
          }
        }
        return m;
      });
      if (levels.some((m) => m.empty)) continue;
      const mid = coarse.reduce((b, a) => (Math.abs(a.s - (s0 + s1) / 2) < Math.abs(b.s - (s0 + s1) / 2) ? a : b)), c = new THREE.Vector3(mid.x, mid.y, mid.z);
      parent.add(lod(levels.map((m) => { const g = m.build(true).translate(-c.x, -c.y, -c.z); bakeSurface(g); return new THREE.Mesh(g, material); }), c, { near: 38 * o.lod, far: 120 * o.lod }));
    }
    world.add(solid.build());
  });
}

/** Rock mounds along the breakwater lines. */
export function buildBreakwaters(parent: THREE.Object3D, l: Layout, f: Heightfield, material: THREE.Material, world: CollisionWorld, o: { lod: number }) {
  const rock = (detail: number) => {
    const m = new Solid(), g = new THREE.IcosahedronGeometry(1, detail === 2 ? 1 : 0).getAttribute('position'), q = new THREE.Vector3();
    const p = (i: number): V3 => { q.fromBufferAttribute(g, i); const k = 0.86 + 0.16 * Math.sin(q.x * 7 + 1) * Math.cos(q.z * 6) + 0.1 * Math.sin(q.y * 8); return [q.x * k, q.y * k * 0.72, q.z * k * 0.86]; };
    for (let i = 0; i < g.count; i += 3) { if (detail === 0 && q.fromBufferAttribute(g, i).y + g.getY(i + 1) + g.getY(i + 2) < -1.6) continue; const a = p(i), b = p(i + 1), c = p(i + 2); m.quad(a, b, c, c, 'stone', 0xa39a88); }
    return m.build();
  };
  const random = rng(8), pile = rng(9), rocks: THREE.Matrix4[] = [], q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const b of l.breakwaters) for (const s of walkLine(b.points, 0.95)) for (let i = 0; i < Math.max(2, Math.round(b.width * 0.8)); i++) {
    const u = random() * 2 - 1, x = s.x - s.dz * u * b.width * 0.5 + random() - 0.5, z = s.z + s.dx * u * b.width * 0.5 + random() - 0.5, bed = f.at(x, z);
    const crest = lerp(b.height, Math.min(bed + 0.4, 0.1), Math.abs(u) ** 1.6), r = 0.42 + random() * 0.42;
    q.setFromEuler(e.set(random() * 0.8, random() * 6.28, random() * 0.8));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, crest - r * 0.62, z), q, new THREE.Vector3(r * 1.25, r * (1 + Math.max(0, crest - r - bed) * 0.4), r));
    if (l.piers.some((p) => lineDistance(p.points, x, z) < p.width / 2 + 0.8) || inside(l.vegetation, x, z)) continue;
    rocks.push(m);
    // in deep water the one above rests on others, down to the bed and a little into it
    let under = crest - r * 0.62 - r * (1 + Math.max(0, crest - r - bed) * 0.4) * 0.7, size = r;
    for (let k = 0; k < 6; k++) {
      size = Math.min(0.95, size * (1.08 + pile() * 0.16)); const px = x + (pile() - 0.5) * 0.7, pz = z + (pile() - 0.5) * 0.7, floor = f.at(px, pz);
      if (under < Math.min(bed, floor) + 0.05) break;
      const y = Math.max(floor + size * 0.3, under - size * 0.45);
      q.setFromEuler(e.set(pile() * 0.8, pile() * 6.28, pile() * 0.8));
      rocks.push(new THREE.Matrix4().compose(new THREE.Vector3(px, y, pz), q, new THREE.Vector3(size * 1.25, size, size))); under = y - size * 0.7;
    }
  }
  const near = rock(2);
  const levels = [near, rock(1), rock(0)]; levels.forEach(bakeSurface);
  placeChunked(parent, levels, material, rocks, { near: 25 * o.lod, far: 80 * o.lod });
  for (const m of rocks) world.add(near, m);
  return rocks.length;
}
