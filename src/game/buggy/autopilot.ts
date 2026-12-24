import type { Rect } from '../../world/geo';
import { axles } from '../../assets/buggy';
import { STEP, round, type Leg, type Route } from './network';
import type { Buggy, Pedals } from './vehicle';

const BASE = axles[1] - axles[0], AHEAD = 1.8, HALF = 0.65;
export interface Traffic {
  /** Other buggies. */ cars: Iterable<Rect>;
  /** A person on foot. */ person: { x: number; z: number } | null;
  /** Other people on foot, who step aside by themselves. */ people?: readonly { x: number; z: number }[];
  /** Can the car stand here? */ free(x: number, z: number, yaw: number): boolean;
}

/** Drives a buggy along a route with the same pedals and wheel that a player has. */
export class Autopilot {
  readonly pedals: Pedals = { throttle: 0, steer: 0, brake: 0 };
  arrived = false;
  /** Seconds that something has stood in the way; `person` tells whether it is the player. */
  waiting = 0; person = false;
  /** Seconds without progress for no visible reason. */
  stuck = 0;
  /** Set to stop at once, wherever the car is. */
  halt = false;
  /** Edges past other buggies without keeping a distance; the bodies still cannot touch. People count as always. */
  bold = false;
  /** Nothing helped: the ride cannot go on. */
  failed = false;
  private near = false; private freed = 0; private leg = 0; private i = 0; private limit: number[] = []; private tried = 0;

  constructor(readonly route: Route) { this.enter(); }
  private get now(): Leg { return this.route.legs[this.leg]; }
  /** Metres still to go. */
  get left() { return this.route.legs.slice(this.leg).reduce((s, l, k) => s + (l.points.length - 1 - (k ? 0 : this.i)) * STEP, 0); }

  /** 沿剩余路线按限速估算到站时间，计入刹车。 */
  get seconds() {
    let seconds = 0;
    for (let k = this.leg; k < this.route.legs.length; k++) {
      const { points, reverse } = this.route.legs[k];
      for (let i = k === this.leg ? this.i : 0; i < points.length - 1; i++) {
        const speed = k === this.leg ? (this.limit[i] + this.limit[i + 1]) / 2 : reverse ? 1.7 : points[i].wood ? 5.4 : 4.6;
        seconds += STEP / Math.max(.35, speed);
      }
    }
    return Math.max(1, Math.ceil(seconds));
  }

  /** The speed at every point: slow in bends, and slow in time for them. */
  private enter() {
    this.i = 0; const { points: p, reverse } = this.now, n = p.length, v = (this.limit = new Array<number>(n));
    for (let i = 0; i < n; i++) {
      const a = p[Math.max(0, i - 4)], b = p[i], c = p[Math.min(n - 1, i + 4)], ux = b.x - a.x, uz = b.z - a.z, wx = c.x - b.x, wz = c.z - b.z, L = Math.hypot(ux, uz) * Math.hypot(wx, wz);
      const bend = L > 0.01 ? Math.abs(Math.asin(Math.max(-1, Math.min(1, (ux * wz - uz * wx) / L)))) / Math.max(0.5, (Math.hypot(ux, uz) + Math.hypot(wx, wz)) / 2) : 0;
      v[i] = Math.min(reverse ? 1.7 : p[i].wood ? 5.4 : 4.6, Math.sqrt(1.35 / Math.max(0.01, bend)));
    }
    v[n - 1] = 0; for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * 0.95 * STEP));
  }

  update(dt: number, car: Buggy, t: Traffic): Pedals {
    const out = this.pedals; out.throttle = out.steer = 0; out.brake = 1; if (this.arrived) return out;
    const { points: p, reverse } = this.now, s = Math.sin(car.yaw), c = Math.cos(car.yaw), way = reverse ? -1 : 1;
    // the middle of the car runs along the points; it only looks forward along them
    let near = Infinity; for (let i = this.i, k = i; k < Math.min(p.length, i + 14); k++) { const d = Math.hypot(p[k].x - car.position.x, p[k].z - car.position.z); if (d < near) { near = d; this.i = k; } }
    const speed = Math.abs(car.speed), end = p[p.length - 1], left = this.i >= p.length - 3 ? ((end.x - car.position.x) * s + (end.z - car.position.z) * c) * way : (p.length - 1 - this.i) * STEP;
    if (left < 0.25 || (left < 0.8 && speed < 0.05)) {
      if (speed > 0.06) return out;
      if (this.leg < this.route.legs.length - 1) { this.leg++; this.enter(); } else this.arrived = true;
      return out;
    }

    // steer the rear axle towards a point some way ahead; near the end of a leg the line is prolonged
    const rx = car.position.x + s * axles[0], rz = car.position.z + c * axles[0], look = (reverse ? 2.6 : 3) + 0.55 * speed, lead = look + axles[0] * way, k = this.i + lead / STEP, last = p.length - 1, e = p[last], b = p[Math.max(0, last - 4)];
    let tx: number, tz: number;
    if (k <= last) { const q = p[Math.max(0, Math.round(k))]; tx = q.x; tz = q.z; } else { const L = Math.hypot(e.x - b.x, e.z - b.z) || 1, m = (k - last) * STEP; tx = e.x + ((e.x - b.x) / L) * m; tz = e.z + ((e.z - b.z) / L) * m; }
    const dx = tx - rx, dz = tz - rz, d = Math.hypot(dx, dz) || 1, side = (dx * c - dz * s) / d; // sine of the angle to the left of the car
    const wish = Math.atan((2 * BASE * side) / Math.max(1.2, d)), most = Math.min(0.58, Math.atan((BASE * 2.9) / Math.max(0.5, speed * speed)));
    out.steer = Math.max(-1, Math.min(1, wish / most));

    const free = this.look(car, t, reverse); let aim = Math.min(this.limit[Math.min(last, this.i + 1)], Math.sqrt(2 * 1.1 * Math.max(0, free - 0.1))); if (near > 0.8) aim = Math.min(aim, 2.2); if (this.near) aim = Math.min(aim, 1.6); if (this.halt) aim = 0;
    if (left < 1.5) aim = Math.min(aim, Math.max(0.35, Math.sqrt(2 * 0.95 * left)));
    this.waiting = free < 1 && speed < 0.3 && !this.halt ? this.waiting + dt : 0; this.stuck = aim > 0.3 && speed < 0.08 ? this.stuck + dt : 0;
    if (this.waiting > 3 && !this.person && !reverse && this.tried < 4) { this.tried++; this.waiting = 0; this.pass(car, t); }
    if (this.stuck > 1.5) { this.stuck = 0; if (++this.freed > 5) this.failed = true; else { this.free(car, reverse); return out; } }
    const more = aim - speed; out.brake = more < -0.25 ? Math.min(1, (-more - 0.15) * 0.8) : aim < 0.05 ? 1 : 0; out.throttle = more > 0 ? way * Math.min(1, more * 1.1 + 0.18) : 0;
    return out;
  }

  /** Caught on something: goes back two metres towards the line, then tries again. */
  private free(car: Buggy, reverse: boolean) {
    const { points: p } = this.now, way = reverse ? 1 : -1, s = Math.sin(car.yaw) * way, c = Math.cos(car.yaw) * way, q = p[Math.max(0, this.i - 5)], at = p[this.i], n = 5 + this.freed;
    const back = Array.from({ length: n }, (_, k) => { const t = k / (n - 1), x = car.position.x + s * k * STEP, z = car.position.z + c * k * STEP; return { ...at, x: x + (q.x - x) * t * 0.6, z: z + (q.z - z) * t * 0.6 }; });
    this.route.legs.splice(this.leg, 1, { reverse: !reverse, points: back }, { reverse, points: p.slice(Math.max(0, this.i - 6)) }); this.enter();
  }

  /** Free metres in front of the bumper. */
  private look(car: Buggy, t: Traffic, reverse: boolean) {
    this.near = false;
    const p = this.now.points, reach = (reverse ? 3 : 4 + car.speed ** 2 / 2) + AHEAD; let free = Infinity; this.person = false;
    const test = (x: number, z: number, r: number, person: boolean) => {
      if (Math.abs(x - car.position.x) + Math.abs(z - car.position.z) > reach * 1.5 + 3) return;
      for (let k = this.i; k < Math.min(p.length, this.i + reach / STEP); k++) if (Math.hypot(p[k].x - x, p[k].z - z) < HALF + r) {
        // the first point that touches lies before the obstacle, by the half chord of the two discs
        const d = Math.hypot(x - car.position.x, z - car.position.z) - AHEAD - r - (person ? 0.9 : 0.3); if (d < free) { free = d; this.person = person; } break;
      }
    };
    if (!this.bold) for (const o of t.cars) if (o !== car.rect) for (const a of [-1.17, 0, 1.17]) test(o.x + Math.sin(o.angle) * a, o.z + Math.cos(o.angle) * a, 0.72, false);
    if (t.people) for (const o of t.people) { // whoever is beside the body and not before it is in nobody's way
      const dx = o.x - car.position.x, dz = o.z - car.position.z, sn = Math.sin(car.yaw), cs = Math.cos(car.yaw); if (Math.abs(dx * cs - dz * sn) > 0.84 && (dx * sn + dz * cs) * (reverse ? -1 : 1) < 1) continue; test(o.x, o.z, 0.24, true);
    }
    // somebody beside the road only slows it down; somebody on it stops it
    if (t.person) { test(t.person.x, t.person.z, 0.3, true); const ox = t.person.x - car.position.x, oz = t.person.z - car.position.z, u = Math.abs(ox * Math.cos(car.yaw) - oz * Math.sin(car.yaw)), v = ox * Math.sin(car.yaw) + oz * Math.cos(car.yaw); this.near = u < 1.7 && v > -1 && v < 7; }
    return free;
  }

  /** Bends the way ahead around something that stands on the road, if there is room beside it. */
  private pass(car: Buggy, t: Traffic) {
    const p = this.now.points, from = this.i; if (from + 8 >= p.length) return;
    for (const o of [1.5, -1.5, 1.9, -1.9, 2.3, -2.3]) {
      const n = Math.min(p.length - 1, from + 34), q = p.slice(from, n + 1).map((v, i, all) => {
        const a = p[Math.max(0, from + i - 1)], b = p[Math.min(p.length - 1, from + i + 1)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, w = Math.min(1, i / 6, (all.length - 1 - i) / 6);
        return { ...v, x: v.x - ((b.z - a.z) / L) * o * w, z: v.z + ((b.x - a.x) / L) * o * w };
      });
      round(q); if (!q.every((v, i) => { const b = q[Math.min(q.length - 1, i + 1)], a = q[Math.max(0, i - 1)]; return i < 5 || t.free(v.x, v.z, Math.atan2(b.x - a.x, b.z - a.z)); })) continue;
      // start a little back when the nose is already at the obstacle
      this.route.legs[this.leg] = { reverse: false, points: [...p.slice(0, from), ...q, ...p.slice(n + 1)] }; const i = this.i; this.enter(); this.i = i;
      for (let k = from; k < n; k++) this.limit[k] = Math.min(this.limit[k], 2);
      const back = p.slice(Math.max(0, from - 7), from + 1).reverse().map((v) => ({ ...v }));
      if (back.length > 4) { const rest = this.now.points.slice(Math.max(0, from - 7)); this.route.legs.splice(this.leg, 1, { reverse: true, points: back }, { reverse: false, points: rest }); this.enter(); }
      void car; return;
    }
  }
}
