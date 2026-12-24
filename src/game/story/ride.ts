import * as THREE from 'three/webgpu';
import { Kit } from '../../assets/kit';
import type { Buggies, Cart } from '../buggy/system';
import type { Spot } from '../buggy/network';
import type { Game } from '../game';
import type { Resident } from '../people/system';
import type { Cast } from './cast';
import type { StoryWorld } from './world';

/** Middle of the driver's seat, where the tray stands beside him, and where it stands while a guest sits there. */
const SEAT = new THREE.Vector3(-0.272, 0.76, 0.36), BESIDE = new THREE.Vector3(0.272, 0.785, 0.34), BEHIND = new THREE.Vector3(0.2, 0.785, -0.62), FAR = 150;

/** Old Musa's buggy with the meal: it stands behind the restaurant at sunset, takes the player to the owner's door, and he stands there afterwards. */
export class Ride {
  /** out: nowhere. parked: he sits in it and waits. riding: with the player. gate: he stands at the door of 404. */
  state: 'out' | 'parked' | 'riding' | 'gate' = 'out';
  onArrive?: () => void; onLeft?: () => void;
  private cart: Cart | null; r: Resident | null = null; private tray: THREE.Mesh; private start: { spot: Spot; facing: 1 | -1 } | null = null; private end: Spot | null = null; private wanted = false; private slow = 0; private told = false; private trouble = 0;
  readonly fleet: Buggies | null; private p = new THREE.Vector3(); private gate = { eye: new THREE.Vector3(), yaw: 0 };

  constructor(private game: Game, private cast: Cast, world: StoryWorld) {
    this.fleet = (game.systems.find((s) => 'carts' in s) as Buggies | undefined) ?? null; this.cart = this.fleet?.hire() ?? null; if (this.cart) cast.people.heed(this.cart);
    const k = new Kit(); k.box([0.4, 0.03, 0.3], [0, 0.015, 0], 'wood', 0x7a5236).cylinder(0.13, 0.13, 0.02, [0, 0.03, 0], 'ceramic', 0xf4f0e6, 20).add(new THREE.SphereGeometry(0.115, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.05, 0), 'metal', 0xc4c8ca).add(new THREE.SphereGeometry(0.016, 8, 6).translate(0, 0.175, 0), 'metal', 0xb49460);
    this.tray = world.mesh(k); this.tray.visible = false; cast.people.movers.push(() => this.seat());
    const x = world.point('wv_404', -0.35, 0, -8.3), door = world.point('wv_404', 0, 0, -5); this.gate.eye.set(x.x, game.ctx.world.physics.floor(x.x, x.z, 2.6) + 1.65, x.z); this.gate.yaw = Math.atan2(x.x - door.x, x.z - door.z);
  }
  /** Where he waits, in the first moment that he is needed: near the stop of the restaurant, but not in the way of a buggy that is called there. */
  private plan() {
    const f = this.fleet!, { physics } = this.game.ctx.world, sign = f.stops.find((s) => Math.hypot(s.at.x - 126.6, s.at.z - 69.8) < 6) ?? f.stops[2]; this.end = f.roads.nearest(-518.9, 158.9);
    let best = Infinity; const { edge, s } = sign.spot, length = f.roads.edges[edge].length;
    for (const d of [-9, 9, -11, 11, -7, 7, -14, 14]) if (s + d > 2 && s + d < length - 2) for (const facing of [1, -1] as const) {
      const spot = { edge, s: s + d }, q = f.roads.point(spot), route = f.roads.route(spot, facing, this.end); if (!route || physics.floor(q.x, q.z, 2.6) < 0.3) continue;
      const cost = route.length + route.legs.reduce((n, l) => n + (l.reverse ? 60 : 0), 0) + (f.free(q.x, q.z, Math.atan2(q.dx * facing, q.dz * facing)) ? 0 : 500) + Math.abs(d) * 0.5; if (cost < best) { best = cost; this.start = { spot, facing }; }
    }
  }
  get where() { if (!this.start) this.plan(); return this.start ? this.fleet!.roads.point(this.start.spot) : null; }

  private enlist() { const w = this.cast.person('musa'); this.place(); this.r = this.cast.people.enlist(w, null, null); if (this.r) this.r.serving = true; }
  private place() { const w = this.cast.person('musa'), { car } = this.cart!; car.toWorld(SEAT, w.position); w.angle = car.yaw; w.action = 'drive'; w.speed = 0; w.face.copy(w.position); w.face.y += 0.78; }
  private seat() {
    if (this.state !== 'parked' && this.state !== 'riding') return; const w = this.cast.person('musa'), { car } = this.cart!, eye = this.game.controller.eye; this.place();
    w.gaze = w.talking > 0 || (this.state === 'parked' && eye.distanceTo(w.face) < 5) ? eye : null; w.talking = Math.max(0, w.talking - 1 / 60);
    car.toWorld(this.state === 'riding' ? BEHIND : BESIDE, this.tray.position); this.tray.quaternion.copy(car.body); this.tray.visible = true;
  }
  /** `wanted`: it is his hour. */
  arrange(wanted: boolean) { this.wanted = wanted; if (!wanted) this.clear(); }
  private clear() {
    if (this.state === 'out') return; if (this.fleet?.inside === this.cart) { this.game.vehicle = null; this.fleet!.update(1e-4); }
    if (this.r) this.cast.people.discharge(this.r); this.r = null; this.cast.leave('musa'); if (this.cart) this.fleet!.withdraw(this.cart); this.tray.visible = false; this.state = 'out';
  }
  private seen(p: THREE.Vector3) { return this.cast.people.seen(this.p.copy(p).setY(p.y + 1.2)); }

  update(dt: number) {
    const { fleet, cart } = this; if (!fleet || !cart) return; const eye = this.game.controller.eye;
    if (this.state === 'riding') {
      const { pilot } = cart; if (fleet.inside !== cart) { this.state = 'parked'; this.onLeft?.(); return; }
      this.trouble = pilot && (pilot.failed || pilot.waiting > 12) ? this.trouble + dt : 0;
      if (!this.told && (!pilot || pilot.arrived || this.trouble > 0.5)) { this.told = true; this.onArrive?.(); } return;
    }
    if ((this.slow += dt) < 0.4) return; this.slow = 0; if (!this.wanted) return;
    if (this.state === 'out') { const q = this.where; if (!q || Math.hypot(q.x - eye.x, q.z - eye.z) > FAR || !fleet.free(q.x, q.z, this.yaw(q))) return; fleet.dispatchStaff(cart, q.x, q.z, this.yaw(q)); this.state = 'parked'; this.enlist(); }
    else { const at = this.state === 'gate' ? this.cast.person('musa').position : cart.car.position, d = at.distanceTo(eye), home = this.where!, away = this.state === 'gate' || Math.hypot(cart.car.position.x - home.x, cart.car.position.z - home.z) > 3; if (d > FAR + 20 || (away && d > 40 && !this.seen(at) && !this.seen(cart.car.position))) this.clear(); }
  }
  private yaw(q: { dx: number; dz: number }) { const f = this.start!.facing; return Math.atan2(q.dx * f, q.dz * f); }

  // ---------------------------------------------------------------- what the talk asks for
  board() { if (this.state !== 'parked' || !this.fleet!.escort(this.cart!, this.end!)) return false; this.state = 'riding'; this.told = false; this.trouble = 0; return true; }
  /** Behind a dark screen: the player stands on the jetty, he at the door. */
  arrive() {
    const { game, cart } = this, { walker, input } = game.ctx; if (this.fleet!.inside === cart) { game.vehicle = null; this.state = 'gate'; this.fleet!.update(1e-4); }
    this.state = 'gate'; if (this.r) this.cast.people.discharge(this.r); this.r = null; this.tray.visible = false; if (cart?.pilot) cart.pilot = null;
    walker.place(this.gate.eye, true); walker.eye.y = walker.feet.y + 1.65; input.intent.yaw = this.gate.yaw - 0.12; input.intent.pitch = -0.16; input.clear(); this.cast.put('musa', 'v404_gate');
  }
}
