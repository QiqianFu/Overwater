/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { day } from '../../world/daylight';
import { CAMERA_ONLY } from '../../world/chunks';
import { AT, FINGERS, FORE, THUMB_BASE, THUMB_R, UPPER, type Pose, type Side } from './pose';

type N = any;
const { Fn, vec2, normalView, positionView, diffuseColor, attribute, dot, float, int, mix, smoothstep, transformNormalToView, uniform, uniformArray, varying, vec3, vec4 } = TSL as N;
const V = THREE.Vector3, { sin, cos, PI } = Math;
const { lerp, smoothstep: ease, clamp } = THREE.MathUtils;
const tan = new THREE.Color(0xc58b6b), flush = new THREE.Color(0xc66958), inner = new THREE.Color(0xeab08e);
const nail = new THREE.Color(0xd39082), edge = new THREE.Color(0xf5ceae);
const braid = [0x0e4b55, 0x238080, 0xdeb37c, 0x164954].map((h) => new THREE.Color(h));
const bead = new THREE.Color(0xb5e1e5);

/** Joints of one hand: shoulder, elbow, wrist, then four for each digit (the last is its tip). */
export const JOINTS = 23, SHOULDER = 0, ELBOW = 1, WRIST = 2, digitJoint = (i: number, j: number) => 3 + i * 4 + j;

// Cross sections in mm. T points towards the thumb, N into a grasp, F along the hand.
// The two arcs have different densities: six spans on the pad of a digit, ten over its nail.
const PALM = 18, SIDES = 52;
const sections = [
  [-FORE, 36, 34, -2, -1], [-259, 36.6, 34.6, -1.5, -1], [-252, 36, 34, -1, 0], [-235, 38, 35, 1, 1],
  [-213, 41, 37, 2, 2], [-188, 42, 37, 3, 2], [-162, 41, 35, 3, 1],
  [-135, 38, 32, 2, 0], [-108, 35, 29, 1, 0], [-82, 32, 26, 0, 0],
  [-63, 30.7, 24, 0, 0], [-50, 30.4, 23, 0, 0], [-37, 29, 21, 0, 0],
  [-26, 28, 19.8, 0, 0], [-18, 28, 19.3, 0, 0], [-12, 28, 19, 0, 0],
  [-7, 28.5, 18.4, 0, 0], [-2, 28, 17.8, 0, 0], [3, 28, 17.7, 0, 0],
  [9, 30, 18, 1, 0], [16, 32, 18.4, 2, 0], [24, 35, 18.5, 3, 0],
  [33, 37, 18, 3, 0], [42, 39, 16.7, 2, 0], [51, 40, 15, 1, 0],
  [59, 40, 14, 0, 0], [66, 40, 13.3, 0, 0], [72, 41, 13, 0, 0],
  [77, 41, 12.5, 0, 0], [81, 40, 11.5, 0, 0], [85, 39, 10, 0, 1],
];
const bell = (x: number, width: number) => Math.exp(-((x / width) ** 2));
const power = (x: number, p: number) => Math.sign(x) * Math.abs(x) ** p;

/** Everything about the shape of one hand and arm, stretched out along F, before any joint bends. */
class Builder {
  readonly detail: number[] = []; readonly pos: number[] = []; readonly rest: number[] = []; readonly color: number[] = []; readonly bone: number[] = []; readonly drop: number[] = []; readonly index: number[] = [];
  readonly digits: [number, number][] = []; private tint = new THREE.Color(); private n = 0;
  readonly joints: THREE.Vector3[];
  constructor(readonly side: Side) {
    const at = (t: number, n: number, f: number) => new V(t, -side * n, f);
    this.joints = [at(0, 0, -FORE - UPPER), at(0, 0, -FORE), at(0, 0, 0)];
    for (const d of FINGERS) { let f = d[1]; this.joints.push(at(d[0], 1, f)); for (let j = 0; j < 3; j++) this.joints.push(at(d[0], 1, (f += d[j + 3]))); }
    const b = THUMB_BASE; for (const l of [0, 35, 60, 82]) this.joints.push(at(b.x, b.y, b.z + l));
    this.arm(); this.sleeve(); for (let i = 0; i < 5; i++) this.digit(i);
  }

  /** A vertex at t, n, f from joint `pivot`; its turn is that of joint `from`, or partly (w) that of `pivot`. */
  private vertex(pivot: number, from: number, w: number, t: number, n: number, f: number, c: THREE.Color, cloth = 0, drop?: THREE.Vector3, lateral = 0, fold = 10, face = 0) {
    this.detail.push(lateral, fold, face);
    const y = -this.side * n, j = this.joints[pivot]; this.pos.push(t, y, f); this.rest.push(j.x + t, j.y + y, j.z + f); this.color.push(c.r, c.g, c.b); this.bone.push(from, pivot, w, cloth);
    if (drop) this.drop.push(drop.x, -this.side * drop.y, drop.z); else this.drop.push(0, 0, 0); return this.n++;
  }
  /** Stitches two consecutive rings, or two rows of an open patch. */
  private join(count: number, open = false, a0 = this.n - 2 * count, b0 = this.n - count) {
    for (let j = 0; j < count - (open ? 1 : 0); j++) { const k = (j + 1) % count, a = a0 + j, b = a0 + k, c = b0 + j, d = b0 + k; if (this.side === 1) this.index.push(a, c, b, b, c, d); else this.index.push(a, b, c, b, d, c); }
  }
  private at(i: number, out = new V()) { return out.set(this.rest[i * 3], -this.side * this.rest[i * 3 + 1], this.rest[i * 3 + 2]); }

  private arm() {
    const p = new V();
    for (const [row, [z, w, h, dx, dy]] of sections.entries()) {
      const web = ease(z, 50, 85), flat = ease(z, -10, 58), fan = ease(z, -22, 82);
      for (let j = 0; j < SIDES; j++) {
        const back = j > PALM, arc = back ? SIDES - j : j, count = back ? SIDES - PALM : PALM;
        const a = (back ? -1 : 1) * PI * arc / count, c = cos(a), s = sin(a);
        const span = clamp((arc - 1) / (count - 2), 0, 1);
        const end = arc === 0 ? 40 : arc === count ? -39 : 38 - span * 74.4;
        let t = lerp(w * power(c, 1 - 0.24 * flat) + dx, end, web);
        const ridge = cos((t - 9) * PI / 10), tip = arc === 0 || arc === count ? 0 : Math.sign(s) * (0.92 + 0.08 * ridge);
        let n = h * lerp(power(s, 1 - 0.53 * flat), tip, web) + dy;
        const lane = (angle: number, width: number) => bell(2 * sin((a - angle) / 2), width);
        // The ridge of brachioradialis crosses the extensor mass obliquely. The ulnar border
        // stays straighter, with two distinct bony landmarks at the ends of the shaft.
        const bulk = bell(z + 192, 78), twist = (z + 160) / 210;
        const muscle = bulk * (5.1 * lane(0.16 - twist, 0.5) + 3.8 * lane(-1.05 - twist, 0.55)
          + 3 * lane(-2.1 - twist, 0.47) + 4.6 * lane(1.38 - twist, 0.72) - 1.8 * lane(-0.48 - twist, 0.21));
        const elbow = bell(z + FORE, 20) * (6.4 * lane(-1.95, 0.47) + 4 * lane(0, 0.42) + 3 * lane(PI, 0.35));
        const bone = 5 * bell(z + 14, 9) * lane(-2.64, 0.37) + 3 * bell(z + 5, 13) * lane(-0.25, 0.43);
        const rise = muscle + elbow + bone;
        t += c * rise; n += s * rise;
        const wrist = bell(z + 24, 58);
        let warm = 0.12 * bulk + 0.05 * bone, light = 1, f = z;
        if (back) {
          // Four extensor tendons emerge together, then follow the metacarpals to the heads.
          let tendon = 0, head = 0;
          for (const [i, d] of FINGERS.entries()) {
            const path = lerp(d[0] * 0.39 - 2, d[0], fan) + 1.6 * sin(z * 0.052 + i);
            tendon += bell(t - path, 3.1 + fan) - 0.32 * bell(t - path - 6, 4.6);
            head += bell(t - d[0], 6.7) * bell(z - 81, 10);
          }
          tendon *= ease(z, -105, -9) * (1 - ease(z, 62, 84));
          const valley = web * (1 - ridge) * 0.5;
          n -= (1.75 * tendon + 4.12 * head - 1.55 * valley) * ease(-s, 0, 0.42);
          warm += head * 0.59 + web * 0.21;
          light += 0.059 * tendon - 0.26 * valley;
        } else {
          const heel = bell(z - 31, 26), pads = bell(z - 70, 14);
          n += (10.2 * bell(t - 19, 14) + 3.6 * bell(t + 24, 12)) * heel
            - 3.1 * bell(t + 2, 15) * bell(z - 43, 21) + pads * (1.1 + 1.25 * ridge)
            + wrist * (1.3 * bell(t - 4, 4) + 1.1 * bell(t - 15, 4));
          warm += heel * 0.24 + pads * 0.38;
          light -= 0.175 * bell(t, 16) * heel + web * (1 - ridge) * 0.1;
        }
        // Keep a core under the mobile thumb pad when it folds across the palm.
        if (row > 19 && row < 25 && (j < 4 || j > SIDES - 6)) {
          const inset = sin(PI * (row - 19) / 6) * sin(PI * ((back ? j - SIDES : j) + 6) / 10);
          t -= 3.2 * inset;
          n *= 1 - 0.18 * inset;
        }
        f += web * (1.1 * ridge - 0.007 * (t - 8) ** 2);
        const tint = this.tint.copy(tan).lerp(inner, Math.max(0, s) * (z < 0 ? 0.36 : 0.7)).lerp(flush, warm);
        tint.multiplyScalar(light * (1 + 0.014 * sin(j * 73 + z * 17) - 0.13 * bell(z + 50, 8)));
        if (z < -FORE * 0.62) this.vertex(ELBOW, SHOULDER, lerp(0.5, 1, ease(z + FORE, 0, 48)), t, n, f + FORE, tint);
        else this.vertex(WRIST, ELBOW, ease(z, -34, 24), t, n, f, tint);
      }
      if (row) this.join(SIDES);
    }
    this.rim = this.n - SIDES; this.webs = this.n;
    for (let i = 1; i < 4; i++) {
      const u = this.at(this.rim + 1 + i * 4).lerp(this.at(this.rim + SIDES - 1 - i * 8, p), 0.5);
      this.vertex(WRIST, WRIST, 1, u.x, u.y, u.z + 4, this.tint.copy(flush).multiplyScalar(0.66));
    }
    // a woven band with contrasting edges
    let first = true;
    for (const [k, r] of [[-6, 0], [-5, 1.5], [-3, 2], [0, 2.5], [3, 2], [5, 1.5], [6, 0]]) {
      for (let j = 0; j < 56; j++) { const a = (j * PI) / 28, b = r - k * 0.06; this.vertex(WRIST, ELBOW, 0, (31 + b) * cos(a), (24 + b) * sin(a), -50 + k, braid[Math.abs(k) >= 5 ? 3 : (j + Math.round(k / 3) + 4) % 4], 2); }
      if (!first) this.join(56); first = false;
    }
    // small drops sink into the skin as the arm dries
    for (const [row, j, size] of [[13, 35, 1.7], [14, 27, 1], [19, 41, 1.3], [23, 34, 1.9], [25, 25, 1.1], [9, 38, 1.4]]) {
      const i = row * SIDES + j, u = this.at(i), a = this.at(i + SIDES).sub(u).normalize(), b = this.at(i + 1).sub(u).normalize(), out = new V().crossVectors(b, a); if (out.dot(new V(u.x, u.y, 0)) < 0) out.negate();
      const z = u.z, w = ease(z, -34, 24);
      for (const h of [-0.35, 0.34, 0.73, 0.82]) {
        for (let k = 0; k < 7; k++) { const angle = (k * 2 * PI) / 7, r = size * (h > 0.8 ? 0 : h > 0.5 ? 0.54 : 1), d = new V().addScaledVector(a, r * cos(angle) * 1.25).addScaledVector(b, -r * sin(angle)).addScaledVector(out, size * h); this.vertex(WRIST, ELBOW, w, u.x, u.y, u.z, this.tint.copy(tan).lerp(bead, Math.max(0, h * 0.57)), 3, d); }
        if (h > -0.35) this.join(7);
      }
    }
  }
  private rim = 0; private webs = 0;

  /** The upper arm, seen only when one looks down at oneself, and the short sleeve over it. */
  private sleeve() {
    const ring = (u: number, w: number, h: number, c: number, cloth: number, dark = 1, fold = 0) => {
      for (let j = 0; j < SIDES; j++) {
        const a = j <= PALM ? PI * j / PALM : PI * (j - SIDES) / (SIDES - PALM), s = sin(a);
        const pleat = sin(4 * a + u * 0.031) + 0.55 * sin(7 * a - u * 0.019) + 0.38 * sin(10 * a + 1);
        const k = 1 + fold * pleat, t = w * cos(a) * k, n = h * s * k;
        const along = u + (cloth ? (5 * s + 2 * sin(3 * a)) * (1 - ease(u, 220, 300)) : 0);
        const tint = cloth ? this.tint.setScalar(dark * (1 + fold * 2.5 * pleat)) : this.tint.copy(tan).lerp(inner, Math.max(0, s) * 0.4).multiplyScalar(dark);
        if (u > UPPER * 0.6) this.vertex(SHOULDER, SHOULDER, 1, t, n, UPPER - along, tint, cloth); else this.vertex(ELBOW, SHOULDER, c, t, n, -along, tint, cloth);
      }
    };
    const start = this.n; ring(7, 37.5, 37.5, 0.45, 0); this.join(SIDES, false, start, 0); // on to the first ring of the forearm
    let before = start; const next = (...a: Parameters<typeof ring>) => { const at = this.n; ring(...a); this.join(SIDES, false, at, before); before = at; };
    next(17, 37, 38, 0.35, 0); next(34, 36, 39, 0.16, 0); next(62, 39, 43, 0, 0); next(110, 42, 46, 0, 0); next(160, 44, 46, 0, 0, 0.8); next(172, 44, 46, 0, 0, 0.5);
    // the hem has a thickness and an inner side
    before = this.n; ring(176, 47, 49, 0, 1, 0.45); next(139, 49.5, 52, 0, 1, 0.55, 0.012); next(136, 51, 54, 0, 1, 0.92, 0.014); next(140, 52, 55, 0, 1, 1, 0.014); next(147, 52.5, 55.5, 0, 1, 1, 0.014); next(148, 51.6, 54.6, 0, 1, 0.78, 0.014); next(150, 52, 55, 0, 1, 1, 0.014);
    next(162, 50, 53, 0, 1, 0.95, 0.033); next(183, 53, 56, 0, 1, 1, 0.057);
    next(207, 52, 56, 0, 1, 0.97, 0.052); next(222, 55, 60, 0, 1, 1, 0.055);
    next(239, 53, 57, 0, 1, 0.92, 0.04); next(265, 54, 61, 0, 1, 1, 0.031); next(300, 50, 59, 0, 1, 1); next(322, 40, 48, 0, 1, 0.95); next(332, 4, 5, 0, 1, 0.95);
  }

  private triangle(a: number, b: number, c: number) {
    if (this.side > 0) this.index.push(a, b, c); else this.index.push(a, c, b);
  }

  // In the open reference pose the thumb projects out of the side of the
  // hand. Use that pose for smoothing normals across the first web space.
  get thumbTurn() {
    const z = new V(0.79, -this.side * 0.2, 0.58).normalize();
    const x = new V(0, this.side, 0).projectOnPlane(z).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new V().crossVectors(z, x), z));
  }

  private thumbWeb(root: number) {
    const base = this.joints[digitJoint(4, 0)], p = new V();
    // The thenar pad turns into the thinner, concave edge of the web.
    const saddle = [
      [38, -8, 30], [38, -5, 23], [38, 0, 17], [38, 7, 14],
      [37, 15, 15], [35, 23, 18], [33, 27, 24], [33, 27, 34],
      [35, 24, 41], [39, 19, 48], [41, 14, 52], [41, 9, 54],
      [41, 4, 53], [41, -1, 51], [40, -5, 46], [39, -8, 38],
    ];
    const rim: number[] = [];
    for (const [row, j, dr, dj, count] of [[21, -6, -1, 0, 2], [19, -6, 0, 1, 10], [19, 4, 1, 0, 6],
      [25, 4, 0, -1, 10], [25, -6, -1, 0, 4]]) {
      for (let k = 0; k < count; k++) rim.push((row + dr * k) * SIDES + (SIDES + j + dj * k) % SIDES);
    }
    const start = this.n;
    for (let j = 0; j < 16; j++) {
      const a = rim[2 * j], b = rim[2 * j + 1], c = rim[(2 * j + 2) % 32];
      const i = start + j, k = start + (j + 1) % 16;
      const [t, n, f] = saddle[j];
      p.set(t, -this.side * n, f);
      const face = cos((j + 1) * PI / 8);
      const weight = 0.26;
      const local = p.clone().sub(base).applyQuaternion(new THREE.Quaternion().slerp(this.thumbTurn, weight).invert());
      this.vertex(digitJoint(4, 0), WRIST, weight, local.x, -this.side * local.y, local.z,
        this.tint.copy(tan).lerp(inner, Math.max(0, -face) * 0.63).lerp(flush, 0.24));
      p.toArray(this.rest, i * 3);
      this.triangle(a, i, b); this.triangle(b, i, k); this.triangle(b, k, c);
    }
    this.join(16, false, start, root);
  }

  private digit(i: number) {
    const thumb = i === 4, r = thumb ? THUMB_R : FINGERS[i][2], first = this.n, J = (j: number) => digitJoint(i, j);
    if (!thumb) {
      const { rim, webs } = this, a = rim + i * 4, b = rim + SIDES - i * 8;
      const arc = [i ? webs + i - 1 : rim, a + 1, a + 2, a + 3, a + 4, a + 5, i === 3 ? rim + PALM : webs + i,
        b - 9, b - 8, b - 7, b - 6, b - 5, b - 4, b - 3, b - 2, b - 1];
      for (let j = 0; j < 16; j++) {
        const k = (j + 1) % 16, c = this.n + j, d = this.n + k;
        if (this.side > 0) this.index.push(arc[j], c, arc[k], arc[k], c, d);
        else this.index.push(arc[j], arc[k], c, arc[k], d, c);
      }
    }
    // Width and height on the gripping half follow the original pad profile. On the
    // other half, control the shaft, extensor hood and nail plate independently.
    let pad = -1, dorsal: number[] = [];
    // Only subdivide the outside of a bend. On the inside keep the same
    // triangulation and rotation weights even for a tightly closed hand.
    const strip = (a: number[], b: number[]) => {
      for (let j = 1; j < a.length; j++) {
        const l = a[j - 1], r = a[j], u = b[j - 1], v = b[j];
        if (l !== u) this.triangle(l, u, r);
        if (r !== v) this.triangle(r, u, v);
      }
    };
    const ring = (pivot: number, from: number, blend: number, offset: number, w: number, h: number,
      width: number, depth: number, warm: number, shade: number, fold = 10, plate = -1, partial = false) => {
      const start = this.n;
      for (let j = partial ? 7 : 0; j < 16; j++) {
        const back = j > 6, a = back ? (j - 6) * PI / 10 + PI : j * PI / 6;
        const x = cos(a), y = sin(a), side = x ** 4, d = Math.abs(j - 11) / 3;
        let t = x * (back ? width * r : w * r + clamp((width - w) * r, -0.38, 0.38) * side);
        let n = y * r * (back ? depth : h * 1.04), z = offset;
        const tint = this.tint.copy(tan).lerp(inner, Math.max(0, y) * 0.66).lerp(flush, warm);
        let kind = 0;
        if (back) {
          // Flat across the bone, fuller either side of the moving joint.
          n -= r * depth * (-y) * x * x * 0.23;
          if (plate >= 0 && d <= 1) {
            // The root and free margin curve in opposite directions. The cuticle
            // and lateral nail folds share their boundary with the plate.
            const [breadth, arch, bow] = [
              [0.42, 0.746, 1.6], [0.44, 0.763, 1.45], [0.47, 0.737, 1.1],
              [0.51, 0.756, 0.7], [0.53, 0.757, 0.15], [0.52, 0.735, -0.35],
              [0.51, 0.723, -0.48], [0.47, 0.703, -0.68], [0.44, 0.664, -0.76],
            ][plate];
            t = ((j - 11) / 3) * r * breadth;
            n = -r * (arch - (0.115 + 0.035 * d) * d * d);
            z += bow * d * d;
            if (plate >= 2 && plate <= 7) {
              tint.copy(nail).lerp(edge, plate >= 6 ? 0.92 : plate === 2 ? 0.26 : 0.04);
              tint.lerp(flush, 0.6 * d ** 4); kind = -1;
            } else tint.lerp(inner, plate === 1 ? 0.48 : 0.12).multiplyScalar(plate === 0 ? 0.81 : 1);
          }
        }
        tint.multiplyScalar(shade * (1 - 0.15 * side));
        this.vertex(pivot, from, blend, t, n, z, tint, kind, undefined, x, fold, y);
      }
      if (!partial) {
        if (pad >= 0) this.join(7, true, pad, start);
        pad = start;
      }
      const row = [pad + 6, ...Array.from({ length: 9 }, (_, k) => start + (partial ? 0 : 7) + k), pad];
      if (dorsal.length && (!thumb || start > first + 48)) strip(dorsal, row);
      dorsal = row;
    };
    if (thumb) {
      ring(J(0), J(0), 1, -5, 1.22, 1.3, 1.22, 1.24, 0.28, 0.9);
      ring(J(0), J(0), 1, 7, 1.34, 1.34, 1.45, 1.48, 0.29, 1);
    } else {
      ring(J(0), WRIST, 0.5, 2, 1.03, 1.14, 1.058, 1.345, 0.56, 0.97);
      ring(J(0), WRIST, 0.68, 4.3, 1, 1, 1.03, 1.16, 0.5, 1, 10, -1, true);
      ring(J(0), J(0), 1, 7, 1.05, 1.11, 1.01, 1.04, 0.35, 1);
    }
    for (let k = 0; k < 2; k++) {
      const p = J(k + 1), f = J(k), w = 1 - k * 0.1;
      const length = this.joints[p].z - this.joints[f].z;
      const joint = (offset: number, blend: number, padW: number, padH: number, width: number, depth: number, warm: number, occ = 1, partial = false) =>
        ring(p, f, blend, offset, w * padW, w * padH, w * width, w * depth, warm, occ, Math.abs(offset), -1, partial);
      if (!thumb && length > 21) {
        const padW = ((k ? 0.94 : 1.05) / w + 0.93) / 2;
        const padH = ((k ? 0.92 : 1.11) / w + 0.96) / 2;
        joint(-(length + (k ? 5 : 3)) * 0.5, 0, padW, padH, padW - 0.064, padW * 0.88, 0.12);
      }
      joint(-10, 0, 0.93, 0.96, 0.9, 0.855, 0.17);
      joint(-6, 0, 1, 1, 1, 0.936, 0.38);
      joint(-4.1, 0.14, 1, 1, 1.026, 0.977, 0.44, 1, true);
      joint(-2.3, 0.3, 1.02, 1.03, 1.045, 1.01, 0.52);
      joint(-0.46, 0.46, 1, 1, 1.048, 1.025, 0.56, 0.97, true);
      joint(1.6, 0.65, 1, 1, 1.015, 1.005, 0.54, 0.98);
      joint(3.2, 0.82, 1, 1, 0.966, 0.958, 0.42, 1, true);
      joint(5, 1, 0.94, 0.92, 0.914, 0.88, 0.34);
    }
    const tip = J(3), len = this.joints[tip].z - this.joints[J(2)].z;
    const root = Math.min(13.5, len - 5);
    // Interpolate the added rings on the original straight spans of the fingertip.
    const profile = [[5 - len, 0.846, 0.828], [-10, 0.8, 0.81], [-6, 0.8, 0.8],
      [-3, 0.69, 0.71], [-1, 0.46, 0.51], [0, 0.16, 0.18], [0.1, 0, 0]];
    const rows = [-root + 0.05, -root + 0.42, -root + 0.82, -10, -6, -3.55, -3, -2.25, -1.95];
    const stations = [...rows, -1, 0, 0.1];
    for (const z of stations) {
      const k = profile.findIndex(q => q[0] >= z), a = profile[k - 1], b = profile[k], u = (z - a[0]) / (b[0] - a[0]);
      const w = lerp(a[1], b[1], u), h = lerp(a[2], b[2], u);
      const plate = rows.indexOf(z);
      ring(tip, tip, 1, z, w, h, w, h * 0.92, 0.47, 1, 10, plate, thumb && z < -10);
    }
    this.digits.push([first, this.n]);
    if (thumb) {
      const p = new V(), base = this.joints[J(0)], turn = this.thumbTurn;
      for (let k = first; k < this.n; k++) {
        p.fromArray(this.rest, 3 * k).sub(base).applyQuaternion(turn).add(base).toArray(this.rest, 3 * k);
      }
      this.thumbWeb(first + 48);
    }
  }
}

const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), X = new V(1, 0, 0), UP = new V(0, 1, 0), M = new THREE.Matrix4(), v0 = new V(), v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V(), v5 = new V(), v6 = new V();

/** Both arms as one skinned mesh: the pose is two vectors per joint in a uniform array, and no vertex is ever rewritten. */
export class HandMesh {
  readonly flash = uniform(0);
  readonly viewNear = uniform(new THREE.Vector2());
  readonly mesh: THREE.Mesh; readonly geometry = new THREE.BufferGeometry(); readonly material = new THREE.MeshStandardNodeMaterial();
  private data: THREE.Vector4[] = Array.from({ length: JOINTS * 4 }, () => new THREE.Vector4(0, 0, 1, 0));
  private wetness: N = uniform(new THREE.Vector2()); private cloth: N = uniform(new THREE.Color(0xffffff)); private parts: Builder[];

  constructor() {
    const { geometry: g, material } = this, sides = (this.parts = [new Builder(1), new Builder(-1)]), all = (k: 'detail' | 'pos' | 'rest' | 'color' | 'bone' | 'drop') => sides.flatMap((s) => s[k]), n = sides[0].pos.length / 3;
    const restPositions = all('rest'), drops = all('drop');
    // Compute normals with the beads expanded. Their actual positions depend on wetness.
    g.setAttribute('position', new THREE.Float32BufferAttribute(restPositions.map((v, i) => v + drops[i]), 3)); g.setIndex(sides.flatMap((s, i) => s.index.map((k) => k + i * n))); g.computeVertexNormals();
    const normals = g.getAttribute('normal'), v = new V();
    for (const [side, part] of sides.entries()) {
      const [a, b] = part.digits[4], inv = part.thumbTurn.clone().invert();
      const web = new THREE.Quaternion().slerp(part.thumbTurn, 0.26).invert();
      for (let i = a; i < n; i++) {
        const k = i + side * n;
        v.fromBufferAttribute(normals, k).applyQuaternion(i < b ? inv : web);
        normals.setXYZ(k, v.x, v.y, v.z);
      }
    }
    const bone = all('bone'); for (let i = n * 4; i < bone.length; i += 4) { bone[i] += JOINTS; bone[i + 1] += JOINTS; }
    g.setAttribute('rest', new THREE.Float32BufferAttribute(restPositions, 3)); g.setAttribute('position', new THREE.Float32BufferAttribute(all('pos'), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(all('color'), 3)); g.setAttribute('bone', new THREE.Float32BufferAttribute(bone, 4)); g.setAttribute('drop', new THREE.Float32BufferAttribute(drops, 3));

    g.setAttribute('detail', new THREE.Float32BufferAttribute(all('detail'), 3));
    const joints: N = uniformArray(this.data, 'vec4'), b: N = attribute('bone', 'vec4'), left: N = b.y.greaterThan(JOINTS - 0.5).select(float(1), float(0)), wet: N = mix(this.wetness.x, this.wetness.y, left);
    const joint = (i: N, k: number): N => joints.element(int(i.add(0.5)).mul(2).add(k));
    const turn = (q: N, v: N): N => { const t: N = q.xyz.cross(v).mul(2); return v.add(t.mul(q.w)).add(q.xyz.cross(t)); };
    const blended: N = (() => { const A: N = joint(b.x, 1), B: N = joint(b.y, 1); return mix(A.mul(dot(A, B).lessThan(0).select(float(-1), float(1))), B, b.z).normalize().toVar('handTurn'); })();
    const P: N = joint(b.y, 0).toVar('handJoint');
    const vertex = P.xyz.add(turn(blended, attribute('position', 'vec3').add((attribute('drop', 'vec3') as N).mul(wet)))).mul(P.w).toVar();
    // Project the near end of a raised forearm along the same ray, just beyond
    // the camera's clipping plane. Keep depth ordering across the bend.
    const near = mix(this.viewNear.x,this.viewNear.y,left), depth = vertex.z.negate().max(.015);
    material.positionNode = vertex.mul(near.div(depth).add(.025).max(1));
    const normal: N = varying(turn(blended, attribute('normal', 'vec3')), 'handNormal'), rest: N = varying(attribute('rest', 'vec3'), 'handRest'), kind: N = varying(b.w, 'handKind'), damp: N = varying(wet, 'handWet');
    const detail: N = varying(attribute('detail', 'vec3'), 'handDetail');
    const skin: N = kind.abs().lessThan(0.5).select(float(1), float(0));
    const fabric: N = kind.sub(1).abs().lessThan(0.5).select(float(1), float(0));
    const drop: N = kind.greaterThan(2.5).select(float(1), float(0));
    const plate: N = kind.negate().clamp();
    const x = rest.x, z = rest.z, y = rest.y.mul(varying(left.mul(2).sub(1)));
    const dx = rest.dFdx().length(), dy = rest.dFdy().length(), pixel = dx.max(dy).toVar();
    const fade = (mm: number) => smoothstep(mm * 0.23, mm * 0.49, pixel).oneMinus();
    const stroke = (v: N, r: number) => smoothstep(0, r, v.abs()).oneMinus();
    const square = (v: N) => v.mul(v);
    // Distances in the undeformed skin. The long creases stop short of the
    // edges of the palm. Each joint has a curved pair of much shorter folds.
    const palm = smoothstep(5, 15, y).mul(smoothstep(72, 86, z).oneMinus());
    const life = x.sub(square(z.sub(23)).mul(0.018)).sub(1);
    const crease = stroke(life, 1.1).mul(stroke(z.sub(35), 34))
      .add(stroke(z.sub(51).sub(x.mul(0.25)).add(square(x).mul(0.006)), 0.97).mul(stroke(x.sub(5), 37)))
      .add(stroke(z.sub(62).add(x.mul(0.093)).add(square(x).mul(0.006)), 0.93).mul(stroke(x.add(9), 38)))
      .add(stroke(z.add(4).sub(square(x).mul(0.006)), 1.05).mul(stroke(x, 29))).mul(palm);
    const foldDistance = detail.y.add(square(detail.x).mul(1.24)).add(x.mul(1.43).sin().mul(0.17));
    const fold = stroke(foldDistance.sub(1.2), 0.84).add(stroke(foldDistance.sub(3.14), 0.7).mul(0.6))
      .add(stroke(foldDistance.sub(4.52), 0.54).mul(0.36)).mul(square(detail.z));
    const hood = z.add(x.sub(9).mul(PI / 10).cos().mul(1.65)).add(square(x.sub(8)).mul(0.006));
    const knuckle = stroke(hood.sub(83), 0.93).add(stroke(hood.sub(85), 0.75))
      .mul(smoothstep(6, 13, y.negate())).mul(0.35);
    const lines = fold.add(crease).add(knuckle).mul(fade(2.8)).mul(skin).toVar();
    const back = smoothstep(5, 14, y.negate()).mul(smoothstep(-242, -116, z)).mul(smoothstep(42, 75, z).oneMinus());
    const vessel = x.add(z.mul(0.061).sin().mul(3.25)).add(z.mul(0.169).sin().mul(1.15));
    const veins = stroke(vessel.sub(12).sub(z.mul(0.081)), 3.5)
      .add(stroke(vessel.add(14).add(z.mul(0.046)), 3.1))
      .add(stroke(vessel.add(z.mul(0.53)).sub(10), 2.6).mul(stroke(z.sub(12), 44)))
      .mul(back).mul(skin).toVar();
    // Bilinear value noise, four corner hashes in parallel. Both bands fade
    // with the projected footprint of a pixel in undeformed millimetres.
    const noise = (uv: N) => {
      const p = uv.floor(), f = smoothstep(0, 1, uv.fract());
      const seed = dot(p, vec2(1, 157)).add(vec4(0, 1, 157, 158));
      const h = seed.mul(0.1031).fract(), q = h.mul(h.add(33.33));
      const v = q.mul(q.add(q)).fract();
      return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y).sub(0.5);
    };
    const pores = noise(vec2(x.add(y.mul(0.71)), z.sub(y.mul(0.43))).mul(1.98)).mul(fade(1.04));
    const fine = noise(vec2(x.sub(y.mul(0.72)).add(z.mul(0.38)), z.add(y.mul(0.54)).sub(x.mul(0.35))).mul(vec2(0.63, 1.18))).mul(fade(1.84));
    const relief = pores.mul(0.07).add(fine.mul(0.065)).sub(lines.mul(0.142)).add(veins.mul(0.14)).toVar();
    const mottling = x.mul(0.25).add(y.mul(0.13)).sin().mul(z.mul(0.28).add(x.mul(0.16)).sin())
      .add(y.mul(0.42).sub(z.mul(0.11)).sin().mul(0.7)).toVar();
    const view: N = transformNormalToView(normal.normalize());
    const bump = positionView.dFdx().normalize().mul(relief.dFdx().div(dx.max(0.07)))
      .add(positionView.dFdy().normalize().mul(relief.dFdy().div(dy.max(0.07))));
    material.normalNode = view.sub(bump.mul(skin)).normalize();
    material.colorNode = Fn(() => {
      const c: N = varying(attribute('color', 'vec3'), 'handColour').toVar();
      const variation = vec3(0.026, -0.019, -0.028).mul(mottling)
        .add(pores.mul(0.079)).add(fine.mul(0.061)).add(vec3(-0.115, -0.024, 0.03).mul(veins));
      c.mulAssign(variation.mul(skin).add(1));
      c.mulAssign(vec3(1).sub(vec3(0.24, 0.38, 0.35).mul(lines)));
      c.addAssign(vec3(0.093, 0.075, 0.064).mul(square(lines)));
      const thread = x.add(y).mul(5).sin().mul(z.mul(4.8).sin()).mul(fade(1.22));
      c.mulAssign(mix(vec3(1), this.cloth.mul(thread.mul(0.135).add(1)), fabric));
      return vec4(c, 1);
    })();
    const dry = float(0.61).add(mottling.mul(0.047)).add(fine.mul(0.109)).sub(plate.mul(0.21));
    material.roughnessNode = mix(mix(dry, dry.mul(0.55).add(0.073), damp).sub(drop.mul(0.17)), 0.91, fabric);
    material.metalnessNode = float(0);
    const flash = normalView.y.mul(.43).add(.57).mul(smoothstep(-135,67,rest.z)).mul(this.flash);
    const bounce = day.skyLight.mul(day.daylight.oneMinus()).mul(varying(near).mul(5));
    material.emissiveNode = varying(attribute('color','vec3')).mul(bounce.add(vec3(1,.54,.21).mul(flash))).mul(skin);
    // Narrow red wrap at the terminator. Use the incident, already shadowed
    // radiance of each light, leaving room probes and underwater light intact.
    material.setupLightingModel = () => new class extends THREE.PhysicalLightingModel {
      direct(data: N, builder: N) {
        super.direct(data, builder);
        const rim = stroke(dot(normalView, data.lightDirection), 0.45).mul(skin);
        data.reflectedLight.directDiffuse.addAssign(data.lightColor.mul(diffuseColor.rgb).mul(vec3(0.042, 0.009, 0.004)).mul(rim));
      }
    }();
    this.mesh = new THREE.Mesh(g, material); this.mesh.name = 'hands'; this.mesh.layers.set(CAMERA_ONLY); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false;
  }
  get triangles() { return this.geometry.index!.count / 3; }
  set shirt(c: THREE.Color) { this.cloth.value.copy(c); }
  wet(side: Side, v: number) { this.wetness.value.setComponent(side > 0 ? 0 : 1, v); }
  private set(side: Side, joint: number, p: THREE.Vector3, k: number, q: THREE.Quaternion) { const i = ((side > 0 ? 0 : JOINTS) + joint) * 2, a = this.data[i], b = this.data[i + 1]; a.set(p.x, p.y, p.z, k); b.set(q.x, q.y, q.z, q.w); }
  hide(side: Side) { const o = side > 0 ? 0 : JOINTS * 2; for (let i = 0; i < JOINTS; i++) this.data[o + i * 2].set(0, 0, 1, 0); }

  /** Writes the joints of a pose. `k`: metres per millimetre, see Pose.real. */
  write(pose: Pose, shoulder: THREE.Vector3, elbow: THREE.Vector3, k: number) {
    const { v, side } = pose, hand = pose.turn(q0), wrist = pose.wrist(v0), F = v1.set(0, 0, 1).applyQuaternion(hand), fore = v2.subVectors(wrist, elbow).normalize();
    this.set(side, WRIST, wrist, k, hand);
    const along = q1.setFromUnitVectors(F, fore).multiply(hand); this.set(side, ELBOW, elbow, k, along);
    const upper = v3.subVectors(elbow, shoulder).normalize(); this.set(side, SHOULDER, shoulder, k, q2.setFromUnitVectors(fore, upper).multiply(along));
    const s = side;
    for (let i = 0; i < 4; i++) {
      const d = FINGERS[i], o = AT.shift + i * 3, at = v1.set(d[0] + v[o], -s * (1 + v[o + 1]), d[1] + v[o + 2]).applyQuaternion(hand).add(wrist), turn = q1.setFromAxisAngle(UP, v[AT.spread + i]).premultiply(hand);
      for (let j = 0; j < 3; j++) { turn.multiply(q2.setFromAxisAngle(X, s * v[AT.curl + i * 3 + j])); this.set(side, digitJoint(i, j), at, k, turn); at.add(v2.set(0, 0, d[j + 3]).applyQuaternion(turn)); }
      this.set(side, digitJoint(i, 3), at, k, turn);
    }
    // the thumb is given by the places of its joints; x = T, y = -side * N, z = F in the hand
    const o = AT.thumb, g = AT.shift + 12, place = (j: number, out: THREE.Vector3) => { if (j) out.set(v[o + j * 3 - 3], v[o + j * 3 - 2], v[o + j * 3 - 1]); else out.copy(THUMB_BASE); out.y *= -s; return out; };
    const across = v4.set(v[AT.across], -s * v[AT.across + 1], v[AT.across + 2]), shift = v5.set(v[g], -s * v[g + 1], v[g + 2]);
    for (let j = 0; j < 4; j++) {
      const a = place(j, v1);
      if (j < 3) { const axis = place(j + 1, v2).sub(a).normalize(), palm = v3.crossVectors(across, axis).normalize(), x = v6.crossVectors(axis, palm); q1.setFromRotationMatrix(M.makeBasis(x, palm.crossVectors(axis, x), axis)).premultiply(hand); }
      this.set(side, digitJoint(4, j), a.add(shift).applyQuaternion(hand).add(wrist), k, q1);
    }
  }

  /** The posed skin of one hand in millimetres, for fitting fingers to a surface. Slow, so only when something new is taken. */
  posed(side: Side) {
    const part = this.parts[side > 0 ? 0 : 1], n = part.pos.length / 3, out = new Float32Array(n * 3), o = side > 0 ? 0 : JOINTS, p = new V(), a = new THREE.Quaternion(), b = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const A = this.data[(part.bone[i * 4] + o) * 2 + 1], B = this.data[(part.bone[i * 4 + 1] + o) * 2 + 1], P = this.data[(part.bone[i * 4 + 1] + o) * 2], w = part.bone[i * 4 + 2], s = A.dot(B) < 0 ? -1 : 1;
      a.set(A.x * s, A.y * s, A.z * s, A.w * s); b.set(a.x + (B.x - a.x) * w, a.y + (B.y - a.y) * w, a.z + (B.z - a.z) * w, a.w + (B.w - a.w) * w).normalize();
      p.fromArray(part.pos, i * 3).applyQuaternion(b); out[i * 3] = p.x + P.x; out[i * 3 + 1] = p.y + P.y; out[i * 3 + 2] = p.z + P.z;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(out, 3)); g.setIndex(part.index); return { geometry: g, digits: part.digits };
  }
}
