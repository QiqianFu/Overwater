import * as THREE from 'three/webgpu';
import type { Input } from '../../world/input';
import type { CollisionWorld } from '../../world/physics';
import type { Controller, Intent } from '../../world/player';
import type { Autopilot, Traffic } from './autopilot';
import type { Buggy, Pedals } from './vehicle';

const DRIVER = new THREE.Vector3(-0.272, 1.5, 0.34), GUEST = new THREE.Vector3(0.272, 1.5, 0.34), BEHIND = 5.4, MARGIN = 0.3;
/** Where the eyes rest while one drives: far enough down to see one's hands on the wheel. */
const LOOK = -0.2;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The player's place in a buggy: turns keys into pedals, or lets the autopilot drive, and holds the camera. */
export class Seat implements Controller {
  mode: 'drive' | 'ride' = 'drive';
  readonly eye = new THREE.Vector3(); readonly view = new THREE.Quaternion(); readonly feet = new THREE.Vector3();
  get heading() { return (this.car?.yaw ?? 0) + Math.PI; }
  car: Buggy | null = null; pilot: Autopilot | null = null;
  chase = false;
  /** Brakes by itself, because the player wants to get out. */
  stopping = false;
  readonly pedals: Pedals = { throttle: 0, steer: 0, brake: 0 };
  private yaw = 0; private pitch = 0; private lastYaw = 0; private quiet = 0; private enter = 0; private from = new THREE.Vector3(); private distance = BEHIND;
  private tilt = new THREE.Quaternion(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private pivot = new THREE.Vector3(); private want = new THREE.Vector3(); private back = new THREE.Vector3(); private at = new THREE.Vector3();

  constructor(private input: Input, private physics: CollisionWorld, private traffic: () => Traffic) {}

  sit(car: Buggy, mode: 'drive' | 'ride', eye: THREE.Vector3) {
    this.car = car; this.mode = mode; this.enter = 1; this.from.copy(eye); this.lastYaw = car.facing; this.distance = 2;
    const i = this.input.intent; i.yaw = car.yaw + Math.PI + wrap(i.yaw - car.yaw - Math.PI); this.yaw = i.yaw; this.pitch = i.pitch; this.quiet = 9;
    this.camera(0);
  }

  toggle() { this.chase = !this.chase; const i = this.input.intent; i.yaw = this.car!.yaw + Math.PI; i.pitch = this.chase ? -0.2 : LOOK; this.yaw = i.yaw; this.pitch = i.pitch; this.distance = this.chase ? 2 : BEHIND; }

  place() { /* the car decides where the camera is */ }

  /** Milliseconds of the last update. */
  ms = 0;
  update(dt: number, want: Intent) {
    const start = performance.now(), car = this.car!, p = this.pedals;
    if (this.pilot) car.update(dt, this.pilot.update(dt, car, this.traffic()));
    else { p.throttle = this.mode === 'drive' ? want.forward : 0; p.steer = this.mode === 'drive' ? -want.right : 0; p.brake = this.mode === 'drive' ? Math.max(0, want.up) : 1; if (this.stopping) { p.throttle = 0; p.brake = 0.8; } car.update(dt, p); }
    this.camera(dt); this.ms = performance.now() - start;
  }

  private camera(dt: number) {
    const car = this.car!, i = this.input.intent;
    this.quiet = i.yaw === this.yaw && i.pitch === this.pitch ? this.quiet + dt : 0;
    // looking around is relative to the car, so its turns are added to the direction of the mouse
    i.yaw += wrap(car.facing - this.lastYaw); this.lastYaw = car.facing;
    if (this.enter > 0) { // the head turns to the front while sitting down
      this.enter = Math.max(0, this.enter - dt / 0.45); const k = 1 - Math.exp(-dt * 9); i.yaw += wrap(car.yaw + Math.PI - i.yaw) * k; i.pitch += (LOOK - i.pitch) * k;
    } else if (this.chase && this.quiet > 1.6 && Math.abs(car.speed) > 1) { const k = 1 - Math.exp(-dt * 1.8); i.yaw += wrap(car.yaw + Math.PI - i.yaw) * k; i.pitch += (-0.2 - i.pitch) * k; }
    this.yaw = i.yaw; this.pitch = i.pitch; this.feet.copy(car.position);
    this.view.setFromEuler(this.e.set(i.pitch, i.yaw, 0));
    if (!this.chase) {
      car.toWorld(this.mode === 'drive' ? DRIVER : GUEST, this.eye);
      // the head goes along with most of the lean of the body
      this.tilt.copy(car.body).multiply(this.q.setFromEuler(this.e.set(0, -car.facing, 0))); this.q.identity().slerp(this.tilt, 0.65); this.view.premultiply(this.q);
      if (this.enter > 0) { const k = this.enter * this.enter * (3 - 2 * this.enter); this.eye.lerp(this.from, k); }
      return;
    }
    this.pivot.set(car.position.x, car.bodyAt.y + 1.75, car.position.z); this.back.set(0, 0, 1).applyQuaternion(this.view);
    // the longest free line behind the car; it shrinks at once and grows slowly
    let free = BEHIND;
    const open = (d: number) => {
      const w = this.want.copy(this.pivot).addScaledVector(this.back, d + MARGIN); if (w.y - MARGIN < this.physics.floor(w.x, w.z, w.y + 1) + 0.15) return false;
      return this.physics.clear(this.pivot, w, false) && !this.physics.trunkWithin(w.x, w.z, 0.45);
    };
    if (!open(BEHIND)) { let a = 0.2, b = BEHIND; for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (open(m)) a = m; else b = m; } free = a; }
    this.distance = free < this.distance ? free : this.distance + (free - this.distance) * (1 - Math.exp(-dt * 2.5));
    this.at.copy(this.pivot).addScaledVector(this.back, this.distance); this.eye.copy(this.at);
  }
}
