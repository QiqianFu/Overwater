import type { BirdVoice } from '../../audio';
import type { Layout } from '../../world/layout';
import { HeronLegs } from './legs';
import { planFlight, type Flight, type Point } from './flight';
import { restPose, type Flock, type Pose } from './render';
import { onRing, type Perch, type Ring, type Sites, type Spot } from './sites';
import { SPECIES, type BirdId, type Species } from './species';

/** Numbers of birds on the whole island. All of them exist all the time, so none appears or vanishes near the player. */
export interface Numbers { herons: number; flocks: number; flock: number; waterhens: number; koels: number; bats: number; terns: number; fishers: number; frigates: number }
type State = 'rest' | 'walk' | 'feed' | 'alert' | 'leave' | 'crouch' | 'fly' | 'land';
export type Voice = (name: BirdVoice, at: [number, number, number], strength: number, rate: number) => void;
export interface Player { x: number; y: number; z: number; speed: number; /** Louder and larger than somebody who walks, such as a buggy. */ alarm: number }

const TAU = Math.PI * 2, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), soft = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); }, ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const SP = Object.fromEntries(SPECIES.map((s, i) => [s.id, i])) as Record<BirdId, number>;

/** A bird with a mind of its own: it stands, walks, feeds, looks up, walks off and flies. */
export interface Bird {
  id: number; kind: number; sp: Species; pose: Pose; ear: [number, number, number]; state: State; timer: number; flight: Flight | null; goal: Point | null; pace: number;
  spot: Spot | null; perch: Perch | null; /** Where it is about to fly. */ goalAt: { spot: Spot | null; perch: Perch | null } | null; trapped: number; /** The heron's legs around and during a flight. */ gear: HeronLegs | null; /** Seconds since it left the ground. */ air: number; /** Time that has passed since it last moved. */ owed: number; home: { x: number; z: number }; flock: number; next: number; call: number; calls: number; rate: number; beating: boolean; bout: number; tired: number; turn: number; scan: number; fright: number; startled: number; distance: number;
}
/** A bird on an endless closed path, given by a formula: terns and frigatebirds. */
interface Glider { kind: number; pose: Pose; ear: [number, number, number]; ring: Ring | null; s0: number; drift: number; r: number; w: number; a0: number; h: number; k: number; dips: boolean; /** Its last dive, and whether that one was over open water. */ dive: number; free: boolean; distance: number; call: number }

export class Sim {
  readonly birds: Bird[] = []; readonly gliders: Glider[] = [];
  /** What happened since the start, for the tests. */
  readonly log = { flights: 0, failed: 0, flushed: 0, landed: 0, calls: {} as Record<string, number> };
  time = 0;
  private p = { x: 0, y: 0, z: 0 }; private o = { x: 0, y: 0, z: 0, dx: 1, dz: 0 }; private chorus = 0; private chatter = 0; private planned = 0; private tick = 0;

  constructor(readonly sites: Sites, layout: Layout, n: Numbers, private sea: (x: number, z: number) => number, private random: () => number, private voice: Voice) {
    const far = <T extends { x: number; z: number }>(list: T[], count: number, first: { x: number; z: number }) => {
      // spread over the island: each next one as far as possible from those before
      const out: T[] = []; if (!list.length) return out; const d = list.map((p) => Math.hypot(p.x - first.x, p.z - first.z)); let k = d.indexOf(Math.min(...d));
      while (out.length < Math.min(count, list.length)) { out.push(list[k]); list.forEach((p, i) => { const e = Math.hypot(p.x - list[k].x, p.z - list[k].z) * (0.75 + 0.5 * random()); d[i] = out.length === 1 ? e : Math.min(d[i], e); }); k = d.indexOf(Math.max(...d)); }
      return out;
    };
    const pier = layout.places.find((p) => p.id === 'speedboat_berth') ?? { x: 190, z: 60 };
    for (const s of far(sites.spots, n.herons, pier)) { const b = this.bird('heron', s); b.spot = s; s.taken = true; b.pose.yaw = s.sea + (random() - 0.5) * 2; }
    far(sites.beaches, n.flocks, pier).forEach((c, f) => { for (let i = 0; i < n.flock; i++) { const at = this.around(c, 3, SP.turnstone, (g) => g > 0.08) ?? c, b = this.bird('turnstone', { ...at, y: 0 }); b.flock = f; b.home = { ...c }; } });
    for (const c of far(sites.covers.filter((c) => { const d = sites.growth(c.x, c.z); return d > 1 && d < 14; }), n.waterhens, { x: 165, z: 25 })) { const at = this.around(c, 5, SP.waterhen, () => true); if (at) this.bird('waterhen', { ...at, y: 0 }); }
    const high = sites.perches.filter((p) => p.y > 6);
    for (const p of far(high, n.koels, { x: 205, z: 33 })) { const b = this.bird('koel', p); b.perch = p; p.taken = true; b.pose.yaw = p.out; }
    for (const p of far(high.filter((p) => !p.taken), n.bats, { x: 236, z: 16 })) { const b = this.bird('bat', p); b.perch = p; p.taken = true; }
    const outer = sites.ring(layout.reefEdge, 14, 30, 5), inner = sites.ring(layout.shoreline, 34, 60, 4), glide = (kind: number, ring: Ring | null, g: Partial<Glider>) => this.gliders.push({ kind, pose: { ...restPose(), open: 1, legs: 1, tuck: 1, size: 0.95 + 0.1 * random() }, ear: [0, 0, 0], ring, s0: 0, drift: 0, r: 0, w: 0, a0: random() * TAU, h: 0, k: random() * 100, dips: false, dive: NaN, free: false, distance: 1e9, call: random() * 20, ...g });
    // two swirling flocks over the edge of the reef, and some that fish on their own along the lagoon
    for (let i = 0; i < n.terns; i++) { const f = i % 2, r = 9 + 22 * random(); glide(SP.tern, outer, { s0: outer.length * (f ? 0.62 : 0.18), drift: f ? 1.1 : -0.9, r, w: ((f ? 1 : -1) * SPECIES[SP.tern].speed) / r, h: 2 + 9 * random(), dips: random() < 0.4 }); }
    for (let i = 0; i < n.fishers; i++) glide(SP.tern, inner, { s0: (inner.length * (i + random() * 0.6)) / n.fishers, drift: (i % 2 ? 1 : -1) * 6.4, r: 5 + 3 * random(), w: 0.42, h: 1 + 3 * random(), dips: true });
    for (let i = 0; i < n.frigates; i++) { const r = 34 + 22 * random(); glide(SP.frigate, null, { s0: i * 2.1 + random(), drift: 0.011, r, w: ((i % 2 ? 1 : -1) * SPECIES[SP.frigate].speed) / r, h: 62 + 45 * random() }); }
  }

  private bird(id: BirdId, at: Point) {
    const kind = SP[id], r = this.random, y = SPECIES[kind].walk && id !== 'heron' ? this.sites.ground(at.x, at.z) : at.y;
    const b: Bird = { id: this.birds.length, kind, sp: SPECIES[kind], pose: { ...restPose(), x: at.x, y, z: at.z, yaw: r() * TAU, size: 0.93 + 0.12 * r(), phase: r() * TAU, stepPhase: r() * TAU, hold: SPECIES[kind].hold }, ear: [at.x, y, at.z], state: 'rest', timer: r() * 6, flight: null, goal: null, pace: 0, spot: null, perch: null, goalAt: null, trapped: 0, gear: id === 'heron' ? new HeronLegs(this.birds.length % 2) : null, air: 0, owed: 0, home: { x: at.x, z: at.z }, flock: -1, next: 20 + r() * 70, call: 5 + r() * 40, calls: 0, rate: 1, beating: true, bout: 0, tired: 0, turn: 0, scan: r() * 0.3, fright: 0, startled: 0, distance: 1e9 };
    this.birds.push(b); return b;
  }
  /** Free ground near a place that can be reached on foot. */
  private around(c: { x: number; z: number }, r: number, kind: number, ok: (ground: number) => boolean, from?: Pose) {
    const s = SPECIES[kind], wide = Math.max(0.17, s.size * 0.32), tall = s.id === 'heron' ? 1.1 : 0.4;
    for (let i = 0; i < 6; i++) { const a = this.random() * TAU, d = r * (0.25 + 0.75 * this.random()), x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; if (!ok(this.sites.ground(x, z))) continue; if (from ? this.sites.walkable(from.x, from.z, x, z, wide, tall, ok) : this.sites.free(x, z, wide, tall)) return { x, z }; }
    return null;
  }
  private ok = (b: Bird) => b.sp.id === 'heron' ? (g: number) => g > -0.3 && g < 0.5 : b.sp.id === 'turnstone' ? (g: number) => g > 0.06 && g < 1.3 : (g: number) => g > 0.45;

  private say(b: { ear: [number, number, number]; distance: number }, name: BirdVoice, strength: number, rate = 1) {
    this.log.calls[name] = (this.log.calls[name] ?? 0) + 1; if (b.distance < 160) this.voice(name, b.ear, strength, rate);
  }

  /** Lets a bird fly to a place of its kind; `away` = from whom it flees. Searches a few places per call. */
  private depart(b: Bird, away: Player | null) {
    const { sites: S, random: r } = this, p = b.pose, from = { x: p.x, y: p.y, z: p.z }, id = b.sp.id, base = { yaw: p.yaw, cruise: b.sp.speed * (0.92 + 0.16 * r()) };
    if (this.planned >= 3) return false;
    for (let i = 0; i < 5; i++) {
      this.planned += 0.34; let to: Point | null = null, take: Spot | Perch | null = null, arrive: number | undefined, levels: number[], wide = b.sp.shape.wing.span + 0.15, below = 0.25, steep = 0.62;
      const good = (q: { x: number; z: number }, near: number, far: number) => { const d = Math.hypot(q.x - p.x, q.z - p.z); return d > near && d < far && (!away || (Math.hypot(q.x - away.x, q.z - away.z) > (b.trapped > 20 ? 6 : id === 'waterhen' ? 9 : b.trapped > 6 ? 14 : 26) && (b.trapped > 6 || (q.x - p.x) * (away.x - p.x) + (q.z - p.z) * (away.z - p.z) < 0.35 * d * Math.hypot(away.x - p.x, away.z - p.z)))); };
      if (id === 'heron') {
        for (let k = 0; k < 12 && !to; k++) { const q = S.spots[Math.floor(r() * S.spots.length)]; if (!q.taken && good(q, 18, 130) && !this.birds.some((o) => o !== b && o.spot && Math.hypot(o.spot.x - q.x, o.spot.z - q.z) < 14)) { to = q; take = q; arrive = q.kind === 'shallow' ? undefined : q.sea; } }
        levels = [1.6, 3, 6, 10, 15];
      } else if (id === 'turnstone') {
        const lead = this.birds.find((o) => o !== b && o.flock === b.flock && o.state === 'fly' && o.flight); let c = lead ? { x: lead.flight!.to.x, z: lead.flight!.to.z } : null;
        for (let k = 0; k < 12 && !c; k++) { const q = S.beaches[Math.floor(r() * S.beaches.length)]; if (good(q, 28, 110)) c = q; }
        const q = c && this.around(c, 2.6, b.kind, (g) => g > 0.08 && g < 1); if (q) to = { ...q, y: S.ground(q.x, q.z) }; levels = [0.7, 1.4, 2.6, 5, 9]; wide = 0.4; below = 0.1;
      } else if (id === 'waterhen') {
        for (let k = 0; k < 60 && !to; k++) { const q = S.covers[Math.floor(r() * S.covers.length)]; if (!q || !good(q, 7, 42)) continue; const g = this.around(q, 2.5, b.kind, (g) => g > 0.45); if (g) to = { ...g, y: S.ground(g.x, g.z) }; } levels = [0.9, 1.8, 3.2, 5.5]; wide = 0.4; below = 0.05;
      } else {
        const bat = id === 'bat'; for (let k = 0; k < 14 && !to; k++) { const q = S.perches[Math.floor(r() * S.perches.length)]; if (!q.taken && q.y > (bat ? 6 : 5) && good(q, 14, bat ? 170 : 85)) { to = { x: q.x, y: bat ? q.y - 0.05 : q.y + 0.02, z: q.z }; take = q; } }
        // between the trunks below the crowns, or over the tops
        levels = bat ? [4, 7, 2.5, 11] : r() < 0.6 ? [-3.2, -2.4, 2, 4.5, 8] : [1.6, 3.5, 7, 11]; wide = bat ? 0.7 : 0.4; below = bat ? 0.35 : 0.15; steep = 0.7;
      }
      if (!to) continue;
      // a low target under a high start has its level measured from the higher end, so under-crown flights need care
      const flight = planFlight(S, from, to, { ...base, arrive, levels, wide, below, steep, wild: b.trapped > 4 }); if (!flight) { this.log.failed++; continue; }
      b.trapped = 0; b.goalAt = { spot: null, perch: null };
      if (take) { take.taken = true; if (id === 'heron') b.goalAt.spot = take as Spot; else b.goalAt.perch = take as Perch; }
      b.flight = flight; b.state = 'crouch'; b.timer = id === 'heron' ? 0.38 : 0.16; b.goal = null; this.log.flights++;
      if (id === 'turnstone' || id === 'waterhen') b.home = { x: to.x, z: to.z };
      b.next = 45 + r() * 110; return true;
    }
    return false;
  }

  /** Everybody near a sudden noise flies up. */
  startle(x: number, z: number, radius: number) { for (const b of this.birds) if (b.state !== 'fly' && b.state !== 'crouch' && Math.hypot(b.pose.x - x, b.pose.z - z) < radius) { b.fright = 1; this.flee(b, { x, y: 1, z, speed: 3, alarm: 1 }); } }

  private flee(b: Bird, from: Player) {
    if (!this.depart(b, from)) { b.trapped++; return false; }
    this.log.flushed++; b.startled = 1; const id = b.sp.id;
    if (id === 'heron') this.say(b, 'heron', 0.8 + 0.2 * this.random(), 0.94 + 0.12 * this.random());
    if (id === 'turnstone' && this.random() < 0.45) this.say(b, 'turnstone', 0.8, 0.96 + 0.1 * this.random());
    if (id === 'waterhen') this.say(b, 'waterhen', 0.6, 1.1);
    // the rest of a flock follows within a moment
    if (b.flock >= 0) for (const o of this.birds) if (o !== b && o.flock === b.flock && o.state !== 'fly' && o.state !== 'crouch') { o.fright = Math.max(o.fright, 0.6 + 0.4 * this.random()); o.startled = 0; }
    return true;
  }

  update(dt: number, player: Player) {
    this.time += dt; this.planned = 0; this.tick++;
    // birds far away that stand or walk think in every fourth frame only
    for (const b of this.birds) { if (b.distance < 70 || b.state === 'fly' || b.state === 'crouch' || b.state === 'land') { this.live(b, dt + b.owed, player); b.owed = 0; } else if ((b.owed += dt) > 0.13 || (this.tick + b.id) % 4 === 0) { this.live(b, b.owed, player); b.owed = 0; } }
    this.glide(dt, player); this.sing(dt);
  }

  private walk(b: Bird, dt: number, pace: number) {
    const p = b.pose, g = b.goal!; const dx = g.x - p.x, dz = g.z - p.z, d = Math.hypot(dx, dz), want = Math.atan2(-dz, dx), off = wrap(want - p.yaw);
    p.yaw += clamp(off, -dt * 3.4, dt * 3.4) * Math.min(1, 0.4 + Math.abs(off)); b.pace += (pace * Math.max(0, Math.cos(off)) - b.pace) * ease(5, dt);
    const go = Math.min(d, b.pace * dt); if (Math.abs(off) < 0.9) { p.x += (dx / (d || 1)) * go; p.z += (dz / (d || 1)) * go; }
    p.stride += (b.sp.step * p.size * Math.min(1.7, 0.55 + 0.45 * (b.pace / Math.max(0.05, b.sp.walk))) - p.stride) * ease(6, dt);
    p.stepPhase = (p.stepPhase + (go / Math.max(0.02, p.stride)) * Math.PI) % TAU;
    return d < 0.05;
  }

  private live(b: Bird, dt: number, player: Player) {
    const { random: r } = this, p = b.pose, id = b.sp.id, dx = player.x - p.x, dy = player.y - p.y - 1, dz = player.z - p.z, d = (b.distance = Math.hypot(dx, dy, dz)), flying = b.state === 'fly' || b.state === 'crouch';
    b.timer -= dt; b.next -= dt; b.call -= dt; b.fright = Math.max(0, b.fright - dt * 0.12); let nod = 0, tilt = 0, crouch = 0, look = p.look, open = 0, legs = 0, tuck = 0, beat = 0;
    // how far a bird lets somebody come depends on how fast they come
    const haste = player.alarm * clamp(0.75 + 0.32 * (player.speed - 1.6), 0.72, 1.9) * (1 + 0.5 * b.fright);
    if (!flying && d < 26) {
      if ((b.sp.flush && d < b.sp.flush * haste) || (b.flock >= 0 && b.fright > 0.62 && r() < dt * 7)) {
        if (this.flee(b, player)) return;
        // no way up from here, as below a deck: it slips past on foot and tries again
        if (b.trapped > 45 && b.sp.walk && !b.goal) { const g = this.around({ x: p.x, z: p.z }, 6, b.kind, this.ok(b), p); b.trapped = 21; if (g) { b.goal = { ...g, y: 0 }; b.state = 'leave'; b.timer = 4; } }
      }
      if (b.sp.shy && d < b.sp.shy * haste && b.state !== 'leave' && b.state !== 'land') {
        // off to the side that leads away, on foot; if there is no way, it waits for as long as it dares
        const ok = this.ok(b), away = Math.atan2(-dz, -dx), wide = Math.max(0.17, b.sp.size * 0.32); b.fright = Math.min(1, b.fright + 0.25); let tries = 0;
        if (b.spot?.kind !== 'jetty' && b.spot?.kind !== 'rock') for (const t of [0, 0.6, -0.6, 1.2, -1.2, 0, 0.8, -0.8, 1.5, -1.5]) { const l = tries++ < 5 ? b.sp.size * 2 + 1.6 : 1.5, x = p.x + Math.cos(away + t) * l, z = p.z + Math.sin(away + t) * l; if (this.sites.walkable(p.x, p.z, x, z, wide, id === 'heron' ? 1.1 : 0.4, ok)) { b.goal = { x, y: 0, z }; b.state = 'leave'; b.timer = 5; break; } }
        if (b.state !== 'leave' && b.state !== 'alert') { b.state = 'alert'; b.timer = 2; }
      } else if (d < b.sp.alert * haste && (b.state === 'rest' || b.state === 'walk' || b.state === 'feed')) { b.state = 'alert'; b.timer = 1.5 + r() * 2; b.goal = null; }
    }
    const toPlayer = wrap(Math.atan2(-dz, dx) - p.yaw);
    switch (b.state) {
      case 'rest': case 'alert': {
        b.pace = 0; p.stride *= 1 - ease(4, dt);
        if (b.state === 'alert') { look = clamp(toPlayer, -1.5, 1.5); nod = -0.08; if (Math.abs(toPlayer) > 2.2 && b.sp.walk) p.yaw += Math.sign(toPlayer) * dt * 0.5; if (b.timer < 0) { if (d < b.sp.alert * haste) b.timer = 0.8; else b.state = 'rest'; } }
        else {
          if ((b.scan -= dt) < 0) { b.scan = 0.6 + r() * (id === 'heron' ? 5 : 2.4); b.turn = (r() - 0.5) * (r() < 0.4 ? 2.2 : 0.7); } look = b.turn;
          if (id === 'heron') nod = 0.16 + 0.22 * Math.sin(b.id * 1.7 + this.time * 0.11);
          if (b.timer < 0) this.choose(b);
        }
        break;
      }
      case 'walk': case 'leave': {
        const run = b.state === 'leave'; look = run ? clamp(toPlayer, -0.7, 0.7) * 0.5 : 0; nod = run ? 0 : id === 'heron' ? 0.34 : 0.12; if (id === 'waterhen') nod += 0.16 * Math.sin(p.stepPhase * 2);
        if (!b.goal || b.timer < 0 || this.walk(b, dt, b.sp.walk * (run ? (id === 'heron' ? 1.9 : 3.4) : id === 'turnstone' ? 1.2 : 1))) { b.goal = null; b.state = run ? 'alert' : id === 'heron' ? 'rest' : 'feed'; b.timer = run ? 0.4 + r() : 0.5 + r() * (id === 'heron' ? 9 : 2); }
        // turnstones keep ahead of the wash
        if (id === 'turnstone' && d < 60 && b.goal && !run && this.wet(p.x, p.z)) this.dodge(b);
        break;
      }
      case 'feed': {
        b.pace = 0; p.stride *= 1 - ease(4, dt); look = 0; const s = this.time * (id === 'turnstone' ? 5.5 : 3.1) + b.id;
        if (id === 'heron') { const t = 1.5 - b.timer; nod = t < 0.9 ? 0.5 : t < 1.1 ? 1.75 : 0.5; tilt = t < 0.9 ? 0.2 : t < 1.1 ? 0.42 : 0.2; } // aims, stabs, straightens up
        else { const peck = Math.max(0, Math.sin(s)); nod = 0.25 + 0.95 * peck; tilt = 0.16 + 0.24 * peck; }
        if (id === 'turnstone' && d < 60 && this.wet(p.x, p.z)) this.dodge(b); else if (b.timer < 0) this.choose(b);
        break;
      }
      case 'crouch': {
        const t = id === 'heron' ? 0.38 : 0.16, k = clamp(1 - b.timer / t, 0, 1); crouch = (0.22 * Math.sin(Math.PI * k ** 0.8) - 0.13 * soft((k - 0.6) / 0.4)) * (id === 'bat' ? 0 : b.sp.shape.hip); /* down, then the legs push it up before the feet leave */ open = k * 0.55; tilt = id === 'bat' ? 0 : 0.14 * k; look = 0; nod = 0.1; p.phase = 1.4; beat = 0.2; b.pace = 0; p.stride *= 1 - ease(8, dt);
        // the heron sinks deep onto bent legs, leans forward with its neck drawn in, and lifts its wings for the first stroke
        if (id === 'heron') { crouch = 0.27 * b.sp.shape.hip * soft(k / 0.8); tilt = 0.1 * soft(k); nod = 0.62 * soft(k * 1.4); open = soft((k - 0.25) / 0.75) * 0.9; p.phase = 1.2; beat = 0.75 * k; }
        const f = b.flight!.point(0), want = Math.atan2(-f.dz, f.dx); p.yaw += clamp(wrap(want - p.yaw) * ease(9, dt), -7 * dt, 7 * dt);
        if (b.timer < 0) {
          if (b.spot) b.spot.taken = false; if (b.perch) b.perch.taken = false; b.spot = b.goalAt?.spot ?? null; b.perch = b.goalAt?.perch ?? null; b.goalAt = null; if (b.gear) b.flight!.speed = 0.7;
          b.state = 'fly'; b.air = 0; b.beating = true; b.bout = 1.5; p.phase = Math.PI * 0.5;
          if (b.distance < 45 && (b.startled || b.distance < 20)) this.say(b, id === 'heron' || id === 'bat' ? 'wingsLarge' : 'wingsSmall', b.startled ? 1 : 0.55, id === 'bat' ? 1.18 : id === 'koel' ? 0.72 : id === 'heron' ? 1 : 1);
        }
        break;
      }
      case 'fly': {
        const f = b.flight!, before = { yaw: p.yaw, speed: f.speed }, more = f.step(dt, b.startled ? 1.12 : 1, b.gear && b.air < 0.2 ? 13 : 0), a = f.at, want = Math.atan2(-a.dz, a.dx), left = f.length - f.done;
        p.x = a.x; p.y = a.y; p.z = a.z; p.yaw += clamp(wrap(want - p.yaw) * ease(8, dt), -7 * dt, 7 * dt); const rate = wrap(p.yaw - before.yaw) / Math.max(dt, 1e-4), bank = clamp(Math.atan((-rate * f.speed) / 9.8), -1.05, 1.05); p.roll += (bank - p.roll) * ease(4, dt);
        const braking = clamp(1 - left / (b.sp.speed * 0.75), 0, 1), early = clamp(1 - f.done / 5, 0, 1); p.pitch += (clamp(a.rise * 0.75, -0.45, 0.6) + braking * 0.55 - p.pitch) * ease(6, dt);
        // the heron throws itself up breast first and levels out as it gains speed; its neck is stretched forward until it draws it in
        if (id === 'heron') { p.pitch += 0.55 * soft((0.42 - b.air) / 0.42) * ease(9, dt); nod = 0.5 * soft(b.air / 0.25) * (1 - soft((f.done - 5) / 7)) - 0.1 * braking; }
        // beats hard while climbing, slowing down and starting; glides in between on the level
        const effort = clamp(0.35 + a.rise * 1.8 + early * 0.7 + braking * 0.6, 0, 1.15); if ((b.bout -= dt) < 0) { b.beating = r() < b.sp.flapping; b.bout = b.beating ? 1.2 + r() * 3 : 0.5 + r() * 1.3; } if (effort > 0.6 || b.startled > 0.5) b.beating = true;
        b.startled = Math.max(0, b.startled - dt * 0.35); beat = b.beating ? b.sp.stroke * (0.78 + 0.35 * effort) : 0.03;
        p.phase = (p.phase + TAU * b.sp.beat * (0.86 + 0.24 * effort + 0.1 * b.startled) * dt) % TAU;
        open = 1; // legs: see Species.gear; at the very end the feet reach forward for the ground
        { const g = b.sp.gear, t = (b.air += dt), e = f.remaining; legs = (g.hang * soft(t / 0.32) + (1 - g.hang) * soft((t - g.wait) / g.fold)) * soft((e - g.lower[1]) / (g.lower[0] - g.lower[1])) - (id === 'bat' ? 0 : 0.2) * soft((0.55 - e) / 0.3) * soft(e / 0.16) * soft(t); }
        tuck = id === 'heron' ? clamp((f.done - 5) / 8, 0, 1) * clamp((left - 2) / 6, 0, 1) : clamp(f.done, 0, 1) * clamp(left / 2, 0, 1); look = 0;
        if (!more) { b.state = 'land'; b.timer = 0.5; b.flight = null; this.log.landed++; p.y = b.perch || b.spot ? f.to.y : this.sites.ground(p.x, p.z); }
        break;
      }
      case 'land': b.pace = 0; p.pitch *= 1 - ease(7, dt); p.roll *= 1 - ease(9, dt); crouch = Math.max(0, Math.sin(b.timer * 6)) * 0.12 * Math.abs(b.sp.shape.hip); look = 0; if (b.timer < 0) { b.state = 'rest'; b.timer = 1 + r() * 4; p.pitch = p.roll = 0; } break;
    }
    if (b.state !== 'fly') {
      if (b.perch) { this.sites.sway(b.perch, this.p); const k = b.state === 'crouch' ? clamp(b.timer / 0.16, 0, 1) : b.state === 'land' ? 1 - clamp(b.timer / 0.5, 0, 1) : 1, q = b.perch; p.x = q.x + (this.p.x - q.x) * k; p.y = q.y + (id === 'bat' ? -0.05 : 0.02) + (this.p.y - q.y) * k; p.z = q.z + (this.p.z - q.z) * k; }
      else if (!b.spot || b.spot.kind === 'shallow') { const g = this.sites.ground(p.x, p.z); p.y += (g - p.y) * ease(14, dt); }
      if (b.state !== 'land') { p.roll *= 1 - ease(8, dt); p.pitch *= 1 - ease(8, dt); }
    }
    const quick = ease(id === 'heron' ? (flying ? 9 : b.state === 'feed' && b.timer < 0.65 ? 22 : 3.2) : 13, dt); p.nod += (nod - p.nod) * quick; p.tilt += (tilt - p.tilt) * quick; p.look += (look - p.look) * ease(id === 'heron' ? 4 : 11, dt); p.crouch += (crouch - p.crouch) * ease(b.state === 'crouch' ? 40 : 16, dt);
    const heron = b.gear && (b.state === 'crouch' || b.state === 'fly' || b.state === 'land');
    p.open += (open - p.open) * ease(open > p.open ? 13 : 7, dt); if (!heron) p.legs = b.state === 'fly' ? legs : p.legs >= 2 ? 0 : p.legs * (1 - ease(12, dt)); p.tuck += (tuck - p.tuck) * ease(4, dt); p.beat += (beat - p.beat) * ease(heron ? 12 : 7, dt);
    if (heron) { const g = b.gear!, f = b.flight; if (b.state === 'crouch' && !g.active) g.begin(p); if (g.active) g.update(p, dt, b.state as 'crouch' | 'fly' | 'land', { air: b.air, left: b.state === 'fly' && f ? f.remaining : b.state === 'land' ? 0 : 99, ground: f ? f.to.y : p.y }); else p.legs = 0; } else if (b.gear?.active) b.gear.active = false;
    b.ear[0] = p.x; b.ear[1] = p.y + Math.abs(b.sp.shape.hip); b.ear[2] = p.z;
  }

  private wet(x: number, z: number) { return this.sea(x, z) > this.sites.ground(x, z) - 0.015; }
  private dodge(b: Bird) {
    const p = b.pose, e = 1.5, gx = this.sites.shore(p.x + e, p.z) - this.sites.shore(p.x - e, p.z), gz = this.sites.shore(p.x, p.z + e) - this.sites.shore(p.x, p.z - e), L = Math.hypot(gx, gz) || 1, x = p.x + (gx / L) * 1.6, z = p.z + (gz / L) * 1.6;
    if (this.sites.walkable(p.x, p.z, x, z, 0.17, 0.35, (g) => g > 0 && g < 1.4)) { b.goal = { x, y: 0, z }; b.state = 'leave'; b.timer = 2.5; } else { b.state = 'rest'; b.timer = 1; }
  }

  /** What a bird does next when nothing disturbs it. */
  private choose(b: Bird) {
    const { random: r } = this, p = b.pose, id = b.sp.id;
    if (b.next < 0 && b.distance > (id === 'koel' || id === 'bat' ? 0 : 9)) {
      if (this.depart(b, null)) { b.startled = 0; if (b.flock >= 0) for (const o of this.birds) if (o.flock === b.flock) o.next = Math.min(o.next, r() * 0.8); return; }
      b.next = 6 + r() * 12;
    }
    if (!b.sp.walk) { b.timer = 2 + r() * 5; return; }
    if (id === 'heron') {
      if (b.spot && b.spot.kind !== 'shallow') { b.timer = 5 + r() * 12; if (r() < 0.3) p.yaw += (r() - 0.5) * 0.5; return; }
      if (this.sites.ground(p.x, p.z) < -0.04 && r() < 0.3) { b.state = 'feed'; b.timer = 1.5; return; }
      const g = r() < 0.75 ? this.around({ x: b.spot?.x ?? p.x, z: b.spot?.z ?? p.z }, 6, b.kind, (g) => g > -0.27 && g < -0.03, p) : null; if (g) { b.goal = { ...g, y: 0 }; b.state = 'walk'; b.timer = 40; } else b.timer = 4 + r() * 10; return;
    }
    const c = b.home, spread = id === 'waterhen' ? 9 : 5; if (id === 'turnstone' && r() < 0.12) { const n = this.around(c, 7, b.kind, this.ok(b), p); if (n) for (const o of this.birds) if (o.flock === b.flock) o.home = { ...n }; }
    const g = r() < 0.72 ? this.around(c, spread, b.kind, id === 'turnstone' ? (g) => g > 0.06 && g < 0.75 : this.ok(b), p) : null; if (g) { b.goal = { ...g, y: 0 }; b.state = 'walk'; b.timer = 14; } else { b.state = r() < 0.7 ? 'feed' : 'rest'; b.timer = 0.8 + r() * 2.5; }
  }

  /** Songs and calls, sparse and never at fixed times. */
  private sing(dt: number) {
    const r = this.random; this.chorus -= dt; this.chatter -= dt;
    for (const b of this.birds) {
      if (b.call > 0) continue;
      const id = b.sp.id, quiet = b.state === 'rest' || b.state === 'alert' || b.state === 'feed';
      if (id === 'koel') {
        // a series of rising calls, each a little higher and louder; then a long pause. Only one bird sings at a time
        if (!quiet && !b.calls) { b.call = 4; continue; }
        if (!b.calls) { if (this.chorus > 0) { b.call = 3 + r() * 6; continue; } b.calls = 4 + Math.floor(r() * 5); b.rate = 0.9 + 0.05 * r(); }
        this.chorus = 4; this.say(b, 'koel', 0.55 + 0.45 * Math.min(1, (b.rate - 0.9) * 5), b.rate); b.rate = Math.min(1.16, b.rate * (1.018 + 0.014 * r())); b.calls--; b.call = b.calls ? 0.95 + r() * 0.35 : 35 + r() * 75; if (!b.calls) this.chorus = 12 + r() * 14;
      } else if (id === 'waterhen') { if (!b.calls) b.calls = 2 + Math.floor(r() * 5); this.say(b, 'waterhen', 0.45 + 0.25 * r(), 0.95 + 0.08 * r()); b.calls--; b.call = b.calls ? 0.5 + r() * 0.25 : 50 + r() * 110; }
      else if (id === 'heron') { if (b.state === 'fly' && r() < 0.5) this.say(b, 'heron', 0.7, 0.93 + 0.13 * r()); b.call = 15 + r() * 45; }
      else if (id === 'turnstone') { if (r() < 0.6) this.say(b, 'turnstone', b.state === 'fly' ? 0.7 : 0.4, 0.95 + 0.1 * r()); b.call = 25 + r() * 80; }
      else { if (b.perch && r() < 0.5) this.say(b, 'bat', 0.5, 0.92 + 0.16 * r()); b.call = 40 + r() * 100; }
    }
    for (const g of this.gliders) if ((g.call -= dt) < 0) { g.call = 9 + r() * 34; if (g.kind === SP.tern && g.distance < 80 && this.chatter < 0) { this.chatter = r() < 0.3 ? 1 + r() : 6 + r() * 14; this.say(g, 'tern', 0.5 + 0.5 * r(), 0.94 + 0.12 * r()); } }
  }

  /** Is there nothing but water under the way of a glider during its n-th dive, which begins at time t? Looked up once per dive. */
  private open(g: Glider, n: number, t: number) {
    if (g.dive === n) return g.free; g.dive = n; g.free = true; const q = { x: 0, y: 0, z: 0 };
    for (let i = 0; i <= 50 && g.free; i++) { this.where(g, t + i * 0.1, q, false); g.free = this.sites.height(q.x, q.z) < 0.2; } return g.free;
  }
  /** Place of a glider at a time. `dive` false: as if it never went down to the water. */
  where(g: Glider, t: number, out: Point, dive = true) {
    if (g.ring) {
      const o = this.o; onRing(g.ring, g.s0 + g.drift * t, o); const a = g.a0 + g.w * t, r = g.r * (1 + 0.22 * Math.sin(0.09 * t + g.k)), u = Math.cos(a) * r * 1.35, v = Math.sin(a) * r;
      const over = o.y; out.x = o.x + o.dx * u - o.dz * v; out.z = o.z + o.dz * u + o.dx * v; out.y = o.y + g.h + 1.6 * Math.sin(0.31 * t + g.k) + 0.7 * Math.sin(0.83 * t + g.k * 2);
      // now and then one drops to the water after a fish and swings up again
      if (dive && g.dips) { const T = 23 + (g.k % 9), n = Math.floor((t + g.k * 3) / T), k = (t + g.k * 3 - n * T) / 5; if (k < 1 && this.open(g, n, n * T - g.k * 3)) { const low = 0.55, s = Math.sin(Math.PI * k) ** 3; out.y += (low - out.y) * s * clamp((g.ring.clear + 0.6 - over) * 2, 0, 1); } }
    } else { const c = g.s0 + g.drift * t, a = g.a0 + g.w * t; out.x = 185 + 235 * Math.cos(c) + g.r * Math.cos(a); out.z = -10 + 150 * Math.sin(c * 1.31) + g.r * Math.sin(a); out.y = g.h + 9 * Math.sin(0.045 * t + g.k); }
    return out;
  }
  private glide(dt: number, player: Player) {
    const p = this.p, t = this.time;
    for (const g of this.gliders) {
      const q = g.pose, sp = SPECIES[g.kind]; this.where(g, t, p); g.distance = Math.hypot(p.x - player.x, p.y - player.y, p.z - player.z); g.ear[0] = q.x = p.x; g.ear[1] = p.y; g.ear[2] = q.z = p.z; q.y = p.y; if (g.distance > sp.far) { q.seen = 0; continue; }
      const x = p.x, y = p.y, z = p.z, e = 0.12; this.where(g, t + e, p); const vx = (p.x - x) / e, vy = (p.y - y) / e, vz = (p.z - z) / e, flat = Math.hypot(vx, vz); this.where(g, t - e, p); const ax = vx - (x - p.x) / e, az = vz - (z - p.z) / e, side = (ax * -vz + az * vx) / (flat * e || 1);
      q.yaw = Math.atan2(-vz, vx); q.pitch = clamp(Math.atan2(vy, flat) * 0.8, -0.9, 0.6); q.roll = clamp(Math.atan(side / 9.8), -1.1, 1.1);
      const wave = Math.sin(t * 0.7 + g.k * 5) + Math.sin(t * 0.43 + g.k), climbing = clamp(vy * 0.5, 0, 1), on = sp.id === 'frigate' ? clamp((wave - 1.75) * 5, 0, 1) : clamp(0.6 + wave * 0.9 + climbing, 0.04, 1);
      q.beat = sp.stroke * on * (0.85 + 0.25 * climbing); q.hold = sp.hold; q.phase = (t * sp.beat * TAU * (0.96 + 0.08 * ((g.k * 7) % 1)) + g.k) % TAU; if (dt === 0) q.phase = g.k;
    }
  }

  /** Hands everything that can be seen to the renderer. `view` = position and direction of the camera, `scale` = pixels per metre at one metre. */
  draw(flock: Flock, view: { x: number; y: number; z: number; fx: number; fy: number; fz: number }, scale: number, lod: number) {
    const one = (kind: number, p: Pose, aloft: boolean) => {
      const s = SPECIES[kind], dx = p.x - view.x, dy = p.y - view.y, dz = p.z - view.z, d = Math.hypot(dx, dy, dz); if (d > s.far) return;
      if (d > 9 && dx * view.fx + dy * view.fy + dz * view.fz < d * 0.45) return;
      const size = (s.size * scale) / Math.max(0.3, d); p.seen = clamp((s.far - d) / (s.far * 0.12), 0, 1); 
      // thin wings slip between the pixels: what flies far away is drawn a little larger
      const own = p.size; if (aloft) p.size = own * (1 + 0.55 * clamp((42 - size) / 30, 0, 1)); flock.add(kind, size * lod > 85 ? 0 : size * lod > 13 ? 1 : 2, p); p.size = own;
    };
    for (const b of this.birds) one(b.kind, b.pose, b.state === 'fly'); for (const g of this.gliders) one(g.kind, g.pose, true);
  }
}
