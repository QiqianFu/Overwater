import { channel } from '../game/manta/channel';
import { bounds, inside, lerp, lineDistance, rectDistance, signedDistance, smooth, walkLine, type Rect } from './geo';
import type { Layout, P2 } from './layout';
import { makeNoise } from './noise';
import { finishSlope, profile, type Slope } from './reef/slope';

export const CELL = 2;

/** Ground height and reef cover on a grid. Rendering, collision, planting and water colour all read this one table. */
export interface Heightfield {
  x0: number; z0: number; nx: number; nz: number;
  height: Float32Array; reef: Float32Array;
  /** Distance to the shoreline, positive on land. */
  shore: Float32Array;
  /** Distance from the shoreline to the crest of the beach berm, 0 in the sea. */
  berm: Float32Array;
  /** The outer reef beyond the rim of the flat: rock, life, hollows and their lids (reef/slope.ts). */
  slope: Slope;
  /** Footprints of the land buildings, as levelled. */
  pads: Rect[];
  at(x: number, z: number): number;
  shoreAt(x: number, z: number): number;
}

const USED = /sunbed|parasol|hammock|kayak|table|chair|dining/;
/** Places where people stand and walk: beach furniture, doors of buildings and the landward ends of piers. x, z, radius. */
export function trodden(l: Layout, pads: Rect[]) {
  const out: [number, number, number][] = [];
  for (const p of l.props) if (USED.test(p.asset)) out.push([p.x, p.z, /parasol/.test(p.asset) ? 3 : 2.4]);
  for (const r of pads) {
    const s = Math.sin(r.angle), c = Math.cos(r.angle);
    out.push([r.x + s * (r.d / 2 + 1), r.z + c * (r.d / 2 + 1), 3.2], [r.x - s * (r.d / 2 + 0.8), r.z - c * (r.d / 2 + 0.8), 2.2]);
  }
  for (const p of l.piers) for (const e of [p.points[0], p.points[p.points.length - 1]]) if (inside(l.shoreline, e[0], e[1])) out.push([e[0], e[1], 3.6]);
  return out;
}

/** Polygon distance that is exact near the outline and interpolated from a coarse grid far away. */
function distanceGrid(poly: P2[], x0: number, z0: number, nx: number, nz: number, exact: number) {
  const K = 8, mx = Math.ceil(nx / K) + 2, mz = Math.ceil(nz / K) + 2, coarse = new Float32Array(mx * mz);
  for (let j = 0; j < mz; j++) for (let i = 0; i < mx; i++) coarse[j * mx + i] = signedDistance(poly, x0 + i * K * CELL, z0 + j * K * CELL);
  return (i: number, j: number) => {
    const a = i / K, b = j / K, u = Math.floor(a), v = Math.floor(b), p = v * mx + u;
    const d = lerp(lerp(coarse[p], coarse[p + 1], a - u), lerp(coarse[p + mx], coarse[p + mx + 1], a - u), b - v);
    return Math.abs(d) > exact + K * CELL * 1.5 ? d : signedDistance(poly, x0 + i * CELL, z0 + j * CELL);
  };
}

/** `pads` are the footprints of land buildings; the ground under them is levelled. */
export function buildHeightfield(l: Layout, pads: Rect[], shoreside: Rect[] = []): Heightfield {
  const b = bounds([...l.reefEdge, ...l.shoreline]), margin = 100;
  const x0 = Math.floor((b.x0 - margin) / 64) * 64, z0 = Math.floor((b.z0 - margin) / 64) * 64;
  const nx = Math.ceil((b.x1 + margin - x0) / 64) * (64 / CELL) + 1, nz = Math.ceil((b.z1 + margin - z0) / 64) * (64 / CELL) + 1;
  const height = new Float32Array(nx * nz), reef = new Float32Array(nx * nz), shore = new Float32Array(nx * nz), berm = new Float32Array(nx * nz);
  const beyond = new Float32Array(nx * nz).fill(-1e3), rock = new Float32Array(nx * nz), rich = new Float32Array(nx * nz);
  // where the sand is kept even: on paths, at the feet of piers and where furniture stands
  const even = new Float32Array(nx * nz), routes = [...l.paths, ...l.piers].map((p) => ({ p, b: bounds(p.points) }));
  for (const [px, pz, pr] of trodden(l, [])) {
    const R = pr + 2;
    for (let j = Math.max(0, Math.floor((pz - R - z0) / CELL)); j <= Math.min(nz - 1, (pz + R - z0) / CELL); j++)
      for (let i = Math.max(0, Math.floor((px - R - x0) / CELL)); i <= Math.min(nx - 1, (px + R - x0) / CELL); i++)
        even[j * nx + i] = Math.max(even[j * nx + i], 0.7 * smooth(R, pr * 0.4, Math.hypot(x0 + i * CELL - px, z0 + j * CELL - pz)));
  }
  const noise = makeNoise(9), lagoons = l.lagoon.map((g) => ({ ...g, b: bounds(g.points) }));
  const dShore = distanceGrid(l.shoreline, x0, z0, nx, nz, 40), dReef = distanceGrid(l.reefEdge, x0, z0, nx, nz, 90);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * CELL, z = z0 + j * CELL, k = j * nx + i;
    const n1 = noise(x / 45, z / 45) - 0.5, n2 = noise(x / 14 + 40, z / 14) - 0.5;
    const s = dShore(i, j), r = dReef(i, j) + 12 * n1 + 9 * n2; // the traced rim is smoother than a real one
    shore[k] = s;
    if (s >= 0) {
      // Beach profile: a foreshore that climbs to a berm at the high-water line, in places with a scarp cut by the last
      // spring tide, then a shallow runnel and the back beach with its low mounds and hollows.
      const crest = 4.6 + 3.2 * noise(x / 63 + 11, z / 63 + 5), tall = 0.13 + 0.2 * noise(x / 37 + 3, z / 37 + 9), cut = smooth(0.52, 0.7, noise(x / 51 + 70, z / 51 + 31));
      berm[k] = crest;
      const h = 1.4 * (1 - Math.exp(-s / 11)) * (1 + 0.16 * n1) + 0.08 * n2 * smooth(3, 12, s);
      let form = tall * (s < crest ? smooth(crest - 4.2, crest, s) : Math.exp(-(((s - crest) / 4.5) ** 2))) - 0.07 * Math.exp(-(((s - crest - 5.5) / 3) ** 2)) * smooth(2, 8, s);
      form += cut * (0.13 * smooth(crest - 2.6, crest - 0.6, s) * Math.exp(-Math.max(0, s - crest) / 6) - 0.05 * Math.exp(-(((s - crest + 3) / 1.6) ** 2)) * smooth(0, 2, s));
      let d = Infinity;
      for (const { p, b } of routes) {
        const m = p.width / 2 + 5;
        if (x < b.x0 - m || x > b.x1 + m || z < b.z0 - m || z > b.z1 + m) continue;
        d = Math.min(d, lineDistance(p.points, x, z) - p.width / 2);
      }
      // paths and the feet of piers cut through all of this: where a buggy drives the sand keeps its plain, even slope
      const route = smooth(4.5, 0.8, d);
      const mound = 0.2 * (noise(x / 11 + 5, z / 11 + 17) - 0.5) + 0.12 * (noise(x / 6.3 + 23, z / 6.3 + 2) - 0.5) + 0.16 * (noise(x / 19 + 9, z / 19 + 41) - 0.5);
      height[k] = h + (form + mound * smooth(crest + 0.5, crest + 6, s) * (1 - even[k])) * (1 - route);
      continue;
    }
    // the flat is shallowest along its outer rim
    let flat = 1.05 + 0.5 * n1 + 0.25 * n2 - 0.35 * smooth(45, 12, r) * smooth(-2, 10, r), cover = smooth(58, 6, r) * 0.78 + 0.012; // coral only in a band behind the rim: the lagoon is bare sand with a rare patch, as from the air
    flat = Math.max(0.5, flat);
    for (const g of lagoons) {
      if (x < g.b.x0 - 12 || x > g.b.x1 + 12 || z < g.b.z0 - 12 || z > g.b.z1 + 12) continue;
      const t = smooth(-10, 10, signedDistance(g.points, x, z));
      flat = lerp(flat, g.depth * (1 + 0.15 * n1), t); cover = lerp(cover, cover * 0.45, t);
    }
    height[k] = -flat * (1 - Math.exp((s * 0.125) / flat));
    // beyond the rim: crest, drop-off and sand slope
    beyond[k] = 6 - r;
    if (r < 6) { const o = profile(x, z, 6 - r, -height[k]); height[k] = -o.depth; rock[k] = o.rock; rich[k] = o.rich; }
    // only the broad cover is stored; the material breaks it up into coral heads
    const cut = channel(x, z, s);
    if (cut > 0) { height[k] = Math.min(height[k], -cut); cover *= smooth(3, 0, cut); }
    reef[k] = Math.max(0, Math.min(1, (cover + 0.5 * (noise(x / 37 + 7, z / 29) - 0.5) + 0.3 * (noise(x / 13, z / 11 + 60) - 0.5)) * smooth(-4, -22, s)));
  }
  const slope = finishSlope({ x0, z0, nx, nz, cell: CELL }, height, beyond, rock, rich);
  const field: Heightfield = {
    x0, z0, nx, nz, height, reef, shore, berm, pads, slope,
    at: (x, z) => sample(height, x, z), shoreAt: (x, z) => sample(shore, x, z),
  };
  function sample(v: Float32Array, x: number, z: number) {
    const a = Math.max(0, Math.min(nx - 1.001, (x - x0) / CELL)), c = Math.max(0, Math.min(nz - 1.001, (z - z0) / CELL));
    const i = Math.floor(a), j = Math.floor(c), k = j * nx + i;
    return lerp(lerp(v[k], v[k + 1], a - i), lerp(v[k + nx], v[k + nx + 1], a - i), c - j);
  }
  for (const p of pads) {
    const level = Math.max(1, field.at(p.x, p.z)), R = Math.hypot(p.w, p.d) / 2 + 7;
    for (let j = Math.max(0, Math.floor((p.z - R - z0) / CELL)); j <= Math.min(nz - 1, (p.z + R - z0) / CELL); j++)
      for (let i = Math.max(0, Math.floor((p.x - R - x0) / CELL)); i <= Math.min(nx - 1, (p.x + R - x0) / CELL); i++) {
        // level as far out as one cell's diagonal, so that no corner of the floor ends up under the sand
        const k = j * nx + i, t = smooth(6.5, 3, rectDistance(p, x0 + i * CELL, z0 + j * CELL));
        if (height[k] > 0.05) height[k] = lerp(height[k], level, t);
      }
  }
  // Where pads of different heights meet, the later one has pulled sand over the earlier floor: take it off again.
  for (const p of pads) {
    const level = Math.max(1, field.at(p.x, p.z)), R = Math.hypot(p.w, p.d) / 2 + 3;
    for (let j = Math.max(0, Math.floor((p.z - R - z0) / CELL)); j <= Math.min(nz - 1, (p.z + R - z0) / CELL); j++)
      for (let i = Math.max(0, Math.floor((p.x - R - x0) / CELL)); i <= Math.min(nx - 1, (p.x + R - x0) / CELL); i++) {
        const k = j * nx + i;
        if (height[k] > level && rectDistance(p, x0 + i * CELL, z0 + j * CELL) < 2.9) height[k] = level;
      }
  }
  // Beach furniture stands on a shelf that the staff have smoothed, also where the beach is steep.
  for (const p of l.props) {
    if (!USED.test(p.asset) || /parasol/.test(p.asset) || field.shoreAt(p.x, p.z) < 1.2) continue;
    const level = field.at(p.x, p.z), R = 5;
    for (let j = Math.max(0, Math.floor((p.z - R - z0) / CELL)); j <= Math.min(nz - 1, (p.z + R - z0) / CELL); j++)
      for (let i = Math.max(0, Math.floor((p.x - R - x0) / CELL)); i <= Math.min(nx - 1, (p.x + R - x0) / CELL); i++) {
        const k = j * nx + i, t = smooth(4.8, 2.4, Math.hypot(x0 + i * CELL - p.x, z0 + j * CELL - p.z)) * smooth(0.6, 2.6, shore[k]);
        if (height[k] > 0.05) height[k] = lerp(height[k], Math.max(level, 0.12), t);
      }
  }
  // Buildings on stilts that stand half on the beach: bank the sand up behind them, so that their back door is a step, not a climb.
  for (const p of shoreside) {
    const s = Math.sin(p.angle), c = Math.cos(p.angle), back: Rect = { ...p, x: p.x - (s * p.d) / 2, z: p.z - (c * p.d) / 2, d: 6 };
    if (field.shoreAt(back.x - s * 2, back.z - c * 2) < 2) continue;
    const R = Math.hypot(p.w, 6) / 2 + 9;
    for (let j = Math.max(0, Math.floor((back.z - R - z0) / CELL)); j <= Math.min(nz - 1, (back.z + R - z0) / CELL); j++)
      for (let i = Math.max(0, Math.floor((back.x - R - x0) / CELL)); i <= Math.min(nx - 1, (back.x + R - x0) / CELL); i++) {
        const k = j * nx + i, t = smooth(8, 1, rectDistance(back, x0 + i * CELL, z0 + j * CELL)) * smooth(0.5, 5, shore[k]);
        height[k] = Math.max(height[k], lerp(height[k], 1.4, t));
      }
  }
  // The sloping end of a pier for buggies (see piers.ts) would end in a kerb across the road: fill up the sand beside its
  // lowest part. Higher up it has a handrail.
  for (const p of l.piers) if (p.drivable) for (const [x, z] of [p.points[0], p.points[p.points.length - 1]]) for (const r of l.paths) for (const line of [r.points, [...r.points].reverse()]) {
    if (Math.hypot(line[0][0] - x, line[0][1] - z) > 1.5) continue;
    const way = walkLine(line, 0.5).filter((q) => q.s < 14), R = p.width / 2 + 4;
    for (let j = Math.max(0, Math.floor((z - 18 - z0) / CELL)); j <= Math.min(nz - 1, (z + 18 - z0) / CELL); j++) for (let i = Math.max(0, Math.floor((x - 18 - x0) / CELL)); i <= Math.min(nx - 1, (x + 18 - x0) / CELL); i++) {
      const u = x0 + i * CELL, w = z0 + j * CELL, k = j * nx + i; let d = Infinity, s = 0; for (const q of way) { const e = Math.hypot(q.x - u, q.z - w); if (e < d) { d = e; s = q.s; } }
      if (d > R || height[k] < 0.35) continue;
      const lack = p.y - s / 9 - 0.03 - height[k]; if (lack > 0) height[k] += lack * smooth(R, p.width / 2 + 1.2, d) * smooth(0.32, 0.2, lack);
    }
  }
  return field;
}

/**
 * One-metre map of the ground cover on land. r, g, b each store a distance: 128 = edge, 16 steps per metre, higher = inside.
 * a = shade and damp below things that stand over the sand: 255 under a pier, less at its edge. `shadeAt` adds to it.
 */
export function buildCover(l: Layout) {
  const b = bounds(l.shoreline), x0 = Math.floor(b.x0) - 8, z0 = Math.floor(b.z0) - 8;
  const w = Math.ceil(b.x1 - x0) + 8, h = Math.ceil(b.z1 - z0) + 8, data = new Uint8Array(w * h * 4);
  const code = (d: number) => Math.max(0, Math.min(255, Math.round(128 + d * 16)));
  const roads = l.paths.map((p) => ({ p, b: bounds(p.points), c: p.surface === 'paved' ? 1 : 0 }));
  const decks = l.piers.map((p) => ({ p, b: bounds(p.points) }));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i + 0.5, z = z0 + j + 0.5, k = (j * w + i) * 4, d = [-9, -9];
    for (const { p, b, c } of roads) {
      const m = p.width / 2 + 9;
      if (x < b.x0 - m || x > b.x1 + m || z < b.z0 - m || z > b.z1 + m) continue;
      d[c] = Math.max(d[c], p.width / 2 - lineDistance(p.points, x, z));
    }
    let v = signedDistance(l.vegetation, x, z);
    for (const c of l.clearings) if (inside(c.points, x, z)) v = Math.min(v, -lineDistance(c.points, x, z, true));
    let under = 0;
    for (const { p, b } of decks) {
      const m = p.width / 2 + 1;
      if (x < b.x0 - m || x > b.x1 + m || z < b.z0 - m || z > b.z1 + m) continue;
      under = Math.max(under, smooth(p.width / 2 + 0.7, p.width / 2 - 0.5, lineDistance(p.points, x, z)));
    }
    data[k] = code(d[0]); data[k + 1] = code(d[1]); data[k + 2] = code(v); data[k + 3] = Math.round(under * 255);
  }
  return { x0, z0, w, h, data };
}

/**
 * One-metre map of how the sand is used, as floats. r = how much it is trodden, 0..1. g = metres to the nearest land
 * building, at most 12. b, a = direction across the lines of the rake in front of guest rooms; shorter than 1 where nobody rakes.
 */
export function buildUse(l: Layout, pads: Rect[]) {
  const b = bounds(l.shoreline), x0 = Math.floor(b.x0) - 8, z0 = Math.floor(b.z0) - 8;
  const w = Math.ceil(b.x1 - x0) + 8, h = Math.ceil(b.z1 - z0) + 8, data = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data[i * 4 + 1] = 12;
  const each = (x: number, z: number, R: number, f: (k: number, x: number, z: number) => void) => {
    for (let j = Math.max(0, Math.floor(z - R - z0)); j <= Math.min(h - 1, z + R - z0); j++) for (let i = Math.max(0, Math.floor(x - R - x0)); i <= Math.min(w - 1, x + R - x0); i++) f((j * w + i) * 4, x0 + i + 0.5, z0 + j + 0.5);
  };
  for (const [px, pz, pr] of trodden(l, pads)) each(px, pz, pr + 1, (k, x, z) => { data[k] = Math.max(data[k], smooth(pr, pr * 0.25, Math.hypot(x - px, z - pz))); });
  const guest = new Set(l.buildings.filter((i) => /villa|suite|residence/.test(i.asset)).map((i) => `${i.x},${i.z}`));
  for (const r of pads) {
    const raked = guest.has(`${r.x},${r.z}`), s = Math.sin(r.angle), c = Math.cos(r.angle);
    each(r.x, r.z, Math.hypot(r.w, r.d) / 2 + 12, (k, x, z) => {
      const d = rectDistance(r, x, z);
      if (d >= data[k + 1]) return;
      data[k + 1] = d;
      const on = raked ? smooth(7.5, 5, d) : 0;
      data[k + 2] = s * on; data[k + 3] = c * on;
    });
  }
  return { x0, z0, w, h, data };
}
