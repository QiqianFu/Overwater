import * as THREE from 'three/webgpu';
import { kelvin } from '../../world/daylight';
import type { Torch } from '../../world/torch';
import type { Rect } from '../../world/geo';
import { inside } from '../../world/geo';
import type { Game, GameSystem } from '../game';
import { Autopilot, type Traffic } from './autopilot';
import { DriverHands } from './hands';
import { Roads, type Route, type Spot } from './network';
import { besideCars, surroundings } from './obstacles';
import { Rig } from './rig';
import { Seat } from './seat';
import { buildStops, type Stop } from './stops';
import { Trail } from './trail';
import { Buggy, REST, type Surroundings } from './vehicle';
import { english, t } from '../../world/language';

/**
 * idle: anybody may drive it. player: the player drives it. The rest have a driver: coming to a stop, waiting for the
 * player, carrying him, or leaving. staff: belongs to the staff (src/game/people/life/staff.ts); the player cannot use it.
 */
type Role = 'idle' | 'player' | 'coming' | 'waiting' | 'ride' | 'leaving' | 'staff';
export interface Cart {
  id: string; car: Buggy; parked: THREE.LOD; meshes: THREE.Mesh[]; home: { position: THREE.Vector3; yaw: number };
  role: Role; pilot: Autopilot | null; /** Seconds in this role. */ since: number;
  /** Moves, or has just stopped: it is simulated and has its own shadow. */ awake: boolean; rest: number; /** Has left the place where it was built. */ used: boolean; rig: Rig | null; stop: Stop | null;
}

interface Site { spot: Spot; facing: 1 | -1; order: number }

export function create(game: Game): GameSystem { return new Buggies(game); }

export class Buggies implements GameSystem {
  readonly carts: Cart[] = []; readonly stops: Stop[]; readonly roads: Roads; readonly seat: Seat; readonly trail: Trail;
  /** Milliseconds per frame, smoothed: simulation and camera, and everything else here. */
  readonly cost = { drive: 0, rest: 0 };
  /** The cart that the player sits in. */
  inside: Cart | null = null;
  /** People on foot whom no buggy may touch; whoever moves them keeps the list up to date. */
  readonly people: Rect[] = [];
  readonly grip: DriverHands; /** Switched with L. */ lights = true;
  private rigs: Rig[]; private spare: Rig[]; private rects: Rect[] = []; private leaving = false; private lamp: Torch | null = null; private warm = 5; private horn = 0; private squeal = 0;
  private person = { x: 0, z: 0 }; private p = new THREE.Vector3(); private q = new THREE.Vector3(); private frustum = new THREE.Frustum(); private m = new THREE.Matrix4(); private visits = 0;

  constructor(private game: Game) {
    const { world, scene, input } = game.ctx, { physics } = world; this.grip = new DriverHands(game.hands);
    this.roads = new Roads(world.layout, physics, world.placed.filter((p) => p.asset.name === 'jetty_pavilion' && p.item.id === 'pav_arrival').map((p) => p.rect));
    const around = surroundings(this.roads, physics, world.placed, world.bushes, this.rects, this.people); this.around = around;
    for (const p of world.placed) {
      const parked = p.asset.name === 'buggy' && world.vehicles.get(p.item.id); if (!parked) continue;
      const car = new Buggy(around), home = { position: parked.position.clone(), yaw: p.item.angle }; car.place(home.position.x, home.position.y, home.position.z, home.yaw); this.rects.push(car.rect);
      const c: Cart = { id: p.item.id, car, parked, meshes: parked.levels.map((l) => l.object).filter((o): o is THREE.Mesh => o instanceof THREE.Mesh), home, role: 'idle', pilot: null, since: 0, awake: false, rest: 0, used: false, rig: null, stop: null };
      this.carts.push(c);
      game.interactions.add({ id: `buggy:${c.id}`, position: car.bodyAt.clone(), radius: 2.7, onFoot: true, prompt: () => (this.inside || game.busy ? null : c.role === 'idle' ? t('驾驶电瓶车', 'Drive the buggy') : c.role === 'waiting' || (c.role === 'leaving' && Math.abs(c.car.speed) < 0.3) ? t('上车', 'Get in') : null), act: () => (c.role === 'idle' ? this.drive(c) : this.board(c)) });
    }
    this.places = [...game.interactions].filter((i) => i.id.startsWith('buggy:')).map((i) => i.position);
    const material = this.carts[0].meshes[0].material as THREE.Material, option = new URLSearchParams(location.search).get('lamps'), lamps = option === null ? world.time.lamps : Number(option);
    const signs = buildStops(world, this.roads, material); this.stops = signs.stops; scene.add(signs.group); world.light.shadows.collect([signs.group], []); world.light.shadows.renew();
    this.stops.forEach((s, i) => game.interactions.add({ id: `buggy-stop:${i}`, position: s.at, radius: 3.4, onFoot: true, prompt: () => { if (this.inside || game.busy) return null; if (this.search) return null; const c = this.carts.find((k) => k.stop === s && (k.role === 'coming' || k.role === 'waiting')); return !c ? t('叫电瓶车', 'Call a buggy') : c.role === 'coming' ? t('取消叫车', 'Cancel the buggy') : null; }, act: () => this.call(s) }));
    this.rigs = [0, 1].map(() => new Rig(this.carts[0].parked, world.light.sky, lamps)); this.spare = [...this.rigs]; for (const r of this.rigs) scene.add(r.group);
    this.trail = new Trail(physics, world.time); scene.add(this.trail.group);
    this.seat = new Seat(input, physics, () => this.traffic());
    { // the headlamps are one of the world's torches (world/torch.ts): wide, warm, with a shadow when the car is near
      const l = (this.lamp = world.torch()); l.angle = 0.5; l.edge = 0.6; l.range = 32; l.power = 1.5; l.color.copy(kelvin(3400)); l.beam = false;
    }
    this.trail.warm(true); for (const r of this.rigs) for (const o of r.group.children) o.traverse((m) => { m.frustumCulled = false; });
  }
  private places: THREE.Vector3[]; private around: Surroundings;

  // ---------------------------------------------------------------- cars of the staff
  /** One more buggy, which is nowhere until dispatchStaff() puts it on a road. */
  hire(): Cart {
    const { world } = this.game.ctx, model = this.carts[0].parked, parked = new THREE.LOD(), car = new Buggy(this.around), far = new THREE.Vector3(1e4, 0, 1e4); car.margin = 0.12;
    // others bump into its body, not into the wider roof: every centimetre counts where two of them pass on the jetty
    car.rect.w = 1; car.rect.d = 3.4;
    parked.layers.mask = model.layers.mask; parked.name = `staff_buggy_${this.carts.length}`;
    for (const l of model.levels) { const m = l.object as THREE.Mesh, o = m instanceof THREE.Mesh ? new THREE.Mesh(m.geometry, m.material) : new THREE.Object3D(); o.layers.mask = m.layers.mask; o.castShadow = false; o.receiveShadow = true; parked.addLevel(o, l.distance, l.hysteresis); }
    world.movable.add(parked);
    const c: Cart = { id: parked.name, car, parked, meshes: parked.levels.map((l) => l.object).filter((o): o is THREE.Mesh => o instanceof THREE.Mesh), home: { position: far, yaw: 0 }, role: 'staff', pilot: null, since: 0, awake: false, rest: 0, used: false, rig: null, stop: null };
    this.carts.push(c); this.rects.push(car.rect); this.places.push(new THREE.Vector3()); this.withdraw(c); return c;
  }
  dispatchStaff(c: Cart, x: number, z: number, yaw: number) { c.awake = true; c.rest = 0; this.setDown(c, x, z, yaw); this.pose(c); }
  withdraw(c: Cart) { const { car } = c; c.pilot = null; c.awake = c.used = false; car.speed = 0; car.position.copy(c.home.position); car.bodyAt.copy(c.home.position); car.rect.x = c.home.position.x; car.rect.z = c.home.position.z; this.pose(c); }
  /** Can a buggy stand here? */
  free(x: number, z: number, yaw: number) { return this.traffic().free(x, z, yaw); }
  private search: { stop: Stop; sites: Site[]; best: { route: Route; facing: 1 | -1; spot: Spot; score: number } | null } | null = null;

  // ---------------------------------------------------------------- the film
  /**
   * Takes a free buggy to a place on the road, `ahead` seconds into its way to another place. With `aboard` the player sits at
   * the wheel, though the autopilot turns it; otherwise a driver does. `trace` is told where it has been.
   */
  perform(from: Spot, facing: 1 | -1, to: Spot, aboard: boolean, ahead = 0, trace?: (p: THREE.Vector3) => void) {
    const route = this.roads.route(from, facing, to), c = this.carts.filter((k) => k.role === 'idle').sort((a, b) => Number(a.used) - Number(b.used))[0]; if (!route || !c) return null;
    const q = this.roads.point(from); this.wake(c); this.setDown(c, q.x, q.z, Math.atan2(q.dx * facing, q.dz * facing)); const pilot = new Autopilot(route); c.stop = null;
    for (let t = 0; t < ahead; t += 1 / 60) { c.car.update(1 / 60, pilot.update(1 / 60, c.car, this.traffic())); trace?.(c.car.position); }
    if (aboard) { this.enter(c, 'drive'); c.role = 'player'; this.seat.pilot = pilot; } else this.role(c, 'leaving');
    c.pilot = pilot; return c;
  }
  /** Puts it back where it belongs. */
  strike(c: Cart) { if (this.inside === c) this.release(); const h = c.home; c.car.place(h.position.x, h.position.y, h.position.z, h.yaw); c.pilot = null; this.role(c, 'idle'); c.used = false; c.rest = 9; c.awake = true; }

  // ---------------------------------------------------------------- the story
  /** The player gets in beside the driver of a staff buggy, who sets off at once. Whoever asked for it watches `c.pilot`. */
  escort(c: Cart, to: Spot) {
    const route = this.plan(c, to); if (!route || this.inside || this.game.vehicle) return false;
    this.enter(c, 'ride'); c.pilot = this.seat.pilot = new Autopilot(route); this.sound('buggyStart', c, 0.7); return true;
  }

  // ---------------------------------------------------------------- the player
  private enter(c: Cart, mode: 'drive' | 'ride') {
    const { walker } = this.game.ctx; this.wake(c); this.inside = c; this.leaving = this.seat.stopping = false; this.seat.pilot = null; this.seat.sit(c.car, mode, walker.eye); this.game.vehicle = this.seat;
  }

  drive(c: Cart) {
    this.enter(c, 'drive'); c.role = 'player'; c.pilot = null; this.sound('buggyStart', c, 0.8);
    this.game.setHint('drive', t('WASD 驾驶　空格 刹车　H 喇叭　L 车灯　V 视角　E 下车', 'WASD drive\u2003Space brake\u2003H horn\u2003L lights\u2003V view\u2003E get out'), { area: 'help', seconds: 6 });
    this.game.guide('buggy');
  }

  private board(c: Cart) { this.game.setHint('buggy', null); this.enter(c, 'ride'); this.role(c, 'ride'); c.pilot = null; this.offer(c); }

  private offer(c: Cart) {
    const here = this.stops.find((s) => { const p = this.roads.point(s.spot); return Math.hypot(p.x - c.car.position.x, p.z - c.car.position.z) < 6; }), to = this.stops.filter((s) => s !== here);
    this.game.choose(t('选择目的地', 'Where to?'), to.map((s) => (english || s.name.length * 2 + s.en.length > 34 ? s.name : `${s.name}　${s.en}`)), (i) => {
      if (this.inside !== c) return; if (i === null) { this.getOff(); return; }
      const route = this.plan(c, to[i].spot); if (!route) { this.game.setHint('route', t('到不了那里，换个地方吧', 'Can’t get there. Try somewhere else'), { seconds: 3 }); this.offer(c); return; }
      c.stop = to[i]; c.pilot = this.seat.pilot = new Autopilot(route); this.sound('buggyStart', c, 0.7);
    });
  }

  /** Ends a ride or a drive; a car that still rolls stops first. */
  private getOff() { this.leaving = this.seat.stopping = true; const c = this.inside!; if (c.pilot) c.pilot.halt = true; }

  private step(dt: number) {
    const c = this.inside!, { game } = this; void dt;
    if (c.role === 'staff') { // the story has its own words for this ride
      if (c.pilot?.person && c.pilot.waiting > 2.5 && this.horn <= 0) { this.horn = 5; this.sound('buggyHorn', c, 0.5); }
      if (!this.leaving || Math.abs(c.car.speed) > 0.25) return; const spot = this.beside(c.car, 1); this.leaving = this.seat.stopping = false;
      if (!spot) { game.setHint('route', t('这里不能下车', 'You can’t get out here'), { seconds: 3 }); if (c.pilot) c.pilot.halt = false; return; }
      const { walker } = game.ctx; this.release(); walker.place(spot, true); walker.eye.y = walker.feet.y + 1.65; return;
    }
    const riding = c.role === 'ride', going = riding && c.pilot && !c.pilot.arrived;
    const speed = Math.round(Math.abs(c.car.speed) * 3.6);
    game.setHint('speed', riding ? null : t('车速', 'Speed'), { area: 'speed', speed });
    game.setHint('ride', going ? t(`${c.stop?.name ?? ''}　还有 ${Math.round(c.pilot!.left)} 米`, `${c.stop?.name ?? ''}\u2003${Math.round(c.pilot!.left)} m to go`) : null, { priority: 60 });
    game.setHint('exit', going ? t('E 提前下车', 'E get out here') : riding || speed < 2 ? t('E 下车', 'E get out') : null, { area: 'focus', priority: 60 });
    if (riding) game.setHint('drive', going ? t('V 视角', 'V view') : t('R 换目的地　V 视角', 'R change destination\u2003V view'), { area: 'help', seconds: 6 });
    if (c.pilot?.arrived && c.stop) { game.setHint('route', t(`${c.stop.name}到了`, `${c.stop.name}: here we are`), { seconds: 4 }); c.stop = null; c.pilot = this.seat.pilot = null; }
    if (riding && c.pilot?.person && c.pilot.waiting > 2.5 && this.horn <= 0) { this.horn = 5; this.sound('buggyHorn', c, 0.6); }
    if (c.pilot?.failed || (c.pilot && c.pilot.waiting > (c.pilot.person ? 22 : 14))) { game.setHint('route', t('路被挡住了，只能送到这里', 'The way is blocked; this is as far as we go'), { seconds: 4 }); this.getOff(); }
    if (!this.leaving) return;
    if (Math.abs(c.car.speed) > 0.25) return;
    const spot = this.beside(c.car, c.role === 'ride' ? 1 : -1); this.leaving = this.seat.stopping = false;
    if (!spot) { game.setHint('route', t('这里不能下车', 'You can’t get out here'), { seconds: 3 }); if (riding) this.offer(c); return; }
    const { walker } = game.ctx; this.release(); walker.place(spot, true); walker.eye.y = walker.feet.y + 1.65;
  }

  /** Leaves the seat without moving the player. Also after a view key has taken him away. */
  private release() {
    const c = this.inside!; this.inside = null; this.seat.car = null; this.seat.pilot = null; this.game.vehicle = null; for (const id of ['ride','drive','speed','exit']) this.game.setHint(id, null); if (this.game.choosing) this.game.dismiss();
    c.pilot = null; c.stop = null; this.role(c, c.role === 'staff' ? 'staff' : c.role === 'ride' ? 'leaving' : 'idle');
  }

  /** The nearest free spot around a car to stand on, preferably on the side of `side` (1 = left). */
  private beside(car: Buggy, side: number) {
    const { physics } = this.game.ctx.world, s = Math.sin(car.yaw), c = Math.cos(car.yaw), p = this.p;
    for (const far of [1.02, 1.3, 1.7]) for (const [x, z] of [[side, 0.35], [side, -0.5], [side, 1.2], [-side, 0.35], [-side, -0.5], [-side, 1.2], [0.3, -2.25 / far], [0.3, 2.25 / far]]) {
      const u = x * far, v = z * far, px = car.position.x + c * u + s * v, pz = car.position.z - s * u + c * v, y = physics.floor(px, pz, car.position.y + 0.45);
      if (y < 0.1 || Math.abs(y - car.position.y) > 0.45) continue;
      if (physics.push(p.set(px, y, pz), 0.46, 1.78, 0.3, true) > 0.01) continue; besideCars(p.set(px, y, pz), this.rects, 0.29); if (Math.hypot(p.x - px, p.z - pz) > 0.01) continue;
      return new THREE.Vector3(px, y + 1.65, pz);
    }
    return null;
  }

  // ---------------------------------------------------------------- rides
  /** Where a buggy stands on the network and which way it faces there. */
  spotOf(c: Cart) { const spot = this.roads.nearest(c.car.position.x, c.car.position.z), d = this.roads.point(spot); return { spot, facing: (Math.sin(c.car.yaw) * d.dx + Math.cos(c.car.yaw) * d.dz >= 0 ? 1 : -1) as 1 | -1 }; }
  plan(c: Cart, to: Spot): Route | null { const { spot, facing } = this.spotOf(c); return this.roads.route(spot, facing, to); }

  /** The way round in which a car at this stop reaches the others with the least trouble. */
  private heading(s: Stop) {
    if (!s.heading) { const cost = (f: 1 | -1) => this.stops.reduce((n, o) => { const r = o === s ? null : this.roads.route(s.spot, f, o.spot); return n + (r ? r.length + r.legs.reduce((k, l) => k + (l.reverse ? l.points.length : 0), 0) : 0); }, 0); s.heading = cost(1) <= cost(-1) ? 1 : -1; }
    return s.heading;
  }

  private seen(p: THREE.Vector3) { const { camera, world } = this.game.ctx; this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); return this.frustum.containsPoint(p) && world.physics.clear(camera.position, p); }

  call(s: Stop) {
    const { game } = this, busy = this.carts.find((c) => c.role === 'coming');
    if (busy) { this.role(busy, 'leaving'); busy.pilot = null; if (busy.stop === s) { busy.stop = null; game.setHint('buggy', t('已取消叫车', 'Buggy cancelled'), { seconds: 2 }); return; } busy.stop = null; }
    const at = this.roads.point(s.spot), sites: Site[] = [];
    // it comes from a place on the road that the player cannot see, not from the far end of the island
    this.roads.edges.forEach((e, edge) => { for (let k = 4; k < e.length - 3; k += 9) { const q = this.roads.point({ edge, s: k }), d = Math.hypot(q.x - at.x, q.z - at.z); if (d > 38 && d < 120) for (const facing of [1, -1] as const) sites.push({ spot: { edge, s: k }, facing, order: Math.abs(d - 65) + (this.visits++ * 7.7) % 9 }); } });
    this.search = { stop: s, sites: sites.sort((a, b) => a.order - b.order).slice(0, 48), best: null }; game.setHint('buggy', t('正在叫车…', 'Calling a buggy…')); game.guide('buggy');
  }

  /** Looks at a few starting places per frame, so that calling a car never costs a long frame. */
  private dispatch() {
    const f = this.search!, { stop: s } = f, { walker, world } = this.game.ctx, at = this.roads.point(s.spot), heading = this.heading(s);
    for (let n = 0; n < 5 && f.sites.length && !(f.best && f.best.score < 25); n++) {
      const o = f.sites.shift()!, q = this.roads.point(o.spot); this.p.set(q.x, 1.5 + world.physics.floor(q.x, q.z, 2.6), q.z); if (this.p.distanceTo(walker.eye) < 35 || this.rects.some((r) => Math.hypot(r.x - q.x, r.z - q.z) < 4) || this.people.some((r) => Math.hypot(r.x - q.x, r.z - q.z) < 5)) continue;
      const route = this.roads.route(o.spot, o.facing, s.spot); if (!route || route.legs.length > 1 || route.legs[0].reverse || route.length > 170) continue;
      const l = route.legs[0].points, a = l[Math.max(0, l.length - 4)], b = l[l.length - 1], right = ((b.x - a.x) * at.dx + (b.z - a.z) * at.dz) * heading > 0;
      const score = Math.abs(route.length - 75) * 0.5 + (right ? 0 : 60) + (this.seen(this.p) ? 45 : 0); if (!f.best || score < f.best.score) f.best = { route, facing: o.facing, spot: o.spot, score };
    }
    if (f.sites.length && !(f.best && f.best.score < 25)) return;
    this.search = null; const { best } = f;
    const far = this.carts.filter((c) => (c.role === 'idle' || c.role === 'leaving') && c !== this.inside).map((c) => ({ c, d: c.car.position.distanceTo(walker.feet) })).sort((a, b) => b.d - a.d);
    const hidden = best && far.find(({ c, d }) => d > 25 && !this.seen(this.p.copy(c.car.bodyAt).setY(c.car.bodyAt.y + 1)));
    let c: Cart | undefined, route: Route | null = null;
    if (best && hidden && this.people.some((r) => Math.hypot(r.x - this.roads.point(best.spot).x, r.z - this.roads.point(best.spot).z) < 3)) { this.call(s); return; } // somebody has walked there meanwhile
    if (best && hidden) { c = hidden.c; const q = this.roads.point(best.spot); this.wake(c); this.setDown(c, q.x, q.z, Math.atan2(q.dx * best.facing, q.dz * best.facing)); route = best.route; }
    else { c = far[far.length - 1]?.c; if (c) { this.wake(c); route = this.plan(c, s.spot); } }
    if (!c || !route) { this.game.setHint('buggy', t('暂无空车，稍后再试', 'No buggy free. Try again shortly'), { seconds: 3 }); return; }
    c.pilot = new Autopilot(route); c.stop = s; this.role(c, 'coming'); this.eta = 0;
  }

  private setDown(c: Cart, x: number, z: number, yaw: number) { c.car.place(x, this.game.ctx.world.physics.floor(x, z, Math.max(2.6, 0)), z, yaw); c.used = true; }
  private role(c: Cart, r: Role) { c.role = r; c.since = 0; }

  private eta = 0;
  private delayed = false;

  /** Cars with a driver and without the player. */
  private serve(c: Cart, dt: number) {
    c.since += dt; const { walker } = this.game.ctx;
    if (c.role === 'coming') {
      const pilot = c.pilot!, delayed = pilot.waiting > 0 || pilot.stuck > .5;
      if ((this.eta -= dt) <= 0 || this.delayed !== delayed) {
        this.delayed = delayed; this.eta = 1;
        this.game.setHint('buggy', delayed ? t('电瓶车正在等候通行', 'The buggy is waiting to get through') : t(`电瓶车约 ${pilot.seconds} 秒后到`, `Buggy arriving in about ${pilot.seconds} s`), { priority: 50 });
      }
      if (c.pilot!.person && c.pilot!.waiting > 2 && this.horn <= 0) { this.horn = 5; this.sound('buggyHorn', c, 0.7); }
      // a stop is also reached when the guest stands in the road just before it
      if (c.pilot!.arrived || (c.pilot!.person && c.pilot!.waiting > 1.5 && c.pilot!.left < 12)) { this.role(c, 'waiting'); c.pilot = null; this.game.setHint('buggy', t('车已到站，请上车', 'Your buggy is here. Hop in'), { priority: 75, seconds: 5 }); this.sound('buggyHorn', c, 0.35); }
      else if (c.pilot!.failed || c.pilot!.waiting > 25) { const s = c.stop!; this.role(c, 'leaving'); c.pilot = null; c.stop = null; this.call(s); }
    } else if (c.role === 'waiting' && c.since > 75) { c.stop = null; this.role(c, 'leaving'); }
    else if (c.role === 'leaving') {
      const d = c.car.position.distanceTo(this.game.controller.feet ?? walker.feet);
      if (!c.pilot && c.since > 9) { const r = this.plan(c, this.roads.nearest(c.home.position.x, c.home.position.z)); if (r && r.length > 5) c.pilot = new Autopilot(r); else c.since = 0; }
      if (c.pilot && (c.pilot.failed || c.pilot.arrived)) { c.pilot = null; c.since = -20; }
      // home again as soon as nobody can see how it gets there
      if (d > 45 && c.since > 2 && Math.floor(c.since * 4) !== Math.floor((c.since - dt) * 4) && (d > 220 || !this.seen(this.p.copy(c.car.bodyAt).setY(c.car.bodyAt.y + 1))) && !this.seen(this.q.copy(c.home.position).setY(c.home.position.y + 1)) && this.rects.every((r) => r === c.car.rect || Math.hypot(r.x - c.home.position.x, r.z - c.home.position.z) > 2.4) && this.people.every((r) => Math.hypot(r.x - c.home.position.x, r.z - c.home.position.z) > 3)) {
        const h = c.home; c.car.place(h.position.x, h.position.y, h.position.z, h.yaw); c.pilot = null; this.role(c, 'idle'); c.used = false; c.rest = 9;
      }
    }
  }

  private traffic(): Traffic {
    const { walker, world } = this.game.ctx; this.person.x = walker.feet.x; this.person.z = walker.feet.z;
    return { cars: this.rects, people: this.people, person: this.inside || walker.mode === 'fly' ? null : this.person, free: (x, z, yaw) => {
      const y = world.physics.floor(x, z, 2.7); if (y < 0.25) return false;
      for (const a of [-1.2, 0, 1.2]) { const u = x + Math.sin(yaw) * a, w = z + Math.cos(yaw) * a; if (world.physics.push(this.q.set(u, y, w), 0.34, 1.94, 0.68, true) > 0.01) return false; for (const s of [-0.6, 0.6]) if (Math.abs(world.physics.floor(u + Math.cos(yaw) * s, w - Math.sin(yaw) * s, y + 0.4) - y) > 0.25) return false; }
      return inside(world.layout.shoreline, x, z) || y > 1;
    } };
  }

  // ---------------------------------------------------------------- every frame
  private wake(c: Cart) { c.rest = 0; c.used = true; if (c.awake) return; c.awake = true; for (const m of c.meshes) m.castShadow = false; this.game.ctx.world.light.shadows.renew(); }
  private sound(name: 'buggyStart' | 'buggyHorn' | 'buggyBrake', c: Cart, strength: number) { this.game.ctx.world.sound.play(name, { position: c.car.position.toArray(), strength }); }

  key(code: string, down: boolean): boolean {
    const c = this.inside; if (!c) return false;
    if (c.role === 'staff' && code === 'Space') { if (down) this.getOff(); return true; }
    if (c.role === 'staff' && code === 'KeyE') return true;
    if (code === 'KeyE') { if (down) this.getOff(); return true; }
    if (code === 'KeyV') { if (down) this.seat.toggle(); return true; }
    if (code === 'KeyH') { if (down && this.horn <= 0) { this.horn = 0.45; if (c.role === 'player') this.grip.press('horn'); this.sound('buggyHorn', c, 0.9); } return true; }
    if (code === 'KeyL' && c.role === 'player') { if (down) { this.lights = !this.lights; this.grip.press('lamp'); } return true; }
    if (code === 'KeyR' && c.role === 'ride') { if (down && !c.pilot) this.offer(c); return true; }
    return code === 'KeyF' || code.startsWith('Mouse'); // no flying and no fishing from here
  }

  update(dt: number) {
    const start = performance.now(), { game } = this, { camera, walker, world, input } = game.ctx, { shadows } = world.light; void input;
    if (this.inside && game.vehicle !== this.seat) { game.vehicle = null; this.release(); }
    if (this.inside) { this.step(dt); if (this.inside) this.grip.update(dt, this.seat, this.inside.car); this.cost.drive += (this.seat.ms - this.cost.drive) * 0.02; } else this.cost.drive *= 0.98;
    if (this.search) this.dispatch();
    this.horn = Math.max(0, this.horn - dt); this.squeal = Math.max(0, this.squeal - dt);
    const eye = this.inside ? this.seat.eye : walker.eye; let near: Cart | null = null, nearest = Infinity;
    for (let i = 0; i < this.carts.length; i++) {
      const c = this.carts[i], { car } = c; if (!c.awake) continue;
      if (c !== this.inside) { if (c.role !== 'idle') this.serve(c, dt); car.update(dt, c.pilot && c.awake ? c.pilot.update(dt, car, this.traffic()) : REST); }
      else if (c.role === 'player' && this.seat.pedals.brake && car.speed > 1.8 && this.squeal <= 0 && !this.seat.stopping) { this.squeal = 2; this.sound('buggyBrake', c, Math.min(1, car.speed / 6)); }
      car.bump = 0; this.places[i].copy(car.bodyAt).setY(car.bodyAt.y + 1.05);
      // a car at rest gets its still shadow back; its own shadow stays until that has been drawn
      const still = !car.speed && c.role === 'idle'; c.rest = still ? c.rest + dt : 0;
      if (c.rest > 0.6 && !c.meshes[0].castShadow) { this.pose(c); for (const m of c.meshes) m.castShadow = true; shadows.renew(); }
      else if (!still && c.meshes[0].castShadow) { for (const m of c.meshes) m.castShadow = false; shadows.renew(); }
      if (c.rest > 2.6) c.awake = false;
      const d = car.position.distanceTo(eye); if (d < nearest) { nearest = d; near = c; }
    }
    this.draw(eye); const v = near as Cart | null;
    shadows.cast('buggy', v && nearest < 60 && v.rig ? { at: this.p.copy(v.car.bodyAt).setY(v.car.bodyAt.y + 1).clone(), meshes: v.rig.casters, weight: v === this.inside ? 4 : 1 } : null);
    this.trail.update(dt, v && nearest < 60 ? v.car : null);
    if (this.lamp) { const dark = world.time.lamps > 0.3, on = !!v && nearest < 60 && v.role !== 'idle' && (v.role === 'player' ? this.lights : dark); this.lamp.on = on; if (on && v) { v.car.toWorld(this.p.set(0, 0.62, 1.85), this.lamp.position); v.car.toWorld(this.p.set(0, -0.6, 12), this.lamp.direction).sub(this.lamp.position); } }
    if (v && nearest < 90) {
      const { car } = v, s = car.footing === 'wood' ? 'wood' : car.footing === 'paved' ? 'paved' : car.position.y < 0.3 ? 'wetSand' : 'drySand';
      const o = (world.sound.state.vehicle ??= { position: [0, 0, 0], speed: 0, throttle: 0, steer: 0, surface: s, occupied: false });
      car.position.toArray(o.position); o.speed = car.speed; o.throttle = car.pedal; o.steer = car.steer / 0.58; o.surface = s; o.occupied = v === this.inside;
    } else world.sound.state.vehicle = undefined;
    if (!this.inside && walker.mode !== 'fly' && walker.mode !== 'swim') { const { feet } = walker, x = feet.x, z = feet.z; besideCars(feet, this.rects.filter((r, i) => Math.abs(r.x - x) + Math.abs(r.z - z) < 5 && Math.abs(this.carts[i].car.position.y - feet.y) < 1.6)); walker.eye.x += feet.x - x; walker.eye.z += feet.z - z; }
    if (this.warm > 0) this.heat(camera);
    this.cost.rest += (performance.now() - start - this.cost.rest) * 0.02;
  }


  private pose(c: Cart) { c.parked.position.copy(c.car.bodyAt); c.parked.quaternion.copy(c.car.body); c.parked.updateMatrixWorld(true); }

  /** Gives the taken-apart model to the used carts near the camera; the others show the parked model at their place. */
  private draw(eye: THREE.Vector3) {
    const reach = 45 * Math.max(0.6, this.game.ctx.world.tier.lod);
    for (const c of this.carts) { const d = c.car.position.distanceTo(eye); if (c.rig && (!c.used || d > reach * 1.1)) { this.spare.push(c.rig); c.rig.group.visible = false; c.rig = null; } }
    for (const c of this.carts) {
      const d = c.car.position.distanceTo(eye);
      if (c.used && !c.rig && d < reach) {
        if (!this.spare.length) { const o = this.carts.filter((k) => k.rig && !k.awake).sort((a, b) => b.car.position.distanceTo(eye) - a.car.position.distanceTo(eye))[0]; if (o && (c.awake || o.car.position.distanceTo(eye) > d + 3)) { this.spare.push(o.rig!); o.rig = null; o.parked.visible = true; this.pose(o); } }
        c.rig = this.spare.pop() ?? null;
        if (c.rig) c.rig.group.visible = true;
      }
      c.parked.visible = !c.rig; if (c.awake && !c.rig) this.pose(c); else if (!c.awake && !c.used && c.rest) { this.pose(c); c.rest = 0; }
      c.rig?.follow(c.car, c.role !== 'idle' && c.role !== 'player' && c.role !== 'staff');
    }
  }

  /** The first frames draw everything once below the ground, so that nothing has to be compiled or sent to the GPU later. */
  private heat(camera: THREE.Camera) {
    this.warm--; for (let k = 0; k < 2; k++) { const s = this.stops.find((q) => !q.heading); if (s) this.heading(s); } const on = this.warm > 0, probe = this.carts[0].car;
    for (const r of this.rigs) { r.group.visible = on; r.group.position.set(0, on ? -40 : 0, 0); if (on) r.follow(probe, true); }
    if (on) this.game.ctx.world.light.shadows.cast('buggy', { at: camera.position.clone().setY(-40), meshes: this.rigs[0].casters });
    else { this.trail.warm(false); for (const r of this.rigs) r.group.traverse((m) => { m.frustumCulled = true; }); }
  }
}
