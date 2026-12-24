import type { Sea } from '../fish/sea';

export const STEP = 1 / 120;
const { abs, sin, cos, max, min } = Math;
export const limit = (x: number, a = -1, b = 1) => min(b, max(a, x));
export const wrap = (a: number) => Math.atan2(sin(a), cos(a));
export const BERTH = { x: 136, z: -58, yaw: 0.09 };
export const CG = 0.22; // centre of mass above design waterline
export type Bottom = (x: number, z: number) => number;

// Four sections, three samples each. Coordinates in metres forward and to starboard.
// Draft of the centre and two chines, averaged over a section, is 21 cm.
const stations = [-1.08, -0.36, 0.36, 1.08];
const beam = [0.39, 0.48, 0.46, 0.34];

/** Newtonian motion per kg. Positive yaw turns left, pitch lifts the stem, roll lowers port. */
export class Hull {
  x = 0; z = 0; y = CG;
  vx = 0; vy = 0; vz = 0;
  yaw = 0; pitch = 0; roll = 0;
  turn = 0; heave = 0; pitchRate = 0; rollRate = 0;
  power = 0; steer = 0;
  dry = false; slam = 0; airborne = 0; grounded = false;
  private load = new Float64Array(4);
  private row = new Float64Array(4);
  private sampled = NaN;
  private previous = new Float64Array(12).fill(NaN);
  get speed() { return Math.hypot(this.vx, this.vz); }
  get forward() { return -sin(this.yaw) * this.vx - cos(this.yaw) * this.vz; }

  place(sea: Sea, x: number, z: number, yaw: number) {
    this.x = x; this.z = z; this.yaw = yaw;
    this.y = CG + sea.height(x, z, sea.time());
    this.vx = this.vy = this.vz = this.turn = this.steer = this.power = this.slam = this.airborne = 0;
    this.roll = this.pitch = this.pitchRate = this.rollRate = this.heave = 0;
    this.grounded = this.dry = false; this.previous.fill(NaN); this.sampled = sea.time();
  }

  step(sea: Sea, t: number, throttle: number, helm: number, bottom?: Bottom, hold = false) {
    const h = STEP, s = sin(this.yaw), c = cos(this.yaw);
    const u = -this.vx * s - this.vz * c, v = this.vx * c - this.vz * s;
    this.power += limit(throttle - this.power, -7 * h, 5 * h);
    this.steer += limit(helm - this.steer, -4.5 * h, 4.5 * h);
    // The wall clock may have advanced through a pause or shader warm-up.
    // Rebase on the new surface instead of applying that jump as an impact.
    if (abs(t - this.sampled) > .16) {
      this.y += sea.height(this.x, this.z, t) - sea.height(this.x, this.z, this.sampled);
      this.previous.fill(NaN);
    }
    this.sampled = t;
    // The same displacement is supported by a progressively smaller wetted area.
    const planing = limit((u - 2) / 12, 0, 1);
    const trim = planing * (0.055 + 0.19 * (1 - planing)) + 0.045 * max(0, this.power) * (1 - planing);
    const stiffness = 9.81 / (0.21 - 0.139 * planing);
    const bank = limit(this.turn * u * 0.023, -.28, .28);
    let lift = 0, pitch = 0, roll = 0, push = 0, sway = 0, wet = 0;
    const row = this.row.fill(0), load = this.load.fill(0);
    // Sample the wave along the actual swept path. Relative entry speed includes
    // both the travelling crest and the craft running up it, even in a sideslip.
    for (let i = 0; i < 4; ++i) {
      const a = stations[i];
      for (let j = 0; j < 3; ++j) {
        const b = (j - 1) * beam[i];
        const k = 3 * i + j, y = sea.height(this.x - s * a + c * b, this.z - c * a - s * b, t);
        const last = this.previous[k];
        this.previous[k] = y;
        row[i] += y / 3;
        const depth = y - (this.y - CG + a * this.pitch + b * this.roll) + (b ? 0.17 : 0.29);
        if (depth <= 0) continue;
        wet++;
        const entry = (Number.isFinite(last) ? limit((y - last) / h, -7, 7) : 0) - this.vy - a * this.pitchRate - b * this.rollRate;
        // A jet ski can't pull on the water. Immersion ramps the impact damper
        // in over the first 6 cm. No contact means strictly ballistic motion.
        // Reserve displacement in the flared topsides: the last few cm
        // before a deck edge goes under resist burial much more strongly.
        const flare = b ? max(0, depth - .174) * (1130 + 200 * max(0, entry)) : 0;
        const force = max(0, stiffness * depth + flare + (8 + planing * 4) * min(1, depth / 0.06) * entry) / 12;
        load[i] += force; lift += force; pitch += a * force; roll += b * force;
      }
    }
    // Resolve the pressure down the local surface normals, using the same
    // samples as the immersion calculation for centred longitudinal and beam slopes.
    for (let i = 0; i < 4; ++i) {
      const lo = max(0, i - 1), hi = min(3, i + 1);
      push -= load[i] * (row[hi] - row[lo]) / (stations[hi] - stations[lo]);
      sway -= load[i] * (this.previous[3 * i + 2] - this.previous[3 * i]) / (2 * beam[i]);
    }
    const contact = min(1, wet / 4);
    // Bottom lip of the nozzle (model.ts). Keep a 3 cm dead band so
    // ripples grazing it do not chatter between loaded and free revs.
    const aft = 1.716 * cos(this.pitch) - (CG + .153) * sin(this.pitch);
    const nozzleY = this.y - (CG + .153) * cos(this.pitch) - 1.716 * sin(this.pitch);
    const clearance = nozzleY - sea.height(this.x + s * aft, this.z + c * aft, t);
    this.dry = clearance > (this.dry ? -.015 : .015);
    this.slam = max(this.slam - h * 5, limit((lift - 31) / 54, 0, 1));
    this.airborne = wet ? 0 : this.airborne + h;
    // Once planing, excess vertical impulse vents sideways as spray.
    // Keep the impact moment, but soften the rebound as the keel clears.
    const release = max(0, this.vy - 2.25) * 13 * contact;
    this.heave = lift - release - 9.81;
    this.vy += h * this.heave; this.y += h * this.vy;
    // Pitch and roll moments about the CG, including pump trim and rider lean.
    this.pitchRate += h * (pitch / 0.68 + (trim * stiffness - this.pitch * 14 - 3 * this.pitchRate) * contact - 1.6 * this.pitchRate
      - (1 - contact) * (7 * this.pitchRate + 17 * this.pitch + 1.56));
    this.rollRate += h * (roll / 0.118 + (bank * (40 + stiffness) - 49 * this.roll - 8 * this.rollRate) * contact - this.rollRate);
    this.pitchRate = limit(this.pitchRate, -1.68, 1.95);
    this.pitch = limit(this.pitch + this.pitchRate * h, -.23, .29);
    this.rollRate = limit(this.rollRate, -3.8, 3.8);
    this.roll = limit(this.roll + this.rollRate * h, -.42, .42);

    // Jet reaction applied aft. The reverse bucket brakes first. Lateral drag
    // resists sliding much more strongly than drag in the direction of the keel.
    const thrust = this.power * (this.power >= 0 ? 5.9 + 2.65 * planing * limit((21 - u) / 5, 0, 1) : u > 0 ? 6.8 : 3.1);
    const nozzle = this.steer * (0.6 - 0.22 * planing);
    const lateral = thrust * sin(nozzle);
    const grip = contact * (0.65 + 0.35 * min(1.4, lift / 9.81));
    this.turn += h * (lateral * 2.05 * contact - this.turn * (5.7 * contact + 0.65));
    if (hold) return;
    const drag = (u < 0 ? 0.23 : 0.0085) * abs(u) + 0.055 + (1 - abs(this.power)) * 0.22;
    const ax = (thrust * cos(nozzle) - drag * u) * contact + push * (1 - .81 * planing);
    const az = lateral * contact - v * (3 + 0.23 * abs(u) + 0.65 * abs(v)) * grip + sway;
    this.vx += h * (-s * ax + c * az); this.vz += h * (-c * ax - s * az);
    this.yaw += h * this.turn;
    const x = this.x + h * this.vx, z = this.z + h * this.vz;
    // A falling wave can strand a stopped craft. Keep the uphill constraint
    // but always allow a jet impulse towards deeper water.
    const floor = bottom?.(x, z) ?? -Infinity;
    this.grounded = !!bottom && floor > min(-0.27, this.y - CG - 0.3) && floor >= bottom(this.x, this.z);
    if (this.grounded) { this.vx = this.vz = 0; }
    else { this.x = x; this.z = z; }
  }
}
