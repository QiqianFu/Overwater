import type { Rect } from '../../../world/geo';
import type { CollisionWorld } from '../../../world/physics';
import type { Action, Look } from '../types';
import type { Route } from './net';
import { Person, type Body } from './person';

/** A buggy as people see it. */
export interface Vehicle { rect: Rect; yaw: number; speed: number; /** Seconds that people have kept it waiting. */ waits?: number }
export interface Around { bodies: readonly Body[]; cars: Vehicle[]; player: Body | null; physics: CollisionWorld }
/** What to do at a stop: which way to look, at which side of the way to stand, and for how long. */
export interface Stop { action: Action; seconds: number; angle: number; o: number }

const LANE = 0.75, NEED = 0.62;

/** Somebody on a route: `s` metres along it and `o` metres to the left of it. */
export class Walker extends Person implements Body {
  x = 0; z = 0; vx = 0; vz = 0; r = 0.24; s = 0; o = 0; want = 0; pace = 1; v = 0; private k = 0; private hold = 0; private quick = 0.5; private wait = Math.random() * 0.12;
  /** What is left of a jump between two routes; it fades out. */
  private ex = 0; private ez = 0; private px = 0; private pz = 0;
  constructor(look: Look, name: string, lines: string, public party: Party) { super(look, name, lines); }

  private seek(t: Route) { let k = Math.min(this.k, t.n - 2); while (k < t.n - 2 && t.at[k + 1] <= this.s) k++; while (k > 0 && t.at[k] > this.s) k--; this.k = k; return k; }
  /** Puts this person on a route. After the first time the way there is walked, not jumped. */
  enter(t: Route, s: number, o: number, first: boolean) {
    const x = this.px, z = this.pz; this.s = s; if (!first) o = (x - t.x[0]) * t.lx[0] + (z - t.z[0]) * t.lz[0]; this.o = this.want = o; this.k = 0; this.ex = this.ez = 0; this.place(t); if (!first) { this.ex = x - this.px; this.ez = z - this.pz; const L = Math.hypot(this.ex, this.ez); if (L > 8) this.ex = this.ez = 0; } this.px += this.ex; this.pz += this.ez; this.x = this.px; this.z = this.pz;
  }
  private place(t: Route) {
    const k = this.seek(t), d = t.at[k + 1] - t.at[k], u = d > 1e-4 ? Math.max(0, Math.min(1, (this.s - t.at[k]) / d)) : 0, l = t.l[k] + (t.l[k + 1] - t.l[k]) * u, r = t.r[k] + (t.r[k + 1] - t.r[k]) * u;
    this.o = Math.max(-r, Math.min(l, this.o));
    this.px = t.x[k] + (t.x[k + 1] - t.x[k]) * u + (t.lx[k] + (t.lx[k + 1] - t.lx[k]) * u) * this.o; this.pz = t.z[k] + (t.z[k + 1] - t.z[k]) * u + (t.lz[k] + (t.lz[k + 1] - t.lz[k]) * u) * this.o; this.position.y = t.y[k] + (t.y[k + 1] - t.y[k]) * u;
  }

  step(dt: number, t: Route, aim: number, cruise: number, a: Around, near: boolean) {
    if ((this.wait -= dt) <= 0) { this.wait += Math.max(0.12, dt); this.think(t, a); }
    if (this.hold > 0) this.hold -= dt;
    const s0 = this.s, o0 = this.o, ex0 = this.ex, ez0 = this.ez, gap = aim - this.s, wish = Math.max(0, Math.min(cruise * 1.45, cruise + gap * 0.9)) * this.pace, walking = this.party.state === 'walk';
    const v = walking ? wish : gap > 0.12 ? Math.min(0.9, gap * 1.2) * this.pace : 0; this.v += Math.max(-3 * dt, Math.min(1.6 * dt, v - this.v)); if (this.v < 0.02 && v === 0) this.v = 0;
    this.s = Math.max(0, this.s + (this.shy && this.v < 0.05 ? -0.35 : this.v) * dt); if (this.s > t.length) this.s = this.party.loop ? this.s - t.length : t.length;
    const side = Math.max(this.quick, 0.12 + this.v * 0.45) * dt, d = this.want - this.o; this.o += Math.abs(d) < side ? d : Math.sign(d) * side;
    const L = Math.hypot(this.ex, this.ez); if (L > 0) { const f = Math.max(0, 1 - (Math.min(1.1, 0.25 + this.v) * dt) / L); this.ex *= f; this.ez *= f; }
    this.place(t); this.px += this.ex; this.pz += this.ez;
    // nobody walks into a buggy, whatever the plan was
    if (this.hits()) { // perhaps only the step aside or only the step ahead is possible
      const s1 = this.s, o1 = this.o, put = (s: number, o: number) => { this.s = s; this.o = o; this.place(t); this.px += this.ex; this.pz += this.ez; };
      put(s1, o0); if (this.hits()) { put(s0, o1); this.v = 0; if (this.hits()) { this.s = s0; this.o = o0; this.ex = ex0; this.ez = ez0; this.px = this.x; this.pz = this.z; } }
    }
    const mx = this.px - this.x, mz = this.pz - this.z; this.x = this.px; this.z = this.pz; this.vx = mx / dt; this.vz = mz / dt; const moved = Math.hypot(this.vx, this.vz);
    this.speed += (moved - this.speed) * Math.min(1, dt * 10); if (moved < 0.03 && this.speed < 0.15) this.speed = 0;
    this.position.x = this.x; this.position.z = this.z; if (near) this.position.y = a.physics.floor(this.x, this.z, this.position.y + 0.3);
    if (moved > 0.4) this.turn(Math.atan2(mx, mz), dt, 4);
    this.face.set(this.x, this.position.y + 1.58, this.z);
  }

  /** Where to walk within the width of the way, and how fast: a few times per second. */
  private think(t: Route, a: Around) {
    const { party } = this, k = this.k, e = Math.min(t.n - 1, k + 3); let l = t.l[k], r = t.r[k]; for (let i = k + 1; i <= e; i++) { l = Math.min(l, t.l[i]); r = Math.min(r, t.r[i]); }
    let room = l + r; for (let i = e + 1; i <= Math.min(t.n - 1, k + 7); i++) room = Math.min(room, t.l[i] + t.r[i]);
    const lx = t.lx[k], lz = t.lz[k], fx = -lz, fz = lx, me = party.members.indexOf(this), stop = party.state === 'stop' || t.length - this.s < 4 ? party.stop : null;
    // on wide ways people keep to the right, as the buggies do
    let base = stop ? stop.o : -Math.min(party.lane, r * 0.75), file = party.members.length < 2 || room < 0.8;
    this.pace = 1; this.quick = 0.5; let o = this.o, best = 9, dodge = false; if (!me) party.jam = null; this.guards.length = 0; this.shy = false;
    for (let i = a.player ? -1 : 0; i < a.bodies.length; i++) {
      const b = i < 0 ? a.player! : a.bodies[i]; if (b === (this as Body)) continue;
      const dx = b.x - this.x, dz = b.z - this.z; if (dx > 5 || dx < -5 || dz > 5 || dz < -5) continue; const along = dx * fx + dz * fz, lat = dx * lx + dz * lz; if ((b as Walker).party === party) { if (me > party.members.indexOf(b as Walker) && along > -0.3 && along < 0.55 && Math.abs(lat) < 0.42) { this.pace = 0; this.shy = true; } continue; }
      const closing = this.v - (b.vx * fx + b.vz * fz), need = NEED + (i < 0 ? b.r - .08 : 0); if (party.squeeze > 0 && i >= 0) continue;
      if (along < -0.2 || along > Math.min(4.8, 1 + Math.max(0, closing) * 2)) continue;
      if (closing > 0.6 && party.members.length > 1 && l + r < 2.4) party.narrow = 2;
      if (along > 0 && along < 0.45 && Math.abs(lat) < 0.42) this.shy = true;
      if (Math.abs(lat) < 0.5 && along < 1.4 && along > 0) this.pace = Math.min(this.pace, Math.max(0, (along - 0.62) / 0.75));
      if (Math.abs(lat) >= need || along >= best || (closing <= 0.05 && along > 0.7)) continue;
      best = along; dodge = true; const at = this.o + lat, right = at - need, left = at + need, mine = lat >= 0 ? right : left, other = lat >= 0 ? left : right;
      o = mine >= -r && mine <= l ? mine : other >= -r && other <= l ? other : mine;
    }
    for (const c of a.cars) {
      const dx = this.x - c.rect.x, dz = this.z - c.rect.z, reach = 4.6 + Math.abs(c.speed) * 2.6; if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      const s = Math.sin(c.yaw), q = Math.cos(c.yaw);
      if (Math.abs(c.speed) < 0.1) { // a standing buggy is an obstacle like any other, only larger
        const along = -dx * fx - dz * fz, lat = -dx * lx - dz * lz, need = Math.abs(lx * s + lz * q) * 1.8 + Math.abs(lx * q - lz * s) * 0.65 + 0.42, long = Math.abs(fx * s + fz * q) * 1.8 + Math.abs(fx * q - fz * s) * 0.65 + 0.3;
        if (Math.abs(along) < long + 2) this.guards.push(c); if (Math.abs(lat) >= need || along < -long - (party.state === 'stop' ? 2.6 : 0) || along > long + 3.6) continue;
        if (Math.abs(dx * s + dz * q) < 2.1 && Math.abs(dx * q - dz * s) > 0.5) { // beside it: walk on, with elbow room where there is any
          const u = dx * q - dz * s, dot = lx * q - lz * s; dodge = true; this.quick = 1; o = Math.abs(dot) > 0.4 ? this.o + (Math.sign(u) * 1.02 - u) / dot : this.o; if (o < -r - 0.3 || o > l + 0.3) party.jam = c; continue;
        }
        const at = this.o + lat, right = at - need, left = at + need, mine = lat >= 0 ? right : left, other = lat >= 0 ? left : right, fits = (v: number) => v >= -r && v <= l;
        dodge = true; party.narrow = 2; o = fits(mine) || (Math.abs(along) < long + 0.3 && Math.abs(lat) > 0.3) ? mine : fits(other) ? other : mine; if (!fits(o)) { party.jam = c; if (along > 0) this.pace = Math.min(this.pace, Math.max(0, along - long - 0.4)); } continue;
      }
      const u = dx * q - dz * s, w = dx * s + dz * q, dot = lx * q - lz * s;
      if (Math.abs(w) < 3.5) this.guards.push(c);
      if (w > (c.speed > 0 ? reach : 4.6) || w < -(c.speed < 0 ? reach : 4.6) || Math.abs(u) > 1.9) continue;
      if (Math.abs(dot) < 0.5) { // it crosses the way: wait until it has passed
        const ahead = -dx * fx - dz * fz; if (ahead > 0 && ahead < 5) this.pace = Math.min(this.pace, Math.max(0, (ahead - 2.4) / 2)); continue;
      }
      const hint = u >= 0 ? 1 : -1; let pick = o, score = -Infinity, gap = 0;
      for (const g of [hint, -hint]) { const at = Math.max(-r, Math.min(l, this.o + (g * 1.32 - u) / dot)), clear = Math.min(1.32, (u + (at - this.o) * dot) * g), n = clear * 3 - Math.abs(at - this.o) * 0.4 - (g !== hint && Math.abs(w) < 2.5 ? (Math.abs(u) > 0.35 ? 30 : 4) : 0); if (n > score) { score = n; pick = at; gap = clear; } }
      if (gap < 0.98 && Math.abs(w) < 7) party.jam = c;
      o = pick; dodge = true; this.quick = 1.3; party.narrow = 2; const away = Math.abs(u); if (away < 1.05 && Math.abs(w) < 4 && dx * fx + dz * fz < 0) this.pace = Math.min(this.pace, 0.25);
    }
    if (party.squeeze > 0) this.pace = Math.max(this.pace, 0.7);
    file ||= party.narrow > 0;
    if (dodge) { this.want = Math.max(-r, Math.min(l, o)); this.hold = 0.7; }
    else if (this.hold <= 0) {
      if (party.members.length > 1 && !file) { const c = Math.max(-r + 0.34, Math.min(l - 0.34, base)); base = c + (me === 1 ? 0.34 : -0.34); }
      // whoever falls back keeps to his side until he is really behind
      if (file && me > 0 && party.members[0].s - this.s < 0.6 && !stop) base = this.o;
      this.want = Math.max(-r, Math.min(l, base));
    }
    this.pair = file && me > 0 ? -0.95 * me : me > 1 ? -0.95 : 0;
  }
  private guards: Vehicle[] = []; get close() { return this.guards.length > 0; }
  /** Would the new place be inside a buggy, or deeper inside than the old one? */
  private hits() {
    const slack = this.party.squeeze > 0 ? 0.22 : 0; // who has been held up for long brushes past, but never through
    for (const g of this.guards) if (inside(g, this.px, this.pz, slack) < Math.min(-0.02, inside(g, this.x, this.z, slack)) && !aside(g, this.x, this.z, this.px, this.pz)) return true;
    return false;
  }
  /** Too close behind somebody: a small step back. */ private shy = false;
  /** Metres ahead of the leader at which this person should be. */
  pair = 0;
}

/** How far a point is outside a buggy and a hand's breadth around it; negative inside. */
function inside(c: Vehicle, x: number, z: number, slack = 0) { const dx = x - c.rect.x, dz = z - c.rect.z, s = Math.sin(c.yaw), q = Math.cos(c.yaw); return Math.max(Math.abs(dx * q - dz * s) - 0.76 + slack, Math.abs(dx * s + dz * q) - 1.96 + slack); }

/** Does a step lead more to the side of a buggy than towards its middle? Whoever stands before it must be able to leave. */
function aside(c: Vehicle, x: number, z: number, nx: number, nz: number) {
  const s = Math.sin(c.yaw), q = Math.cos(c.yaw), u = (x - c.rect.x) * q - (z - c.rect.z) * s, v = (x - c.rect.x) * s + (z - c.rect.z) * q, nu = (nx - c.rect.x) * q - (nz - c.rect.z) * s, nv = (nx - c.rect.x) * s + (nz - c.rect.z) * q;
  if (Math.abs(nu) > 0.7) return true; // along its side there is just room enough
  return Math.abs(nv) > 1.84 && Math.abs(nu) - Math.abs(u) > (Math.abs(v) - Math.abs(nv)) * 1.5;
}

/** One to three people who go the same way. */
export class Party {
  readonly members: Walker[] = []; route: Route | null = null; state: 'walk' | 'stop' = 'walk'; stop: Stop | null = null; loop = false;
  /** Seconds left at a stop; seconds until the next short halt; seconds in which they walk one behind the other. */
  left = 0; next = 30; narrow = 0; stuck = 0; /** Seconds in which they slip past somebody where there is no room, as on a narrow aisle. */ squeeze = 0; /** A buggy that they cannot let pass where they are. */ jam: Vehicle | null = null; /** Where they left the net to let somebody pass. */ off: { edge: number; k: number } | null = null; /** Seconds since a buggy began to press on them, and since one has kept them from moving. */ pressed = 0; blocked = 0; /** Seconds in which they do not mind another horn. */ warned = 0; lane = LANE; cruise = 1.25;
  /** Set when the route has been walked and the stay there is over. */
  done = false; /** The place they go to; nobody else chooses it meanwhile. */ goal: object | null = null; /** Time that has not been simulated yet. */ debt = 0;
  /** Stops along a closed round. */
  halts: (Stop & { s: number })[] = []; private halt = 0;

  start(route: Route, stop: Stop | null, first: boolean, s = 0) {
    this.route = route; this.stop = this.loop ? null : stop; this.state = 'walk'; this.done = false; this.stuck = 0; this.jam = null;
    const thin = first && Math.min(...route.l.subarray(0, 6)) + Math.min(...route.r.subarray(0, 6)) < 0.8, n = this.members.length;
    this.members.forEach((m, i) => m.enter(route, Math.min(route.length, s + (thin ? (n - 1 - i) * 0.95 : i > 1 ? 0 : first && n > 2 ? 0.95 : 0)), -this.lane * 0.6 + (i === 1 ? 0.66 : 0), first));
    if (this.loop) this.halt = this.halts.findIndex((h) => h.s > s + 0.2); if (this.halt < 0) this.halt = 0;
  }
  /** Whoever was cut off from the others, for example by a buggy, goes his own way from now on. */
  split(): Party | null {
    const lead = this.members[0], i = this.loop || this.state !== 'walk' ? -1 : this.members.findIndex((m) => m !== lead && lead.s - m.s > 3.4 && m.v < 0.1); if (i < 0) return null;
    const p = new Party(), [m] = this.members.splice(i, 1); p.lane = this.lane; p.cruise = this.cruise; p.next = this.next; p.route = this.route; p.stop = this.stop && { ...this.stop, o: this.stop.o * 0.4 }; p.off = this.off; p.jam = this.jam; m.party = p; p.members.push(m); return p;
  }
  /** Stands still for a while at the side of the way. */
  pause(stop: Stop) { this.state = 'stop'; this.stop = stop; this.left = stop.seconds; }

  update(dt: number, a: Around, near: boolean) {
    const t = this.route; if (!t) return; const lead = this.members[0], held = this.members.some((m) => m.talking > 0);
    if (this.narrow > 0) this.narrow -= dt; if (this.squeeze > 0) this.squeeze -= dt; else if (this.stuck > (this.loop ? 3 : 4.5) && !this.jam) this.squeeze = 3;
    if (this.state === 'walk') {
      const h = this.loop ? this.halts[this.halt] : null;
      if (held) { /* the way goes on after the conversation */ }
      else if (h) { const gap = h.s - lead.s; if ((gap < 0.25 && gap > -1) || (gap < -t.length + 1)) { this.pause(h); this.halt = (this.halt + 1) % this.halts.length; } }
      else if (lead.s >= t.length - 0.3 && !this.loop) { if (this.stop) this.pause(this.stop); else this.done = true; }
    } else if (!held) { this.left -= dt; if (this.left <= 0) { this.state = 'walk'; this.stop = null; if (!this.loop && lead.s >= t.length - 0.6) this.done = true; } }
    let slow = 1; for (const m of this.members) if (m !== lead && lead.s - m.s > 2.2) slow = Math.min(slow, lead.s - m.s > 3.6 ? 0 : 0.5);
    for (const m of this.members) {
      if (held || this.state === 'stop') m.step(dt, t, m.s, 0, a, near); else m.step(dt, t, m === lead ? m.s : lead.s + m.pair, this.cruise * slow, a, near);
      if (m.talking > 0) continue; const st = this.state === 'stop' && this.stop; m.action = m.speed > 0.12 || !st ? (m.speed > 0.12 ? 'walk' : 'stand') : st.action;
      if (st && m.speed < 0.2) {
        const o = this.members.length > 1 ? this.members[m === lead ? 1 : 0] : null, talk = st.action === 'talk' && o; m.turn(talk ? Math.atan2(o.x - m.x, o.z - m.z) : st.angle, dt, 2.4);
      }
    }
    this.blocked = this.members.some((m) => m.v < 0.1 && m.close) && (this.jam || this.state === 'walk') ? this.blocked + dt : 0; if (this.blocked > 3.5) { this.blocked = 0; this.squeeze = 2.5; }
    this.pressed = this.jam && this.members.some((m) => m.v < 0.15) ? this.pressed + dt : 0;
    this.stuck = this.state === 'walk' && !held && lead.v < 0.1 ? this.stuck + dt : 0;
  }
}
