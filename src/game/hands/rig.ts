import * as THREE from 'three/webgpu';
import { settings } from '../../menu/store';
import type { Game } from '../game';
import type { Acts } from './acts';
import { Gait, shoulderAt } from './gait';
import type { Carried } from './items';
import { RoomLight } from './light';
import { HandMesh } from './mesh';
import { AT, FORE, Pose, UPPER, type Grasp, type Side } from './pose';

const V = THREE.Vector3, Q = THREE.Quaternion, { min, max, exp, hypot, sin, cos } = Math, { lerp } = THREE.MathUtils;
/** Who gives way to whom. A higher number wins; the arms of the gait (0) take what nobody wants. */
export const PRIORITY = { swim: 10, item: 20, vehicle: 30, rod: 40, fish: 50, act: 60 } as const;
/** Shoulders and elbows for things held up in the view. */
const RAISED = new V(188, -255, 40);
const SIDES: Side[] = [1, -1], LEFT_FIRST: Side[] = [-1, 1];

/** Somebody who wants a hand. It is asked for the pose once per frame, after everything in the world has moved. */
export interface Claim {
  /** Change it whenever the pose jumps: the hand then glides over from where it is. */
  key: string; priority: number;
  /** Seconds to get there. */
  ease?: number;
  /** Millimetres in the space of the eyes, see pose.ts. */
  write(out: Pose, rig: Hands): void;
  /** The pose was worked out for a thing that the other hand carries: whatever moves that hand moves this one too. */
  follow?: Side;
  /** No swaying: the hand is on something that stands still. */
  still?: boolean;
  /** Both arms and the carried object stay at the same camera scale even when looking down. */
  viewOnly?: boolean;
}

/** One hand: what it should do, what is seen, and the glide between the two. */
class Arm {
  readonly target: Pose; readonly shown: Pose; key = ''; claim: Claim | null = null; next: Claim | null = null;
  readonly off = new Float32Array(AT.size); readonly vel = new Float32Array(AT.size); private last = new Float32Array(AT.size); private speed = new Float32Array(AT.size); private lastTurn = new Q(); private spin = new V();
  readonly turn = new V(); readonly turnVel = new V(); at = 1; readonly elbow = new V(); time = 0.3; back = 0; visible = false; fresh = true;
  constructor(readonly side: Side) { this.target = new Pose(side); this.shown = new Pose(side); }

  /** `dt` 0: a jump, nothing to glide from. */
  settle(dt: number, key: string, time: number) {
    const { target, shown, off, vel, last, speed } = this, t = target.v, s = shown.v;
    if (this.fresh || dt <= 0) { this.at = 1; this.key = key; }
    else if (key !== this.key) {
      this.key = key; this.time = time; this.at = 0;
      for (let i = 0; i < AT.size; i++) { off[i] = last[i] - t[i]; vel[i] = speed[i]; }
      const v = hypot(vel[0], vel[1], vel[2]); if (v > 2500) for (let i = 0; i < 3; i++) vel[i] *= 2500 / v;
      logOf(qa.copy(this.lastTurn).multiply(target.turn(qb).invert()), this.turn); this.turnVel.copy(this.spin).clampLength(0, 9);
    }
    if (this.at < 1) {
      this.at = min(1, this.at + dt / this.time); const u = this.at, u3 = u * u * u, a = 1 - u3 * (10 - 15 * u + 6 * u * u), b = (u - u3 * (6 - 8 * u + 3 * u * u)) * this.time;
      for (let i = 0; i < AT.size; i++) s[i] = t[i] + off[i] * a + vel[i] * b;
      expOf(va.copy(this.turn).multiplyScalar(a).addScaledVector(this.turnVel, b), qa).multiply(target.turn(qb)).normalize().toArray(s, AT.turn);
    } else s.set(t);
    if (!this.fresh && dt > 0) { for (let i = 0; i < AT.size; i++) speed[i] = (s[i] - last[i]) / dt; logOf(qa.fromArray(s, AT.turn).multiply(qb.copy(this.lastTurn).invert()), this.spin).divideScalar(dt); } else { speed.fill(0); this.spin.set(0, 0, 0); }
    last.set(s); this.lastTurn.fromArray(s, AT.turn); this.fresh = false;
  }
}
const qa = new Q(), qb = new Q(), qc = new Q(), va = new V(), vb = new V(), vc = new V(), vd = new V(), ve = new V();
const logOf = (q: THREE.Quaternion, out: THREE.Vector3) => { const s = q.w < 0 ? -1 : 1, l = hypot(q.x, q.y, q.z), a = 2 * Math.atan2(l, q.w * s); return out.set(q.x, q.y, q.z).multiplyScalar(l < 1e-7 ? 0 : (s * a) / l); };
const expOf = (v: THREE.Vector3, out: THREE.Quaternion) => { const a = v.length(); return a < 1e-7 ? out.identity() : out.setFromAxisAngle(vd.copy(v).divideScalar(a), a); };

/**
 * The player's two hands. There is only this one pair: whoever needs a hand claims it, every frame anew, and the claim with
 * the highest priority gets it. When the owner or the pose changes the hand glides over; it never jumps and never doubles.
 */
export class Hands {
  readonly mesh = new HandMesh(); readonly gait: Gait; readonly light: RoomLight;
  /** Where the eyes are and look in this frame, with the movement of the steps. */
  readonly eye = new V(); readonly view = new Q(); readonly level = new Q();
  /** Gestures and the thing one carries; set by system.ts while the game loads. */
  acts!: Acts; items!: Carried;
  /** Wetness 0..1. */
  wet = 0;
  readonly stats = { ms: 0, drawn: 0 };
  private arms: Record<Side, Arm> = { [1]: new Arm(1), [-1]: new Arm(-1) } as Record<Side, Arm>;
  private lastEye = new V(); private frame = 0; private warm = 4; private free = [9, 9]; private e = new THREE.Euler(0, 0, 0, 'YXZ'); private near = 0.1;
  private base: Record<Side, Claim>;

  constructor(readonly game: Game) {
    const { scene, world } = game.ctx; this.gait = new Gait(game); this.light = new RoomLight(world); this.light.apply(this.mesh.material); scene.add(this.mesh.mesh);
    const arm = (s: Side): Claim => ({ key: 'free', priority: 0, ease: 0.42, write: (out) => { this.gait.arm(s, out); this.fromBody(out, 1 - out.v[AT.aim]); } });
    this.base = { [1]: arm(1), [-1]: arm(-1) } as Record<Side, Claim>;
    this.gait.view = settings.get('bob') ? 1 : 0;
  }

  claim(side: Side, c: Claim) { const a = this.arms[side]; if (!a.next || c.priority > a.next.priority) a.next = c; }
  /** Would a claim of this priority get the hand? Judged by who has it now. */
  available(side: Side, priority: number) { return (this.arms[side].claim?.priority ?? 0) < priority; }
  /** Whose the hand is now: the first word of the key. */
  owner(side: Side) { return this.arms[side].key.split(' ')[0]; }
  arm(side: Side) { return this.arms[side]; }
  /** Has the hand reached the pose it was asked for? */
  arrived(side: Side, key?: string) { const a = this.arms[side]; return a.at >= 1 && (!key || a.key === key); }

  /** From the body, which stands upright, to the eyes. */
  private fromBody(p: Pose, share: number) { qc.copy(this.view).invert().multiply(this.level); if (share < 1) qc.slerp(qb.identity(), 1 - share); p.move(qc, vc.set(0, 0, 0)); }
  /** A point or a direction of the world in the space of the eyes. */
  toView(p: THREE.Vector3, out: THREE.Vector3) { return out.copy(p).sub(this.eye).multiplyScalar(1000).applyQuaternion(qc.copy(this.view).invert()); }
  dirToView(d: THREE.Vector3, out: THREE.Vector3) { return out.copy(d).applyQuaternion(qc.copy(this.view).invert()); }
  toWorld(p: THREE.Vector3, out: THREE.Vector3) { return out.copy(p).multiplyScalar(0.001).applyQuaternion(this.view).add(this.eye); }

  /** How the hand that is seen differs from the pose that was asked for: moves a thing along with the hand that holds it. */
  drift(side: Side, turn: THREE.Quaternion, shift: THREE.Vector3) {
    const a = this.arms[side]; a.shown.turn(turn).multiply(a.target.turn(qb).invert()); return shift.copy(a.shown.wrist(va)).sub(a.target.wrist(vb).applyQuaternion(turn));
  }
  /** Metres per millimetre at which the hand is drawn, for things that touch it. */
  scale(side: Side) { return this.scaleOf(this.arms[side].shown.v[AT.scale]); }
  private scaleOf(real: number) { return lerp(max(0.00036, (this.near + 0.004) / 290), 0.001, max(0, min(1, real))); }
  /** Places an object that is modelled in millimetres (`size` 1) or metres (1000) and was put at `at`, `turn` in the space of the eyes. */
  carry(o: THREE.Object3D, side: Side, at: THREE.Vector3, turn: THREE.Quaternion, size = 1) {
    const k = this.scale(side), shift = this.drift(side, qa, vc); o.position.copy(at).applyQuaternion(qa).add(shift).multiplyScalar(k).applyQuaternion(this.view).add(this.eye);
    o.quaternion.copy(turn).premultiply(qa).premultiply(this.view); o.scale.setScalar(k * size); o.updateMatrixWorld();
  }

  /** Seats the digits of a pose on the real surface of a thing. Measured once per grasp, when the hand has closed. */
  fit(p: Pose, g: Grasp, amount: number) {
    if (!g.contact) return;
    if (!g.offsets && amount >= 1) {
      this.mesh.write(p, va.set(0, 0, 0), vb.set(0, -200, 0), 1); const { geometry, digits } = this.mesh.posed(p.side), order = digits.length; g.offsets = [];
      for (let i = 0; i < order; i++) g.offsets.push(g.contact(geometry, digits[i][0], digits[i][1], i === 4));
    }
    g.offsets?.forEach((o, i) => p.shiftDigit(i, o, amount));
  }

  /** Takes over the eyes from the body or the vehicle. */
  look() {
    const c = this.game.controller, i = this.game.ctx.input.intent, { bob } = this.gait, walks = c === this.game.ctx.walker;
    if (c.view) this.view.copy(c.view); else this.view.setFromEuler(this.e.set(i.pitch, i.yaw, walks ? bob.roll : 0));
    this.level.setFromEuler(this.e.set(0, c.heading ?? i.yaw, 0)); this.eye.copy(c.eye); if (walks) { this.eye.x += cos(i.yaw) * bob.x; this.eye.z -= sin(i.yaw) * bob.x; this.eye.y += bob.y; }
  }

  /** Once per frame, after all systems have made their claims. */
  update(dt: number) {
    const t0 = performance.now(), { camera, world } = this.game.ctx; this.gait.update(dt); this.look(); this.near = camera.near; this.frame++;
    const jumped = this.eye.distanceTo(this.lastEye) > 3; this.lastEye.copy(this.eye); const { mesh } = this.mesh; let any = false;
    for (const s of SIDES) { const a = this.arms[s]; a.claim = a.next ?? this.base[s]; a.next = null; }
    for (const side of this.arms[1].claim!.follow ? LEFT_FIRST : SIDES) {
      const a = this.arms[side], c = a.claim!;
      c.write(a.target, this); if (c.follow) { const shift = this.drift(c.follow, qa, ve); a.target.move(qa, shift); }
      if (!c.still && a.target.v[AT.aim] > 0.5 && !c.follow) { const s = this.gait.sway(va, side), v = a.target.v; v[0] += s.x; v[1] += s.y; v[2] += s.z; }
      a.settle(jumped ? 0 : dt, c.key, c.ease ?? 0.3); if (!c.still) this.keepOff(a, dt); any = this.draw(a) || any;
    }
    // drawn far below at first, so that nothing has to be compiled or sent when a hand comes up for the first time
    if (this.warm > 0) { this.warm--; mesh.visible = true; mesh.matrix.makeTranslation(this.eye.x, this.eye.y - 70, this.eye.z); for (const s of SIDES) { const a = this.arms[s]; this.mesh.write(a.shown, va.set(0, 0, 0), vb.set(0, -200, -200), 0.001); } }
    else { mesh.visible = any; if (any) mesh.matrix.compose(this.eye, this.view, vc.set(1, 1, 1)); }
    mesh.matrixWorld.copy(mesh.matrix); if (any || this.warm) { this.mesh.wet(1, this.wet); this.mesh.wet(-1, this.wet); this.light.update(world.rooms.current); }
    this.stats.drawn = any ? 1 : 0;
    this.stats.ms += (performance.now() - t0 - this.stats.ms) * 0.03;
  }

  /** Close to a wall the hand comes back towards the body instead of going into it. Drawn at its smallest it could not anyway. */
  private keepOff(a: Arm, dt: number) {
    const i = a.side > 0 ? 0 : 1, { physics } = this.game.ctx.world, w = a.shown.wrist(va), shoulder = this.shoulder(a, vb), tip = a.shown.point(0, 10, 150, ve), way = tip.clone().sub(shoulder), L = way.length();
    if ((this.frame + i * 2) % 4 === 0 && (a.visible || this.free[i] > 8e3 || a.back > 1)) { const from = this.toWorld(shoulder, new V()); this.free[i] = a.visible ? physics.reach(from, this.toWorld(tip, new V()), 0.14) * 1000 : 9e3; }
    const want = max(0, min(230, L + 45 - this.free[i])); a.back += (want - a.back) * (1 - exp(-dt * 11)); if (a.back < 0.5) return;
    way.divideScalar(L); w.addScaledVector(way, -a.back); w.y -= a.back * 0.25; w.toArray(a.shown.v); 
  }

  private shoulder(a: Arm, out: THREE.Vector3) {
    shoulderAt(this.pitch(), a.side, out).applyQuaternion(qc.copy(this.view).invert().multiply(this.level)); const { aim } = AT, k = max(0, min(1, a.shown.v[aim]));
    return out.lerp(vd.set(RAISED.x * a.side, RAISED.y, RAISED.z), k);
  }

  /** Bends the arm so that the hand is where it should be; when it is too far the arm gives a little and then the body leans. */
  private draw(a: Arm) {
    const { side, shown } = a, w = shown.wrist(new V()), s = this.shoulder(a, new V()), way = new V().subVectors(w, s); let d = way.length();
    const full = (UPPER + FORE) * 0.985, stretch = max(1, min(1.22, d / full)), u = UPPER * stretch, f = FORE * stretch;
    if (d > (u + f) * 0.985) {
      // leaning forward: the shoulder comes along, but always outside of the picture, where the rest of the body would be
      const lean = 1 - ((u + f) * 0.985) / d, most = THREE.MathUtils.smoothstep(lean * d, 0, 110); s.addScaledVector(way, lean);
      if (most > 0 && this.seen([s, 125])) {
        const L = s.distanceTo(w), a = s.clone().sub(w).normalize(), b = new V(side * 0.4, -1, 0.12).normalize(), at = (k: number) => s.copy(a).lerp(b, k).normalize().multiplyScalar(L).add(w); let lo = 0, hi = 1;
        for (let i = 0; i < 7; i++) { const k = (lo + hi) / 2; at(k); if (this.seen([s, 125])) lo = k; else hi = k; } at(hi * most);
      }
      way.subVectors(w, s); d = way.length();
    }
    if (d < 90) { s.addScaledVector(way, 1 - 90 / max(1, d)); way.subVectors(w, s); d = way.length(); }
    // the elbow points down, out and a little back
    const pole = new V(side * 0.62, -1, 0.25), k = max(0, min(1, shown.v[AT.aim])); qc.copy(this.view).invert().multiply(this.level); pole.applyQuaternion(qc).lerp(vd.set(side * 0.55, -1, 0.1), k);
    way.divideScalar(d); const along = (d * d + u * u - f * f) / (2 * d), out = Math.sqrt(max(0, u * u - along * along)); pole.addScaledVector(way, -pole.dot(way)).normalize();
    const elbow = s.clone().addScaledVector(way, along).addScaledVector(pole, out);
    a.elbow.copy(elbow); a.visible = !(this.game.controller as { chase?: boolean }).chase && this.seen([w, 75], [elbow, 70], [vb.lerpVectors(elbow, w, 0.5).clone(), 65], [shown.point(0, 15, 85, new V()), 95], [s, 95], [vc.lerpVectors(s, elbow, 0.5).clone(), 75]);
    this.mesh.viewNear.value.setComponent(side>0 ? 0 : 1, a.claim?.viewOnly ? this.near : 0);
    if (!a.visible) { this.mesh.hide(side); return false; }
    // looking down at oneself, the shoulders are so close that they need their true size to stay in front of the near plane
    const real = a.claim?.viewOnly ? shown.v[AT.scale] : max(shown.v[AT.scale], 0.45 * THREE.MathUtils.smoothstep(-this.pitch(), 0.45, 0.9)); this.mesh.write(shown, s, elbow, this.scaleOf(real)); return true;
  }
  private pitch() { return Math.asin(max(-1, min(1, vd.set(0, 0, -1).applyQuaternion(this.view).y))); }

  /** Is any of these balls (millimetres, eye space) within the picture? */
  private seen(...balls: [THREE.Vector3, number][]) {
    const { camera } = this.game.ctx, t = Math.tan((camera.getEffectiveFOV() * Math.PI) / 360), x = t * camera.aspect, cy = 1 / hypot(1, t), cx = 1 / hypot(1, x);
    for (const [p, r] of balls) if (p.z < r && (-p.z * t - Math.abs(p.y)) * cy > -r && (-p.z * x - Math.abs(p.x)) * cx > -r) return true;
    return false;
  }
}
