import * as THREE from 'three/webgpu';
import { steeringHub } from '../../assets/buggy';
import { frameOf, grip, type Pose, type Side } from '../hands/pose';
import { PRIORITY, type Hands } from '../hands/rig';
import { point } from '../hands/shapes';
import type { Seat } from './seat';
import type { Buggy } from './vehicle';

const V = THREE.Vector3, { sin, cos, PI, abs, sign, min, max } = Math, ease = (t: number) => t * t * (3 - 2 * t);
/** Radius of the rim and of its section, metres; steering wheel turns per turn of the front wheels, see rig.ts. */
export const RIM = 0.163, TUBE = 0.016; const RATIO = 5.5;
/** Where a hand likes to hold the rim, how far it goes along before it takes hold anew, and how far ahead it does so. Radians. */
const HOME = 0.42, UP = 1, DOWN = 1.35, AHEAD = 0.75, TIME = 0.21;
const SIDES: Side[] = [1, -1];

/** What the driver's and the passenger's hands do. The driver sits on the right, so his right hand is at -x of the car. */
export class DriverHands {
  /** Place of each hand on the rim (it turns with the wheel), and its way to a new place: 0..1, 1 = holds. */
  readonly at: Record<Side, number> = { [1]: PI - HOME, [-1]: HOME }; readonly change: Record<Side, number> = { [1]: 1, [-1]: 1 }; private from: Record<Side, number> = { [1]: 0, [-1]: 0 };
  private horn = 0; private lamp = 0; private wheel = 0; /** Seconds that the wheel has stood still. */ private calm = 0; private slow = 1; private tilt = new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), steeringHub.tilt); private p = new V();
  constructor(private hands: Hands) {}
  press(what: 'horn' | 'lamp') { if (what === 'horn') this.horn = 0.5; else this.lamp = 0.62; }
  /** The angle at which a hand is now, in the space of the car. */
  angle(s: Side) { const now = this.at[s] + this.wheel, k = this.change[s]; return k < 1 ? this.from[s] + (now - this.from[s]) * ease(k) : now; }

  update(dt: number, seat: Seat, car: Buggy) {
    this.horn = max(0, this.horn - dt); this.lamp = max(0, this.lamp - dt); if (seat.chase) return;
    if (seat.mode === 'ride') { for (const s of SIDES) this.hands.claim(s, { key: 'vehicle lap', priority: PRIORITY.vehicle, ease: 0.5, still: true, write: (out) => this.lap(s, out, car) }); return; }
    const before = this.wheel; this.wheel = -car.steer * RATIO; this.calm = abs(this.wheel - before) < 0.004 ? this.calm + dt : 0;
    for (const s of SIDES) {
      const home = s > 0 ? PI - HOME : HOME; this.change[s] = min(1, this.change[s] + dt / (TIME * this.slow)); const off = this.at[s] + this.wheel - home, up = off * s < 0; // towards the top of the wheel
      if (this.change[s] < 1) continue; const limit = up ? UP : DOWN, other = (-s) as Side;
      if (abs(off) > limit && this.change[other] >= 1) { this.from[s] = home + off; this.at[s] = home - this.wheel - sign(off) * AHEAD; this.change[s] = 0; this.slow = 1; } // takes hold again further back
      else if (this.calm > 0.45 && abs(off) > 0.3 && this.change[other] >= 1) { this.from[s] = home + off; this.at[s] = home - this.wheel; this.change[s] = 0; this.slow = 2; } // back to where it is comfortable, one hand after the other
      else if (abs(off) > limit + 0.45) this.at[s] = home - this.wheel + sign(off) * (limit + 0.45); // both would have to let go: the rim slides through
    }
    this.hands.claim(1, this.horn > 0.14 ? { key: 'vehicle horn', priority: PRIORITY.vehicle, ease: 0.16, still: true, write: (out) => this.hoot(out, car) } : { key: 'vehicle wheel', priority: PRIORITY.vehicle, ease: this.horn > 0 ? 0.22 : 0.45, still: true, write: (out) => this.hold(1, out, car) });
    this.hands.claim(-1, this.lamp > 0.24 ? { key: 'vehicle switch', priority: PRIORITY.vehicle, ease: 0.24, still: true, write: (out) => this.flick(out, car) } : { key: 'vehicle wheel', priority: PRIORITY.vehicle, ease: this.lamp > 0 ? 0.26 : 0.45, still: true, write: (out) => this.hold(-1, out, car) });
  }

  /** From the space of the steering wheel (x left, y up along it, z away from the driver), or of the car, to the eyes. */
  private place(v: THREE.Vector3, car: Buggy) { return this.hands.toView(car.toWorld(v.applyQuaternion(this.tilt).add(this.p.set(...steeringHub.at)), new V()), v); }
  private way(v: THREE.Vector3, car: Buggy, wheel = true) { if (wheel) v.applyQuaternion(this.tilt); return this.hands.dirToView(v.applyQuaternion(car.body), v); }

  private hold(s: Side, out: Pose, car: Buggy) {
    const a = this.angle(s), k = this.change[s], lift = k < 1 ? sin(PI * k) : 0, c = cos(a), d = sin(a);
    const at = this.place(new V(RIM * c, RIM * d, -0.05 * lift).multiplyScalar(1 + 0.12 * lift), car), T = this.way(new V(s * d, -s * c, 0), car), N = this.way(new V(-c * 0.72, -d * 0.72, 0.69), car).projectOnPlane(T).normalize();
    grip(out, at, T, N.clone().cross(T).multiplyScalar(s).normalize(), TUBE * 1000, 0.7 * min(1, lift * 1.6)); out.real = 1; out.aim = 0;
  }
  private hoot(out: Pose, car: Buggy) {
    const down = min(1, max(0, (0.36 - this.horn) / 0.08)), F = this.way(new V(0.42, 0.9, 0.12), car).normalize(), N = this.way(new V(0, 0, 1), car).projectOnPlane(F).normalize(), at = this.place(new V(0, 0, -0.027 - 0.012 * (1 - down)), car);
    out.frame({ wrist: at.addScaledVector(F, -48).addScaledVector(N, -16), F, N, T: F.clone().cross(N) }).shape(0.3, 0.12, null); out.real = 1; out.aim = 0;
  }
  private flick(out: Pose, car: Buggy) {
    const down = min(1, max(0, (0.4 - this.lamp) / 0.1)), at = this.hands.toView(car.toWorld(new V(-0.03, 0.872, 0.986 - 0.02 * (1 - down)), new V()), new V());
    point(out, at, this.way(new V(-0.12, -0.32, 1), car, false), this.way(new V(-1, 0.25, 0), car, false)); out.real = 1; out.aim = 0;
  }
  private lap(s: Side, out: Pose, car: Buggy) {
    // the outer hand on the arm rest, the inner one on the thigh
    const outer = s < 0, at = this.hands.toView(car.toWorld(outer ? new V(0.558, 0.952, 0.375) : new V(0.175, 0.945, 0.56), new V()), new V());
    out.frame(frameOf(s, at, this.way(outer ? new V(-0.05, -0.1, 1) : new V(0.3, -0.13, 1), car, false), this.way(new V(outer ? -1 : 1, -0.12, 0), car, false))).shape(0.05, outer ? 0.2 : 0.1, null); out.real = 1; out.aim = 0;
  }
}
