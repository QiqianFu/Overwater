import * as THREE from 'three/webgpu';
import { rng } from '../../../spike/geometry';
import type { Route } from '../../people/life/net';
import type { Action } from '../../people/types';
import { RULES, type Guard, type GuardState } from '../types';
import { barred, closed } from '../zone';
import { BINS, Fan, RANGE, STEP, WINDOW } from './fan';
import type { Post, Spot, Terrain, Trunk } from './terrain';

// Who the guards are and what they do: beats, looking, calling, chasing, giving up. Nothing here draws; the same code runs
// in the game, in the tests and in the simulations that count how much of the island is searched (sim.ts).

/** How many search the island. Measured with the simulation in sim.ts. */
export const GUARDS = 19;
/** Metres around the player in which nobody stands when a raid begins: 20 seconds of walking and the length of a light, and some. */
const CLEAR = 46;
/** What the guards need to know of the player: where his feet are (a swimmer: the surface over him), and whether they can get at him. `away`: not on the island at all. */
export interface Quarry { x: number; y: number; z: number; mode: 'walk' | 'swim' | 'away' }
export interface Events { seen(guard: Guard): void; lost(): void; caught(guard: Guard): void }

export const TUNE = {
  /** Seconds between seeing and running: he points and shouts. Those who are called need a moment longer, by chance. */
  shout: 0.7, answer: [0.5, 1.1],
  /** Seconds they stand at the water, or below a place they cannot climb to, before they give up. */
  shore: 7,
  /** Seconds of looking around after they have lost him, and radians per second of a torch that searches. */
  look: 4.5, sweep: 0.95,
  /** Chance to stop and look around at a post that is no dead end, and seconds of standing there besides the turning. */
  stop: 0.72, stand: [0.8, 2.6],
  /** Posts within this many metres of another guard, or of where one is going, are left to him. */
  apart: 42,
  /** Seconds for which nobody walks to the door behind which the player has vanished, and how far they keep off. */
  shy: 90, door: 26,
  /** Metres around that door that are empty when he comes out again. */
  doorstep: 20,
  /** After a shot: metres per second on the way there, how close to the place each of them goes, and seconds after which they give it up. */
  hurry: 1.8, ring: 3.5, patience: 30,
  /** Metres from the player at which a chaser stops, to close the cuffs: he bends forward by half a metre, and his head must not fill the picture. */
  close: 1.08,
};

/** Where the lens of the torch is, in metres ahead of the guard and to his right, as the figures hold it. */
export const LENS = { ahead: 0.33, right: 0.19, high: 1.19 };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Man implements Guard {
  state: GuardState = 'patrol'; readonly position = new THREE.Vector3(); angle = 0; hurt = 0;
  readonly fan = new Fan(); trunks: Trunk[] = []; private tx = 1e9; private tz = 1e9;
  /** For the figure. */
  action: Action = 'patrol'; speed = 0; readonly gaze = new THREE.Vector3(); female = false; seed = 0;
  /** Colour of his light: 0 searching, 1 has noticed something, 2 after the player. It changes at once; the picture fades. */
  alarm = 0;
  home: Post | null = null; beat: Post[] = []; radius = 100;
  /** One who walks his round: the posts of a lane behind the villas in their order, up and down, like a clock. */
  ring: Post[] | null = null; ri = 0; rd = 1;
  /** Where on the net he is or was last, the way he walks now, metres along it and to the left of it, and the ways after it. */
  at: Spot | null = null; route: Route | null = null; s = 0; o = 0; k = 0; legs: Route[] = []; goal: Post | null = null; off: Route | null = null; halt = -1; ex = 0; ez = 0;
  /** Standing: seconds left, and the directions to turn to first. */
  wait = 0; turns: number[] = []; rate = TUNE.sweep;
  /** Off the net: points to walk to, as x and z. */
  loose = false; way: number[] = []; wi = 0; entry: Spot | null = null; door: { x: number; y: number; z: number } | null = null;
  seeing = 0;
  /** A noise he goes to look at: the place he walks to, and seconds until he gives it up. */
  heard: { x: number; y: number; z: number; mode: 'walk'; left: number } | null = null;
  react = 0; cuffing = 0; think = 0; blocked = 0; direct = false; side = 1; slot = 0; flinch = 0; still = false; px = 0; pz = 0; clock = 0; last: Spot | null = null;
  constructor(readonly id: number) {}
  get chasing() { return this.state === 'chase' || this.state === 'cuff'; }
  turn(to: number, dt: number, rate: number) { const d = wrap(to - this.angle), m = rate * dt; if (Math.abs(d) <= m) { this.angle = wrap(to); return true; } this.angle = wrap(this.angle + Math.sign(d) * m); return false; }
  /** The trunks around him, looked up again after every two metres. */
  around(t: Terrain) { const p = this.position; if (Math.hypot(p.x - this.tx, p.z - this.tz) > 2) { this.tx = p.x; this.tz = p.z; t.trunksNear(p.x, p.z, this.trunks); } return this.trunks; }
}

export class Squad {
  readonly men: Man[] = []; chasing = 0; running = false; over = false; time = 0; frame = 0;
  /** The player passes for one of the staff: nobody who is not chasing already takes notice of him. */
  disguised = false;
  /** What went wrong or was close to it, for the tests. */
  readonly info = { seen: 0, calls: 0, lost: 0, caught: 0, heard: 0, stuck: 0, snaps: 0, plans: 0, rays: 0 };
  /** When each post was last looked at by somebody. */
  readonly looked: Float32Array;
  private planned = -1; private random = rng(1); private far = 0; private shore = 0; private mark = 0; private hide: { x: number; z: number } | null = null; private shy: { x: number; z: number; until: number } | null = null;
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private posts = new Map<number, Post[]>();

  constructor(readonly terrain: Terrain, readonly on: Events, readonly count = GUARDS) {
    this.looked = new Float32Array(terrain.posts.length);
    for (const p of terrain.posts) { const c = Math.floor(p.x / 16) * 4096 + Math.floor(p.z / 16), l = this.posts.get(c); if (l) l.push(p); else this.posts.set(c, [p]); }
  }

  // ---------------------------------------------------------------- a new raid
  start(seed: number, q: Quarry) {
    const { terrain, men } = this, random = (this.random = rng(seed || 1)), posts = terrain.posts, on = posts.filter((p) => p.kind !== 'garden' && !p.round);
    men.length = 0; this.chasing = 0; this.over = false; this.disguised = false; this.time = 0; this.far = this.shore = 0; this.hide = this.shy = null; this.running = true;
    for (let i = 0; i < posts.length; i++) this.looked[i] = -random() * 240;
    // homes as far from each other as they can be, from a first one drawn by lot: every raid has other beats
    // the lanes behind the villas have a man each who walks up and down (the rhythm); the others roam (the surprise)
    const rings = terrain.rounds.slice(0, Math.floor(this.count / 3)), roam = this.count - rings.length;
    const homes: Post[] = [on[Math.floor(random() * on.length)]], near = on.map((p) => Math.hypot(p.x - homes[0].x, p.z - homes[0].z));
    while (homes.length < Math.min(roam, on.length)) {
      let best = 0, score = -1; for (let i = 0; i < on.length; i++) { const s = near[i] * (0.85 + 0.3 * random()); if (s > score) { score = s; best = i; } }
      const h = on[best]; homes.push(h); for (let i = 0; i < on.length; i++) near[i] = Math.min(near[i], Math.hypot(on[i].x - h.x, on[i].z - h.z));
    }
    homes.forEach((home, i) => {
      const g = new Man(i); g.home = home; g.female = random() < 0.25; g.seed = Math.floor(random() * 1e9); g.side = random() < 0.5 ? 1 : -1;
      let next = Infinity; for (const o of homes) if (o !== home) next = Math.min(next, Math.hypot(o.x - home.x, o.z - home.z));
      g.radius = Math.max(70, Math.min(150, next * 1.25)); g.beat = posts.filter((p) => !p.round && p.part === home.part && Math.hypot(p.x - home.x, p.z - home.z) < g.radius); men.push(g);
    });
    rings.forEach((ring) => { const g = new Man(men.length); g.ring = g.beat = ring; g.ri = Math.floor(random() * ring.length); g.rd = random() < 0.5 ? 1 : -1; g.home = ring[g.ri]; g.female = random() < 0.25; g.seed = Math.floor(random() * 1e9); g.side = random() < 0.5 ? 1 : -1; g.radius = 150; men.push(g); });
    // a post that lies in nobody's beat goes to whoever is nearest
    for (const p of posts) if (!p.round && !men.some((g) => !g.ring && g.beat.includes(p))) { let best: Man | null = null, d = Infinity; for (const g of men) { if (g.ring) continue; const q = Math.hypot(p.x - g.home!.x, p.z - g.home!.z); if (g.home!.part === p.part && q < d) { d = q; best = g; } } best?.beat.push(p); }
    for (const g of men) {
      // not near the player (who may stand still for the first twenty seconds: nobody can reach him by then), and not on top of a colleague
      const free = g.beat.filter((p) => p.kind !== 'garden' && Math.hypot(p.x - q.x, p.z - q.z) > CLEAR), spread = free.filter((p) => !men.some((o) => o.at && Math.hypot(o.position.x - p.x, o.position.z - p.z) < 25)), from = spread.length ? spread : free.length ? free : on.filter((p) => Math.hypot(p.x - q.x, p.z - q.z) > CLEAR);
      const p = from[Math.floor(random() * from.length)] ?? on[0]; if (g.ring) g.ri = Math.max(0, g.ring.indexOf(p)); g.at = { edge: p.edge, k: p.k, x: p.x, y: p.y, z: p.z }; g.position.set(p.x, p.y, p.z); g.angle = random() * 6.283 - 3.1416; g.wait = random() * 4; g.state = 'patrol'; this.place(g);
    }
  }
  stop() { this.running = false; this.men.length = 0; this.chasing = 0; this.hide = this.shy = null; }

  // ---------------------------------------------------------------- every frame
  update(dt: number, q: Quarry) {
    if (!this.running || dt <= 0) return;
    this.time += dt; this.frame++;
    for (const g of this.men) {
      if (g.state === 'down') continue;
      if (this.over) { g.speed = 0; this.place(g); continue; }
      if (g.flinch > 0) { g.flinch -= dt; g.speed = 0; g.action = 'hit'; } else if (g.chasing) this.chase(g, dt, q); else if (g.heard) this.investigate(g, dt); else this.patrol(g, dt);
      this.place(g);
    }
    this.watch(dt, q); this.hunt(dt, q);
    if ((this.mark += dt) > 0.4) { this.mark = 0; for (const g of this.men) if (g.state === 'patrol' || g.state === 'return') this.note(g); }
  }
  private place(g: Man) {
    // the fan begins under the lens of the torch in his right hand (people/body/motion.ts: `lantern`), not between his feet
    const p = g.position, sn = Math.sin(g.angle), cs = Math.cos(g.angle); g.fan.place(p.x + sn * LENS.ahead - cs * LENS.right, p.y, p.z + cs * LENS.ahead + sn * LENS.right, g.angle);
    if (!g.chasing) g.gaze.set(p.x + Math.sin(g.angle) * 6, p.y + 0.9, p.z + Math.cos(g.angle) * 6);
  }

  // ---------------------------------------------------------------- the beat
  /** Posts that he can see well count as looked at. */
  private note(g: Man) {
    const p = g.position, s = Math.sin(g.angle), c = Math.cos(g.angle);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const post of this.posts.get((Math.floor(p.x / 16) + i) * 4096 + Math.floor(p.z / 16) + j) ?? []) {
      if (post.faces) continue; // a door counts as looked at when somebody has stood before it
      const dx = post.x - p.x, dz = post.z - p.z, d = Math.hypot(dx, dz); if (d < 4 || (d < 10 && dx * s + dz * c > d * 0.8 && g.fan.holds(post.x, post.y, post.z))) this.looked[post.id] = this.time;
    }
  }

  /** Where to go next: a post of his beat that nobody has looked at for long, not where a colleague is or goes, rather ahead than back. */
  private choose(g: Man): Post | null {
    const { men, time, random, shy } = this, p = g.position, s = Math.sin(g.angle), c = Math.cos(g.angle), home = g.home!, list: { post: Post; score: number }[] = [];
    if (g.ring) { // the next post of his round; he turns at its ends, and before a door behind which the player has vanished
      const ring = g.ring, n = ring.length; if (!ring.includes(g.goal ?? ring[g.ri]) || Math.hypot(ring[g.ri].x - p.x, ring[g.ri].z - p.z) > 12) { let d = Infinity; ring.forEach((q, i) => { const v = Math.hypot(q.x - p.x, q.z - p.z); if (v < d) { d = v; g.ri = i; } }); if (d > 9 && this.send(g, ring[g.ri], true)) return ring[g.ri]; }
      for (let tries = 0; tries < 2; tries++) {
        let i = g.ri + g.rd; if (i < 0 || i >= n) { g.rd = -g.rd; i = g.ri + g.rd; }
        const post = ring[i]; if (shy && time < shy.until && Math.hypot(post.x - shy.x, post.z - shy.z) < TUNE.door) { g.rd = -g.rd; continue; }
        if (this.send(g, post, true)) { g.ri = i; return post; } g.rd = -g.rd;
      }
      return null;
    }
    for (const post of g.beat) {
      const dx = post.x - p.x, dz = post.z - p.z, d = Math.hypot(dx, dz); if (d < 9 || d > 95) continue;
      let score = 1.7 * Math.min(1, (time - this.looked[post.id]) / 300) + 0.3 * random() - 0.0045 * d + (0.4 * (dx * s + dz * c)) / d - (post.end ? 0.12 : 0);
      const out = Math.hypot(post.x - home.x, post.z - home.z) / g.radius; if (out > 0.8) score -= (out - 0.8) * 1.5;
      for (const o of men) { if (o === g || o.state === 'down' || (o.ring && post.kind === 'garden')) continue;
        const near = Math.hypot(o.position.x - post.x, o.position.z - post.z); if (near < TUNE.apart) score -= 0.9 * (1 - near / TUNE.apart);
        if (o.goal && Math.hypot(o.goal.x - post.x, o.goal.z - post.z) < 30) score -= 0.7;
      }
      if (shy && time < shy.until && Math.hypot(post.x - shy.x, post.z - shy.z) < TUNE.door) score -= 4;
      list.push({ post, score });
    }
    list.sort((a, b) => b.score - a.score);
    for (const { post } of list.slice(0, 3)) if (this.send(g, post)) return post;
    return null;
  }

  /** Plans the way to a post. */
  private send(g: Man, post: Post, anyhow = false) {
    const { net } = this.terrain, at = g.at!; let route: Route | null = null;
    if (at.edge !== post.edge || Math.abs(at.k - post.k) > 2) {
      route = net.route(at.edge, at.k, post.edge, post.k); this.info.plans++; const d = Math.hypot(post.x - at.x, post.z - at.z);
      if (!route || (!anyhow && route.length > Math.max(d * 2.6, d + 45))) return false;
    }
    g.legs.length = 0; if (post.out) g.legs.push(post.out); if (route) this.begin(g, route); else if (g.legs.length) this.begin(g, g.legs.shift()!); else return false;
    g.goal = post; return true;
  }

  private begin(g: Man, route: Route) {
    const p = g.position; g.route = route; g.s = 0; g.k = 0; g.o = 0; g.loose = false;
    // from where he stands, not from the middle of the way: what is left over fades while he walks
    g.ex = p.x - route.x[0]; g.ez = p.z - route.z[0]; if (Math.hypot(g.ex, g.ez) > 3) g.ex = g.ez = 0;
    g.halt = route.length > 46 ? route.length * (0.4 + 0.2 * this.random()) : -1;
  }

  private next(g: Man) {
    g.goal = null; g.route = null;
    if (g.off) { const back = g.off; g.off = null; this.begin(g, back); return; }
    // planning a way takes up to half a millisecond: one guard a frame
    if (this.planned === this.frame) { g.wait = 0.02; return; } this.planned = this.frame;
    if (!this.choose(g)) { // nothing free now: looks around once more; after a chase he may have come back to another part of the ways
      const part = this.terrain.part[g.at!.edge], p = g.position;
      // far from his beat after a long chase: the nearest of its posts, however far
      if (part === g.home!.part) { const own = g.beat.filter((q) => q.kind !== 'garden').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); for (const post of own.slice(0, 3)) if (Math.hypot(post.x - p.x, post.z - p.z) > 9 && this.send(g, post, true)) return; }
      g.wait = 2;
      if (part !== g.home!.part) { const own = this.terrain.posts.filter((p) => p.part === part); let d = Infinity; for (const p of own) { const q = Math.hypot(p.x - g.position.x, p.z - g.position.z); if (q < d && p.kind !== 'garden') { d = q; g.home = p; } } g.beat = own.filter((p) => Math.hypot(p.x - g.home!.x, p.z - g.home!.z) < g.radius); }
    }
    if (g.wait > 0) this.sweep(g, 0.9);
  }

  private sweep(g: Man, wide: number) {
    const way = this.random() < 0.5 ? 1 : -1, amp = wide * (0.75 + 0.5 * this.random()); g.turns = [g.angle + way * amp, g.angle - way * amp]; g.rate = TUNE.sweep;
  }

  private patrol(g: Man, dt: number) {
    g.alarm = g.state === 'look' ? 1 : 0; g.action = 'patrol';
    if (g.loose) { this.rejoin(g, dt); return; }
    if (g.turns.length || g.wait > 0) {
      g.speed = 0; if (g.turns.length) { if (g.turn(g.turns[0], dt, g.rate)) g.turns.shift(); } else g.wait -= dt;
      if (!g.turns.length && g.wait <= 0 && !g.route) { if (g.state === 'look') this.back(g); else this.next(g); } // after a halt on the way he walks on
      return;
    }
    const t = g.route; if (!t) { if (g.state === 'look') this.back(g); else this.next(g); return; }
    // nobody walks in step beside a colleague: whoever has caught up with one lets him go ahead and looks around meanwhile
    if (g.speed > 0.8 && (g.id + this.frame) % 8 === 0) for (const o of this.men) {
      if (o === g || o.speed < 0.5 || o.chasing || (g.ring && !o.ring) || (!!g.ring === !!o.ring && g.id < o.id)) continue; const dx = o.position.x - g.position.x, dz = o.position.z - g.position.z;
      if (dx * dx + dz * dz < 20 && Math.abs(wrap(o.angle - g.angle)) < 0.7) { g.wait = 3 + this.random() * 3; this.sweep(g, 0.8); g.speed = 0; return; }
    }
    let k = Math.min(g.k, t.n - 2); while (k < t.n - 2 && t.at[k + 1] <= g.s) k++; g.k = k;
    const heading = Math.atan2(-t.lz[k], t.lx[k]), off = Math.abs(wrap(heading - g.angle));
    // turns on the spot before he sets out the other way
    const want = off > 1 && g.speed < 0.4 ? 0 : RULES.guard.walk * (off > 0.5 ? 0.6 : 1); g.speed += Math.max(-3 * dt, Math.min(1.6 * dt, want - g.speed)); g.turn(heading, dt, 2.8);
    g.s = Math.min(t.length, g.s + g.speed * dt); while (k < t.n - 2 && t.at[k + 1] <= g.s) k++; g.k = k;
    const d = t.at[k + 1] - t.at[k], u = d > 1e-4 ? Math.max(0, Math.min(1, (g.s - t.at[k]) / d)) : 0, l = t.l[k] + (t.l[k + 1] - t.l[k]) * u, r = t.r[k] + (t.r[k + 1] - t.r[k]) * u;
    // keeps a little to the right, as everybody on the island does
    const wish = Math.max(-r, Math.min(l, -0.25)); g.o += Math.max(-0.4 * dt, Math.min(0.4 * dt, wish - g.o));
    const L = Math.hypot(g.ex, g.ez); if (L > 0) { const f = Math.max(0, 1 - ((0.3 + g.speed) * dt) / L); g.ex *= f; g.ez *= f; }
    g.position.set(t.x[k] + (t.x[k + 1] - t.x[k]) * u + (t.lx[k] + (t.lx[k + 1] - t.lx[k]) * u) * g.o + g.ex, t.y[k] + (t.y[k + 1] - t.y[k]) * u, t.z[k] + (t.z[k + 1] - t.z[k]) * u + (t.lz[k] + (t.lz[k + 1] - t.lz[k]) * u) * g.o + g.ez);
    // the way knows its height every half metre; between two samples and beside it the floor may be a step higher or lower
    { const p = g.position, floor = this.terrain.physics.floor(p.x, p.z, p.y + 0.4); if (Math.abs(floor - p.y) < 0.36) p.y = floor; }
    if (g.halt >= 0 && g.s >= g.halt) { g.halt = -1; g.wait = 0.6 + this.random(); const way = this.random() < 0.5 ? 1 : -1; g.turns = [g.angle + way * (0.7 + 0.4 * this.random())]; g.rate = TUNE.sweep; }
    if (g.s >= t.length - 0.02) this.arrive(g);
  }

  private arrive(g: Man) {
    const t = g.route!, post = g.goal; g.route = null; g.ex = g.ez = 0;
    if (g.legs.length) { // from the path into the garden: the way back is known
      if (post) { g.at = { edge: post.edge, k: post.k, x: t.x[t.n - 1], y: t.y[t.n - 1], z: t.z[t.n - 1] }; g.off = post.back ?? null; }
      this.begin(g, g.legs.shift()!); return;
    }
    if (!post) { this.next(g); return; } // back on the path
    if (!post.out) g.at = { edge: post.edge, k: post.k, x: post.x, y: post.y, z: post.z }; else if (!g.off) g.off = post.back ?? null;
    this.looked[post.id] = this.time; if (g.state === 'return') g.state = 'patrol';
    if (post.faces) { // before a door: the light on it and a little to one side; from the lane only a look into the gap
      const way = this.random() < 0.5 ? 1 : -1, f = post.faces.length > 1 && this.random() < 0.5 ? [...post.faces].reverse() : post.faces; g.wait = post.round ? 0.5 + this.random() * 0.7 : TUNE.stand[0] + this.random() * (TUNE.stand[1] - TUNE.stand[0]);
      g.turns = post.round ? [...f] : [f[0], f[0] + way * 0.4, ...f.slice(1)]; g.rate = TUNE.sweep * (post.round ? 1.5 : 1); g.speed = 0;
    } else if (g.ring) this.next(g);
    else if (post.end || this.random() < TUNE.stop) { g.wait = TUNE.stand[0] + this.random() * (TUNE.stand[1] - TUNE.stand[0]); this.sweep(g, post.end ? 1.1 : 0.85); g.speed = 0; } else this.next(g);
  }

  // ---------------------------------------------------------------- back to the net
  /** After a chase: to the nearest place on a way that he can walk to. */
  private back(g: Man) {
    const p = g.position, { terrain } = this; g.state = 'return'; g.alarm = 0; g.heard = null; g.turns.length = 0; g.wait = 0; g.route = null; g.goal = null; g.off = null; g.legs.length = 0;
    g.loose = true; g.blocked = 0; g.px = p.x; g.pz = p.z; g.way.length = 0; g.wi = 0;
    // from ground that no way leads to: first back to where he left the known ground
    if (!terrain.known(p.x, p.z) && g.door) { const d = g.door, w = terrain.way(d.x, d.z, d.y); g.way.push(d.x, d.z); g.entry = terrain.nearest(d.x, d.z, d.y, 30, true); if (!g.entry && w) { g.entry = w.spot; g.way.push(...w.points); } if (g.entry) return; g.way.length = 0; }
    g.entry = terrain.nearest(p.x, p.z, p.y, 30, true);
    // no way in a straight line: back over the squares he can walk on
    if (!g.entry) { const w = terrain.way(p.x, p.z, p.y); if (w) { g.entry = w.spot; g.way.push(...w.points); } }
    if (!g.entry) this.snap(g);
  }
  private rejoin(g: Man, dt: number) {
    const e = g.entry; if (!e) { this.snap(g); return; }
    const p = g.position; let ax = e.x, az = e.z, last = true;
    if (g.wi < g.way.length) { ax = g.way[g.wi]; az = g.way[g.wi + 1]; last = false; if (Math.hypot(ax - p.x, az - p.z) < 0.5) { g.wi += 2; return; } }
    if (last && Math.hypot(e.x - p.x, e.z - p.z) < (g.blocked > 0.5 ? 1 : 0.25)) { g.loose = false; g.at = e; g.position.y = e.y; g.way.length = 0; this.next(g); return; }
    g.speed += Math.max(-3 * dt, Math.min(1.6 * dt, RULES.guard.walk - g.speed));
    if (this.step(g, ax, az, g.speed, dt, false, !this.terrain.known(p.x, p.z))) { g.blocked = 0; g.turn(Math.atan2(g.position.x - g.px, g.position.z - g.pz), dt, 3.5); } else { g.blocked += dt; g.speed = 0; }
    g.px = p.x; g.pz = p.z;
    // something is in the way after all: from where he stands now, and at last the plain way out
    if (g.blocked > 1.2 && g.blocked < 2) { const w = this.terrain.path(p.x, p.z, p.y, e.x, e.z); g.blocked = 2; if (w) { g.way.length = 0; g.wi = 0; g.way.push(...w); } } else if (g.blocked > 5) this.snap(g);
  }
  /** Last resort for somebody who cannot walk back: he is put on the nearest way. It is counted, and the tests want none. */
  private snap(g: Man) {
    const p = g.position, e = this.terrain.nearest(p.x, p.z, p.y, 80) ?? (g.at as Spot); this.info.snaps++;
    g.loose = false; g.at = e; p.set(e.x, e.y, e.z); this.next(g);
  }

  /** One step towards a point on any ground one can stand on; along a wall if it is in the way. */
  private step(g: Man, ax: number, az: number, speed: number, dt: number, crowd: boolean, free = false) {
    const p = g.position; let ux = ax - p.x, uz = az - p.z; const L = Math.hypot(ux, uz); if (L < 1e-3 || speed <= 0) return false; ux /= L; uz /= L;
    if (crowd) { // those who chase together do not walk into each other
      for (const o of this.men) { if (o === g || !o.chasing) continue; const ex = p.x - o.position.x, ez = p.z - o.position.z, d = Math.hypot(ex, ez); if (d < 1.1 && d > 1e-3) { ux += (ex / d) * (1.1 - d) * 2.2; uz += (ez / d) * (1.1 - d) * 2.2; } }
      const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n;
    }
    const far = Math.min(L, speed * dt), base = Math.atan2(ux, uz), { ground } = this.terrain;
    for (const turn of TURNS) {
      const a = base + turn * g.side, x = p.x + Math.sin(a) * far, z = p.z + Math.cos(a) * far, h = ground.stand(x, z, p.y, 0.3); if (h === null) continue;
      // the barrier on the bridge to the villas in the sea, and all that lies behind it
      if (closed(x, z) || barred(p.x, p.z, x, z)) continue;
      // off the ground that the ways can be reached from only straight after the player, and he remembers where he left it
      if (!this.terrain.known(x, z)) { if (!free) continue; if (this.terrain.known(p.x, p.z)) g.door = { x: p.x, y: p.y, z: p.z }; }
      p.set(x, h, z); if (turn < -0.4) g.side = -g.side; return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- seeing
  /** The light in the directions either side of a point is measured now: what decides is never old. */
  private sharpen(g: Man, x: number, z: number) {
    const f = g.fan, b = f.beside(x, z), trunks = g.around(this.terrain);
    for (const k of [b, b + 1]) { const i = k & (BINS - 1); if (f.stamp[i] === this.frame) continue; f.set(i, this.terrain.light(f.x, f.y, f.z, i * STEP, trunks), this.frame); this.info.rays++; }
  }

  /** Is the player in the light of this guard, with nothing in between? */
  sees(g: Man, q: Quarry) {
    const p = g.position, f = g.fan, dx = q.x - f.x, dz = q.z - f.z; if (dx * dx + dz * dz > RANGE * RANGE || q.mode === 'away') return false;
    if (closed(q.x, q.z)) return false; // what is behind the barrier is out of the game
    this.sharpen(g, q.x, q.z); if (!g.fan.holds(q.x, q.y, q.z)) return false;
    // the light falls on the floor around him: from the lens to his chest or to his head there must be a free line
    const { a, b } = this, trunks = g.around(this.terrain); a.set(f.x, p.y + LENS.high, f.z);
    if (q.mode === 'swim') return this.terrain.clear(a, b.set(q.x, q.y + 0.1, q.z), trunks);
    return this.terrain.clear(a, b.set(q.x, q.y + 1.05, q.z), trunks) || this.terrain.clear(a, b.set(q.x, q.y + 1.6, q.z), trunks);
  }

  private watch(dt: number, q: Quarry) {
    const blind = this.over || !!this.hide || q.mode === 'away';
    for (const g of this.men) {
      if (g.state === 'down' || blind || g.flinch > 0) { g.seeing = 0; continue; }
      // one of us with a torch: no shout, no look; those who are after him already know better
      if (this.disguised && !g.chasing) { g.seeing = 0; continue; }
      g.seeing = this.sees(g, q) ? g.seeing + dt : 0;
      if (g.seeing >= RULES.sight.seconds && !g.chasing) this.alarm(g, TUNE.shout);
    }
  }

  /** He has seen the player: he shouts, and everybody within earshot comes as well. */
  private alarm(g: Man, react: number) {
    if (g.chasing || g.state === 'down') return;
    this.pursue(g, react); this.info.seen++; this.on.seen(g);
    for (const o of this.men) if (o !== g && !o.chasing && o.state !== 'down' && o.position.distanceTo(g.position) < RULES.call) { this.pursue(o, TUNE.answer[0] + this.random() * (TUNE.answer[1] - TUNE.answer[0])); this.info.calls++; }
    this.far = 0;
  }
  private pursue(g: Man, react: number) {
    g.state = 'chase'; g.react = react; g.cuffing = 0; g.think = 0; g.blocked = 0; g.clock = 0; g.still = false; g.px = g.position.x; g.pz = g.position.z;
    g.route = null; g.goal = null; g.off = null; g.legs.length = 0; g.turns.length = 0; g.wait = 0; g.loose = false; g.way.length = 0; g.wi = 0; g.direct = false; g.last = null; g.alarm = 1; g.heard = null;
    this.chasing = this.men.filter((o) => o.chasing).length; let n = 0; for (const o of this.men) if (o.chasing) o.slot = n++;
  }

  // ---------------------------------------------------------------- the chase
  private chase(g: Man, dt: number, q: Quarry) {
    const p = g.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), to = Math.atan2(dx, dz); g.gaze.set(q.x, q.y + (q.mode === 'swim' ? 0.1 : 1.5), q.z);
    if (g.react > 0) { g.react -= dt; g.speed = 0; g.action = 'alert'; g.alarm = 1; g.turn(to, dt, 6); return; }
    g.alarm = 2;
    if ((g.think -= dt) <= 0) { g.think = 0.3 + 0.07 * (g.slot % 4); this.plan(g, q, d); }
    // every second: did he get anywhere?
    if ((g.clock += dt) >= 1) { const moved = Math.hypot(p.x - g.px, p.z - g.pz); g.still = moved < 0.35; if (g.still && d > 2.2 && q.mode === 'walk') { this.info.stuck++; g.side = -g.side; g.last = null; g.think = 0; } g.clock = 0; g.px = p.x; g.pz = p.z; }
    let ax = q.x, az = q.z, stop = TUNE.close;
    if (!g.direct && g.wi < g.way.length) { ax = g.way[g.wi]; az = g.way[g.wi + 1]; stop = 0; if (Math.hypot(ax - p.x, az - p.z) < 0.7) { g.wi += 2; if (g.wi < g.way.length) { ax = g.way[g.wi]; az = g.way[g.wi + 1]; } else { ax = q.x; az = q.z; stop = TUNE.close; } } }
    else if (this.chasing > 1 && d > 3) { // side by side, not in a row: each to his own side of the player
      const off = (g.slot - (this.chasing - 1) / 2) * Math.min(1.1, d * 0.12); ax += (dz / d) * off; az -= (dx / d) * off;
    }
    const want = d > stop ? RULES.guard.chase : 0; g.speed += Math.max(-14 * dt, Math.min(7 * dt, want - g.speed));
    const x0 = p.x, z0 = p.z, moved = g.speed > 0.05 && this.step(g, ax, az, Math.min(g.speed, Math.max(0, d - stop + 0.05) / dt), dt, true, g.direct || !this.terrain.known(p.x, p.z));
    if (moved) { g.blocked = 0; if (d > 1.5) g.turn(Math.atan2(p.x - x0, p.z - z0), dt, 9); else g.turn(to, dt, 9); } else { g.blocked += dt; g.speed = 0; g.turn(to, dt, 6); }
    g.action = g.state === 'cuff' ? 'cuff' : g.speed > 0.6 ? 'chase' : 'alert';
  }

  /** Straight at him where one can walk straight, otherwise along the ways of the net to where he is. */
  private plan(g: Man, q: Quarry, d: number) {
    const { terrain } = this, p = g.position;
    if (q.mode === 'walk' && d < 30 && terrain.walk(p.x, p.z, p.y, q.x, q.z) === 1 && Math.abs(terrain.height - q.y) < 0.7) { g.direct = true; g.last = null; return; }
    // where he is on the net, or the way from the net to him; a swimmer: the place on a way nearest to him
    let to = q.mode === 'walk' ? terrain.nearest(q.x, q.z, q.y, 25, true) : null, tail: number[] | null = null;
    if (!to && q.mode === 'walk') { const w = terrain.way(q.x, q.z, q.y); if (w) { to = w.spot; tail = w.points; } }
    to ??= terrain.nearest(q.x, q.z, q.y, 45) ?? terrain.nearest(q.x, q.z, q.y + 1.2, 45);
    if (!to) { g.direct = true; return; }
    // the old way still leads there
    if (g.last && !g.direct && g.wi < g.way.length && Math.hypot(g.last.x - q.x, g.last.z - q.z) < 2.5) return;
    let from = terrain.nearest(p.x, p.z, p.y, 30, true), head: number[] | null = null;
    if (!from) { const w = terrain.way(p.x, p.z, p.y); if (w) { from = w.spot; head = w.points; } }
    from ??= terrain.nearest(p.x, p.z, p.y, 30); if (!from) { g.direct = true; return; }
    g.direct = false; g.way.length = 0; g.wi = 0; g.last = { edge: to.edge, k: to.k, x: q.x, y: q.y, z: q.z }; this.info.plans++;
    const route = from.edge === to.edge && Math.abs(from.k - to.k) < 3 ? null : terrain.net.route(from.edge, from.k, to.edge, to.k);
    // no way over the net, as between the beach and a path that are not joined: over the squares of the ground
    if (!route && (terrain.part[from.edge] !== terrain.part[to.edge] || Math.hypot(from.x - to.x, from.z - to.z) > 3)) { const over = d < 90 ? terrain.path(p.x, p.z, p.y, q.x, q.z) : null; if (over) { g.way.push(...over, q.x, q.z); return; } }
    if (head) g.way.push(...head);
    if (Math.hypot(from.x - p.x, from.z - p.z) > 0.6) g.way.push(from.x, from.z);
    if (route) for (let i = 2; i < route.n; i += 2) g.way.push(route.x[i], route.z[i]);
    g.way.push(to.x, to.z);
    if (tail) for (let i = tail.length - 2; i >= 0; i -= 2) g.way.push(tail[i], tail[i + 1]);
    // not back to a point he has passed already
    while (g.wi + 2 < g.way.length && Math.hypot(g.way[g.wi] - p.x, g.way[g.wi + 1] - p.z) < 0.9) g.wi += 2;
  }

  /** Cuffs, and when they give up. */
  private hunt(dt: number, q: Quarry) {
    if (!this.chasing || this.over) return;
    let nearest = Infinity, waiting = true;
    for (const g of this.men) { if (!g.chasing) continue;
      const p = g.position, d = Math.hypot(q.x - p.x, q.z - p.z), reach = q.mode === 'walk' && Math.abs(q.y - p.y) < 1.5 && g.react <= 0 && g.flinch <= 0 && !closed(q.x, q.z); nearest = Math.min(nearest, d);
      if (g.react > 0 || !g.still) waiting = false;
      if (reach && d <= RULES.cuff.reach) { g.state = 'cuff'; g.cuffing += dt; if (g.cuffing >= RULES.cuff.seconds) { this.over = true; this.info.caught++; g.action = 'cuff'; this.on.caught(g); return; } }
      else if (g.state === 'cuff') { g.state = 'chase'; g.cuffing = 0; }
    }
    this.far = nearest > RULES.lose.metres ? this.far + dt : 0;
    // in the water, or somewhere they cannot get to: they stand and wait, and then they give up
    this.shore = q.mode === 'swim' || (waiting && nearest > RULES.cuff.reach) ? this.shore + dt : Math.max(0, this.shore - dt * 2);
    if (this.far >= RULES.lose.seconds || this.shore >= TUNE.shore) this.lose(true);
  }

  private lose(look: boolean) {
    for (const g of this.men) if (g.chasing) {
      g.cuffing = 0; g.speed = 0; g.way.length = 0; g.seeing = 0;
      if (look) this.search(g); else this.back(g);
    }
    this.chasing = 0; this.far = this.shore = 0; this.info.lost++; this.on.lost();
  }

  /** Stands and turns the torch to both sides for a few seconds; after that he walks back to his beat. */
  private search(g: Man) {
    g.state = 'look'; g.alarm = 1; g.heard = null; g.speed = 0; g.wait = 0.4; g.rate = TUNE.sweep * 1.5; g.route = null; g.goal = null; g.off = null; g.legs.length = 0; g.loose = false;
    const way = g.side, n = Math.max(2, Math.round((TUNE.look * g.rate) / 2.2)); g.turns = Array.from({ length: n }, (_, i) => g.angle + way * (i % 2 ? -1.1 : 1.1));
  }

  /** On his way to where a shot was fired: quickly, the light ahead, but without a shout. */
  private investigate(g: Man, dt: number) {
    const h = g.heard!, p = g.position, dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz); g.alarm = 1; g.action = 'patrol'; h.left -= dt;
    if (g.react > 0) { g.react -= dt; g.speed = 0; g.turn(Math.atan2(dx, dz), dt, 4.5); return; }
    if ((g.think -= dt) <= 0) { g.think = 0.7; this.plan(g, h, d); }
    if (d < 0.9 || h.left <= 0 || g.blocked > 1.6) { this.search(g); return; }
    let ax = h.x, az = h.z; if (!g.direct && g.wi < g.way.length) { ax = g.way[g.wi]; az = g.way[g.wi + 1]; if (Math.hypot(ax - p.x, az - p.z) < 0.7) { g.wi += 2; if (g.wi < g.way.length) { ax = g.way[g.wi]; az = g.way[g.wi + 1]; } else { ax = h.x; az = h.z; } } }
    g.speed += Math.max(-6 * dt, Math.min(3 * dt, TUNE.hurry - g.speed)); const x0 = p.x, z0 = p.z;
    if (this.step(g, ax, az, g.speed, dt, false)) { g.blocked = 0; g.turn(Math.atan2(p.x - x0, p.z - z0), dt, 5); } else { g.blocked += dt; g.speed = 0; }
  }

  /** A shot was fired: whoever hears it comes to look, each to his own side of the place. */
  noise(at: { x: number; y: number; z: number }, metres: number) {
    if (!this.running || this.over) return;
    const y = this.terrain.physics.floor(at.x, at.z, at.y + 0.3), taken: number[] = [];
    const hear = this.men.filter((g) => g.state !== 'down' && !g.chasing && Math.hypot(g.position.x - at.x, g.position.z - at.z, g.position.y - y) < metres).sort((a, b) => Math.hypot(a.position.x - at.x, a.position.z - at.z) - Math.hypot(b.position.x - at.x, b.position.z - at.z));
    for (const g of hear) {
      // the side he comes from, moved round if a colleague has that side already
      let a = Math.atan2(g.position.x - at.x, g.position.z - at.z); for (let n = 1; n < 8 && taken.some((o) => Math.abs(wrap(o - a)) < 1); n++) a += (n % 2 ? 1 : -1) * n * 1.05; taken.push(a);
      let x = at.x + Math.sin(a) * TUNE.ring, z = at.z + Math.cos(a) * TUNE.ring; if (this.terrain.walk(at.x, at.z, y, x, z) < 1) { x = at.x; z = at.z; }
      g.heard = { x, y, z, mode: 'walk', left: TUNE.patience }; g.state = 'look'; g.alarm = 1; g.react = 0.3 + this.random() * 0.5; g.think = 0; g.blocked = 0; g.direct = false; g.last = null; g.way.length = 0; g.wi = 0;
      g.route = null; g.goal = null; g.off = null; g.legs.length = 0; g.turns.length = 0; g.wait = 0; g.loose = false; this.info.heard++;
    }
  }

  // ---------------------------------------------------------------- what the raid tells them
  hidden(at: { x: number; z: number } | null) {
    if (!at && this.hide && this.running) this.vacate(this.hide);
    this.hide = at; if (!at || !this.running) return;
    this.shy = { x: at.x, z: at.z, until: this.time + TUNE.shy };
    if (this.chasing) this.lose(false);
    for (const g of this.men) { // whoever stands at that door or is on his way to it goes somewhere else
      g.seeing = 0; if (g.state !== 'patrol' && g.state !== 'look') continue;
      const near = Math.hypot(g.position.x - at.x, g.position.z - at.z) < TUNE.door, going = g.goal && Math.hypot(g.goal.x - at.x, g.goal.z - at.z) < TUNE.door;
      if (g.state === 'look') { g.turns.length = 0; this.back(g); } else if (going && !g.legs.length && !g.off && g.route && g.at) { // from the nearest sample of his way
        const t = g.route, k = Math.min(t.n - 1, g.k + 1), edge = (this.terrain.net.edges as unknown[]).indexOf(t.lanes[t.part[k]]);
        if (edge >= 0) { g.at = { edge, k: t.index[k], x: t.x[k], y: t.y[k], z: t.z[k] }; g.wait = 0; g.turns.length = 0; this.next(g); }
      } else if (near && (g.wait > 0 || g.turns.length)) { g.wait = 0; g.turns.length = 0; }
    }
  }

  /** The player comes out of a door: whoever happens to be right before it is taken to another post of his beat. The screen is dark meanwhile. */
  private vacate(at: { x: number; z: number }) {
    const far = (x: number, z: number) => Math.hypot(x - at.x, z - at.z);
    for (const g of this.men) {
      if (g.state === 'down' || far(g.position.x, g.position.z) > TUNE.doorstep) continue;
      const own = g.beat.filter((p) => p.kind !== 'garden' && far(p.x, p.z) > TUNE.doorstep + 12), free = own.filter((p) => !this.men.some((o) => o !== g && Math.hypot(o.position.x - p.x, o.position.z - p.z) < 12)), p = (free.length ? free : own).sort((a, b) => far(a.x, a.z) - far(b.x, b.z))[0]; if (!p) continue;
      Object.assign(g, { state: 'patrol', heard: null, route: null, goal: null, off: null, loose: false, react: 0, seeing: 0, speed: 0, alarm: 0, wait: 1 + this.random() * 2, at: { edge: p.edge, k: p.k, x: p.x, y: p.y, z: p.z } }); g.turns.length = g.legs.length = g.way.length = 0; g.wi = 0; g.position.set(p.x, p.y, p.z); g.angle = Math.atan2(p.x - at.x, p.z - at.z); this.place(g);
    }
  }

  strike(g: Man, dead: boolean) {
    if (g.state === 'down' || !this.running) return;
    if (dead) {
      const was = g.chasing; g.state = 'down'; g.action = 'fall'; g.speed = 0; g.alarm = 0; g.seeing = 0; g.goal = null; g.route = null; g.heard = null;
      if (was) { this.chasing = this.men.filter((o) => o.chasing).length; if (!this.chasing && !this.over) { this.far = this.shore = 0; this.info.lost++; this.on.lost(); } }
      return;
    }
    g.flinch = 0.45; if (!this.over && !this.hide) this.alarm(g, 0.15);
  }

  /** Measures some of the directions of a guard's light anew: first those that have just come into the window, then the oldest. */
  refresh(g: Man, count: number) {
    const f = g.fan, trunks = g.around(this.terrain), { frame } = this; let done = 0;
    const cast = (b: number) => { f.set(b, this.terrain.light(f.x, f.y, f.z, b * STEP, trunks), frame); done++; };
    for (let i = 0; i < WINDOW && done < count; i++) { const b = (f.first + i) & (BINS - 1); if (frame - f.stamp[b] > 40) cast(b); }
    while (done < count) { let worst = -1, age = 0; for (let i = 0; i < WINDOW; i++) { const b = (f.first + i) & (BINS - 1), a = frame - f.stamp[b]; if (a > age) { age = a; worst = b; } } if (worst < 0) break; cast(worst); }
    this.info.rays += done;
    return done;
  }
}
/** Ways round something: straight, then more and more to one side and to the other. */
const TURNS = [0, 0.5, -0.5, 1, -1, 1.45, -1.45];
