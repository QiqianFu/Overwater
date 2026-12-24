import * as THREE from 'three/webgpu';
import { MAT } from '../../assets/kit';
import { axles, wheelRadius } from '../../assets/buggy';
import type { Rect } from '../../world/geo';
import type { CollisionWorld } from '../../world/physics';
import type { Footing, Roads } from './network';

export interface Pedals { /** -1 = reverse, or brake while rolling forward; 1 = full power. */ throttle: number; /** 1 = left, -1 = right. */ steer: number; brake: number }
export const REST: Pedals = { throttle: 0, steer: 0, brake: 1 };

const BASE = axles[1] - axles[0], TRACK = 1.066, LOCK = 0.58, GRIP = 2.9;
/** Top speed, rolling resistance and height of small bumps. */
const GROUND: Record<Footing, { top: number; drag: number; bump: number }> = {
  wood: { top: 6, drag: 0.17, bump: 0.0025 }, paved: { top: 6, drag: 0.15, bump: 0.002 }, path: { top: 5, drag: 0.24, bump: 0.008 }, soft: { top: 2.3, drag: 0.8, bump: 0.014 },
};
/** Along the car: middles of the three discs that stand for the body in collisions. */
const DISCS = [1.17, 0, -1.17], RADIUS = 0.63, HALF = [0.65, 1.8];

export interface Surroundings {
  roads: Roads; physics: CollisionWorld;
  /** Low things that the collision world leaves out, such as sunbeds, and other buggies. */
  blocks(x: number, z: number): Iterable<Rect>;
  bushes(x: number, z: number): Iterable<{ x: number; z: number; r: number }>;
}

/** The motion of one buggy: a bicycle model on the measured ground, with a body on springs. Knows nothing of drawing or keys. */
export class Buggy {
  readonly position = new THREE.Vector3();
  yaw = 0;
  /** Metres per second along the car. */
  speed = 0;
  /** Angle of the front wheels, positive to the left. */
  steer = 0;
  accel = 0; turn = 0;
  footing: Footing = 'path';
  /** Leaves that the body is brushing through, 0-1; slope guard of a pier or shore, 0-1. */
  rustle = 0; guard = 0;
  /** Speed lost in the last collision, for sounds and shaking; whoever reads it sets it back to 0. */
  bump = 0;
  spin = 0;
  /** How far from the edge of a pier the guard begins; a practised driver goes closer. */
  margin = 0.36;
  /** A buggy that this one is just getting away from and that cannot hold it any more. */
  leaves: Rect | null = null;
  pedal = 0;
  /** Height of the ground under each wheel: rear right, rear left, front right, front left. */
  readonly wheels = [0, 0, 0, 0];
  readonly ground = new THREE.Quaternion(); readonly body = new THREE.Quaternion(); readonly bodyAt = new THREE.Vector3();
  distance = 0;
  private lift = 0; private pitch = 0; private roll = 0; private vLift = 0; private vPitch = 0; private vRoll = 0; private wood = false; private check = 0;
  private e = new THREE.Euler(0, 0, 0, 'YXZ'); private p = new THREE.Vector3(); private s = { m: 0, nx: 0, nz: 0 }; private next = [0, 0, 0, 0];

  constructor(private w: Surroundings, readonly rect: Rect = { x: 0, z: 0, angle: 0, w: 2 * HALF[0], d: 2 * HALF[1] }) {}

  place(x: number, y: number, z: number, yaw: number) {
    this.position.set(x, y, z); this.yaw = yaw; this.slip.x = this.slip.z = this.slip.yaw = 0; this.speed = this.steer = this.accel = this.turn = this.rustle = this.guard = this.pedal = this.vLift = this.vPitch = this.vRoll = this.lift = 0;
    this.wheels.fill(y); this.probe(this.wheels, 0.5); this.position.y = this.mean(this.wheels);
    const [gp, gr] = this.slope(); this.pitch = gp; this.roll = gr; this.pose(); this.classify();
  }

  private at(i: number, out: THREE.Vector3) { const x = i % 2 ? TRACK / 2 : -TRACK / 2, z = i < 2 ? axles[0] : axles[1], s = Math.sin(this.yaw), c = Math.cos(this.yaw); return out.set(this.position.x + c * x + s * z, 0, this.position.z - s * x + c * z); }
  private probe(out: number[], up = 0.32) { for (let i = 0; i < 4; i++) { this.at(i, this.p); out[i] = this.w.physics.floor(this.p.x, this.p.z, this.wheels[i] + up); } }
  // the middle of the car lies nearer to one axle than to the other
  private mean(y: number[]) { const f = -axles[0] / BASE; return ((y[0] + y[1]) * (1 - f) + (y[2] + y[3]) * f) / 2; }
  private slope() { const y = this.wheels; return [-Math.atan((y[2] + y[3] - y[0] - y[1]) / (2 * BASE)), Math.atan((y[1] + y[3] - y[0] - y[2]) / (2 * TRACK))]; }
  private classify() { const { mat } = this.w.physics.under(this.position.x, this.position.z, this.position.y + 0.4); this.wood = mat === MAT.wood; this.footing = mat !== null && !this.wood ? 'paved' : this.w.roads.footing(this.position.x, this.position.z, this.wood); }

  update(dt: number, want: Pedals) {
    const n = Math.max(1, Math.ceil(dt / 0.02)); for (let i = 0; i < n; i++) this.step(dt / n, want);
    const k = Math.exp(-dt / 0.09); this.slip.x *= k; this.slip.z *= k; this.slip.yaw *= k;
    this.pose();
  }

  private step(dt: number, want: Pedals) {
    const g = GROUND[this.footing], v0 = this.speed, a0 = Math.abs(v0), rolling = a0 > 0.12;
    // the pedal goes down gently; the motor then pulls at once and evenly, and fades near its top speed
    this.pedal += Math.max(-dt * 6, Math.min(dt * 3, want.throttle - this.pedal)) ; const t = this.pedal;
    const against = rolling && t * v0 < 0, top = t < 0 ? 2.1 : g.top, pull = against ? 0 : Math.min(1, Math.max(0, (top * 1.05 - a0) / (0.4 * top)));
    let a = t * pull * (t < 0 ? 1.6 : 1.75);
    let drag = g.drag + 0.01 * a0 * a0 + this.rustle * a0 * 0.55 + Math.max(0, a0 - (v0 < 0 ? 2.1 : g.top) - 0.1) * 1.7 + want.brake * 3.9 + (against ? Math.abs(t) * 3 : 0);
    if (Math.abs(want.throttle) < 0.02) drag += 0.3 + 0.05 * a0; // the motor brakes when the pedal is released
    const hill = 9.8 * Math.sin(this.slope()[0]); a += hill;
    // an electric motor has its full torque at rest: it pulls away uphill and in loose sand too, only slowly
    if (Math.abs(t) > 0.05 && !against) a += t * (g.drag + Math.max(0, -hill * Math.sign(t))) * Math.max(0, 1 - a0 / 1.6);
    let v = v0 + a * dt; const loss = drag * dt; v = Math.abs(v) <= loss && Math.abs(a) <= drag ? 0 : v - Math.sign(v) * Math.min(Math.abs(v), loss);
    const most = Math.min(LOCK, Math.atan((BASE * GRIP) / Math.max(0.5, v * v))), aim = want.steer * most, rate = (Math.abs(aim) < Math.abs(this.steer) ? 1.5 : 1.05) * dt;
    this.steer += Math.max(-rate, Math.min(rate, aim - this.steer));
    this.turn = ((v / BASE) * Math.tan(this.steer)) / (1 + 0.006 * v * v);

    // the rear axle follows the car, the front axle steers it
    const x0 = this.position.x, z0 = this.position.z, yaw0 = this.yaw, r = axles[0], sx = x0 + Math.sin(yaw0) * r, sz = z0 + Math.cos(yaw0) * r, mid = yaw0 + this.turn * dt * 0.5;
    this.yaw = yaw0 + this.turn * dt;
    this.position.x = sx + Math.sin(mid) * v * dt - Math.sin(this.yaw) * r; this.position.z = sz + Math.cos(mid) * v * dt - Math.cos(this.yaw) * r;
    this.speed = v;
    if (v) this.touch(); else this.rustle = 0;
    this.edges(dt);

    // a wheel climbs what a real one climbs; steps, holes and edges stop the car
    this.probe(this.next);
    let stop = false; for (let i = 0; i < 4; i++) { const d = this.next[i] - this.wheels[i]; if (d > 0.143 || d < -0.42) stop = true; }
    if (Math.min(...this.next) < 0.03 && this.mean(this.next) < this.mean(this.wheels)) stop = true; // into the water
    if (stop) { this.bump = Math.max(this.bump, Math.abs(this.speed)); this.position.x = x0; this.position.z = z0; this.yaw = yaw0; this.speed = 0; this.turn = 0; }
    else for (let i = 0; i < 4; i++) this.wheels[i] = this.next[i];
    this.position.y = this.mean(this.wheels);
    this.accel += ((this.speed - v0) / dt - this.accel) * Math.min(1, dt * 12);
    const way = this.speed * dt; this.distance += Math.abs(way); this.spin = (this.spin + way / wheelRadius) % (Math.PI * 200);

    if ((this.check += dt) > 0.1) { this.check = 0; this.classify(); }
    this.springs(dt, g.bump);
  }

  private springs(dt: number, rough: number) {
    const [gp, gr] = this.slope(), v = Math.min(1, Math.abs(this.speed) / 3), d = this.distance, k = rough * v;
    const b1 = Math.sin(d * 2.1) + Math.sin(d * 3.7 + 1) * 0.7 + Math.sin(d * 7.3) * 0.3, b2 = Math.sin(d * 1.7 + 2) + Math.sin(d * 4.3) * 0.6;
    const spring = (x: number, vel: number, aim: number, w: number, z: number) => { vel += (w * w * (aim - x) - 2 * z * w * vel) * dt; return [x + vel * dt, vel]; };
    // `lift` is the body relative to the wheels, so a sudden change of ground pushes it the other way
    [this.lift, this.vLift] = spring(this.lift, this.vLift, k * b1, 12, 0.4);
    [this.pitch, this.vPitch] = spring(this.pitch, this.vPitch, gp - Math.max(-4, Math.min(3, this.accel)) * 0.013 + k * b2 * 0.6, 11, 0.42);
    [this.roll, this.vRoll] = spring(this.roll, this.vRoll, gr + this.turn * this.speed * 0.021 + k * b1 * 0.8, 10, 0.42);
  }

  /** What a push has moved the car by at once, and the eye has not seen yet: it glides there within a fifth of a second. */
  private slip = { x: 0, z: 0, yaw: 0 };
  /** Where the wheels stand on screen, and where the car points there. */
  shown(out: THREE.Vector3) { out.copy(this.position); out.x += this.slip.x; out.z += this.slip.z; return out; }
  get facing() { return this.yaw + this.slip.yaw; }
  private pose() {
    const [gp, gr] = this.slope(), { y } = this.position, x = this.position.x + this.slip.x, z = this.position.z + this.slip.z, yaw = this.yaw + this.slip.yaw;
    this.ground.setFromEuler(this.e.set(gp, yaw, gr)); this.body.setFromEuler(this.e.set(this.pitch, yaw, this.roll));
    // the body rolls about a point a little above the axles
    this.bodyAt.set(0, -0.3, 0).applyQuaternion(this.body); this.bodyAt.x += x; this.bodyAt.y += y + 0.3 + this.lift; this.bodyAt.z += z;
    this.rect.x = this.position.x; this.rect.z = this.position.z; this.rect.angle = this.yaw;
  }

  /** Moves the body out of something it touches at a point `along` the car, and takes away the speed towards it. */
  private shove(dx: number, dz: number, along: number, soft = false) {
    const L = Math.hypot(dx, dz); if (L < 1e-5) return;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), side = dx * c - dz * s;
    const turned = Math.max(-0.05, Math.min(0.05, (side * along) / (1.3 + along * along)));
    this.position.x += dx; this.position.z += dz; this.yaw += turned; this.slip.x -= dx; this.slip.z -= dz; this.slip.yaw -= turned;
    const into = -(dx * s + dz * c) / L * this.speed;
    if (into > 0) { const lost = Math.min(1, into / Math.abs(this.speed)); if (!soft) this.bump = Math.max(this.bump, into); this.speed *= 1 - lost * (soft ? 0.12 : 1); }
  }

  private touch() {
    const { physics, blocks, bushes } = this.w; let leaves = 0;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), p = this.p;
    for (const along of DISCS) {
      const x = this.position.x + s * along, z = this.position.z + c * along;
      p.set(x, this.position.y, z); if (physics.push(p, 0.34, 1.94, RADIUS, true) > 1e-4) this.shove(p.x - x, p.z - z, along);
      for (const r of blocks(x, z)) {
        if (r === this.rect || r === this.leaves) continue;
        const rs = Math.sin(r.angle), rc = Math.cos(r.angle), dx = x - r.x, dz = z - r.z, u = dx * rc - dz * rs, v = dx * rs + dz * rc, cu = Math.max(-r.w / 2, Math.min(r.w / 2, u)), cv = Math.max(-r.d / 2, Math.min(r.d / 2, v));
        let ou = u - cu, ov = v - cv, d = Math.hypot(ou, ov); if (d >= RADIUS) continue;
        if (d < 1e-4) { ou = Math.sign(u) || 1; ov = 0; d = 1; } else { ou /= d; ov /= d; }
        const k = Math.min(0.1, RADIUS - (d === 1 ? 0 : d)); this.shove((ou * rc + ov * rs) * k, (-ou * rs + ov * rc) * k, along);
      }
      for (const b of bushes(x, z)) leaves = Math.max(leaves, Math.min(1, (b.r + RADIUS - Math.hypot(b.x - x, b.z - z)) / 0.9));
    }
    this.rustle = Math.max(0, leaves);
  }

  /** The last half metre before the edge of a pier or the water pushes back, the last hand's breadth holds. */
  private edges(dt: number) {
    this.guard = 0; const s = this.s, p = this.p;
    for (let i = 0; i < 4; i++) {
      this.at(i, p); if (!this.w.roads.support(p.x, p.z, this.wheels[i], s) || s.m > this.margin) continue;
      const near = Math.min(1, (this.margin - s.m) / (this.margin - 0.08)), push = s.m < 0.08 ? Math.min(0.06, 0.08 - s.m) + near * 0.4 * dt : near * near * Math.abs(this.speed) * 0.55 * dt; this.guard = Math.max(this.guard, near);
      this.shove(s.nx * push, s.nz * push, i < 2 ? axles[0] : axles[1], true);
      // straight at the edge nothing turns the car, so it is slowed as well
      const head = -(s.nx * Math.sin(this.yaw) + s.nz * Math.cos(this.yaw)) * Math.sign(this.speed); if (head > 0.3) this.speed *= Math.max(0, 1 - dt * 14 * near * head * (s.m < 0.1 ? 3 : 1));
    }
  }

  /** A point of the body in the world. */
  toWorld(local: THREE.Vector3, out: THREE.Vector3) { return out.copy(local).applyQuaternion(this.body).add(this.bodyAt); }
}
