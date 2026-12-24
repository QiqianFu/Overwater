import * as THREE from 'three/webgpu';
import type { Bird, Sim as Birds } from '../game/birds/sim';
import type { Sites } from '../game/birds/sites';
import type { Buggies, Cart } from '../game/buggy/system';
import type { Activity } from '../game/jetski/activity';
import type { Hull } from '../game/jetski/hull';
import { Economy } from '../game/economy/logic';
import type { Hand } from '../game/fish/hand';
import type { CatchLog } from '../game/fish/log';
import type { Rod } from '../game/fish/rod';
import type { School, Sim as Sea } from '../game/fish/sim';
import type { Game } from '../game/game';
import { rng } from '../spike/geometry';
import { offline } from '../world/offline';
import type { People } from '../game/people/system';
import { curve, type Key } from './curve';
import { HeistStage, type Heist } from './heist';
import { MysteryStage, type Mystery } from './mystery';
import type { Deed, Subject } from './script';
import { t } from '../world/language';
type Passage = { perform(at: THREE.Vector3, ahead: THREE.Vector3, dt: number, beat: number): void; perform(at: null): void };

type Fishing = { sim: Sea; rod: Rod; hand: Hand; log: CatchLog; forward(seconds: number): void };
/** What the film sets on a line by hand, so that a bite and a landing come when the script wants them. */
type Line = { stamina: number; line: number; biter: Rod['hooked']; window: number; clock: number; dip: number; nextNibble: number; reeling: boolean };

/** Something a camera can follow: where it is, and the direction it faces (ahead x, ahead z). */
export interface Mark { at: THREE.Vector3; dx: number; dz: number; /** Metres a second along that direction, for what is already fast when a shot begins. */ speed?: number }

/**
 * The stage hands of the film. They work the real systems of the game (doors, buggies, rods, birds, people) and put everything
 * back afterwards. While the film runs the game has a purse of its own, and the catch log takes no notes, so nothing that is
 * shown reaches the player's belongings or the save file.
 */
export class Stage {
  /** Where the buggy of a shot has been, with metres driven, for a camera that follows it. */
  readonly trail: { s: number; x: number; y: number; z: number }[] = [];
  /** What went wrong, for the test. */
  readonly faults: string[] = [];
  heron: Bird | null = null; school: School | null = null; cart: Cart | null = null;
  private angler: { t: number; bite: number; stage: number } | null = null;
  private undo: (() => void)[] = [];
  private readonly fish?: Fishing; private readonly birds?: { sim: Birds; sites: Sites }; private readonly people?: People; private readonly fleet?: Buggies;

  constructor(private game: Game) {
    const island = (window as unknown as { island: { fish?: Fishing; birds?: { sim: Birds; sites: Sites } } }).island, find = <T>(k: string) => game.systems.find((s) => k in s) as T | undefined;
    this.fish = island.fish; this.birds = island.birds; this.people = find<People>('residents'); this.fleet = find<Buggies>('carts');
  }

  // ---------------------------------------------------------------- before and after
  /** Why the film cannot start now, or null. */
  busy() {
    const { game, fish, fleet } = this;
    if (game.inventoryOpen || game.choosing) return t('先关上打开的列表，再看短片。', 'Close the open list before watching the film.');
    if (fish?.hand.held) return t('先处理手里的鱼，再看短片。', 'Deal with the fish in your hand before watching the film.');
    if (fleet?.inside?.role === 'ride' || fleet?.inside?.role === 'staff') return t('正坐在车上，下车后再看短片。', 'Get out of the buggy before watching the film.');
    return null;
  }

  /** Remembers how everything is. leave() brings it back. `same`: the people of the island go on with what they do. `purse` false: the player keeps his own. */
  enter(same = false, purse = true) {
    const { game, fish, fleet, people } = this, { walker, input, camera, world, renderer } = game.ctx, { undo } = this; undo.length = 0;
    const own = walker as unknown as Record<string, unknown>, body = Object.entries(own).map(([k, v]) => [k, v instanceof THREE.Vector3 ? v.clone() : v] as const);
    const { yaw, pitch } = input.intent, { zoom } = camera, { pace, busy, economy, vehicle } = game, held = !!fish?.rod.holding;
    const seat = vehicle as unknown as { resting?: boolean; room?: { placed: { item: { id: string } } }; spot?: { id: string } } | null;
    const pose = seat?.resting ? [...game.interactions].find((i) => i.id === `${seat.room!.placed.item.id}.${seat.spot!.id}`) : undefined;
    const { items } = game.hands, item = items.item?.id, lit = items.torch.on, lights = fleet?.lights ?? true;
    const driven = fleet?.inside?.role === 'staff' ? null : fleet?.inside ?? null, // old Musa drives his own: the player stands where he got in
       chase = fleet?.seat.chase ?? false, open = !!fish?.log.open;
    const carts = (fleet?.carts ?? []).filter((c) => c.role !== 'staff').map((c) => ({ c, role: c === driven ? 'idle' as const : c.role, used: c.used, since: c.since, stop: c.stop, at: c.car.position.clone(), yaw: c.car.yaw }));
    // the last step first: undo runs backwards
    undo.push(() => {
      input.intent.yaw = yaw; input.intent.pitch = pitch; camera.zoom = zoom; camera.updateProjectionMatrix();
    }, () => {
      if (driven && fleet) { fleet.drive(driven); for (let i = 0; i < 40; i++) fleet.seat.update(1 / 60, input.intent); fleet.seat.chase = chase; } else if (pose) { pose.act(); game.vehicle?.update(9, input.intent); } else if (held) fish!.rod.take(); else if (item && items.take(item)) { for (let i = 0; i < 30; i++) items.update(1 / 60); items.torch.on = lit; }
      if (fleet) fleet.lights = lights;
    }, () => {
      for (const [k, v] of body) if (v instanceof THREE.Vector3) (own[k] as THREE.Vector3).copy(v); else own[k] = v;
      game.pace = pace; game.busy = busy; game.economy = economy; game.vehicle = null;
    }, () => {
      for (const o of carts) {
        const { c } = o; if (c.role === o.role && c.car.position.distanceTo(o.at) < 0.01) continue;
        if (o.role === 'coming' || o.role === 'leaving') continue; // under way: it has gone on meanwhile
        c.car.place(o.at.x, o.at.y, o.at.z, o.yaw); c.pilot = null; c.role = o.role; c.stop = o.stop; c.since = o.since; c.used = o.used; c.awake = true; c.rest = 9;
      }
    });
    items.drop(); if (fleet) fleet.lights = true;
    if (purse) game.economy = new Economy('{"version":1,"wallet":0,"carried":[],"stash":[],"pack":true,"villa":"forever"}');
    if (fish) { if (open) fish.log.toggle(); fish.log.frozen = true; undo.push(() => { fish.log.frozen = false; if (open) fish.log.toggle(); }); if (held) fish.rod.key('Mouse2', true); }
    game.vehicle = null; if (fleet?.inside?.role === 'staff') fleet.update(1 / 60); if (driven && fleet) { driven.car.speed = 0; fleet.update(1 / 60); }
    if (people && !same) undo.push(people.stage(309));
    for (const room of world.rooms.list) {
      const doors = room.doors.map((g) => g.goal), lamps = room.lamps.map((l) => room.isOn(l));
      undo.push(() => { room.doors.forEach((g, i) => { if (g.goal !== doors[i]) room.setDoor(g, doors[i] > 0.5); }); room.lamps.forEach((l, i) => { if (room.isOn(l) !== lamps[i]) room.setLamps([l], lamps[i]); }); room.update(renderer, 9); });
    }
  }
  leave() { this.clear(); while (this.undo.length) this.undo.pop()!(); }

  /** Ends whatever the last shot has started. */
  clear() {
    this.secret?.end();
    if (this.thief) { this.thief.end(); const i = this.game.systems.indexOf(this.thief); if (i >= 0) this.game.systems.splice(i, 1); } if (this.ray) { this.ray.perform(null); this.ray = null; } this.time = -1;
    this.fetching = this.live = false; if (this.jet) { this.jet.strike(); this.jet = this.jetBoat = null; }
    const { fish, game } = this; this.angler = null; this.heron = this.school = null; this.trail.length = 0;
    if (this.torchOn) { this.torchOn = false; this.game.hands.items.drop(); }
    if (this.cart) { this.fleet!.strike(this.cart); this.cart = null; }
    if (fish?.hand.held) fish.hand.key('KeyR', true, null as never, false); if (fish?.rod.holding) { fish.rod.update(0, (fish as unknown as { pose: never }).pose, 0, 0); fish.rod.key('Mouse2', true); }
    game.vehicle = null; game.ctx.walker.mode = 'fly';
  }

  /** The sea and the people as they are at every showing of a shot; the camera already stands where it begins. */
  deal(seed: number, walkers: number, tide: number) {
    this.people?.deal(seed, walkers); if (this.fish) { this.fish.sim.restage(tide, seed); this.fish.forward(1.6); }
    const l = this.school?.fish; if (l && this.close < 1) { for (const f of l) { f.ox *= this.close; f.oz *= this.close; f.level = 0.5 + (f.level - 0.5) * this.close; } this.fish!.forward(4); }
  }

  // ---------------------------------------------------------------- what a script can ask for
  do([name, ...args]: Deed) { (this[name] as (...a: unknown[]) => void).apply(this, args); }

  door(house: string, id: string, open: boolean) { const room = this.game.ctx.world.rooms.of(house), g = room?.doors.find((d) => d.id === id); if (!room || !g) return this.miss(`door ${house} ${id}`);
    room.setDoor(g, open); this.game.ctx.world.sound.play('doorOpen', { position: room.lod.position.toArray(), strength: g.glazed ? 0.55 : 0.7 }); }
  /** The same without a sound and at once, while the screen is dark. */
  doors(house: string, open: string[]) { const { world, renderer } = this.game.ctx, room = world.rooms.of(house); if (!room) return this.miss(house); for (const g of room.doors) room.setDoor(g, open.includes(g.id)); room.update(renderer, 9); }

  /** A heron that stands in the shallows next to a place. */
  perch(x: number, z: number, yaw: number) {
    if (!this.birds) return; const { sim, sites } = this.birds, d = (q: { x: number; z: number }) => Math.hypot(q.x - x, q.z - z);
    const b = sim.birds.filter((q) => q.sp.id === 'heron' && q.state !== 'fly' && q.state !== 'crouch').sort((p, q) => d(p.pose) - d(q.pose))[0], s = sites.spots.filter((q) => q.kind === 'shallow').sort((p, q) => d(p) - d(q))[0]; if (!b || !s) return this.miss('heron');
    if (b.spot) b.spot.taken = false; b.spot = s; s.taken = true; b.goal = b.flight = b.goalAt = null; b.state = 'rest'; b.timer = 99; b.next = 999; b.fright = b.startled = b.trapped = b.pace = 0; b.home = { x: s.x, z: s.z };
    Object.assign(b.pose, { x: s.x, y: s.y, z: s.z, yaw, pitch: 0, roll: 0, open: 0, legs: 0, tuck: 0, beat: 0, stride: 0, crouch: 0 }); this.heron = b;
  }
  /** It walks some metres in about this direction (radians, 0 = east, against the clock), as far as the bottom lets it. */
  stalk(yaw: number, metres: number) {
    const b = this.heron; if (!b) return; const { sites } = this.birds!, p = b.pose, ok = (g: number) => g > -0.29 && g < 0.02;
    for (const l of [1, 0.75, 0.5]) for (const t of [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6, 0.9, -0.9]) { const x = p.x + Math.cos(yaw + t) * metres * l, z = p.z - Math.sin(yaw + t) * metres * l; if (sites.walkable(p.x, p.z, x, z, 0.3, 1.1, ok)) { b.goal = { x, y: 0, z }; b.state = 'walk'; b.timer = 40; return; } }
    this.miss('no way for the heron');
  }
  stab() { const b = this.heron; if (b) { b.goal = null; b.state = 'feed'; b.timer = 1.5; } }
  /** It flies up in the direction it faces, or up to `left` radians to the left of that and `right` to the right: across the picture, wherever the camera stands beside it. */
  startle(left = 0.3, right = 0.3) { const b = this.heron; if (b) this.flush = { yaw: b.pose.yaw, left, right, tries: 0, random: rng(5) }; }
  private flush: { yaw: number; left: number; right: number; tries: number; random: () => number } | null = null;
  /** Left to itself a heron picks any place to fly to: past the lens, or away from it into the trees. Here it only gets to choose among places ahead. */
  private flyUp(b: Bird, o: NonNullable<Stage['flush']>) {
    const { sim, sites } = this.birds!, p = b.pose, all = sites.spots, own = sim as unknown as { random: () => number }, set = sites as unknown as { spots: typeof all }, { random } = own, wide = Math.floor(o.tries / 30) * 0.25;
    const ahead = all.filter((s) => { const a = Math.atan2(-(s.z - p.z), s.x - p.x) - o.yaw, t = Math.atan2(Math.sin(a), Math.cos(a)); return t < o.left + wide && t > -o.right - wide && Math.hypot(s.x - p.x, s.z - p.z) > 38; });
    const x = p.x - Math.cos(o.yaw) * 3, z = p.z + Math.sin(o.yaw) * 3; o.tries++;
    try { own.random = o.random; set.spots = ahead; sim.startle(x, z, 3.05); } finally { own.random = random; set.spots = all; }
  }

  /** The camera of the shot follows the school of this kind that lives nearest to a place. `close` below 1: its fish keep nearer together. */
  shoal(kind: string, x: number, z: number, close = 1) { this.close = close;
    const d = (s: School) => Math.hypot(s.x - x, s.z - z), s = this.fish?.sim.schools.filter((q) => q.sp.id === kind && !q.gone.size || q === this.school).sort((a, b) => d(a) - d(b))[0]; this.school = s ?? null; if (!s) return void (this.fish && this.miss(kind)); s.at(this.fish!.sim.time);
  }

  private close = 1;

  /** A buggy on its way from one place to another. */
  buggy(from: [number, number], to: [number, number], aboard: boolean, ahead: number) {
    const f = this.fleet; if (!f) return; const a = f.roads.nearest(...from), b = f.roads.nearest(...to), p = f.roads.point(a), facing = (to[0] - p.x) * p.dx + (to[1] - p.z) * p.dz >= 0 ? 1 : -1; this.trail.length = 0;
    f.seat.chase = false; this.cart = f.perform(a, facing, b, aboard, ahead, (q) => this.trace(q)); if (!this.cart) this.miss('no buggy or no way');
  }
  private trace(q: THREE.Vector3) { const l = this.trail[this.trail.length - 1], d = l ? Math.hypot(q.x - l.x, q.z - l.z) : 1; if (d > 0.02) this.trail.push({ s: l ? l.s + d : 0, x: q.x, y: q.y, z: q.z }); }

  /** Takes a rod, casts, and has a fish on the hook after `bite` seconds. */
  angle(bite: number) { if (!this.fish) return; this.fish.rod.take(); this.angler = { t: 0, bite, stage: 0 }; }

  /** Jet skis that race over the swell outside the reef, `m` metres into their course. They are fetched first, as nobody may have been near them yet. */
  /** `race`: on the course of the race out in the empty ocean, with its ramps. */
  jets(m: number, riders: number, race = false) {
    const s = this.game.systems.find((q) => 'jetski' in q) as unknown as { jetski(): Promise<Activity> } | undefined; if (!s) return this.miss('no jet skis'); this.fetching = true;
    void s.jetski().then((a) => { if (!this.fetching) return; this.fetching = false; this.jet = a; this.jetBoat = a.perform(m, riders, race); }, () => { this.fetching = false; this.miss('no jet skis'); });
  }
  private fetching = false; private jet: Activity | null = null; private jetBoat: Hull | null = null;
  /** Has the shot begun? Set by the film; before that the riders wait. */
  live = false;

  /** A scene of the raid: see heist.ts. */
  heist(o: Heist) { this.thief ??= new HeistStage(this.game); this.thief.begin(o, (w) => this.miss(w)); if (!this.game.systems.includes(this.thief)) this.game.systems.push(this.thief); }
  cry(cue: Parameters<HeistStage['play']>[0], man = -1) { this.thief?.play(cue, man); }
  private thief: HeistStage | null = null;
  /** A scene of the hidden story: see mystery.ts. */
  mystery(o: Mystery) { this.secret ??= new MysteryStage(this.game); this.secret.begin(o, (w) => this.miss(w)); }
  private secret: MysteryStage | null = null;
  /** Seconds since the shot began, negative before. */
  time = -1;

  /** The golden manta swims along a line of points, seconds first. */
  manta(way: Key[], beat = 1) { const m = (window as unknown as { island: { manta?: Passage } }).island.manta; if (!m) return this.miss('no manta'); this.ray = m; this.rayWay = curve(way); this.rayBeat = beat; }
  private ray: Passage | null = null; private rayWay: ((t: number) => number[]) | null = null; private rayBeat = 1;

  /** The torch in the player's hand, already lit when the picture comes. */
  torch() { this.torchOn = true; }
  private torchOn = false;

  sound(name: 'waveBreak' | 'splashIn' | 'splashOut' | 'buggyHorn', strength: number) { this.game.ctx.world.sound.play(name as 'splashIn', { position: this.game.ctx.camera.position.toArray(), strength }); }
  private miss(what: string) { this.faults.push(what); console.warn('film:', what); }

  // ---------------------------------------------------------------- every frame
  update(dt: number) {
    if (this.thief) this.thief.t = this.time;
    if (this.ray && this.rayWay) { const t = Math.max(0, this.time), a = this.rayWay(t).slice(), b = this.rayWay(t + 0.25).slice(); this.ray.perform(new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(b[0], b[1], b[2]), dt, this.rayBeat); }
    if (this.jet) this.jet.rolling = this.live;
    if (this.cart) this.trace(this.cart.car.position);
    const b = this.heron, away = this.flush;
    if (b && (b.state === 'rest' || (b.state === 'feed' && b.timer < 0.12))) { b.state = 'rest'; b.timer = 9; } // no steps of its own: it would turn round before it flies up
    if (b && away) { if (b.state === 'fly' || b.state === 'crouch') this.flush = null; else this.flyUp(b, away); }
    if (this.torchOn) { const { items } = this.game.hands; if (!items.item) items.take('torch'); else if (items.stage === 'carry') items.torch.on = true; }
    if (this.angler) this.fishing(dt);
  }

  /** The hand on the rod: the same buttons a player presses. */
  private fishing(dt: number) {
    const a = this.angler!, { rod, sim } = this.fish!, line = rod as unknown as Line, press = (down: boolean) => rod.key('Mouse0', down); a.t += dt;
    if (a.stage === 0 && a.t > 0.9) { press(true); a.stage = 1; }
    else if (a.stage === 1 && rod.power > 0.3) { press(false); a.stage = 2; }
    else if (a.stage === 2 && rod.state === 'waiting') {
      // those that bite and are near come over; the tests of the bait are left out, the float simply goes down on time
      const near = sim.fish.filter((f) => f.sp.rod > 0 && f.sp.shape.kind === 'side' && f.size > 0.16 && f.size < 0.5 && !f.held).sort((p, q) => Math.hypot(p.x - rod.float.x, p.z - rod.float.z) - Math.hypot(q.x - rod.float.x, q.z - rod.float.z));
      for (const [i, f] of near.slice(0, 3).entries()) {
        // from further away they would take longer than the shot lasts
        const x = rod.float.x + Math.cos(i * 2.1) * 2.2, z = rod.float.z + Math.sin(i * 2.1) * 2.2; if (Math.hypot(f.x - rod.float.x, f.z - rod.float.z) > 3.5 && sim.open(f, x, z)) { f.x = x; f.z = z; }
        f.mode = 'bait'; f.timer = 40; f.fear = 0; if (!sim.keen.includes(f)) sim.keen.push(f); } line.nextNibble = Infinity; if (near.length) a.stage = 3;
    } else if (a.stage === 3 && rod.state === 'waiting') {
      for (const f of sim.keen) { f.fear = 0; f.timer = 9; }
      const f = sim.keen.filter((q) => !q.held).sort((p, q) => Math.hypot(p.x - rod.float.x, p.z - rod.float.z) - Math.hypot(q.x - rod.float.x, q.z - rod.float.z))[0];
      if (f && a.t > a.bite && Math.hypot(f.x - rod.float.x, f.z - rod.float.z) < 2) { rod.state = 'bite'; line.biter = f; f.held = true; line.window = line.clock + 3; line.dip = 0.2; a.stage = 4; a.t = 0; this.sound('splashIn', 0.2); }
    } else if (a.stage === 4 && a.t > 0.55) { press(true); line.stamina = 1.2; a.stage = 5; a.t = 0; }
    else if (a.stage === 5 && rod.state === 'fight') { line.reeling = rod.tension < 0.84; if (a.t > 1.5) line.stamina = Math.min(line.stamina, 0); }
  }

  /** Where the subject of a shot is now. */
  mark(of: Subject, out: Mark) {
    out.speed = 0;
    if (of === 'heron' && this.heron) { const p = this.heron.pose; out.at.set(p.x, p.y, p.z); out.dx = Math.cos(p.yaw); out.dz = -Math.sin(p.yaw); return true; }
    if (of === 'jetski' && this.jetBoat) { const b = this.jetBoat; out.at.set(b.x, b.y, b.z); out.dx = -Math.sin(b.yaw); out.dz = -Math.cos(b.yaw); out.speed = b.speed; return true; }
    if (of === 'buggy' && this.cart) { const { car } = this.cart; out.at.copy(car.position); out.dx = Math.sin(car.yaw); out.dz = Math.cos(car.yaw); return true; }
    if (of === 'school' && this.school) {
      const s = this.school, l = s.fish; out.dx = s.hx; out.dz = s.hz;
      if (!l?.length) { s.at(this.fish!.sim.time); out.at.set(s.cx, this.game.ctx.world.field.at(s.cx, s.cz) + 4, s.cz); return true; } // asleep, as nobody is near yet
      out.at.set(0, 0, 0); for (const f of l) { out.at.x += f.x / l.length; out.at.y += f.y / l.length; out.at.z += f.z / l.length; } return true;
    }
    return false;
  }
  /** The place `back` metres behind the buggy on its own track. */
  behind(back: number, out: THREE.Vector3) {
    const l = this.trail, n = l.length; if (!n) return false; const s = l[n - 1].s - back; let i = n - 1; while (i > 0 && l[i - 1].s > s) i--;
    const b = l[i], a = l[Math.max(0, i - 1)], u = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0; out.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u); return true;
  }
  /** Is a camera position in the dark of the stage ready to be shown? */
  get ready() { const { world } = this.game.ctx; if (world.den) return !this.fetching; /* nothing of the island is drawn or worked on */ return !this.fetching && world.details.idle && !world.light.shadows.busy && !world.rooms.current?.busy && (!offline.on || world.rooms.list.every((r) => r.calm && (!r.blank || (r.sealed && !r.open)) && !r.waking)); }
}
