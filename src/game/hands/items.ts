import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, float, uniform, vec3 } from 'three/tsl';
import { MAT, type V3 } from '../../assets/kit';
import { CAMERA_ONLY } from '../../world/chunks';
import { grip, type Pose, type Side } from './pose';
import { PRIORITY, type Hands } from './rig';
import { served } from './served';
import { pinch, press, under } from './shapes';
import { t } from '../../world/language';

const V = THREE.Vector3, Q = THREE.Quaternion, { max, sin, PI } = Math, ease = (t: number, a = 0, b = 1) => THREE.MathUtils.smoothstep(t, a, b);

/** How a hand holds a thing. `at` and the directions are in the space of the model, millimetres. */
export interface Hold {
  how: 'grip' | 'under' | 'flat' | 'pinch';
  at: V3;
  /** Direction of the thumb along the handle (grip), and where the back of the hand points. For `under` and `flat`: `F` and the direction into the palm's thing. */
  T: V3; F: V3;
  radius: number;
  /** Tip of the thumb from the wrist along T, N, F when it does something of its own, for example on a switch. */
  thumb?: V3;
}
/** One moment of a use: what it changes in the place of the thing and of the second hand. */
export interface Moment { at: THREE.Vector3; turn: THREE.Euler; off?: Hold | ((out: Pose, eye: THREE.Matrix4) => void) | null; thumb?: V3; real?: number; /** The thing is out of sight for a while, and the hand that held it does something else. */ hidden?: boolean; bare?: (out: Pose) => void }
/** Whatever the player can carry before him. Register it with `defineHeld`. */
export interface HeldItem {
  id: string; name: string;
  /** In metres, with position, normal, tint and mat like every model of the game. `left`: 1 = whole, 0 = used up. */
  model(left: number): THREE.BufferGeometry;
  /** Which hand carries it, and how. */
  main: Side; hold: Hold;
  /** The other hand, for things that take two; it follows the first. */
  second?: Hold;
  /** Place of the model's origin before the eyes in millimetres, and its turn (radians about x, y, z, in the order y x z). */
  at: V3; turn: V3;
  /** Seconds of one use, how many uses it takes, and the movement: `t` seconds since it began. No `use`: nothing happens on a click. */
  use?: { seconds: number; times?: number; move(t: number, m: Moment, n: number): void; done?(n: number): void; /** What the left button does, for the hint. */ hint: string };
  /** Consumed when it has been used `times` times: one is taken from the backpack. */
  eaten?: boolean;
}

const book = new Map<string, HeldItem>();
export function defineHeld(i: HeldItem) { book.set(i.id, i); }
export const heldItem = (id: string): HeldItem | null => {
  const known = book.get(id); if (known) return known; const s = served(id); if (!s) return null;
  const mm = 1000, r = s.grip.r * mm, y = s.grip.y * mm; let item: HeldItem;
  if (s.kind === 'drink') {
    // up to the mouth, which is just below the picture, and tilted
    const up = (t: number) => ease(t, 0, 0.5) * (1 - ease(t, 1.35, 1.9));
    item = { id, name: id, main: 1, hold: { how: 'grip', at: [0, y, 0], T: [0, 1, 0], F: [-0.42, 0, -0.9], radius: r }, at: [92, -178 - y, -440], turn: [0.08, 0.5, -0.05], eaten: true,
      model: (left) => { const g = served(id, left)!; return mergeGeometries([g.body, ...(left > 0.02 ? g.parts : [])]); },
      use: { seconds: 1.9, times: 4, hint: t('喝一口', 'take a sip'), move: (t, m) => { const k = up(t), tip = ease(t, 0.42, 0.85) * (1 - ease(t, 1.2, 1.6)); m.at.lerp(new V(24, -128 - y * 0.8, -372), k); m.turn.x += 0.2 * k + 0.62 * tip; m.turn.y -= 0.32 * k; m.turn.z += 0.1 * k; } } };
  } else {
    const centres = s.parts.map((g) => { g.computeBoundingBox(); return g.boundingBox!.getCenter(new V()).multiplyScalar(mm).setY(g.boundingBox!.max.y * mm - 6); }), n = s.parts.length;
    item = { id, name: id, main: -1, hold: { how: 'under', at: [0, 0, 0], T: [1, 0, 0], F: [0.5, 0, -1], radius: r }, at: [-62, -205, -420], turn: [0.12, 0.2, 0], eaten: true,
      model: (left) => { const g = served(id)!; return mergeGeometries([g.body, ...g.parts.slice(n - Math.round(left * n))]); },
      use: { seconds: 1.75, times: n, hint: t('吃一口', 'take a bite'), move: (t, m, k) => {
        const c = centres[Math.min(n - 1, k)]; m.at.y += 14 * ease(t, 0, 0.4) * (1 - ease(t, 1, 1.5));
        m.off = t > 1.36 ? null : (out, eye) => { const from = c.clone().applyMatrix4(eye), mouth = new V(30, -176, -318), up = ease(t, 0.62, 1.12), at = from.lerp(mouth, up); at.y += 40 * sin(PI * up) + 26 * (1 - ease(t, 0.3, 0.46)) * (1 - up); pinch(out, at, new V(-0.6, -0.5 + 0.8 * up, -0.62 + 0.3 * up), new V(-0.6 + 0.2 * up, -0.1 + 0.6 * up, 0.7), 16, 0.55 * (1 - ease(t, 0.38, 0.54))); };
      } } };
  }
  book.set(id, item); return item;
};

/** The bite between the fingers leaves the plate and is gone at the mouth: seconds since the bite began. */
const BITE = [0.5, 1.14] as const;

type Stage = 'fetch' | 'carry' | 'use' | 'stow';

/** The thing in the player's hands, from taking it out to putting it away. */
export class Carried {
  item: HeldItem | null = null; stage: Stage = 'fetch'; /** Uses so far. */ used = 0; private t = 0; private clock = 0; private next: { id: string; from: THREE.Vector3 | null } | null = null; private from: THREE.Vector3 | null = null;
  readonly mesh: THREE.Mesh; readonly bite: THREE.Mesh; readonly glow = uniform(0); private shapes = new Map<string, THREE.BufferGeometry>();
  /** The torch: whoever makes the light reads this after the hands have moved. World space, metres. */
  readonly torch = { held: false, on: false, position: new V(), direction: new V(0, 0, -1) };
  private moment: Moment = { at: new V(), turn: new THREE.Euler(0, 0, 0, 'YXZ') }; private at = new V(); private turn = new Q(); private eye = new THREE.Matrix4(); private one = new V(1, 1, 1); private q = new Q(); private p = new V(); private warm = 5;
  onUsed: ((i: HeldItem, finished: boolean) => void) | null = null;

  constructor(private hands: Hands) {
    const m = new THREE.MeshStandardNodeMaterial(), mat = attribute<'float'>('mat', 'float'), tint = attribute<'vec3'>('tint', 'vec3'), is = (n: number) => mat.sub(n).abs().lessThan(0.5);
    m.colorNode = tint; m.roughnessNode = is(MAT.glass).select(float(0.1), is(MAT.metal).select(float(0.34), is(MAT.ceramic).select(float(0.16), is(MAT.fabric).select(float(0.92), float(0.52))))) as unknown as typeof m.roughnessNode;
    m.metalnessNode = is(MAT.metal).select(float(0.35), float(0)) as unknown as typeof m.metalnessNode; m.emissiveNode = is(MAT.lamp).select(tint.mul(this.glow), vec3(0)) as unknown as typeof m.emissiveNode; hands.light.apply(m);
    const blank = served('coffee')!.body, make = () => { const o = new THREE.Mesh(blank, m); o.layers.set(CAMERA_ONLY); o.frustumCulled = false; o.receiveShadow = true; o.matrixAutoUpdate = true; o.position.y = -90; hands.game.ctx.scene.add(o); return o; };
    this.mesh = make(); this.bite = make(); this.mesh.name = 'held item';
  }

  get holding() { return !!this.item; }
  get left() { const n = this.item?.use?.times; return n ? max(0, 1 - this.used / n) : 1; }
  /** Takes a thing out of the pocket, or from a place in the world. */
  take(id: string, from: THREE.Vector3 | null = null) {
    const i = heldItem(id); if (!i) return false;
    if (this.item) { this.next = { id, from }; this.stow(); return true; }
    this.item = i; this.stage = 'fetch'; this.t = this.used = 0; this.from = from?.clone() ?? null; this.torch.on = false; this.shape(); return true;
  }
  stow() { if (this.item && this.stage !== 'stow') { this.stage = 'stow'; this.t = 0; } }
  /** Lets go at once, because the hands are needed for something else. */
  drop() { this.item = null; this.next = null; this.mesh.visible = this.bite.visible = this.torch.on = this.torch.held = false; }
  use() {
    const i = this.item; if (!i?.use || this.stage !== 'carry') return false; this.stage = 'use'; this.t = 0; return true;
  }
  /** Where the thing is now, for tests: from its model (metres) to the world. */
  get matrix() { return this.mesh.matrixWorld; }

  /** A point of the forearm that carries the thing: 0 = elbow, 1 = wrist. Eye space. */
  forearm(out: THREE.Vector3, share: number) { const a = this.hands.arm(this.item?.main ?? -1); return out.copy(a.elbow).lerp(a.shown.wrist(this.p), share); }

  private shape(left = this.left) {
    const i = this.item!, key = `${i.id} ${left.toFixed(2)}`; let g = this.shapes.get(key); if (!g) this.shapes.set(key, (g = i.model(left))); this.mesh.geometry = g;
    const b = served(i.id)?.bite; if (b) this.bite.geometry = b;
  }

  update(dt: number) {
    if (this.warm > 0 && --this.warm === 0) this.mesh.visible = this.bite.visible = false; const i = this.item; if (!i) return; this.t += dt; this.clock += dt; const { hands } = this, other = (-i.main) as Side;
    if (!hands.available(i.main, PRIORITY.item + 1) || (i.second && !hands.available(other, PRIORITY.item + 1) && this.stage === 'use')) { if (this.stage !== 'fetch' || this.t > 0.1) { this.drop(); return; } }
    if (this.stage === 'fetch') {
      const world = this.from; if (this.t < (world ? 0.34 : 0.2)) {
        hands.claim(i.main, { key: 'item fetch', priority: PRIORITY.item, ease: world ? 0.32 : 0.2, still: !!world, write: (out) => { this.moment.at.set(...i.at); this.place(i, 0); this.pose(i.hold, out);
          if (world) { const at = hands.toView(world, new V()), far = at.length(); if (far > 820) at.multiplyScalar(820 / far); out.move(this.q.identity(), this.p.subVectors(at, this.point(i.hold.at))); out.real = 1; }
          else { const s = i.main; out.move(this.q.setFromAxisAngle(this.p.set(1, 0, 0), -0.7), new V(s * 90, -330, 60)); } } });
        return;
      }
      this.stage = 'carry'; this.t = 0;
    }
    if (this.stage === 'use' && this.t >= i.use!.seconds) { const n = this.used++, end = !!i.use!.times && this.used >= i.use!.times; i.use!.done?.(n); this.shape(); this.stage = 'carry'; this.t = 0; this.onUsed?.(i, end); if (!this.item) return; if (end) this.stow(); }
    if (this.stage === 'use' && i.eaten && i.main < 0 && this.t >= BITE[0]) this.shape(max(0, 1 - (this.used + 1) / i.use!.times!));
    if (this.stage === 'stow' && this.t > 0.36) { const { next } = this; this.drop(); if (next) this.take(next.id, next.from); return; }
    // ---- where it is, and then the hands on it
    const m = this.moment; m.at.set(...i.at); m.turn.set(i.turn[0], i.turn[1], i.turn[2]); m.off = i.second; m.thumb = undefined; m.hidden = false; m.bare = undefined; m.real = 0.35; if (this.stage === 'use') i.use!.move(this.t, m, this.used);
    const key = this.stage === 'stow' ? 'item stow' : 'item hold'; if (this.stage === 'stow') { const k = ease(this.t, 0, 0.36); m.at.y -= 420 * k; m.at.x += 90 * i.main * k; m.off = null; } this.place(i, 1);
    const real = m.real ?? 0.35, bare = m.bare as Moment['bare']; if (bare) hands.claim(i.main, { key: 'item bare', priority: PRIORITY.item, ease: 0.35, write: (out) => { bare(out); out.aim = 1; out.real = real; } }); else hands.claim(i.main, { key, priority: PRIORITY.item, ease: this.from ? 0.5 : 0.34, write: (out) => { this.pose(i.hold, out, m.thumb); out.real = real; } });
    const off = m.off as Moment['off']; if (off) hands.claim(other, { key: typeof off === 'function' ? 'item reach' : 'item second', priority: PRIORITY.item, ease: 0.3, follow: bare ? undefined : i.main, write: (out) => { if (typeof off === 'function') { off(out, this.eye); out.aim = 1; out.real = real; } else { this.pose(off, out); out.real = real; } } });
  }

  private place(i: HeldItem, _share: number) { const m = this.moment; if (_share === 0) m.turn.set(i.turn[0], i.turn[1], i.turn[2]); this.at.copy(m.at); this.turn.setFromEuler(m.turn); this.eye.compose(this.at, this.turn, this.one); }
  private point(v: V3) { return new V(...v).applyMatrix4(this.eye); }
  private dir(v: V3) { return new V(...v).normalize().applyQuaternion(this.turn); }
  private pose(h: Hold, out: Pose, thumb?: V3) {
    const at = this.point(h.at), F = this.dir(h.F), T = this.dir(h.T).projectOnPlane(F).normalize(), tip = thumb ?? h.thumb;
    if (h.how === 'grip') grip(out, at, T, this.dir(h.F).projectOnPlane(this.dir(h.T)).normalize(), h.radius, 0, tip && new V(...tip));
    else if (h.how === 'under') under(out, at, F, this.dir([0, 1, 0]), h.radius); else if (h.how === 'flat') press(out, at, F, T, 0.3); else pinch(out, at, F, T, h.radius * 2);
    out.aim = 1; out.real = 0;
  }

  /** After the hands: the thing goes where the hand that holds it really is. */
  late() {
    const i = this.item, { hands, torch } = this; if (this.warm > 0) return; const on = !!i && this.stage !== 'fetch'; this.mesh.visible = on && !this.moment.hidden; torch.held = on && i!.id === 'torch'; if (!on) { this.bite.visible = false; torch.on &&= torch.held; return; }
    hands.carry(this.mesh, i!.main, this.at, this.turn, 1000);
    const k = this.stage === 'use' ? this.t : -1, eats = i!.eaten && i!.main < 0 && k > BITE[0] && k < BITE[1]; this.bite.visible = !!eats;
    if (eats) { const a = hands.arm((-i!.main) as Side).shown; hands.carry(this.bite, (-i!.main) as Side, this.p.set(0, 0, 0), this.q.identity(), 1000); const at = a.point(8, 42, 112, this.p), s = hands.scale(a.side); this.bite.position.copy(at.multiplyScalar(s).applyQuaternion(hands.view).add(hands.eye)); this.bite.updateMatrixWorld(); }
    this.glow.value = torch.on ? 6 : 0; if (torch.held) { torch.position.set(0, 0.17, 0).applyMatrix4(this.mesh.matrixWorld); torch.direction.set(0, 1, 0).transformDirection(this.mesh.matrixWorld); }
  }
}
