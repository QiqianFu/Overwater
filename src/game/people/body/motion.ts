// Poses. Everything here is plain arithmetic on a few dozen numbers per figure: the result is one rotation per bone, which
// the crowd writes into a texture. Model space: metres, y up, facing +z, +x is the figure's left.
import type { Action } from '../types';
import type { Appearance } from './looks';
import { BONE, BONES, PART, REST, bit, type Rest } from './rig';

const { sin, cos, PI, sqrt, abs, min, max, atan2, hypot, floor } = Math;
const clamp = (v: number, a: number, b: number) => min(b, max(a, v));
const smooth = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const frac = (v: number) => v - floor(v);
/** 0 → 1 → 0 over `length`, starting at `start`. */
const pulse = (t: number, start: number, length: number) => { const u = (t - start) / length; return u <= 0 || u >= 1 ? 0 : sin(PI * u) ** 2; };

export interface Body {
  look: Appearance; rest: Rest;
  action: Action; /** Seconds, running since the figure exists; and since the action began. */ clock: number; since: number;
  /** One rotation per bone in model space, the place of the hips, and the free bone as three rows of a matrix. */
  q: Float32Array; p: Float32Array; prop: Float32Array;
  /** The pose the present action began from, and how far the change has come. */
  from: Float32Array; fromP: Float32Array; blend: number; fade: number;
  /** Walking: position in the cycle of two steps, length of a step, pace. */
  phase: number; step: number; pace: number; /** The place in the cycle when somebody else keeps the count. */ lead: number | null;
  yaw: number; pitch: number; gazing: number; eyes: number; blink: number; nextBlink: number;
  /** Steering wheel angle while driving. */
  wheel: number;
  service?: { mix: number; reach: number; height: number; carrying: boolean };
  recline?: { back: number; heel: number };
  /** Seated on a moving saddle. Pose the limbs in the frame of the seat, then tilt with it. */
  saddle?: (pose: typeof seatedPose) => void;
  tilt?: () => void;
  /** Hands and things held now: bits of PART. */
  held: number;
  /** Soles of both feet in model space (right, left), for the soft shadows; the floor below the figure's origin; and how far forward of the middle of a seat it sits. */
  soles: Float32Array; floor: number; forward: number; rise: number; rail: number;
  breath: number; lap: number;
  /** Tilt of the ground along the length of a reclining guard. */
  slope: number;
}

export function newBody(look: Appearance): Body {
  const q = new Float32Array(BONES * 4); for (let i = 0; i < BONES; i++) q[i * 4 + 3] = 1;
  return {
    look, rest: REST[+look.female], action: 'stand', clock: look.offset, since: 10, q, p: new Float32Array([0, REST[0].hip, 0]), prop: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]),
    from: q.slice(), fromP: new Float32Array(3), blend: 1, fade: 0.4, phase: look.habit[0], step: 0.6, pace: 0, lead: null, yaw: 0, pitch: 0, gazing: 0, eyes: 0, blink: 0, nextBlink: 1 + look.habit[1] * 4,
    wheel: 0, held: 0, soles: new Float32Array(6), floor: 0, forward: 0, rise: 0, rail: 0, breath: 0, lap: 0, slope: 0,
  };
}

// ---- scratch pose ----
const Q = new Float64Array(BONES * 4), P = new Float64Array(3), O = new Float64Array(BONES * 3), T = new Float64Array(16), V = new Float64Array(3), PROP = new Float64Array(12);
let R: Rest = REST[0], G = 1, U = 1, B: Body;

function qset(i: number, x: number, y: number, z: number, w: number) { Q[i * 4] = x; Q[i * 4 + 1] = y; Q[i * 4 + 2] = z; Q[i * 4 + 3] = w; }
/** T[o..] = yaw about y, then pitch about x, then roll about z. */
function euler(o: number, yaw: number, pitch: number, roll: number) {
  const cy = cos(yaw / 2), sy = sin(yaw / 2), cx = cos(pitch / 2), sx = sin(pitch / 2), cz = cos(roll / 2), sz = sin(roll / 2);
  T[o] = cy * sx * cz + sy * cx * sz; T[o + 1] = sy * cx * cz - cy * sx * sz; T[o + 2] = cy * cx * sz - sy * sx * cz; T[o + 3] = cy * cx * cz + sy * sx * sz;
}
/** Q[i] = Q[a] * T[o]. */
function compose(i: number, a: number, o: number) {
  const ax = Q[a * 4], ay = Q[a * 4 + 1], az = Q[a * 4 + 2], aw = Q[a * 4 + 3], bx = T[o], by = T[o + 1], bz = T[o + 2], bw = T[o + 3];
  qset(i, aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz);
}
/** V = the vector turned by quaternion `i` of `q`. */
function turn(q: ArrayLike<number>, i: number, x: number, y: number, z: number) {
  const qx = q[i * 4], qy = q[i * 4 + 1], qz = q[i * 4 + 2], qw = q[i * 4 + 3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  V[0] = x + qw * tx + qy * tz - qz * ty; V[1] = y + qw * ty + qz * tx - qx * tz; V[2] = z + qw * tz + qx * ty - qy * tx;
}
/** Q[i] from the axes x and y of a frame (unit, at right angles). */
function frame(i: number, xx: number, xy: number, xz: number, yx: number, yy: number, yz: number) {
  const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx, tr = xx + yy + zz;
  if (tr > 0) { const s = sqrt(tr + 1) * 2; qset(i, (yz - zy) / s, (zx - xz) / s, (xy - yx) / s, s / 4); }
  else if (xx > yy && xx > zz) { const s = sqrt(1 + xx - yy - zz) * 2; qset(i, s / 4, (yx + xy) / s, (zx + xz) / s, (yz - zy) / s); }
  else if (yy > zz) { const s = sqrt(1 + yy - xx - zz) * 2; qset(i, (yx + xy) / s, s / 4, (zy + yz) / s, (zx - xz) / s); }
  else { const s = sqrt(1 + zz - xx - yy) * 2; qset(i, (zx + xz) / s, (zy + yz) / s, s / 4, (xy - yx) / s); }
}

// ---- building blocks ----
function pelvis(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0) { P[0] = x; P[1] = y; P[2] = z; euler(0, yaw, pitch, roll); qset(BONE.pelvis, T[0], T[1], T[2], T[3]); }
/** Relative to the pelvis. */
function chest(yaw: number, pitch: number, roll: number) { euler(0, yaw, pitch, roll); compose(BONE.chest, BONE.pelvis, 0); }
/** Relative to the chest. */
function head(yaw: number, pitch: number, roll = 0) { euler(0, yaw, pitch, roll); compose(BONE.head, BONE.chest, 0); }
const side = (s: number) => (s < 0 ? 0 : 3);
/** Where a joint is now: V. */
function chestAt() { const o = R.origin; turn(Q, BONE.pelvis, 0, o[4] - o[1], (o[5] - o[2]) * G); V[0] += P[0]; V[1] += P[1]; V[2] += P[2]; }
function shoulderAt(s: number) {
  chestAt(); const cx = V[0], cy = V[1], cz = V[2], o = R.origin;
  turn(Q, BONE.chest, s * R.shoulder[0] * G, R.shoulder[1] - o[4] + 0.003 * B.breath, R.shoulder[2] - o[5]); V[0] += cx; V[1] += cy; V[2] += cz;
}
function headAt() { chestAt(); const cx = V[0], cy = V[1], cz = V[2], o = R.origin; turn(Q, BONE.chest, 0, o[7] - o[4], o[8] - o[5]); V[0] += cx; V[1] += cy; V[2] += cz; }
function hipAt(s: number) { turn(Q, BONE.pelvis, s * R.hipX * G, 0, 0); V[0] += P[0]; V[1] += P[1]; V[2] += P[2]; }

/**
 * Two bones from `root` (in V) to a target, bending towards `pole`. Arms bend their elbows away from the pole's opposite,
 * legs their knees towards it. Sets the rotations of both bones.
 */
function reach(upper: number, l1: number, l2: number, tx: number, ty: number, tz: number, px: number, py: number, pz: number, leg: boolean) {
  const rx = V[0], ry = V[1], rz = V[2];
  let ax = tx - rx, ay = ty - ry, az = tz - rz, d = hypot(ax, ay, az);
  const most = (l1 + l2) * 0.999, least = abs(l1 - l2) + 0.01; ax /= d; ay /= d; az /= d; d = clamp(d, least, most);
  const along = (d * d + l1 * l1 - l2 * l2) / (2 * d), out = sqrt(max(0, l1 * l1 - along * along));
  // the bend direction: the pole without its part along the axis
  let k = px * ax + py * ay + pz * az, bx = px - k * ax, by = py - k * ay, bz = pz - k * az, n = hypot(bx, by, bz);
  if (n < 1e-4) { bx = 0; by = 0; bz = 1; k = az; bx -= k * ax; by -= k * ay; bz -= k * az; n = hypot(bx, by, bz) || 1; }
  bx /= n; by /= n; bz /= n;
  // the hinge is the same for both bones: for arms axis x bend, for legs bend x axis
  let hx = ay * bz - az * by, hy = az * bx - ax * bz, hz = ax * by - ay * bx; if (leg) { hx = -hx; hy = -hy; hz = -hz; }
  const ex = ax * along + bx * out, ey = ay * along + by * out, ez = az * along + bz * out;
  frame(upper, hx, hy, hz, -ex / l1, -ey / l1, -ez / l1);
  const fx = ax * d - ex, fy = ay * d - ey, fz = az * d - ez;
  frame(upper + 1, hx, hy, hz, -fx / l2, -fy / l2, -fz / l2);
}

/** An arm by its angles: forward, away from the body, twist about itself, bend of the elbow. The hand follows the forearm, bent by `wrist`. */
function arm(s: number, forward: number, out: number, twist: number, elbow: number, wrist = 0) {
  const a = s < 0 ? BONE.armR : BONE.armL;
  // out, then forward, then twist
  euler(0, 0, 0, s * out); euler(4, 0, -forward, 0); euler(8, s * twist, 0, 0);
  compose(a, BONE.chest, 0); T[0] = T[4]; T[1] = T[5]; T[2] = T[6]; T[3] = T[7]; compose(a, a, 0); T[0] = T[8]; T[1] = T[9]; T[2] = T[10]; T[3] = T[11]; compose(a, a, 0);
  euler(0, 0, -elbow, 0); compose(a + 1, a, 0);
  euler(0, 0, -wrist, 0); compose(a + 2, a + 1, 0);
}
/** The wrist goes to a point; the elbow keeps away from the body and a little back. The hand follows the forearm unless turned later. */
function armTo(s: number, x: number, y: number, z: number, poleX = 0.5, poleY = -1, poleZ = -0.45) {
  const a = s < 0 ? BONE.armR : BONE.armL; shoulderAt(s);
  reach(a, R.upper, R.fore, x, y, z, s * poleX, poleY, poleZ, false);
  Q.copyWithin((a + 2) * 4, (a + 1) * 4, (a + 2) * 4);
}
/** Turns a hand: yaw, pitch, roll in model space. An open hand at 0, 0, 0 hangs with its palm towards the body. */
function hand(s: number, yaw: number, pitch: number, roll: number) { const a = s < 0 ? BONE.handR : BONE.handL; euler(0, yaw, pitch, roll); qset(a, T[0], T[1], T[2], T[3]); }
/** A flat open hand, palm down, fingers towards `yaw` (0 = forward). */
function palmDown(s: number, yaw = 0) { const a = s < 0 ? BONE.handR : BONE.handL; frame(a, 0, s, 0, -sin(yaw), 0, -cos(yaw)); } // fingers are -y of the hand, the palm looks along -s x
function palmUp(s: number, yaw = 0) { const a = s < 0 ? BONE.handR : BONE.handL; frame(a, 0, -s, 0, -sin(yaw), 0, -cos(yaw)); }
/**
 * A closed hand around a handle: the middle of the grip at a point, the handle (towards the thumb) along one direction and
 * the back of the hand towards another. The arm follows.
 */
function grip(s: number, x: number, y: number, z: number, hx: number, hy: number, hz: number, bx: number, by: number, bz: number, poleX = 0.5, poleY = -1, poleZ = -0.3) {
  const a = s < 0 ? BONE.handR : BONE.handL;
  let n = hypot(hx, hy, hz); hx /= n; hy /= n; hz /= n;
  // grip axes: y = handle, x = s * (back of the hand), z completes; the hand bone is the grip turned by -90 degrees about x
  let k = bx * hx + by * hy + bz * hz; bx -= k * hx; by -= k * hy; bz -= k * hz; n = hypot(bx, by, bz) || 1; bx *= s / n; by *= s / n; bz *= s / n;
  const zx = by * hz - bz * hy, zy = bz * hx - bx * hz, zz = bx * hy - by * hx;
  // bone x = grip x, bone y = -grip z, bone z = grip y
  frame(a, bx, by, bz, -zx, -zy, -zz);
  const m = B.look.female ? 0.9 : 1, wx = x + (bx * 0.02 * s + hx * -0.041 + zx * -0.057) * m, wy = y + (by * 0.02 * s + hy * -0.041 + zy * -0.057) * m, wz = z + (bz * 0.02 * s + hz * -0.041 + zz * -0.057) * m;
  const qx = Q[a * 4], qy = Q[a * 4 + 1], qz = Q[a * 4 + 2], qw = Q[a * 4 + 3];
  armTo(s, wx, wy, wz, poleX, poleY, poleZ); qset(a, qx, qy, qz, qw);
}
/** A leg with its ankle at a point. `toes` > 0 points them down. */
function leg(s: number, x: number, y: number, z: number, yaw: number, toes: number, poleX = 0, poleY = 0.12, poleZ = 1) {
  const a = s < 0 ? BONE.thighR : BONE.thighL; hipAt(s);
  reach(a, R.hip - R.knee, R.knee - R.ankle, x, y, z, poleX + sin(yaw) * 0.3, poleY, poleZ, true);
  euler(0, yaw, toes, 0); qset(a + 2, T[0], T[1], T[2], T[3]);
}
/** The free bone: a place and yaw, pitch, roll. */
function free(x: number, y: number, z: number, yaw: number, pitch: number, roll: number) {
  euler(0, yaw, pitch, roll); const qx = T[0], qy = T[1], qz = T[2], qw = T[3];
  PROP[0] = 1 - 2 * (qy * qy + qz * qz); PROP[1] = 2 * (qx * qy - qz * qw); PROP[2] = 2 * (qx * qz + qy * qw); PROP[3] = x;
  PROP[4] = 2 * (qx * qy + qz * qw); PROP[5] = 1 - 2 * (qx * qx + qz * qz); PROP[6] = 2 * (qy * qz - qx * qw); PROP[7] = y;
  PROP[8] = 2 * (qx * qz - qy * qw); PROP[9] = 2 * (qy * qz + qx * qw); PROP[10] = 1 - 2 * (qx * qx + qy * qy); PROP[11] = z;
}
/** A point of the free bone in model space: V. */
function onProp(x: number, y: number, z: number) { V[0] = PROP[0] * x + PROP[1] * y + PROP[2] * z + PROP[3]; V[1] = PROP[4] * x + PROP[5] * y + PROP[6] * z + PROP[7]; V[2] = PROP[8] * x + PROP[9] * y + PROP[10] * z + PROP[11]; }

const OPEN = bit(PART.openR) | bit(PART.openL), FISTS = bit(PART.fistR) | bit(PART.fistL);

// ---- actions ----
/** Standing legs and trunk: weight wanders from one foot to the other. Returns the shift, -1 (right) to 1 (left). */
function standing(t: number, lean = 0, still = 1, drop = 0) {
  const h = B.look.habit, w = sin(t * 0.31 + h[2] * 6) + 0.45 * sin(t * 0.77 + h[3] * 6), shift = clamp(w * 1.5, -1, 1) * still, width = R.hipX * (0.95 + 0.5 * h[4]) * (B.look.female ? 0.85 : 1) * G;
  pelvis(0.024 * shift, R.hip - 0.003 - 0.004 * abs(shift) - drop, 0.006 * sin(t * 0.43) - lean * 0.12, 0.04 * sin(t * 0.19 + h[5]) * still, lean * 0.35, 0.035 * shift);
  chest(-0.03 * sin(t * 0.19 + h[5]) * still, 0.005 + 0.035 * h[6] + lean * 0.65 + 0.008 * B.breath, -0.05 * shift);
  head(0, -0.03 - lean * 0.3, 0.012 * shift);
  for (const s of [-1, 1]) leg(s, s * width, R.ankle, 0.015 * s * (h[7] - 0.5), s * (0.1 + 0.16 * h[4]), 0, s * 0.25, 0.1, 1);
  return shift;
}
function hanging(s: number, t: number, more = 0) {
  const h = B.look.habit;
  arm(s, 0.04 + 0.025 * sin(t * 0.6 + s) + more, (B.look.female ? 0.143 : 0.096) + 0.1 * (G - 0.9) + 0.02 * h[5], -0.25, 0.2 + 0.1 * h[6] + 0.03 * sin(t * 0.47 + s * 2), 0.12);
}

function stand(t: number) { standing(t); hanging(-1, t); hanging(1, t); head(0.1 * sin(t * 0.23 + B.look.habit[2] * 9) * smooth(sin(t * 0.11), 0.2, 0.8), -0.03, 0); return OPEN; }

function talk(t: number) {
  const h = B.look.habit; standing(t, 0, 0.7);
  for (const s of [-1, 1]) {
    // each hand speaks in bursts; one of them more than the other
    const lead = (s < 0) === (h[1] < 0.6) ? 1 : 0.55, on = smooth(sin(t * 0.83 + s * 1.7 + h[3] * 6) + 0.5 * sin(t * 0.37 + s), 0.25 - 0.5 * lead, 0.9), beat = sin(t * 5.3 + s) * 0.5 + 0.5 * sin(t * 3.1);
    arm(s, mix(0.05, 0.42, on), mix((B.look.female ? 0.14 : 0.09) + 0.1 * (G - 0.9), 0.22, on), mix(-0.25, 0.45 + 0.25 * sin(t * 1.3 + s), on), mix(0.22, 1.5 + 0.14 * beat, on), mix(0.12, -0.25 + 0.2 * beat, on));
  }
  head(0.07 * sin(t * 0.9), 0.02 + 0.06 * pulse(t % 3.7, 0.4, 0.7) + 0.03 * sin(t * 2.3) * smooth(sin(t * 0.5), 0, 1), 0.04 * sin(t * 0.6));
  return OPEN;
}

function wave(t: number) {
  standing(t, 0, 0.5); chest(0.04, 0.02, 0.05); head(0, -0.08, -0.03); hanging(1, t);
  // upper arm out to the side, forearm up, swinging about the elbow
  arm(-1, 0.25, 1.68, PI / 2, 1.42 + 0.36 * sin(t * 8.2), 0.1 * sin(t * 8.2 + 1));
  return OPEN;
}

function walk(_: number) {
  const b = B, h = b.look.habit, on = smooth(b.pace, 0.05, 0.5), c = b.phase, w = 2 * PI * c;
  const stride = 2 * b.step * U, D = 0.6, travel = stride * D * on, ahead = 0.36 * travel, toeOff = 1.08 * on, heel = 0.3 * on, L = (R.hip - R.ankle) * 0.992;
  // the hips are lowest when both feet are down and the front leg is straight, highest over the standing leg
  const low = min(R.hip - 0.02, 0.095 + sqrt(max(0.01, L * L - (ahead - 0.027) ** 2))), top = R.hip - 0.006 - 0.006 * h[6], base = (low + top) / 2, bounce = (top - low) / 2, sway = (b.look.female ? 0.9 : 1.1) * on;
  pelvis(0.02 * sway * sin(w - 0.4), base + bounce * cos(2 * w - 3.5), 0, -0.075 * on * cos(w) * (b.look.female ? 1.25 : 1), 0.03 + 0.03 * b.pace, 0.04 * sway * sin(w - 0.4));
  // the chest turns against the hips and stays level
  euler(0, 0.06 * on * cos(w), 0.05 + 0.03 * b.pace + 0.04 * h[6], -0.015 * sway * sin(w - 0.4)); qset(BONE.chest, T[0], T[1], T[2], T[3]);
  euler(0, 0, -0.02, 0); qset(BONE.head, T[0], T[1], T[2], T[3]);
  const width = (0.062 + 0.03 * h[4]) * G * (b.look.female ? 0.8 : 1);
  for (const s of [-1, 1]) {
    const p = frac(c + (s > 0 ? 0 : 0.5)), yaw = s * (0.07 + 0.1 * h[4]);
    let az: number, ay: number, toes: number;
    // the ankle over a foot that lies flat at f: turned about the heel when it lands, about the ball when it leaves
    const landed = (f: number, a: number) => { toes = a; if (a < 0) { ay = 0.083 * cos(a) - 0.055 * sin(a); az = f - 0.055 + 0.083 * sin(a) + 0.055 * cos(a); } else { ay = 0.083 * cos(a) + 0.125 * sin(a); az = f + 0.125 + 0.083 * sin(a) - 0.125 * cos(a); } };
    if (p < D) { const u = p / D; landed(ahead - u * travel, -heel * (1 - smooth(u, 0, 0.14)) + toeOff * smooth(u, 0.62, 1)); }
    else {
      const u = (p - D) / (1 - D), e = 0.5 - 0.5 * cos(PI * u);
      landed(ahead - travel, toeOff); const z0 = az!, y0 = ay!; landed(ahead, -heel);
      az = mix(z0, az!, e); ay = mix(y0, ay!, e) + 0.05 * on * sin(PI * u); toes = mix(toeOff, -heel, smooth(u, 0, 0.62));
    }
    leg(s, s * width, ay!, az!, yaw, toes!, s * 0.12, 0.1, 1);
    const swing = -s * cos(w) * on * (0.2 + 0.13 * h[5]) * (0.6 + 0.4 * min(1.6, b.pace)); // the left arm goes forward with the right leg
    arm(s, -0.03 + swing, (B.look.female ? 0.143 : 0.096) + 0.1 * (G - 0.9), -0.25, 0.2 + 0.5 * max(0, swing) + 0.1 * h[6], 0.1);
  }
  return OPEN;
}

/** Height of a counter top, and how far in front of the feet its edge is. */
const COUNTER = 0.95, EDGE = 0.2;

function cook(t: number) {
  const k = U, y = COUNTER * k;
  standing(t, 0.1, 0.35); head(0.06 * sin(t * 0.7), 0.42, 0);
  // the left hand shakes the pan now and then; the right stirs
  const toss = pulse(t % 6.1, 3.2, 1.6) * sin(t * 13) * 0.025;
  grip(1, 0.2, y + 0.075, (EDGE + 0.1) * k + toss, -0.15, 0.02, 1, 1, 0.25, 0);
  const a = t * 3.4, r = 0.05 + 0.02 * sin(t * 0.9);
  grip(-1, -0.05 + r * cos(a), y + 0.23 + 0.012 * sin(a * 2), (EDGE + 0.2) * k + r * sin(a), 0.45, -0.75, 0.55, -1, 0.2, 0.2);
  return FISTS | bit(PART.cookware);
}

function mixing(t: number) {
  const k = U, y = COUNTER * k, loop = B.service?.mix ?? t % 9.5;
  standing(t, 0.02, 0.4);
  // shake beside the shoulder, pour over the counter, rest
  const shake = smooth(loop, 0.3, 1) * (1 - smooth(loop, 4.6, 5.2)), pour = pulse(loop, 5.2, 2.6), beat = sin(t * 27) * shake;
  const x = mix(0, -0.12, shake) + pour * 0.02, yy = mix(y + 0.14, R.shoulder[1] - 0.02, shake) + pour * 0.1 + beat * 0.035, z = mix(EDGE + 0.1, 0.24, shake) * k + pour * 0.06 + beat * 0.03;
  free(x, yy, z, 0.3 * shake, mix(0, -0.75, shake) + pour * 1.9 + beat * 0.12, mix(0, 0.5, shake));
  // one hand at each end of the shaker
  onProp(-0.035, 0.03, 0.012); const ax = V[0], ay = V[1], az = V[2]; armTo(-1, ax, ay + 0.06, az - 0.02); hand(-1, 1.2, -0.5 - 0.7 * shake - pour, 0);
  onProp(0.035, -0.045, 0.012); armTo(1, V[0], V[1] + 0.04, V[2] - 0.03); hand(1, -1.2, -0.6 - 0.5 * shake - pour * 0.6, 0);
  head(0.1 * shake - 0.05, 0.1 + 0.25 * pour + 0.1 * (1 - shake), 0);
  return OPEN | bit(PART.shaker);
}

function wipe(t: number) {
  const k = U, y = COUNTER * k, a = t * 2.1, x = -0.12 + 0.22 * sin(a), z = (EDGE + 0.17) * k + 0.07 * sin(a * 2 + 0.8);
  const lean = 0.16 + 0.05 * sin(a * 2);
  standing(t, lean, 0.3); chest(-0.1 * sin(a) - 0.08, 0.035 + lean * 0.65, 0.03 * sin(a)); head(-0.15 * sin(a - 0.4), 0.3, 0);
  armTo(-1, x, y + 0.045, z, 0.8, -0.6, -0.5); palmDown(-1, 0.25 - 0.5 * sin(a));
  armTo(1, 0.24, y + 0.03, (EDGE + 0.06) * k, 0.8, -0.7, -0.5); palmDown(1, -0.3);
  return OPEN | bit(PART.cloth);
}

function serve(t: number) {
  if (B.service) {
    const r = B.service.reach;
    standing(t, .05 + .34*r, .25);
    grip(-1, -.12*U, B.service.height*U, (.32 + .39*r)*U, 0, 1, 0, -1, 0, -.1);
    hanging(1, t); head(-.14, .32, 0);
    return bit(PART.fistR) | bit(PART.openL);
  }
  const k = U, loop = t % 7.3, give = pulse(loop, 3.4, 2.6), lean = 0.12 * give;
  standing(t, lean, 0.3);
  // the tray rides on the left hand, level whatever the trunk does
  const ty = R.shoulder[1] - 0.13 + 0.004 * B.breath - lean * 0.08, tz = 0.22 + lean * 0.1;
  free(0.25, ty, tz, 0.2, 0, 0);
  armTo(1, 0.25, ty - 0.03, tz - 0.035, 0.3, -1, -0.5); palmUp(1, 0.1);
  // the right hand takes a glass from the tray and sets it on the counter
  const take = pulse(loop, 2.6, 1.3), down = smooth(loop, 3.9, 4.6) * (1 - smooth(loop, 5.4, 6.2));
  if (take + down > 0.01) { armTo(-1, mix(mix(-0.2, 0.12, take), -0.14, down), mix(mix(R.shoulder[1] - 0.52, ty + 0.12, take), COUNTER * k + 0.12, down), mix(mix(0.1, tz, take), (EDGE + 0.2) * k, down)); hand(-1, 0.9, -1.2, 0); } else hanging(-1, t);
  head(-0.2 * down, 0.05 + 0.25 * down, 0);
  return OPEN | bit(PART.tray);
}

/** Seated legs and trunk. The origin is the middle of the seat; the floor is `B.floor` below it. */
function seated(t: number, lean: number, feet = 0.4, spread = 1, back = -0.05) {
  const h = B.look.habit, k = U, f = B.floor * k; back += B.forward * k; feet += B.forward * k;
  pelvis(0, 0.088 + B.rise * k, back, 0.03 * sin(t * 0.17 + h[2] * 6), -0.1 + lean * 0.5, 0);
  chest(-0.03 * sin(t * 0.17 + h[2] * 6), 0.1 + lean * 0.5 + 0.03 * h[6] + 0.008 * B.breath, 0.01 * sin(t * 0.29));
  head(0, -0.02 - lean * 0.4, 0);
  for (const s of [-1, 1]) {
    if (B.rail) {
      // Rotate about the point of contact under the arch.
      const toes = B.rail > 0.21 ? 0.12 : 0.43, arch = B.rail > 0.21 ? -0.047 : 0.035;
      leg(s, s * 0.085, f + R.ankle * cos(toes) + arch * sin(toes), B.rail * k + R.ankle * sin(toes) - arch * cos(toes), s * 0.08, toes, s * 0.06, 1, 0.5);
    } else {
      const toes = B.action === 'drive' ? 0 : clamp((-f - 0.442) * 6.4, 0, 0.86);
      const ankle = R.ankle * cos(toes) + 0.163 * sin(toes);
      leg(s, s * (0.1 + 0.05 * h[4]) * spread * G, f + ankle, feet * k + 0.04 * s * (h[7] - 0.5), s * 0.12, toes, s * 0.15, 1, 0.5);
    }
  }
}

function sit(t: number) {
  const h = B.look.habit;
  seated(t, 0.02 * sin(t * 0.21));
  // hands on the thighs
  for (const s of [-1, 1]) { armTo(s, s * (0.1 + 0.03 * h[5]) * G, (0.185 - (B.rail ? 0.058 : 0)) * G ** 0.5 + B.rise * U, B.forward * U + 0.12 + 0.05 * h[6] * (s + 1), 0.9, -0.4, -0.8); palmDown(s, -s * 0.35); }
  head(0.12 * sin(t * 0.21 + h[2] * 9) * smooth(sin(t * 0.13), 0, 0.8), -0.02, 0);
  return OPEN;
}

function eat(t: number) {
  const k = U, h = B.look.habit, table = 0.3 * k, loop = (t * (0.85 + 0.3 * h[5])) % 5.6;
  // fork from the plate to the mouth and back, a pause to chew
  const up = smooth(loop, 0.9, 1.7) * (1 - smooth(loop, 2.2, 3.0)), chew = smooth(loop, 2.3, 2.8) * (1 - smooth(loop, 4.6, 5.2)), lean = 0.1 + 0.07 * up;
  seated(t, lean, 0.32, 0.9); headAt(); const mx = V[0], my = V[1] + 0.012, mz = V[2] + 0.085;
  const poke = pulse(loop, 0.2, 0.7) * 0.03;
  grip(-1, mix(-0.1, mx - 0.056, up), mix(table + 0.1 - poke, my - 0.021, up), mix(0.33 * k, mz + 0.126, up), mix(0.1, 0.4, up), mix(-0.6, 0.15, up), mix(0.75, -0.9, up), -1, mix(0.6, 0.1, up), 0.3, 0.9, -0.8, -0.3);
  grip(1, 0.15, table + 0.065, 0.3 * k, -0.25, -0.25, 0.9, 1, 0.8, 0, 0.8, -0.6, -0.5);
  head(-0.04 * up, 0.24 - 0.1 * up + 0.025 * sin(t * 14) * chew, 0.02 * sin(t * 7) * chew);
  return FISTS | bit(PART.cutlery);
}

const seatedPose = { pelvis, chest, head, grip, leg };
/** The steering wheel relative to the driver's place: see DRIVER_SEAT and steeringHub in assets/buggy.ts. */
const HUB = [0, 0.298, 0.423], TILT = 0.85, RIM = 0.163;
function drive(t: number) {
  if (B.saddle) { B.saddle(seatedPose); return FISTS; }
  const k = U;
  B.floor = -0.43;
  seated(t, 0.0, 0.42, 1.1, 0);
  const turnTo = clamp(B.wheel, -0.9, 0.9);
  for (const s of [-1, 1]) {
    // a point of the rim and its tangent, in the plane of the wheel tilted back by TILT
    const a = turnTo + s * 0.18, rx = s * RIM * cos(a), ry = s * RIM * sin(a), tx = -sin(a), ty = cos(a);
    const cx = cos(TILT), sx = sin(TILT), px = rx, py = ry * cx, pz = ry * sx, hx = tx, hy = ty * cx, hz = ty * sx;
    // the back of the hand looks away from the hub
    grip(s, (HUB[0] + px) * k, (HUB[1] + py) * k, (HUB[2] + pz) * k, hx, hy, hz, s * px, s * py, s * pz, 0.6, -1, -0.4);
  }
  head(0.5 * clamp(B.wheel / 3, -0.6, 0.6) + 0.02 * sin(t * 1.8), 0.02, 0);
  return FISTS;
}

/** Lying on a lounger whose back, hinged 0.245 m behind the middle, is raised by 0.5 rad. */
function lying(t: number, raise: number) {
  const h = B.look.habit, k = U, back = (B.recline?.back ?? .5) + raise;
  pelvis(0, 0.1 * G, -0.13 * k, 0, -PI / 2 + 0.16, 0);
  euler(0, 0, -PI / 2 + back - 0.04 + 0.006 * B.breath, 0); qset(BONE.chest, T[0], T[1], T[2], T[3]);
  euler(0, 0.25 * sin(t * 0.07 + h[2] * 6) * (1 - raise * 3), -PI / 2 + back + 0.12, 0); qset(BONE.head, T[0], T[1], T[2], T[3]);
  for (const s of [-1, 1]) {
    // one knee up for some
    const up = (s < 0) === (h[3] < 0.5) && h[4] > 0.45 ? 1 : 0, far = (0.76 - 0.2 * up) * k + 0.03 * s * h[5];
    leg(s, s * (0.1 + 0.05 * h[6]) * G, 0.065 + 0.02 * up + (B.recline?.heel ?? 0), far, s * 0.2, -PI / 2 + 0.35 + 0.6 * up, s * 0.2, 1, 0.1);
  }
}
function lie(t: number) {
  const h = B.look.habit; lying(t, 0);
  for (const s of [-1, 1]) {
    if ((s > 0) === (h[1] < 0.5) && h[6] > 0.4) { chestAt(); armTo(s, s * 0.05, V[1] + 0.14, V[2] + 0.2, 1, 0.3, 0.2); palmDown(s, -s * 1.2); } // a hand on the belly
    else { armTo(s, s * (0.27 + 0.03 * G), 0.07, 0.1 * U, 1, 0.1, -0.2); palmDown(s, 0); }
  }
  return OPEN;
}
function read(t: number) {
  lying(t, 0.12);
  // the book stands on the belly, tilted towards the face
  headAt(); const hy = V[1], hz = V[2], flip = pulse(t % 23, 19, 1.6);
  const by = hy - 0.06, bz = hz + 0.37;
  free(0, by, bz, PI, -0.5, 0);
  for (const s of [-1, 1]) { const lift = s < 0 ? flip : 0; onProp(-s * 0.13 * (1 - lift * 0.7), -0.1 + 0.12 * lift, 0.02 + 0.03 * lift); grip(s, V[0], V[1], V[2], -s * 0.4, 0.8, -0.6, s, -0.2, 0.9, 0.9, -1, 0.3); }
  euler(0, 0.04 * sin(t * 0.4), -PI / 2 + 0.62 + 0.5, 0); qset(BONE.head, T[0], T[1], T[2], T[3]);
  return FISTS | bit(PART.book);
}

// ---- resort staff on night duty ----
const watch = bit(PART.fistR) | bit(PART.openL);
function lantern(x: number, y: number, z: number, yaw: number, pitch: number) {
  // The lens points along the handle, with the knuckles on the outside.
  grip(-1,x,y,z,sin(yaw)*cos(pitch),-sin(pitch),cos(yaw)*cos(pitch),-.52*cos(yaw),-.85,.52*sin(yaw),1,-.46,-.25);
}
function patrol(t: number) {
  walk(t);
  // The torch stays on the line of his body: the light and the fan on the ground start and point there (raid/guards). Only his eyes wander.
  const look = .29*sin(1.24*t)+.06*sin(2.23*t), w = B.phase*2*PI;
  lantern(-.185,1.19+.012*sin(2*w)+.008*B.breath,.325+.012*cos(w),0,.185);
  head(look*.83,.055,.014*sin(t));
  return watch;
}

function chase(t: number) {
  const b = B, w = 2*PI*b.phase, stride = 2*b.step*U, down = .314, span = stride*down;
  const fore = .38*span, width = .07*G;
  // Brief single support, then an airborne interval. Keep the ball of the
  // shoe stationary while the heel rises, before folding the trailing leg.
  pelvis(.012*sin(w),.819-.042*cos(2*w-1.97),0,-.128*cos(w),.19,.038*sin(w));
  chest(.25*cos(w),.13,-.053*sin(w));
  head(-.08*cos(w),-.26);
  for(const s of [-1,1]) {
    const p = frac(b.phase+(s>0 ? 0 : .5)), u = clamp((p-down)/(1-down),0,1);
    const lift = sin(PI*u), toes = 1.06*smooth(p,.15,down)*(1-smooth(u,.2,.86))+.4*pulse(u,.035,.4);
    const z = fore-stride*min(p,down)+span*smooth(u,.18,.93);
    const roll = p<down ? toes : 1.06*(1-smooth(u,0,.78));
    const ball = B.look.female ? .15 : .167;
    const height = R.ankle*cos(roll)+ball*sin(roll)+lift*(.122+.134*(1-u));
    leg(s,s*width,height,z+R.ankle*sin(roll)+ball*(1-cos(roll)),0,toes,s*.09,.24,1);
  }
  arm(1,-.18-.72*cos(w),.18,-.32,1.43-.22*cos(w),.04);
  lantern(-.19+.04*cos(w),1.108+.067*cos(w)+.029*sin(2*w),.345+.098*cos(w),.057*sin(w),.16-.066*cos(w));
  return bit(PART.fistR) | bit(PART.fistL);
}
function alert(t: number) {
  const call = pulse(B.since,0,.52);
  standing(t,.135,.18,.026);
  chest(-.27,.08,.015); head(.27,-.22-.1*call);
  lantern(-.215,1.22,.33,.08,.13);
  armTo(1,.085,1.377+.046*call,.572,.68,-1,-.2);
  hand(1,-.16,-1.67,-.06);
  return FISTS;
}
function cuff(t: number) {
  const u = B.since/.8, step = smooth(u,0,.49), close = smooth(u,.4,.92);
  pelvis(.028*step,.826-.079*step,.176*step,-.13,.21);
  chest(.074,.18+.088*step,0); head(.04,-.25,.025);
  leg(-1,-.142,R.ankle,-.09,0,0);
  leg(1,.139,R.ankle+.087*pulse(u,0,.49),.42*step,.085,0);
  const y = 1.08+.018*B.breath+.046*close, z = .43+.33*step+.036*close;
  armTo(1,.26-.158*close,y,z,.9,-1,-.35);
  hand(1,-.18,-1.5,0);
  lantern(-.26+.146*close,y,z,.02,.43+.45*close);
  return watch;
}
function hit(t: number) {
  const u = pulse(B.since,-.065,.38), s = B.look.habit[3]<.5 ? -1 : 1;
  standing(t,-.23*u,.1,.068*u);
  chest(.28*s*u,-.21*u,.12*s*u); head(-.21*s*u,.26*u);
  arm(1,.145+.42*u,.16+.21*u,-.38,.32+1.05*u);
  lantern(-.2-.118*u,1.19+.115*u,.316-.154*u,-.37*u,.19-.52*u);
  return watch;
}
export function fallYaw(b: Body) {
  const h = b.look.habit;
  return (h[2]>.5 ? -1 : 1)*(.61+.43*h[5]);
}
function fall() {
  const h = B.look.habit, yaw = fallYaw(B), s = Math.sign(yaw);
  const t = B.since/(.97+.19*h[0]), buckle = smooth(t,0,.38), sink = smooth(t,.16,.68), settle = smooth(t,.44,.96);
  const turn = yaw*smooth(t,.12,.85), c = cos(turn), d = sin(turn);
  const y = .867-.229*buckle-(.638-.122*G-.29*B.slope)*sink, z = -.29*sink;
  const pitch = (-PI/2+B.slope)*settle, side = .35*s*pulse(t,.08,.78);
  pelvis(d*z,y,c*z, turn,pitch-.26*buckle*(1-settle),side*.42);
  chest(0,.48*buckle*(1-settle)+.012*settle,side*.53);
  head(s*(.13+.21*h[1])*settle,.09*settle-.16*pulse(t,.14,.53),0);
  for(const a of [-1,1]) {
    const spread = smooth(t,.28,.92), across = a*(.123+.077*h[a<0?4:6]*spread);
    const length = .788+.008*h[7]-.024*Number(a===s);
    const f = z*spread+length*spread, lift = smooth(t,.21,.56)*(1-settle);
    const height = R.ankle+.081*lift-.011*settle-B.slope*length*settle;
    leg(a,c*across+d*f,height,c*f-d*across,turn+a*.24*settle,-1.26*settle,
      d*(1-sink)+.15*a,.14+sink,c*(1-sink));
    const u = smooth(t,.18,.95), x = a*(.262+.096*h[a<0?5:7]*u), handZ = z+.22*(1-u)+(.05+.14*h[2])*u;
    armTo(a,c*x+d*handZ,y+.224*(1-u)-.08*u,d*-x+c*handZ,1,-1+.94*u,-.42+.36*u);
    // Gradually open the palm towards the sky as the elbow settles.
    const angle = turn+a*.19, roll = a*u*PI/2;
    frame(a<0 ? BONE.handR : BONE.handL,cos(angle)*cos(roll),-sin(roll),-sin(angle)*cos(roll),-sin(angle),0,-cos(angle));
  }
  return OPEN;
}

const ACTIONS: Record<Action, (t: number) => number> = { stand, talk, wave, walk, cook, mix: mixing, wipe, serve, sit, eat, drive, lie, read,
  patrol, chase, alert, cuff, hit, fall };
/** How much of the head an action leaves to the gaze. */
const GAZE: Record<Action, number> = { stand: 1, talk: 1, wave: 1, walk: 0.8, cook: 0.35, mix: 0.6, wipe: 0.4, serve: 0.8, sit: 1, eat: 0.4, drive: 0.6, lie: 0.7, read: 0.15, patrol: 0.6, chase: 0.8, alert: 1, cuff: 0.8, hit: 0.3, fall: 0 };
const SLOW: Partial<Record<Action, number>> = { sit: 0.7, eat: 0.6, drive: 0.6, lie: 0.9, read: 0.9 };

/**
 * Advances one figure by `dt` and leaves its pose in `b.q`, `b.p`, `b.prop`. `moved`: metres covered since the last call.
 * `shift`: where the figure stood before, seen from where it stands now (x, z, angle), when its action has just changed.
 * `gaze`: the point to look at in model space, or null.
 */
export function animate(b: Body, action: Action, dt: number, speed: number, moved: number, turned: number, gaze: [number, number, number] | null, shift: [number, number, number, number] | null) {
  B = b; R = b.rest; G = b.look.girth; U = 1 / b.look.scale;
  if (action !== b.action) {
    b.from.set(b.q); b.fromP.set(b.p); b.blend = 0; b.fade = max(SLOW[action] ?? 0.4, SLOW[b.action] ?? 0.4);
    if (action==='hit' || action==='fall' || action==='alert' || action==='cuff' || action==='chase' || action==='patrol')
      b.fade = action==='hit' ? .09 : .18;
    if (shift) {
      // carry the old pose into the new frame of the figure
      const [x, y, z, a] = shift, c = cos(a), s = sin(a), px = b.fromP[0], pz = b.fromP[2], hw = cos(a / 2), hy = sin(a / 2);
      b.fromP[0] = x + c * px + s * pz; b.fromP[1] += y; b.fromP[2] = z - s * px + c * pz;
      for (let i = 0; i < BONES; i++) { const f = b.from, qx = f[i * 4], qy = f[i * 4 + 1], qz = f[i * 4 + 2], qw = f[i * 4 + 3]; f[i * 4] = hw * qx + hy * qz; f[i * 4 + 1] = hw * qy + hy * qw; f[i * 4 + 2] = hw * qz - hy * qx; f[i * 4 + 3] = hw * qw - hy * qy; }
    } else b.blend = 1;
    b.action = action; b.since = 0;
    if (action !== 'sit' && action !== 'eat' && action !== 'drive') b.floor = 0; else if (b.floor > -0.2) b.floor = -0.45;
  }
  b.clock += dt; b.since += dt; b.blend = min(1, b.blend + dt / b.fade);
  b.breath = sin(b.clock * (1.5 + 0.4 * b.look.habit[3]));
  b.pace += (speed * U - b.pace) * min(1, dt * 6);
  const want = clamp(0.37 + 0.27 * b.pace, 0.3, 0.95) * (b.look.female ? 0.95 : 1) * (0.93 + 0.14 * b.look.habit[2]);
  if (action==='chase') b.step = (1.18+.082*b.look.habit[2])*b.look.scale;
  else if (action==='patrol') {
    // longer steps the faster he goes; at the usual pace and below as it always was. It changes slowly, so that no foot slides
    const step = (.632+.07*b.look.habit[2])*b.look.scale*clamp(sqrt(b.pace/U/1.3),1,1.3);
    b.step = b.since<=dt ? step : b.step+(step-b.step)*min(1,dt*2.5);
  }
  else b.step += (want - b.step) * min(1, dt * 3);
  if (action === 'walk' || action === 'patrol' || action === 'chase') b.phase = frac(b.phase + (moved > 1e-5 && moved < 1 ? moved : speed * dt) / (2 * b.step));
  if (b.lead !== null) b.phase = frac(b.lead);
  if (action === 'drive') { const d = speed * dt, steer = d > 0.003 ? clamp(Math.atan((1.65 * turned) / d), -0.6, 0.6) : 0; b.wheel += (-5.5 * steer - b.wheel) * min(1, dt * 5); }

  Q.fill(0); for (let i = 0; i < BONES; i++) Q[i * 4 + 3] = 1;
  PROP.fill(0); PROP[0] = PROP[5] = PROP[10] = 1;
  let held = ACTIONS[action](b.clock);
  if ((action === 'walk' || action === 'stand') && b.service?.carrying) {
    grip(-1, -.12*U, b.service.height*U, .32*U, 0, 1, 0, -1, 0, -.1);
    held = bit(PART.fistR) | bit(PART.openL);
  }
  // things appear with the action; hands change in the middle of the change
  const hands = OPEN | FISTS; b.held = b.service?.carrying || b.blend > 0.5 || !(b.held & hands) ? held : (held & ~hands) | (b.held & hands);
  Q.copyWithin(BONE.irisR * 4, BONE.head * 4, BONE.head * 4 + 4); Q.copyWithin(BONE.irisL * 4, BONE.head * 4, BONE.head * 4 + 4);

  // the head turns to what the figure looks at, as far as a neck goes; the eyes do the rest
  const share = GAZE[action];
  let yaw = 0, pitch = 0;
  if (gaze) {
    headAt(); const dx = gaze[0] - V[0], dy = gaze[1] - V[1] - 0.09, dz = gaze[2] - V[2], c = BONE.chest;
    // into the frame of the chest: turn by its inverse
    Q[c * 4 + 3] = -Q[c * 4 + 3]; turn(Q, c, dx, dy, dz); Q[c * 4 + 3] = -Q[c * 4 + 3];
    yaw = atan2(V[0], V[2]); pitch = -atan2(V[1], hypot(V[0], V[2]));
    if (abs(yaw) > 2.4) yaw = 0; // straight behind: do not try
  }
  const k = min(1, dt * 5);
  b.gazing += ((gaze ? share : 0) - b.gazing) * k;
  b.yaw += (clamp(yaw, -1.15, 1.15) - b.yaw) * k; b.pitch += (clamp(pitch, -0.5, 0.6) - b.pitch) * k;
  const idle = 0.3 * sin(b.clock * 0.9 + b.look.habit[1] * 7) * smooth(sin(b.clock * 0.37), 0.3, 0.9);
  b.eyes += (clamp(gaze ? yaw - b.yaw : idle, -0.42, 0.42) - b.eyes) * min(1, dt * 14);
  if (b.gazing > 0.01) {
    euler(0, b.yaw, b.pitch, 0); const h = BONE.head, ox = Q[h * 4], oy = Q[h * 4 + 1], oz = Q[h * 4 + 2], ow = Q[h * 4 + 3];
    compose(h, BONE.chest, 0);
    let g = b.gazing; if (ox * Q[h * 4] + oy * Q[h * 4 + 1] + oz * Q[h * 4 + 2] + ow * Q[h * 4 + 3] < 0) g = -g;
    const a = 1 - b.gazing; Q[h * 4] = ox * a + Q[h * 4] * g; Q[h * 4 + 1] = oy * a + Q[h * 4 + 1] * g; Q[h * 4 + 2] = oz * a + Q[h * 4 + 2] * g; Q[h * 4 + 3] = ow * a + Q[h * 4 + 3] * g;
  }
  b.nextBlink -= dt; if (b.nextBlink < 0) b.nextBlink = 2.2 + 4 * frac(b.clock * 7.13);
  b.blink = smooth(b.nextBlink, 0, 0.135) * (1 - smooth(b.nextBlink, 0.154, 0.223));

  if (action==='fall') {
    b.blink = smooth(b.since,.07,.27);
    b.breath *= 1-smooth(b.since,.05,.6);
  }

  const lap = action === 'sit' || action === 'eat' || action === 'drive' || action === 'lie' || action === 'read';
  b.lap += (Number(lap) - b.lap) * (b.blend === 1 ? 1 : min(1, dt * 8));

  // blend from where the action began
  const e = b.blend, f = e * e * (3 - 2 * e), q = b.q;
  for (let i = 0; i < BONES; i++) {
    const o = i * 4; let x = Q[o], y = Q[o + 1], z = Q[o + 2], w = Q[o + 3];
    if (f < 1 && !(b.service?.carrying && i >= BONE.armR && i <= BONE.handR)) {
      const fx = b.from[o], fy = b.from[o + 1], fz = b.from[o + 2], fw = b.from[o + 3], g = fx * x + fy * y + fz * z + fw * w < 0 ? -f : f, a = 1 - f;
      x = fx * a + x * g; y = fy * a + y * g; z = fz * a + z * g; w = fw * a + w * g;
    }
    const n = 1 / (hypot(x, y, z, w) || 1); q[o] = x * n; q[o + 1] = y * n; q[o + 2] = z * n; q[o + 3] = w * n;
  }
  for (let i = 0; i < 3; i++) b.p[i] = f < 1 ? mix(b.fromP[i], P[i], f) : P[i];
  b.prop.set(PROP);
  b.tilt?.();
}

/**
 * Writes the figure into `out` at `at`: per bone three rows of a 3 x 4 matrix that takes a vertex of the rest pose to model
 * space. Also fills `b.soles`.
 */
export function skin(b: Body, out: Float32Array, at: number) {
  const r = b.rest, o = r.origin, q = b.q, g = b.look.girth, gz = g * (1 + 0.3 * (g - 1));
  // origins of all bones from the rotations
  const set = (i: number, parent: number, x: number, y: number, z: number) => { turn(q, parent, x, y, z); O[i * 3] = V[0] + O[parent * 3]; O[i * 3 + 1] = V[1] + O[parent * 3 + 1]; O[i * 3 + 2] = V[2] + O[parent * 3 + 2]; };
  O[0] = b.p[0]; O[1] = b.p[1]; O[2] = b.p[2];
  set(BONE.chest, BONE.pelvis, 0, o[4] - o[1], (o[5] - o[2]) * g);
  O[BONE.chest * 3 + 1] += 0.002 * b.breath;
  set(BONE.head, BONE.chest, 0, o[7] - o[4], o[8] - o[5]);
  for (const s of [-1, 1]) {
    const a = s < 0 ? BONE.armR : BONE.armL, l = s < 0 ? BONE.thighR : BONE.thighL;
    set(a, BONE.chest, s * r.shoulder[0] * g, r.shoulder[1] - o[4] + 0.003 * b.breath, r.shoulder[2] - o[5]); set(a + 1, a, 0, -r.upper, 0); set(a + 2, a + 1, 0, -r.fore, 0);
    set(l, BONE.pelvis, s * r.hipX * g, 0, 0); set(l + 1, l, 0, r.knee - r.hip, 0); set(l + 2, l + 1, 0, r.ankle - r.knee, 0);
    turn(q, l + 2, 0, -r.ankle, 0.04); b.soles[side(s)] = V[0] + O[(l + 2) * 3]; b.soles[side(s) + 1] = V[1] + O[(l + 2) * 3 + 1]; b.soles[side(s) + 2] = V[2] + O[(l + 2) * 3 + 2];
  }
  const limb = g ** 0.8, fine = g ** 0.35;
  for (let i = 0; i < BONES; i++) {
    const k = at + i * 12;
    if (i === BONE.prop) { out.set(b.prop, k); continue; }
    const iris = i === BONE.irisR || i === BONE.irisL, j = iris ? BONE.head : i, x = q[j * 4], y = q[j * 4 + 1], z = q[j * 4 + 2], w = q[j * 4 + 3];
    // cross-section: trunk by girth, limbs less, hands, feet and head hardly
    // A single pair of hands, including held objects, in the larger rest
    // frame. Scale around the wrist just as grip() scales the handle offset.
    const hand = i === BONE.handR || i === BONE.handL;
    const scale = hand && b.look.female ? 0.9 : 1;
    const sx = i <= BONE.chest ? g : i === BONE.armR || i === BONE.armL || i === BONE.thighR || i === BONE.thighL ? limb : i === BONE.foreR || i === BONE.foreL || i === BONE.shinR || i === BONE.shinL ? fine : scale;
    const sz = i === BONE.pelvis ? gz : i === BONE.chest ? gz * (1 + 0.012 * b.breath) : sx;
    let m0 = (1 - 2 * (y * y + z * z)) * sx; const m1 = 2 * (x * y - z * w) * scale, m2 = 2 * (x * z + y * w) * sz;
    let m4 = 2 * (x * y + z * w) * sx; const m5 = (1 - 2 * (x * x + z * z)) * scale, m6 = 2 * (y * z - x * w) * sz;
    let m8 = 2 * (x * z - y * w) * sx; const m9 = 2 * (y * z + x * w) * scale, m10 = (1 - 2 * (x * x + y * y)) * sz;
    const rx = (hand ? REST[0].origin : o)[j * 3], ry = o[j * 3 + 1], rz = o[j * 3 + 2]; let tx = 0, ty = 0, tz = 0;
    if (iris) {
      // slide over the curved eye, as in shared/person.ts: a shift sideways, and a shear that keeps the iris on the surface
      const s = i === BONE.irisR ? -1 : 1, dx = 12 * sin(b.eyes), shear = -0.064 * dx, ax = dx * 0.001, az = (-s * 0.43 * dx - 0.032 * dx * dx + 0.064 * dx * 32 * s) * 0.001;
      tx = m0 * ax + m2 * az; ty = m4 * ax + m6 * az; tz = m8 * ax + m10 * az;
      m0 += shear * m2; m4 += shear * m6; m8 += shear * m10;
    }
    out[k] = m0; out[k + 1] = m1; out[k + 2] = m2; out[k + 3] = O[j * 3] + tx - (m0 * rx + m1 * ry + m2 * rz);
    out[k + 4] = m4; out[k + 5] = m5; out[k + 6] = m6; out[k + 7] = O[j * 3 + 1] + ty - (m4 * rx + m5 * ry + m6 * rz);
    out[k + 8] = m8; out[k + 9] = m9; out[k + 10] = m10; out[k + 11] = O[j * 3 + 2] + tz - (m8 * rx + m9 * ry + m10 * rz);
  }
}
