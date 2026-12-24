/**
 * The outer reef: what the sea bed does beyond the rim of the reef flat. A crest at 1 to 4 m, a drop-off with ledges,
 * buttresses and gullies down to some 15 m, and a slope of sand with coral heads (bommies) that ends near 30 m. Modelled on
 * the house reefs of the Maldives.
 *
 * Everything here is written into the one height grid that collision, water and rendering share. A height grid cannot
 * overhang, so caves, arches and overhangs are made of two parts: the grid is carved out (a "hollow") and a lid of rock is put
 * back over it, whose top is the surface as it was before and whose underside is the ceiling. Lids are meshes with collision.
 */
export interface Grid { x0: number; z0: number; nx: number; nz: number; cell: number }

/** A place with a character of its own. `out` points to the open sea. */
export interface Spot { id: string; name: string; kind: 'arch' | 'cave' | 'station' | 'bommie'; x: number; y: number; z: number; out: [number, number]; radius: number }

/** A lid over a hollow: positions of an indexed mesh in world space (top faces up, underside faces down). */
export interface Lid { position: Float32Array; index: Uint32Array; x: number; y: number; z: number; radius: number; spot?: string }

/** A hole in the rock with its ceiling, kept for whatever wants to grow or live in it. */
export interface Hollow { x: number; z: number; ax: number; az: number; ox: number; oz: number; width: number; length: number; height: number; floor: number; through: boolean; spot?: string }

export interface Slope {
  /** Metres beyond the rim of the reef flat; negative inside it. */
  out: Float32Array;
  /** 0 = sand, 1 = reef rock. */
  rock: Float32Array;
  /** 0 = bare, 1 = overgrown: how much lives on the rock. */
  rich: Float32Array;
  /** Height of the ceiling over a hollow (Infinity where the water is open) and of the top of the rock above it. */
  under: Float32Array; top: Float32Array;
  /** 0..1: how far inside a hollow, for the light. */
  shade: Float32Array;
  lids: Lid[]; hollows: Hollow[]; spots: Spot[];
}

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (i: number, j: number, seed: number) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
/** Smooth noise in 0..1 with one feature per unit. */
export const vnoise = (seed: number) => (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
  const p = hash(i, j, seed), q = hash(i + 1, j, seed), s = hash(i, j + 1, seed), w = hash(i + 1, j + 1, seed);
  return (p + (q - p) * u) * (1 - t) + (s + (w - s) * u) * t;
};
const nMeander = vnoise(101), nSpur = vnoise(102), nGully = vnoise(103), nBase = vnoise(104), nLedge = vnoise(105), nPhase = vnoise(106), nLump = vnoise(107),
  nPatch = vnoise(108), nPatch2 = vnoise(109), nRich = vnoise(110), nRich2 = vnoise(111), nStretch = vnoise(112), nRoof = vnoise(113), nFine = vnoise(114);

export const WALL_TOP = 3.4, SAND_END = 31, STEEPEST = 4.4, BOMMIE = 36;

/**
 * Shape of a coral head, 0 at its foot to 1 on its highest part: not one dome but a few knolls of different height that
 * have grown into each other, each with a flat crown and a ragged outline.
 */
export function lobes(x: number, z: number, cx: number, cz: number, R: number, seed: number) {
  let best = 0; const n = 3 + Math.floor(hash(seed, 1, 31) * 3);
  for (let i = 0; i < n; i++) {
    const a = hash(seed, i, 32) * 6.283, off = i ? R * (0.3 + 0.25 * hash(seed, i, 33)) : 0, r = i ? R * (0.36 + 0.2 * hash(seed, i, 34)) : R * 0.58, top = i ? 0.4 + 0.5 * hash(seed, i, 35) : 1;
    const t = Math.hypot(x - cx - Math.cos(a) * off, z - cz - Math.sin(a) * off) / (r * (0.72 + 0.56 * nLump(x / 2.9 + i * 5, z / 2.9)));
    if (t < 1) best = Math.max(best, top * smooth(1, 0.62, t));
  }
  return best;
}

/** A coral head on the sand slope, by the square of a 36 m grid it stands in; null where there is none. */
export function bommie(i: number, j: number) {
  if (hash(i, j, 7) > 0.62) return null;
  return { x: (i + 0.22 + 0.56 * hash(i, j, 8)) * BOMMIE, z: (j + 0.22 + 0.56 * hash(i, j, 9)) * BOMMIE, radius: 3.2 + 5 * hash(i, j, 10) ** 1.6, height: 2.2 + 5.5 * hash(i, j, 11) };
}

/**
 * Depth (positive metres), rock and life at a point `u` metres beyond the rim, where the reef flat is `d0` deep.
 * Continuous with the flat at u = 0.
 */
export function profile(x: number, z: number, u: number, d0: number) {
  // the line of the wall wanders: buttresses stand out, bays and gullies cut in
  const gullies = smooth(0.3, 0.5, nStretch(x / 120 + 3, z / 120)), g = smooth(0.075, 0.02, Math.abs(nGully(x / 43 + 7, z / 43) - 0.5)) * gullies;
  const v = u + ((nMeander(x / 55, z / 55) - 0.5) * 24 + (nSpur(x / 19, z / 19) - 0.5) * 15) * smooth(0, 9, u) + 13 * g * smooth(0.5, 5, u);
  const W = 15.5 + 9 * (nBase(x / 80, z / 80) - 0.5);
  let d: number;
  if (v <= 0) d = d0;
  else if (v <= 9) d = d0 + (WALL_TOP - d0) * (v / 9) ** 1.25;
  else if (v <= 21) { const t = (v - 9) / 12; d = WALL_TOP + (W - WALL_TOP) * (0.35 * t + 0.65 * t * t * (3 - 2 * t)); }
  else d = W + (SAND_END - W) * (1 - Math.exp((-(v - 21) * 0.17) / (SAND_END - W)));
  // ledges: the wall falls in steps, which fade in and out along it
  const L = 4.6, A = 0.92 * smooth(0.3, 0.55, nLedge(x / 35, z / 35)), wallness = smooth(WALL_TOP - 0.2, WALL_TOP + 1.6, d) * smooth(W - 0.2, W - 2.4, d);
  d -= wallness * A * (L / 6.2832) * Math.sin((6.2832 * (d - 6.5 * nPhase(x / 64, z / 64))) / L);
  // rock: the crest is a framework with pockets of sand, the wall is all rock, below it sand
  const crest = smooth(0.27, 0.5, nPatch(x / 8, z / 8) * 0.55 + nPatch2(x / 23, z / 23) * 0.45 + 0.1);
  let rock = (crest + (1 - crest) * smooth(WALL_TOP - 0.6, WALL_TOP + 1.2, d)) * smooth(W + 0.8, W - 1.4, d) * (1 - 0.9 * smooth(0.6, 0.95, g)), heads = 0;
  if (v > 21) {
    // coral heads on the sand, more of them near the foot of the wall
    const ci = Math.floor(x / BOMMIE), cj = Math.floor(z / BOMMIE), room = d - 4.5;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const b = bommie(i, j); if (!b) continue;
      if (Math.hypot(x - b.x, z - b.z) > b.radius * 1.3) continue;
      const k = lobes(x, z, b.x, b.z, b.radius, i * 7 + j * 13); if (k <= 0) continue;
      d -= Math.min(room, b.height) * k; heads = Math.max(heads, smooth(0.02, 0.2, k));
    }
    rock = Math.max(rock, heads);
  }
  rock *= smooth(0, 4, u);
  const rich = Math.max(0, Math.min(1, smooth(0.3, 0.62, 0.55 * nRich(x / 31, z / 31) + 0.45 * nRich2(x / 11, z / 11)) * (1 - 0.4 * smooth(13, 27, d)) + 0.3 * Math.exp(-(((d - 2.6) / 1.4) ** 2)) + 0.45 * heads));
  return { depth: d, rock, rich };
}

/** Height on the triangles that the ground mesh draws: the diagonal of a cell runs from (i + 1, j) to (i, j + 1). */
export function onTriangles(h: Float32Array, g: Grid, x: number, z: number) {
  const a = Math.max(0, Math.min(g.nx - 1.001, (x - g.x0) / g.cell)), c = Math.max(0, Math.min(g.nz - 1.001, (z - g.z0) / g.cell)), i = Math.floor(a), j = Math.floor(c), fx = a - i, fz = c - j, k = j * g.nx + i;
  return fx + fz <= 1 ? h[k] + (h[k + 1] - h[k]) * fx + (h[k + g.nx] - h[k]) * fz : h[k + g.nx + 1] + (h[k + g.nx] - h[k + g.nx + 1]) * (1 - fx) + (h[k + 1] - h[k + g.nx + 1]) * (1 - fz);
}

interface Wish { id: string; name: string; kind: Spot['kind']; /** Near here, */ x: number; z: number; /** where the bed is about this deep. */ depth: number }
/** Where the named places are looked for: off the north and the south arm of the water villas and off the arrival jetty. */
const WISHES: Wish[] = [
  { id: 'arch', name: '北礁拱门', kind: 'arch', x: -300, z: -20, depth: 9 },
  { id: 'cave', name: '玻璃鱼洞', kind: 'cave', x: -250, z: 215, depth: 12.5 },
  { id: 'station', name: '清洁站', kind: 'station', x: -380, z: 225, depth: 8.5 },
  { id: 'bommie', name: '海龟礁', kind: 'bommie', x: 250, z: 130, depth: 20 },
];

/**
 * Finishes the slope after `profile` has filled the grid: limits how steep it is, builds the named places, carves hollows and
 * makes their lids. `height` is changed in place.
 */
export function finishSlope(g: Grid, height: Float32Array, out: Float32Array, rock: Float32Array, rich: Float32Array): Slope {
  const { nx, nz, cell } = g, n = nx * nz, X = (i: number) => g.x0 + i * cell, Z = (j: number) => g.z0 + j * cell;
  const at = (v: Float32Array, x: number, z: number) => {
    const a = Math.max(0, Math.min(nx - 1.001, (x - g.x0) / cell)), c = Math.max(0, Math.min(nz - 1.001, (z - g.z0) / cell)), i = Math.floor(a), j = Math.floor(c), k = j * nx + i;
    return (v[k] + (v[k + 1] - v[k]) * (a - i)) * (1 - c + j) + (v[k + nx] + (v[k + nx + 1] - v[k + nx]) * (a - i)) * (c - j);
  };
  const each = (x: number, z: number, R: number, f: (k: number, x: number, z: number) => void) => {
    for (let j = Math.max(1, Math.floor((z - R - g.z0) / cell)); j <= Math.min(nz - 2, Math.ceil((z + R - g.z0) / cell)); j++) for (let i = Math.max(1, Math.floor((x - R - g.x0) / cell)); i <= Math.min(nx - 2, Math.ceil((x + R - g.x0) / cell)); i++) f(j * nx + i, X(i), Z(j));
  };
  /** Downhill direction of the broad slope at a point, from the distance to the rim. */
  const seaward = (x: number, z: number): [number, number] => { const dx = at(out, x + 6, z) - at(out, x - 6, z), dz = at(out, x, z + 6) - at(out, x, z - 6), L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };
  /** From a point on the reef flat outwards to where the bed is first as deep as asked. */
  const descend = (x: number, z: number, depth: number, from = height) => {
    // first to the rim, from whichever side, then down
    for (let i = 0; i < 400 && at(out, x, z) > 1; i++) { const dx = at(out, x + 4, z) - at(out, x - 4, z), dz = at(out, x, z + 4) - at(out, x, z - 4), L = Math.hypot(dx, dz) || 1; x -= dx / L; z -= dz / L; }
    for (let i = 0; i < 400 && at(out, x, z) < 1; i++) { const dx = at(out, x + 4, z) - at(out, x - 4, z), dz = at(out, x, z + 4) - at(out, x, z - 4), L = Math.hypot(dx, dz) || 1; x += dx / L; z += dz / L; }
    for (let i = 0; i < 600 && -at(from, x, z) < depth; i++) { const [ox, oz] = seaward(x, z); x += ox * 0.5; z += oz * 0.5; }
    return [x, z] as [number, number];
  };
  const spots: Spot[] = [], hollows: Hollow[] = [];

  // ---- named places, part one: what stands up from the bed
  for (const w of WISHES) {
    if (w.x < g.x0 + 20 || w.x > X(nx - 1) - 20 || w.z < g.z0 + 20 || w.z > Z(nz - 1) - 20) continue;
    if (w.kind === 'bommie') {
      // the biggest head on the sand slope: 9 m high, with a saddle on top where a turtle sleeps
      const [x, z] = descend(w.x, w.z, w.depth), base = at(height, x, z), R = 9.5, top = Math.max(base + 4, Math.min(-8.5, base + 11));
      each(x, z, R + 3, (k, px, pz) => {
        const t = Math.hypot(px - x, pz - z) / R, k1 = lobes(px, pz, x, z, R * 1.15, 4711); if (k1 <= 0) return;
        const h = base + (top - base) * k1 - 0.9 * Math.exp(-((t / 0.2) ** 2));
        if (h > height[k]) { height[k] = h; rock[k] = Math.max(rock[k], smooth(0.03, 0.2, k1)); rich[k] = Math.max(rich[k], 0.55 + 0.45 * k1); }
      });
      spots.push({ id: w.id, name: w.name, kind: w.kind, x, y: top, z, out: seaward(x, z), radius: R });
    } else if (w.kind === 'station') {
      // a terrace that stands out from the wall, and on it a head of coral where fish queue to be cleaned
      const [x0, z0] = descend(w.x, w.z, w.depth), [ox, oz] = seaward(x0, z0), x = x0 + ox * 3, z = z0 + oz * 3, level = -w.depth;
      each(x, z, 11, (k, px, pz) => {
        const t = Math.hypot(px - x, pz - z), shelf = level - 0.35 * Math.max(0, t - 5.5) ** 1.6 + 0.3 * (nLump(px / 5, pz / 5) - 0.5), head = 3.1 * smooth(2.7, 0.9, t * (0.9 + 0.25 * nLump(px / 2.1, pz / 2.1)));
        const h = shelf + head; if (h > height[k]) { height[k] = h; rock[k] = Math.max(rock[k], 0.85); rich[k] = Math.max(rich[k], t < 6 ? 0.9 : 0.5); }
      });
      spots.push({ id: w.id, name: w.name, kind: w.kind, x, y: level + 3.1, z, out: [ox, oz], radius: 6 });
    } else if (w.kind === 'arch') {
      // a buttress that stands out from the wall like a fin; the swim-through is carved below
      const [x, z] = descend(w.x, w.z, w.depth), [ox, oz] = seaward(x, z), ax = -oz, az = ox;
      each(x + ox * 3, z + oz * 3, 22, (k, px, pz) => {
        const p = (px - x) * ax + (pz - z) * az, q = (px - x) * ox + (pz - z) * oz; if (q < -14 || q > 15) return;
        const crown = -4.6 - 0.16 * Math.max(0, q) - 0.012 * Math.max(0, q) ** 2 + 0.5 * (nLump(px / 4, pz / 4) - 0.5), half = 3.4 + 0.5 * Math.sin(q * 0.5), h = crown - 2.1 * Math.max(0, Math.abs(p) - half) - 1.4 * Math.max(0, q - 11) ** 1.5;
        if (h > height[k]) { height[k] = h; rock[k] = 1; rich[k] = Math.max(rich[k], 0.75); }
      });
      spots.push({ id: w.id, name: w.name, kind: w.kind, x: x + ox * 4.5, y: -w.depth - 2.5, z: z + oz * 4.5, out: [ox, oz], radius: 7 });
    } else spots.push({ id: w.id, name: w.name, kind: w.kind, x: w.x, y: -w.depth, z: w.z, out: [0, 0], radius: 7 });
  }

  // ---- nothing steeper than about 65 degrees: rubble fills the foot of every step
  const raw = height.slice();
  // (how steep varies from place to place, or every cliff would be one flat face)
  const limit = new Float32Array(n);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (out[j * nx + i] > 0) {
    const k = j * nx + i; limit[k] = STEEPEST * (0.5 + 0.5 * smooth(0.25, 0.7, nLump(X(i) / 6.5 + 31, Z(j) / 6.5)) * (0.75 + 0.25 * nFine(X(i) / 2.9, Z(j) / 2.9 + 17)));
    // a coral head on the sand rises in cliffs and ledges: steep for a few metres of height, then a step
    if (rock[k] > 0.5 && height[k] < -13) { const f = -height[k] / 3.4 + 1.5 * nLump(X(i) / 5.1, Z(j) / 5.1 + 9); limit[k] = f - Math.floor(f) < 0.68 ? STEEPEST : 1.1; }
  }
  for (let pass = 0; pass < 4; pass++) {
    for (let k = nx; k < n - nx; k++) if (out[k] > 0) { const m = Math.max(height[k - 1], height[k + 1], height[k - nx], height[k + nx]) - limit[k]; if (height[k] < m) height[k] = m; }
    for (let k = n - nx - 1; k >= nx; k--) if (out[k] > 0) { const m = Math.max(height[k - 1], height[k + 1], height[k - nx], height[k + nx]) - limit[k]; if (height[k] < m) height[k] = m; }
  }
  // what was filled in at the foot of a cliff is rubble that has grown together: rock, not sand
  for (let k = 0; k < n; k++) if (out[k] > 0 && height[k] - raw[k] > 0.4) rock[k] = Math.max(rock[k], smooth(0.4, 1.2, height[k] - raw[k]));
  const before = height.slice(), under = new Float32Array(n).fill(Infinity), top = new Float32Array(n), shade = new Float32Array(n), cut = new Uint8Array(n);
  const ceilings: { h: Hollow; e: (p: number, q: number) => number }[] = [];

  /** Carves a hollow whose mouth is at (x, z) and which runs `length` metres against (ox, oz); `through` = open at both ends. */
  const carve = (h: Hollow) => {
    const { x, z, ax, az, ox, oz, width: w, length: L, floor } = h;
    // 1 at the rim of the footprint: an ellipse behind the mouth, or a straight passage
    const e = (p: number, q: number) => (h.through ? Math.max((2 * p / w) ** 2, Math.abs(q) > L / 2 ? 1 + (Math.abs(q) - L / 2) : 0) : (2 * p / w) ** 2 + ((q + 0.38 * L) / (0.66 * L)) ** 2);
    let done = 0;
    each(x, z, L + w, (k, px, pz) => {
      const p = (px - x) * ax + (pz - z) * az, q = (px - x) * ox + (pz - z) * oz, t = e(p, q) * (0.75 + 0.6 * nRoof(px / 3.1 + 5, pz / 3.1)); if (t >= 1) return;
      const f = floor + (h.through ? 0 : 0.07 * Math.max(0, -q)) + 0.35 * (nFine(px / 2.3, pz / 2.3) - 0.5) + 0.5 * t * t;
      if (f < height[k]) { height[k] = f; cut[k] = 1; rock[k] = 0.42; done++; }
    });
    if (done) { hollows.push(h); ceilings.push({ h, e }); }
    return done;
  };
  /** Ceiling of a hollow at a point, or Infinity outside its footprint. */
  const ceiling = (c: { h: Hollow; e: (p: number, q: number) => number }, px: number, pz: number) => {
    const h = c.h, p = (px - h.x) * h.ax + (pz - h.z) * h.az, q = (px - h.x) * h.ox + (pz - h.z) * h.oz, t = c.e(p, q);
    if (t > 2.6) return Infinity;
    const arch = h.through ? Math.sqrt(Math.max(0, 1 - Math.min(1, (2 * p / h.width) ** 2))) : Math.sqrt(Math.max(0, 1 - Math.min(1, t)));
    return h.floor + h.height * (0.5 + 0.5 * arch) + 1.1 * (nLump(px / 3.7 + 11, pz / 3.7) - 0.5) + 0.8 * (nRoof(px / 1.6, pz / 1.6) - 0.5) + 0.35 * (nFine(px / 0.7, pz / 0.7) - 0.5);
  };

  // ---- named places, part two: what is hollow
  for (const s of spots) {
    if (s.kind === 'arch') {
      const [ox, oz] = s.out;
      // through the fin, along the wall
      carve({ x: s.x, z: s.z, ax: ox, az: oz, ox: -oz, oz: ox, width: 5.6, length: 15, height: 4.3, floor: Math.min(at(before, s.x - oz * 7.5, s.z + ox * 7.5), at(before, s.x + oz * 7.5, s.z - ox * 7.5), s.y - 1) - 0.2, through: true, spot: s.id });
      s.y = hollows[hollows.length - 1]?.floor + 1.8;
    } else if (s.kind === 'cave') {
      // into the wall where it is high above: a chamber of 9 by 12 m
      let best: Hollow | null = null, most = -Infinity;
      for (let a = -40; a <= 40; a += 4) for (const depth of [s.y, s.y - 1.5, s.y + 1.5]) {
        const [sx, sz] = seaward(s.x, s.z), [x, z] = descend(s.x - sz * a, s.z + sx * a, -depth, before), [ox, oz] = seaward(x, z), back = at(before, x - ox * 7, z - oz * 7), floor = at(before, x, z) - 0.3;
        // good: much rock above the chamber, and little change along the wall
        const score = Math.min(back - floor, 9) - 0.6 * Math.abs(at(before, x - oz * 5, z + ox * 5) - at(before, x + oz * 5, z - ox * 5)) - 0.02 * Math.abs(a);
        if (score > most) { most = score; best = { x, z, ax: -oz, az: ox, ox, oz, width: 9.5, length: 12.5, height: 4.4, floor, through: false, spot: s.id }; }
      }
      if (best) { carve(best); s.x = best.x - best.ox * 4; s.z = best.z - best.oz * 4; s.y = best.floor + 1.6; s.out = [best.ox, best.oz]; }
    } else if (s.kind === 'bommie') {
      // an undercut on the side away from the wall
      const [ox, oz] = s.out, x = s.x + ox * (s.radius - 2.5), z = s.z + oz * (s.radius - 2.5);
      carve({ x, z, ax: -oz, az: ox, ox, oz, width: 6.5, length: 4.6, height: 2.9, floor: at(before, s.x + ox * (s.radius + 1), s.z + oz * (s.radius + 1)) - 0.1, through: false, spot: s.id });
    }
  }
  // ---- small caves and overhangs along the wall, where it is steep and high
  const C = 24;
  for (let cj = Math.floor(g.z0 / C) + 1; cj < Z(nz - 1) / C - 1; cj++) for (let ci = Math.floor(g.x0 / C) + 1; ci < X(nx - 1) / C - 1; ci++) {
    if (hash(ci, cj, 23) > 0.85) continue;
    for (let tries = 0; tries < 10; tries++) {
      const x = (ci + hash(ci, cj, 21 + tries * 7)) * C, z = (cj + hash(ci, cj, 22 + tries * 7)) * C, u = at(out, x, z), floor = at(before, x, z) - 0.25;
      if (u < 3 || floor > -5.5 || floor < -25 || at(rock, x, z) < 0.5) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + 16)) break;
      // straight into the rock: against the fall of the bed here
      const dx = at(before, x + 2, z) - at(before, x - 2, z), dz = at(before, x, z + 2) - at(before, x, z - 2), steep = Math.hypot(dx, dz) / 4; if (steep < 0.8) continue;
      const ox = -dx / (steep * 4), oz = -dz / (steep * 4), size = hash(ci, cj, 24), L = 3.6 + 4 * size, height = 2.7 + 1.1 * hash(ci, cj, 25);
      if (at(before, x - ox * L * 0.6, z - oz * L * 0.6) - floor < height + 1.6) continue;
      carve({ x, z, ax: -oz, az: ox, ox, oz, width: 3.6 + 3.4 * hash(ci, cj, 26), length: L, height, floor, through: false });
      break;
    }
  }

  // ---- lids: over every triangle of the ground that was lowered, the old surface and a ceiling below it
  const lids: Lid[] = [], SUB = 4;
  for (const c of ceilings) {
    const h = c.h, R = h.length + h.width, pos: number[] = [], idx: number[] = [], index = new Map<number, number>(), edges = new Map<number, [number, number, number]>();
    const i0 = Math.max(1, Math.floor((h.x - R - g.x0) / cell)), i1 = Math.min(nx - 2, Math.ceil((h.x + R - g.x0) / cell)), j0 = Math.max(1, Math.floor((h.z - R - g.z0) / cell)), j1 = Math.min(nz - 2, Math.ceil((h.z + R - g.z0) / cell));
    // corners on a grid twice as fine as the ground; each has a vertex on the top and one on the underside
    const corner = (a: number, b: number, t: number, low: number) => {
      const key = (b * 4096 + a) * 2; let v = index.get(key);
      if (v === undefined) { v = pos.length / 3; const x = g.x0 + (a * cell) / SUB, z = g.z0 + (b * cell) / SUB; pos.push(x, t, z, x, low, z); index.set(key, v); }
      return v;
    };
    let low = Infinity, high = -Infinity;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const k = j * nx + i;
      for (const tri of [[k, k + nx, k + 1], [k + 1, k + nx, k + nx + 1]]) {
        if (!tri.some((q) => cut[q] && before[q] - height[q] > 0.05)) continue;
        // the triangle in fine steps; both halves of a cell are right triangles with the same diagonal
        const lower = tri[0] === k, P = (s: number, t: number): [number, number] => (lower ? [i * SUB + s, j * SUB + t] : [(i + 1) * SUB - s, (j + 1) * SUB - t]);
        for (let t = 0; t < SUB; t++) for (let s = 0; s < SUB - t; s++) for (const up of [true, false]) {
          if (!up && s + t >= SUB - 1) continue;
          const three = up ? [P(s, t), P(s, t + 1), P(s + 1, t)] : [P(s + 1, t), P(s, t + 1), P(s + 1, t + 1)], vs: number[] = [];
          // The rock ends where it would be thinner than an arm is long: there it breaks off with a face of its own. The
          // line where it ends is drawn on the smooth surface, not on the facets of the ground, and wanders a little.
          const mx = g.x0 + ((three[0][0] + three[1][0] + three[2][0]) * cell) / SUB / 3, mz = g.z0 + ((three[0][1] + three[1][1] + three[2][1]) * cell) / SUB / 3;
          if (at(before, mx, mz) - ceiling(c, mx, mz) + 0.7 * (nFine(mx / 1.3 + 3, mz / 1.3) - 0.5) < 0.8) continue;
          for (const [a, b] of three) {
            const x = g.x0 + (a * cell) / SUB, z = g.z0 + (b * cell) / SUB, y = onTriangles(before, g, x, z), ce = Math.min(y - 0.35, ceiling(c, x, z));
            vs.push(corner(a, b, y, ce)); low = Math.min(low, ce); high = Math.max(high, y);
          }
          idx.push(vs[0], vs[1], vs[2], vs[0] + 1, vs[2] + 1, vs[1] + 1);
          for (let e = 0; e < 3; e++) { const p = vs[e], q = vs[(e + 1) % 3], key = Math.min(p, q) * 1048576 + Math.max(p, q), had = edges.get(key); if (had) had[2]++; else edges.set(key, [p, q, 1]); }
        }
      }
    }
    // the broken face: wherever an edge has rock on one side only
    for (const [p, q, count] of edges.values()) if (count === 1) idx.push(q, p, p + 1, q, p + 1, q + 1, p, q, p + 1, p + 1, q, q + 1); // seen from either side
    if (!idx.length) continue;
    lids.push({ position: Float32Array.from(pos), index: Uint32Array.from(idx), x: h.x, y: (low + high) / 2, z: h.z, radius: R, spot: h.spot });
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i, ce = ceiling(c, X(i), Z(j));
      if (before[k] - ce > 1 && (cut[k] || before[k] - height[k] < 0.05)) { if (cut[k]) { under[k] = Math.min(under[k], ce); top[k] = before[k]; shade[k] = 1; } }
    }
  }
  // the light fades over a few metres from the mouth inwards
  for (let pass = 0; pass < 2; pass++) { const s = shade.slice(); for (let k = nx; k < n - nx; k++) if (s[k] > 0) shade[k] = (s[k] * 2 + s[k - 1] + s[k + 1] + s[k - nx] + s[k + nx]) / 6; }
  return { out, rock, rich, under, top, shade, lids, hollows, spots };
}

const nStrata = vnoise(120), nKnob = vnoise(121), nKnob2 = vnoise(122), nBulge = vnoise(123);
/** Most that `relief` lifts the rock above the height grid, in metres. Collision knows only the grid. */
export const RELIEF = 0.5;
/**
 * Relief of the rock that is too small for the height grid: metres by which the surface stands out along its normal at a
 * point, where `ny` is the upward part of that normal. Beds of limestone show as ledges on steep rock, lumps everywhere.
 */
export function relief(x: number, y: number, z: number, ny: number) {
  const steep = 1 - ny, bed = y / 1.25 + 1.6 * nStrata(x / 9, z / 9) + 0.25 * nKnob2(x / 2.1, z / 2.1), f = bed - Math.floor(bed);
  // each bed: a rounded nose at its top that is undercut below
  const ledge = smooth(0.35, 0.8, f) * smooth(1, 0.9, f) * Math.min(1, steep * 2.2) * (0.35 + 0.65 * smooth(0.3, 0.6, nBulge(x / 6 + 4, z / 6 + y / 5)));
  const u = x / 1.5 + y * 0.45, v = z / 1.5 - y * 0.38, lumps = nKnob(u, v) ** 2 * 0.75 + 0.3 * nKnob2(u * 2.7 + 5, v * 2.7) * nKnob(u * 0.4 + 9, v * 0.4);
  return Math.min(RELIEF, 0.3 * ledge + 0.36 * lumps);
}

/** Rock (1) or sand (0) at a place with rock mask `rock` whose normal points up by `ny`: all that is steep is rock. See rockShare in rock.ts. */
export const rockiness = (rock: number, ny: number) => Math.min(1, Math.max(rock * (1 + 3 * (1 - ny)), smooth(0.16, 0.36, 1 - ny)));
