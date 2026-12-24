import { CatmullRomCurve3, Vector3 } from 'three/webgpu';
import type { Sea } from '../fish/sea';
import { BERTH, CG, Hull, STEP, limit, wrap, type Bottom } from './hull';

const { sin, cos, abs, max, floor } = Math;
export const HALF = 19, LAPS = 2;
const film = [
  [125, -275], [-5, -266], [-115, -299], [-147, -389], [-79, -475],
  [44, -480], [153, -427], [268, -475], [370, -488], [441, -409],
  [395, -316], [282, -282],
];
// In the swell frame: west into the waves, a right hairpin, slalom,
// long left sweeper, the split running down-sea, then across the crests.
const knots = [
  [0, 0], [-180, 0], [-275, 0], [-310, -1], [-339, -13], [-351, -42], [-339, -71], [-310, -83],
  [-266, -84], [-218, -88], [-154, -119], [-86, -78], [-20, -111],
  [23, -180], [8, -253], [-55, -308], [-145, -319], [-245, -320],
  [-307, -348], [-321, -408], [-286, -465], [-215, -482],
  [-170, -482], [120, -482], [204, -482], [299, -455], [358, -371],
  [357, -257], [296, -175], [218, -155], [161, -94], [123, -29], [72, -3],
];
const ease = (u: number) => { u = limit(u, 0, 1); return u * u * (3 - 2 * u); };
export const RUN = 9, RISE = 1.95, BEAM = 4.6;
export interface Point { x: number; z: number; yaw: number }
const point = (): Point => ({ x: 0, z: 0, yaw: 0 });

/** A single closed centre line parametrised by distance. The drivers, walls,
 * markers and lap counters all use signed distance along this same line. */
export class Course {
  readonly length: number;
  readonly samples: Point[];
  readonly interval: number;
  readonly fork: number;
  readonly narrow: number;
  readonly ramps: { m: number; side: number; at: Point }[];
  readonly turns: { m: number; end: number; direction: number }[] = [];
  constructor(readonly filming = false) {
    const path = filming ? film : knots;
    const line = new CatmullRomCurve3(path.map(([x, z]) => filming ? new Vector3(x, 0, z) :
      new Vector3(x * cos(.49) + z * sin(.49), 0, z * cos(.49) - x * sin(.49) - 570)), true);
    line.arcLengthDivisions = 2400;
    this.length = line.getLength();
    const count = Math.ceil(this.length / 2);
    this.interval = this.length / count;
    const p = line.getSpacedPoints(count);
    this.samples = p.slice(0, count).map(({ x, z }, i) => {
      const prev = p[(i + count - 1) % count], next = p[i + 1];
      return { x, z, yaw: Math.atan2(prev.x - next.x, prev.z - next.z) };
    });
    const distance = (i: number) => line.getLengths(path.length * 120)[i * 120];
    this.fork = filming ? Infinity : distance(22) + 145;
    this.narrow = filming ? Infinity : distance(16);
    this.ramps = filming ? [] : [145, this.fork].map(m => {
      const side = m === this.fork ? -8 : 0;
      return { m, side, at: this.at(m, side) };
    });
    // Combine consecutive signs on the same arc into one turn call.
    let last = -100;
    for (let m = 0; m < this.length; m += 5) {
      const turn = wrap(this.at(m + 35).yaw - this.at(m).yaw);
      if (abs(turn) < .24) continue;
      const direction = -Math.sign(turn);
      if (m - last > 40 || this.turns.at(-1)?.direction !== direction) this.turns.push({ m: m + 18, end: m + 26, direction });
      else this.turns.at(-1)!.end = m + 26;
      last = m;
    }
  }
  local(m: number) { return (m % this.length + this.length) % this.length; }
  width(m: number) {
    if (this.filming) return HALF;
    return HALF - 12 * ease((61 - abs(m - this.narrow)) / 51)
      - 7 * ease((154 - abs(m - 613)) / 44) - 5 * ease((101 - abs(m - 375)) / 35);
  }
  // Two channels share a longitudinal coordinate for ranking. The bank
  // opens and closes continuously; the tip decides which side we take.
  forkAt(m: number) {
    const d = m - this.fork;
    if (abs(d) >= 152) return null;
    const f = ease((152 - abs(d)) / 102), gap = ease((94 - abs(d)) / 48);
    const left = -8 * f + 5 * sin(d * .055) * gap * ease((abs(d) - 7) / 18);
    const right = 43 * f;
    const split = (left + right) * .5 - 4;
    return { left, right, min: left - HALF + 14 * gap, max: right + HALF - 4 * gap,
      a: split + (left + 5 - split) * gap, b: split + (right - 15 - split) * gap, gap };
  }
  at(m: number, offset = 0, out = point()) {
    const n = this.samples.length, k = m / this.interval, j = floor(k), i = (j % n + n) % n;
    const a = this.samples[i], b = this.samples[(i + 1) % n];
    out.yaw = a.yaw + wrap(b.yaw - a.yaw) * (k - j);
    out.x = a.x + (b.x - a.x) * (k - j) + cos(out.yaw) * offset;
    out.z = a.z + (b.z - a.z) * (k - j) - sin(out.yaw) * offset;
    return out;
  }

  constrain(r: Racer) {
    const b = r.boat, p = this.at(r.m, 0, r.track);
    // Two local projections keep progress continuous across the seam and in reverse.
    for (let i = 0; i < 2; i++) {
      r.m -= sin(p.yaw) * (b.x - p.x) + cos(p.yaw) * (b.z - p.z);
      this.at(r.m, 0, p);
    }
    const dx = cos(p.yaw), dz = -sin(p.yaw);
    r.side = (b.x - p.x) * dx + (b.z - p.z) * dz;
    const m = this.local(r.m), fork = this.forkAt(m), width = this.width(m);
    let lo = fork?.min ?? -width, hi = fork?.max ?? width;
    if (fork && fork.gap > 0) {
      if (!r.branch) r.branch = r.side < (fork.a + fork.b) * .5 ? -1 : 1;
      if (r.branch < 0) hi = fork.a; else lo = fork.b;
    } else r.branch = 0;
    const sign = r.side > (lo + hi) / 2 ? 1 : -1, normal = sign * (b.vx * dx + b.vz * dz);
    const clear = (sign > 0 ? hi - r.side : r.side - lo) - 0.74 - abs(sin(p.yaw - b.yaw)) * 1.1;
    if (clear < 1.8) {
      const impulse = max(0, (1.8 - clear) * 24 + normal * 5) * STEP;
      const bounce = sign * max(impulse, clear < 0 ? normal * 1.43 : 0);
      b.vx -= dx * bounce; b.vz -= dz * bounce;
      if (clear < 0) {
        if (r.branch < 0 && r.hit <= 0) { b.vx *= .58; b.vz *= .58; r.hit = .7; }
        b.x += dx * sign * clear; b.z += dz * sign * clear;
        r.side += sign * clear;
      }
    }
  }
}

export class Racer {
  readonly boat = new Hull();
  readonly track = point();
  private aim = point();
  private bend = point();
  m = 0; side = 0; passed = 0; finish = 0; rank = 0;
  hit = 0; branch = 0; rescues = 0; onRamp = false; jumps = 0;
  stalled = 0; best = -25;
  gas = 0; helm = 0;
  constructor(readonly id: number) { }
  get wrong() {
    const b = this.boat;
    return b.vx * sin(this.track.yaw) + b.vz * cos(this.track.yaw) > 1;
  }
  // Resolve the moving deck in its own frame. Leave the lip tangent
  // to the incline. The normal hull integrator then takes over in flight.
  jump(course: Course, sea: Sea, t: number) {
    const b = this.boat, m = course.local(this.m), riding = this.onRamp;
    this.onRamp = false;
    for (const ramp of course.ramps) {
      if (abs(m - ramp.m) > RUN + 2) continue;
      const { x, z, yaw } = ramp.at, dx = b.x - x, dz = b.z - z, s = sin(yaw), c = cos(yaw);
      const u = -s * dx - c * dz, v = -s * b.vx - c * b.vz;
      if (abs(dx * c - dz * s) > BEAM || u < -RUN || u > 0 || v <= 0) continue;
      const y = sea.height(x, z, t) * .55 + RISE + u * (RISE + .47) / RUN;
      if (!riding && b.y > y + .36) continue;
      this.onRamp = true;
      b.y = max(b.y, y + CG);
      b.pitch += (.23 - b.pitch) * .16; b.pitchRate *= .7;
      b.vy = max(b.vy, v * (RISE + .47) / RUN);
      if (u + v * STEP >= 0 && v > 9) this.jumps++;
    }
  }
  recover(course: Course, sea: Sea) {
    if (this.m > this.best + 1) { this.best = this.m; this.stalled = 0; }
    else if (this.gas > .2 || this.wrong) this.stalled += STEP;
    else this.stalled = 0;
    if (this.stalled < 3.2) return;
    this.stalled = 0; this.rescues++;
    const fork = course.forkAt(course.local(this.m));
    const p = course.at(this.m, fork ? this.branch < 0 ? fork.left : fork.right : 0);
    this.boat.place(sea, p.x, p.z, p.yaw);
    this.boat.vx = -sin(p.yaw) * 7; this.boat.vz = -cos(p.yaw) * 7;
    this.best = this.m;
  }
  drive(course: Course, field: Racer[], time: number) {
    const b = this.boat, i = this.id, v = b.forward, look = 14 + max(0, v) * 0.86;
    const turn = wrap(course.at(this.m + look * 1.38, 0, this.bend).yaw - this.track.yaw);
    // Cut across an apex but leave room for another rider. Each rider favours
    // a different line and occasionally misses the entry to a bend.
    const error = max(0, sin(time * 0.46 + 7.7 * i) - 0.89) * 9;
    let lane = [0, -7, 3, -2, 7][i] - limit(turn * 2) * 4 + sin(time * 0.64 + i) * (1.4 + 4 * error);
    let traffic = 0;
    for (const r of field) {
      if (r === this) continue;
      const gap = ((r.m - this.m + 2.5 * course.length) % course.length) - 0.5 * course.length;
      if (gap < -3 || gap > 17) continue;
      const d = this.side - r.side;
      if (abs(d) < 5) {
        lane += (Math.sign(d) || Math.sign(i - r.id)) * (5 - abs(d)) * (1 - max(0, gap) / 19) * 2;
        if (gap > 0 && gap < 6 && abs(d) < 2.3) traffic = 0.4;
      }
    }
    const m = course.local(this.m + look), fork = course.forkAt(m);
    lane *= Math.min(1, (course.width(m) - 3) / 12);
    if (fork) {
      const short = this.branch ? this.branch < 0 : i === 0 || i === 2 || i === 3;
      lane = short ? fork.left + lane * .14 : fork.right + lane * .4;
    } else if (!course.filming && m > 90 && m < 165 && (i === 2 || !i)) lane *= .15;
    const p = course.at(this.m + look, limit(lane, -15, 52), this.aim);
    const aim = Math.atan2(b.x - p.x, b.z - p.z);
    const boost = limit((field[0].m - this.m) / 130) * 0.038;
    const pace = course.filming ? [1, .94, .99, .963, .918][i] : [1, .89, 1, .98, .8][i];
    this.gas = time < i * 0.085 ? 0 : limit(pace + boost - abs(turn) * 0.105 - error * 0.15 - traffic, 0.55, 1);
    this.helm = limit((wrap(aim - b.yaw) * 2.35 + turn * 0.69 - b.turn * 0.28) / max(0.55, this.gas));
  }
}

function separate(a: Hull, b: Hull) {
  const x = b.x - a.x, z = b.z - a.z, d2 = x * x + z * z;
  if (d2 > 13 || d2 < 1e-10) return;
  const d = Math.sqrt(d2), nx = x / d, nz = z / d;
  const reach = (q: Hull) => 0.7 + 1.05 * (sin(q.yaw) * nx + cos(q.yaw) * nz) ** 2;
  const move = (reach(a) + reach(b) - d) * 0.5;
  if (move <= 0) return;
  const j = max(0, (a.vx - b.vx) * nx + (a.vz - b.vz) * nz) * 0.62;
  a.x -= nx * move; a.z -= nz * move; a.vx -= nx * j; a.vz -= nz * j;
  b.x += nx * move; b.z += nz * move; b.vx += nx * j; b.vz += nz * j;
}

export class Ride {
  readonly field: Racer[];
  readonly me: Racer;
  time: number;
  assist = 0;
  private remainder = 0;
  private finishes = 0;
  private previousTime: number;
  constructor(readonly sea: Sea, readonly course: Course | null, private bottom?: Bottom) {
    this.previousTime = sea.time();
    this.time = course ? -3 : 0;
    this.field = Array.from({ length: course ? 5 : 1 }, (_, i) => {
      const r = new Racer(i);
      r.m = [-20, -12, -8, -8, -12][i]; r.side = [0, -12, 4, -4, 12][i];
      const p = course ? course.at(r.m, r.side) : BERTH;
      r.boat.place(sea, p.x, p.z, p.yaw);
      if (course) course.at(r.m, 0, r.track);
      return r;
    });
    this.me = this.field[0];
  }
  /** Seconds since the last step of the physics, which runs at a rate of its own. */
  get ahead() { return this.remainder; }
  get position() {
    if (this.me.rank) return this.me.rank;
    let n = 1;
    for (const r of this.field) if (r.finish || r.m > this.me.m) n++;
    return n;
  }
  update(dt: number, throttle: number, helm: number) {
    this.remainder += dt;
    const { course, sea, field } = this;
    if (course && !course.filming && !this.me.finish) {
      // A modest extra push only when the pack has pulled well away.
      const lead = Math.max(field[1].m, field[2].m, field[3].m, field[4].m);
      this.assist = ease((lead - this.me.m - 85) / 180);
    } else this.assist = 0;
    const now = sea.time(), rate = dt > 0 ? limit((now - this.previousTime) / dt, 0, 2) : 0;
    this.previousTime = now;
    while (this.remainder + 1e-10 >= STEP) {
      this.remainder -= STEP;
      this.time += STEP;
      for (const r of field) {
        if (r.id && course) r.drive(course, field, this.time);
        else { r.gas = throttle; r.helm = helm; }
        const hold = this.time <= 0;
        const brake = r.finish && r.boat.forward > 0.5;
        if (!r.id && this.assist && throttle > 0 && !r.boat.dry) {
          const b = r.boat, push = STEP * 1.55 * this.assist * throttle;
          b.vx -= sin(b.yaw) * push; b.vz -= cos(b.yaw) * push;
        }
        r.boat.step(sea, now - this.remainder * rate, hold ? 0 : r.finish ? brake ? -1 : 0 : r.gas, hold || r.finish ? 0 : r.helm, this.bottom, hold);
      }
      if (!course || this.time <= 0) continue;
      for (let i = 0; i < field.length; i++) for (let j = 0; j < i; j++) separate(field[i].boat, field[j].boat);
      for (const r of field) {
        course.constrain(r);
        r.hit -= STEP;
        if (!r.finish && !course.filming) {
          r.jump(course, sea, now - this.remainder * rate);
          r.recover(course, sea);
        }
        if (!r.finish && r.m >= (r.passed + 1) * course.length / 4) {
          if (++r.passed === 4 * LAPS) { r.finish = this.time; r.rank = ++this.finishes; }
        }
      }
    }
  }
}
