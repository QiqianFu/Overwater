import { chosen } from '../../world/settings';
import * as THREE from 'three/webgpu';
import { rng } from '../../spike/geometry';
import type { Rect } from '../../world/geo';
import type { Buggies } from '../buggy/system';
import { defineItem } from '../economy/items';
import type { Game, GameSystem, Interaction } from '../game';
import { createCrowd } from './crowd';
import { ROUNDS } from './life/lanes';
import { DISH, MENUS, Talk } from './life/lines';
import { Ground, Net, finish, type Edge, type Route } from './life/net';
import { Person, wrap, type Body } from './life/person';
import { collect, type Post, type Seat } from './life/places';
import { Staff } from './life/staff';
import { Party, Walker, type Around, type Vehicle } from './life/walker';
import type { Action, Crowd, Role } from './types';
import { quote, t } from '../../world/language';

/** How many people: share of the seats that are taken, walkers around the player, buggies of the staff; and how far people exist. */
const TIER = {
  low: { seats: 0.42, walkers: 7, cars: 1, extra: false, reach: 110, most: 32 },
  // measured with the drawing: about 50 people around the restaurants keep the crowd within 0.4 ms of CPU
  medium: { seats: 0.55, walkers: 12, cars: 2, extra: true, reach: 130, most: 52 },
  high: { seats: 1.35, walkers: 20, cars: 3, extra: true, reach: 210, most: 110 },
  film: { seats: 0.55, walkers: 12, cars: 2, extra: true, reach: 130, most: 52 }, // the same people as at medium, for whom the shots are framed
};
/** Share of the seats of a kind that are taken at the medium setting. */
const TAKEN: Record<Seat['kind'], number> = { table: 0.27, stool: 0.3, sofa: 0.17, lounger: 0.17 };
const TALK: Record<Seat['kind'], string> = { table: 'diner', stool: 'drinker', sofa: 'drinker', lounger: 'lounger' };

for (const [id, text] of [...MENUS.drink, ...MENUS.food]) defineItem({ id, name: DISH[id], text, category: '茶点', stack: 6, slots: 1 });

/** Somebody who stays in one place. */
export interface Resident { /** Moved by somebody else, such as the bars or the story. */ serving?: boolean; /** Those who stay away while he is there. */ out?: Resident[]; who: Person; post: Post | null; seat: Seat | null; base: number; act: number; /** When the next change of action is due. */ next: number; partner: Person | null; busy: number }
interface Spot { edge: number; k: number; o: number; angle: number; sea: boolean }

/** `?life=0` leaves everybody out, `?life=<number>` repeats a certain day. */
export function create(game: Game): GameSystem {
  const q = new URLSearchParams(location.search).get('life'), seed = q === null ? (Date.now() ^ (Math.random() * 1e9)) >>> 0 : Number(q);
  return seed || q === null ? new People(game, seed || 1) : { update() {} };
}

export class People implements GameSystem {
  readonly residents: Resident[] = []; readonly parties: Party[] = []; readonly rounds: Party[] = []; readonly staff: Staff | null; readonly net: Net; readonly crowd: Crowd;
  /** Milliseconds per frame, smoothed, with and without the crowd's own work; places that no longer fit the models; who came and went. */
  readonly cost = { life: 0, crowd: 0, worst: 0, load: 0 }; readonly problems: string[]; readonly log: { on: boolean; what: 'in' | 'out'; who: Person; seen: boolean; distance: number }[] = [];
  watch = false;
  /** Most walkers at once, below what the tier allows. */ private most = Infinity; readonly seats: Seat[] = [];
  readonly tier; private random; private talk; private spots: Spot[] = []; private doors: Spot[] = [];
  private clock = 0; private slow = 0; private frame = 0; private count = 0; private last = new THREE.Vector3(1e6, 0, 0); private fresh = true;
  private frustum = new THREE.Frustum(); private m = new THREE.Matrix4(); private p = new THREE.Vector3(); private ball = new THREE.Sphere(new THREE.Vector3(), 0.9); private eye = new THREE.Vector3();
  private near: Resident[] = []; private bodies: Body[] = []; private rects: Rect[] = []; private player: Body = { x: 0, z: 0, vx: 0, vz: 0, r: 0.28 }; private around: Around; private fleet: Buggies | null;
  private focus: Person | null = null; private service: Resident | null = null; private spoken: Person[] = []; private act: Interaction; private orders: { who: Person; what: string; say: string; left: number }[] = [];

  constructor(private game: Game, seed: number) {
    const start = performance.now(), { world } = game.ctx, { physics, placed, layout } = world; this.random = rng(seed); this.talk = new Talk(this.random);
    this.tier = TIER[(Object.keys(TIER) as (keyof typeof TIER)[]).find((k) => k === chosen.tier) ?? 'medium']; this.crowd = createCrowd(game);
    const heroes = layout.buildings.filter((b) => b.hero), { seats, posts, problems } = collect(placed, physics, heroes); this.problems = problems;
    const ground = new Ground(physics, world.bushes, [...posts.map((o) => ({ x: o.position.x, z: o.position.z, r: 0.3 })), ...heroes.map((h) => ({ x: h.x, z: h.z, r: 8 }))]); this.net = new Net(ground, layout, heroes);
    this.fleet = (game.systems.find((s) => 'carts' in s) as Buggies | undefined) ?? null; const { fleet } = this;
    this.staff = fleet && new Staff(fleet, Array.from({ length: this.tier.cars }, () => new Person(this.look('staff', this.random() < 0.2), t('员工', 'Staff'), 'driver')), this.random, (p) => this.seen(p), () => game.controller.feet ?? game.ctx.walker.feet, (x, z) => physics.floor(x, z, 2.7));
    this.around = { bodies: this.bodies, cars: fleet ? fleet.carts.map((c): Vehicle => ({ rect: c.car.rect, get yaw() { return c.car.yaw; }, get speed() { return c.car.speed; }, get waits() { return c.pilot?.person ? c.pilot.waiting : 0; } })) : [], player: null, physics };
    this.seats = seats; this.work(posts); this.settle(seats); this.waiters(ground); this.places();
    this.act = { id: 'person', position: new THREE.Vector3(), radius: 3.2, sight: true, prompt: () => this.prompt(), act: () => this.greet() }; game.interactions.add(this.act);
    // from a seat one can only talk to the people of the story; their prompt wins against getting up
    const people = this; Object.defineProperties(this.act, { fromVehicle: { get: () => !!people.reserved }, radius: { get: () => (people.reserved ? 9 : 3.2) } });
    this.cost.load = performance.now() - start; if (problems.length) console.warn('places for people that do not fit the models:', problems);
  }
  private look(role: Role, female = this.random() < 0.5) { return { seed: Math.floor(this.random() * 1e9), role, female }; }
  private pick<T>(list: readonly T[]) { return list[Math.floor(this.random() * list.length)]; }

  // ---------------------------------------------------------------- the film
  /** Other guests on the seats and other places to go to, drawn from a seed, so that a film shows the same people every time. The function that comes back undoes it. */
  stage(seed: number) {
    const { residents, spots, doors, random, staff } = this, before = [...residents];
    const change = (list: Resident[]) => { const keep = new Set(list); for (const r of residents) if (!keep.has(r)) this.vanish(r.who); residents.length = 0; residents.push(...list); this.near.length = 0; this.focus = this.service = null; this.fresh = true; };
    this.random = rng(seed); change(before.filter((r) => r.post)); this.settle(this.seats); this.spots = []; this.doors = []; this.places(); if (staff) { staff.clear(); staff.idle = true; }
    return () => { change(before); this.spots = spots; this.doors = doors; this.random = random; this.most = Infinity; if (staff) staff.idle = false; };
  }
  /** New walkers around the player in the next frame, `most` at the most. */
  deal(seed: number, most = Infinity) { this.random = rng(seed); this.most = most; this.fresh = true; }

  // ---------------------------------------------------------------- the raid
  private gone = false;
  /** Sends everybody home, buggies of the staff included, or lets the usual life begin again. The crowd goes on drawing whoever else is in it. */
  away(on: boolean) {
    this.gone = on; if (this.staff) this.staff.idle = on; if (!on) { this.fresh = true; return; }
    if (this.staff) { this.staff.clear(); for (const t of this.staff.trips) this.vanish(t.driver); } for (const p of [...this.parties, ...this.rounds]) for (const m of p.members) this.vanish(m); for (const r of this.residents) this.vanish(r.who);
    this.parties.length = this.near.length = this.bodies.length = this.orders.length = 0; if (this.fleet) this.fleet.people.length = 0; this.focus = this.service = null; this.act.position.set(0, -1e4, 0);
  }

  // ---------------------------------------------------------------- the story
  /** Somebody with a name takes a post or a seat, and whoever is there leaves. Null while that one is busy: try again later. */
  enlist(who: Person, post: Post | null, seat: Seat | null, table?: readonly Seat[]): Resident | null {
    const here = (r: Resident) => !r.who.story && (seat ? r.seat === seat || !!r.seat && !!table?.includes(r.seat) : !!post && r.who.position.distanceToSquared(post.position) < 0.4), out = this.residents.filter(here);
    if (out.some((r) => r.serving)) return null;
    for (const r of out) { this.vanish(r.who); this.residents.splice(this.residents.indexOf(r), 1); } this.near = this.near.filter((r) => !out.includes(r));
    const r: Resident = { who, post, seat, base: who.angle, act: 0, next: this.clock + 5, partner: null, busy: 0, out }; this.residents.push(r); this.fetch(r); return r;
  }
  discharge(r: Resident) {
    const i = this.residents.indexOf(r); if (i < 0) return; this.vanish(r.who); this.residents.splice(i, 1); this.near = this.near.filter((q) => q !== r); if (this.service === r) this.focus = this.service = null;
    for (const o of r.out ?? []) { this.residents.push(o); this.fetch(o); }
  }
  /** Shown at once: the change happens behind a dark screen or out of sight. */
  private fetch(r: Resident) { if (!this.gone && r.who.position.distanceTo(this.eye) < this.tier.reach) this.appear(r.who); }
  /** What the people of the story say when it has nothing for them. */
  words(w: Person) { return this.talk.say(w.lines); }
  /** Called before anybody is drawn: moves those who sit in something that moves. */
  readonly movers: (() => void)[] = [];
  /** One more buggy that walkers keep clear of. */
  heed(c: Buggies['carts'][number]) { this.around.cars.push({ rect: c.car.rect, get yaw() { return c.car.yaw; }, get speed() { return c.car.speed; }, get waits() { return c.pilot?.person ? c.pilot.waiting : 0; } }); }

  // ---------------------------------------------------------------- who is where
  private work(posts: Post[]) {
    for (const post of posts) { if (post.extra && !this.tier.extra) continue;
      const lines = post.role === 'staff' ? 'desk' : post.role, who = new Person(this.look(post.role, !!post.female), post.name, lines); who.position.copy(post.position); who.angle = post.angle; who.action = post.actions[0]; who.face.copy(post.position).setY(post.position.y + 1.58);
      this.residents.push({ who, post, seat: null, base: post.angle, act: 0, next: 3 + this.random() * 9, partner: null, busy: 0 });
    }
  }

  /** Guests take a part of the seats, mostly two by two. */
  private settle(seats: Seat[]) {
    const free = new Set(seats), order = [...seats]; if (this.reserved) free.delete(this.reserved); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const wish = new Map<string, number>(); for (const s of seats) { const k = `${s.venue.startsWith('sunbed') ? 'beach' : s.venue} ${s.kind}`; wish.set(k, (wish.get(k) ?? 0) + TAKEN[s.kind] * this.tier.seats * (s.venue === 'lobby' ? 0.8 : 1) * (0.8 + this.random() * 0.4)); }
    const sit = (s: Seat, female: boolean): Resident => {
      free.delete(s); const who = new Person(this.look('guest', female), t('客人', 'Guest'), s.venue === 'lobby' ? 'lobby' : TALK[s.kind]), lying = s.kind === 'lounger'; who.position.copy(s.position); who.angle = s.angle; who.action = lying ? (this.random() < 0.4 ? 'read' : 'lie') : s.kind === 'table' ? 'eat' : 'sit';
      who.face.copy(s.position); if (lying) { who.face.x -= Math.sin(s.angle) * 0.6; who.face.z -= Math.cos(s.angle) * 0.6; } who.face.y += lying ? 0.4 : 0.78;
      const r: Resident = { who, post: null, seat: s, base: s.angle, act: 0, next: this.random() * 20, partner: null, busy: 0 }; this.residents.push(r); return r;
    };
    for (const s of order) {
      const k = `${s.venue.startsWith('sunbed') ? 'beach' : s.venue} ${s.kind}`, left = wish.get(k)!; if (!free.has(s) || left < 0.5) continue;
      const female = this.random() < 0.5, a = sit(s, female); let n = 1; if (this.random() < (s.kind === 'table' ? 0.9 : 0.65)) { const o = order.find((c) => free.has(c) && (c.group === s.group || (s.kind === 'lounger' && c.kind === 'lounger')) && c.position.distanceTo(s.position) < 2.6 && c.position.distanceTo(s.position) > 0.6); if (o) { const b = sit(o, !female); a.partner = b.who; b.partner = a.who; n = 2; } }
      wish.set(k, left - n);
    }
  }

  private waiters(ground: Ground) {
    for (const p of this.game.ctx.world.placed) for (const round of ROUNDS[p.asset.name] ?? []) {
      if (round.extra && !this.tier.extra) continue;
      const pts = [...round.points, round.points[0]].map((q) => new THREE.Vector3(q[0], q[1], q[2]).applyMatrix4(p.matrix)), lanes = ground.probe(pts.map((q) => [q.x, q.z]), pts[0].y), route = lanes.length === 1 ? finish([[lanes[0], 0, lanes[0].n - 1]], ground, true) : null;
      if (!route) { this.problems.push(`${p.item.id}: the round of the ${round.role} is blocked near ${lanes.length ? `${lanes[0].x[lanes[0].n - 1].toFixed(1)}, ${lanes[0].z[lanes[0].n - 1].toFixed(1)}` : 'its start'}`); continue; }
      const party = new Party(); party.loop = true; party.lane = 0; party.cruise = round.role === 'guest' ? 0.85 : 1.05; let from = 0;
      round.points.forEach((q, i) => { if (q[3] === undefined) return; const w = pts[i]; let k = from, best = Infinity; for (let j = from; j < route.n; j++) { const d = Math.hypot(route.x[j] - w.x, route.z[j] - w.z); if (d < best - 0.02) { best = d; k = j; } if (best < 0.4 && d > best + 2) break; } from = k; const s = round.stops[q[3]]; party.halts.push({ action: s.action, seconds: s.seconds, angle: s.a + p.item.angle, o: 0, s: route.at[k] }); });
      party.members.push(new Walker(this.look(round.role), round.role === 'guest' ? t('客人', 'Guest') : t('服务员', 'Waiter'), round.role === 'guest' ? 'diner' : round.role, party)); party.start(route, null, true, this.random() * route.length * 0.95); party.update(1e-3, this.around, true); this.rounds.push(party);
    }
  }

  /** Where walkers stop, and where they come from. */
  private places() {
    const { field } = this.game.ctx.world, { net } = this;
    const sea = (x: number, z: number) => { const e = 4; return Math.atan2(field.shoreAt(x - e, z) - field.shoreAt(x + e, z), field.shoreAt(x, z - e) - field.shoreAt(x, z + e)); };
    net.edges.forEach((e: Edge, edge) => { if (e.length === Infinity || e.kind === 'link') return;
      if (e.kind === 'spur') { for (const k of [0, e.n - 1]) if (net.nodes[k ? e.b : e.a].edges.length === 1 && net.nodes[k ? e.a : e.b].edges.length > 1) this.doors.push({ edge, k, o: 0, angle: 0, sea: false }); return; }
      for (let k = Math.floor(6 + this.random() * 20); k < e.n - 4; k += 26 + Math.floor(this.random() * 24)) {
        // left is (lz, -lx) of the direction; stand at the side that is nearer to the sea
        const dx = e.x[k + 1] - e.x[k - 1], dz = e.z[k + 1] - e.z[k - 1], L = Math.hypot(dx, dz) || 1, a = sea(e.x[k], e.z[k]), left = (dz / L) * Math.sin(a) - (dx / L) * Math.cos(a) > 0, view = e.kind !== 'path', turn = this.random() < 0.5;
        const side = view && e.kind === 'beach' ? left : turn, width = side ? e.l[k] : e.r[k]; if (width < 0.55) continue; const o = Math.min(width, 1.3) * (side ? 1 : -1);
        this.spots.push({ edge, k, o, angle: e.kind === 'beach' ? a : view ? Math.atan2((dz / L) * Math.sign(o), (-dx / L) * Math.sign(o)) : Math.atan2(-(dz / L) * Math.sign(o), (dx / L) * Math.sign(o)), sea: view });
      }
      for (const k of [0, e.n - 1]) if (e.kind === 'pier' && net.nodes[k ? e.b : e.a].edges.length === 1) this.spots.push({ edge, k, o: 0, angle: Math.atan2(e.x[k] - e.x[k ? k - 1 : 1], e.z[k] - e.z[k ? k - 1 : 1]), sea: true });
    });
  }

  // ---------------------------------------------------------------- seen and unseen
  /** Could the player see something about as large as a person here? Plants do not count as cover. */
  seen(p: THREE.Vector3) {
    this.ball.center.copy(p); if (!this.frustum.intersectsSphere(this.ball)) return false; const { physics } = this.game.ctx.world;
    if (physics.clear(this.eye, this.p.copy(p).setY(p.y + 0.4))) return true; return physics.clear(this.eye, this.p.copy(p).setY(p.y - 0.4));
  }
  private look3 = new THREE.Vector3();
  private visible(w: Person) { return this.seen(this.look3.copy(w.face).setY(w.face.y - 0.35)); }
  private appear(w: Person) { if (w.figure) return; w.figure = this.crowd.add(w.look); this.count++; w.show(); if (this.watch) this.note('in', w); }
  private vanish(w: Person) { if (!w.figure) return; if (this.watch) this.note('out', w); this.crowd.remove(w.figure); w.figure = null; this.count--; }
  private note(what: 'in' | 'out', who: Person) { this.log.push({ on: !this.fresh, what, who, seen: this.visible(who), distance: who.position.distanceTo(this.eye) }); }

  /** Four times a second: who should exist, and who is close enough to notice the player. */
  private manage() {
    const { eye, tier } = this; let looks = this.fresh ? Infinity : 4; this.near.length = 0;
    for (const r of this.residents) looks -= this.keep(r.who, looks, r);
    for (const r of this.rounds) for (const m of r.members) looks -= this.keep(m, looks, null);
    // a buggy that has waited for some seconds sounds its horn, and those before it leave
    for (const c of this.around.cars) if ((c.waits ?? 0) > 3) for (const p of this.parties) if (!p.warned && p.members.some((m) => Math.abs(m.x - c.rect.x) + Math.abs(m.z - c.rect.z) < 5.5)) { p.jam = c; p.warned = 5; if (this.onward(p)) p.next = 30; }
    for (const p of this.parties) p.warned = Math.max(0, p.warned - 0.25);
    let walkers = 0;
    for (let i = this.parties.length - 1; i >= 0; i--) {
      const p = this.parties[i], lead = p.members[0], d = lead.position.distanceTo(eye);
      if ((d > 125 && p.members.every((m) => !this.visible(m))) || d > tier.reach + 20) { for (const m of p.members) this.vanish(m); this.parties.splice(i, 1); } else walkers += p.members.length;
    }
    for (let n = 0; walkers < Math.min(tier.walkers, this.most) && n < (this.fresh ? 60 : 1); n++) walkers += this.arrive();
  }

  /** Returns 1 when it had to look along a line of sight. */
  private keep(w: Person, looks: number, r: Resident | null) {
    const d = w.position.distanceTo(this.eye), { reach, most } = this.tier; if (r && d < 14) this.near.push(r);
    if (w.figure) { if (d > reach + 12) this.vanish(w); return 0; }
    if (d > reach || this.count >= most) return 0; if (this.fresh || d > reach * 0.93) { this.appear(w); return 0; }
    if (looks <= 0) return 0; if (!this.visible(w)) this.appear(w); return 1;
  }

  /** New walkers set out from somewhere out of sight, now and then from the door of a villa. */
  private arrive(): number {
    const { net, eye } = this, { physics } = this.game.ctx.world, home = this.doors.length && this.random() < 0.3, from = home ? this.pick(this.doors) : this.pick(this.spots); if (!from) return 0;
    const e = net.edges[from.edge], x = e.x[from.k], z = e.z[from.k], d = Math.hypot(x - eye.x, z - eye.z); if (d < (this.fresh ? 7 : 22) || d > 118) return 0;
    this.p.set(x, e.y[from.k] + 1.2, z); if (!this.fresh && this.seen(this.look3.copy(this.p))) return 0;
    for (const b of this.bodies) if (Math.hypot(b.x - x, b.z - z) < 3) return 0;
    const { around: { cars } } = this; for (const c of cars) if (Math.hypot(c.rect.x - x, c.rect.z - z) < 5) return 0;
    const party = new Party(), staff = this.random() < 0.18, n = staff || this.random() < 0.4 ? 1 : this.random() < 0.9 ? 2 : 3; party.cruise = (staff ? 1.35 : n > 1 ? 1.05 : 1.15) + this.random() * 0.2;
    if (!this.send(party, from.edge, from.k, true)) return 0;
    const female = this.random() < 0.5; for (let i = 0; i < n; i++) party.members.push(new Walker(this.look(staff ? 'staff' : 'guest', i % 2 ? !female : female), staff ? t('员工', 'Staff') : t('客人', 'Guest'), staff ? 'staff' : 'guest', party));
    const { route, stop } = party; party.start(route!, stop, true); party.next = 15 + this.random() * 40; this.parties.push(party);
    for (const m of party.members) { m.position.y = physics.floor(m.x, m.z, e.y[from.k] + 0.3); } party.update(1e-3, this.around, true);
    if (!this.fresh && party.members.some((m) => this.visible(m))) { this.parties.pop(); return 0; } for (const m of party.members) this.appear(m); return n;
  }

  /** Chooses a place to go to and the way there. */
  private send(party: Party, edge: number, k: number, first = false) {
    const { net, eye } = this, e = net.edges[edge], { jam } = party;
    for (let n = 0; n < (jam ? 9 : 3); n++) {
      const to = this.pick(this.spots), t = net.edges[to.edge], x = t.x[to.k], z = t.z[to.k], d = Math.hypot(x - e.x[k], z - e.z[k]); if (d < 22 || d > 170 || Math.hypot(x - eye.x, z - eye.z) > 118 || this.parties.some((o) => o !== party && o.goal === to)) continue;
      const route = net.route(edge, k, to.edge, to.k); if (!route || route.length < 15 || route.length > 320) continue;
      // out of the way of a buggy that waits for them: not towards it
      if (jam) { const k3 = Math.min(route.n - 1, 7); if (Math.hypot(route.x[k3] - jam.rect.x, route.z[k3] - jam.rect.z) < Math.hypot(route.x[0] - jam.rect.x, route.z[0] - jam.rect.z) + 1) continue; }
      // `o` was measured along the edge; the way may run against it
      const same = route.index.length > 1 && route.part[route.n - 1] === route.part[route.n - 2] ? route.index[route.n - 1] >= route.index[route.n - 2] : true;
      party.lane = t.kind === 'beach' && e.kind === 'beach' ? 0.15 : 0.75; const talk = party.members.length > 1 && this.random() < 0.5;
      party.stop = { action: talk || !to.sea ? 'talk' : 'stand', seconds: to.sea ? 9 + this.random() * 22 : 5 + this.random() * 10, angle: to.angle, o: same ? to.o : -to.o }; party.goal = to; if (first) party.route = route; else party.start(route, party.stop, false); return true;
    }
    return false;
  }
  /** Where on the net a party stands now. */
  private onward(party: Party) {
    if (party.off) { const { edge, k } = party.off; if (!this.send(party, edge, k)) return false; party.off = null; return true; }
    const t = party.route!, s = party.members[0].s; let k = 0; while (k < t.n - 1 && t.at[k + 1] <= s) k++;
    const edge = this.net.edges.indexOf(t.lanes[t.part[k]] as Edge); return edge >= 0 && this.send(party, edge, t.index[k]);
  }

  /** Hemmed in by buggies on both sides: off the way, to the nearest clear spot, until they have passed. */
  private refuge(party: Party) {
    const { net } = this, lead = party.members[0], t = party.route!; if (party.off || party.members.some((m) => Math.hypot(m.x - lead.x, m.z - lead.z) > 0.9)) return false; { let k = 0; while (k < t.n - 1 && t.at[k + 1] <= lead.s) k++; const edge = net.edges.indexOf(t.lanes[t.part[k]] as Edge); if (edge < 0) return false; party.off = { edge, k: t.index[k] }; }
    const turn = this.random() * 6.3; let best: Route | null = null, score = 1.2;
    for (let i = 0; i < 12; i++) {
      const a = turn + i * 0.5236, x = lead.x + Math.sin(a) * 3.2, z = lead.z + Math.cos(a) * 3.2; let room = 3.5; for (const c of this.around.cars) for (const u of [-1.2, 0, 1.2]) room = Math.min(room, Math.hypot(c.rect.x + Math.sin(c.yaw) * u - x, c.rect.z + Math.cos(c.yaw) * u - z) - 0.9); if (room <= score) continue;
      const run = net.ground.probe([[lead.x, lead.z], [x, z]], lead.position.y)[0]; if (!run || run.n < 6) continue; const route = finish([[run, 0, run.n - 1]], net.ground); if (route) { best = route; score = room; }
    }
    if (!best) { if (t.lanes.some((l) => net.edges.includes(l as Edge))) party.off = null; return false; }
    party.start(best, { action: 'stand', seconds: 5, angle: lead.angle, o: 0 }, false); party.squeeze = 4; party.pressed = 0; return true;
  }

  // ---------------------------------------------------------------- talking
  reserved: Seat | null = null;
  occupied = (s: Seat) => this.residents.some(r => r.seat === s);
  clearOfPeople(p: THREE.Vector3) {
    return !this.bodies.some(b => Math.hypot(b.x-p.x, b.z-p.z) < .58)
      && !this.near.some(r => r.who.position.distanceTo(p) < .58);
  }
  chat(w: Person, line?: string) {
    w.talking = 4.2; w.waved = false; this.spoken.push(w); if (this.spoken.length > 12) this.spoken.shift();
    this.game.say(quote(w.name, line ?? this.talk.say(w.lines)), 4);
  }
  private prompt() {
    const w = this.focus; if (!w || this.game.choosing || (this.service?.serving && !w.story)) return null; if (w.talking > 0.4) return null;
    if (w.lines === 'shopkeeper') return null; // the counter of the shop speaks for her (economy/system.ts)
    const m = this.service?.post?.menu; if (m && this.service!.who === w && this.spoken.includes(w)) return m === 'drink' ? t('询问酒单', 'Ask for the drinks list') : t('点餐', 'Order food');
    return t('打招呼', 'Say hello');
  }
  /** What the story has to say to somebody is asked first; true when it takes over. */
  meet?: (r: Resident) => boolean;
  private greet() {
    const w = this.focus; if (!w) return; if (w.story && this.service && this.meet?.(this.service)) return;
    this.serve(w);
  }
  /** The usual words, and what one can order. */
  serve(w: Person, straight = false) {
    if (straight && !this.spoken.includes(w)) this.spoken.push(w); 
    const { game } = this, r = this.service, menu = r?.who === w ? r.post?.menu : undefined;
    if (menu === 'drink' && this.spoken.includes(w)) {
      game.say(quote(t('调酒师', 'Bartender'), t('请在吧台找个空位坐，酒单就在您面前。今天的饮品都在全包套餐里。', 'Take any free stool at the bar; the list is right in front of you. All of today’s drinks are included.'))); return;
    }
    if (menu === 'food' && this.spoken.includes(w)) {
      if (this.orders.some((o) => o.who === w)) { game.say(quote(w.name, t('马上就好。', 'Won’t be a moment.'))); return; } const list = MENUS[menu];
      if (!game.messages.dialogue[0]?.text.startsWith(quote(w.name, '').slice(0, -1))) game.say(quote(w.name, t('想吃点什么？', 'What would you like to eat?')), 1);
      game.choose(t('选择餐点', 'Choose a dish'), list.map((o) => DISH[o[0]]), (i) => { if (i === null) return; w.talking = 0; r!.busy = 3.6; w.action = 'cook'; this.orders.push({ who: w, what: list[i][0], say: list[i][1], left: 3.5 }); game.say(quote(w.name, t(`好的，${list[i][0]}，稍等。`, `${DISH[list[i][0]]}, certainly. One moment.`)), 3); }, t('不用了', 'No, thank you')); return;
    }
    this.chat(w);
  }
  /** Whoever is nearest to the middle of the view within reach. */
  private address() {
    const { camera } = this.game.ctx, at = this.act.position; let best = 0.55; this.focus = null; this.service = null; camera.getWorldDirection(this.look3);
    const seated = !!this.reserved, test = (w: Person, r: Resident | null, reach: number) => { if (!w.figure || (seated && !w.story)) return; const dx = w.face.x - this.eye.x, dy = w.face.y - this.eye.y, dz = w.face.z - this.eye.z, d = Math.hypot(dx, dy, dz); if (d > reach || d < 0.2) return; const c = (dx * this.look3.x + dy * this.look3.y + dz * this.look3.z) / d - d * 0.05; if (c > best) { best = c; this.focus = w; this.service = r; } };
    for (const r of this.near) test(r.who, r, r.post ? 3.2 : 2.6);
    for (const l of [this.parties, this.rounds]) for (const p of l) for (const m of p.members) if (Math.abs(m.x - this.eye.x) < 3) test(m, null, 2.8);
    if (this.staff) for (const t of this.staff.trips) if (t.state !== 'away' && t.cart.car.speed < 0.6) test(t.driver, null, 3.2);
    if (this.focus) at.copy((this.focus as Person).face); else at.set(0, -1e4, 0);
  }

  /** Looks up when the player comes close, for a while. */
  private notice(w: Person, dt: number, reach = 4.2) {
    const dx = this.eye.x - w.face.x, dz = this.eye.z - w.face.z, d2 = dx * dx + dz * dz;
    if (w.talking > 0) { w.gaze = this.eye; return; }
    const front = Math.abs(wrap(Math.atan2(dx, dz) - w.angle)) < 1.75; if (d2 > reach * reach || !front) { w.looked = Math.max(0, w.looked - dt); if (w.gaze === this.eye) w.gaze = null; return; }
    w.looked += dt; w.gaze = w.looked < 4 || w.looked > 13 ? this.eye : null; if (w.looked > 15) w.looked = 0;
  }
  private converse(w: Person, dt: number, standing: boolean) {
    if (w.talking <= 0) return false; w.talking -= dt; if (!standing) return true;
    w.turn(Math.atan2(this.eye.x - w.position.x, this.eye.z - w.position.z), dt, 3); w.action = w.talking > 2.9 ? 'wave' : 'talk'; return true;
  }

  // ---------------------------------------------------------------- every frame
  update(dt: number) {
    const start = performance.now(), { game } = this, { camera, walker } = game.ctx, driving = game.vehicle !== null, feet = game.controller.feet ?? walker.feet; if (dt <= 0) return; if (this.gone) { this.crowd.update(dt); return; }
    this.eye.copy(game.controller.eye); this.frame++; this.clock += dt;
    // the view as it was drawn last, a little wider
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (this.last.distanceTo(this.eye) > 25) this.fresh = true; const me = this.player; me.vx = (feet.x - me.x) / dt; me.vz = (feet.z - me.z) / dt; if (me.vx * me.vx + me.vz * me.vz > 100) me.vx = me.vz = 0; me.x = feet.x; me.z = feet.z; this.last.copy(this.eye);
    me.r = this.reserved?.kind === 'lounger' ? .82 : this.reserved ? .42 : .28;
    this.around.player = (driving && !this.reserved) || walker.mode === 'fly' ? null : me;
    if (this.staff) { this.staff.update(dt); for (const t of this.staff.trips) if (t.state === 'away') this.vanish(t.driver); else this.appear(t.driver); }
    for (const f of this.movers) f();
    if (this.fresh || (this.slow += dt) > 0.25) { this.slow = 0; if (this.fresh) for (const p of this.parties.splice(0)) for (const m of p.members) this.vanish(m); this.gather(); this.manage(); this.gather(); this.fresh = false; }

    for (let i = 0; i < this.residents.length; i++) { const r = this.residents[i]; if ((i + this.frame) % 16 === 0 && r.who.figure) this.routine(r); }
    for (const r of this.near) { if (!r.who.figure) continue; if (r.serving) { r.who.show(); continue; } const { who } = r; this.notice(who, dt, r.seat?.kind === 'lounger' ? 2.8 : 4.2); if (r.busy > 0) r.busy -= dt; if (!this.converse(who, dt, !!r.post)) { if (r.post) { who.turn(r.base, dt, 2.4); if (who.action === 'wave' || (who.action === 'talk' && r.busy <= 0)) who.action = r.post.actions[r.act]; } } who.show(); }
    for (const o of this.orders) { o.left -= dt; if (o.left <= 0) { if (!game.give(o.what)) { game.hands.items?.take(o.what, this.p.copy(o.who.face).lerp(this.eye, 0.42).setY(Math.min(o.who.face.y, this.eye.y) - 0.42).clone()); game.say(quote(o.who.name, o.say), 4); } o.who.talking = 2.4; } } if (this.orders.length && this.orders[0].left <= 0) this.orders.shift();
    this.walk(this.parties, dt, false); this.walk(this.rounds, dt, true);
    if (this.staff) for (const t of this.staff.trips) if (t.driver.figure) { this.notice(t.driver, dt, 6); if (t.driver.talking > 0) t.driver.talking -= dt; t.driver.show(); }
    for (let i = 0; i < this.bodies.length; i++) { const r = this.rects[i]; r.x = this.bodies[i].x; r.z = this.bodies[i].z; }
    if (!driving) { if (walker.mode === 'walk') this.brush(dt); this.address(); } else if (this.reserved) this.address(); else this.focus = null;
    const mid = performance.now(); this.crowd.update(dt); const end = performance.now(); this.cost.life += (mid - start - this.cost.life) * 0.02; this.cost.crowd += (end - mid - this.cost.crowd) * 0.02; this.cost.worst = Math.max(this.cost.worst * 0.999, mid - start);
  }

  /** Everybody on foot near the player, for those who avoid each other and for the buggies. */
  private gather() {
    this.bodies.length = 0; const { people } = this.fleet ?? { people: [] as Rect[] };
    for (const p of this.parties) for (const m of p.members) this.bodies.push(m); for (const p of this.rounds) for (const m of p.members) if (m.figure) this.bodies.push(m);
    while (this.rects.length < this.bodies.length) this.rects.push({ x: 0, z: 0, angle: 0, w: 0.36, d: 0.36 }); people.length = 0; for (let i = 0; i < this.bodies.length; i++) { const r = this.rects[i]; r.x = this.bodies[i].x; r.z = this.bodies[i].z; people.push(r); }
  }

  private walk(list: Party[], dt: number, round: boolean) {
    for (let i = 0; i < list.length; i++) {
      const p = list[i], lead = p.members[0]; if (round && !lead.figure) continue;
      // whoever is far away moves in fewer, longer steps
      const d = Math.max(Math.abs(lead.x - this.eye.x), Math.abs(lead.z - this.eye.z)), every = d < 45 ? 1 : d < 90 ? 2 : 4; p.debt += dt; if ((i + this.frame) % every) continue; const step = Math.min(0.12, p.debt); p.debt = 0;
      p.update(step, this.around, true);
      for (const m of p.members) { if (d < 12) { this.notice(m, step); this.converse(m, step, true); } else { m.gaze = null; m.talking = 0; } m.show(); }
      if (round || this.plans >= this.frame) continue;
      if (p.pressed > 2 && this.frame % 3 === 0) { this.plans = this.frame; p.pressed = 1.2; if (this.refuge(p) || this.onward(p)) continue; }
      const lost = this.frame % 30 === 0 && p.split(); if (lost) { this.parties.push(lost); continue; }
      if (p.done || p.stuck > (p.jam ? 2 : 7)) { this.plans = this.frame; if (!this.onward(p)) { p.pause({ action: 'stand', seconds: 2, angle: lead.angle, o: lead.o }); p.stuck = 0; } }
      else if (p.state === 'walk' && (p.next -= step) < 0) { p.next = 25 + this.random() * 50; this.halt(p); }
    }
  }
  private plans = 0;

  /** A short stop on the way: to look at the sea, or to talk. */
  private halt(p: Party) {
    const t = p.route!, lead = p.members[0]; if (lead.s > t.length - 12 || lead.s < 4) return; let k = 0; while (k < t.n - 1 && t.at[k + 1] <= lead.s) k++; if (t.r[k] < 0.7 || Math.min(...t.r.subarray(k, Math.min(t.n, k + 3))) < 0.7) return;
    const { field } = this.game.ctx.world, e = 4, x = lead.x, z = lead.z, shore = field.shoreAt(x, z), pier = shore < -2, angle = pier ? Math.atan2(-t.lx[k], -t.lz[k]) : shore < 22 ? Math.atan2(field.shoreAt(x - e, z) - field.shoreAt(x + e, z), field.shoreAt(x, z - e) - field.shoreAt(x, z + e)) : lead.angle + 0.8;
    p.pause({ action: p.members.length > 1 ? 'talk' : 'stand', seconds: 4 + this.random() * 8, angle, o: -Math.min(t.r[k], 1.35) });
  }

  /** What somebody at a post or on a seat does next. */
  private routine(r: Resident) {
    const { who } = r; if (r.serving || this.clock < r.next || who.talking > 0 || r.busy > 0) return;
    if (r.post) { r.act = (r.act + 1) % r.post.actions.length; who.action = r.post.actions[r.act]; r.next = this.clock + 6 + this.random() * 14; if (who.gaze !== this.eye) who.gaze = null; }
    else if (r.seat!.kind === 'lounger') { if (this.random() < 0.3) who.action = who.action === 'lie' ? 'read' : 'lie'; r.next = this.clock + 40 + this.random() * 60; }
    else {
      const chat = r.partner && this.random() < 0.55; if (who.gaze !== this.eye) who.gaze = chat ? r.partner!.face : null; const eats: Action = r.seat!.kind === 'table' && (!chat || this.random() < 0.4) ? 'eat' : 'sit'; who.action = eats; r.next = this.clock + 5 + this.random() * 11;
    }
    who.show();
  }

  /** The player cannot walk through people: he is eased aside, never onto worse ground. */
  private brush(dt: number) {
    const { feet, eye } = this.game.ctx.walker, { physics } = this.game.ctx.world;
    for (let i = 0; i < this.bodies.length + this.near.length; i++) {
      const r = i < this.bodies.length ? null : this.near[i - this.bodies.length]; if (r && !r.post) continue; const b = r ? r.who.position : this.bodies[i], dx = feet.x - b.x, dz = feet.z - b.z; if (Math.abs(dx) > 0.5 || Math.abs(dz) > 0.5) continue; const d = Math.hypot(dx, dz); if (d >= 0.48 || d < 1e-3) continue;
      const m = Math.min(0.48 - d, 3 * dt), x = feet.x + (dx / d) * m, z = feet.z + (dz / d) * m; if (Math.abs(physics.floor(x, z, feet.y + 0.4) - feet.y) > 0.3) continue; feet.x = x; feet.z = z; eye.x += (dx / d) * m; eye.z += (dz / d) * m;
    }
  }
}
