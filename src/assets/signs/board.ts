import * as THREE from 'three/webgpu';
import type { Detail, Kit, Mat, V3 } from '../kit';
import { ROMAN, ROUND } from './glyphs';

/** Letters in old gold: painted (mat `sign`), because metal looks black where the sky does not reach it. */
export const gold = 0xf7dca0;
/** The middle of the front of a sign, and the way it faces: `yaw` 0 looks along +z, as with Kit.box. */
export interface Face { at: V3; yaw?: number }
/** A point of the sign: `u` to the right of the reader, `v` up, `d` towards the reader. */
export const onSign = ({ at, yaw = 0 }: Face, u: number, v: number, d: number): V3 =>
  [at[0] + u * Math.cos(yaw) + d * Math.sin(yaw), at[1] + v, at[2] - u * Math.sin(yaw) + d * Math.cos(yaw)];

interface Glyph { width: number; rings: THREE.Vector2[][]; faces: number[][] }
const made = new Map<string, Glyph>();
function glyph(font: 'ROMAN' | 'ROUND', ch: string) {
  let g = made.get(font + ch); if (g) return g;
  const [width, ...rings] = (font === 'ROMAN' ? ROMAN : ROUND)[ch].split('|');
  g = { width: Number(width), rings: rings.map((r) => r.split(' ').map((p) => new THREE.Vector2(...(p.split(',').map(Number) as [number, number])))), faces: [] };
  // the ring that runs the same way as the largest one is a shape of its own (the dot of an i), the others are holes
  g.rings.sort((a, b) => Math.abs(THREE.ShapeUtils.area(b)) - Math.abs(THREE.ShapeUtils.area(a)));
  const way = Math.sign(THREE.ShapeUtils.area(g.rings[0])); for (const r of g.rings) if (way < 0) r.reverse();
  let first = 0; const outer = g.rings.filter((r) => THREE.ShapeUtils.area(r) > 0), holes = g.rings.filter((r) => THREE.ShapeUtils.area(r) <= 0);
  g.rings = [];
  outer.forEach((r, i) => { const mine = i ? [] : holes, n = r.length + mine.reduce((s, h) => s + h.length, 0); g!.faces.push(...THREE.ShapeUtils.triangulateShape(r, mine).map((t) => t.map((k) => k + first))); g!.rings.push(r, ...mine); first += n; });
  made.set(font + ch, g); return g;
}

export interface Letters { /** Height of a capital, metres. */ cap: number; color: number; font?: 'ROMAN' | 'ROUND'; mat?: Mat; /** How far they stand out; flat below 1 cm, with sides from there on. */ depth?: number; /** Added between letters, in heights of a capital. */ space?: number; /** Middle of the line below or above the middle of the sign. */ v?: number; u?: number }
/** A line of letters on a sign, centred. Real outlines, so they stay sharp close by; about 40 triangles a letter flat, 120 raised. */
export function letters(k: Kit, text: string, face: Face, o: Letters) {
  const { cap, font = 'ROMAN', depth = 0.006, space = 0.06, v = 0, u = 0 } = o, s = cap / 1000, pos: number[] = [];
  const width = [...text].reduce((w, c) => w + (c === ' ' ? 330 : glyph(font, c).width) + space * 1000, -space * 1000) * s;
  let x = u - width / 2;
  const put = (p: THREE.Vector2, d: number) => pos.push(...onSign(face, x + p.x * s, v - cap / 2 + p.y * s, d));
  for (const c of text) {
    if (c === ' ') { x += (0.33 + space) * cap; continue; }
    const g = glyph(font, c), all = g.rings.flat();
    for (const t of g.faces) for (const i of t) put(all[i], depth);
    if (depth >= 0.01) for (const r of g.rings) r.forEach((p, i) => { const q = r[(i + 1) % r.length]; put(p, 0); put(q, 0); put(q, depth); put(p, 0); put(q, depth); put(p, depth); });
    x += (g.width / 1000 + space) * cap;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  k.add(g, o.mat ?? 'metal', o.color); return width;
}

/** The mark of the island: a low sun over two swells, cut from sheet. `size` is its width. */
export function mark(k: Kit, face: Face, size: number, sun: number, sea: number, d = 0.01, mat: Mat = 'metal') {
  const r = size * 0.24, y = size * 0.06, disc: V3[] = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; disc.push(onSign(face, r * Math.cos(a), y + r * Math.sin(a), d)); }
  k.face(disc, mat, sun);
  for (const row of [0, 1]) {
    const w = size * (0.5 - row * 0.12), n = 8, at = (i: number, up: number) => { const t = i / n * 2 - 1; return onSign(face, t * w, y - size * (0.07 + row * 0.12) + Math.sin(t * 2 * Math.PI) * size * 0.03 + up * size * 0.027 * (1 - t * t), d); };
    for (let i = 0; i < n; i++) k.face(i === 0 ? [at(0, 0), at(1, -1), at(1, 1)] : i === n - 1 ? [at(i, -1), at(n, 0), at(i, 1)] : [at(i, -1), at(i + 1, -1), at(i + 1, 1), at(i, 1)], mat, sea);
  }
}

export interface Board { w: number; h: number; t?: number; color: number; /** Colour of a raised rim. */ rim?: number; mat?: Mat; /** A small shaded strip above it that lights it at night. */ lamp?: boolean }
/** A board with its front at the face. Detail 1 keeps only the board, detail 0 nothing. */
export function board(k: Kit, detail: Detail, face: Face, { w, h, t = 0.05, color, rim, mat = 'wood', lamp }: Board) {
  if (!detail) return;
  const yaw = face.yaw ?? 0;
  k.box([w, h, t], onSign(face, 0, 0, -t / 2), mat, color, yaw);
  if (detail < 2) return;
  if (rim !== undefined) for (const s of [-1, 1]) {
    k.box([w + 0.03, 0.035, t + 0.03], onSign(face, 0, s * h / 2, -t / 2), mat, rim, yaw);
    k.box([0.035, h - 0.036, t + 0.028], onSign(face, s * w / 2, 0, -t / 2), mat, rim, yaw);
  }
  if (lamp) signLamp(k, face, Math.min(1.5, w * 0.6), h / 2 + 0.11);
}
/** A picture lamp: a slim hood on two arms, its strip shines down on the sign. */
export function signLamp(k: Kit, face: Face, w: number, v: number, out = 0.2) {
  const yaw = face.yaw ?? 0, dark = 0x3a2f28;
  k.box([w + 0.04, 0.03, 0.07], onSign(face, 0, v, out), 'metal', dark, yaw);
  k.box([w, 0.016, 0.045], onSign(face, 0, v - 0.024, out), 'lamp', 0xffcf90, yaw);
  for (const s of [-1, 1]) k.beam(onSign(face, s * w * 0.35, v, out - 0.03), onSign(face, s * w * 0.35, v - 0.11, -0.02), 0.024, 0.024, 'metal', dark);
}
