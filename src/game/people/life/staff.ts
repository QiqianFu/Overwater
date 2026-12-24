import * as THREE from 'three/webgpu';
import { Autopilot } from '../../buggy/autopilot';
import type { Leg, Route as Road } from '../../buggy/network';
import type { Buggies, Cart } from '../../buggy/system';
import { Person } from './person';

/** Middle of the driver's seat on the cushion. */
const SEAT = new THREE.Vector3(-0.272, 0.76, 0.36);
type State = 'away' | 'drive' | 'aside' | 'rest';
interface Trip { cart: Cart; driver: Person; state: State; /** Seconds in this state, and until it ends. */ since: number; until: number; /** 0 on the way, 1 pulls over at the end of it, 2 no room there: only a short halt. */ end: 0 | 1 | 2; /** Seconds that a guest's buggy has been held up here; seconds in which this one only gets out of its way. */ held: number; flee: number; /** The last short move aside: which way, and from where. */ gear: number; tries: number; x: number; z: number }

/** Staff who drive about the island on errands. They have buggies of their own and give way to everybody. */
export class Staff {
  readonly trips: Trip[] = []; private clock = 0; private p = new THREE.Vector3(); private turn = 0;
  constructor(private fleet: Buggies, drivers: Person[], private random: () => number, private seen: (p: THREE.Vector3) => boolean, private player: () => THREE.Vector3, private floor: (x: number, z: number) => number) {
    for (const driver of drivers) this.trips.push({ cart: fleet.hire(), driver, state: 'away', since: 0, until: 1 + random() * 8, end: 0, held: 0, flee: 0, gear: 0, tries: 0, x: 0, z: 0 });
  }
  private set(t: Trip, s: State, until = Infinity) { t.state = s; t.since = 0; t.until = until; }
  private away(t: Trip) { t.cart.car.leaves = null; t.flee = 0; this.fleet.withdraw(t.cart); this.set(t, 'away', 12 + this.random() * 25); }
  private visible(t: Trip) { return this.seen(this.p.copy(t.driver.face)) || this.seen(this.p.copy(t.cart.car.bodyAt).setY(t.cart.car.bodyAt.y + 1.2)); }

  /** Everybody else on the roads whom the staff must not hinder: the player, and buggies on their way to or from him. */
  private guest(c: Cart) { return c.role === 'player' || c.role === 'ride' || c.role === 'coming' || c.role === 'waiting' || c.role === 'leaving'; }

  /** Set while nobody shall be under way; clear() takes those off the road who are. */
  idle = false;
  clear() { for (const t of this.trips) if (t.state !== 'away') this.away(t); }

  update(dt: number) {
    if (this.idle) return;
    this.clock += dt; const think = this.clock > 0.2; if (think) this.clock = 0;
    if (think) this.turn = (this.turn + 1) % this.trips.length;
    for (let i = 0; i < this.trips.length; i++) {
      const t = this.trips[i]; t.since += dt;
      if (t.state === 'away') { if (think && i === this.turn && t.since > t.until) this.begin(t); continue; }
      this.sit(t);
      if (think) this.judge(t);
    }
  }

  private sit({ cart: { car }, driver }: Trip) { car.toWorld(SEAT, driver.position); driver.angle = car.yaw; driver.speed = 0; driver.action = 'drive'; driver.face.copy(driver.position); driver.face.y += 0.78; }

  /** Starts at a place that the player cannot see. */
  private begin(t: Trip) {
    const { fleet, random } = this, { roads } = fleet, at = this.player(), edge = Math.floor(random() * roads.edges.length), e = roads.edges[edge]; if (e.length < 8) return;
    const spot = { edge, s: 3 + random() * (e.length - 6) }, q = roads.point(spot), d = Math.hypot(q.x - at.x, q.z - at.z); if (d < 45 || d > 170) return;
    if (this.seen(this.p.set(q.x, this.floor(q.x, q.z) + 1.2, q.z)) || fleet.carts.some((c) => Math.hypot(c.car.position.x - q.x, c.car.position.z - q.z) < 14) || fleet.people.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 6)) return;
    const busy = fleet.carts.some((c) => this.guest(c)); if (busy && e.wood) return;
    const facing = random() < 0.5 ? 1 : -1, yaw = Math.atan2(q.dx * facing, q.dz * facing);
    if (busy) { // it stands on an errand beside the road, well out of the way, and drives on when he has passed
      const side = this.random() < 0.5 ? 2.2 : -2.2, x = q.x + q.dz * side, z = q.z - q.dx * side; for (const k of [-1.9, 0, 1.9]) if (!fleet.free(x + q.dx * k, z + q.dz * k, yaw) || roads.nearest(x + q.dx * k, z + q.dz * k).distance < 2.05) return;
      t.cart.car.place(x, 0, z, yaw); this.sit(t); if (this.visible(t)) { fleet.withdraw(t.cart); return; } fleet.dispatchStaff(t.cart, x, z, yaw); t.end = 0; this.set(t, 'aside'); this.sit(t); return;
    }
    if (!fleet.free(q.x, q.z, yaw)) return;
    t.cart.car.place(q.x, 0, q.z, yaw); this.sit(t); const road = this.visible(t) ? null : this.errand(t); if (!road) { fleet.withdraw(t.cart); return; }
    fleet.dispatchStaff(t.cart, q.x, q.z, yaw); t.cart.pilot = new Autopilot(road); this.set(t, 'drive'); this.sit(t);
  }

  /** A way to some place on the island, preferably past the player, that does not meet another buggy of the staff head on. */
  private errand(t: Trip): Road | null {
    const { fleet, random } = this, { roads, stops } = fleet, at = this.player(), { car } = t.cart; let best: Road | null = null, score = Infinity;
    for (let n = 0; n < 3; n++) {
      const i = Math.floor(random() * roads.edges.length), to = random() < 0.6 ? stops[Math.floor(random() * stops.length)].spot : { edge: i, s: roads.edges[i].length * (0.2 + 0.6 * random()) }; const q = roads.point(to);
      if (Math.hypot(q.x - car.position.x, q.z - car.position.z) < 50) continue;
      const r = fleet.plan(t.cart, to); if (!r || r.length > 700 || back(r.legs) > 14 || (r.legs.some((l) => l.points.some((p) => p.wood)) && fleet.carts.some((c) => this.guest(c))) || this.meets(t, r)) continue;
      let near = Infinity; for (const l of r.legs) for (let k = 0; k < l.points.length; k += 12) near = Math.min(near, Math.hypot(l.points[k].x - at.x, l.points[k].z - at.z));
      const s = near + r.length * 0.05 + back(r.legs) * 3; if (s < score) { score = s; best = r; }
    }
    return best;
  }
  private meets(t: Trip, r: Road) {
    for (const o of this.trips) { const other = o !== t && o.cart.pilot?.route; if (!other) continue;
      for (const l of r.legs) for (let k = 0; k < l.points.length - 3; k += 10) for (const m of other.legs) for (let j = 0; j < m.points.length - 3; j += 10) {
        const p = l.points[k], q = m.points[j]; if (Math.hypot(p.x - q.x, p.z - q.z) < 3.5 && (l.points[k + 3].x - p.x) * (m.points[j + 3].x - q.x) + (l.points[k + 3].z - p.z) * (m.points[j + 3].z - q.z) < 0) return true;
      } }
    return false;
  }

  /** Is that buggy coming this way, or does this one run into it? */
  private conflict(t: Trip, o: Cart) {
    const a = t.cart.car, b = o.car, dx = b.position.x - a.position.x, dz = b.position.z - a.position.z, d = Math.hypot(dx, dz); if (d > 62) return false; if (d < 7) return true;
    const on = (pilot: Autopilot | null, x: number, z: number, reach: number) => { if (!pilot) return false; for (const l of pilot.route.legs) for (let k = 0; k < l.points.length; k += 4) { const p = l.points[k]; if (Math.hypot(p.x - x, p.z - z) < reach) return true; } return false; };
    if (o.role === 'player') { const way = b.speed < -0.2 ? -1 : 1, s = Math.sin(b.yaw) * way, c = Math.cos(b.yaw) * way, ahead = -dx * s - dz * c, side = Math.abs(-dx * c + dz * s); return (ahead > -4 && side < 4 + ahead * 0.45) || on(t.cart.pilot, b.position.x, b.position.z, 2.6); }
    return on(o.pilot, a.position.x, a.position.z, 2.4) || (t.state === 'drive' && on(t.cart.pilot, b.position.x, b.position.z, 2.2));
  }

  /** Five times a second: yield, wait, go on or disappear. */
  private judge(t: Trip) {
    const { fleet } = this, { cart } = t, { car } = cart, pilot = cart.pilot, away = car.position.distanceTo(this.player());
    let yielding = false, stopped: Cart | null = null, other: Cart | null = null, facing = false, front = false;
    for (const o of fleet.carts) if (o !== cart && this.guest(o)) { if (this.conflict(t, o)) { yielding = true; other = o; const dx = o.car.position.x - car.position.x, dz = o.car.position.z - car.position.z, way = car.speed < -0.2 ? -1 : 1; if ((dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw)) * way > 0) { front = true; if (Math.hypot(dx, dz) < 14) facing = true; } } if (Math.abs(o.car.speed) < 0.5 && o.role !== 'waiting' && o.car.position.distanceTo(car.position) < 10) stopped = o; }
    t.held = stopped && car.speed < 0.3 ? t.held + 0.2 : 0; t.flee = Math.max(0, t.flee - 0.2);
    // a buggy under way for the player finds the roads free: those that he cannot see leave them, others wait beside them
    const busy = fleet.carts.some((o) => this.guest(o)), onJetty = car.footing === 'wood';
    // whoever is in the way, or lost, and out of sight is simply somewhere else
    const lost = pilot && (pilot.failed || pilot.waiting > 9);
    if ((yielding || lost || away > 175 || (busy && t.state !== 'aside')) && away > 14 && !this.visible(t)) { this.away(t); return; }
    if (away > 230) { this.away(t); return; }
    if (car.leaves && !fleet.carts.some((o) => o.car.rect === car.leaves && o.car.position.distanceTo(car.position) < 5)) car.leaves = null;
    // on its way out of a jam nothing else counts until there is some room again
    if (t.flee > 0 && pilot && !pilot.arrived && !pilot.failed && t.held < 2 && fleet.carts.some((o) => this.guest(o) && o.car.position.distanceTo(car.position) < 9)) return;
    if (stopped && t.held > 0.7 && !onJetty && t.x < 9e4 && this.shift(t, stopped)) return; if (stopped && t.held > (t.x > 9e4 ? 0.3 : 2) && this.escape(t, stopped)) return;
    if (t.state === 'drive') {
      if (busy && !onJetty && pilot && !pilot.arrived && this.ahead(t)) { this.go(t); if (t.cart.pilot === pilot && !this.pull(t)) pilot.halt = true; if (t.cart.pilot === pilot || pilot.halt) this.set(t, 'aside'); return; }
      if (yielding) { if (this.pull(t, true)) this.set(t, 'aside'); else if (other && t.flee <= 0 && (onJetty || front) && this.escape(t, other)) return; else if (this.pull(t)) this.set(t, 'aside'); else if (pilot && facing && t.flee <= 0) { pilot.halt = true; this.set(t, 'aside'); } else if (pilot?.arrived) this.set(t, 'aside'); }
      else if (pilot?.arrived) { cart.pilot = null; this.set(t, 'rest', 5 + this.random() * 9); }
      else if (pilot && pilot.left < 16 && !t.end) { t.end = 1; if (!this.pull(t)) t.end = 2; }
    } else if (t.state === 'aside') {
      if (yielding) { t.since = Math.min(t.since, 1); return; }
      if (t.since > 3 && car.speed < 0.1) this.go(t);
    } else if (t.state === 'rest' && t.since > (t.end === 2 ? 1.5 : t.until)) this.go(t);
  }
  /** Both stand and wait for each other: this one leaves, backwards if it must. */
  private escape(t: Trip, from: Cart) {
    const { fleet, random } = this, { roads } = fleet, a = t.cart.car.position, b = from.car.position, now = Math.hypot(a.x - b.x, a.z - b.z);
    if (t.cart.car.footing !== 'wood' && now < 9 && t.x < 9e4 && this.shift(t, from)) return true;
    const { spot, facing } = fleet.spotOf(t.cart); let best: Road | null = null, score = now + 2;
    for (let n = 0; n < 8; n++) {
      const edge = Math.floor(random() * roads.edges.length), to = { edge, s: roads.edges[edge].length * (0.15 + 0.7 * random()) };
      // half of the tries go back the way it came: the road that a car facing the other way would take, driven in reverse
      const r = roads.route(spot, (n % 2 ? facing : -facing) as 1 | -1, to), first = r?.legs[0]; if (!r || !first || first.reverse || first.points.length < 24) continue;
      const p = first.points, k = p[20], m = p[6], d = Math.hypot(k.x - b.x, k.z - b.z) - (n % 2 ? 0 : 1.5); if (Math.hypot(m.x - b.x, m.z - b.z) < now - 0.3 || d < score) continue;
      score = d; best = n % 2 ? r : { legs: [{ reverse: true, points: middle(p.slice(0, 90)) }], length: Math.min(45, p.length / 2) };
    }
    if (best) { t.cart.pilot = new Autopilot(best); t.cart.pilot.bold = true; this.set(t, 'drive'); t.end = 0; t.held = 0; t.flee = 5; t.x = 0; t.cart.car.leaves = from.car.rect; return true; }
    return false;
  }
  /** A short move in a bow or straight, forwards or backwards, to a spot beside the way that the other one faces. */
  private shift(t: Trip, from: Cart) {
    const { fleet } = this, { car } = t.cart, g = from.car, gs = Math.sin(g.yaw), gc = Math.cos(g.yaw), clear = (x: number, z: number) => { const dx = x - g.position.x, dz = z - g.position.z; return Math.min(2.6, Math.abs(dx * gc - dz * gs)) + (dx * gs + dz * gc < -3 ? 2.6 : 0); };
    const here = clear(car.position.x, car.position.z); let best: { points: Leg['points']; reverse: boolean } | null = null, score = here + 0.45;
    const same = Math.hypot(car.position.x - t.x, car.position.z - t.z) < 0.35, failed = same ? t.gear : 0; t.tries = same ? t.tries + 1 : 0; if (t.tries > 2) { t.tries = 0; t.x = 1e5; return false; } // it is wedged in: only a longer way out helps
    for (const gear of [1, -1]) for (const bend of gear === failed ? [] : [0, 0.17, -0.17, 0.09, -0.09]) {
      const points: Leg['points'] = []; let { x, z } = car.position, yaw = car.yaw;
      for (let k = 0; k <= 16; k++) {
        points.push({ x, z, width: 3, wood: false }); yaw += bend * 0.5 * gear; x += Math.sin(yaw) * 0.5 * gear; z += Math.cos(yaw) * 0.5 * gear;
        if (k % 2 === 0 && (!fleet.free(x, z, yaw) || fleet.carts.some((c) => c !== t.cart && Math.hypot(c.car.position.x - x, c.car.position.z - z) < Math.min(2.6, k < 5 ? Math.hypot(c.car.position.x - car.position.x, c.car.position.z - car.position.z) - 0.05 : 9)))) break;
        if (k < 5) continue; const v = clear(x, z) - k * 0.05; if (v > score) { score = v; best = { points: [...points, { x, z, width: 3, wood: false }], reverse: gear < 0 }; }
      }
    }
    if (!best) return false;
    t.cart.pilot = new Autopilot({ legs: [best], length: best.points.length / 2 }); t.cart.pilot.bold = true; t.gear = best.reverse ? -1 : 1; t.x = car.position.x; t.z = car.position.z; this.set(t, 'aside'); t.held = 0; car.leaves = g.rect; return true;
  }
  private go(t: Trip) { const r = this.errand(t); t.end = 0; if (r) { t.cart.pilot = new Autopilot(r); this.set(t, 'drive'); } else t.since -= 2; }

  /** Does the way lead onto a jetty within the next 25 metres? */
  private ahead(t: Trip) {
    const { car, pilot } = t.cart; let near = Infinity, at = -1, k = 0; if (!pilot) return false;
    for (const l of pilot.route.legs) for (const p of l.points) { const d = Math.hypot(p.x - car.position.x, p.z - car.position.z); if (d < near) { near = d; at = k; } k++; }
    k = 0; for (const l of pilot.route.legs) for (const p of l.points) { if (k >= at && k < at + 50 && p.wood) return true; k++; } return false;
  }

  /** Leads the way to the side of the road, where there is room, and ends it there, if possible with a few metres to straighten up. */
  private pull(t: Trip, strict = false) {
    const pilot = t.cart.pilot, { car } = t.cart; if (!pilot) return false;
    const all = pilot.route.legs, leg = all.find((l) => l.points.some((p) => Math.hypot(p.x - car.position.x, p.z - car.position.z) < 1.6)); if (!leg) return false; const ramp = leg.reverse ? 14 : 8;
    const p = leg.points; let i = 0, near = Infinity; p.forEach((q, k) => { const d = Math.hypot(q.x - car.position.x, q.z - car.position.z); if (d < near) { near = d; i = k; } });
    const first = i + Math.ceil(car.speed * car.speed) + ramp + 1;
    // on a jetty not in the mouth of a fork, where the other one has to turn
    const { nodes } = this.fleet.roads, fork = (k: number) => { const q = p[Math.min(p.length - 1, k)]; let d = Infinity; for (const n of nodes) if (n.edges.length > 2) d = Math.min(d, Math.hypot(n.x - q.x, n.z - q.z)); return d; };
    let tail = 9; if (p[first]?.wood) for (const [room, more] of [[8, 9], [8, 4], [5, 4]]) if (fork(first + more) >= room) { tail = more; break; }
    if (p[first]?.wood && !leg.reverse && fork(first + 4) < 5) return false;
    for (const room of strict ? [7] : [7, 0]) for (let m = first; m < Math.min(p.length - 2, first + 44); m += 3) for (const o of p[m].wood || fork(m + 3) >= room ? p[m].wood ? [leg.reverse ? 1.04 : -0.62] /* its own right-hand edge, also when it backs up */ : [-2.3, 2.3, -2, 2, -1.75, 1.75] : []) {
      const at = (k: number, w: number) => { const a = p[Math.max(0, k - 2)], b = p[Math.min(p.length - 1, k + 2)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { ...p[k], x: p[k].x + ((b.z - a.z) / L) * o * w, z: p[k].z - ((b.x - a.x) / L) * o * w, yaw: Math.atan2(b.x - a.x, b.z - a.z) }; };
      const e0 = at(m - 3, 0.75), e1 = at(m, 1), e2 = at(Math.min(p.length - 1, m + 3), 1), e3 = at(Math.min(p.length - 1, m + 7), 1), straight = p[m].wood || this.fleet.free(e3.x, e3.z, e3.yaw); if (!p[m].wood && !(this.fleet.free(e0.x, e0.z, e0.yaw) && this.fleet.free(e1.x, e1.z, e1.yaw) && this.fleet.free(e2.x, e2.z, e2.yaw))) continue;
      const points = Array.from({ length: m + (p[m].wood ? tail : straight ? 8 : 4) - i }, (_, k) => { const u = Math.max(0, Math.min(1, (i + k - (m - ramp - 1)) / ramp)); return at(Math.min(p.length - 1, i + k), u * u * (3 - 2 * u)); });
      const legs: Leg[] = [{ reverse: leg.reverse, points }]; t.cart.pilot = new Autopilot({ legs, length: points.length / 2 }); t.cart.pilot.bold = t.flee > 0 || this.fleet.carts.some((o) => this.guest(o) && o.car.position.distanceTo(car.position) < 9); return true;
    }
    return false;
  }
}
const back = (legs: Leg[]) => legs.reduce((n, l) => n + (l.reverse ? l.points.length / 2 : 0), 0);
/** Takes the points of the right-hand lane of a jetty back to its middle. */
const middle = (p: Leg['points']) => p.map((q, i) => { if (q.width < 3.2) return q; const a = p[Math.max(0, i - 2)], b = p[Math.min(p.length - 1, i + 2)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, o = Math.min(0.42, q.width / 2 - 1.35); return { ...q, x: q.x + ((b.z - a.z) / L) * o, z: q.z - ((b.x - a.x) / L) * o }; });
