import * as THREE from 'three/webgpu';

const V = THREE.Vector3, { sin, cos, PI, hypot } = Math, rad = PI / 180;
type Vec = THREE.Vector3;
const { lerp, smoothstep: ease } = THREE.MathUtils;
export type Side = 1 | -1;

// Everything about a hand is in millimetres in the space of the eyes: x right, y up, z backwards. T points towards the thumb, N out
// of the palm, F along the metacarpals; N = side * T x F.
export interface Frame { wrist: Vec; T: Vec; N: Vec; F: Vec }
type Angles = [number, number, number];
export interface Grasp {
  /** Cross section of the thing in the N, F plane relative to the wrist, sampled per finger at its place along T. */
  section: (x: number) => { n: number; f: number; radius: number; lateral?: number }[];
  /** Joint angles in degrees per finger; worked out from `section` when they are not given. */
  curls?: Angles[];
  /** Last fit against the real surface: how far to move a digit. `g` holds the posed hand, vertices start..end are the digit. */
  contact?: (g: THREE.BufferGeometry, start: number, end: number, thumb: boolean) => Vec;
  offsets?: Vec[];
  /** Where the tip of the thumb goes: along T, N, F. */
  thumb: Vec;
}
export const FINGERS = [
  // lateral offset, knuckle, radius, segment lengths, resting spread
  [29, 87, 9.7, 36, 23, 18, 6],
  [9, 91, 9.8, 39, 25, 19, 1],
  [-11, 87, 9.2, 36, 24, 18, -4],
  [-29, 79, 8.2, 30, 18, 16, -10],
];
export const THUMB_BASE = new V(20, 6, 21), THUMB_R = 11.6, UPPER = 300, FORE = 265;
const relaxed: Angles = [16, 29, 13], reach: Angles = [-6, 8, 4], grab: Angles = [67, 88, 49];

// Advance along the tangent to the object expanded by the thickness of each finger pad. The next joint starts where the
// previous tangent ends.
function wrap(d: number[], grasp: Grasp): Angles {
  const section = grasp.section(d[0]), angles: Angles = [0, 0, 0];
  if (!section.length) return grab;
  let n = 1, f = d[1], a = 0;
  for (let j = 0; j < 3; j++) {
    let turn = [92, 107, 76][j] * rad;
    for (const q of section) {
      const y = q.n - n, z = q.f - f, along = z * cos(a) + y * sin(a), across = y * cos(a) - z * sin(a);
      const pad = d[2] * [1.04, 0.95, 0.88][j];
      if (q.lateral && q.lateral > pad) continue;
      const r = q.radius + Math.sqrt(pad * pad - (q.lateral ?? 0) ** 2);
      if (along < 0 && across < 0) continue;
      const tangent = Math.atan2(across, along) - Math.asin(Math.min(1, r / hypot(y, z)));
      if (tangent > -1.05) turn = Math.min(turn, tangent);
    }
    angles[j] = turn / rad; a += turn;
    f += d[j + 3] * cos(a); n += d[j + 3] * sin(a);
  }
  return angles;
}

/** Places in the numbers of a pose. All but the turn may be blended one by one. */
export const AT = { wrist: 0, turn: 3, scale: 7, aim: 8, curl: 9, spread: 21, shift: 25, thumb: 40, across: 49, size: 52 } as const;

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new V(), a1 = new V(), a2 = new V(), a3 = new V(), s1 = new THREE.Quaternion(), s2 = new THREE.Quaternion(), none = new THREE.Quaternion();

/** One hand at one moment. */
export class Pose {
  readonly v = new Float32Array(AT.size);
  constructor(readonly side: Side) { this.v[AT.turn + 3] = 1; this.v[AT.scale] = 0; this.shape(0, 0, null); }
  copy(p: Pose) { this.v.set(p.v); return this; }

  /**
   * 0 = as small and near as the eye allows, so that it can never reach into a wall; 1 = where it really is, for whatever takes
   * hold of a thing in the world. The picture is the same, only what covers what differs.
   */
  set real(v: number) { this.v[AT.scale] = v; }
  /** 0 = the shoulders are those of the standing body, 1 = they follow the view, for what is held up in front of the eyes. */
  set aim(v: number) { this.v[AT.aim] = v; }

  frame(f: Frame) {
    const { v } = this; f.wrist.toArray(v, AT.wrist);
    q.setFromRotationMatrix(m.makeBasis(f.T, Y.crossVectors(f.F, f.T), f.F)); v[3] = q.x; v[4] = q.y; v[5] = q.z; v[6] = q.w; return this;
  }
  wrist(out: Vec) { return out.fromArray(this.v, AT.wrist); }
  turn(out: THREE.Quaternion) { return out.fromArray(this.v, AT.turn); }
  /** A point given along T, N, F from the wrist. */
  point(t: number, n: number, f: number, out: Vec) { return out.set(t, -this.side * n, f).applyQuaternion(this.turn(q)).add(a3.fromArray(this.v, AT.wrist)); }

  /** Moves the whole hand by a turn about the eye and a shift. */
  move(turn: THREE.Quaternion, shift: Vec) {
    const { v } = this; a1.fromArray(v).applyQuaternion(turn).add(shift).toArray(v);
    this.turn(q).premultiply(turn).normalize(); v[3] = q.x; v[4] = q.y; v[5] = q.z; v[6] = q.w; return this;
  }

  /** The fingers: `open` spreads them, `close` bends them to a fist or round `grasp`. */
  shape(open: number, close: number, grasp: Grasp | null) {
    const { v } = this;
    if (grasp) grasp.curls ??= FINGERS.map((d) => wrap(d, grasp));
    for (let i = 0; i < 4; i++) {
      const d = FINGERS[i], curl = grasp?.curls?.[i] ?? grab;
      v[AT.spread + i] = rad * d[6] * (0.65 + 0.8 * open) * (1 - close);
      for (let j = 0; j < 3; j++) v[AT.curl + i * 3 + j] = rad * lerp(lerp(relaxed[j] - d[0] * 0.13, reach[j], open), curl[j], close);
    }
    // opposition turns the thumb out of the plane of the palm
    const tx = grasp ? grasp.thumb.x : 1, ty = grasp ? grasp.thumb.y : 44, tz = grasp ? grasp.thumb.z : 68;
    const opposition = grasp && !grasp.contact ? ease(close, 0, 0.48) : close, base = THUMB_BASE;
    const ext = a1.set(57 + open * 19, 34 - open * 22, 88).sub(base), flex = a2.set(tx, ty, tz).sub(base);
    const length = lerp(ext.length(), flex.length(), opposition);
    s1.setFromUnitVectors(ext.normalize(), flex.normalize());
    const tip = ext.applyQuaternion(s2.copy(none).slerp(s1, opposition)).multiplyScalar(length), o = AT.thumb;
    v[o] = base.x + tip.x * 0.41 + 10; v[o + 1] = base.y + tip.y * 0.41; v[o + 2] = base.z + tip.z * 0.41 - 7;
    v[o + 3] = base.x + tip.x * 0.73 + 9; v[o + 4] = base.y + tip.y * 0.73 + 2; v[o + 5] = base.z + tip.z * 0.73 - 5;
    v[o + 6] = base.x + tip.x; v[o + 7] = base.y + tip.y; v[o + 8] = base.z + tip.z;
    const k = opposition * 0.85, n = 1 / hypot(k, 1 - k); v[AT.across] = k * n; v[AT.across + 1] = -(1 - k) * n; v[AT.across + 2] = 0;
    for (let i = 0; i < 15; i++) v[AT.shift + i] = 0;
    return this;
  }
  /** Moves a digit (0..3 fingers, 4 thumb) by a vector of the eye space. */
  shiftDigit(i: number, by: Vec, amount = 1) {
    a1.copy(by).applyQuaternion(this.turn(q).invert()); const o = AT.shift + i * 3; this.v[o] = a1.x * amount; this.v[o + 1] = -this.side * a1.y * amount; this.v[o + 2] = a1.z * amount; return this;
  }
  /** Stretches single fingers out again: 0 = as it was, 1 = straight. For pointing and pressing. */
  straighten(i: number, amount: number) { for (let j = 0; j < 3; j++) this.v[AT.curl + i * 3 + j] *= 1 - amount * (j ? 0.93 : 1.05); return this; }
}

const cache = new Map<string, { curls: Angles[] }>();
/** The hand closed round a round handle: `at` a point of its axis, T along it towards the thumb, F where the back of the hand points. */
export function grip(p: Pose, at: Vec, T: Vec, F: Vec, radius: number, open = 0, thumb?: Vec) {
  const n = radius + 15, f = 65, N = a3.crossVectors(T, F).multiplyScalar(p.side), key = `${radius}`;
  const wrist = at.clone().addScaledVector(N, -n).addScaledVector(F, -f); p.frame({ wrist, T, N, F });
  let c = cache.get(key); if (!c) { const g: Grasp = { section: () => [{ n, f, radius }], thumb: new V() }; cache.set(key, (c = { curls: FINGERS.map((d) => wrap(d, g)) })); }
  return p.shape(open, 1 - open, { section: () => [], curls: c.curls, thumb: thumb ?? new V(p.side > 0 ? 56 : 34, n + 13, f - radius - (p.side > 0 ? 2.5 : 1.55)) });
}

/** An orthogonal frame from the direction of the fingers and roughly that of the thumb. */
export function frameOf(side: Side, wrist: Vec, F: Vec, T: Vec): Frame {
  F.normalize(); T.projectOnPlane(F).normalize(); return { wrist, F, T, N: T.clone().cross(F).multiplyScalar(side) };
}
