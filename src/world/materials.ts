import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, cameraPosition, cameraViewMatrix, color, float, hash, instanceIndex, mix, normalGeometry, normalWorldGeometry, positionGeometry, positionView, positionWorld, reflect, smoothstep, time, uniform, array, vec2, vec3, vec4,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { MAT } from '../assets/kit';
import { noiseAt } from './noise';
import { day } from './daylight';
import { TIMES, surfaceDetail, type Tier, type TimeOfDay } from './settings';
import { groundHeight } from './terrain';
import { sea as seaHooks } from './water/surf';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>;
export type SkyColor = (direction: V3) => V3;

// Weathering needs to know what hangs over a point. That is worked out once per geometry and kept in the fraction of
// `mat`, whose whole part stays the surface class: three ranges of 0.09, each holding metres (0..REACH) below an edge.
//   sheltered: something of the same model is above; metres up to it.   open: nothing above; metres below the top of this wall.
//   pool: wall of a pool; metres below its water level.                0: not worked out.
const SHELTERED = 0.02, OPEN = 0.13, POOL = 0.24, SPAN = 0.09, REACH = 3;
const done = new WeakSet<THREE.BufferGeometry>(), waiting: THREE.BufferGeometry[] = [];
let pumping = false;
/** Time spent on that work so far, and the longest single geometry, in milliseconds. */
export const bakeCost = { total: 0, worst: 0, geometries: 0 };

/** The work on one geometry, in steps of a few thousand triangles. */
function* bakeSteps(g: THREE.BufferGeometry) {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), mat = g.getAttribute('mat');
  if (!pos || !nor || !mat || g.index || pos.count % 3 || pos.count > 400000) return;
  let started = performance.now(), spent = 0;
  // every look goes straight up, so a flat grid of the triangles seen from above answers it
  const P = pos.array as Float32Array, n = new THREE.Vector3(), m = mat.array as Float32Array, tris = pos.count / 3;
  g.computeBoundingBox();
  const box = g.boundingBox!, cs = Math.max(0.5, (box.max.x - box.min.x) / 200, (box.max.z - box.min.z) / 200), gx = Math.floor((box.max.x - box.min.x) / cs) + 1, gz = Math.floor((box.max.z - box.min.z) / cs) + 1;
  const start = new Int32Array(gx * gz + 1);
  const cover = (each: (cell: number, t: number) => void) => {
    for (let t = 0; t < tris; t++) {
      const o = t * 9, ax = P[o], az = P[o + 2], bx = P[o + 3], bz = P[o + 5], cx = P[o + 6], cz = P[o + 8];
      if (Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) < 1e-7) continue; // upright: nothing can hit it from below
      const i1 = Math.floor((Math.max(ax, bx, cx) - box.min.x) / cs), j1 = Math.floor((Math.max(az, bz, cz) - box.min.z) / cs);
      for (let j = Math.floor((Math.min(az, bz, cz) - box.min.z) / cs); j <= j1; j++) for (let i = Math.floor((Math.min(ax, bx, cx) - box.min.x) / cs); i <= i1; i++) each(j * gx + i, t);
    }
  };
  cover((c) => { start[c + 1]++; });
  for (let c = 0; c < gx * gz; c++) start[c + 1] += start[c];
  const cells = new Int32Array(start[gx * gz]), next = start.slice();
  cover((c, t) => { cells[next[c]++] = t; });
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const above = (p: THREE.Vector3) => {
    const x = p.x + n.x * 0.07, y = p.y + n.y * 0.07 + 0.03, z = p.z + n.z * 0.07, i = Math.floor((x - box.min.x) / cs), j = Math.floor((z - box.min.z) / cs);
    if (i < 0 || j < 0 || i >= gx || j >= gz) return Infinity;
    let best = 8;
    for (let q = start[j * gx + i], end = start[j * gx + i + 1]; q < end; q++) {
      const o = cells[q] * 9, ax = P[o], az = P[o + 2], bx = P[o + 3], bz = P[o + 5], cx = P[o + 6], cz = P[o + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz), a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (a < 0 || b < 0 || a + b > 1) continue;
      const h = a * P[o + 1] + b * P[o + 4] + (1 - a - b) * P[o + 7] - y;
      if (h > 0 && h < best) best = h;
    }
    return best < 8 ? best : Infinity;
  };
  const pools: number[][] = [];
  for (let i = 0; i < pos.count; i += 3) if (Math.floor(m[i] + 0.5) === MAT.poolWater) {
    const x = [pos.getX(i), pos.getX(i + 1), pos.getX(i + 2)], z = [pos.getZ(i), pos.getZ(i + 1), pos.getZ(i + 2)];
    pools.push([Math.min(...x) - 0.5, Math.max(...x) + 0.5, Math.min(...z) - 0.5, Math.max(...z) + 0.5, Math.max(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2))]);
  }
  const up = [0, 0, 0];
  for (let i = 0; i < pos.count; i += 3) {
    const kind = Math.floor(m[i] + 0.5);
    n.fromBufferAttribute(nor, i);
    for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, i + k);
    const top = Math.max(v[0].y, v[1].y, v[2].y), size = e1.subVectors(v[1], v[0]).cross(e2.subVectors(v[2], v[0])).length();
    let hits = 0, pool: number[] | undefined;
    if (size < 0.12) {
      // a part too small to show a gradient: one look up from its middle serves all three corners
      const d = above(e1.copy(v[0]).add(v[1]).add(v[2]).divideScalar(3));
      up[0] = up[1] = up[2] = d; if (d < 6) hits = 3;
    } else for (let k = 0; k < 3; k++) { up[k] = above(v[k]); if (up[k] < 6) hits++; }
    if (pools.length && Math.abs(n.y) < 0.3 && kind !== MAT.poolWater && kind !== MAT.glass) pool = pools.find((b) => v.every((p) => p.x > b[0] && p.x < b[1] && p.z > b[2] && p.z < b[3] && p.y < b[4] + 0.3 && p.y > b[4] - 1.9));
    for (let k = 0; k < 3; k++) {
      const [base, depth] = pool ? [POOL, pool[4] - v[k].y] : hits >= 2 ? [SHELTERED, up[k]] : [OPEN, Math.abs(n.y) < 0.5 ? top - v[k].y : 0];
      m[i + k] = kind + base + (Math.max(0, Math.min(REACH, depth)) / REACH) * SPAN;
    }
    if (i % 6000 === 5997) { spent += performance.now() - started; mat.needsUpdate = true; yield; started = performance.now(); }
  }
  mat.needsUpdate = true;
  spent += performance.now() - started; bakeCost.total += spent; bakeCost.worst = Math.max(bakeCost.worst, spent); bakeCost.geometries++;
}

/**
 * Works out, for every vertex, how far below an eave, sill or wall top it lies. The building material does this by itself:
 * at once for a geometry that is drawn for the first time, a little per frame for its other detail levels. Calling this
 * when assets are loaded moves all of it into the loading time.
 */
export function bakeSurface(g: THREE.BufferGeometry) {
  if (done.has(g)) return;
  done.add(g);
  for (const _ of bakeSteps(g)) void _;
}
/** For a geometry cut out of one that has been worked out already: keeps what is stored in it. */
export function keepSurface(g: THREE.BufferGeometry) { done.add(g); }
let running: Generator | null = null;
function pump() {
  const t = performance.now();
  while (performance.now() - t < 3) {
    if (!running) { const g = waiting.pop(); if (!g) break; if (done.has(g)) continue; done.add(g); running = bakeSteps(g); }
    if (running.next().done) running = null;
  }
  if (running || waiting.length) setTimeout(pump, 20); else pumping = false;
}
/** A geometry that is drawn now is worked out now; the other detail levels of the same thing follow between frames. */
function prepare(object: THREE.Object3D) {
  const g = (object as THREE.Mesh).geometry;
  if (!g || done.has(g)) return;
  bakeSurface(g);
  const levels = (object.parent as THREE.LOD | null)?.levels;
  if (levels) for (const l of levels) { const o = (l.object as THREE.Mesh).geometry; if (o && !done.has(o) && !waiting.includes(o)) waiting.push(o); }
  if (waiting.length && !pumping) { pumping = true; setTimeout(pump, 20); }
}

// How strongly each surface class takes each kind of weathering, in the order of MAT.
//                    wood                      thatch                     plaster                     glass  metal                      fabric                   poolWater  stone                     foliage  paint                      lamp
const table = (rows: number[][]) => array(Array.from({ length: Object.keys(MAT).length }, (_, i) => vec4(...((rows[i]?.length ? rows[i] : [0, 0, 0, 0]) as [number, number, number, number]))));
/** x = bleached by sun and salt, y = dark streaks below edges, z = damp from the ground, w = green on damp. */
const TAKES_A = [[0.4, 0.3, 0.34, 0.25], [0.3, 0, 0.1, 0.1], [0.08, 0.24, 0.3, 0.3], [], [0.05, 0.12, 0.1, 0], [0.16, 0.05, 0.15, 0], [], [0.2, 0.22, 0.35, 0.45], [], [0.2, 0.2, 0.25, 0.15], []];
/** x = lichen and moss on faces that look up, y = rust specks, z = rust runs from fixings, w = chipped coat. */
const TAKES_B = [[0.12, 0, 1, 0], [0.55, 0, 0, 0], [0.1, 0, 0.8, 1], [], [0, 0.22, 0, 0.2], [], [], [0.5, 0, 0.3, 0], [], [0, 0, 0.7, 0.8], []];
/** x = growth at the water line, y = lime from pool water, z = sand dust at the foot, w = blotches. */
const TAKES_C = [[1, 0.7, 0.55, 0.16], [0, 0, 0, 0.3], [0.85, 1, 0.5, 0.1], [], [0.7, 0.5, 0.3, 0.1], [0, 0, 0.3, 0.08], [], [1, 1, 0.4, 0.2], [], [0.4, 1, 0.4, 0.07], []];

/** What a building with rooms adds to the material, see rooms/light.ts. */
export interface RoomShade {
  /** Light on a surface with this normal, and in w how far the place counts as outdoors: 0 in a room, where nothing weathers. */
  light(normal: V3): Node<'vec4'>;
  /** Image of the room in a surface with this normal, seen from `view`, blurred by `rough`; w = 0 in the open. */
  mirror(normal: V3, view: V3, rough: F): Node<'vec4'>;
  /** Brightness of a lampshade. */
  lamp(tint: V3): V3;
}

/** The one material of all buildings, props, piers and rocks. It reads `tint` (colour) and `mat` (surface class). */
/**
 * `moving`: for things that drive or sail. Their stains are fixed to the model, not to the place where it stands.
 */
export function buildingMaterial(sky: SkyColor, _preset: TimeOfDay, planks = false, moving = false, detail: Tier['surface'] | -1 = surfaceDetail(), room?: RoomShade) {
  const m = new THREE.MeshStandardNodeMaterial();
  const lazy = uniform(0).onObjectUpdate(({ object }) => { if (object) prepare(object); });
  const stored = attribute<'float'>('mat', 'float'), tint = attribute<'vec3'>('tint', 'vec3'), mat = stored.add(0.5).floor();
  const is = (name: keyof typeof MAT) => mat.equal(MAT[name]);
  const p = positionGeometry, a = normalGeometry.abs();
  // project the pattern along the main axis of the face: u across the grain, v along it
  const flat = a.y.greaterThan(0.75), side = a.x.greaterThan(a.z);
  const across = flat.select(p.xz, side.select(vec2(p.y, p.z), vec2(p.y, p.x))) as unknown as V2;
  const down = flat.select(p.xz, side.select(vec2(p.z, p.y), vec2(p.x, p.y))) as unknown as V2;
  const thatch = is('thatch');
  const uv = thatch.select(down, across) as unknown as V2;
  const fine = noiseAt(uv, 1 / 1.7), broad = noiseAt(uv, 1 / 7, 0.3);
  const close = smoothstep(60, 12, positionView.z.negate()) as unknown as F;

  /** Marble, woven panels, stone tiles, glazed ceramic and pool mosaic. Fine patterns fade out before they are smaller than a pixel. */
  const indoorSurface = () => {
    const s = vec3(1, 0.5, 0).toVar(), px = uv.x.fwidth().max(uv.y.fwidth()) as unknown as F;
    If(is('marble'), () => {
      // veins run where a warped noise crosses its middle; clouds between them
      const warp = uv.add(broad.rg.sub(0.5).mul(1.6)) as unknown as V2, a = noiseAt(warp, 1 / 2.6, 0.21), vein = a.r.sub(0.5).abs().mul(13).oneMinus().max(0).pow(2), hair = a.g.sub(0.52).abs().mul(26).oneMinus().max(0);
      s.assign(vec3(broad.g.sub(0.5).mul(0.2).add(fine.r.sub(0.5).mul(0.12)).add(1).sub(vein.mul(broad.b).mul(flat.select(float(0.5), float(0.07)))).sub(hair.mul(fine.g).mul(flat.select(float(0.25), float(0.02)))), 0.12, 0));
    }).ElseIf(is('weave'), () => {
      // plaited straw: strips of 1.2 cm that pass over and under each other
      const q = uv.div(0.012), c = q.floor(), over = c.x.add(c.y).mod(2).lessThan(1), f = q.fract().sub(0.5), rib = over.select(f.x, f.y).abs().mul(2).pow(2).oneMinus(), tone = hash(over.select(c.x, c.y.add(977)).add(3000)).sub(0.5);
      const seen = smoothstep(0.007, 0.0025, px);
      s.assign(vec3(rib.sub(0.66).mul(0.42).add(tone.mul(0.22)).add(over.select(float(0.03), float(-0.03))).mul(seen).add(fine.b.sub(0.5).mul(0.26)).add(broad.r.sub(0.5).mul(0.12)).add(1), 0.72, 0.03));
    }).ElseIf(is('tile'), () => {
      s.assign(vec3(broad.g.sub(0.5).mul(0.26).add(fine.g.sub(0.5).mul(0.16)).add(1).sub(noiseAt(uv, 1 / 2.1, 0.63).r.sub(0.5).abs().mul(11).oneMinus().max(0).mul(0.09)), 0.26, 0.01));
    }).ElseIf(is('ceramic'), () => { s.assign(vec3(1, 0.42, 0)); })
      .Else(() => {
        const q = uv.div(0.025), f = q.fract().sub(0.5).abs(), c = q.floor(), seen = smoothstep(0.016, 0.005, px), joint = smoothstep(0.43, 0.47, f.x.max(f.y)).mul(seen);
        s.assign(vec3(hash(c.x.add(c.y.mul(57)).add(9000)).sub(0.5).mul(0.55).mul(seen).add(1).add(joint.mul(0.5)), joint.mul(0.5).add(0.18), 0));
      });
    return s;
  };
  // x = brightness, y = roughness, z = strength of the bumps
  const surface = Fn(() => {
    const s = vec3(broad.r.sub(0.5).mul(0.16).add(1), 0.8, 0.1).toVar();
    If(is('wood'), () => { s.assign(vec3(flat.select(fine.g.sub(0.5).mul(0.22), fine.b.sub(0.5).mul(0.55)).add(broad.r.sub(0.5).mul(0.35)).add(1), 0.78, 0.22)); })
      .ElseIf(thatch, () => { s.assign(vec3(fine.b.sub(0.5).mul(0.85).add(broad.r.sub(0.5).mul(0.5)).add(1), 0.95, 0.7)); })
      .ElseIf(is('plaster'), () => { s.assign(vec3(broad.g.sub(0.5).mul(room ? 0.03 : 0.12).add(1), 0.9, 0.05)); })
      .ElseIf(is('glass'), () => { s.assign(vec3(1, 0.08, 0)); })
      .ElseIf(is('metal'), () => { s.assign(vec3(broad.g.sub(0.5).mul(0.15).add(1), 0.38, 0.02)); })
      .ElseIf(is('fabric'), () => { s.assign(vec3(fine.a.sub(0.5).mul(0.12).add(1), 0.95, 0.1)); })
      .ElseIf(is('poolWater'), () => { s.assign(vec3(broad.r.sub(0.5).mul(0.12).add(1), 0.1, 0)); })
      .ElseIf(is('stone'), () => { s.assign(vec3(fine.r.sub(0.5).mul(0.6).add(broad.g.sub(0.5).mul(0.4)).add(1), 0.9, 0.5)); })
      .ElseIf(is('foliage'), () => { s.assign(vec3(fine.g.sub(0.5).mul(0.5).add(1), 0.75, 0.3)); })
      .ElseIf(is('paint'), () => { s.assign(vec3(broad.r.sub(0.5).mul(0.08).add(1), 0.45, 0.03)); })
      .ElseIf(is('turf'), () => {
        // artificial turf from close up: fibres of 2-3 mm that lie along the roll, tufts a hand wide, crumbs of dark infill between them
        const px = uv.x.fwidth().max(uv.y.fwidth()), seen = smoothstep(0.009, 0.002, px), turned = vec2(uv.x.mul(0.94).add(uv.y.mul(0.34)), uv.y.mul(0.94).sub(uv.x.mul(0.34))), fibre = noiseAt(vec2(turned.x.mul(2.2), turned.y) as unknown as V2, 1 / 0.33, 0.4), tuft = noiseAt(vec2(uv.x.mul(0.8).sub(uv.y.mul(0.6)), uv.y.mul(0.8).add(uv.x.mul(0.6))) as unknown as V2, 1 / 2.3, 0.6);
        // single fibres: cells of 5 x 16 mm along the roll, each its own shade, a few of them dark crumbs of infill; gone before they are a pixel wide
        const q = vec2(turned.x.div(0.005), turned.y.div(0.016).add(hash(turned.x.div(0.005).floor().add(40)).mul(7))), cell = q.x.floor().add(q.y.floor().mul(157)), blade = hash(cell.add(8000)), sharp = smoothstep(0.006, 0.0018, px);
        s.assign(vec3(fibre.r.sub(0.5).mul(0.5).add(smoothstep(0.7, 0.9, fibre.b).mul(-0.2)).mul(seen).add(blade.sub(0.5).mul(0.55).sub(smoothstep(0.9, 0.93, blade).mul(0.35)).mul(sharp)).add(tuft.g.sub(0.5).mul(0.12)).add(broad.r.sub(0.5).mul(0.1)).add(1), 0.95, seen.mul(0.55)));
      })
      .ElseIf(is('sign'), () => { s.assign(vec3(1, 0.5, 0)); })
      .ElseIf(mat.greaterThan(MAT.lamp + 0.5), () => { s.assign(indoorSurface()); });
    return s;
  })().toVar('surface') as unknown as V3;

  const w = positionWorld;
  // water that the models still draw themselves (falls, basins, tubs; pools are drawn by pools.ts): two crossing sets of
  // small waves, so that it never lies like a sheet of glass
  const ripple = vec2(w.x.mul(3.1).add(w.z.mul(1.7)).add(time.mul(1.6)).sin().add(w.x.mul(-9.7).add(w.z.mul(13.1)).add(time.mul(2.9)).sin().mul(0.7)), w.z.mul(3.7).sub(w.x.mul(1.3)).add(time.mul(1.3)).sin().add(w.z.mul(11.3).add(w.x.mul(8.9)).sub(time.mul(2.3)).sin().mul(0.7))).mul(0.045);
  const pool = is('poolWater'), shiny = pool.or(is('glass'));
  const bump = fine.rg.sub(0.5).mul(surface.z).mul(close);
  const push = pool.select(vec3(ripple.x, 0, ripple.y), vec3(bump.x, bump.y, bump.x.negate())) as unknown as V3;
  const n = normalWorldGeometry.add(push).normalize().toVar('surfaceNormal');
  m.normalNode = cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize();
  const lit = room ? room.light(n as unknown as V3).toVar('roomLight') : null, outdoors = (lit ? lit.w : float(1)) as unknown as F;
  const each = hash(instanceIndex.add(7)).mul(0.14).add(0.93);
  let shade = surface.x as unknown as F;
  if (planks) {
    // boards of a deck are drawn, not modelled: `plank` = metres across the deck, number of boards along it
    const b = attribute<'vec2'>('plank', 'vec2'), size = b.y.fwidth(), k = b.y.floor();
    const seen = smoothstep(0.42, 0.12, size); // 1 while a board is several pixels wide, 0 before the lines can form patterns
    const gap = smoothstep(size.mul(0.5).add(0.035), 0.03, b.y.fract().sub(0.5).abs().oneMinus().sub(0.5)).mul(seen);
    const grain = noiseAt(vec2(b.y.mul(0.17).add(k.mul(0.37)), b.x.mul(0.35).add(k.mul(0.71))) as unknown as V2, 1 / 1.3).b.sub(0.5);
    const board = hash(k.add(1000)).sub(0.5).mul(0.3).mul(seen).add(grain.mul(0.5)).add(broad.r.sub(0.5).mul(0.25)).add(0.97);
    shade = b.y.lessThan(-1).select(shade, board.mul(gap.mul(-0.72).add(1))) as unknown as F;
  }
  const one = (v: unknown) => v as F;
  const edge = one(stored.sub(mat).add(lazy)), known = edge.greaterThan(0.01), inPool = edge.greaterThan(POOL - 0.01), open = edge.greaterThan(OPEN - 0.01).and(inPool.not()), sheltered = known.and(open.not()).and(inPool.not());
  /** Metres below the eave, the wall top or the inPool's water level. */
  const below = one(edge.sub(inPool.select(float(POOL), open.select(float(OPEN), float(SHELTERED)))).div(SPAN).clamp(0, 1).mul(REACH));
  // stains follow the place, so that no two copies of a villa wear alike: along the wall and up it, or across the ground plan
  const at = (moving ? positionGeometry : w) as unknown as V3, face = (moving ? normalGeometry : normalWorldGeometry) as unknown as V3;
  const upward = one(face.y), wallish = one(smoothstep(0.8, 0.5, upward.abs())), across2 = one(at.x.mul(face.z).sub(at.z.mul(face.x)));
  const where = upward.abs().lessThan(0.7).select(vec2(across2, at.y), at.xz) as unknown as V2;
  const stain = noiseAt(where, 1 / 4.7, 0.11), wide = detail > 0 ? noiseAt(where, 1 / 19, 0.53) : broad;
  const floorY = one(!moving && groundHeight.at ? groundHeight.at(w.xz as unknown as V2) : float(1)), overSea = floorY.lessThan(-0.08);
  const high = one(moving ? float(9) : w.y.sub(floorY.max(0))), onLand = one(overSea.select(float(0), float(1)).mul(smoothstep(-0.6, -0.2, high)));
  const sunward = one(face.dot(vec3(...new THREE.Vector3(...TIMES.noon.sun).normalize().toArray())).mul(0.5).add(0.5));
  const takes = (rows: number[][]) => table(rows).element(mat.toInt()).mul(outdoors) as unknown as Node<'vec4'>, takesA = takes(TAKES_A), takesB = takes(TAKES_B), takesC = takes(TAKES_C);
  const exposed = one(sheltered.select(smoothstep(0.3, 2.8, below).mul(0.7).add(0.1), float(1)).mul(sunward.max(upward).mul(0.7).add(0.3)).mul(one(wide.r).mul(1.1).add(0.45)).clamp(0, 1));
  const drip = one(known.and(inPool.not()).select(below.div(-0.85).exp(), float(0)).mul(wallish));
  const streak = one(smoothstep(0.48, 0.85, stain.b)), underEave = one(sheltered.select(smoothstep(0.55, 0.05, below), float(0)).mul(wallish).mul(one(stain.g).add(0.4)));
  const damp = one(smoothstep(one(stain.r).mul(0.55).add(0.12), 0.0, high).mul(onLand).mul(wallish.mul(0.8).add(0.2)));
  const y = one(w.y), sea = one(overSea.select(float(1), float(0)).mul(moving ? 0 : 1));
  const soaked = one(smoothstep(one(stain.r).mul(0.4).add(0.75), 0.3, y).mul(sea));
  const slime = one(smoothstep(one(stain.r).mul(0.3).add(0.5), 0.12, y).mul(sea).mul(one(wide.g).mul(0.6).add(0.55)));
  const speck = detail > 0 ? noiseAt(where, 1 / 0.61, 0.7) : fine;
  const shells = one(smoothstep(-0.3, -0.02, y).mul(smoothstep(one(stain.r).mul(0.2).add(0.3), 0.12, y)).mul(smoothstep(0.56, 0.66, one(speck.g).mul(0.7).add(one(stain.g).mul(0.3)))).mul(sea));
  const lookUp = one(smoothstep(0.25, 0.6, upward));
  const lichen = one(smoothstep(0.6, 0.68, one(stain.r).mul(0.55).add(one(wide.g).mul(0.45))).mul(lookUp).mul(takesB.x));
  const moss = one(smoothstep(0.64, 0.76, one(wide.r).mul(0.6).add(one(stain.g).mul(0.4))).mul(lookUp).mul(sunward.oneMinus().add(0.45)).mul(takesB.x));
  const worn = Fn(() => {
    const c = tint.mul(shade).mul(each).toVar(), rough = float(0).toVar();
    const light = c.dot(vec3(0.3, 0.55, 0.15));
    c.mulAssign(one(wide.r).sub(0.5).mul(takesC.w).add(1));
    // sun and salt take the colour out of whatever they reach; what an eave covers keeps it and gathers dirt instead
    const bleach = exposed.mul(takesA.x).mul(upward.greaterThan(0.7).select(float(1.25), float(1)));
    c.assign(mix(c, vec3(1.2, 1.17, 1.1).mul(light).add(0.035), bleach.clamp(0, 0.8)));
    c.mulAssign(underEave.mul(takesA.y.greaterThan(0.01).select(float(-0.2), float(0))).add(1));
    c.mulAssign(mix(vec3(1), vec3(0.6, 0.56, 0.49), drip.mul(streak).mul(takesA.y).mul(1.5).clamp(0, 0.7)));
    c.mulAssign(damp.mul(takesA.z).mul(-0.75).add(1));
    c.assign(mix(c, color(0x46532a).mul(light.add(0.35)), damp.mul(takesA.w).mul(sunward.oneMinus().add(0.3)).mul(one(stain.g).mul(1.6)).clamp(0, 0.7)));
    c.assign(mix(c, color(0xd9cfba), smoothstep(0.16, 0.01, high).mul(onLand).mul(takesC.z).mul(one(stain.g).mul(0.7).add(0.3))));
    c.assign(mix(c, mix(color(0xa3a98a), color(0xaaa272), smoothstep(0.45, 0.65, stain.g)), lichen.mul(0.45)));
    c.assign(mix(c, color(0x36421f), moss.mul(0.5).clamp(0, 0.6)));
    c.assign(mix(c, color(0x6e3615), smoothstep(0.6, 0.78, one(stain.g).mul(0.6).add(one(fine.g).mul(0.4))).mul(takesB.y).mul(exposed.add(0.4))));
    if (detail > 0) {
      // a fixing here and there bleeds rust down the wall; a pattern this fine is faded by the size of a pixel
      const cell = across2.div(0.9).add(4096), column = cell.floor(), row = at.y.div(1.3).add(hash(column).mul(7)).add(64), level = row.floor();
      const seed = column.mul(37).add(level.mul(1013)), du = cell.fract().sub(hash(seed.add(5)).mul(0.6).add(0.2)).mul(0.9), dv = hash(seed.add(9)).mul(0.4).add(0.55).sub(row.fract()).mul(1.3);
      const run = smoothstep(dv.mul(0.03).add(0.012), 0.003, du.add(one(fine.r).sub(0.5).mul(0.012)).abs()).mul(smoothstep(-0.005, 0.01, dv)).mul(smoothstep(hash(seed.add(2)).mul(0.3).add(0.14), 0, dv));
      const head = smoothstep(0.013, 0.007, vec2(du, dv).length());
      const seen = smoothstep(0.02, 0.005, across2.fwidth().max(at.y.fwidth())).mul(hash(seed.add(3)).greaterThan(0.6).select(float(1), float(0))).mul(wallish).mul(takesB.z);
      c.assign(mix(c, color(0x6b3414).mul(light.add(0.45)), run.mul(0.55).add(head.mul(0.8)).mul(seen).clamp(0, 0.85)));
      // paint and render flake off low down, where carts and feet reach, and show the coat below
      // a well-kept wall: a few small flakes at the foot of the wall and just below its top edge, hardly darker than the coat
      const reach = smoothstep(0.55, 0.05, high).mul(onLand).max(known.select(smoothstep(0.22, 0.02, below), float(0)).mul(wallish));
      const chip = smoothstep(0.745, 0.765, one(speck.g).mul(0.7).add(one(stain.g).mul(0.3))).mul(smoothstep(0.58, 0.7, one(wide.g))).mul(reach).mul(takesB.w);
      c.assign(mix(c, c.mul(0.84).add(vec3(light).mul(0.06)), chip.mul(0.6)));
    }
    // posts and rocks in the sea: soaked wood, a green band between the tides, barnacles just above it
    c.mulAssign(soaked.mul(takesC.x).mul(-0.42).add(1));
    // the dark green film belongs to the band between the tides; further down the wood keeps its brown under patches of pale grey-green turf
    c.assign(mix(c, color(0x3c4720).mul(light.mul(0.6).add(0.5)), slime.mul(takesC.x).mul(room ? 0.35 : 0.9).mul(smoothstep(-0.7, -0.12, y).mul(0.72).add(0.28)).clamp(0, 0.85)));
    c.assign(mix(c, color(0x7d8160).mul(light.mul(0.5).add(0.6)), smoothstep(-0.1, -0.6, y).mul(sea).mul(smoothstep(0.35, 0.65, one(wide.g).mul(0.6).add(one(stain.g).mul(0.4)))).mul(takesC.x).mul(0.55)));
    if (room) {
      // log piles seen through a glass floor: bands of ochre and rust in the splash zone, pale grey wood above it
      const pile = is('wood').select(wallish.mul(sea), float(0)), wavy = y.add(one(stain.r).sub(0.5).mul(0.5)), band = one(noiseAt(vec2(y.mul(1.9), across2.mul(0.25)) as unknown as V2, 1, 0.37).r);
      const splash = smoothstep(-0.5, 0.05, wavy).mul(smoothstep(1.25, 0.75, wavy)).mul(pile);
      c.assign(mix(c, color(0x8d7c66), smoothstep(0.6, 1, wavy).mul(smoothstep(1.32, 1.2, y)).mul(pile).mul(0.55)));
      c.assign(mix(c, mix(color(0x6a4020), color(0x9a7030), smoothstep(0.4, 0.6, band)), splash.mul(smoothstep(0.3, 0.5, one(speck.r).mul(0.5).add(band.mul(0.5)))).mul(0.65)));
    }
    c.assign(mix(c, color(0xa9a391), shells.mul(takesC.x).mul(0.7)));
    If(is('turf'), () => {
      // A pitch that is played on: the rolls it was laid in (4 m wide, along the pitch) differ a little in tone, the pile is
      // trodden flat and pale in front of the goals, around the centre spot and along the paths between them, and sand
      // drifts in from the edges. `p` is the model's own position, so the wear sits where the game is played.
      const lane = p.x.div(4).add(0.5), roll = hash(lane.floor().add(700)).sub(0.5).mul(0.09), join = smoothstep(0.035, 0.0, lane.fract().sub(0.5).abs().oneMinus().sub(0.5).abs()).mul(smoothstep(40, 10, positionView.z.negate()));
      const az = p.z.abs(), mouth = p.x.mul(p.x).div(9).add(az.sub(15.6).mul(az.sub(15.6)).div(5)).negate().exp(), middle = p.x.mul(p.x).add(p.z.mul(p.z)).div(14).negate().exp(), run = p.x.mul(p.x).div(7).negate().exp().mul(0.45);
      const used = mouth.add(middle.mul(0.7)).add(run).mul(one(stain.r).mul(0.9).add(0.45)).add(one(wide.g).sub(0.5).mul(0.5));
      const wear = smoothstep(0.22, 0.85, used), rim = smoothstep(9.2, 10.4, p.x.abs()).max(smoothstep(16.6, 17.9, az)).mul(one(stain.g).mul(0.8).add(0.3)).clamp(0, 1);
      c.mulAssign(roll.add(1).sub(join.mul(0.1)));
      c.assign(mix(c, mix(c, vec3(light), 0.35).mul(vec3(1.24, 1.2, 1.0)), wear.mul(0.8)));
      c.assign(mix(c, color(0xcfc4a6), rim.mul(0.45)));
    });
    // inPool walls: a chalky line at the water level and runs below the overflow
    const lime = smoothstep(one(stain.r).mul(0.16).add(0.06), 0.01, below).mul(0.4).add(smoothstep(0.62, 0.9, stain.b).mul(below.div(-0.45).exp()).mul(0.3)).mul(inPool.select(float(1), float(0))).mul(takesC.y);
    c.assign(mix(c, color(0xe6e3d8), lime.clamp(0, 0.7)));
    // glass only carries a faint film of salt
    const film = smoothstep(0.5, 0.85, one(stain.r).mul(0.7).add(one(stain.b).mul(0.3))).mul(is('glass').select(float(1), float(0))).mul(outdoors);
    c.addAssign(film.mul(0.03));
    rough.assign(bleach.mul(0.15).add(lichen.mul(0.1)).add(film.mul(0.1)).sub(soaked.mul(takesC.x).mul(0.4)).add(takesB.y.mul(0.2)));
    return vec4(c, rough);
  })().toVar('worn');
  // posts, steps and rocks under water carry the same net of focused sunlight as the sea bed (water/caustics.ts)
  const caustics = Fn(() => (seaHooks.caustics ? seaHooks.caustics(w, w.sub(cameraPosition).length()) : vec3(1)))();
  m.colorNode = (detail < 0 ? tint.mul(shade).mul(each) : worn.rgb).mul(caustics);
  m.roughnessNode = detail < 0 ? surface.y : surface.y.add(worn.a).clamp(0.05, 1);
  m.metalnessNode = is('metal').select(float(0.6), float(0));
  // glass and pools mirror the sky; everything else skips this
  const view = w.sub(cameraPosition).normalize();
  const fresnel = float(1).sub(view.negate().dot(n).clamp(0, 1)).pow(5).mul(0.94).add(0.06);
  const mirror = reflect(view, n), up = vec3(mirror.x, mirror.y.abs(), mirror.z).normalize() as unknown as V3;
  const glow = is('lamp').select(tint.mul(day.lampGlow), is('sign').select(tint.mul(day.lamps).mul(0.22), vec3(0)));
  // posts under water are lit by the blue light that the water scatters from all sides
  const scattered = Fn(() => (seaHooks.ambient ? (m.colorNode as unknown as V3).mul(seaHooks.ambient(w)) : vec3(0)))();
  // By night the rooms behind closed panes are lit: the drawn curtain glows, with its folds, in two houses out of three.
  // Houses that stand alone are always lit.
  const folds = across.x.mul(31).sin().mul(0.1).add(across.x.mul(7.3).add(1).sin().mul(0.07)).add(0.83), home = hash(instanceIndex.add(19)).greaterThan(0.34).or(instanceIndex.equal(0));
  const windows = moving ? vec3(0) : is('glass').and(a.y.lessThan(0.3)).and(home).select(day.windows.mul(folds).mul(hash(instanceIndex.add(43)).mul(0.5).add(0.6)), vec3(0));
  m.emissiveNode = shiny.select(sky(up).mul(fresnel).mul(pool.select(float(0.5), float(0.8))), glow).add(scattered).add(windows);
  if (room && lit) {
    // Indoors: the light of the probes, and an image of the room in whatever is polished. In the order of MAT: x = mirrored
    // share seen straight on, y = blur, z = the most it mirrors at a grazing look. Cloth mirrors nothing; glazed ceramic has a
    // soft sheen in which nothing can be made out. `glass` in the fixed model is a mirror or a screen.
    const polish = array(([[0.03, 0.45, 0.3], [0, 1, 0], [0, 1, 0], [0.05, 0, 0.6], [0.4, 0.4, 0.6], [0, 1, 0], [0.03, 0, 0.9], [0.01, 0.8, 0.06], [0, 1, 0], [0.02, 0.7, 0.12], [0, 1, 0], [0.045, 0.06, 0.45], [0.004, 0.9, 0.03], [0.03, 0.4, 0.2], [0.02, 1, 0.07], [0.03, 0.3, 0.3], [0, 1, 0]] as [number, number, number][]).map((v) => vec3(...v))).element(mat.toInt()) as unknown as V3;
    // a pale pane is a looking glass, a dark one a screen. Laid boards are varnished, the wood of furniture and doors is satin.
    const silver = is('glass').and(tint.r.greaterThan(0.3)), satin = is('wood').and(flat.not()), base = silver.select(float(0.86), satin.select(float(0.012), polish.x)), most = silver.select(float(1), satin.select(float(0.07), polish.z)), blur = satin.select(float(0.8), polish.y);
    const rise = float(1).sub(view.negate().dot(n).clamp(0, 1)).pow(5);
    const even = normalWorldGeometry.add(push.mul(0.03)).normalize() as unknown as V3; // polish evens out the bumps
    const image = room.mirror(even, view as unknown as V3, blur as unknown as F), share = polish.x.greaterThan(0.001).select(mix(base, most, rise), float(0)).mul(image.w);
    // wicker of the furniture outside: flat canes of 1.6 cm over and under each other, with dark gaps between them
    const cane = uv.div(0.016), k = cane.floor(), over = k.x.add(k.y).mod(2).lessThan(1), q = cane.fract().sub(0.5).abs(), along = over.select(q.x, q.y), across3 = over.select(q.y, q.x);
    const woven = smoothstep(0.5, 0.36, across3).mul(0.62).add(0.2).add(along.mul(2).pow(2).oneMinus().mul(0.38)).add(hash(over.select(k.y, k.x.add(700))).sub(0.5).mul(0.3));
    const wicker = is('weave').select(mix(float(1), mix(float(0.88), woven, smoothstep(0.009, 0.003, uv.x.fwidth().max(uv.y.fwidth()))), outdoors), float(1));
    m.colorNode = (detail < 0 ? tint.mul(shade).mul(each) : worn.rgb).mul(wicker).mul(silver.select(float(0.1), float(1)));
    m.lightMapNode = lit.rgb;
    m.emissiveNode = is('lamp').select(room.lamp(tint as unknown as V3), image.rgb.mul(share).mul(is('metal').select(tint, vec3(1))).add(shiny.select(sky(up).mul(fresnel).mul(0.8), vec3(0)).mul(outdoors)));
  }
  return m;
}
