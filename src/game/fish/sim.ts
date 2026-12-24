import { rng } from '../../spike/geometry';
import { smooth } from '../../world/geo';
import type { Habitat } from './habitat';
import type { Built } from './models';
import type { Reef } from './reef/reef';
import type { Shoal } from './render';
import type { Shade } from './shadows';
import type { Sea } from './sea';
import type { Species } from './species';

const TAU = Math.PI * 2, AREA = 64, GRID = 2, SPAN = 64;
export interface Threat { x: number; y: number; z: number; /** metres per second */ speed: number; /** 1 = a swimmer; a boat counts for more */ power: number; /** fixed reach in metres for a splash; 0 = by the shyness of each species */ reach: number }
/** A place where people look into the water: 1 = a favourite with residents and a route of large animals below it, less = a lighter version. */
export interface Favourite { x: number; z: number; weight: number }
export interface SimOptions { /** Most animals simulated at once. */ cap: number; /** Distance at which animals are gone from view; 0 puts the sea to sleep. */ far: number; lod: number; /** Far animals use the coarsest model instead of the middle one. */ coarse?: boolean }

/** A group of one species with a home. Far from the player it is only this record: its centre follows a fixed path. */
export class School {
  fish: Fish[] | null = null;
  /** Members that were caught and kept. */
  gone = new Set<number>();
  /** Radius of the path, and its shape. */
  roam = 0; rate = 0; private turn = 0; private squash = 1; private start = 0; private wobble = 0;
  cx = 0; cz = 0; hx = 0; hz = 0;
  /** How far the whole school has drifted from its path, towards somebody who stands over the water. */
  ox = 0; oz = 0;
  /** On the outer reef: lives below the rock of a cave or an arch, and how high above the bed its animals keep (0 = by their species). */
  under = false; keep = 0;
  /** Its animals lie on the bed most of the time, like a shark asleep in a cave. */
  rests = false;
  /** The path is a figure of eight that crosses the home point twice per round, instead of a loop around it. */
  cross = false;
  constructor(readonly si: number, readonly sp: Species, readonly x: number, readonly z: number, readonly count: number, readonly seed: number) { this.cx = x; this.cz = z; }
  shape(roam: number, r: () => number) { this.roam = roam; this.turn = r() * TAU; this.squash = 0.35 + 0.5 * r(); this.start = r() * TAU; this.wobble = r() * TAU; this.rate = roam > 0.5 ? (this.sp.cruise * 0.55) / roam : 0; }
  /** Where the centre is at a time, and (hx, hz) the direction it moves in. */
  at(t: number) {
    const a = this.start + this.rate * t, x = this.cross, R = this.roam * (x ? 1 : 1 + 0.22 * Math.sin(3 * a + this.wobble)), u = (x ? Math.sin(a) : Math.cos(a)) * R, v = (x ? Math.sin(2 * a) * 0.5 : Math.sin(a)) * R * this.squash, c = Math.cos(this.turn), s = Math.sin(this.turn);
    this.cx = this.x + u * c - v * s + this.ox; this.cz = this.z + u * s + v * c + this.oz;
    const du = x ? Math.cos(a) : -Math.sin(a), dv = (x ? Math.cos(2 * a) : Math.cos(a)) * this.squash, L = Math.hypot(du, dv) || 1; this.hx = (du * c - dv * s) / L; this.hz = (du * s + dv * c) / L;
  }
}

export type Mode = 'school' | 'flee' | 'peck' | 'curious' | 'bait' | 'lie';
export class Fish {
  x = 0; y = 0; z = 0; yaw = 0; pitch = 0; roll = 0; bend = 0; speed = 0; vy = 0; phase = 0;
  fear = 0; seen = 0; mode: Mode = 'school'; timer = 0; leaving = false;
  /** Set by whoever moves the fish instead of the simulation: a line or a hand. */
  held = false;
  /** Desired heading, speed and height, renewed every few frames. */
  wantYaw = 0; wantSpeed = 0; wantY = 0;
  tx = 0; ty = 0; tz = 0; fromX = 0; fromZ = 0;
  /** Seconds for which it keeps the heading that took it off an obstacle. */
  bumped = 0;
  /** Place in the school relative to its centre, as a share of its radius, and where in the water column it likes to be. */
  ox: number; oz: number; level: number; tick: number; next = -1; floor = 0; ceil = 0; top = 0; dt = 0;
  /** Height of the sea above this fish; the waves are much longer than its next step. */
  surf = 0;
  constructor(readonly school: School, readonly member: number, readonly size: number, r: () => number) {
    const a = r() * TAU, d = Math.sqrt(r()); this.ox = Math.cos(a) * d; this.oz = Math.sin(a) * d; this.level = r(); this.tick = Math.floor(r() * 4); this.phase = r() * TAU; this.timer = 2 + r() * 8;
  }
  get sp() { return this.school.sp; }
  get si() { return this.school.si; }
}

/**
 * Every animal in the sea. Schools are spread over the habitats once, from the real depth, coral, shade and distance to
 * the beach. Only schools near the player hold fish that are simulated one by one; these steer by separation, alignment
 * and cohesion with their neighbours (found through a grid), keep to their part of the water column, feed, rest, flee and
 * come to look.
 */
export class Sim {
  readonly schools: School[] = [];
  readonly fish: Fish[] = [];
  readonly anemones: { x: number; z: number }[] = [];
  threats: Threat[] = [];
  /** Where a bait hangs, if any, and the fish that have come for it. */
  bait: { x: number; y: number; z: number } | null = null; readonly keen: Fish[] = [];
  /** The swimmer, for animals that come to look: null when nobody is in the water. */
  swimmer: { x: number; y: number; z: number; speed: number } | null = null;
  /** A spot on the water below somebody who stands on a deck or a jetty: fish that live around piles drift there, as they do
   *  wherever guests feed them. */
  gather: { x: number; z: number } | null = null;
  time = 0;
  readonly info = { schools: 0, active: 0, fish: 0, drawn: 0, clamps: 0, shallow: 0, solid: 0 };
  private byArea = new Map<number, School[]>(); private active: School[] = [];
  private head = new Int16Array(SPAN * SPAN); private gx = 0; private gz = 0;
  private r = rng(20261222); private frame = 0; private scan = 0;
  private half: number[]; private wide: number[]; private flat: boolean[];
  reef!: Reef;

  constructor(private habitat: Habitat, private sea: Sea, built: Built[], readonly options: SimOptions, favourites: Favourite[] = [], private gardens: { x: number; z: number }[] = []) {
    this.half = built.map((b) => b.model.halfHeight); this.wide = built.map((b) => b.model.halfWidth); this.flat = built.map((b) => b.species.shape.kind === 'top');
    this.populate(built.map((b) => b.species), favourites);
  }

  private populate(species: Species[], favourites: Favourite[]) {
    const h = this.habitat, e = h.extent, r = rng(7151), C = 16;
    for (let z = e.z0 + C; z < e.z1 - C; z += C) for (let x = e.x0 + C; x < e.x1 - C; x += C) {
      // every square draws from numbers of its own, so that a change to the sea bed in one place does not reshuffle the fish everywhere else
      const rc = rng((Math.imul(Math.round(x), 73856093) ^ Math.imul(Math.round(z), 19349663) ^ 7151) >>> 0);
      if (-h.ground(x + C / 2, z + C / 2) < 0.2 && -h.ground(x, z) < 0.2) continue;
      species.forEach((sp, si) => {
        // a few spots in the square: the best of them becomes the home
        let best = 0, bx = 0, bz = 0;
        for (let n = 0; n < 4; n++) {
          const px = x + rc() * C, pz = z + rc() * C, outer = h.beyond(px, pz) > 1.5 ? h.rock(px, pz) * (0.35 + 0.65 * h.rich(px, pz)) : 0; let d = -h.ground(px, pz);
          // on the wall of the outer reef the fish of the reef live at any depth: they keep to the rock, not to the bottom of the sea
          if (outer > 0.3 && sp.likes.reef >= 0.5 && d > sp.depth[1] && d < 24) d = sp.depth[1];
          if (d < sp.depth[0] || d > sp.depth[1]) continue;
          const patch = h.patch(px, pz), coral = Math.max(smooth(-0.02, 0.05, patch), 0.5 * smooth(0.3, 0.8, h.cover(px, pz)), outer), shade = sp.habit === 'cruise' || sp.habit === 'bed' ? h.beside(px, pz) : h.shade(px, pz), off = h.offshore(px, pz);
          if (sp.habit === 'home' && (patch < 0.03 || h.lane(px, pz))) continue;
          const beach = smooth(2, 8, off) * smooth(60, 25, off), rim = smooth(2.2, 4.5, d);
          const s = Math.min(1, sp.likes.reef * coral + sp.likes.sand * (1 - coral) * (1 - shade) + sp.likes.shade * smooth(0.3, 0.9, shade) + sp.likes.beach * beach + sp.likes.rim * rim);
          if (s > best) { best = s; bx = px; bz = pz; }
        }
        if (rc() > (sp.density * best * C * C) / 10000) return;
        const count = sp.school[0] + Math.floor(rc() * (sp.school[1] - sp.school[0] + 1));
        this.settle(new School(si, sp, bx, bz, count, Math.floor(rc() * 1e9)), sp.roam * (0.6 + 0.8 * rc()));
        if (sp.habit === 'home') this.anemones.push({ x: bx, z: bz });
      });
    }
    // Where people look down into the water, fish live on purpose: small ones in the shade of the piles, and large ones whose
    // rounds cross the spot, each on its own clock, so that now and then something special passes below.
    const add = (id: string, f: Favourite, count: number, roam: number, cross: boolean, off = 0) => {
      const si = species.findIndex((q) => q.id === id), sp = species[si], a = r() * TAU, x = f.x + Math.cos(a) * off, z = f.z + Math.sin(a) * off, d = -h.ground(x, z);
      if (si < 0 || d < sp.depth[0] * 1.08 || d > sp.depth[1]) return;
      const school = new School(si, sp, x, z, count, Math.floor(r() * 1e9)); school.cross = cross; this.settle(school, roam);
      // a route that found no room would turn into an animal that never leaves
      if (cross && school.roam <= 0.5) { this.schools.pop(); this.byArea.get(this.area(x, z))!.pop(); }
    };
    for (const f of favourites) {
      if (f.weight >= 1) {
        add('bluestripe_snapper', f, 13, 0, false); add('fry', f, 26, 2.5, false, 1); add('sweetlips', f, 2, 0, false, 1.5); add('batfish', f, 3, 3, false, 2);
        add('blacktip_shark', f, 2, 26, true); add('stingray', f, 1, 30, true); add('green_turtle', f, 1, 34, true); add('trevally', f, 3, 38, true);
      } else {
        if (r() < f.weight) add(r() < 0.5 ? 'bluestripe_snapper' : 'fry', f, 10 + Math.floor(r() * 8), 2, false, 1);
        if (r() < f.weight * 0.35) add(r() < 0.6 ? 'blacktip_shark' : 'stingray', f, 1, 24 + r() * 10, true);
      }
    }
    this.residents(species, r);
    this.info.schools = this.schools.length;
  }
  /** Who lives at the named places of the outer reef (src/world/reef/slope.ts). */
  private residents(species: Species[], r: () => number) {
    const h = this.habitat, put = (id: string, x: number, z: number, count: number, roam: number, o: { under?: boolean; rests?: boolean; keep?: number; cross?: boolean; shallow?: number } = {}) => {
      const si = species.findIndex((q) => q.id === id); if (si < 0 || h.ground(x, z) > -(o.shallow ?? 1.5)) return;
      const school = new School(si, species[si], x, z, count, Math.floor(r() * 1e9)); school.under = !!o.under; school.rests = !!o.rests; school.keep = o.keep ?? 0; school.cross = !!o.cross;
      school.shape(roam, rng(school.seed)); school.at(0); this.schools.push(school);
      const key = this.area(x, z), list = this.byArea.get(key); if (list) list.push(school); else this.byArea.set(key, [school]);
    };
    // the small gardens off the water villas: a pair or a handful of small fish that stay around each
    this.gardens.forEach((g, i) => { put(['butterflyfish', 'powder_blue_tang', 'moorish_idol'][i % 3], g.x, g.z, [2, 4, 2][i % 3], 1.2, { shallow: 0.9 }); if (i % 2) put('fry', g.x + 1, g.z, 14, 1.5, { shallow: 0.9 }); });
    for (const s of h.spots) {
      const [ox, oz] = s.out, at = (along: number, out: number): [number, number] => [s.x + ox * out - oz * along, s.z + oz * out + ox * along];
      if (s.kind === 'cave') {
        // a cloud of small silver fish in the dark, a shark asleep on the sand, sweetlips under the roof
        put('fry', ...at(0.5, -0.5), 40, 0, { under: true, keep: 1.6 }); put('fry', ...at(-1.5, 2.5), 28, 0, { under: true, keep: 1.2 });
        put('blacktip_shark', ...at(-1, -1.5), 1, 0, { under: true, rests: true }); put('sweetlips', ...at(2, 1), 3, 0, { under: true, keep: 1 }); put('bluestripe_snapper', ...at(0, 5.5), 14, 2.5, { keep: 1.5 });
      } else if (s.kind === 'arch') {
        put('bluestripe_snapper', s.x, s.z, 18, 0, { under: true, keep: 1.4 }); put('sweetlips', ...at(1.5, -1), 2, 0, { under: true, keep: 0.8 }); put('batfish', ...at(0, 9), 4, 3, { keep: 4 });
        put('yellowback_fusilier', ...at(0, 14), 26, 12); put('butterflyfish', ...at(5, 3), 2, 3, { keep: 1.5 });
      } else if (s.kind === 'station') {
        // around the coral head animals wait their turn: batfish above it, sweetlips beside it, jacks that come by
        put('batfish', s.x, s.z, 5, 1.2, { keep: 4.2 }); put('sweetlips', ...at(1.8, 1), 3, 0, { keep: 1.2 }); put('bluestripe_snapper', ...at(-3, 1), 12, 1.5, { keep: 2 });
        put('butterflyfish', ...at(1, -1.5), 2, 1.5, { keep: 3 }); put('moorish_idol', ...at(-1.5, 1.5), 3, 2, { keep: 3 }); put('powder_blue_tang', ...at(0, -3), 7, 3, { keep: 2 });
        put('trevally', s.x, s.z, 3, 20, { cross: true }); put('green_turtle', ...at(4, 4), 1, 14, { cross: true }); put('eagle_ray', ...at(0, 12), 2, 26, { cross: true });
      } else if (s.kind === 'bommie') {
        put('green_turtle', s.x, s.z, 1, 0, { rests: true }); put('bluestripe_snapper', ...at(3, s.radius - 1), 20, 0, { keep: 2 }); put('yellowback_fusilier', s.x, s.z, 30, 13);
        put('batfish', ...at(-4, 2), 3, 4, { keep: 5 }); put('butterflyfish', ...at(2, -3), 2, 3, { keep: 9 }); put('moorish_idol', ...at(-3, -2), 3, 4, { keep: 9 }); put('sweetlips', ...at(1, s.radius - 2), 2, 0, { under: true, keep: 0.8 });
        put('trevally', s.x, s.z, 4, 22, { cross: true });
      }
    }
  }
  /** Gives a school its path, shrunk until all of it lies in water of the right depth, and files it. */
  private settle(school: School, roam: number) {
    const h = this.habitat, sp = school.sp;
    for (let tries = 0; tries < 7 && roam > 0.5; tries++) {
      school.shape(roam, rng(school.seed)); let ok = true;
      for (let k = 0; k < 24 && ok; k++) { school.at((k / 24) * TAU / school.rate); const d = -h.ground(school.cx, school.cz); ok = d >= sp.depth[0] * 1.08 && d <= sp.depth[1] * 1.3 && h.inside(school.cx, school.cz, 20); }
      if (ok) break; roam *= 0.62;
    }
    if (roam <= 0.5) school.shape(0, rng(school.seed));
    school.at(0); this.schools.push(school);
    const key = this.area(school.x, school.z), list = this.byArea.get(key); if (list) list.push(school); else this.byArea.set(key, [school]);
  }
  private area(x: number, z: number) { return (Math.floor(x / AREA) + 512) * 4096 + Math.floor(z / AREA) + 512; }

  /** Lowest and highest point where the middle of this animal may be at a spot; the pair is empty where the water is too shallow for it. */
  private column(f: Fish, x: number, z: number) {
    const half = this.half[f.si] * f.size, g = this.habitat.ground(x, z), top = (f.top = this.reef.topAt(x, z));
    f.floor = g + top + (this.flat[f.si] ? half * 0.4 + 0.03 : half + 0.05); f.ceil = f.surf - half - 0.07;
    // rock overhead: an animal is either below it or above it
    const roof = this.habitat.roof(x, z), s = f.school;
    if (roof) { if (s.under || f.y < (roof.under + roof.top) / 2) f.ceil = Math.min(f.ceil, roof.under - half - 0.2); else f.floor = Math.max(f.floor, roof.top + half + 0.1); }
    else if (s.under && f.sp.habit !== 'cruise') f.ceil = Math.min(f.ceil, f.floor + 2.5); // who lives in a cave does not rise to the surface before its mouth
    // the fish of the reef stay near the rock where the sea is deep
    if (s.keep) f.ceil = Math.min(f.ceil, Math.max(f.floor + 0.3, g + s.keep + 1.2)); else if (f.sp.habit !== 'cruise' && f.ceil - f.floor > 6) f.ceil = f.floor + 6;
    return f.ceil - f.floor;
  }
  /** Can this animal be at this spot? */
  open(f: Fish, x: number, z: number) {
    const h = this.habitat, keepFloor = f.floor, keepCeil = f.ceil, keepTop = f.top, w = this.wide[f.si] * f.size;
    // a wide animal needs room on both sides
    const ok = this.column(f, x, z) > 0.01 && !h.blocked(x, z) && h.inside(x, z, 6) && (w < 0.2 || !(h.blocked(x + w, z) || h.blocked(x - w, z) || h.blocked(x, z + w) || h.blocked(x, z - w)));
    f.floor = keepFloor; f.ceil = keepCeil; f.top = keepTop; return ok;
  }

  private wake(s: School) {
    const r = rng(s.seed), list: Fish[] = (s.fish = []); s.ox = s.oz = 0; s.at(this.time);
    for (let m = 0; m < s.count; m++) {
      const size = s.sp.size[0] + (s.sp.size[1] - s.sp.size[0]) * r() ** 1.6, f = new Fish(s, m, size, r);
      if (s.gone.has(m)) continue;
      let placed = false;
      for (const k of [1, 0.5, 0.2, 0]) {
        const x = s.cx + f.ox * s.sp.spread * k, z = s.cz + f.oz * s.sp.spread * k; f.surf = this.sea.height(x, z, this.sea.time());
        if (this.column(f, x, z) <= 0.02 || this.habitat.blocked(x, z)) continue;
        f.x = x; f.z = z; f.y = f.floor + (f.ceil - f.floor) * (s.sp.level[0] + (s.sp.level[1] - s.sp.level[0]) * f.level); placed = true; break;
      }
      if (!placed) continue;
      f.yaw = Math.atan2(-s.hz, s.hx) + (r() - 0.5) * (s.roam > 0.5 ? 0.6 : TAU); f.wantYaw = f.yaw; f.speed = s.sp.cruise * 0.5; f.wantY = f.y;
      list.push(f); this.fish.push(f);
    }
  }
  private sleep(s: School) {
    for (const f of s.fish!) { const i = this.fish.indexOf(f); if (i >= 0) this.fish.splice(i, 1); const k = this.keen.indexOf(f); if (k >= 0) this.keen.splice(k, 1); }
    s.fish = null;
  }

  /** Takes a fish out of the sea, for good when `keep` is set. */
  take(f: Fish, keep: boolean) {
    const i = this.fish.indexOf(f); if (i >= 0) this.fish.splice(i, 1);
    const k = this.keen.indexOf(f); if (k >= 0) this.keen.splice(k, 1);
    const list = f.school.fish, j = list ? list.indexOf(f) : -1; if (j >= 0) list!.splice(j, 1);
    if (keep) f.school.gone.add(f.member);
  }
  /** Puts a fish back: it darts off and finds its school again. */
  release(f: Fish, x: number, y: number, z: number, yaw: number) {
    f.held = false; f.leaving = false; f.x = x; f.z = z; f.yaw = f.wantYaw = yaw; f.fear = 1.3; f.mode = 'flee'; f.fromX = x - Math.cos(yaw); f.fromZ = z + Math.sin(yaw); f.speed = f.sp.burst * 0.6; f.seen = 1;
    f.surf = this.sea.height(x, z, this.sea.time()); this.column(f, x, z); f.y = Math.min(f.ceil, Math.max(f.floor, y));
    f.school.gone.delete(f.member);
    if (f.school.fish && !f.school.fish.includes(f)) { f.school.fish.push(f); this.fish.push(f); }
  }
  /** For the film: everybody asleep, and the clock that moves the schools at a given time, so that the same fish pass at every showing. */
  restage(time: number, seed = 20261222) { for (const s of this.schools) if (s.fish) this.sleep(s); this.time = time; this.scan = 0; this.frame = 0; this.r = rng(seed); this.keen.length = 0; this.bait = null; }
  /** Frightens everything within a radius, as a splash or a grab does. */
  scare(x: number, y: number, z: number, radius: number, strength = 1.2) {
    for (const f of this.fish) {
      if (f.held || f.sp.shy <= 0) continue;
      const d = Math.hypot(f.x - x, f.y - y, f.z - z); if (d > radius) continue;
      f.fear = Math.max(f.fear, strength * (1 - 0.5 * d / radius)); f.fromX = x; f.fromZ = z;
    }
  }

  private select(ex: number, ez: number) {
    const o = this.options, on = o.far > 0 ? o.far + 6 : -1, off = o.far > 0 ? o.far + 16 : -1, near: { s: School; d: number }[] = [];
    for (let i = this.schools.length - 1; i >= 0; i--) { const s = this.schools[i]; if (s.fish && Math.hypot(s.cx - ex, s.cz - ez) > off + s.sp.spread) this.sleep(s); }
    if (on < 0) { this.active.length = 0; this.info.active = 0; return; }
    const reach = on + 90;
    for (let az = Math.floor((ez - reach) / AREA); az <= Math.floor((ez + reach) / AREA); az++) for (let ax = Math.floor((ex - reach) / AREA); ax <= Math.floor((ex + reach) / AREA); ax++) {
      for (const s of this.byArea.get((ax + 512) * 4096 + az + 512) ?? []) {
        if (s.fish) continue;
        if (Math.hypot(s.x - ex, s.z - ez) > on + s.roam * 1.3 + 2) continue;
        s.at(this.time); const d = Math.hypot(s.cx - ex, s.cz - ez); if (d < on) near.push({ s, d });
      }
    }
    near.sort((a, b) => a.d - b.d);
    for (const { s } of near) { if (this.fish.length + s.count > o.cap) break; this.wake(s); }
    this.active.length = 0; for (const s of this.schools) if (s.fish) this.active.push(s);
    this.info.active = this.active.length;
  }

  update(dt: number, ex: number, ey: number, ez: number) {
    this.time += dt; this.frame++;
    const h = this.habitat, t = this.time, clock = this.sea.time();
    if ((this.scan -= dt) <= 0) {
      this.scan = 0.3;
      // far from any water nothing lives, so nothing is done
      if (this.fish.length || h.offshore(ex, ez) > -this.options.far - 140) this.select(ex, ez);
    }
    const fish = this.fish, n = fish.length; this.info.fish = n; if (!n) return;
    // neighbours are found through a grid of 2 m squares around the player
    const head = this.head; head.fill(-1); this.gx = ex - (SPAN * GRID) / 2; this.gz = ez - (SPAN * GRID) / 2;
    for (let i = 0; i < n; i++) {
      const f = fish[i], cx = Math.floor((f.x - this.gx) / GRID), cz = Math.floor((f.z - this.gz) / GRID);
      if (cx < 0 || cz < 0 || cx >= SPAN || cz >= SPAN) { f.next = -2; continue; }
      const k = cz * SPAN + cx; f.next = head[k]; head[k] = i;
    }
    const g = this.gather, ease = 1 - Math.exp(-dt / 6);
    for (const s of this.active) {
      let tx = 0, tz = 0; const sp = s.sp;
      if (g && !s.cross && sp.likes.shade >= 0.2 && sp.shy < 3 && sp.habit !== 'home') {
        // those within some 30 m come over, each school to its own spot around the place, if the water there suits them
        const a = (s.seed % 628) / 100, room = 1.2 + sp.spread, bx = s.cx - s.ox, bz = s.cz - s.oz, dx = g.x + Math.cos(a) * room - bx, dz = g.z + Math.sin(a) * room - bz, d = Math.hypot(dx, dz);
        if (d < 30) { tx = dx; tz = dz; const depth = -h.ground(bx + tx, bz + tz); if (depth < sp.depth[0] * 1.1 || depth > sp.depth[1]) { tx = s.ox; tz = s.oz; } }
      }
      s.ox += (tx - s.ox) * ease; s.oz += (tz - s.oz) * ease; s.at(t);
    }
    for (let i = n - 1; i >= 0; i--) {
      const f = fish[i], sp = f.sp;
      f.seen = f.leaving ? f.seen - dt * 1.5 : Math.min(1, f.seen + dt * 0.8);
      if (f.leaving && f.seen <= 0) { this.take(f, false); continue; }
      f.dt += dt; f.bumped -= dt;
      if (f.held) continue;
      f.surf = this.sea.height(f.x, f.z, clock);
      if ((this.frame + f.tick) % 4 === 0 || f.mode === 'flee') { this.steer(f, i, f.dt); f.dt = 0; }
      // turn, speed up and move
      let turn = f.wantYaw - f.yaw; turn -= Math.round(turn / TAU) * TAU;
      const quick = f.mode === 'flee' ? 2.6 : 1, rate = Math.max(-sp.turn * quick, Math.min(sp.turn * quick, turn * 4));
      f.yaw += rate * dt;
      f.speed += (f.wantSpeed - f.speed) * (1 - Math.exp(-dt * (f.wantSpeed > f.speed ? (f.mode === 'flee' ? 9 : 2.5) : 1.6)));
      const slow = Math.max(0.25, Math.cos(Math.min(1.4, Math.abs(turn)))), step = f.speed * slow * dt, nx = f.x + Math.cos(f.yaw) * step, nz = f.z - Math.sin(f.yaw) * step;
      const fl = f.floor, ce = f.ceil, tp = f.top;
      if (this.column(f, nx, nz) > 0.01 && !h.blocked(nx, nz)) { f.x = nx; f.z = nz; }
      else {
        if (f.ceil - f.floor <= 0.01) this.info.shallow++; else this.info.solid++;
        // something solid or too shallow: slide along it if possible, and turn away
        if (this.column(f, nx, f.z) > 0.01 && !h.blocked(nx, f.z)) f.x = nx; else if (this.column(f, f.x, nz) > 0.01 && !h.blocked(f.x, nz)) f.z = nz; else { f.floor = fl; f.ceil = ce; f.top = tp; }
        if (f.bumped <= 0) { f.wantYaw = f.yaw + (f.member % 2 ? 1.5 : -1.5); f.bumped = 0.7; } f.speed *= 0.85; this.info.clamps++;
        this.column(f, f.x, f.z);
      }
      const climb = Math.max(-1.2, Math.min(1.2, (f.wantY - f.y) * 2.2)) * Math.max(0.25, Math.min(1.6, f.speed / (sp.cruise || 1)));
      f.vy += (climb - f.vy) * (1 - Math.exp(-dt * 4)); f.y += f.vy * dt;
      // over a coral head it rises fast but smoothly; the bare bed is a hard limit
      if (f.y < f.floor) { f.y = Math.max(f.floor - 0.3 * f.top, Math.min(f.floor, f.y + dt * 3 + (f.floor - f.y) * 0.3)); f.vy = Math.max(0, f.vy); }
      if (f.y > f.ceil) { f.y = f.ceil; f.vy = Math.min(0, f.vy); }
      const want = f.mode === 'peck' && f.timer < 3 ? -0.7 : Math.atan2(f.vy, Math.max(0.15, f.speed)) * 0.8;
      f.pitch += (Math.max(-0.9, Math.min(0.7, want)) - f.pitch) * (1 - Math.exp(-dt * 5));
      f.roll += (Math.max(-0.7, Math.min(0.7, -rate * 0.3 * Math.min(1, f.speed / (sp.cruise || 1)))) - f.roll) * (1 - Math.exp(-dt * 5));
      f.bend += (Math.max(-0.16, Math.min(0.16, rate * 0.06)) - f.bend) * (1 - Math.exp(-dt * 7));
      const beat = this.flat[f.si] ? sp.beat * (0.35 + 0.5 * f.speed) : Math.min(8, 0.7 + (sp.beat * 0.55 * f.speed) / f.size);
      f.phase = (f.phase + dt * TAU * beat) % TAU;
    }
  }

  private steer(f: Fish, index: number, dt: number) {
    const sp = f.sp, s = f.school, h = this.habitat, r = this.r, fish = this.fish;
    // 1. where the school wants this fish
    const still = s.roam <= 0.5; let sx = s.cx + f.ox * sp.spread, sz = s.cz + f.oz * sp.spread;
    // a place that a pile takes is nobody's place
    if (h.blocked(sx, sz)) { sx = f.x; sz = f.z; }
    let dx = sx - f.x, dz = sz - f.z; const away = Math.hypot(dx, dz);
    let speed = sp.cruise, wx = 0, wz = 0, level = sp.level[0] + (sp.level[1] - sp.level[0]) * f.level, ty = NaN;
    f.timer -= dt;
    if (away > sp.spread * 0.6) { const pull = Math.min(1, away / (sp.spread * 2 + 1)); wx += (dx / away) * pull * 1.5; wz += (dz / away) * pull * 1.5; speed *= 0.7 + Math.min(2.6, away / (sp.spread * 2 + 1.5)); }
    if (!still) { wx += s.hx * 0.8; wz += s.hz * 0.8; }
    else {
      // no journey: mill about, each fish on its own slow loop
      const a = this.time * (0.25 + 0.2 * f.level) + f.member * 2.4; wx += Math.cos(a) * 0.5; wz += Math.sin(a) * 0.5;
      if (away < sp.spread * 1.5 + 1) speed *= sp.habit === 'rest' ? 0.3 : sp.habit === 'hover' ? 0.5 : 0.75;
    }
    // 2. the neighbours: keep apart, swim the same way, stay together
    if (f.next !== -2) {
      const gx = Math.floor((f.x - this.gx) / GRID), gz = Math.floor((f.z - this.gz) / GRID), near = Math.max(0.22, f.size * 1.7), reach = Math.min(GRID, Math.max(0.9, sp.spread));
      let ax = 0, az = 0, cx = 0, cz = 0, px = 0, pz = 0, count = 0, alarm = 0;
      for (let j = Math.max(0, gz - 1); j <= Math.min(SPAN - 1, gz + 1); j++) for (let i = Math.max(0, gx - 1); i <= Math.min(SPAN - 1, gx + 1); i++) {
        for (let k = this.head[j * SPAN + i]; k >= 0; k = fish[k].next) {
          if (k === index) continue; const o = fish[k], ox = o.x - f.x, oz = o.z - f.z, d2 = ox * ox + oz * oz; if (d2 > reach * reach || d2 < 1e-8) continue;
          const d = Math.sqrt(d2), room = o.si === f.si ? near : (o.size + f.size) * 0.8;
          if (d < room && Math.abs(o.y - f.y) < room) { px -= (ox / d) * (1 - d / room); pz -= (oz / d) * (1 - d / room); }
          if (o.si !== f.si) { if (o.size > f.size * 3 && o.speed > 1.6 && d < 2.5 && sp.shy > 0) { f.fear = Math.max(f.fear, 0.9); f.fromX = o.x; f.fromZ = o.z; } continue; }
          ax += Math.cos(o.yaw); az -= Math.sin(o.yaw); cx += ox; cz += oz; count++; if (o.mode === 'flee') alarm++;
          if (count >= 7) break;
        }
      }
      if (count) {
        const tight = sp.school[1] > 8 ? 1 : 0.4, al = Math.hypot(ax, az) || 1;
        wx += (ax / al) * 0.9 * tight + (cx / count) * 0.35 * tight; wz += (az / al) * 0.9 * tight + (cz / count) * 0.35 * tight;
        if (alarm) f.fear += Math.min(0.5, alarm * 0.2) * dt * 4;
      }
      wx += px * 2.2; wz += pz * 2.2;
    }
    // 3. fright: whoever comes close and fast
    let danger = false;
    if (sp.shy > 0) for (const th of this.threats) {
      const d = Math.hypot(th.x - f.x, (th.y - f.y) * 0.7, th.z - f.z), reach = th.reach || sp.shy * th.power * (0.42 + 0.8 * Math.min(2.2, th.speed / 1.5));
      if (d < reach) { f.fear += dt * (0.9 + 3.2 * (1 - d / reach)) * (th.reach ? 4 : 1); f.fromX = th.x; f.fromZ = th.z; danger = true; }
      else if (d < reach * 1.4) danger = true;
      // nobody swims through the swimmer
      if (!th.reach && d < 0.75) { wx += ((f.x - th.x) / (d || 1)) * 2; wz += ((f.z - th.z) / (d || 1)) * 2; }
    }
    if (!danger) f.fear = Math.max(0, f.fear - dt * 0.3); f.fear = Math.min(1.6, f.fear);
    const me = this.swimmer;
    if (f.mode === 'flee') { if (f.fear < 0.3) f.mode = 'school'; }
    else if (f.fear > 0.75) { f.mode = 'flee'; const k = this.keen.indexOf(f); if (k >= 0) this.keen.splice(k, 1); }

    if (f.mode === 'flee') {
      let ex = f.x - f.fromX, ez = f.z - f.fromZ; const L = Math.hypot(ex, ez) || 1; ex /= L; ez /= L;
      // away from the danger, a little with the others, and not out of the home range for ever
      wx = wx * 0.35 + ex * 2.2; wz = wz * 0.35 + ez * 2.2;
      if (away > 22) { wx += (dx / away) * 1.5; wz += (dz / away) * 1.5; }
      speed = sp.burst * Math.min(1, 0.45 + f.fear * 0.5); level = sp.habit === 'home' ? 0 : Math.max(0.05, level - 0.25);
      if (sp.habit === 'home') { wx = dx * 4; wz = dz * 4; speed = sp.burst; }
    } else if (f.mode === 'peck') {
      // nose down at a coral head, then on to the next
      const d = Math.hypot(f.tx - f.x, f.tz - f.z);
      if (f.timer < 0 || !this.reef) f.mode = 'school';
      else if (d > 0.35) { wx = (f.tx - f.x) / d * 2; wz = (f.tz - f.z) / d * 2; speed = sp.cruise * 0.8; ty = f.ty + 0.25; f.timer = Math.max(f.timer, 3.2); }
      else { speed = 0.04; ty = f.ty + 0.1 + 0.04 * Math.sin(this.time * 7 + f.member); wx = Math.cos(f.yaw) + (f.tx - f.x); wz = -Math.sin(f.yaw) + (f.tz - f.z); }
    } else if (f.mode === 'curious') {
      if (!me || f.timer < 0 || me.speed > 1.9) { f.mode = 'school'; f.timer = 6 + r() * 10; }
      else {
        // circle the swimmer at arm's length and a little more
        const ring = 1.3 + 2.4 * (1 - sp.curious) + f.level, ox = f.x - me.x, oz = f.z - me.z, d = Math.hypot(ox, oz) || 1, side = f.member % 2 ? 1 : -1;
        wx = (-ox / d) * (d - ring) * 1.2 + (-oz / d) * side * 0.9; wz = (-oz / d) * (d - ring) * 1.2 + (ox / d) * side * 0.9; speed = sp.cruise * (d > ring + 2 ? 1.2 : 0.55); ty = me.y - 0.1 + (f.level - 0.5) * 0.5;
      }
    } else if (f.mode === 'bait') {
      const b = this.bait;
      if (!b || f.timer < 0) { f.mode = 'school'; f.timer = 4 + r() * 6; const k = this.keen.indexOf(f); if (k >= 0) this.keen.splice(k, 1); }
      else {
        // come up to the bait, then hang around it and dart at it
        const ox = f.x - b.x, oz = f.z - b.z, d = Math.hypot(ox, oz) || 1, ring = 0.18 + 0.5 * f.level + f.size * 0.5, side = f.member % 2 ? 1 : -1, dart = Math.sin(this.time * 1.7 + f.member * 2) > 0.55 ? 0.1 : ring;
        wx = (-ox / d) * (d - dart) * 2 + (-oz / d) * side * 0.5; wz = (-oz / d) * (d - dart) * 2 + (ox / d) * side * 0.5; speed = d > 1.5 ? sp.cruise * 1.3 : sp.cruise * 0.5 + 0.1; ty = b.y - 0.02 + (d > 1 ? -0.15 : 0);
      }
    } else if (f.mode === 'lie') {
      speed = 0; ty = -1e9; if (f.timer < 0) { f.mode = 'school'; f.timer = s.rests ? 5 + r() * 8 : 20 + r() * 40; }
    } else if (f.timer < 0) {
      f.timer = 5 + r() * 9;
      if (sp.habit === 'graze' && r() < 0.75) { const c = this.reef.pick(f.x, f.z, 3.5, r); if (c && this.open(f, c.x, c.z + c.r * 0.5)) { f.mode = 'peck'; f.tx = c.x + (r() - 0.5) * c.r; f.tz = c.z + (r() - 0.5) * c.r; f.ty = this.habitat.ground(f.tx, f.tz) + this.reef.topAt(f.tx, f.tz) + this.half[f.si] * f.size; f.timer = 6 + r() * 4; } }
      else if (s.rests ? r() < 0.9 : sp.habit === 'bed' && r() < 0.4) { f.mode = 'lie'; f.timer = s.rests ? 40 + r() * 60 : 8 + r() * 20; }
      else if (sp.curious > 0 && me && me.speed < 0.9 && r() < sp.curious && Math.hypot(me.x - f.x, me.z - f.z) < 9) { f.mode = 'curious'; f.timer = 10 + r() * 20; }
    }
    // a bait is noticed by those that take one, when they are really close and calm
    const b = this.bait;
    if (b && sp.rod > 0 && f.mode === 'school' && f.fear < 0.2 && this.keen.length < 5) {
      const d = Math.hypot(b.x - f.x, b.z - f.z);
      if (d < 7 && r() < dt * sp.rod * 0.5 * (1.15 - d / 7)) { f.mode = 'bait'; f.timer = 25 + r() * 25; this.keen.push(f); }
    }
    // 4. the way ahead: around piles, walls, coral that reaches the surface and water that gets too shallow
    let L = Math.hypot(wx, wz);
    if (L < 1e-4) { wx = Math.cos(f.yaw); wz = -Math.sin(f.yaw); L = 1; }
    let yaw = Math.atan2(-wz, wx); const look = Math.max(0.6, f.speed * 0.7 + f.size), close = Math.max(0.27, f.size * 0.6);
    const free = (y: number) => this.open(f, f.x + Math.cos(y) * close, f.z - Math.sin(y) * close) && this.open(f, f.x + Math.cos(y) * look, f.z - Math.sin(y) * look);
    if (f.bumped > 0 && f.mode !== 'flee') yaw = f.wantYaw;
    else if (speed > 0.02 && !free(yaw)) {
      const first = f.member % 2 ? 1 : -1; let found = false;
      for (const a of [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6]) if (free(yaw + a * first)) { yaw += a * first; found = true; break; }
      if (!found) { yaw += Math.PI; speed *= 0.5; }
      f.bumped = 0.35;
    }
    f.wantYaw = yaw; f.wantSpeed = speed * (0.9 + 0.2 * f.level);
    // 5. height: its share of the water column here and a little way ahead, so that it rises before a coral head
    const ax = f.x + Math.cos(yaw) * look, az = f.z - Math.sin(yaw) * look, half = this.half[f.si] * f.size, lift = this.flat[f.si] ? half * 0.4 + 0.03 : half + 0.05;
    const floor = Math.max(f.floor, h.ground(ax, az) + this.reef.topAt(ax, az) + lift, h.ground((ax + f.x) / 2, (az + f.z) / 2) + this.reef.topAt((ax + f.x) / 2, (az + f.z) / 2) + lift), ceil = f.ceil;
    const y = Number.isNaN(ty) ? floor + Math.max(0, ceil - floor) * level + 0.06 * Math.sin(this.time * 0.6 + f.member) * Math.min(1, ceil - floor) : ty;
    f.wantY = Math.max(floor + 0.01, Math.min(Math.max(floor + 0.01, ceil), y));
  }

  /** Fills the instance buffers: the detail level goes by distance and by the size of the animal. */
  draw(shoal: Shoal, ex: number, ey: number, ez: number, zoom: number, shade?: Shade, shadeRange = 0) {
    const o = this.options, far2 = (o.far + 2) ** 2, k = o.lod * zoom, h = this.habitat; let drawn = 0;
    for (const f of this.fish) {
      const d2 = (f.x - ex) ** 2 + (f.y - ey) ** 2 + (f.z - ez) ** 2; if (d2 > far2 || f.seen <= 0) continue;
      // two levels per species in a frame: a draw call costs more than the triangles it saves. The coarsest stands in on the low tier.
      const d = Math.sqrt(d2), sp = f.sp, level = d < (26 * f.size + 1.2) * k ? 0 : o.coarse ? 2 : 1, flat = this.flat[f.si];
      const go = Math.min(1.5, f.speed / (sp.cruise || 1));
      shoal.add(f.si, level, f.x, f.y, f.z, f.size, f.yaw, f.pitch, f.roll, f.bend * (flat ? 0.4 : 1), f.phase, sp.wave * (0.03 + 0.045 * go), f.seen, flat ? 0.45 + 0.55 * Math.min(1, go) : 0.35);
      drawn++;
      if (shade && d < shadeRange && shade.strength > 0) {
        // where the sun throws its shadow on the bed: fainter and softer the higher it swims
        const g0 = h.ground(f.x, f.z), up = f.y - g0, sx = f.x + shade.lean[0] * up, sz = f.z + shade.lean[1] * up, fade = Math.max(0, 1 - up / 3.2) * Math.min(1, (shadeRange - d) / 4) * f.seen;
        if (fade > 0.05 && h.shade(sx, sz) < 0.75) shade.add(sx, h.ground(sx, sz) + 0.025, sz, f.yaw, f.size * (flat ? 1.05 : 0.95) + up * 0.1, f.size * (flat ? this.wide[f.si] * 1.9 : 0.16 + this.half[f.si] * 0.9) + up * 0.1, shade.strength * fade, Math.max(0.1, 1 - up / 1.5));
      }
    }
    this.info.drawn = drawn;
  }

  /** For the tests: how many animals are out of the water, in the ground, inside something solid or not a number. */
  check() {
    const out = { fish: this.fish.length, dry: 0, buried: 0, inCoral: 0, inSolid: 0, broken: 0, lowest: Infinity, shallowest: Infinity };
    for (const f of this.fish) {
      if (f.held) continue;
      const half = this.half[f.si] * f.size, g = this.habitat.ground(f.x, f.z), top = this.reef.topAt(f.x, f.z), flat = this.flat[f.si];
      if (!Number.isFinite(f.x + f.y + f.z + f.yaw)) { out.broken++; continue; }
      const clear = f.y - (flat ? half * 0.4 : half) - g, under = this.sea.height(f.x, f.z, this.sea.time()) - f.y - half;
      if (under < 0) out.dry++; if (clear < 0) out.buried++; if (clear < top * 0.55) out.inCoral++; if (this.habitat.blocked(f.x, f.z)) out.inSolid++;
      out.lowest = Math.min(out.lowest, clear); out.shallowest = Math.min(out.shallowest, under);
    }
    return out;
  }
}
