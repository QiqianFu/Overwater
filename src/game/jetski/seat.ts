import * as T from 'three/webgpu';
import type { Game } from '../game';
import type { Controller, Intent } from '../../world/player';
import { CG, limit, wrap } from './hull';
import type { Ride } from './circuit';

const { sin, cos, exp } = Math;
const V = T.Vector3;
export class Seat implements Controller {
  readonly mode = 'drive';
  readonly eye = new V(); readonly feet = new V(); readonly view = new T.Quaternion();
  get heading() { return this.ride.me.boat.yaw; }
  chase = false; ms = 0; warm = 5;
  private zoom = 1;
  private y = 0; private yaw = 0; private pitch = 0; private roll = 0; private quiet = 0;
  private oldYaw = 0; private oldPitch = 0; private fov = 0;
  private pivot = new V(); private e = new T.Euler(0, 0, 0, 'YXZ');
  constructor(private game: Game, public ride: Ride) {
    this.fov = game.ctx.camera.fov; this.zoom = game.ctx.camera.zoom; game.ctx.camera.zoom = 1;
    this.reset(ride);
  }
  reset(ride: Ride) {
    this.ride = ride; this.y = ride.me.boat.y; this.pitch = this.roll = 0; this.yaw = this.heading;
    this.centre(); this.camera(0);
  }
  centre() {
    const i = this.game.ctx.input.intent;
    this.oldYaw = i.yaw = this.heading; this.oldPitch = i.pitch = this.chase ? -.205 : -.244;
  }
  place() { }
  restore() {
    const { camera } = this.game.ctx; camera.fov = this.fov; camera.zoom = this.zoom; camera.updateProjectionMatrix();
  }
  update(dt: number, want: Intent) {
    const start = performance.now();
    if (this.warm > 0) this.warm--;
    else this.ride.update(dt, want.forward, -want.right);
    this.camera(dt); this.ms = performance.now() - start;
  }
  private camera(dt: number) {
    const { camera, input, world } = this.game.ctx, i = input.intent, b = this.ride.me.boat;
    const v = limit(b.speed / 23, 0, 1), bob = this.game.hands.gait.view;
    this.feet.set(b.x, b.y - CG, b.z);
    this.quiet = i.yaw === this.oldYaw && i.pitch === this.oldPitch ? this.quiet + dt : 0;
    i.yaw += b.yaw - this.yaw; this.yaw = b.yaw;
    if (this.quiet > 1.35 && v > .16) {
      i.yaw += wrap(b.yaw - i.yaw) * (1 - exp(-dt * 2.8));
      i.pitch += ((this.chase ? -.205 : -.244) - i.pitch) * (1 - exp(-dt * 2.2));
    }
    i.pitch = limit(i.pitch, this.chase ? -.48 : -.58, this.chase ? .09 : .47);
    i.yaw = b.yaw + limit(wrap(i.yaw - b.yaw), this.chase ? -Math.PI : -1.38, this.chase ? Math.PI : 1.38);
    this.oldYaw = i.yaw; this.oldPitch = i.pitch;
    this.y += (b.y - this.y) * (1 - exp(-dt * (this.chase ? 4.6 : 9.6)));
    this.pitch += (b.pitch - this.pitch) * (1 - exp(-dt * 5.7));
    this.roll += (b.roll - this.roll) * (1 - exp(-dt * 5.7));
    // Legs absorb vertical motion, but bound head travel relative to the
    // handlebars on a hard landing so the dash never covers the horizon.
    const y = this.chase ? this.y + (b.y - this.y) * .1 : b.y + limit((this.y - b.y) * .48, -.082, .104);
    this.view.setFromEuler(this.e.set(i.pitch + this.pitch * (this.chase ? .075 : .3) * bob, i.yaw, this.roll * (this.chase ? .07 : .23) * bob));
    if (this.chase) {
      this.pivot.set(b.x, y + 1.03, b.z);
      this.eye.set(0, .59, 5.05 + .46 * v).applyQuaternion(this.view).add(this.pivot);
      this.eye.y = Math.max(1.35, this.eye.y);
      if (!this.ride.course) {
        const reach = world.physics.reach(this.pivot, this.eye);
        if (reach < this.eye.distanceTo(this.pivot) + .25) this.eye.sub(this.pivot).setLength(Math.max(.2, reach - .28)).add(this.pivot);
      }
    } else {
      const side = -.65 * this.roll - .24 * b.roll, back = .145 - .055 * v - .24 * b.pitch;
      this.eye.set(b.x + cos(b.yaw) * side + sin(b.yaw) * back, y + 1.19 - .034 * v - .19 * this.roll ** 2, b.z - sin(b.yaw) * side + cos(b.yaw) * back);
    }
    const fov = (this.chase ? 61 : 68) + v * 5;
    if (Math.abs(camera.fov - fov) > .035) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }
}
