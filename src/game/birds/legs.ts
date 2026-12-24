import type { Pose } from './render';

/**
 * The legs of the heron from the crouch before a flight to the first step after it. Each leg is a chain of tibia, tarsus and toes
 * that hangs from the hip. While a foot stands, the chain follows the body (the foot stays where it is and the ankle bends
 * backwards); once the leg is stretched as far as it goes, the foot leaves, and the chain swings: gravity, the acceleration of the
 * hip and the wind move it, muscles draw it to where it belongs. The tarsus feels the ankle move, the toes feel the tarsus, so
 * each part lags behind the one above.
 *
 * Angles are in the plane of flight, in radians, back from straight down: 0 hangs, pi/2 points straight back.
 */
const HIP = { x: -0.03, y: 0.56 }, ANKLE = { x: -0.02, y: 0.31 }, FOOT = { x: 0, y: 0.012 }, PIVOT = 0.58;
/** How far the hip moves back when the body lies level; the shader does the same. */
const BACK = { x: -0.06, y: 0.015 };
const back = (x: number, y: number) => Math.atan2(-x, -y);
const L1 = Math.hypot(ANKLE.x - HIP.x, ANKLE.y - HIP.y), L2 = Math.hypot(FOOT.x - ANKLE.x, FOOT.y - ANKLE.y), REST1 = back(ANKLE.x - HIP.x, ANKLE.y - HIP.y), REST2 = back(FOOT.x - ANKLE.x, FOOT.y - ANKLE.y), REACH = (L1 + L2) * 0.997, STEP = 1 / 120;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), soft = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };

interface Leg { side: number; tibia: number; tarsus: number; v1: number; v2: number; /** Where the foot stands in the world, or null in the air. */ foot: { x: number; y: number; z: number } | null; /** Differences between left and right. */ late: number; firm: number; step: number; from: { x: number; y: number } | null }
export interface Motion { /** Seconds since the start of the flight, and to its end. */ air: number; left: number; /** Height of the ground at the end. */ ground: number; }

export class HeronLegs {
  active = false; readonly legs: [Leg, Leg]; private toes = 0; private vt = 0; private sway = 0; private vs = 0; private yaw = 0; private turn = 0;
  private hip = { x: 0, y: 0 }; private vx = 0; private vy = 0; private ax = 0; private ay = 0; private old = { x: 0, y: 0, z: 0 }; private known = false; private rest = 0;
  constructor(first: number) { const leg = (side: number, late: number): Leg => ({ side, tibia: REST1, tarsus: REST2, v1: 0, v2: 0, foot: null, late, firm: 1 - late * 1.4, step: 0, from: null }); this.legs = [leg(1, first > 0 ? 0 : 0.085), leg(-1, first > 0 ? 0.085 : 0)]; }

  /** The bird stands on both feet and is about to leave. */
  begin(p: Pose) {
    this.active = true; this.known = false; this.toes = this.vt = this.sway = this.vs = this.turn = 0; this.yaw = p.yaw; this.rest = 0;
    for (const l of this.legs) { l.tibia = REST1; l.tarsus = REST2; l.v1 = l.v2 = l.step = 0; l.from = null; l.foot = { x: p.x, y: p.y + FOOT.y * p.size, z: p.z }; }
  }

  /** The hip relative to the feet of the pose, in the plane of flight, for a bird of size 1. */
  private hipAt(p: Pose) {
    const x = HIP.x + BACK.x * p.open, y = HIP.y + BACK.y * p.open - PIVOT - p.crouch, c = Math.cos(p.pitch), s = Math.sin(p.pitch); this.hip.x = x * c - y * s; this.hip.y = PIVOT + x * s + y * c; return this.hip;
  }

  /** Both bones for a foot at a place relative to the hip; false when it is out of reach. */
  private stand(l: Leg, x: number, y: number, dt: number) {
    const far = Math.hypot(x, y), d = clamp(far, 0.12, REACH), a = back(x, y), b = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), e = Math.acos(clamp((L2 * L2 + d * d - L1 * L1) / (2 * L2 * d), -1, 1));
    const t1 = a + b, t2 = a - e, k = dt > 0 ? 1 / dt : 0; l.v1 += (clamp((t1 - l.tibia) * k, -14, 14) - l.v1) * 0.5; l.v2 += (clamp((t2 - l.tarsus) * k, -14, 14) - l.v2) * 0.5; l.tibia = t1; l.tarsus = t2; return far <= REACH;
  }

  update(p: Pose, dt: number, state: 'crouch' | 'fly' | 'land', m: Motion) {
    if (dt <= 0) return; const c = Math.cos(p.yaw), s = -Math.sin(p.yaw), h = this.hipAt(p), size = p.size;
    // acceleration of the hip in the plane of flight, smoothed over some hundredths of a second
    const o = this.old, vx = ((p.x - o.x) * c + (p.z - o.z) * s) / dt, vy = (p.y - o.y) / dt, blend = 1 - Math.exp(-dt * 26);
    if (this.known) { this.ax += (clamp((vx - this.vx) / dt, -30, 30) - this.ax) * blend; this.ay += (clamp((vy - this.vy) / dt, -30, 30) - this.ay) * blend; } else { this.ax = this.ay = 0; }
    this.vx = this.known ? vx : 0; this.vy = this.known ? vy : 0; this.known = true; o.x = p.x; o.y = p.y; o.z = p.z;
    const rate = Math.atan2(Math.sin(p.yaw - this.yaw), Math.cos(p.yaw - this.yaw)) / dt; this.yaw = p.yaw; const swerve = clamp((rate - this.turn) / dt, -25, 25); this.turn = rate;

    // muscles: slack just after the push, then they carry the legs back; before landing they bring them down and forward
    const down = soft((1.3 - m.left) / 0.65), level = Math.PI / 2 - p.pitch; let folded = 0;
    // the wings lift the body with every beat, and the legs feel it
    const heave = p.beat * 0.0095 * p.open * Math.sin(p.phase) * 225;
    for (const l of this.legs) {
      if (state === 'land') { this.settle(l, p, h, dt); continue; }
      if (l.foot) {
        const x = ((l.foot.x - p.x) * c + (l.foot.z - p.z) * s) / size - h.x, y = (l.foot.y - p.y) / size - h.y, held = this.stand(l, x, y, dt);
        // the second foot pushes a moment longer
        if (state === 'fly' && m.left > 0.4 && (!held || m.air > 0.3)) l.foot = null;
        continue;
      }
      const t = m.air - 0.1 - l.late, pull = Math.max(soft((t + 0.03) / 0.27), down), pull2 = Math.max(soft((t + 0.02) / 0.3), soft((1.2 - m.left) / 0.6)), late = l.late * 0.9;
      const goal1 = (level + 0.02) * (1 - down) + (-0.02 - late) * down, reach = soft((0.55 - m.left) / 0.35),
        // the ankle gives way first: the tibia is already drawn up while the tarsus still dangles, and only then stretches out behind
        bend = 1.35 * soft((t + 0.06) / 0.18) * (1 - soft((t - 0.24 - l.late) / 0.55)) + 0.75 * soft((1.25 - m.left) / 0.3) * soft((m.left - 0.55) / 0.4), goal2 = (level - 0.07 - bend) * (1 - down) + (-0.16 - 0.42 * reach + late - bend * 0.5) * down;
      const k1 = 78 * l.firm * pull, k2 = 62 * l.firm * pull2, wind = 0.075, n = Math.ceil(dt / STEP), q = dt / n;
      for (let i = 0; i < n; i++) {
        const s1 = Math.sin(l.tibia), c1 = Math.cos(l.tibia), s2 = Math.sin(l.tarsus), c2 = Math.cos(l.tarsus);
        // force per mass on each bone: gravity and the backward tug of the accelerating body; muscles that hold a leg up also carry its weight
        const calm = 1 - 0.75 * soft((t - 0.45) / 0.5), fx = -this.ax * calm, fy = -(this.ay * calm + heave * 0.5), drag = (u: number, r: number) => { const px = this.vx, py = this.vy, v = px * -Math.cos(u) + py * Math.sin(u); return -wind * v * Math.abs(v) * r; };
        const a1 = (1.5 / L1) * (-fx * c1 + (fy - 9.8 * (1 - pull)) * s1 + drag(l.tibia, 0.5)) + k1 * (goal1 - l.tibia) - (3.2 + 9.5 * pull) * l.v1;
        // the ankle moves with the tibia, which tugs at the tarsus
        const tug = -L1 * (a1 * (c1 * c2 + s1 * s2) + l.v1 * l.v1 * (c1 * s2 - s1 * c2));
        const a2 = (1.5 / L2) * (-fx * c2 + (fy - 9.8 * (1 - pull2)) * s2 + tug + drag(l.tarsus, 1)) + k2 * (goal2 - l.tarsus) - (2.6 + 7.5 * pull2) * l.v2;
        l.v1 = clamp(l.v1 + a1 * q, -16, 16); l.v2 = clamp(l.v2 + a2 * q, -16, 16); l.tibia += l.v1 * q; l.tarsus += l.v2 * q;
        // an ankle bends one way only
        const over = l.tarsus - l.tibia - 0.06; if (over > 0) { const w = (l.v2 - l.v1) * 0.5; l.tarsus -= over; if (w > 0) { l.v2 -= w * 1.3; l.v1 += w * 0.7; } } const under = l.tibia - l.tarsus - 2.1; if (under > 0) { l.tarsus += under; l.v2 = l.v1; }
      }
      folded += 0.5 * soft((l.tibia - 0.5) / 0.9);
      // touchdown: the foot stays where it meets the ground
      if (m.left < 0.4) {
        const fx = h.x - Math.sin(l.tibia) * L1 - Math.sin(l.tarsus) * L2, fy = h.y - Math.cos(l.tibia) * L1 - Math.cos(l.tarsus) * L2; if (p.y + fy * size <= m.ground + FOOT.y * size + 0.004) l.foot = { x: p.x + c * fx * size, y: m.ground + FOOT.y * size, z: p.z + s * fx * size };
      }
    }
    const slack = this.legs.reduce((n, l) => n + (l.foot ? 0 : 0.5), 0), q = Math.min(dt, 0.05), speed = 0.5 * (this.legs[0].v2 + this.legs[1].v2);
    // toes: flat on the ground, drooping once they are free, in line with the tarsus when it is stretched back
    const droop = slack * (0.95 + 0.42 * folded) * (1 - 0.75 * soft((0.4 - m.left) / 0.3)); this.vt += (190 * (droop - this.toes) - 13 * this.vt - 5 * slack * speed) * q; this.toes += this.vt * q;
    this.vs += (-70 * this.sway - 8 * this.vs + 1.1 * slack * swerve) * q; this.sway = clamp(this.sway + this.vs * q, -0.3, 0.3);
    if (state === 'land') { this.rest += dt; if (this.rest > 0.62) this.active = false; }
    this.write(p, folded);
  }

  /** After touchdown the bird steps up until both feet stand below it, one after the other. */
  private settle(l: Leg, p: Pose, h: { x: number; y: number }, dt: number) {
    const c = Math.cos(p.yaw), s = -Math.sin(p.yaw), size = p.size;
    if (!l.from) l.from = l.foot ? { x: ((l.foot.x - p.x) * c + (l.foot.z - p.z) * s) / size, y: (l.foot.y - p.y) / size } : { x: h.x - Math.sin(l.tibia) * L1 - Math.sin(l.tarsus) * L2, y: h.y - Math.cos(l.tibia) * L1 - Math.cos(l.tarsus) * L2 };
    const t = soft((this.rest - (l.late ? 0.3 : 0.06)) / 0.26); this.stand(l, l.from.x + (FOOT.x - l.from.x) * t - h.x, l.from.y + (FOOT.y - l.from.y) * t + 0.055 * Math.sin(Math.PI * t) - h.y, dt);
  }

  private write(p: Pose, folded: number) {
    if (!this.active) { p.legs = 0; p.stride = 0; return; }
    const [r, l] = this.legs; p.legs = 2 + clamp(folded, 0, 1) * 0.9; p.stride = this.toes; p.stepPhase = this.sway;
    p.tibiaR = REST1 - r.tibia - p.pitch; p.tarsusR = REST2 - r.tarsus - p.pitch; p.tibiaL = REST1 - l.tibia - p.pitch; p.tarsusL = REST2 - l.tarsus - p.pitch;
  }
}
