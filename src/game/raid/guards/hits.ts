import * as THREE from 'three/webgpu';
import type { Action } from '../../people/types';

// Where a guard can be hit: a ball for the head and a rod with round ends for the trunk and the legs, placed as the figure is
// drawn (people/body): upright when he stands and walks, leaning forward when he runs.

/** In the figure's own space (he faces +z), for a figure of scale 1: the middle of the head and the two ends of the rod. */
export interface Shape { head: [number, number, number]; r: number; a: [number, number, number]; b: [number, number, number]; wide: number }
const UP: Shape = { head: [0, 1.6, 0.03], r: 0.135, a: [0, 0.24, 0], b: [0, 1.3, 0.01], wide: 0.23 };
// measured on pictures of the figures: running he leans far forward and keeps his head low,
// closing the cuffs he lunges half a metre, hit he sways back for a moment
const RUN: Shape = { head: [0, 1.49, 0.39], r: 0.14, a: [0, 0.26, 0.02], b: [0, 1.22, 0.27], wide: 0.25 };
const LUNGE: Shape = { head: [0, 1.38, 0.47], r: 0.14, a: [0, 0.24, 0.1], b: [0, 1.12, 0.4], wide: 0.25 };
const BACK: Shape = { head: [0, 1.57, -0.14], r: 0.16, a: [0, 0.24, 0], b: [0, 1.27, -0.08], wide: 0.25 };
export function shape(action: Action, speed: number): Shape { return action === 'chase' && speed > 1.5 ? RUN : action === 'cuff' ? LUNGE : action === 'hit' ? BACK : UP; }

const o = new THREE.Vector3(), d = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), ab = new THREE.Vector3(), w = new THREE.Vector3();

/** Distance along a line (direction of length 1) at which it enters a ball; Infinity if it misses. */
function ball(from: THREE.Vector3, dir: THREE.Vector3, c: THREE.Vector3, r: number) {
  w.subVectors(from, c); const b = w.dot(dir), k = w.dot(w) - r * r, h = b * b - k; if (h < 0) return Infinity; const t = -b - Math.sqrt(h); return t >= 0 ? t : k < 0 ? 0 : Infinity;
}
/** The same for a rod from a to b with round ends. */
function rod(from: THREE.Vector3, dir: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  ab.subVectors(b, a); w.subVectors(from, a); const L2 = ab.dot(ab), bd = ab.dot(dir), bw = ab.dot(w), A = L2 - bd * bd, B = L2 * w.dot(dir) - bw * bd, C = L2 * w.dot(w) - bw * bw - r * r * L2; let best = Math.min(ball(from, dir, a, r), ball(from, dir, b, r));
  const h = B * B - A * C; if (h >= 0 && A > 1e-9) { const t = (-B - Math.sqrt(h)) / A, y = bw + t * bd; if (t >= 0 && y > 0 && y < L2) best = Math.min(best, t); }
  return best;
}

/** Where a line meets a guard who stands at `at` facing `angle`: the distance and the part, or null. The head wins when both are met at the same place. */
export function meet(from: THREE.Vector3, dir: THREE.Vector3, at: THREE.Vector3, angle: number, scale: number, s: Shape): { distance: number; part: 'head' | 'body' } | null {
  const sn = Math.sin(angle), cs = Math.cos(angle), put = (v: [number, number, number], out: THREE.Vector3) => out.set(at.x + (v[2] * sn + v[0] * cs) * scale, at.y + v[1] * scale, at.z + (v[2] * cs - v[0] * sn) * scale);
  o.copy(from); d.copy(dir);
  const head = ball(o, d, put(s.head, p), s.r * scale), body = rod(o, d, put(s.a, p), put(s.b, q), s.wide * scale);
  if (head === Infinity && body === Infinity) return null;
  return head <= body + 0.02 ? { distance: head, part: 'head' } : { distance: body, part: 'body' };
}
/** The same shapes as points, for drawing them over the figure in the test page. */
export function outline(at: THREE.Vector3, angle: number, scale: number, s: Shape) {
  const sn = Math.sin(angle), cs = Math.cos(angle), put = (v: [number, number, number]) => new THREE.Vector3(at.x + (v[2] * sn + v[0] * cs) * scale, at.y + v[1] * scale, at.z + (v[2] * cs - v[0] * sn) * scale);
  return { head: put(s.head), r: s.r * scale, a: put(s.a), b: put(s.b), wide: s.wide * scale };
}
