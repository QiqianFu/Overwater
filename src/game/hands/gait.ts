import * as THREE from 'three/webgpu';
import type { Game } from '../game';
import { FORE, UPPER, frameOf, type Pose, type Side } from './pose';

const V = THREE.Vector3, { sin, cos, PI, exp, abs, max, min } = Math, { smoothstep: ease, lerp } = THREE.MathUtils;
/** Shoulders of a standing person from his eyes, millimetres, when he looks ahead. */
const LEVEL = new V(182, -252, 88);
/** The same for a head that is bent down: the eyes come forward over the chest. `pitch` as in Intent, `side` 1 = right. */
export function shoulderAt(pitch: number, side: number, out: THREE.Vector3) { const d = sin(max(0, min(1.4, -pitch))); return out.set(side * LEVEL.x, LEVEL.y + 45 * d * d, LEVEL.z + 105 * d + 70 * ease(-pitch, 1.05, 1.5)); }

/** A weight on a spring: gives the arms their inertia. */
class Spring {
  x = 0; v = 0;
  constructor(private w: number, private z: number) {}
  step(dt: number, aim: number) { for (let n = max(1, Math.ceil(dt / 0.012)), i = 0, h = dt / n; i < n; i++) { this.v += (this.w * this.w * (aim - this.x) - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; } return this.x; }
}

/**
 * How the free arms hang and swing, and the little movement of the eyes. The phase is that of the footsteps one hears
 * (SoundState.stride): a foot lands at every whole number, and then the arms are at the ends of their swing.
 */
export class Gait {
  /** 0..1: how much one walks, and how much of that is running. */
  walk = 0; run = 0; private air = 0; private swim = 0; phase = 0;
  /** Smoothed speed over the ground, metres per second. */
  get pace() { return this.speed; }
  /** Movement of the eyes in metres (right, up) and their roll. */
  readonly bob = { x: 0, y: 0, roll: 0 };
  /** Strength of the movement of the eyes; 0 = off. */
  view = 1;
  private turn = new Spring(11, 0.55); private rise = new Spring(13, 0.42); private push = new Spring(9, 0.6); private dip = new Spring(15, 0.5); private tilt = new Spring(12, 0.6);
  private speed = 0; private yaw = 0; private pitch = 0; private last = new V(); private fall = 0; private mode = ''; private clock = 0; private started = false;

  constructor(private game: Game) {}

  update(dt: number) {
    this.clock += dt;
    const { walker, input, world } = this.game.ctx, foot = this.game.controller === walker, { feet } = walker, moved = Math.hypot(feet.x - this.last.x, feet.z - this.last.z), jumped = !this.started || moved > 3, up = jumped ? 0 : (feet.y - this.last.y) / max(dt, 1e-3);
    this.last.copy(feet); this.started = true; const now = foot && !jumped ? moved / max(dt, 1e-3) : 0, mode = foot ? walker.mode : 'ride', before = this.speed; this.speed += (now - this.speed) * (1 - exp(-dt * 9));
    const grounded = mode === 'walk' || (mode === 'air' && abs(up) < 0.6), near = (v: number, aim: number, rate: number) => v + (aim - v) * (1 - exp(-dt * rate));
    this.walk = near(this.walk, grounded ? min(1, this.speed / 2.2) : 0, 8); this.run = near(this.run, grounded ? ease(this.speed, 2.9, 4.9) : this.run * 0.6, 5);
    this.air = near(this.air, mode === 'air' && this.game.ctx.world.sound.state.mode === 'air' ? 1 : 0, 6); this.swim = near(this.swim, mode === 'swim' || mode === 'fly' || mode === 'ride' ? 1 : 0, 5);
    // follow the footsteps softly, so that a stop, which sets them back, does not make the arms jump
    const { stride } = world.sound; let off = stride - this.phase; off -= 2 * Math.round(off / 2); const most = dt * (this.walk > 0.25 && now > 0.3 && mode === 'walk' ? 5 : 0.8); this.phase += max(-most, min(most, off * (1 - exp(-dt * 45))));

    const yaw = input.intent.yaw, pitch = input.intent.pitch, rate = (a: number) => (jumped ? 0 : max(-9, min(9, a / max(dt, 1e-3))));
    this.turn.step(dt, -rate(Math.atan2(sin(yaw - this.yaw), cos(yaw - this.yaw))) * 9); this.tilt.step(dt, -rate(pitch - this.pitch) * 7); this.yaw = yaw; this.pitch = pitch;
    if (mode === 'air') this.fall = max(0, -up); else { if (this.mode === 'air' && mode === 'walk' && this.fall > 1.2) { this.rise.v -= min(900, this.fall * 110); this.dip.v -= min(0.5, this.fall * 0.075); } this.fall = 0; }
    this.mode = mode; this.rise.step(dt, foot && mode === 'air' ? max(-60, min(40, -up * 10)) : 0); this.push.step(dt, foot ? max(-60, min(60, ((this.speed - before) / max(dt, 1e-3)) * 5)) : 0); this.dip.step(dt, 0);

    const s = 2 * PI * this.phase, w = this.walk * (1 - this.run), r = this.walk * this.run, k = this.view, { bob } = this;
    // lowest just after a foot has landed
    bob.y = k * (-(0.0045 * w + 0.011 * r) * cos(s - 0.5) + this.dip.x); bob.x = k * (0.0025 * w + 0.005 * r) * sin(PI * this.phase); bob.roll = k * (0.0006 * w + 0.0021 * r) * sin(PI * this.phase);
  }

  /** What is held up before the eyes moves a little with the steps and lags behind the turns of the head. */
  sway(out: THREE.Vector3, side: number) {
    const s = PI * this.phase, w = this.walk * (1 - this.run), r = this.walk * this.run;
    return out.set(this.turn.x * 0.6 + (5 * w + 15 * r) * sin(s), this.rise.x * 0.35 + this.tilt.x * 0.6 - (4 * w + 13 * r) * abs(cos(s)) + 2 * sin(this.clock * 0.77 + side), this.push.x * 0.25);
  }

  /** The free arm in the space of the body: origin at the eyes, z backwards, level whatever the eyes do. */
  arm(side: Side, out: Pose) {
    const { run, walk, air, swim } = this, c = cos(PI * this.phase) * side, ahead = max(0, c), lag = this.push.x * 0.0022;
    const theta = lerp(0.03 + 0.25 * walk * c, -0.1 + 0.78 * c, run * walk) - lag + 0.2 * air, bend = lerp(0.24 + walk * (0.1 + 0.2 * ahead), 1.62 + 0.3 * c, run * walk) + 0.36 * air, wide = lerp(0.1, 0.16, run) + 0.4 * air + (this.turn.x * side) * 0.0012;
    const S = shoulderAt(this.pitch, side, new V()), a = theta + bend, inward = lerp(0.05, 0.42, run * walk) * (0.6 + 0.4 * c), elbow = new V(S.x + side * UPPER * sin(wide), S.y - UPPER * cos(theta) * cos(wide), S.z - UPPER * sin(theta));
    const F = new V(-side * sin(inward) * sin(a) + side * 0.06, -cos(a), -sin(a) * cos(inward)).normalize(), T = new V(-side * lerp(0.35, 0.18, run), sin(a), -cos(a));
    const wrist = elbow.addScaledVector(F, FORE); wrist.y += this.rise.x; wrist.x += this.turn.x * (1.2 + run);
    // a runner's fists come up into the lower corners of the view at the front end of the swing
    const show = run * walk, seen = show * ease(this.pitch, -0.95, -0.35); wrist.y += seen * (34 + 46 * c); wrist.z -= seen * (45 + 45 * c); wrist.x += side * seen * (12 - 8 * c);
    // afloat the arms stay low, out of sight
    if (swim > 0.001) { wrist.lerp(new V(side * 260, -560, -170), swim); F.lerp(new V(-side * 0.3, -0.5, -0.8), swim); }
    F.y -= 0.12 * (1 - show); // the hand hangs a little from the wrist
    out.frame(frameOf(side, wrist, F, T)).shape(0.05, lerp(0.16, 0.8, show) - 0.1 * air, null); out.real = 0.3 * show; /* the forearm would reach the near plane */ out.aim = swim; return out;
  }
}
