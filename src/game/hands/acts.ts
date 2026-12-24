import * as THREE from 'three/webgpu';
import type { DoorGroup, Room } from '../../world/rooms';
import { grip, type Pose, type Side } from './pose';
import { PRIORITY, type Hands } from './rig';
import { pinch, point, press } from './shapes';

const V = THREE.Vector3, { min, max, sin, PI } = Math, ease = (t: number, a = 0, b = 1) => THREE.MathUtils.smoothstep(t, a, b), SIDES: Side[] = [1, -1];

/** One stretch of a gesture. `write` gets the seconds since the stretch began. */
export interface Stage { seconds: number; ease?: number; key?: string; still?: boolean; write(out: Pose, t: number, rig: Hands): void; end?(): void }
interface Act { stages: Stage[]; i: number; t: number; name: string; /** So that the same gesture twice in a row still glides. */ n: number; until?: () => boolean }
/** Metres from the shoulder that an arm reaches with a little help from the back. */
const REACH = 1.02;

/** Short gestures with a beginning and an end: door handles, switches, taking and giving. Each hand does one at a time. */
export class Acts {
  private count = 0; private acts = new Map<Side, Act>(); /** Eases the player a step closer to what he reaches for. */ private pull: { x: number; z: number; left: number; wait?: number } | null = null;
  constructor(private hands: Hands) {}
  busy(side: Side) { return this.acts.has(side); }
  /** A hand that has nothing better to do; the right one unless `near` lies clearly to the left. World space. */
  hand(near?: THREE.Vector3 | null, use = false): Side | null {
    const free = (s: Side) => !this.busy(s) && this.hands.available(s, use ? PRIORITY.act : PRIORITY.item), left = near && this.hands.toView(near, new V()).x < -60, first: Side = left ? -1 : 1; return free(first) ? first : free(-first as Side) ? (-first as Side) : null;
  }
  play(side: Side, name: string, stages: Stage[]) { this.acts.set(side, { stages, i: 0, t: 0, name, n: this.count++ }); }
  stop(side: Side) { this.acts.delete(side); }

  update(dt: number) {
    for (const s of SIDES) {
      const a = this.acts.get(s); if (!a) continue; a.t += dt; let g = a.stages[a.i]; while (g && a.t >= g.seconds) { a.t -= g.seconds; g.end?.(); g = a.stages[++a.i]; } if (!g) { if (this.acts.get(s) === a) this.acts.delete(s); continue; }
      const t = a.t, stage = g; this.hands.claim(s, { key: `act ${a.name} ${a.n} ${g.key ?? a.i}`, priority: PRIORITY.act, ease: g.ease ?? min(0.3, g.seconds), still: g.still ?? true, write: (out) => stage.write(out, t, this.hands) });
    }
    const p = this.pull; if (p && (p.wait = (p.wait ?? 0) - dt) <= 0) {
      const { walker, world: { physics } } = this.hands.game.ctx, k = min(1, dt / p.left), { feet, eye } = walker, x = feet.x, z = feet.z, to = new V(x + p.x * k, feet.y, z + p.z * k); p.x *= 1 - k; p.z *= 1 - k; p.left -= dt; if (p.left <= 0 || walker.mode !== 'walk') this.pull = null;
      physics.push(to, walker.reach, 1.78, 0.28, true); if (Math.abs(physics.floor(to.x, to.z, feet.y + 0.4) - feet.y) < 0.2) { feet.x = to.x; feet.z = to.z; eye.x += to.x - x; eye.z += to.z - z; }
    }
  }

  /** Metres from the shoulder on that side to a place. */
  private far(side: Side, at: THREE.Vector3) { const { hands } = this, s = new V(side * 0.18, -0.25, 0.05).applyQuaternion(hands.level).add(hands.eye); return s.distanceTo(at); }
  /** Brings a place that is out of reach into it: a step forward of at most 70 cm. */
  private approach(side: Side, at: THREE.Vector3, seconds: number) {
    const over = this.far(side, at) - 0.8, { feet } = this.hands.game.ctx.walker; if (over <= 0 || this.hands.game.controller !== this.hands.game.ctx.walker) return;
    const x = at.x - feet.x, z = at.z - feet.z, L = Math.hypot(x, z), d = min(0.7, over * 1.12, L - 0.5); if (d > 0.02) this.pull = { x: (x / L) * d, z: (z / L) * d, left: seconds };
  }
  /** A step back from a leaf that opens towards the player. */
  private makeRoom(room: Room, leaf: DoorGroup['leaves'][number], handle: THREE.Vector3, out: THREE.Vector3, seconds: number, wait: number) {
    const { controller, ctx: { walker } } = this.hands.game; if (controller !== walker) return; const hinge = new V().setFromMatrixPosition(leaf.group.matrix).applyMatrix4(room.placed.matrix), x = walker.feet.x - hinge.x, z = walker.feet.z - hinge.z, reach = Math.hypot(handle.x - hinge.x, handle.z - hinge.z) + 0.42, b = x * out.x + z * out.z, c = x * x + z * z - reach * reach;
    if (c < 0) { const d = min(0.75, -b + Math.sqrt(b * b - c)); this.pull = { x: out.x * d, z: out.z * d, left: seconds, wait }; }
  }
  /** The same place, or the nearest one that the arm reaches. */
  private within(side: Side, at: THREE.Vector3) { const d = this.far(side, at); return d <= REACH + 0.12 ? at : at.clone().lerp(this.hands.eye.clone().add(new V(0, -0.25, 0)), 1 - (REACH + 0.12) / d); }

  // ---------------------------------------------------------------- doors
  /** Takes the handle, moves with the leaf as far as the arm goes, lets go. Returns the seconds until the door should start to move. */
  door(room: Room, g: DoorGroup, opens: boolean): number {
    const { hands } = this, list = room.grips(g).filter((o) => o.out.dot(new V().subVectors(hands.eye, o.at)) > 0.02).sort((a, b) => a.at.distanceTo(hands.eye) - b.at.distanceTo(hands.eye)); if (!list.length) return 0;
    const first = list[0], second = list.find((o) => o.leaf !== first.leaf && o.at.distanceTo(first.at) < 0.6), after = room.grips(g, 0.6).find((o) => o.leaf === first.leaf && o.grip === first.grip)!, comes = after.at.clone().sub(first.at).dot(first.out) * (opens ? 1 : 0);
    const both = second && this.hand(first.at) && this.hand(null) && hands.available(-1, PRIORITY.item) && hands.available(1, PRIORITY.item) && !this.busy(1) && !this.busy(-1), pairs: [Side, typeof first][] = [];
    if (both) { const x = (o: typeof first) => hands.toView(o.at, new V()).x, [l, r] = x(first) < x(second) ? [first, second] : [second, first]; pairs.push([1, r], [-1, l]); }
    else {
      let side = this.hand(first.at); if (side === null) return 0;
      if (first.grip.how === 'slot') { const way = hands.dirToView(after.at.clone().sub(first.at).multiplyScalar(opens ? 1 : -1), new V()), want: Side = way.x < 0 ? 1 : -1; if (!this.busy(want) && hands.available(want, PRIORITY.item)) side = want; }
      pairs.push([side, first]);
    }
    const time = 0.34; if (comes < 0.12) this.approach(pairs[0][0], first.at, time); else this.makeRoom(room, first.leaf, first.at, first.out, g.time * 0.55, time + 0.05);
    for (const [side, o] of pairs) {
      const held = () => { const k = room.grips(g).find((q) => q.leaf === o.leaf && q.grip === o.grip)!; return k; };
      const write = (open: (t: number) => number, turn: (t: number) => number) => (out: Pose, t: number) => { const h = held(); this.handle(side, out, h.at, h.out, h.axis, o.grip.how, o.grip.radius, open(t), turn(t)); };
      const stays = g.time * (comes > 0.12 ? 0.42 : 0.5);
      this.play(side, 'door', [{ key: 'hold', seconds: time, ease: time, write: write((t) => 1 - ease(t, time * 0.62, time), () => 0) },
        { key: 'hold', seconds: stays, write: write((t) => ease(t, stays - 0.07, stays), (t) => ease(t, 0, 0.12) * (1 - ease(t, 0.3, 0.5))), },
        ]);
      const act = this.acts.get(side)!; act.until = () => this.far(side, held().at) > REACH + 0.1;
    }
    return time;
  }
  /** Lets go of a handle that has moved out of reach. */
  private slip() { for (const [s, a] of this.acts) if (a.until && a.i > 0 && a.until()) this.acts.delete(s); }

  private handle(side: Side, out: Pose, at: THREE.Vector3, face: THREE.Vector3, axis: THREE.Vector3, how: string, radius: number, open: number, turn: number) {
    const { hands } = this, p = hands.toView(this.within(side, at), new V()), into = hands.dirToView(face, new V()).negate(), up = hands.dirToView(new V(0, 1, 0), new V()), a = hands.dirToView(axis, new V());
    if (how === 'lever') { // over the lever from above, the thumb towards the middle of the body
      const T = a.multiplyScalar(a.x * -side < 0 ? -1 : 1), F = into.addScaledVector(up, -0.5 - 0.35 * turn).projectOnPlane(T).normalize(); grip(out, p.addScaledVector(up, -4 * turn), T.normalize(), F, radius * 1000, open * 0.75);
    } else if (how === 'bar') { const T = a.multiplyScalar(Math.sign(a.dot(up)) || 1).normalize(), away = new V(side, 0, 0); grip(out, p, T, into.addScaledVector(away, -0.35).projectOnPlane(T).normalize(), radius * 1000, open * 0.75); }
    else if (how === 'knob') pinch(out, p, into.addScaledVector(up, 0.12), new V(-side * 0.6, 0.8, 0), radius * 2000, open * 0.6);
    else { // finger tips in the hollow of a sliding door
      const F = into.addScaledVector(new V(-side, 0, 0), 0.55).normalize(), f = { F, T: up.clone().projectOnPlane(F).normalize(), N: new V(), wrist: new V() }; f.N.crossVectors(f.T, F).multiplyScalar(side); f.wrist.copy(p).addScaledVector(F, -164).addScaledVector(f.N, -13).addScaledVector(f.T, 2);
      out.frame(f).shape(0, 0.12, null);
    }
    out.real = 1; out.aim = 0.35;
  }

  // ---------------------------------------------------------------- short touches
  /** Presses or touches a place with the finger. `what` runs when it does. The place is found on the surface in front of `at`. */
  touch(at: THREE.Vector3, what?: () => void, side = this.hand(at)): boolean {
    if (side === null) { what?.(); return false; } const { hands } = this, { physics } = hands.game.ctx.world, way = at.clone().sub(hands.eye), d = physics.reach(hands.eye, at, 0.1), surface = d < way.length() + 0.1 ? hands.eye.clone().addScaledVector(way.normalize(), d) : at.clone();
    this.approach(side, surface, 0.3); const F = way.normalize(), write = (gap: (t: number) => number) => (out: Pose, t: number) => { const dir = hands.dirToView(F, new V()), p = hands.toView(this.within(side, surface), new V()).addScaledVector(dir, -gap(t)); point(out, p, dir.add(new V(-side * 0.1, 0.1, 0)), new V(-side, 0.35, 0)); out.real = 1; out.aim = 0.35; };
    this.play(side, 'touch', [{ key: 'to', seconds: 0.3, write: write((t) => 26 * (1 - ease(t, 0.22, 0.3))), end: what }, { key: 'to', seconds: 0.16, write: write((t) => 20 * ease(t, 0.05, 0.16)) }]); return true;
  }
  /** Points a hand at something across the room, as with a remote control. */
  click(at: THREE.Vector3, what?: () => void) {
    const side = this.hand(null); if (side === null) { what?.(); return; }
    this.play(side, 'click', [{ key: 'to', seconds: 0.34, ease: 0.32, still: false, write: (out) => this.aim(side, out, at, 0), end: what }, { key: 'to', seconds: 0.24, still: false, write: (out, t) => this.aim(side, out, at, sin(PI * min(1, t / 0.14))) }]);
  }
  private aim(side: Side, out: Pose, at: THREE.Vector3, down: number) { const p = new V(side * 120, -150, -330), F = this.hands.toView(at, new V()).sub(p).normalize(); point(out, p.addScaledVector(F, 130), F.addScaledVector(new V(0, 1, 0), -0.12 * down), new V(-side, 0.5, 0)); out.aim = 1; out.real = 0; }

  /** Reaches out with an open palm to somebody or something, and back. `given`: when the hand is there. */
  offer(at: THREE.Vector3, given?: () => void, palmUp = true, side = this.hand(null)) {
    if (side === null) { given?.(); return; } const { hands } = this;
    this.play(side, 'offer', [{ key: 'to', seconds: 0.42, ease: 0.42, still: false, write: (out) => this.reachOut(side, out, at, palmUp), end: given }, { key: 'to', seconds: 0.3, still: false, write: (out) => this.reachOut(side, out, at, palmUp) }]); void hands;
  }
  private reachOut(side: Side, out: Pose, at: THREE.Vector3, palmUp: boolean) { const p = this.hands.toView(at, new V()), d = p.length(); if (d > 620) p.multiplyScalar(620 / d); p.y = max(p.y, -240); p.x += side * 40; press(out, p, new V(-side * 0.25, 0.1, -1), new V(0, palmUp ? 1 : -1, 0), 0.25); out.aim = 1; out.real = 0; }

  /** Both hands bring water to the face. */
  wash() {
    if (this.busy(1) || this.busy(-1) || !this.hands.available(1, PRIORITY.item) || !this.hands.available(-1, PRIORITY.item)) return false; this.hands.wet = 1;
    for (const s of SIDES) this.play(s, 'wash', [{ key: 'bowl', seconds: 0.5, ease: 0.42, still: false, write: (out) => this.bowl(s, out, 0) }, { key: 'bowl', seconds: 1, still: false, write: (out, t) => this.bowl(s, out, ease(t, 0, 0.36) * (1 - ease(t, 0.66, 1)), t) }]); return true;
  }
  private bowl(s: Side, out: Pose, up: number, t = 0) { const F = new V(-s * (0.42 - 0.2 * up), 0.35 + 1.1 * up, -0.95), at = new V(s * 46, -210 + 120 * up + (up > 0.9 ? 9 * sin(t * 26) : 0), -430 + 105 * up); press(out, at, F, new V(-s * 0.35, 0.9 - 0.7 * up, 0.25 + 0.9 * up), 0); for (let i = 0; i < 4; i++) out.straighten(i, 0.2); out.aim = 1; out.real = 0; }

  /** Both hands on the front edge of a lid that turns about its back edge. `lid` gives a point of the edge (world) for an angle; `set` moves the lid. */
  lift(edge: (side: Side, angle: number) => { at: THREE.Vector3; out: THREE.Vector3; up: THREE.Vector3 }, most: number, set: (angle: number) => void) {
    const { hands } = this; let angle = 0; for (const s of SIDES) {
      const write = (go: (t: number) => number) => (out: Pose, t: number) => { angle = go(t); if (s > 0) set(angle); const e = edge(s, angle), F = hands.dirToView(e.out, new V()).negate(), up = hands.dirToView(e.up, new V()), at = hands.toView(e.at, new V()); // finger tips under the edge, palm up
        press(out, at.addScaledVector(F, -72), F.addScaledVector(up, 0.12), up, 0.2); for (let i = 0; i < 4; i++) out.v[9 + i * 3] += 0.18; out.real = 1; out.aim = 0; };
      this.play(s, 'lift', [{ key: 'lid', seconds: 0.5, ease: 0.5, write: write(() => 0) }, { key: 'lid', seconds: 0.16, write: write(() => 0) }, { key: 'lid', seconds: 0.85, write: write((t) => most * 0.72 * ease(t, 0, 0.85)) },
        { key: 'lid', seconds: 0.25, write: (out, t) => { write(() => most * (0.72 + 0.28 * ease(t, 0, 0.25)))(out, t); }, end: () => { if (s > 0) set(most); } }]);
    }
  }
  /** Runs before the claims are read. */
  before(dt: number) { this.slip(); this.update(dt); }
}

