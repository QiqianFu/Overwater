/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, cameraFar, cameraNear, cameraPosition, cameraViewMatrix, color, exp, faceDirection, float, hash, mix, perspectiveDepthToViewZ, positionView, positionWorld,
  refract, screenUV, texture, vec2, vec3, vec4,
} from 'three/tsl';
import { MAT, type PoolSpec } from '../assets/kit';
import { CAMERA_ONLY, CHUNK } from './chunks';
import { inside, lineDistance } from './geo';
import type { Heightfield } from './heightfield';
import type { Item, Layout, P2 } from './layout';
import type { SkyColor } from './materials';
import { noiseAt } from './noise';
import type { CollisionWorld } from './physics';
import { day } from './daylight';
import type { Tier, TimeOfDay } from './settings';
import { causticTexture } from './water/caustics';
import { frameColor, frameDepth } from './water/frame';
import { addRing, ringShadeN, ringSlopeN } from './water/ripples';
import { causticGain, seaTime, ss } from './water/surf';

// Pools. A model says where its pools are (PoolSpec in assets/kit.ts) and builds only what surrounds them. From that, this
// file takes the painted water out of the model, lines walls and floor with mosaic, lays steps and seats, cuts the ground
// away, tells the collision world, and draws the water: what lies below is read back from the frame and bent by the ripples,
// its colour fades with the way the light takes through the water, and the surface mirrors the sky. Far away the same
// colours are worked out without looking at the frame.
type N = any;
const noise: (p: N, scale: number, offset?: number) => N = noiseAt as N;

/** What each quality tier spends: metres within which the real floor is seen through the water, layers of ripples, caustics. */
const QUALITY = [
  { range: 26, ripples: 2, caustics: false },
  { range: 55, ripples: 3, caustics: true },
  { range: 80, ripples: 3, caustics: true },
  { range: 1e4, ripples: 3, caustics: true },
];
/** No pool floor lies lower than this above the mean sea: the sheet of the swash runs up to 0.4 m under the island. */
const LOWEST = 0.4;
/** Light lost per metre of clear pool water, red first; and how much of the light the water itself scatters back per metre. */
const ABSORB: [number, number, number] = [0.42, 0.055, 0.028], SCATTER = 0.07;

export interface Pool {
  id: string; spec: PoolSpec; item: Item; matrix: THREE.Matrix4;
  /** Heights in the world. */
  level: number; bottom: number;
  /** The water's edge in the world, inside on the left of each edge when x points right and z up; and in the space of the model. */
  ring: P2[]; local: P2[];
  /** Directions of the model's x and z in the world, and its origin: tiles are laid along them. */
  ex: P2; ez: P2; origin: P2;
  /** The ground has to be cut away. */
  pit: boolean;
}

const signedArea = (o: P2[]) => o.reduce((s, [x, z], i) => { const [u, v] = o[(i + 1) % o.length]; return s + x * v - u * z; }, 0) / 2;

/**
 * Takes out of a model what it has drawn inside its pools: sheets of water, painted steps, false floors, and the part of a
 * deck that runs through. Whatever lies between the floor and the surface is cut along the outline, so a board that
 * crosses a pool keeps its ends.
 */
export function stripPools(g: THREE.BufferGeometry, pools: PoolSpec[]) {
  const names = Object.keys(g.attributes), sizes = names.map((k) => g.getAttribute(k).itemSize), width = sizes.reduce((a, b) => a + b, 0), at = names.indexOf('position') >= 0 ? sizes.slice(0, names.indexOf('position')).reduce((a, b) => a + b, 0) : 0;
  const pos = g.getAttribute('position'), mat = g.getAttribute('mat'), n = pos.count / 3, out: number[] = []; let changed = false;
  type Corner = number[]; // all attributes of one corner in a row; x, y, z at `at`
  const corner = (i: number): Corner => { const c: number[] = []; names.forEach((k, a) => { const v = g.getAttribute(k); for (let q = 0; q < sizes[a]; q++) c.push((v.array as Float32Array)[i * sizes[a] + q]); }); return c; };
  const near = (o: P2[], x: number, z: number, by: number) => inside(o, x, z) || lineDistance(o, x, z, true) < by;
  // each pool as convex pieces, a little smaller than its outline: what stands on the outline itself, such as the face of a coping, stays
  const pieces = pools.map((p) => {
    const o = grow(signedArea(p.outline) > 0 ? p.outline : [...p.outline].reverse(), -0.02), convex = o.every((a, i) => { const b = o[(i + 1) % o.length], c = o[(i + 2) % o.length]; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > -1e-9; });
    const parts = convex ? [o] : triangles(o).map((t) => { const q = t.map((k) => o[k]); return signedArea(q) > 0 ? q : q.reverse(); });
    const xs = o.map((q) => q[0]), zs = o.map((q) => q[1]);
    return { p, parts, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  });
  /** Splits a polygon where `side` changes its sign: [the part where it is positive, the part where it is negative]. */
  const split = (poly: Corner[], side: (c: Corner) => number): [Corner[], Corner[]] => {
    const left: Corner[] = [], right: Corner[] = [];
    poly.forEach((c, i) => {
      const d = poly[(i + 1) % poly.length], sc = side(c), sd = side(d);
      if (sc >= 0) left.push(c); if (sc <= 0) right.push(c);
      if ((sc > 0 && sd < 0) || (sc < 0 && sd > 0)) { const t = sc / (sc - sd), m = c.map((v, k) => v + (d[k] - v) * t); left.push(m); right.push(m); }
    });
    return [left, right];
  };
  const area = (poly: Corner[]) => { let s = 0; for (let i = 1; i < poly.length - 1; i++) s += tri3(poly[0], poly[i], poly[i + 1]); return s; };
  const tri3 = (a: Corner, b: Corner, c: Corner) => Math.hypot((b[at + 1] - a[at + 1]) * (c[at + 2] - a[at + 2]) - (b[at + 2] - a[at + 2]) * (c[at + 1] - a[at + 1]), (b[at + 2] - a[at + 2]) * (c[at] - a[at]) - (b[at] - a[at]) * (c[at + 2] - a[at + 2]), (b[at] - a[at]) * (c[at + 1] - a[at + 1]) - (b[at + 1] - a[at + 1]) * (c[at] - a[at])) / 2;
  const emit = (poly: Corner[]) => { for (let i = 1; i < poly.length - 1; i++) if (tri3(poly[0], poly[i], poly[i + 1]) > 1e-7) out.push(...poly[0], ...poly[i], ...poly[i + 1]); };
  for (let t = 0; t < n; t++) {
    const tri = [corner(t * 3), corner(t * 3 + 1), corner(t * 3 + 2)], kind = Math.floor(mat.getX(t * 3) + 0.5), water = kind === MAT.poolWater;
    if (water && pools.some((p) => tri.every((q) => q[at + 1] > p.level - 0.15 && q[at + 1] < p.level + 0.08 && near(p.outline, q[at], q[at + 2], 0.07)))) { changed = true; continue; }
    let rest: Corner[][] = [tri];
    // rails and jets may stand in the water; everything else is cut where it passes through
    if (!water && kind !== MAT.metal) for (const { p, parts, x0, x1, z0, z1 } of pieces) {
      const low = p.level - p.depth - 0.03, high = p.level + 0.03;
      if (Math.min(...tri.map((q) => q[at + 1])) > high || Math.max(...tri.map((q) => q[at + 1])) < low) continue;
      if (Math.max(...tri.map((q) => q[at])) < x0 || Math.min(...tri.map((q) => q[at])) > x1 || Math.max(...tri.map((q) => q[at + 2])) < z0 || Math.min(...tri.map((q) => q[at + 2])) > z1) continue;
      for (const part of parts) {
        const next: Corner[][] = [];
        for (const whole of rest) {
          // peel off what lies outside each edge, then what lies above the water and below the floor; what is left is in the pool
          const kept: Corner[][] = []; let poly = whole;
          for (let i = 0; i < part.length && poly.length > 2; i++) { const [inner, outer] = split(poly, (c) => (part[(i + 1) % part.length][0] - part[i][0]) * (c[at + 2] - part[i][1]) - (part[(i + 1) % part.length][1] - part[i][1]) * (c[at] - part[i][0])); if (outer.length > 2) kept.push(outer); poly = inner; }
          for (const [y, sign] of [[high, -1], [low, 1]]) if (poly.length > 2) { const [inner, outer] = split(poly, (c) => (c[at + 1] - y) * sign); if (outer.length > 2) kept.push(outer); poly = inner; }
          if (poly.length > 2 && area(poly) > 1e-6) { changed = true; next.push(...kept); } else next.push(whole); // nothing of it was inside
        }
        rest = next;
      }
    }
    for (const poly of rest) emit(poly);
  }
  if (!changed) return g;
  const result = new THREE.BufferGeometry(); let offset = 0;
  names.forEach((k, a) => { const d = new Float32Array((out.length / width) * sizes[a]); for (let i = 0, c = out.length / width; i < c; i++) for (let q = 0; q < sizes[a]; q++) d[i * sizes[a] + q] = out[i * width + offset + q]; result.setAttribute(k, new THREE.BufferAttribute(d, sizes[a])); offset += sizes[a]; });
  return result;
}

/** Where every pool of the island lies, before the ground exists as a mesh. */
export function planPools(l: Layout, poolsOf: (item: Item) => { pools?: PoolSpec[]; overwater: boolean } | undefined, f: Heightfield): Pool[] {
  const out: Pool[] = [], p = new THREE.Vector3();
  for (const item of l.buildings) {
    const a = poolsOf(item); if (!a?.pools?.length) continue;
    const y = a.overwater ? 0 : f.at(item.x, item.z), s = item.scale ?? [1, 1, 1];
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(item.x, y, item.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.angle), new THREE.Vector3(...s));
    const c = Math.cos(item.angle), sn = Math.sin(item.angle);
    a.pools.forEach((spec, i) => {
      const local = signedArea(spec.outline) > 0 ? spec.outline : [...spec.outline].reverse();
      const ring = local.map(([x, z]): P2 => { p.set(x, 0, z).applyMatrix4(matrix); return [p.x, p.z]; });
      const level = y + spec.level * s[1], bottom = Math.max(level - spec.depth, Math.min(level - 0.25, LOWEST));
      let ground = -Infinity; for (const [x, z] of ring) ground = Math.max(ground, f.at(x, z));
      out.push({ id: `${item.id}:${i}`, spec, item, matrix, level, bottom, ring, local, ex: [c, -sn], ez: [sn, c], origin: [item.x, item.z], pit: ground > bottom - 0.05 });
    });
  }
  return out;
}

/** Outlines inside which the ground is not drawn, a little wider than the water so that no sand shows in a corner; copings cover the gap. */
export const poolHoles = (pools: Pool[]) => pools.filter((p) => p.pit).map((p) => grow(p.ring, 0.06));

/** An outline moved outwards (or inwards, negative) by a distance; for outlines whose corners are not too sharp. */
function grow(o: P2[], by: number): P2[] {
  const n = o.length, normal = (a: P2, b: P2): P2 => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return [dz / L, -dx / L]; }; // outwards, as the inside is on the left
  return o.map((p, i) => {
    const a = normal(o[(i + n - 1) % n], p), b = normal(p, o[(i + 1) % n]), k = by / Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
}

/** Collects quads and triangles with the attributes of the lining. */
class Shell {
  position: number[] = []; normal: number[] = []; tint: number[] = []; tile: number[] = [];
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Color();
  /** A triangle that faces `n`; `tile` gives the place of a corner on the wall or the floor in metres. */
  tri(p: number[][], n: number[], tint: number, tile: (q: number[]) => P2) {
    const [u, v, w] = p, facing = this.a.set(v[0] - u[0], v[1] - u[1], v[2] - u[2]).cross(this.b.set(w[0] - u[0], w[1] - u[1], w[2] - u[2])).dot(this.b.set(n[0], n[1], n[2]));
    this.c.set(tint);
    for (const q of facing >= 0 ? [u, v, w] : [u, w, v]) { this.position.push(...q); this.normal.push(...n); this.tint.push(this.c.r, this.c.g, this.c.b); this.tile.push(...tile(q)); }
  }
  quad(p: number[][], n: number[], tint: number, tile: (q: number[]) => P2) { this.tri([p[0], p[1], p[2]], n, tint, tile); this.tri([p[0], p[2], p[3]], n, tint, tile); }
}

const triangles = (o: P2[]) => THREE.ShapeUtils.triangulateShape(o.map(([x, z]) => new THREE.Vector2(x, z)), []);

/** Walls, floor, steps and seats of one pool, in the world. */
function line(pool: Pool, s: Shell) {
  const { ring, level, bottom, spec, ex, ez, origin } = pool, n = ring.length, depth = level - bottom, floorTint = spec.floor ?? spec.tile, pale = spec.pale ?? spec.tile;
  const flat = (q: number[]): P2 => [(q[0] - origin[0]) * ex[0] + (q[2] - origin[1]) * ex[1], (q[0] - origin[0]) * ez[0] + (q[2] - origin[1]) * ez[1]];
  const inward = (i: number): P2 => { const a = ring[i], b = ring[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; };
  let run = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), [nx, nz] = inward(i), start = run;
    const along = (q: number[]): P2 => [start + Math.hypot(q[0] - a[0], q[2] - a[1]), q[1]];
    s.quad([[a[0], bottom, a[1]], [b[0], bottom, b[1]], [b[0], level, b[1]], [a[0], level, a[1]]], [nx, 0, nz], spec.tile, along);
    run += L;
  }
  for (const t of triangles(ring)) s.tri(t.map((k) => [ring[k][0], bottom, ring[k][1]]), [0, 1, 0], floorTint, flat);
  for (const st of spec.steps ?? []) {
    // in the outline as the model gives it the edge may run the other way: `edge`, `from` and `to` are counted along that one
    const turned = pool.local !== spec.outline, edge = turned ? (2 * n - 2 - st.edge) % n : st.edge;
    const a = ring[edge], b = ring[(edge + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, [nx, nz] = inward(edge);
    const f0 = (turned ? 1 - st.to : st.from) * L, f1 = (turned ? 1 - st.from : st.to) * L, tread = st.run ?? 0.3, rise = depth / (st.count + 1);
    const at = (u: number, v: number, y: number) => [a[0] + dx * u + nx * v, y, a[1] + dz * u + nz * v];
    const along = (q: number[]): P2 => [(q[0] - a[0]) * dx + (q[2] - a[1]) * dz, q[1]], across = (q: number[]): P2 => [(q[0] - a[0]) * nx + (q[2] - a[1]) * nz, q[1]];
    for (let k = 1; k <= st.count; k++) {
      const top = level - k * rise, low = k === st.count ? bottom : top - rise, v0 = (k - 1) * tread, v1 = k * tread;
      s.quad([at(f0, v0, top), at(f1, v0, top), at(f1, v1, top), at(f0, v1, top)], [0, 1, 0], pale, flat);
      s.quad([at(f0, v1, low), at(f1, v1, low), at(f1, v1, top), at(f0, v1, top)], [nx, 0, nz], pale, along);
      if (f0 > 0.02) s.quad([at(f0, v0, bottom), at(f0, v1, bottom), at(f0, v1, top), at(f0, v0, top)], [-dx, 0, -dz], pale, across);
      if (f1 < L - 0.02) s.quad([at(f1, v0, bottom), at(f1, v1, bottom), at(f1, v1, top), at(f1, v0, top)], [dx, 0, dz], pale, across);
    }
  }
  if (spec.bench) {
    const seat = level - Math.min(spec.bench.below, depth * 0.6), inner = grow(ring, -spec.bench.width); let around = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = ring[i], b = ring[j], c = inner[j], d = inner[i], [nx, nz] = inward(i), start = around;
      const along = (q: number[]): P2 => [start + Math.hypot(q[0] - d[0], q[2] - d[1]), q[1]];
      s.quad([[a[0], seat, a[1]], [b[0], seat, b[1]], [c[0], seat, c[1]], [d[0], seat, d[1]]], [0, 1, 0], pale, flat);
      s.quad([[d[0], bottom, d[1]], [c[0], bottom, c[1]], [c[0], seat, c[1]], [d[0], seat, d[1]]], [nx, 0, nz], pale, along);
      around += Math.hypot(c[0] - d[0], c[1] - d[1]);
    }
  }
}

/** Net of light on the lining: the factor on its colour `depth` metres below the surface. After water/caustics.ts, at the scale of a pool. */
function netOfLight(position: N, depth: N, away: N): N {
  const t = causticTexture(), lean: N = day.leanPool;
  return Fn(() => {
    const light: N = vec3(1).toVar();
    If(depth.greaterThan(0.01).and(away.lessThan(70)), () => {
      const p: N = position.xz.add(lean.mul(depth.mul(0.75))); // the ray is bent towards the vertical where it enters
      const q: N = p.add(vec2(p.y.mul(1.9).add(seaTime.mul(1.1)).sin(), p.x.mul(1.7).sub(seaTime.mul(0.9)).add(2).sin()).mul(0.03));
      const blur: N = away.mul(0.15).max(1).log2().add(depth.mul(0.6)).add(0.6);
      const a: N = texture(t, vec2(q.x.mul(0.94).add(q.y.mul(0.34)), q.y.mul(0.94).sub(q.x.mul(0.34))).div(2.1).add(vec2(0.07, 0.045).mul(seaTime))).level(blur).r.mul(4);
      const b: N = texture(t, vec2(q.x.mul(0.5).sub(q.y.mul(0.87)), q.x.mul(0.87).add(q.y.mul(0.5))).div(1.5).sub(vec2(0.06, -0.08).mul(seaTime))).level(blur).g.mul(4);
      const net: N = a.min(b).mul(0.93).add(a.mul(b).mul(0.4)), focus: N = ss(0, 0.3, depth).mul(ss(70, 25, away)).mul(causticGain);
      const fringe: N = a.sub(b).mul(0.04);
      light.assign(vec3(fringe.add(1), 1, fringe.negate().add(1)).mul(net.sub(1).mul(0.3).clamp(-0.2, 1.1).mul(focus)).add(1).max(0.6));
    });
    return light;
  })();
}

/** Small glass tiles in mixed tones with pale joints. They merge into their mean colour before they are smaller than a pixel. */
function liningMaterial(caustics: boolean) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const tile: N = attribute('tile', 'vec2'), tint: N = attribute('tint', 'vec3'), level: N = attribute('level', 'float'), away: N = (positionView as N).z.negate();
  const q: N = tile.div(0.025), cell: N = q.floor(), f: N = q.fract().sub(0.5).abs(), px: N = tile.x.fwidth().max(tile.y.fwidth()), seen: N = ss(0.02, 0.006, px);
  const joint: N = ss(0.43, 0.47, f.x.max(f.y)).mul(seen), each: N = hash(cell.x.add(cell.y.mul(57)).add(9000)).sub(0.5);
  const broad: N = noise(tile, 1 / 2.3, 0.3).r.sub(0.5);
  // one tile in nine is of a lighter glass
  const light: N = hash(cell.x.mul(13).add(cell.y.mul(7)).add(31)).greaterThan(0.88).select(seen.mul(0.35), 0);
  const depth: N = level.sub((positionWorld as N).y), wet: N = depth.greaterThan(0).select(1, 0);
  const base: N = tint.mul(each.mul(0.4).mul(seen).add(1).add(light).add(broad.mul(0.1))), albedo: N = mix(base, vec3(0.86, 0.9, 0.9), joint.mul(0.45));
  // a chalky line where the water stands
  const lime: N = ss(0.035, 0.005, depth.abs()).mul(0.25);
  m.colorNode = mix(albedo, vec3(0.9, 0.9, 0.86), lime).mul(caustics ? netOfLight(positionWorld, depth, away) : vec3(1));
  m.roughnessNode = mix(float(0.3), float(0.55), joint).sub(wet.mul(0.1));
  // the lights in the walls of a pool: brightest in a band below the water line, with pools of light on the floor
  const glare: N = ss(0.9, 0.2, depth).mul(0.5).add(0.5).mul(noise((positionWorld as N).xz, 1 / 4.1, 0.37).r.mul(0.6).add(0.7));
  m.emissiveNode = (m.colorNode as N).mul(day.poolLamps).mul(wet).mul(glare).mul(0.3);
  return m;
}

/**
 * The water of all pools. `through`: the floor is read from the frame near the camera; without it everything is worked out,
 * which is what the far copies of the pools use.
 */
function waterMaterial(sky: SkyColor, q: typeof QUALITY[number], through: boolean) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); m.fog = false;
  const sunDir: N = day.sun, daylight: N = day.daylight;
  const lit: N = (day.light as N).add((day.poolLamps as N).mul(0.3)), absorb: N = vec3(-ABSORB[0], -ABSORB[1], -ABSORB[2]), haze: N = color(0x49b6d8).mul(lit);
  const w: N = (positionWorld as N).xz, toEye: N = (cameraPosition as N).sub(positionWorld), distance: N = toEye.length(), view: N = toEye.div(distance);
  const depth: N = attribute('depth', 'float'), tint: N = attribute('tint', 'vec3'), above: N = (faceDirection as N).greaterThan(0);
  // Small waves that never rest: two layers that cross, and a finer one near the eye. What bends the view of the floor is
  // made of the cloudy channel alone: grain in it would tear the edges of steps and the lines of the tiles.
  const smooth = (p: N, scale: number, o: number): N => vec2(noise(p, scale, o).r, noise(p, scale, o + 0.43).r).sub(0.5);
  const broad: N = smooth(w.add(vec2(0.07, 0.045).mul(seaTime)), 1 / 3.3, 0).mul(0.07).add(smooth(vec2(w.x.mul(0.8).sub(w.y.mul(0.6)), w.x.mul(0.6).add(w.y.mul(0.8))).add(vec2(-0.05, 0.06).mul(seaTime)), 1 / 1.9, 0.4).mul(0.055));
  let fine: N = broad;
  if (q.ripples > 2) fine = fine.add(noise(vec2(w.y, w.x).add(vec2(0.04, -0.03).mul(seaTime)), 1 / 0.61, 0.7).rg.sub(0.5).mul(0.04).mul(ss(30, 6, distance)));
  const ring: N = ringSlopeN(w, (positionWorld as N).y).toVar();
  const calm: N = ss(260, 20, distance).mul(0.8).add(0.2), slope: N = fine.mul(calm).add(ring), gentle: N = broad.mul(calm).add(ring.mul(0.6));
  const n: N = vec3(slope.x.negate(), 1, slope.y.negate()).normalize();
  const facing: N = view.dot(n).abs().clamp(0.02, 1), fresnel: N = float(1).sub(facing).pow(5).mul(0.98).add(0.02);
  const bend: N = cameraViewMatrix.mul(vec4(gentle.x, 0, gentle.y, 0));
  const bentUV: N = (screenUV as N).add(vec2(bend.x, bend.y.sub(bend.z.mul(0.5)).negate()).mul(depth.min(1.5)).mul(above.select(0.5, 1.6)).div(distance.max(1)));
  const viewZ = (uv: N): N => perspectiveDepthToViewZ(frameDepth(uv), cameraNear, cameraFar), fragZ: N = (positionView as N).z;
  // the light goes down to the floor and comes back up along the bent line of sight, which is never flatter than 41 degrees
  const cosT: N = float(1).sub(float(1).sub(view.y.mul(view.y)).div(1.777)).sqrt();
  const worked = (down: N): N => tint.mul(lit).mul(exp(absorb.mul(down.mul(float(1).add(float(1).div(cosT)))))).add(haze.mul(float(1).sub(exp(down.mul(-SCATTER)))));
  m.colorNode = Fn(() => {
    const out: N = vec3(0).toVar();
    // one look at the frame serves both sides of the surface
    const zBent: N = through ? viewZ(bentUV).toVar() : null, behind: N = through ? zBent.lessThan(fragZ) : null;
    const frame: N = through ? frameColor(above.and(behind.not()).select(screenUV, bentUV)).rgb.toVar() : null;
    If(above, () => {
      const body: N = worked(depth).toVar();
      if (through) If(distance.lessThan(q.range), () => {
        const z: N = behind.select(zBent, viewZ(screenUV));
        const down: N = (cameraPosition as N).y.sub((positionWorld as N).y).abs().mul(z.div(fragZ).sub(1)).clamp(0, depth.add(0.3));
        const seen: N = frame.mul(exp(absorb.mul(down.mul(float(1).add(float(1).div(cosT)))))).add(haze.mul(float(1).sub(exp(down.mul(-SCATTER)))));
        body.assign(mix(body, seen, ss(q.range, q.range * 0.7, distance)));
      });
      const bounce: N = view.negate().reflect(n), up: N = vec3(bounce.x, bounce.y.abs().max(0.02), bounce.z).normalize();
      // rays that leave flat meet the trees and roofs around a pool, not the sky down to the horizon
      const image: N = mix(sky(up), color(0x2c3a22).mul(lit), ss(0.2, 0.03, up.y).mul(0.55));
      const glint: N = bounce.dot(sunDir).max(0).pow(700).mul(daylight.mul(7)).mul(ss(120, 20, distance));
      out.assign(body.mul(ringShadeN(ring)).mul(fresnel.oneMinus()).add(image.mul(fresnel)).add(day.sunColor.mul(glint)));
    }).Else(() => {
      // From below: the world above squeezed into a round window that the ripples pull about; around it the surface is a
      // mirror, in which the floor of the pool lies as far away again as the eye is from the surface.
      const upward: N = view.negate(), cosine: N = upward.dot(n).abs(), k: N = float(1).sub(float(1.777).mul(float(1).sub(cosine.mul(cosine)))), window: N = ss(0, 0.12, k);
      const bent: N = refract(upward, n.negate(), 1.333), over: N = sky(vec3(bent.x, bent.y.max(0.03), bent.z).normalize()).toVar();
      if (through) over.assign(mix(over, frame, behind.and(zBent.greaterThan(cameraFar.mul(-0.9))).select(1, 0)));
      // the crests gather the light and the troughs spread it: seen from below the ripples are bright and dark bands
      const lens: N = slope.dot(sunDir.xz).mul(-9).add(slope.length().mul(4)).add(0.9).clamp(0.5, 2.2);
      const down: N = view.negate().reflect(n), way: N = distance.add(depth.div(down.y.abs().max(0.12))).min(14);
      // the mirror shows the floor with its net of light, torn by the ripples
      const spot: N = w.add(down.xz.div(down.y.abs().max(0.12)).mul(depth)).add(slope.mul(14)), net: N = texture(causticTexture(), spot.div(1.9).add(vec2(0.05, 0.03).mul(seaTime))).r.mul(4).min(3);
      const mirrored: N = tint.mul(lit).mul(net.mul(0.3).add(0.7)).mul(exp(absorb.mul(way.add(depth)))).add(haze.mul(float(1).sub(exp(way.mul(-SCATTER * 1.6)))));
      out.assign(mix(mirrored.mul(lens), over.mul(float(1).sub(float(1).sub(cosine).pow(5))).mul(lens.mul(0.5).add(0.5)), window).mul(ringShadeN(ring, 2.5)));
    });
    return out;
  })();
  return m;
}

const sheets = new Map<string, THREE.Material>();
/**
 * The same water for a pool that a model has built by hand, such as the one on the deck of the villa that can be entered:
 * `sheet` is its surface, cut out of the model. `depth` in metres; `floor` is the colour it takes where the real floor is too far away to be read.
 */
export function poolSheet(sheet: THREE.BufferGeometry, depth: number, floor: number, sky: SkyColor, _t: TimeOfDay, tier: Tier) {
  const n = sheet.getAttribute('position').count, c = new THREE.Color(floor), tint = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(tint, i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', sheet.getAttribute('position')); g.setAttribute('normal', sheet.getAttribute('normal'));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3)); g.setAttribute('depth', new THREE.BufferAttribute(new Float32Array(n).fill(depth), 1));
  const key = `${tier.water}`; let m = sheets.get(key); if (!m) sheets.set(key, (m = waterMaterial(sky, QUALITY[tier.water], true)));
  const mesh = new THREE.Mesh(g, m); mesh.layers.set(CAMERA_ONLY); mesh.renderOrder = 9;
  return mesh;
}

/**
 * Lines, fills and registers every pool. The meshes are grouped by 40 m squares like all scenery: near the camera a square
 * shows its linings and the water that is seen through, further away only the worked-out water.
 */
export function buildPools(parent: THREE.Object3D, pools: Pool[], physics: CollisionWorld, sky: SkyColor, _t: TimeOfDay, tier: Tier) {
  const q = QUALITY[tier.water], lining = liningMaterial(q.caustics), near = waterMaterial(sky, q, true), far = waterMaterial(sky, q, false);
  const cells = new Map<string, Pool[]>(), c = new THREE.Color(), p = new THREE.Vector3();
  const stirred: { x: number; z: number; level: number; next: number }[] = [];
  for (const pool of pools) {
    const centre = pool.ring.reduce((s, [x, z]) => [s[0] + x / pool.ring.length, s[1] + z / pool.ring.length], [0, 0]);
    const key = `${Math.floor(centre[0] / CHUNK)},${Math.floor(centre[1] / CHUNK)}`, list = cells.get(key); if (list) list.push(pool); else cells.set(key, [pool]);
    // what is solid: the lining of this pool alone, in the world
    const s = new Shell(); line(pool, s);
    const solid = new THREE.BufferGeometry(); solid.setAttribute('position', new THREE.Float32BufferAttribute(s.position, 3));
    solid.setAttribute('tint', new THREE.Float32BufferAttribute(s.tint, 3)); solid.setAttribute('mat', new THREE.Float32BufferAttribute(new Float32Array(s.position.length / 3).fill(MAT.mosaic), 1));
    physics.add(solid);
    const box = new THREE.Box3(), around = new THREE.Box3(); for (const [x, z] of pool.local) box.expandByPoint(p.set(x, 0, z)); for (const [x, z] of pool.ring) around.expandByPoint(p.set(x, 0, z));
    physics.addBasin({ level: pool.level, bottom: pool.bottom, box, inverse: pool.matrix.clone().invert(), outline: pool.local, pit: pool.pit }, around);
    for (const [x, z] of pool.spec.stir ?? []) { p.set(x, 0, z).applyMatrix4(pool.matrix); stirred.push({ x: p.x, z: p.z, level: pool.level, next: stirred.length * 0.37 }); }
  }
  const group = new THREE.Group(); group.name = 'pools';
  for (const list of cells.values()) {
    const s = new Shell(), levels: number[] = [], water: number[] = [], depth: number[] = [], tint: number[] = [], middle = new THREE.Vector3();
    for (const pool of list) for (const [x, z] of pool.ring) middle.add(p.set(x, pool.level, z).divideScalar(list.reduce((k, o) => k + o.ring.length, 0)));
    for (const pool of list) {
      const from = s.position.length / 3; line(pool, s); for (let i = from; i < s.position.length / 3; i++) levels.push(pool.level);
      // the colour the far water takes for the floor: the lining, a little darker for its joints and the shade of its walls
      c.set(pool.spec.floor ?? pool.spec.tile).multiplyScalar(0.92);
      for (const tri of triangles(pool.ring)) for (const k of [tri[0], tri[2], tri[1]]) { water.push(pool.ring[k][0], pool.level, pool.ring[k][1]); depth.push(pool.level - pool.bottom); tint.push(c.r, c.g, c.b); }
    }
    const shift = (a: number[]) => { for (let i = 0; i < a.length; i += 3) { a[i] -= middle.x; a[i + 1] -= middle.y; a[i + 2] -= middle.z; } return a; };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(shift(s.position), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(s.normal, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(s.tint, 3)); g.setAttribute('tile', new THREE.Float32BufferAttribute(s.tile, 2)); g.setAttribute('level', new THREE.Float32BufferAttribute(levels, 1));
    const sheet = new THREE.BufferGeometry(); sheet.setAttribute('position', new THREE.Float32BufferAttribute(shift(water), 3));
    sheet.setAttribute('normal', new THREE.Float32BufferAttribute(water.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    sheet.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1)); sheet.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
    // the triangulation may turn either way: make the sheet face up
    { const P = sheet.getAttribute('position'), a = new THREE.Vector3().fromBufferAttribute(P, 0), b = new THREE.Vector3().fromBufferAttribute(P, 1), d = new THREE.Vector3().fromBufferAttribute(P, 2); if (b.sub(a).cross(d.sub(a)).y < 0) for (const name of ['position', 'depth', 'tint']) { const at = sheet.getAttribute(name), v = at.array as Float32Array, n = at.itemSize; for (let i = 0; i < v.length; i += 3 * n) for (let k = 0; k < n; k++) { const x = v[i + n + k]; v[i + n + k] = v[i + 2 * n + k]; v[i + 2 * n + k] = x; } } }
    const shell = new THREE.Mesh(g, lining), clear = new THREE.Mesh(sheet, near), plain = new THREE.Mesh(sheet, far), close = new THREE.Group(), lod = new THREE.LOD();
    shell.receiveShadow = true; shell.layers.set(CAMERA_ONLY);
    for (const m of [clear, plain]) { m.layers.set(CAMERA_ONLY); m.renderOrder = 9; } // after everything solid, before the sea
    close.add(shell, clear); lod.position.copy(middle); lod.layers.set(CAMERA_ONLY);
    lod.addLevel(close, 0); lod.addLevel(plain, q.range + CHUNK * 0.75);
    lod.updateMatrixWorld(true); lod.matrixAutoUpdate = false;
    group.add(lod);
  }
  parent.add(group);
  /** Once per frame: water that falls or bubbles into a pool near the camera keeps its surface moving. */
  const update = (eye: THREE.Vector3, now: number) => {
    for (const s of stirred) {
      if (now < s.next && now > s.next - 3) continue;
      s.next = now + 1.25 + ((s.x * 7.3 + now) % 0.4);
      if ((s.x - eye.x) ** 2 + (s.z - eye.z) ** 2 < 40 * 40) addRing(s.x, s.z, s.level, 0.3, 0.3, now);
    }
  };
  return { group, list: pools, update };
}
