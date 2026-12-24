import { offline } from '../offline';
import * as THREE from 'three/webgpu';
import { rng } from '../../spike/geometry';

/**
 * The plant textures, painted at startup: no image files. Five layers of 512 x 512: coconut bark, tree bark, single leaves,
 * sprays of leaves, and sprigs of small leaves for the shrubs. A texel of 128 leaves the vertex colour as it is; every cell averages 128, so that the species
 * colour comes from the vertices alone and the untextured far detail has the same colour.
 */
export interface Cell { layer: number; u0: number; v0: number; u1: number; v1: number }
export const SIZE = 512;
const LAYERS = 5;
const whole = (layer: number): Cell => ({ layer, u0: 0, v0: 0, u1: 1, v1: 1 });
// v = 0 is the foot of a leaf (bottom of its cell), v = 1 its tip
const grid = (layer: number, n: number, i: number): Cell => ({ layer, u0: (i % n) / n, u1: ((i % n) + 1) / n, v0: (Math.floor(i / n) + 1) / n, v1: Math.floor(i / n) / n });
export const PALM_BARK = whole(0), TREE_BARK = whole(1);
const LEAVES = ['paddle', 'paddle2', 'heart', 'heart2', 'ovate', 'ovate2', 'creeper', 'strap', 'bloom', 'flower', 'litter', 'plain', 'wax', 'almond', 'frond', 'twig'] as const;
const SPRAYS = ['rosette', 'hearts', 'ovates', 'tuft'] as const;
const SPRIGS = ['sprig', 'mass', 'hedge', 'sedge'] as const;
export type LeafName = (typeof LEAVES)[number]; export type SprayName = (typeof SPRAYS)[number]; export type SprigName = (typeof SPRIGS)[number];
export const LEAF = Object.fromEntries(LEAVES.map((n, i) => [n, grid(2, 4, i)])) as Record<LeafName, Cell>;
export const SPRAY = Object.fromEntries(SPRAYS.map((n, i) => [n, grid(3, 2, i)])) as Record<SprayName, Cell>;
/** Many small leaves on one card: what a shrub is made of from more than an arm's length. */
export const SPRIG = Object.fromEntries(SPRIGS.map((n, i) => [n, grid(4, 2, i)])) as Record<SprigName, Cell>;
/** A point in the middle of the blank cell, for triangles without texture. */
export const PLAIN: Cell = { layer: 2, u0: 0.875, u1: 0.875, v0: 0.625, v1: 0.625 };

type G = CanvasRenderingContext2D;
type Outline = (g: G) => void;
/** Outlines in a unit square: foot at (0.5, 1), tip at (0.5, 0). */
const half = (g: G, points: number[][]) => {
  // the right half is given; the left half mirrors it
  g.beginPath(); g.moveTo(points[0][0], points[0][1]);
  for (const p of points.slice(1)) g.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5]);
  for (let i = points.length - 1; i >= 1; i--) { const p = points[i], q = points[i - 1], e = q.length === 2 ? q : [q[4], q[5]]; g.bezierCurveTo(1 - p[2], p[3], 1 - p[0], p[1], 1 - e[0], e[1]); }
  g.closePath();
};
const OUTLINE: Record<string, Outline> = {
  // sea lettuce: narrow foot, widest near the rounded tip
  paddle: (g) => half(g, [[0.5, 1], [0.54, 0.7, 0.86, 0.48, 0.84, 0.24], [0.83, 0.07, 0.62, 0.02, 0.5, 0.02]]),
  paddle2: (g) => half(g, [[0.5, 1], [0.55, 0.74, 0.8, 0.5, 0.8, 0.27], [0.8, 0.1, 0.66, 0.05, 0.5, 0.06]]),
  // sea hibiscus: heart with a short point
  heart: (g) => half(g, [[0.5, 0.86], [0.62, 1.02, 0.98, 0.9, 0.96, 0.58], [0.94, 0.3, 0.66, 0.2, 0.5, 0.02]]),
  heart2: (g) => half(g, [[0.5, 0.88], [0.66, 1.0, 0.94, 0.86, 0.92, 0.56], [0.9, 0.32, 0.62, 0.16, 0.5, 0.05]]),
  ovate: (g) => half(g, [[0.5, 1], [0.6, 0.92, 0.8, 0.7, 0.78, 0.45], [0.76, 0.24, 0.6, 0.1, 0.5, 0.01]]),
  ovate2: (g) => half(g, [[0.5, 1], [0.58, 0.9, 0.74, 0.68, 0.72, 0.46], [0.7, 0.22, 0.58, 0.08, 0.5, 0.02]]),
  // beach morning glory: two lobes with a notch at the tip
  creeper: (g) => half(g, [[0.5, 0.97], [0.75, 0.98, 0.97, 0.7, 0.92, 0.38], [0.88, 0.1, 0.62, 0.0, 0.5, 0.16]]),
  // sea almond: large, widest beyond the middle, short point
  almond: (g) => half(g, [[0.5, 1], [0.56, 0.8, 0.9, 0.6, 0.9, 0.32], [0.9, 0.12, 0.64, 0.08, 0.5, 0.01]]),
};

function value(seed: number) {
  const hash = (x: number, y: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32; };
  /** Smooth noise 0..1 that repeats after `px`, `py` cells. */
  return (x: number, y: number, px: number, py: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (i: number, j: number) => hash(((i % px) + px) % px, ((j % py) + py) % py);
    return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
  };
}

const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = SIZE; return c.getContext('2d', { willReadFrequently: true })!; };
const grey = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;

/** Fills a layer with noise; `f(x, y)` returns the brightness around 128. */
function ground(g: G, f: (x: number, y: number) => [number, number, number]) {
  const d = g.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const c = f(x, y), i = (y * SIZE + x) * 4; d.data[i] = c[0]; d.data[i + 1] = c[1]; d.data[i + 2] = c[2]; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
}
/** Runs `draw` nine times so that whatever crosses an edge comes back in on the other side. */
const wrapped = (g: G, draw: () => void) => { for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) { g.save(); g.translate(dx, dy); draw(); g.restore(); } };

function blotches(g: G, random: () => number, count: number, colours: string[], size: [number, number]) {
  for (let i = 0; i < count; i++) {
    const x = random() * SIZE, y = random() * SIZE, r = size[0] + random() * (size[1] - size[0]), c = colours[Math.floor(random() * colours.length)], parts: number[][] = [];
    for (let k = 0; k < 26; k++) parts.push([x + (random() - 0.5) * r * 2.4, y + (random() - 0.5) * r * 3, r * (0.08 + 0.26 * random())]);
    wrapped(g, () => { g.fillStyle = c; for (const [px, py, pr] of parts) { g.beginPath(); g.arc(px, py, pr, 0, 7); g.fill(); } });
  }
}

/** Coconut trunk, about 0.5 m wide and 0.6 m high: thin crescent leaf scars a few centimetres apart, cracks, lichen. */
function palmBark(g: G) {
  const random = rng(501), n = value(7);
  ground(g, (x, y) => {
    const fibre = n(x / 3, y / 40, 171, 13) - 0.5, broad = n(x / 64, y / 64, 8, 8) - 0.5, fine = n(x / 2, y / 2, 256, 256) - 0.5, b = 128 + fibre * 30 + broad * 44 + fine * 18;
    return [b + 3, b, b - 4];
  });
  blotches(g, random, 12, ['rgba(206,208,198,0.34)', 'rgba(212,212,206,0.3)', 'rgba(150,160,128,0.26)'], [14, 44]);
  blotches(g, random, 5, ['rgba(176,134,92,0.2)', 'rgba(70,74,62,0.2)'], [6, 16]);
  // scars: each is a chain of shallow arcs, darker above a pale lip
  for (let y = 4; y < SIZE - 10;) {
    const gap = 11 + random() * random() * 34, arcs = 2 + Math.floor(random() * 2), shift = random() * SIZE, depth = 3 + random() * 7, dark = 58 + random() * 40, width = 0.9 + random() * 1.5, y0 = y;
    const line = (dy: number) => { g.beginPath(); for (let x = -SIZE; x <= 2 * SIZE; x += 4) { const a = (((x + shift) / SIZE) * arcs) % 1, yy = y0 + dy + depth * (4 * a * (1 - a)) + 7 * (n(x / 31, y0 / 9, 33, 57) - 0.5) + 3 * (n(x / 9, y0 / 5, 114, 103) - 0.5); if (x === -SIZE) g.moveTo(x, yy); else g.lineTo(x, yy); } g.stroke(); };
    g.lineWidth = width; g.strokeStyle = grey(dark, 0.78); line(0);
    g.lineWidth = 1.6; g.strokeStyle = grey(168, 0.5); line(width + 1.2);
    g.lineWidth = 5; g.strokeStyle = grey(96, 0.16); line(-3);
    y += gap;
  }
  for (let i = 0; i < 70; i++) {
    const x = random() * SIZE, y = random() * SIZE, l = 8 + random() * 46, w = 0.7 + random() * 1.1, lean = (random() - 0.5) * 6, a = 0.2 + random() * 0.35;
    wrapped(g, () => { g.strokeStyle = grey(44, a); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + lean, y + l * 0.3, x - lean, y + l * 0.7, x + lean * 0.5, y + l); g.stroke(); });
  }
}

/** Broadleaf trunk: plates between long wavy furrows, with pale lichen. */
function treeBark(g: G) {
  const random = rng(502), n = value(11);
  ground(g, (x, y) => {
    const plate = n(x / 22 + 3 * n(x / 60, y / 120, 8, 4), y / 90, 23, 5) - 0.5, fine = n(x / 2.5, y / 5, 204, 102) - 0.5, broad = n(x / 100, y / 100, 5, 5) - 0.5, b = 128 + plate * 56 + fine * 22 + broad * 26;
    return [b + 4, b, b - 6];
  });
  for (let i = 0; i < 70; i++) {
    const x = random() * SIZE, y = random() * SIZE, l = 60 + random() * 200, w = 1 + random() * 3.2, lean = (random() - 0.5) * 22, a = 0.4 + random() * 0.4;
    wrapped(g, () => { g.strokeStyle = grey(38, a); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + lean, y + l * 0.3, x - lean, y + l * 0.7, x + lean * 0.4, y + l); g.stroke(); g.strokeStyle = grey(176, a * 0.4); g.lineWidth = 1; g.beginPath(); g.moveTo(x + w, y); g.bezierCurveTo(x + w + lean, y + l * 0.3, x + w - lean, y + l * 0.7, x + w + lean * 0.4, y + l); g.stroke(); });
  }
  blotches(g, random, 12, ['rgba(206,210,196,0.3)', 'rgba(188,196,170,0.28)', 'rgba(120,138,100,0.24)'], [10, 34]);
  blotches(g, random, 6, ['rgba(60,62,54,0.25)'], [5, 12]);
}

interface Style { veins: number; rib: number; gloss: number; blemish: number; palmate?: boolean }
const STYLE: Record<string, Style> = {
  paddle: { veins: 5, rib: 0.05, gloss: 0.3, blemish: 2 }, paddle2: { veins: 4, rib: 0.05, gloss: 0.22, blemish: 6 },
  heart: { veins: 6, rib: 0.03, gloss: 0.12, blemish: 2, palmate: true }, heart2: { veins: 7, rib: 0.03, gloss: 0.08, blemish: 8, palmate: true },
  ovate: { veins: 9, rib: 0.035, gloss: 0.28, blemish: 1 }, ovate2: { veins: 12, rib: 0.03, gloss: 0.2, blemish: 4 },
  creeper: { veins: 7, rib: 0.04, gloss: 0.25, blemish: 2 }, almond: { veins: 8, rib: 0.04, gloss: 0.2, blemish: 7 },
};

/** Strength of the dark line around a leaf: single leaves want it, a card of many small ones turns muddy with it. */
let rim = 0.5;
/** One leaf in the unit square of the current transform, on the colour canvas `g` and the coverage canvas `m`. */
function leaf(g: G, m: G, name: string, random: () => number, light = 1) {
  const s = STYLE[name], out = OUTLINE[name];
  m.fillStyle = '#fff'; out(m); m.fill();
  g.save(); out(g); g.clip();
  // the two halves of a folded leaf catch the light differently; the foot is darker
  const fold = random() < 0.5 ? 1 : -1, across = g.createLinearGradient(0, 0, 1, 0);
  across.addColorStop(0, grey(Math.round((122 - 12 * fold) * light))); across.addColorStop(0.47, grey(Math.round((126 - 5 * fold) * light)));
  across.addColorStop(0.53, grey(Math.round((126 + 5 * fold) * light))); across.addColorStop(1, grey(Math.round((122 + 12 * fold) * light)));
  g.fillStyle = across; g.fillRect(0, 0, 1, 1);
  const along = g.createLinearGradient(0, 1, 0, 0); along.addColorStop(0, 'rgba(40,60,20,0.34)'); along.addColorStop(0.45, 'rgba(40,60,20,0)'); along.addColorStop(1, 'rgba(255,255,200,0.1)');
  g.fillStyle = along; g.fillRect(0, 0, 1, 1);
  // sheen of a waxy leaf: a soft pale streak beside the midrib
  const gx = 0.5 + fold * 0.17, sheen = g.createRadialGradient(gx, 0.4, 0.02, gx, 0.4, 0.3);
  sheen.addColorStop(0, `rgba(235,245,225,${s.gloss})`); sheen.addColorStop(1, 'rgba(235,245,225,0)');
  g.save(); g.translate(gx, 0.4); g.scale(0.45, 1.5); g.translate(-gx, -0.4); g.fillStyle = sheen; g.fillRect(-1, -1, 3, 3); g.restore();
  for (let i = 0; i < s.blemish; i++) { g.fillStyle = random() < 0.5 ? 'rgba(160,140,60,0.4)' : 'rgba(70,60,30,0.4)'; g.beginPath(); g.arc(0.2 + random() * 0.6, 0.1 + random() * 0.7, 0.01 + random() * 0.035, 0, 7); g.fill(); }
  g.lineCap = 'round';
  for (let i = 0; i < s.veins; i++) for (const side of [-1, 1]) {
    const t = (i + 0.6) / (s.veins + 0.4), y = s.palmate ? 0.84 : 0.95 - t * 0.85, reach = s.palmate ? 0.2 + 0.75 * t : 0.6;
    g.strokeStyle = 'rgba(176,190,140,0.42)'; g.lineWidth = s.rib * 0.24; g.beginPath(); g.moveTo(0.5, y);
    if (s.palmate) g.quadraticCurveTo(0.5 + side * 0.3 * (1 - t), y - reach * 0.5, 0.5 + side * 0.48 * (1 - t * 0.8), y - reach);
    else g.quadraticCurveTo(0.5 + side * 0.22, y - 0.05, 0.5 + side * 0.5, y - 0.22 * reach - 0.05);
    g.stroke();
  }
  g.strokeStyle = 'rgba(178,192,140,0.75)'; g.lineWidth = s.rib * 0.75; g.beginPath(); g.moveTo(0.5, 1); g.lineTo(0.5, 0.12); g.stroke();
  g.lineWidth = s.rib * 0.5; g.beginPath(); g.moveTo(0.5, 0.14); g.lineTo(0.5, 0.03); g.stroke();
  g.restore();
  g.strokeStyle = `rgba(40,52,24,${rim})`; g.lineWidth = 0.025; out(g); g.stroke();
}

/** Draws inside cell `c` with the unit square mapped to it, leaving `margin` free so that neighbours do not bleed in. */
function inCell(ctx: G[], c: Cell, margin: number, draw: () => void) {
  const x = c.u0 * SIZE, y = c.v1 * SIZE, w = (c.u1 - c.u0) * SIZE;
  for (const g of ctx) { g.save(); g.beginPath(); g.rect(x, y, w, w); g.clip(); g.translate(x + w * margin, y + w * margin); g.scale(w * (1 - 2 * margin), w * (1 - 2 * margin)); }
  draw();
  for (const g of ctx) g.restore();
}
/** A leaf with its foot at (x, y), pointing at `angle` (0 = up), `size` long. */
function placed(g: G, m: G, name: string, random: () => number, x: number, y: number, angle: number, size: number, squash = 1, light = 1) {
  for (const c of [g, m]) { c.save(); c.translate(x, y); c.rotate(angle); c.scale(size * 0.8 * squash, size); c.translate(-0.5, -1); }
  leaf(g, m, name, random, light);
  for (const c of [g, m]) c.restore();
}

function leaves(g: G, m: G) {
  const random = rng(503);
  for (const name of Object.keys(OUTLINE)) inCell([g, m], LEAF[name as LeafName], 0.05, () => leaf(g, m, name, random));
  // long leaves of screw pine, spider lily and young palms: the quad itself gives the outline
  inCell([g, m], LEAF.strap, 0, () => {
    m.fillStyle = '#fff'; m.fillRect(0, 0, 1, 1);
    const across = g.createLinearGradient(0, 0, 1, 0);
    for (const [t, c] of [[0, 96], [0.08, 120], [0.3, 132], [0.46, 122], [0.5, 168], [0.54, 122], [0.7, 132], [0.92, 120], [1, 96]]) across.addColorStop(t, grey(c));
    g.fillStyle = across; g.fillRect(0, 0, 1, 1);
    for (let i = 0; i < 26; i++) { g.strokeStyle = grey(random() < 0.5 ? 150 : 100, 0.3); g.lineWidth = 0.006; const x = random(); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 1); g.stroke(); }
    for (let i = 0; i < 7; i++) { g.fillStyle = 'rgba(150,130,60,0.3)'; g.beginPath(); g.ellipse(random(), random(), 0.03, 0.08, 0, 0, 7); g.fill(); }
  });
  // a stretch of a small palm frond, repeated along the rib: leaflets slanting forward on both sides
  inCell([g, m], LEAF.frond, 0, () => {
    for (let i = -3; i < 7; i++) for (const side of [-1, 1]) {
      const y = 1 - (i + (side > 0 ? 0.5 : 0)) / 5, l = 0.62 + 0.1 * random(), w = 0.034;
      for (const c of [g, m]) { c.save(); c.translate(0.5, y); c.rotate(side * 0.95); c.beginPath(); c.moveTo(-w, 0); c.quadraticCurveTo(-w * 1.4, -l * 0.5, 0, -l); c.quadraticCurveTo(w * 1.4, -l * 0.5, w, 0); c.closePath(); }
      m.fillStyle = '#fff'; m.fill(); g.fillStyle = grey(112 + Math.round(random() * 30)); g.fill(); g.strokeStyle = grey(165, 0.7); g.lineWidth = 0.012; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -l); g.stroke();
      for (const c of [g, m]) c.restore();
    }
    for (const c of [g, m]) { c.fillStyle = c === m ? '#fff' : grey(158); c.fillRect(0.478, 0, 0.044, 1); }
  });
  // heads of small four-petalled flowers (ixora), and one large five-petalled flower (sea hibiscus)
  inCell([g, m], LEAF.bloom, 0.04, () => {
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, r = 0.035 * Math.sqrt(i) * 2.1, x = 0.5 + Math.cos(a) * r, y = 0.5 + Math.sin(a) * r, turn = random() * 3, shade = 108 + Math.round(random() * 44);
      for (let p = 0; p < 4; p++) for (const c of [g, m]) { c.save(); c.translate(x, y); c.rotate(turn + (p * Math.PI) / 2); c.beginPath(); c.ellipse(0, -0.055, 0.026, 0.055, 0, 0, 7); c.fillStyle = c === m ? '#fff' : grey(shade); c.fill(); c.restore(); }
      g.fillStyle = grey(190); g.beginPath(); g.arc(x, y, 0.012, 0, 7); g.fill();
    }
  });
  inCell([g, m], LEAF.flower, 0.04, () => {
    for (let p = 0; p < 5; p++) for (const c of [g, m]) {
      c.save(); c.translate(0.5, 0.5); c.rotate((p * Math.PI * 2) / 5); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-0.3, -0.12, -0.3, -0.5, 0, -0.47); c.bezierCurveTo(0.3, -0.5, 0.3, -0.12, 0, 0);
      if (c === m) { c.fillStyle = '#fff'; c.fill(); } else { const r = c.createRadialGradient(0, 0, 0.02, 0, 0, 0.47); r.addColorStop(0, 'rgb(40,8,12)'); r.addColorStop(0.3, grey(112)); r.addColorStop(1, grey(150)); c.fillStyle = r; c.fill(); }
      c.restore();
    }
  });
  // fallen leaves and bits of husk lying flat, seen from above
  inCell([g, m], LEAF.litter, 0.02, () => {
    for (let i = 0; i < 6; i++) { const name = ['ovate', 'heart', 'paddle', 'almond'][i % 4]; placed(g, m, name, random, 0.18 + (i % 3) * 0.3 + random() * 0.08, 0.3 + Math.floor(i / 3) * 0.42 + random() * 0.1, (random() - 0.5) * 2.4, 0.25 + random() * 0.1, 0.6 + random() * 0.4, 0.8 + random() * 0.4); }
    for (let i = 0; i < 14; i++) for (const c of [g, m]) { c.save(); c.translate(0.08 + random() * 0.84, 0.08 + random() * 0.84); c.rotate(random() * 6.3); c.fillStyle = c === m ? '#fff' : grey(90 + Math.round(random() * 50)); c.fillRect(-0.03, -0.006, 0.02 + random() * 0.06, 0.012); c.restore(); }
  });
  inCell([g, m], LEAF.plain, 0, () => { m.fillStyle = '#fff'; m.fillRect(0, 0, 1, 1); g.fillStyle = grey(128); g.fillRect(0, 0, 1, 1); });
  // A waxy highlight beside the midrib and a thin rolled margin on the outer shoots.
  inCell([g, m], LEAF.wax, 0.05, () => {
    leaf(g, m, 'paddle', rng(506));
    g.save(); OUTLINE.paddle(g); g.clip();
    const wax = g.createLinearGradient(0.13, 0, 0.89, 0.12);
    for (const [t, alpha] of [[0, 0.72], [0.14, 0], [0.46, 0], [0.53, 0.76], [0.68, 0.04], [0.83, 0], [1, 0.54]]) {
      wax.addColorStop(t, grey(248, alpha));
    }
    g.fillStyle = wax; g.fillRect(0, 0, 1, 1); g.restore();
  });
  // a bare forked twig with a few small leaves, for thin crowns and hedges
  inCell([g, m], LEAF.twig, 0.03, () => {
    for (const c of [g, m]) { c.strokeStyle = c === m ? '#fff' : grey(84); c.lineWidth = 0.022; c.beginPath(); c.moveTo(0.5, 1); c.quadraticCurveTo(0.48, 0.6, 0.52, 0.2); c.moveTo(0.5, 0.7); c.quadraticCurveTo(0.34, 0.55, 0.26, 0.36); c.moveTo(0.5, 0.52); c.quadraticCurveTo(0.66, 0.42, 0.74, 0.22); c.stroke(); }
    for (let i = 0; i < 18; i++) { const t = random(), b = [[0.5, 0.95, 0.52, 0.2], [0.44, 0.62, 0.26, 0.36], [0.56, 0.48, 0.74, 0.22]][i % 3]; placed(g, m, i % 2 ? 'ovate' : 'ovate2', random, b[0] + (b[2] - b[0]) * t, b[1] + (b[3] - b[1]) * t, (random() - 0.5) * 2.6, 0.2 + random() * 0.1, 1, 0.85 + random() * 0.3); }
  });
}

/** Whole sprays for the middle distance: the same leaves, already arranged, on one card. */
function sprays(g: G, m: G) {
  const random = rng(504);
  inCell([g, m], SPRAY.rosette, 0.02, () => {
    // three rosettes of sea lettuce seen from the side and above; young pale leaves stand in the middle
    for (const [cx, cy, s] of [[0.5, 0.56, 1], [0.24, 0.72, 0.62], [0.78, 0.74, 0.66]]) {
      for (let ring = 0; ring < 3; ring++) { const count = [9, 7, 4][ring]; for (let i = 0; i < count; i++) { const a = (i / count) * 6.283 + ring * 0.6 + random() * 0.3; placed(g, m, i % 3 ? 'paddle' : 'paddle2', random, cx + Math.sin(a) * 0.03 * s, cy - Math.cos(a) * 0.02 * s, a, s * [0.46, 0.34, 0.22][ring] * (0.85 + 0.3 * random()) * (0.62 + 0.38 * Math.abs(Math.cos(a * 0.5))), 1, [0.8, 1, 1.2][ring] * (0.9 + 0.2 * random())); } }
    }
  });
  const scatter = (cell: Cell, names: string[], count: number, size: number, hang: number) => inCell([g, m], cell, 0.02, () => {
    for (let i = 0; i < count; i++) { const x = 0.12 + random() * 0.76, y = 0.14 + random() * 0.74; placed(g, m, names[i % names.length], random, x, y, Math.PI * hang + (random() - 0.5) * 2.4, size * (0.75 + 0.5 * random()), 0.55 + 0.45 * random(), 0.72 + 0.56 * (i / count)); }
  });
  scatter(SPRAY.hearts, ['heart', 'heart2'], 30, 0.3, 0.8);
  scatter(SPRAY.ovates, ['ovate', 'ovate2', 'ovate'], 46, 0.2, 0.25);
  inCell([g, m], SPRAY.tuft, 0.02, () => {
    for (let i = 0; i < 60; i++) {
      const x0 = 0.5 + (random() - 0.5) * 0.3, lean = (random() - 0.5) * 1.1, h = 0.5 + random() * 0.48, w = 0.012 + random() * 0.012, shade = 96 + Math.round(random() * 64);
      for (const c of [g, m]) { c.beginPath(); c.moveTo(x0 - w, 1); c.quadraticCurveTo(x0 + lean * 0.2, 1 - h * 0.6, x0 + lean * 0.5, 1 - h); c.quadraticCurveTo(x0 + lean * 0.25 + w, 1 - h * 0.55, x0 + w, 1); c.closePath(); c.fillStyle = c === m ? '#fff' : grey(shade); c.fill(); }
    }
  });
}

/** Twig ends crowded with small leaves, for shrubs: the leaves at the back are painted first and darker, so that a card has depth of its own. */
function sprigs(g: G, m: G) {
  const random = rng(505);
  // Oblique, overlapping fans on stems. Each fan has a shaded back and a few much lighter tips.
  // Leave channels of open air between them even after the texture is filtered down.
  rim = 0.54;
  function fan(x: number, y: number, tilt: number, length: number, light: number, pointed = false) {
    const count = pointed ? 10 : 8;
    for (let j = 0; j < count; j++) {
      const t = j / count, side = j % 2 ? 1 : -1;
      const a = tilt + side * (1.49 - 1.22 * t + (random() - 0.5) * 0.87);
      const reach = length * (0.52 + 0.54 * random()), d = length * (t - 0.47) * (pointed ? 1.3 : 0.97);
      const shade = light * (0.38 + t * 0.92) * (0.65 + 0.64 * random());
      placed(g, m, pointed ? 'ovate2' : j % 3 ? 'paddle' : 'paddle2', random,
        x + Math.sin(tilt) * d, y - Math.cos(tilt) * d, a, reach, 0.47 + random() * 0.41, shade);
    }
  }
  for (const [cell, size] of [[SPRIG.sprig, 0.28], [SPRIG.mass, 0.205], [SPRIG.hedge, 0.17]] as const) {
    inCell([g, m], cell, 0.025, () => {
      const hedge = cell === SPRIG.hedge;
      const tips = [[0.28, 0.69], [0.68, 0.72], [0.5, 0.37], [0.72, 0.49], [0.33, 0.5], [0.5, 0.68]];
      tips.push([0.24, 0.43], [0.63, 0.34], [0.78, 0.63], [0.46, 0.8]);
      if (cell !== SPRIG.sprig) tips.push([0.54, 0.57], [0.39, 0.73], [0.56, 0.29]);
      if (hedge) tips.push([0.2, 0.79], [0.47, 0.55], [0.36, 0.33], [0.82, 0.48]);
      for (const [x, y] of tips) for (const c of [g, m]) {
        c.strokeStyle = c === m ? '#fff' : grey(63); c.lineWidth = 0.012;
        c.beginPath(); c.moveTo(0.51, 0.9); c.lineTo(x, y); c.stroke();
      }
      tips.forEach(([x, y], i) => fan(x, y, (x - 0.5) * 2.5 + random() - 0.5, size, 0.62 + 0.52 * i / tips.length, hedge));
    });
  }
  // Blades grow from a broad, broken foot and turn down past the highest point of the arch.
  // Colour and coverage must use the very same curve, including the thin straw tips.
  inCell([g, m], SPRIG.sedge, 0.008, () => {
    for (let i = 0; i < 41; i++) {
      const x = 0.5 + (random() - 0.5) * 0.12, side = random() * 2 - 1;
      const reach = side * (0.45 - Math.abs(x - 0.5) * 0.5), h = (0.49 + 0.48 * random()) * (1 - 0.34 * Math.abs(side));
      const drop = Math.abs(side) ** 1.6 * h * (0.48 + 0.58 * random()), w = 0.004 + 0.004 * random();
      const shade = 72 + Math.round(random() * 118), dry = random() < 0.12;
      const ink = dry ? 'rgb(207,159,92)' : grey(shade);
      for (const c of [g, m]) {
        c.beginPath(); c.moveTo(x - w, 1);
        c.bezierCurveTo(x - w + reach * 0.15, 1 - h * 0.55, x - w + reach * 0.53, 1 - h * 1.28, x + reach, 1 - h + drop);
        c.bezierCurveTo(x + w + reach * 0.53, 1 - h * 1.28, x + w + reach * 0.15, 1 - h * 0.55, x + w, 1);
        c.fillStyle = c === m ? '#fff' : ink; c.fill();
      }
    }
  });
  rim = 0.5;
}

/** Scales each cell of a layer so that its covered texels average 128, and spreads their colour under the cut-out. */
function finish(colour: G, mask: G | null, cells: Cell[], out: Uint8Array) {
  const c = colour.getImageData(0, 0, SIZE, SIZE).data, a = mask?.getImageData(0, 0, SIZE, SIZE).data;
  for (const cell of cells) {
    const x0 = Math.round(cell.u0 * SIZE), x1 = Math.round(cell.u1 * SIZE), y0 = Math.round(Math.min(cell.v0, cell.v1) * SIZE), y1 = Math.round(Math.max(cell.v0, cell.v1) * SIZE);
    const sum = [0, 0, 0]; let weight = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * SIZE + x) * 4, w = a ? a[i] / 255 : 1; weight += w; for (let k = 0; k < 3; k++) sum[k] += c[i + k] * w; }
    const gain = sum.map((s) => (weight && s ? (128 * weight) / s : 1));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * SIZE + x) * 4, alpha = a ? a[i] : 255;
      // under the cut-out lies the mean colour, so that small mip levels do not darken the rim
      for (let k = 0; k < 3; k++) out[i + k] = alpha > 8 ? Math.min(255, Math.round(c[i + k] * gain[k])) : 128;
      out[i + 3] = alpha;
    }
  }
}

let made: THREE.DataArrayTexture | undefined;
export function plantAtlas() {
  if (made) return made;
  const data = new Uint8Array(SIZE * SIZE * 4 * LAYERS), layer = (i: number) => data.subarray(i * SIZE * SIZE * 4, (i + 1) * SIZE * SIZE * 4);
  let g = canvas(); palmBark(g); finish(g, null, [PALM_BARK], layer(0));
  g = canvas(); treeBark(g); finish(g, null, [TREE_BARK], layer(1));
  g = canvas(); let m = canvas(); m.fillStyle = '#000'; m.fillRect(0, 0, SIZE, SIZE); g.fillStyle = grey(128); g.fillRect(0, 0, SIZE, SIZE); leaves(g, m); finish(g, m, Object.values(LEAF), layer(2));
  g = canvas(); m = canvas(); m.fillStyle = '#000'; m.fillRect(0, 0, SIZE, SIZE); g.fillStyle = grey(128); g.fillRect(0, 0, SIZE, SIZE); sprays(g, m); finish(g, m, Object.values(SPRAY), layer(3));
  g = canvas(); m = canvas(); m.fillStyle = '#000'; m.fillRect(0, 0, SIZE, SIZE); g.fillStyle = grey(128); g.fillRect(0, 0, SIZE, SIZE); sprigs(g, m); finish(g, m, Object.values(SPRIG), layer(4));
  const t = new THREE.DataArrayTexture(data, SIZE, SIZE, LAYERS);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = offline.on ? 16 : 2;
  t.needsUpdate = true;
  return (made = t);
}
/** The layers side by side, for looking at them. */
export function atlasPreview() {
  const t = plantAtlas(), c = document.createElement('canvas'); c.width = SIZE * LAYERS; c.height = SIZE;
  const g = c.getContext('2d')!, d = g.createImageData(SIZE * LAYERS, SIZE), src = t.image.data as Uint8Array;
  for (let l = 0; l < LAYERS; l++) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = ((l * SIZE + y) * SIZE + x) * 4, o = (y * SIZE * LAYERS + l * SIZE + x) * 4, a = src[i + 3] / 255, back = ((x >> 4) + (y >> 4)) % 2 ? 40 : 70;
    for (let k = 0; k < 3; k++) d.data[o + k] = src[i + k] * a + back * (1 - a); d.data[o + 3] = 255;
  }
  g.putImageData(d, 0, 0); return c.toDataURL('image/png');
}
