import * as THREE from 'three/webgpu';
import { CELL } from './heightfield';
import type { Basin, CollisionWorld } from './physics';

/** What the driver of a body wants, whatever device or script it comes from. Axes are -1..1. */
export interface Intent { forward: number; right: number; up: number; fast: boolean; yaw: number; pitch: number }

/** A body the player controls. A vehicle can implement this and take the place of `Walker`. */
export interface Controller {
  readonly mode: 'walk' | 'air' | 'swim' | 'fly' | 'drive' | 'ride';
  /** Where the camera sits. */
  readonly eye: THREE.Vector3;
  /** What the camera looks like instead of straight along the direction of the mouse, for example in a vehicle that leans. */
  readonly view?: THREE.Quaternion;
  /** Where the body faces (as Intent.yaw) when that is not where the eyes look, for example in a vehicle. */
  readonly heading?: number;
  /** Where the body touches the ground; the sound system listens there. */
  readonly feet?: THREE.Vector3;
  update(dt: number, want: Intent): void;
  /** Puts the camera at a point; the body drops to the floor below it when `land` is set. */
  place(eye: THREE.Vector3, land: boolean): void;
}

const EYE = 1.65, HEIGHT = 1.78, RADIUS = 0.28, STEP = 0.46, FLOAT_DEPTH = 1.25;
/**
 * Swimming, the same in the sea and in pools. Depths are those of the still water. DEEP_ENOUGH: from here on one can start to
 * swim. SHALLOW: here a swimmer runs aground and stands up. STANDS: deepest water in which one can stand up on request.
 * OVER: height of the eyes above the surface. CLEAR: least height of the eyes above the bed. SLOW and FAST: metres per second.
 */
export const SWIM = { DEEP_ENOUGH: 0.5, SHALLOW: 0.35, STANDS: FLOAT_DEPTH, OVER: 0.12, CLEAR: 0.35, SLOW: 1.5, FAST: 2.4, /** Looking down less than this (radians) keeps a swimmer at the surface. */ DIVE: 0.3 };
export type SwimAnswer = 'swims' | 'stands' | 'dry' | 'shallow' | 'deep' | 'busy';
const { min, max, exp, abs } = Math;

export class Walker implements Controller {
  mode: 'walk' | 'air' | 'swim' | 'fly' = 'walk';
  readonly eye = new THREE.Vector3();
  /** Position of the feet. */
  readonly feet = new THREE.Vector3();
  private velocity = new THREE.Vector3(); private wish = new THREE.Vector3(); private old = new THREE.Vector3(); private probe = new THREE.Vector3();
  /** The sea, when there is one: a swimmer rides on its waves. */
  sea?: { height(x: number, z: number): number };
  /** Highest step that is taken without a jump. In furnished rooms it is lower, or one would walk up onto chairs. */
  reach = STEP;
  /** The pool the body is in; null in the sea and on land. */
  pool: Basin | null = null;
  /** Out of the water over an edge: from, to and progress 0..1. */
  private climb: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null; private stuck = 0;
  /** Swimming: the surface at the last step (NaN at first), on the way up, on the way down, and whether space was let go at the surface. */
  private level = NaN; private rising = false; private sinking = false; private fresh = false;
  /** Seconds during which the head still comes up after standing up. */
  private getup = 0;
  constructor(private world: CollisionWorld) {}

  /** Looks for firm ground just past the edge of the water in a direction, at least `least` above its surface, and starts to climb onto it. */
  private leave(level: number, x: number, z: number, least: number) {
    const p = this.probe, L = Math.hypot(x, z); if (L < 0.1) return false;
    for (let d = 0.4; d < 1.5; d += 0.1) {
      p.set(this.feet.x + (x / L) * d, 0, this.feet.z + (z / L) * d); p.y = this.world.floor(p.x, p.z, level + 0.75);
      if (p.y < level + least || this.world.basin(p.x - (x / L) * 0.12, p.y + 0.2, p.z - (z / L) * 0.12) || /* not on the very edge */ this.world.push(this.old.copy(p), STEP, HEIGHT, RADIUS, true) > 0.02) continue;
      this.climb = { from: this.feet.clone(), to: p.clone(), t: 0 }; this.mode = 'walk'; this.velocity.set(0, 0, 0); return true;
    }
    return false;
  }

  /** Metres of still water over the bed for a swimmer, over the feet for a walker; 0 or less out of the water. */
  depth() {
    const { feet, world } = this;
    if (this.mode === 'swim') return (this.pool ? this.pool.level : 0) - world.floor(feet.x, feet.z, feet.y + EYE);
    const b = world.basin(feet.x, feet.y + 0.3, feet.z); return (b ? b.level : this.sea ? 0 : -9) - feet.y;
  }

  /** Starts to swim, or stands up again. Looking down, the body goes under at once. */
  toggleSwim(pitch = 0): SwimAnswer {
    if (this.climb || (this.mode !== 'walk' && this.mode !== 'swim')) return 'busy';
    const depth = this.depth();
    if (this.mode === 'swim') { if (depth > SWIM.STANDS) { this.rising = true; this.sinking = false; return 'deep'; } return this.stand() ? 'stands' : 'busy'; }
    if (depth < 0.03) return 'dry'; if (depth < SWIM.DEEP_ENOUGH) return 'shallow';
    this.start(pitch < -SWIM.DIVE - 0.05); return 'swims';
  }

  private start(under: boolean) {
    this.pool = this.world.basin(this.feet.x, this.feet.y + 0.3, this.feet.z); this.mode = 'swim';
    this.feet.y = this.eye.y - EYE; this.velocity.multiplyScalar(0.5); this.level = NaN; this.rising = !under; this.sinking = under; this.fresh = false; this.stuck = this.getup = 0;
  }

  /** Feet to the bed, if there is room for a standing body. */
  private stand() {
    const p = this.probe, y = this.world.floor(this.feet.x, this.feet.z, this.feet.y + EYE); p.set(this.feet.x, y, this.feet.z);
    if (this.world.push(p, STEP, HEIGHT, RADIUS, true) > 0.35) return false;
    this.feet.copy(p); this.mode = 'walk'; this.velocity.set(0, 0, 0); this.getup = 0.9; this.stuck = 0; return true;
  }

  place(eye: THREE.Vector3, land: boolean) {
    this.feet.set(eye.x, eye.y - EYE, eye.z); this.velocity.set(0, 0, 0); this.climb = null; this.pool = null; this.level = NaN; this.rising = this.sinking = false; this.getup = this.stuck = 0;
    if (land) this.feet.y = Math.max(this.world.floor(eye.x, eye.z, eye.y), -FLOAT_DEPTH - 0.3);
    this.mode = land ? 'walk' : 'fly';
    this.eye.copy(this.feet); this.eye.y += EYE;
  }

  toggleFly() { this.velocity.set(0, 0, 0); this.mode = this.mode === 'fly' ? 'air' : 'fly'; }

  update(dt: number, want: Intent) {
    // short steps, so that nobody runs through a wall when a frame takes long
    const n = Math.max(1, Math.ceil(dt / 0.02));
    for (let i = 0; i < n; i++) this.step(dt / n, want);
    const y = this.feet.y + EYE;
    // the camera glides up stairs instead of jumping
    this.eye.set(this.feet.x, this.mode === 'walk' ? this.eye.y + (y - this.eye.y) * (1 - exp(-dt * (this.getup > 0 ? 5 : 16))) : y, this.feet.z);
    this.getup = max(0, this.getup - dt);
  }

  private step(dt: number, want: Intent) {
    if (this.mode === 'swim' && !this.climb) return this.swim(dt, want);
    const { feet, velocity: v, wish, world } = this, s = Math.sin(want.yaw), c = Math.cos(want.yaw);
    const three = this.mode === 'fly';
    const f = three ? want.forward * Math.cos(want.pitch) : want.forward;
    wish.set(want.right * c - f * s, 0, -want.right * s - f * c);
    if (three) wish.y = want.forward * Math.sin(want.pitch) + want.up;
    if (wish.length() > 1) wish.normalize();
    if (this.climb) {
      const k = this.climb; k.t = Math.min(1, k.t + dt / 0.75); const u = k.t * k.t * (3 - 2 * k.t);
      // up first, then forward
      feet.lerpVectors(k.from, k.to, Math.max(0, u * 1.5 - 0.5)); feet.y = k.from.y + (k.to.y - k.from.y) * Math.min(1, u * 1.6); if (k.t === 1) this.climb = null; return;
    }
    if (this.mode === 'fly') {
      this.pool = null; const way = wish.length() * (want.fast ? 90 : 14) * dt; if (way < 1e-6) return; // whoever is only put somewhere, as by the film, stays there
      // steps shorter than the body is thick: nothing solid can be jumped over
      const n = Math.ceil(way / (RADIUS * 0.8)); wish.multiplyScalar(way / n / wish.length());
      for (let i = 0; i < n; i++) { feet.add(wish); world.push(feet, 0, HEIGHT, RADIUS, false); feet.y = Math.max(feet.y, world.floor(feet.x, feet.z, feet.y + EYE)); }
      return;
    }

    const basin = (this.pool = world.basin(feet.x, feet.y + EYE * 0.4, feet.z)), still = basin ? basin.level : this.sea ? 0 : -9;
    const wade = basin && this.mode === 'walk' && still - feet.y > 0.5;
    wish.multiplyScalar(wade ? 1.1 : want.fast ? 5.5 : 2.4);
    const grip = 1 - exp(-dt * (this.mode === 'air' ? 1.5 : 12));
    v.x += (wish.x - v.x) * grip; v.z += (wish.z - v.z) * grip;
    this.old.copy(feet);
    feet.x += v.x * dt; feet.z += v.z * dt;

    if (wade) {
      // the edge of a pool is in the way, so somebody who keeps pushing against it, or presses space, climbs out
      if (want.up > 0 && this.leave(still, -s, -c, -0.5)) return;
      if (this.stuck > 0.35) { this.stuck = 0; if (this.leave(still, wish.x, wish.z, -0.5)) return; }
    }

    // the lower part of the capsule is left out, so low steps do not stop it; the floor probe carries it over them
    world.push(feet, this.reach, HEIGHT, RADIUS, true); if (wade) this.push(dt, wish);
    if (this.mode === 'walk' && want.up < 0 && still - feet.y >= SWIM.DEEP_ENOUGH) return this.start(true);
    const floor = world.floor(feet.x, feet.z, feet.y + this.reach - 0.02);
    if (this.mode === 'walk' && want.up > 0 && !wade && !this.getup) { v.y = 4.2; this.mode = 'air'; }
    if (this.mode === 'walk' && floor > feet.y - 0.4) { feet.y = floor; v.y = 0; }
    else {
      this.mode = 'air';
      v.y -= 9.8 * dt; feet.y += v.y * dt;
      if (feet.y <= floor && v.y <= 0) { feet.y = floor; v.y = 0; this.mode = 'walk'; }
    }
    // out of one's depth
    if (feet.y < still - FLOAT_DEPTH || (!this.sea && !basin && feet.y < -FLOAT_DEPTH)) { this.mode = 'swim'; this.pool = basin; this.level = NaN; this.rising = true; this.sinking = this.fresh = false; this.stuck = 0; v.y *= 0.3; }
  }

  /** The bed around a swimmer: its height below the body, and the lowest place for the eyes above it and close by. */
  private bed(eye: number) {
    const { feet: { x, z }, world } = this, g = world.ground, floor = world.floor(x, z, eye); let top = floor, clear = SWIM.CLEAR;
    if (!this.pool) {
      // the ground can be steep, and nothing but this keeps the eyes out of it
      const r = 0.25; top = max(top, g.at(x + r, z), g.at(x - r, z), g.at(x, z + r), g.at(x, z - r));
      // the rock of the outer reef is drawn up to half a metre higher than the table says (Reef.skin)
      const o = g.slope, i = o ? Math.round((x - g.x0) / CELL) + Math.round((z - g.z0) / CELL) * g.nx : -1; if (o && o.out[i] > 0) clear += 0.4 * o.rock[i];
    }
    return { floor, low: top + clear };
  }

  /** One step of swimming: the body lies flat, so only a ball around the head is kept out of walls and off the bed. */
  private swim(dt: number, want: Intent) {
    const { feet, velocity: v, wish, world, old } = this, s = Math.sin(want.yaw), c = Math.cos(want.yaw);
    const eye = feet.y + EYE, pool = (this.pool = world.basin(feet.x, this.pool ? min(eye, this.pool.level) : eye, feet.z)), still = pool ? pool.level : 0, level = pool || !this.sea ? still : this.sea.height(feet.x, feet.z);
    // at the surface the body goes up and down with the waves, deeper down less and less
    if (abs(level - this.level) < 0.6) feet.y += (level - this.level) * exp(-2 * max(0, this.level - eye));
    this.level = level;
    let { floor, low } = this.bed(feet.y + EYE); low -= EYE; const top = max(level + SWIM.OVER - EYE, low);
    const surfaced = feet.y > top - 0.1, aground = feet.y < low + 0.04;

    if (!surfaced) this.fresh = false; else if (want.up <= 0) this.fresh = true;
    if (this.fresh && want.up > 0 && this.leave(level, -s, -c, -0.05)) return;
    if (this.stuck > 0.35 && surfaced) { this.stuck = 0; if (this.leave(level, wish.x, wish.z, -0.5)) return; }

    // along the line of sight; at the surface a glance down does not dive yet, and over the bed a look down does not stop the body
    // who has just fallen in comes up first, wherever he looks
    const pitch = !want.up && ((surfaced && want.pitch > -SWIM.DIVE) || (this.rising && want.pitch < 0)) ? 0 : want.pitch, flat = Math.cos(pitch), f = want.forward * (aground && pitch < 0 ? max(flat, 0.6) : flat);
    wish.set(want.right * c - f * s, want.forward * Math.sin(pitch) + want.up, -want.right * s - f * c); if (wish.length() > 1) wish.normalize();
    if (this.sinking) { if (want.up > 0 || aground || eye < level - 0.4) this.sinking = false; else wish.y = min(wish.y, -0.6); }
    wish.multiplyScalar(want.fast ? SWIM.FAST : SWIM.SLOW);
    if (wish.y < -0.05) this.rising = false;
    const grip = 1 - exp(-dt * 3); v.x += (wish.x - v.x) * grip; v.y += (wish.y - v.y) * grip; v.z += (wish.z - v.z) * grip;
    old.copy(feet); feet.addScaledVector(v, dt);
    // who does not dive floats up from just below the surface and stays where he is further down
    if (wish.y >= -0.05 && feet.y < top && (this.rising || feet.y > top - min(0.3, (top - low) * 0.5))) feet.y += (top - feet.y) * (1 - exp(-dt * 2.5));
    if (feet.y > top) { if (v.y > 0) { v.y = 0; feet.y = max(top, old.y); } feet.y = top + (feet.y - top) * exp(-dt * 6); }
    if (feet.y > top - 0.03 && v.y > -0.1) this.rising = false; // not yet while a fall still carries the body down

    world.push(feet, EYE - 0.29, EYE + 0.3, RADIUS, surfaced);
    // the water of a pool ends at its box or outline, whatever its walls are like
    const wet = (x: number, z: number) => world.basin(x, min(feet.y + EYE, still), z) === pool;
    if (pool && !wet(feet.x, feet.z)) { if (wet(old.x, feet.z)) feet.x = old.x; else if (wet(feet.x, old.z)) feet.z = old.z; else { feet.x = old.x; feet.z = old.z; } }
    this.push(dt, wish);

    ({ floor, low } = this.bed(feet.y + EYE)); low -= EYE;
    if (feet.y < low) { feet.y = max(low - 0.12, feet.y + (low - feet.y) * (1 - exp(-dt * 12))); v.y = max(0, v.y); }
    if (still - floor < SWIM.SHALLOW) this.stand();
  }

  /** Notes how long the body has wanted to move without getting anywhere. */
  private push(dt: number, wish: THREE.Vector3) {
    const moved = ((this.feet.x - this.old.x) * wish.x + (this.feet.z - this.old.z) * wish.z) / Math.max(1e-6, wish.length() * dt);
    this.stuck = wish.length() > 0.3 && moved < wish.length() * 0.25 ? this.stuck + dt : 0;
  }
}
