import type { Sites } from './sites';

export interface Point { x: number; y: number; z: number }
const N = 40;
/**
 * One flight from a place to another: a bend in the plan, and a height that climbs, stays level and comes down. A flight
 * is only taken when `clear` has found it free of buildings, trunks and ground on its whole length.
 */
export class Flight {
  length = 0; done = 0; /** Too short to climb and come down at a natural angle. */ readonly hard: boolean; speed = 0; private lut = new Float64Array(N + 1); private climb = 1; private descend = 1;
  readonly at = { x: 0, y: 0, z: 0, dx: 1, dz: 0, rise: 0 };
  constructor(readonly from: Point, readonly to: Point, readonly level: number, private a: { x: number; z: number }, private b: { x: number; z: number }, readonly cruise: number, steep = 0.62) {
    let px = from.x, pz = from.z; for (let i = 1; i <= N; i++) { const q = this.plan(i / N); this.length += Math.hypot(q.x - px, q.z - pz); this.lut[i] = this.length; px = q.x; pz = q.z; }
    this.climb = Math.max(4, (2 * Math.abs(level - from.y)) / steep); this.descend = Math.max(6, (1.6 * Math.abs(level - to.y)) / (steep * 0.7));
    const k = (this.climb + this.descend) / this.length; this.hard = k > 1.35; if (k > 1) { this.climb /= k; this.descend /= k; }
    this.speed = Math.min(2, cruise * 0.3);
  }
  private plan(u: number) { const v = 1 - u, c0 = v * v * v, c1 = 3 * v * v * u, c2 = 3 * v * u * u, c3 = u * u * u; return { x: c0 * this.from.x + c1 * this.a.x + c2 * this.b.x + c3 * this.to.x, z: c0 * this.from.z + c1 * this.a.z + c2 * this.b.z + c3 * this.to.z }; }
  /** The way down ends at a slight angle, not flat: feet that skim the last metre would slide over the sand. */
  private height(s: number) { const c = Math.min(1, s / this.climb), d = Math.min(1, (this.length - s) / this.descend), up = c * (2 - c), down = d * (0.6 + d * (1.8 - 1.4 * d)); return this.level + (this.from.y - this.level) * (1 - up) + (this.to.y - this.level) * (1 - down); }
  point(s: number, out = this.at) {
    s = Math.max(0, Math.min(this.length, s)); let i = 1; while (i < N && this.lut[i] < s) i++;
    const u = (i - 1 + (s - this.lut[i - 1]) / Math.max(1e-6, this.lut[i] - this.lut[i - 1])) / N, p = this.plan(u), q = this.plan(Math.min(1, u + 0.01)), r = this.plan(Math.max(0, u - 0.01)), L = Math.hypot(q.x - r.x, q.z - r.z) || 1;
    out.x = p.x; out.z = p.z; out.y = this.height(s); out.dx = (q.x - r.x) / L; out.dz = (q.z - r.z) / L; out.rise = (this.height(s + 0.3) - this.height(s - 0.3)) / 0.6; return out;
  }
  /** Moves on; false at the end. */
  step(dt: number, hurry = 1, /** Extra push of the legs, m/s2. */ push = 0) {
    const left = this.length - this.done, want = Math.min(this.cruise * hurry, this.speed + (this.cruise * 0.75 + push) * dt, Math.sqrt(1.2 + 2 * 3.2 * left)); this.speed = want;
    this.done += (this.speed * dt) / Math.hypot(1, this.at.rise); this.point(this.done); return this.done < this.length - 0.03;
  }
  /** Seconds to touchdown, from the way `step` slows down. */
  get remaining() { const left = this.length - this.done, v = this.speed, slow = Math.max(0, (v * v - 1.2) / 6.4); return Math.max(0, (v - 1.1) / 3.2) + Math.max(0, left - slow) / Math.max(1, v); }
  clear(sites: Sites, wide: number, below: number) {
    const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0, rise: 0 };
    for (let s = 1; s < this.length - 0.6; s += 1) {
      this.point(s, p); const end = Math.min(s, this.length - s), y = p.y - below * Math.min(1, end / 4);
      if (y < sites.height(p.x, p.z) + (end < 3 ? -0.7 : Math.min(0.8, 0.1 * end)) || y < (end < 4 ? sites.ground(p.x, p.z) - 0.02 : Math.max(0, sites.ground(p.x, p.z)) + 0.2)) return false;
      if (sites.trunk(p.x, y, p.z, end > 1.6 ? wide : 0.24)) return false;
    }
    // close to both ends the coarse map says little: feel for walls, posts and rails there
    for (const from of [0, this.length - 3.4]) for (let s = Math.max(0.3, from); s < Math.min(this.length - 0.2, from + 3.4); s += 0.3) { this.point(s, p); if (p.y < sites.ground(p.x, p.z) - 0.02 || sites.solid(p.x, p.y + 0.24, p.z, 0.16) || sites.trunk(p.x, p.y, p.z, 0.2)) return false; }
    return true;
  }
}

/** Tries bends and heights until one is free. `yaw` = where the bird looks now, `arrive` = where it wants to look at the end. */
export function planFlight(sites: Sites, from: Point, to: Point, o: { yaw: number; arrive?: number; cruise: number; levels: number[]; wide: number; below: number; steep?: number; /** Cornered: tries to leave in every direction. */ wild?: boolean }) {
  const dx = to.x - from.x, dz = to.z - from.z, L = Math.hypot(dx, dz); if (L < 4) return null;
  const straight = Math.atan2(-dz, dx), turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a)), off = turn(straight, o.yaw), k = L * 0.32, high = Math.max(from.y, to.y);
  for (const level of o.levels) for (const share of [0.75, 0.3, -0.4, 1.1]) for (const veer of o.wild ? [0, 0.7, -0.7, 1.4, -1.4] : [0]) {
    const a = straight + veer + Math.max(-1.5, Math.min(1.5, off * share)), e = o.arrive === undefined ? straight - (a - straight) * 0.7 : straight + Math.max(-1.2, Math.min(1.2, turn(straight, o.arrive) * 0.8));
    const f = new Flight(from, to, high + level, { x: from.x + Math.cos(a) * k, z: from.z - Math.sin(a) * k }, { x: to.x - Math.cos(e) * k, z: to.z + Math.sin(e) * k }, o.cruise, o.steep);
    if (!f.hard && f.clear(sites, o.wide, o.below)) return f;
  }
  return null;
}
