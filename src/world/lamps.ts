/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { MAT } from '../assets/kit';
import type { Asset, Placed } from './assets';
import { MIRRORED } from './chunks';
import { day, kelvin } from './daylight';
import type { Heightfield } from './heightfield';
import type { CollisionWorld } from './physics';
import type { Tier } from './settings';

type N = any;
const { Break, Fn, If, Loop, cameraPosition, float, instanceIndex, int, mix, normalWorld, positionWorld, smoothstep, storage, uv, vec2, vec3, vec4 } = TSL as N;

/** A glowing part of a model: where it is, how large, and its colour. */
export interface Emitter { at: THREE.Vector3; size: number; area: number; color: THREE.Color }
/** A light that the shaders know: `power` is the light it throws on a surface one metre away that faces it. */
export interface Lamp {
  at: THREE.Vector3; color: THREE.Color; power: number; range: number; /** Height of the deck it stands on, which shades what is below; -999 on the ground. */ deck: number;
  /** 0 or left out: an ordinary lamp, which lights what is below and beside it and little of what is above. 1: a spot in the ground that shines upwards. 2: light to all sides, and nothing stands in its way. 3: a floodlight that shines downwards only. */
  kind?: 0 | 1 | 2 | 3;
  /** How far the light gets in each of BINS directions before a wall stops it; filled in here. */
  ring?: Float32Array;
}

/** Side of a square of the light grid, and of a texel of the flat light map, in metres. */
const CELL = 8, TEXEL = 2;
/** Power of a lamp whose glowing part measures 0.1 m2, and how soft the light is right at the lamp (metres squared). */
const BASE = 9, SOFT = 0.3;
/** Directions around a lamp in which the way of its light is measured, and vec4s per lamp in the buffer. */
const BINS = 16, STRIDE = 3;
/** A lamp of kind 0 throws this share of its light at what lies straight above it. */
const UP = 0.16;
/** Light on a surface that is turned away is not quite zero: lampshades are wide and their light is thrown back by all around. */
const WRAP = 0.3;
/** Many lamps add up to at most this much light on a surface, in the units of the sun; below the knee nothing changes. */
const KNEE = 1.0, MOST = 2.3;
/** Half the width of the deck that shades the water below a lamp. */
const DECK = 1.3;

/** The lamps of the resort: deep amber. Their own tint comes on top. */
export const WARM = kelvin(2550).lerp(new THREE.Color(1, 1, 1), 0.22);
const found = new WeakMap<THREE.BufferGeometry, Emitter[]>();
/** The glowing parts of a model: triangles of the class `lamp` that touch are one part; long strips are cut into pieces. */
export function emitters(g: THREE.BufferGeometry): Emitter[] {
  const known = found.get(g); if (known) return known;
  const P = g.getAttribute('position').array as Float32Array, M = g.getAttribute('mat').array as Float32Array, C = g.getAttribute('tint').array as Float32Array;
  const tris: number[] = []; for (let t = 0; t < M.length / 3; t++) if (Math.floor(M[t * 3] + 0.5) === MAT.lamp) tris.push(t);
  // join triangles whose corners fall into the same 4 cm cube
  const parent = tris.map((_, i) => i), find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; }, seen = new Map<string, number>();
  tris.forEach((t, i) => { for (let k = 0; k < 3; k++) { const o = t * 9 + k * 3, key = `${Math.round(P[o] / 0.04)},${Math.round(P[o + 1] / 0.04)},${Math.round(P[o + 2] / 0.04)}`, j = seen.get(key); if (j === undefined) seen.set(key, i); else parent[find(i)] = find(j); } });
  const groups = new Map<number, number[]>(); tris.forEach((t, i) => { const r = find(i), l = groups.get(r); if (l) l.push(t); else groups.set(r, [t]); });
  const out: Emitter[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), mid = new THREE.Vector3();
  for (const list of groups.values()) {
    const box = new THREE.Box3(); for (const t of list) for (let k = 0; k < 3; k++) box.expandByPoint(a.fromArray(P, t * 9 + k * 3));
    const size = box.getSize(new THREE.Vector3()), axis = size.x > size.y ? (size.x > size.z ? 'x' : 'z') : size.y > size.z ? 'y' : 'z', pieces = Math.max(1, Math.round(size[axis] / 2.4));
    const parts = Array.from({ length: pieces }, () => ({ at: new THREE.Vector3(), area: 0, color: new THREE.Color(0, 0, 0), box: new THREE.Box3() }));
    for (const t of list) {
      a.fromArray(P, t * 9); b.fromArray(P, t * 9 + 3); c.fromArray(P, t * 9 + 6); mid.copy(a).add(b).add(c).divideScalar(3);
      const area = b.sub(a).cross(c.sub(a)).length() / 2, p = parts[Math.min(pieces - 1, Math.floor(((mid[axis] - box.min[axis]) / Math.max(1e-6, size[axis])) * pieces))];
      p.at.addScaledVector(mid, area); p.area += area; p.color.r += C[t * 9] * area; p.color.g += C[t * 9 + 1] * area; p.color.b += C[t * 9 + 2] * area; p.box.expandByPoint(mid);
    }
    // both faces of a shade are modelled, and half of a lantern is hidden by its frame
    for (const p of parts) if (p.area > 1e-5) out.push({ at: p.at.divideScalar(p.area), area: p.area * 0.5, size: Math.max(0.08, p.box.getSize(mid).length()), color: p.color.multiplyScalar(1 / p.area) });
  }
  found.set(g, out); return out;
}

/** Directions as places on the rim of a diamond, 0..BINS: no angle has to be computed. */
const bin = (x: number, z: number) => { const t = x / Math.max(1e-6, Math.abs(x) + Math.abs(z)); return ((z >= 0 ? 1 - t : 3 + t) * BINS) / 4; };
const way = (i: number): [number, number] => { const a = ((i + 0.5) * 4) / BINS, t = a < 2 ? 1 - a : a - 3, z = (1 - Math.abs(t)) * (a < 2 ? 1 : -1), n = Math.hypot(t, z); return [t / n, z / n]; };
/** How strong the glow around a glowing part is. */
const shine = (area: number) => Math.min(1.5, Math.sqrt(area / 0.05));
const luma = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
// a glowing panel, such as the front of a counter, is large and dim: it lights little
const powerOf = (area: number) => (area > 0.4 ? BASE * 0.45 : BASE * Math.min(2.5, Math.max(0.5, Math.sqrt(area / 0.1))));
const rangeOf = (power: number) => Math.min(15, Math.max(5, 3.4 * Math.sqrt(power)));

/**
 * All lamps of the island as one light. Nothing of it moves, and the island is flat, so which lamps reach a place depends
 * on its x and z alone: a grid of 8 m squares lists them once, while loading, and a pixel loops over the list of its
 * square. No frame pays for sorting or culling lights, and the mirror image in the sea reads the same lists.
 * The lists and the lamps lie in storage buffers, which do not count against the sixteen textures a material may bind.
 *
 * `tier.lampLoop` = 0 (low) reads a flat map of the light on the ground instead: one lookup, no loop.
 */
export class LampField {
  readonly lamps: Lamp[] = []; readonly glows: Emitter[] = [];
  readonly light: THREE.Light;
  readonly sprites: THREE.Mesh | null = null;
  /** What building it took, for the report. */
  readonly info = { emitters: 0, lamps: 0, cells: 0, fullest: 0, merged: 0, ms: 0, sightMs: 0, mapMs: 0, bytes: 0 };
  private x0 = 0; private z0 = 0; private nx = 1; private nz = 1; private cap: number;
  private nodes: { lamps?: N; cells?: N; map?: N; rings?: N } = {}; private tint: Float32Array | null = null; private buffers: { lamps?: THREE.StorageBufferAttribute; map?: THREE.StorageBufferAttribute; tint?: THREE.StorageBufferAttribute } = {};
  private rings!: Float32Array;
  private cells!: Uint32Array; private data!: Float32Array; private map!: Float32Array; private mx = 1; private mz = 1;

  constructor(placed: Placed[], assets: Map<string, Asset>, private field: Heightfield, private physics: CollisionWorld, tier: Tier, extra: Lamp[] = [], glows: Emitter[] = []) {
    const t0 = performance.now(), p = new THREE.Vector3(), scale = new THREE.Vector3();
    this.cap = tier.lampLoop || 12;
    for (const e of placed) {
      // a house that can be entered is lit inside by its own probes; outside it carries the lamps of its closed twin
      const asset = e.asset.room ? assets.get(e.asset.name.replace(/_open$/, '')) ?? e.asset : e.asset, s = scale.setFromMatrixScale(e.matrix), k = Math.cbrt(s.x * s.y * s.z);
      for (const m of emitters(asset.levels[0])) {
        const at = p.copy(m.at).applyMatrix4(e.matrix).clone(), color = m.color.clone(), top = Math.max(color.r, color.g, color.b, 1e-3);
        this.glows.push({ at, size: m.size * k, area: m.area * k * k, color });
        // the light a shade throws is paler than the shade looks
        const thrown = color.clone().multiplyScalar(1 / top).lerp(new THREE.Color(1, 1, 1), 0.2).multiply(WARM), power = powerOf(m.area * k * k);
        this.lamps.push({ at: at.clone(), color: thrown, power, range: rangeOf(power), deck: -999 });
      }
    }
    this.info.emitters = this.lamps.length + extra.length;
    this.merge(1.1);
    // Where many lamps hang together, as over a buffet, each is a small one: the place is lit in pools, not evenly.
    { const near = this.lamps.map((l) => this.lamps.reduce((n, o) => n + (o.at.distanceToSquared(l.at) < 30 ? 1 : 0), 0)); this.lamps.forEach((l, i) => { if (near[i] > 2) { l.power *= (2 / near[i]) ** 1.15; l.range = rangeOf(l.power); } }); }
    this.lamps.push(...extra); this.glows.push(...glows);
    for (const l of this.lamps) {
      // only over the sea: the lowest floor below the lamp that still stands clear of the water is the deck, not a table on it
      if (l.deck > -900 || field.at(l.at.x, l.at.z) > -0.05) continue;
      for (let y = l.at.y + 0.05, k = 0; k < 4; k++) { const floor = physics.floor(l.at.x, l.at.z, y); if (!(floor > 0.6) || floor > y) break; l.deck = floor; y = floor - 0.15; }
    }
    this.grid(); this.sight(); this.pack();
    this.info.lamps = this.lamps.length; this.info.ms = performance.now() - t0;
    const t1 = performance.now(); this.bakeMap(); this.info.mapMs = performance.now() - t1;
    this.info.bytes = this.cells.byteLength + this.data.byteLength + this.map.byteLength + this.rings.byteLength;
    this.light = new FieldLight(this, !tier.lampLoop);
    this.sprites = this.buildGlows();
  }

  /** Joins lamps that stand closer than `reach` to each other: a row of bulbs lights like one lamp in its middle. */
  private merge(reach: number) {
    const cells = new Map<string, Lamp[]>(), out: Lamp[] = [];
    for (const l of this.lamps) {
      const cx = Math.floor(l.at.x / reach), cy = Math.floor(l.at.y / reach), cz = Math.floor(l.at.z / reach); let into: Lamp | undefined;
      for (let i = -1; i <= 1 && !into; i++) for (let j = -1; j <= 1 && !into; j++) for (let k = -1; k <= 1 && !into; k++) into = cells.get(`${cx + i},${cy + j},${cz + k}`)?.find((o) => o.at.distanceTo(l.at) < reach);
      if (into) { this.join(into, l); this.info.merged++; continue; }
      const key = `${cx},${cy},${cz}`, list = cells.get(key); if (list) list.push(l); else cells.set(key, [l]); out.push(l);
    }
    this.lamps.length = 0; this.lamps.push(...out);
  }
  private join(a: Lamp, b: Lamp) {
    const w = b.power / (a.power + b.power); if ((b.kind ?? 0) !== (a.kind ?? 0) && w > 0.5) a.kind = b.kind;
    a.at.lerp(b.at, w); a.color.lerp(b.color, w); a.power += b.power; a.range = rangeOf(a.power); a.deck = Math.max(a.deck, b.deck);
  }

  /** Lists the lamps that reach each square. Where a square would hold more than `cap`, the two nearest of them are joined. */
  private grid() {
    const { cap } = this;
    for (let round = 0; round < 4000; round++) {
      const box = new THREE.Box2(); for (const l of this.lamps) { box.expandByPoint(new THREE.Vector2(l.at.x - l.range, l.at.z - l.range)); box.expandByPoint(new THREE.Vector2(l.at.x + l.range, l.at.z + l.range)); }
      if (box.isEmpty()) box.set(new THREE.Vector2(0, 0), new THREE.Vector2(CELL, CELL));
      this.x0 = Math.floor(box.min.x / CELL) * CELL; this.z0 = Math.floor(box.min.y / CELL) * CELL; this.nx = Math.ceil((box.max.x - this.x0) / CELL); this.nz = Math.ceil((box.max.y - this.z0) / CELL);
      const lists: number[][] = Array.from({ length: this.nx * this.nz }, () => []);
      this.lamps.forEach((l, i) => {
        const i0 = Math.floor((l.at.x - l.range - this.x0) / CELL), i1 = Math.floor((l.at.x + l.range - this.x0) / CELL), j0 = Math.floor((l.at.z - l.range - this.z0) / CELL), j1 = Math.floor((l.at.z + l.range - this.z0) / CELL);
        for (let j = Math.max(0, j0); j <= Math.min(this.nz - 1, j1); j++) for (let c = Math.max(0, i0); c <= Math.min(this.nx - 1, i1); c++) {
          // the square against the circle that the lamp reaches
          const qx = Math.max(this.x0 + c * CELL, Math.min(l.at.x, this.x0 + (c + 1) * CELL)), qz = Math.max(this.z0 + j * CELL, Math.min(l.at.z, this.z0 + (j + 1) * CELL));
          if ((qx - l.at.x) ** 2 + (qz - l.at.z) ** 2 < l.range * l.range) lists[j * this.nx + c].push(i);
        }
      });
      const over = lists.filter((l) => l.length > cap);
      if (!over.length) {
        this.cells = new Uint32Array(this.nx * this.nz * cap); lists.forEach((l, c) => l.forEach((i, k) => { this.cells[c * cap + k] = i + 1; }));
        this.info.cells = lists.length; this.info.fullest = Math.max(0, ...lists.map((l) => l.length));
        return;
      }
      // in every square that is too full, the pair that is closest together becomes one lamp
      const gone = new Set<number>();
      for (const list of over) {
        let best = Infinity, a = -1, b = -1;
        // lamps of different kinds stay apart as long as others can be joined
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const la = this.lamps[list[i]], lb = this.lamps[list[j]], d = la.at.distanceToSquared(lb.at) + ((la.kind ?? 0) !== (lb.kind ?? 0) ? 400 : 0); if (d < best) { best = d; a = list[i]; b = list[j]; } }
        if (a < 0 || gone.has(a) || gone.has(b)) continue;
        this.join(this.lamps[a], this.lamps[b]); gone.add(b); this.info.merged++;
      }
      const kept = this.lamps.filter((_, i) => !gone.has(i)); this.lamps.length = 0; this.lamps.push(...kept);
    }
    throw new Error('the light grid did not settle');
  }

  /**
   * How far the light of each lamp gets: sixteen rays around it, down towards the height of a table, stop at the first wall.
   * A pixel looks up the two directions next to its own. This is no shadow of chairs and posts, only what keeps a lamp
   * from lighting the room or the terrace behind a wall.
   */
  private sight() {
    const t0 = performance.now(), a = new THREE.Vector3(), b = new THREE.Vector3(), far = new Float32Array(BINS);
    for (const l of this.lamps) {
      const ring = (l.ring = new Float32Array(BINS).fill(l.range)); if (l.kind) continue;
      const floor = l.deck > -900 ? l.deck : Math.max(this.physics.floor(l.at.x, l.at.z, l.at.y), this.field.at(l.at.x, l.at.z), 0), aim = Math.min(l.at.y, floor + 1) - l.at.y;
      const cast = (from: number) => { let close = 0; for (let i = 0; i < BINS; i++) { const [x, z] = way(i); a.set(l.at.x + x * from, l.at.y, l.at.z + z * from); b.set(l.at.x + x * l.range, l.at.y + aim, l.at.z + z * l.range); const span = a.distanceTo(b), hit = this.physics.reach(a, b); far[i] = hit < span ? from + (hit / span) * (l.range - from) : l.range; if (far[i] < 0.45) close++; } return close; };
      // a lantern stands in its own housing: then the rays start outside it
      if (cast(0) >= BINS - 3) cast(0.45);
      ring.set(far);
    }
    this.info.sightMs = performance.now() - t0;
  }

  private pack() {
    this.data = new Float32Array(Math.max(1, this.lamps.length) * STRIDE * 4); this.rings = new Float32Array(Math.max(1, this.lamps.length) * BINS);
    this.lamps.forEach((l, i) => { this.data.set([l.at.x, l.at.y, l.at.z, l.range, l.color.r * l.power, l.color.g * l.power, l.color.b * l.power, l.deck, l.kind ?? 0, 0, 0, 0], i * STRIDE * 4); this.rings.set(l.ring!, i * BINS); });
  }

  /** The light of one lamp on a surface at `p` that faces `n`, with the same formula as the shader. */
  private throwOn(l: Lamp, px: number, py: number, pz: number, ny: number) {
    const dx = l.at.x - px, dy = l.at.y - py, dz = l.at.z - pz, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= l.range * l.range) return 0;
    const d = Math.sqrt(d2), facing = Math.max(0, ((dy * ny) / Math.max(d, 1e-3) + WRAP) / (1 + WRAP)), q = d2 / (l.range * l.range), window = (1 - q * q) ** 2, up = -dy / Math.max(d, 1e-3);
    const shape = l.kind === 3 ? 1 - THREE.MathUtils.smoothstep(up, -0.3, 0.05) : l.kind === 2 ? 1 : l.kind === 1 ? THREE.MathUtils.smoothstep(up, 0.1, 0.8) : 1 - (1 - UP) * THREE.MathUtils.smoothstep(up, -0.1, 0.5);
    let open = 1;
    if (l.ring && !l.kind) { const h = Math.hypot(dx, dz), f = bin(-dx, -dz) - 0.5, i = Math.floor(f), k = f - i, see = (j: number) => 1 - THREE.MathUtils.smoothstep(h, l.ring![(j + BINS) % BINS] + 0.05, l.ring![(j + BINS) % BINS] + 0.6); open = see(i) * (1 - k) + see(i + 1) * k; }
    return (l.power * facing * window * shape * open) / (d2 + SOFT);
  }

  /** The flat map: light of all lamps on the ground, every two metres. rgb = light on a level surface, a = unused. */
  private bakeMap() {
    this.mx = Math.ceil((this.nx * CELL) / TEXEL) + 1; this.mz = Math.ceil((this.nz * CELL) / TEXEL) + 1;
    const m = (this.map ??= new Float32Array(this.mx * this.mz * 4)); m.fill(0);
    for (const l of this.lamps) { if (this.out?.(l.at.x, l.at.z)) continue;
      const i0 = Math.max(0, Math.floor((l.at.x - l.range - this.x0) / TEXEL)), i1 = Math.min(this.mx - 1, Math.ceil((l.at.x + l.range - this.x0) / TEXEL)), j0 = Math.max(0, Math.floor((l.at.z - l.range - this.z0) / TEXEL)), j1 = Math.min(this.mz - 1, Math.ceil((l.at.z + l.range - this.z0) / TEXEL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = this.x0 + i * TEXEL, z = this.z0 + j * TEXEL, y = l.deck > -900 ? l.deck : Math.max(0, this.field.at(x, z)), e = this.throwOn(l, x, y, z, 1); if (e <= 0) continue;
        const k = (j * this.mx + i) * 4; m[k] += l.color.r * e; m[k + 1] += l.color.g * e; m[k + 2] += l.color.b * e; m[k + 3] += e;
      }
    }
  }

  private out: ((x: number, z: number) => boolean) | null = null;
  /** Switches off the lamps that stand where `out` says, with their glow; null: all burn again. Some milliseconds, for a dark screen. */
  douse(out: ((x: number, z: number) => boolean) | null) {
    this.out = out; const { lamps, map, tint } = this.buffers;
    this.lamps.forEach((l, i) => { const on = out?.(l.at.x, l.at.z) ? 0 : l.power; this.data.set([l.color.r * on, l.color.g * on, l.color.b * on], i * STRIDE * 4 + 4); }); if (lamps) lamps.needsUpdate = true;
    if (map) { this.bakeMap(); map.needsUpdate = true; }
    if (tint) { this.glows.forEach((e, i) => { this.tint![i * 4 + 3] = out?.(e.at.x, e.at.z) ? 0 : shine(e.area); }); tint.needsUpdate = true; }
  }

  /** Light of the lamps on a level surface at a place, in the units of the sun, before the time of day scales it: for code that is not a shader. */
  at(x: number, y: number, z: number) {
    const c = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); if (c < 0 || j < 0 || c >= this.nx || j >= this.nz) return 0;
    let sum = 0; for (let k = 0; k < this.cap; k++) { const i = this.cells[(j * this.nx + c) * this.cap + k]; if (!i) break; const l = this.lamps[i - 1]; sum += this.throwOn(l, x, y, z, 1) * luma(l.color); }
    return sum;
  }

  /**
   * The light of all lamps on a surface, for shaders: vec3 in the units of the sun, already scaled by the time of day.
   * `flat` reads the map instead of the lamps.
   */
  irradiance(position: N, normal: N, flat = false): N {
    const { cap, nx, nz, x0, z0, mx, mz } = this;
    // one buffer each, shared by every material
    const lamps: N = (this.nodes.lamps ??= storage((this.buffers.lamps = new THREE.StorageBufferAttribute(this.data, 4)), 'vec4', this.data.length / 4).toReadOnly());
    const cells: N = flat ? null : (this.nodes.cells ??= storage(new THREE.StorageBufferAttribute(this.cells, 1), 'uint', this.cells.length).toReadOnly());
    const rings: N = flat ? null : (this.nodes.rings ??= storage(new THREE.StorageBufferAttribute(this.rings, 1), 'float', this.rings.length).toReadOnly());
    const map: N = flat ? (this.nodes.map ??= storage((this.buffers.map = new THREE.StorageBufferAttribute(this.map, 4)), 'vec4', this.map.length / 4).toReadOnly()) : null;
    return Fn(() => {
      const sum: N = vec3(0).toVar();
      If(day.lampLight.r.greaterThan(0), () => {
        if (flat) {
          const g: N = position.xz.sub(vec2(x0, z0)).div(TEXEL).toVar(), c: N = g.floor().toVar(), f: N = g.sub(c);
          If(c.x.greaterThanEqual(0).and(c.y.greaterThanEqual(0)).and(c.x.lessThan(mx - 1)).and(c.y.lessThan(mz - 1)), () => {
            const k: N = int(c.y).mul(mx).add(int(c.x)).toVar(), top: N = map.element(k).mul(f.x.oneMinus()).add(map.element(k.add(1)).mul(f.x)), bottom: N = map.element(k.add(mx)).mul(f.x.oneMinus()).add(map.element(k.add(mx + 1)).mul(f.x));
            // walls and whatever hangs over the ground get a share of what the ground gets
            // and roofs, high above the lamps, next to nothing
            sum.assign(top.mul(f.y.oneMinus()).add(bottom.mul(f.y)).rgb.mul(normal.y.mul(0.5).add(0.5).mul(0.75).add(0.25)).mul(smoothstep(6.5, 3.2, position.y).mul(0.92).add(0.08)));
          });
        } else {
          const g: N = position.xz.sub(vec2(x0, z0)).div(CELL).floor().toVar();
          If(g.x.greaterThanEqual(0).and(g.y.greaterThanEqual(0)).and(g.x.lessThan(nx)).and(g.y.lessThan(nz)), () => {
            const first: N = int(g.y).mul(nx).add(int(g.x)).mul(cap).toVar();
            Loop({ start: int(0), end: int(cap), name: 'lampSlot' }, ({ lampSlot }: N) => {
              const id: N = cells.element(first.add(lampSlot)).toVar();
              If(id.equal(0), () => { Break(); });
              const k: N = int(id).sub(1).mul(STRIDE).toVar(), a: N = lamps.element(k).toVar(), to: N = a.xyz.sub(position).toVar(), d2: N = to.dot(to).toVar(), r2: N = a.w.mul(a.w);
              If(d2.lessThan(r2), () => {
                const b: N = lamps.element(k.add(1)).toVar(), d: N = d2.sqrt().max(1e-3), facing: N = normal.dot(to).div(d).add(WRAP).div(1 + WRAP).max(0), q: N = d2.div(r2), window: N = q.mul(q).oneMinus();
                const kind: N = lamps.element(k.add(2)).x, up: N = to.y.negate().div(d), shape: N = kind.lessThan(0.5).select(smoothstep(-0.1, 0.5, up).mul(UP - 1).add(1), kind.lessThan(1.5).select(smoothstep(0.1, 0.8, up), kind.lessThan(2.5).select(float(1), smoothstep(0.05, -0.3, up)))).toVar();
                // a wall in the way: the two measured directions next to this one
                If(kind.lessThan(0.5), () => {
                  const away: N = to.xz.negate(), h: N = away.length(), t: N = away.x.div(away.x.abs().add(away.y.abs()).max(1e-6)), f: N = away.y.greaterThanEqual(0).select(t.oneMinus(), t.add(3)).mul(BINS / 4).sub(0.5).toVar(), i: N = f.floor().toVar();
                  const first: N = int(id).sub(1).mul(BINS), see = (j: N): N => { const far: N = rings.element(first.add(int(j.add(BINS)).mod(int(BINS)))); return smoothstep(far.add(0.05), far.add(0.6), h).oneMinus(); };
                  shape.mulAssign(mix(see(i), see(i.add(1)), f.sub(i)));
                });
                // a lamp on a deck: its light passes the edge of the deck, and what lies right below stays dark
                const below: N = b.w.sub(position.y), height: N = a.y.sub(b.w).max(0.05), crossing: N = to.xz.length().mul(height).div(height.add(below.max(0)));
                const open: N = below.greaterThan(0.3).select(smoothstep(DECK, DECK + 0.7, crossing), float(1));
                sum.addAssign(b.rgb.mul(facing.mul(window).mul(window).mul(open).mul(shape).div(d2.add(SOFT))));
              });
            });
          });
        }
        // many lamps together: the sum bends over towards a ceiling without changing its colour
        sum.mulAssign(day.lampLight);
        const l: N = sum.dot(vec3(0.2126, 0.7152, 0.0722)).max(1e-5), span = MOST - KNEE;
        sum.mulAssign(l.greaterThan(KNEE).select(float(KNEE).add(float(span).mul(l.sub(KNEE).div(-span).exp().oneMinus())).div(l), float(1)));
      });
      return sum;
    })();
  }

  /**
   * The lamps as the sea mirrors them: `bounce` is the line of sight thrown back by a ripple. Every ripple that happens to
   * face a lamp flashes, so that a lamp draws a broken streak towards the eye instead of a single point. vec3, to be added.
   */
  glitter(position: N, bounce: N): N {
    const { cap, nx, nz, x0, z0 } = this;
    const lamps: N = (this.nodes.lamps ??= storage((this.buffers.lamps = new THREE.StorageBufferAttribute(this.data, 4)), 'vec4', this.data.length / 4).toReadOnly());
    const cells: N = (this.nodes.cells ??= storage(new THREE.StorageBufferAttribute(this.cells, 1), 'uint', this.cells.length).toReadOnly());
    return Fn(() => {
      const sum: N = vec3(0).toVar();
      If(day.lampLight.r.greaterThan(0), () => {
        const g: N = position.xz.sub(vec2(x0, z0)).div(CELL).floor().toVar();
        If(g.x.greaterThanEqual(0).and(g.y.greaterThanEqual(0)).and(g.x.lessThan(nx)).and(g.y.lessThan(nz)), () => {
          const first: N = int(g.y).mul(nx).add(int(g.x)).mul(cap).toVar();
          Loop({ start: int(0), end: int(cap), name: 'glitterSlot' }, ({ glitterSlot }: N) => {
            const id: N = cells.element(first.add(glitterSlot)).toVar();
            If(id.equal(0), () => { Break(); });
            const k: N = int(id).sub(1).mul(STRIDE).toVar(), a: N = lamps.element(k).toVar(), to: N = a.xyz.sub(position).toVar(), d2: N = to.dot(to).toVar(), r2: N = a.w.mul(a.w);
            If(d2.lessThan(r2).and(lamps.element(k.add(2)).x.lessThan(0.5)), () => {
              // narrow across the line of sight and long along it, as the image of a lamp is drawn out on rough water
              const b: N = lamps.element(k.add(1)).toVar(), off: N = bounce.sub(to.div(d2.sqrt().max(1e-3))).toVar(), side: N = off.xz.dot(vec2(bounce.z.negate(), bounce.x).normalize()), rest: N = off.dot(off).sub(side.mul(side)).max(0);
              const s: N = side.mul(side).mul(-700).sub(rest.mul(14)).exp().mul(bounce.dot(to).greaterThan(0).select(1, 0)), q: N = d2.div(r2), window: N = q.mul(q).oneMinus();
              const below: N = b.w.sub(position.y), height: N = a.y.sub(b.w).max(0.05), crossing: N = to.xz.length().mul(height).div(height.add(below.max(0))), open: N = below.greaterThan(0.3).select(smoothstep(0.3, 0.9, crossing), float(1));
              sum.addAssign(b.rgb.mul(s.mul(0.22)).mul(window).mul(open));
            });
          });
        });
        sum.mulAssign(day.lampLight);
      });
      return sum;
    })();
  }

  /**
   * A soft glow around every glowing part, added to the picture: without it a lamp far away is a few sharp pixels. They are
   * also what the sea mirrors as trails of light. One draw call; hidden while the lamps are off.
   */
  private buildGlows() {
    const n = this.glows.length; if (!n) return null;
    const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', quad.getAttribute('position')); g.setAttribute('uv', quad.getAttribute('uv')); g.setIndex(quad.index); g.instanceCount = n;
    const place = new Float32Array(n * 4), tint = new Float32Array(n * 4);
    this.glows.forEach((e, i) => { place.set([e.at.x, e.at.y, e.at.z, Math.min(1.6, 0.35 + e.size * 1.5)], i * 4); const top = Math.max(e.color.r, e.color.g, e.color.b, 1e-3); tint.set([e.color.r / top, e.color.g / top, e.color.b / top, shine(e.area)], i * 4); }); this.tint = tint;
    const at: N = storage(new THREE.StorageBufferAttribute(place, 4), 'vec4', n).toReadOnly().element(instanceIndex), col: N = storage((this.buffers.tint = new THREE.StorageBufferAttribute(tint, 4)), 'vec4', n).toReadOnly().element(instanceIndex);
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); m.fog = false;
    const away: N = at.xyz.sub(cameraPosition).length();
    m.positionNode = at.xyz;
    // from far away a glow keeps a least size on the screen, so that a row of lamps stays a row of points
    m.scaleNode = at.w.max(away.mul(0.004));
    const r: N = uv().sub(0.5).length().mul(2), soft: N = r.oneMinus().max(0);
    m.colorNode = vec4(col.rgb.mul(day.lampGlow).mul(soft.mul(soft).mul(soft)).mul(col.a).mul(smoothstep(1.5, 9, away).mul(0.3).add(0.05)), 1);
    const s = new THREE.Sprite(m) as unknown as THREE.Mesh; (s as unknown as { count: number }).count = n; s.frustumCulled = false; s.renderOrder = 11; s.layers.set(MIRRORED);
    return s;
  }
}

/** The scene's handle on the field: three.js lights every lit material with the node registered for this class. */
class FieldLight extends THREE.Light {
  constructor(readonly field: LampField, readonly flat: boolean) { super(); (this as { type: string }).type = 'LampFieldLight'; }
}
class FieldLightNode extends THREE.LightingNode {
  static get type() { return 'LampFieldNode'; }
  readonly isAnalyticLightNode = true; // LightsNode finds the node of a light again through this
  constructor(readonly light: FieldLight) { super(); }
  setup(builder: N) {
    builder.context.irradiance.addAssign(this.light.field.irradiance(positionWorld, normalWorld, this.light.flat));
    return undefined as N;
  }
}
(FieldLight as unknown as { registerNode(n: unknown): void }).registerNode(FieldLightNode);
