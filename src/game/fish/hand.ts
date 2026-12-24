import * as THREE from 'three/webgpu';
import { frameOf, type Frame, type Grasp, type Pose as HandPose, type Side } from '../hands/pose';
import { PRIORITY } from '../hands/rig';
import { buildSide, curve } from './species/build';
import type { Game } from '../game';
import type { Hud } from './hud';
import type { CatchLog } from './log';
import type { Shoal } from './render';
import type { Fish, Sim } from './sim';
import { t, t as t_ } from '../../world/language';

/** Where the player is and looks, worked out once per frame for everything that is held in front of the camera. */
export interface Pose {
  eye: THREE.Vector3; forward: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; quaternion: THREE.Quaternion; yaw: number;
  /** In the sea up to the knees or deeper, and afloat. */
  wading: boolean; swimming: boolean; speed: number;
}
export const kilograms = (f: Fish) => f.sp.heft * f.size ** 3;

function tinted(g: THREE.BufferGeometry, hex: number) {
  const c = new THREE.Color(hex), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
/** Small coloured parts for things in the player's hands. */
export const part = (g: THREE.BufferGeometry, hex: number, move?: THREE.Matrix4) => { const out = tinted(g.index ? g.toNonIndexed() : g, hex); if (move) out.applyMatrix4(move); out.deleteAttribute('uv'); return out; };
export const propMaterial = () => new THREE.MeshLambertNodeMaterial({ vertexColors: true });

/**
 * Catching by hand. A small fish that is close, in front of the player and calm can be grabbed with the left mouse button.
 * The catch is then held in view until the player keeps it (E) or lets it go (R or the right button).
 */
export class Hand {
  /** The fish in the hand, how it was caught and where. */
  held: { fish: Fish; how: 'hand' | 'rod'; x: number; y: number; z: number } | null = null;
  /** Best candidate in reach right now, with the chance of a grab. */
  target: { fish: Fish; chance: number; distance: number } | null = null;
  private lift = 0; private wet = 0; private roll = new THREE.Quaternion(); private rise = new THREE.Vector3(); private turn = new THREE.Quaternion(); private shift = new THREE.Vector3();
  private catchRotation = new THREE.Euler(0, 0, 0, 'YZX');
  private model?: ReturnType<typeof buildSide>['levels'][number];
  private grips = new Map<number, Grasp>();
  private lunge = 9; private cool = 0; private at = new THREE.Vector3(); private v = new THREE.Vector3(); private wriggle = 0;
  private random: () => number;

  constructor(private game: Game, private sim: Sim, private hud: Hud, private log: CatchLog, random: () => number, _material: THREE.Material) {
    this.random = random;
  }

  /** Reach of an arm from the eye: further when standing, because the player bends down. */
  private reach(p: Pose) { return p.swimming ? 1.6 : 2; }

  /** Takes a fish that a line has brought in. */
  hold(fish: Fish, how: 'hand' | 'rod') {
    this.held = { fish, how, x: fish.x, y: fish.y, z: fish.z }; this.sim.take(fish, false); fish.held = true; this.lunge = 9;
    this.lift = 0; this.grips.clear(); this.model = undefined;
    const record = fish.size * 100 > (this.log.entries.get(fish.sp.id)?.best ?? 0) && (this.log.entries.get(fish.sp.id)?.count ?? 0) > 0;
    const kg = kilograms(fish), weight = kg < 1 ? t(`${Math.round(kg * 1000)} 克`, `${Math.round(kg * 1000)} g`) : t(`${kg.toFixed(1)} 千克`, `${kg.toFixed(1)} kg`);
    const cm = (fish.size * 100).toFixed(1);
    this.hud.catch(t(`${how === 'rod' ? '钓到了' : '抓到了'} ${fish.sp.name} · ${cm} 厘米 · ${weight}${record ? ' · 新纪录！' : ''}\nE 收下　R / 右键 放生`,
      `${how === 'rod' ? 'Hooked' : 'Caught'}: ${fish.sp.name} · ${cm} cm · ${weight}${record ? ' · New record!' : ''}\nE keep\u2003R / Right click release`));
  }

  private finish(keep: boolean) {
    const h = this.held; if (!h) return;
    const f = h.fish;
    if (keep) {
      const reason = this.game.give(`fish.${f.sp.id}`, 1, Math.round(f.size * 1000));
      if (reason) return;
    }
    this.log.record(f.sp.id, f.size * 100, kilograms(f), h.how, keep);
    this.held = null; this.hud.catch(null); this.cool = 0.6;
    if (keep) f.school.gone.add(f.member);
    else {
      // back where it came from: it darts off
      f.seen = 0; this.sim.release(f, h.x, h.y, h.z, this.random() * Math.PI * 2); f.seen = 0.2;
      this.game.ctx.world.sound.play('splashOut', { position: [h.x, 0, h.z], strength: 0.15 });
      this.game.say(t(`${f.sp.name}甩了甩尾巴游走了。`, `${f.sp.name}: a flick of the tail, and gone.`));
    }
  }

  key(code: string, down: boolean, p: Pose, busy: boolean): boolean {
    if (this.held) {
      if (down && code === 'KeyE') this.finish(true); else if (down && (code === 'KeyR' || code === 'Mouse2')) this.finish(false);
      return code === 'KeyE' || code === 'KeyR' || code === 'Mouse2' || code === 'Mouse0';
    }
    if (busy || code !== 'Mouse0' || !(p.wading || p.swimming)) return false;
    if (!down || this.cool > 0) return true;
    const t = this.target; this.cool = 0.9;
    if (t && t.fish.sp.guarded) { this.game.say(t.fish.sp.guarded, 4.5); return true; }
    if (t && !t.fish.sp.hand) { this.game.setHint('miss', t.fish.sp.rod > 0 ? t_('试试用鱼竿', 'Try a rod') : t_('徒手抓不住', 'Too slippery for bare hands'), { seconds: 2 }); return true; }
    this.lunge = 0;
    const sound = this.game.ctx.world.sound;
    if (t && this.random() < t.chance) { sound.play('swimStroke', { position: [t.fish.x, t.fish.y, t.fish.z], strength: 0.3 }); this.sim.scare(t.fish.x, t.fish.y, t.fish.z, 2.5, 1); this.hold(t.fish, 'hand'); }
    else {
      const x = p.eye.x + p.forward.x, y = Math.min(-0.1, p.eye.y + p.forward.y - 0.3), z = p.eye.z + p.forward.z;
      this.sim.scare(t ? t.fish.x : x, t ? t.fish.y : y, t ? t.fish.z : z, 4, 1.4);
      sound.play(p.swimming ? 'swimStroke' : 'splashIn', { position: [x, 0, z], strength: 0.25 });
      if (t) this.game.setHint('miss', t.chance < 0.3 ? t_('扑空了，慢慢靠近', 'Missed. Creep up slowly') : t_('差一点，鱼溜了', 'So close. It slipped away'), { seconds: 2 });
    }
    return true;
  }

  update(dt: number, p: Pose, busy: boolean) {
    this.cool -= dt; this.lunge += dt; this.wriggle += dt;
    this.target = null;
    if (!this.held && !busy && (p.wading || p.swimming)) {
      const reach = this.reach(p); let best = Infinity;
      for (const f of this.sim.fish) {
        if (f.held || f.leaving) continue;
        const v = this.v.set(f.x - p.eye.x, f.y - p.eye.y, f.z - p.eye.z), d = v.length(); if (d > reach + 0.5) continue;
        const angle = Math.acos(Math.max(-1, Math.min(1, v.dot(p.forward) / (d || 1)))); if (angle > 0.62) continue;
        const score = d + angle * 1.6; if (score >= best) continue; best = score;
        // near, straight ahead, calm and slow is easy; a big fish slips away more often
        const chance = Math.max(0.03, Math.min(0.96, 1.15 - 0.4 * (d / reach) ** 2 - 0.4 * (angle / 0.62) ** 2 - 0.7 * Math.min(1, f.fear) - 0.1 * Math.min(1.5, f.speed) - 0.5 * Math.max(0, f.size - 0.15) - 0.2 * Math.min(1, p.speed / 1.5)));
        this.target = { fish: f, chance: d <= reach ? chance : 0, distance: d };
      }
    }
    const t = this.target;
    if (t && t.distance <= this.reach(p)) {
      const sp = t.fish.sp; this.hud.reach(sp.guarded || !sp.hand ? 0.4 : t.chance, !!sp.guarded || !sp.hand);
      this.hud.tip(sp.guarded ? t_(`${sp.name} · 保护动物，只可观赏`, `${sp.name} · protected, look only`) : sp.hand ? t_(`左键 抓${sp.name}`, `Left click  Grab: ${sp.name}`) : t_(`${sp.name} · 徒手抓不住`, `${sp.name} · too slippery for bare hands`), 'focus');
    } else { this.hud.reach(null); if (!busy) this.hud.tip(!this.held && t ? t_('再靠近一点，动作要慢', 'A little closer, and move slowly') : null); this.target = t && t.distance <= this.reach(p) ? t : null; }
    const { hands } = this.game, h = this.held; this.lift += dt;
    const time = h ? this.lift : this.lunge, ease = THREE.MathUtils.smoothstep;
    hands.wet = this.wet = p.swimming || h || (time > 0.12 && time < 0.3) ? 1 : Math.max(0, this.wet - dt / 8);
    if (!h && (busy || time >= 0.48)) return;
    const claim = (side: Side, key: string, seconds: number, write: (out: HandPose) => void, follow?: Side) => hands.claim(side, { key, priority: PRIORITY.fish, ease: seconds, follow, write: (out) => { write(out); out.aim = 1; out.real = 0; } });
    if (!h || (h.how === 'hand' && time < 0.15)) {
      const open = ease(time, 0, 0.13), close = ease(time, 0.15, 0.24), back = 1 - ease(time, 0.21, 0.48);
      claim(1, 'fish grab', 0.11, (out) => out.frame(reaching(open * back)).shape(open * back, close * back, null)); return;
    }
    const byHand = h.how === 'hand', lift = ease(time, byHand ? 0.29 : 0, byHand ? 0.58 : 0.46), turn = byHand ? ease(time, 0.15, 0.31) : 1;
    const f = h.fish, two = f.size > 0.25, size = this.displayLength(f), lens = Math.tan((this.game.ctx.camera.getEffectiveFOV() * Math.PI) / 360);
    this.at.set(two ? -8 : 32, -122 * lens - (1 - lift) * (byHand ? 65 : 256), -470 - 52 * (1 - lift));
    // a little shared movement keeps the fish seated in the hands
    const flick = Math.sin(this.wriggle * 13) * Math.max(0, Math.sin(this.wriggle * 1.9));
    this.roll.setFromAxisAngle(this.v.set(0, 0, 1), lift * (0.054 + 0.021 * flick)); this.rise.set(0, Math.sin(this.wriggle * 2) * 3.3, 0);
    claim(1, byHand ? 'fish grab' : 'fish hold', 0.34, (out) => this.holdFish(out, f, size, two ? 0.265 : size < 100 ? 0.78 : 0.42, turn));
    if (two) claim(-1, 'fish hold', byHand ? 0.4 : 0.34, (out) => this.holdFish(out, f, size, 0.714, turn), 1);
  }

  private displayLength(f: Fish) { return Math.min(f.size * 1000, 360); }

  private holdFish(out: HandPose, f: Fish, length: number, station: number, lift: number) {
    const shape = f.sp.shape, { side } = out;
    if (shape.kind !== 'side') return;
    const tilt = side > 0 ? 0.36 : -0.26;
    const T = new THREE.Vector3(-side * Math.cos(tilt), -side * Math.sin(tilt), 0);
    const F = new THREE.Vector3(-Math.sin(tilt), Math.cos(tilt), 0.16).normalize(), N = T.clone().cross(F).multiplyScalar(side);
    const width = curve(shape.width)(station) * length;
    const belly = curve(shape.bottom)(station) * length;
    const fin = side < 0 && shape.anal?.some(a => a.height.some(h => h[1] > 0.16));
    const y = belly - (length < 100 ? 33 : 15), z = width + (fin ? 27 : 14);
    const wrist = new THREE.Vector3((0.5 - station) * length, y, z).addScaledVector(F, -85);
    let grasp = this.grips.get(side);
    if (!grasp) {
      // Slice the finest mesh, including projecting fins, across each pad.
      // Cache the fitted joint angles and pad offsets until release.
      const { position, index } = this.model ??= buildSide(shape).levels[0];
      const points: THREE.Vector3[] = [];
      for (let i = 0; i < position.length; i += 3) {
        const v = new THREE.Vector3().fromArray(position, i).multiplyScalar(length).sub(wrist);
        points.push(new THREE.Vector3(v.dot(T), v.dot(N), v.dot(F)));
      }
      const section = (x: number) => {
        const slice = [];
        for (let i = 0; i < index.length; i++) {
          const a = points[index[i]], b = points[index[i % 3 === 2 ? i - 2 : i + 1]];
          if (Math.abs(a.x - x) < 11) slice.push({ n: a.y, f: a.z, radius: 0, lateral: Math.abs(a.x - x) });
          if (a.x === b.x) continue;
          for (let dx = -10; dx <= 10; dx += 2) {
            const t = (x + dx - a.x) / (b.x - a.x);
            if (t > 0 && t < 1) slice.push({ n: a.y + t * (b.y - a.y), f: a.z + t * (b.z - a.z), radius: 0, lateral: Math.abs(dx) });
          }
        }
        return slice;
      };
      // Oppose the fingers at the underside, short of the ventral fins.
      const thumb = new THREE.Vector3(21, z + 5, 100);
      for (const q of section(thumb.x)) {
        const d2 = (q.n - thumb.y) ** 2 + q.lateral ** 2;
        if (d2 < 100) thumb.z = Math.min(thumb.z, q.f - Math.sqrt(100 - d2) + 4);
      }
      const model = this.model;
      // A large anal fin extends below the palm. Keep the supporting
      // thumb on the visible side instead of reaching through the fin.
      if (fin) thumb.set(24, 13, 76);
      if (length < 100) thumb.set(-7, z + 7, 112);
      grasp = { section, thumb, contact: (g, start, end, under) =>
        settle(g, start, end, model, length, this.at, under && !fin) };
      this.grips.set(side, grasp);
    }
    wrist.add(this.at);
    if (lift < 1 && side > 0) {
      const start = reaching(1);
      wrist.lerp(start.wrist, 1 - lift);
      F.lerp(start.F, 1 - lift).normalize();
      T.lerp(start.T, 1 - lift).projectOnPlane(F).normalize();
      N.crossVectors(T, F);
    }
    out.frame({ wrist, T, N, F }).shape(1, lift, grasp); this.game.hands.fit(out, grasp, lift); out.move(this.roll, this.rise);
  }

  /** The catch shares the hands' camera frame, even looking straight down. */
  draw(shoal: Shoal) {
    const h = this.held; if (!h || !this.lift || (h.how === 'hand' && this.lift < 0.31)) return;
    const f = h.fish, { hands } = this.game, scale = hands.scale(1), shift = hands.drift(1, this.turn, this.shift);
    this.v.copy(this.at).applyQuaternion(this.roll).add(this.rise).applyQuaternion(this.turn).add(shift).multiplyScalar(scale).applyQuaternion(hands.view).add(hands.eye);
    const rotation = this.catchRotation.setFromQuaternion(this.turn.premultiply(hands.view).multiply(this.roll));
    shoal.add(f.si, 0, this.v.x, this.v.y, this.v.z, this.displayLength(f) * scale, rotation.y, rotation.z, rotation.x, 0, this.wriggle * 16, 0.0004, 1, 0.002);
  }
}

/** The right hand on its way to a fish: 0 = below the view, 1 = stretched out. */
function reaching(amount: number): Frame {
  return frameOf(1, new THREE.Vector3(162 - 101 * amount, -457 + 340 * amount, -377 - 126 * amount), new THREE.Vector3(-0.27, 0.24 * amount, -1), new THREE.Vector3(-1, -0.23, 0));
}

// Seat the skin on the actual triangles once per catch. Project onto XY for
// the four fingers and XZ for the supporting thumb. The tightest separation
// occurs at a projected vertex or an intersection of projected edges.
function settle(g: THREE.BufferGeometry, start: number, end: number, model: ReturnType<typeof buildSide>['levels'][number],
  length: number, origin: THREE.Vector3, under: boolean) {
  const project = (v: THREE.Vector3) => under ? v.set(v.x, v.z, -v.y) : v;
  const digit = [], fish = [];
  for (let i = start; i < end; i++) digit.push(project(new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), i).sub(origin)));
  for (let i = 0; i < model.position.length; i += 3) fish.push(project(new THREE.Vector3().fromArray(model.position, i).multiplyScalar(length)));
  let gap = Infinity;
  type Point = THREE.Vector3;
  function inside(p: Point, a: Point, b: Point, c: Point, sign: number) {
    const x = p.x - a.x, y = p.y - a.y, bx = b.x - a.x, by = b.y - a.y, cx = c.x - a.x, cy = c.y - a.y;
    const det = bx * cy - by * cx;
    const u = (x * cy - y * cx) / det, v = (bx * y - by * x) / det;
    if (u >= 0 && v >= 0 && u + v <= 1) gap = Math.min(gap, sign * (p.z - a.z - u * (b.z - a.z) - v * (c.z - a.z)));
  }
  function cross(a: Point, b: Point, c: Point, d: Point) {
    const x = c.x - a.x, y = c.y - a.y, u = b.x - a.x, v = b.y - a.y, w = d.x - c.x, h = d.y - c.y;
    const det = u * h - v * w, t = (x * h - y * w) / det, s = (x * v - y * u) / det;
    if (t >= 0 && t <= 1 && s >= 0 && s <= 1) gap = Math.min(gap, a.z + t * (b.z - a.z) - c.z - s * (d.z - c.z));
  }
  const index = g.index!.array, ids = model.index;
  const box = new THREE.Box3().setFromPoints(digit), candidates = [];
  for (let j = 0; j < ids.length; j += 3) {
    const d = fish[ids[j]], e = fish[ids[j + 1]], f = fish[ids[j + 2]];
    const left = Math.min(d.x, e.x, f.x), right = Math.max(d.x, e.x, f.x);
    const low = Math.min(d.y, e.y, f.y), high = Math.max(d.y, e.y, f.y);
    if (right >= box.min.x && left <= box.max.x && high >= box.min.y && low <= box.max.y)
      candidates.push({ d, e, f, left, right, low, high });
  }
  for (let i = 0; i < index.length; i += 3) {
    if (index[i] < start || index[i] >= end) continue;
    const a = digit[index[i] - start], b = digit[index[i + 1] - start], c = digit[index[i + 2] - start];
    if (!a || !b || !c) continue;
    const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x);
    const y0 = Math.min(a.y, b.y, c.y), y1 = Math.max(a.y, b.y, c.y);
    for (const { d, e, f, left, right, low, high } of candidates) {
      if (right < x0 || left > x1 || high < y0 || low > y1) continue;
      inside(a, d, e, f, 1); inside(b, d, e, f, 1); inside(c, d, e, f, 1);
      inside(d, a, b, c, -1); inside(e, a, b, c, -1); inside(f, a, b, c, -1);
      cross(a, b, d, e); cross(a, b, e, f); cross(a, b, f, d);
      cross(b, c, d, e); cross(b, c, e, f); cross(b, c, f, d);
      cross(c, a, d, e); cross(c, a, e, f); cross(c, a, f, d);
    }
  }
  const shift = Number.isFinite(gap) ? Math.max(under ? -8 : -20, 0.25 - gap) : 0;
  return under ? new THREE.Vector3(0, -shift, 0) : new THREE.Vector3(0, 0, shift);
}
