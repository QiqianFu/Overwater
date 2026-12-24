import { rng } from '../../../spike/geometry';
import type { Route } from '../../people/life/net';
import { RULES } from '../types';
import { HALF, RANGE, WINDOW } from './fan';
import * as THREE from 'three/webgpu';
import { GUARDS, Squad, type Man, type Quarry } from './squad';
import type { Terrain } from './terrain';

// Simulations without pictures: how much of the island the guards search, how often and how evenly,
// and what happens to simple players who walk to the lobby.

export const ZONES = ['path', 'jetty', 'beach', 'garden', 'staff'] as const;
export type Zone = (typeof ZONES)[number];
const SIZE = 2;
/** Every place one can walk to from the ways of the island, in squares of two metres. */
export interface Area { x0: number; z0: number; w: number; h: number; cells: Int32Array; x: Float32Array; y: Float32Array; z: Float32Array; zone: Uint8Array; index: Int32Array }

const inside = (o: [number, number][], x: number, z: number) => { let c = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) if (o[i][1] > z !== o[j][1] > z && x < ((o[j][0] - o[i][0]) * (z - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) c = !c; return c; };

export function area(t: Terrain): Area {
  const { edges } = t.net, g = t.grid, { x0, z0, w, h } = g, staff = t.layout.density.find((d) => d.area === 'staff_village')?.points ?? [];
  const cells: number[] = []; for (let c = 0; c < w * h; c++) if (!Number.isNaN(g.level[c])) cells.push(c);
  const a: Area = { x0, z0, w, h, cells: Int32Array.from(cells), x: new Float32Array(cells.length), y: new Float32Array(cells.length), z: new Float32Array(cells.length), zone: new Uint8Array(cells.length), index: new Int32Array(w * h).fill(-1) };
  cells.forEach((c, n) => {
    a.index[c] = n; a.x[n] = x0 + ((c % w) + 0.5) * SIZE; a.z[n] = z0 + (Math.floor(c / w) + 0.5) * SIZE; a.y[n] = g.level[c];
    const near = t.nearest(a.x[n], a.z[n], a.y[n], 3.2), k = near ? edges[near.edge].kind : 'link';
    a.zone[n] = inside(staff as [number, number][], a.x[n], a.z[n]) ? 4 : k === 'pier' || k === 'spur' ? 1 : !near || k === 'link' ? 3 : k === 'beach' ? 2 : 0;
  });
  return a;
}

export interface Coverage {
  guards: number; minutes: number; cells: number; byZone: Record<Zone, { cells: number; in5: number; in10: number; never: number; gapMedian: number; gapP90: number; gapMax: number; duty: number; dutyMax: number }>;
  in5: number; in10: number; never: number;
  /** Guards within 60 metres of a place on a path, a jetty or the beach: mean, share of the time with none, with three or more, the most. */
  near: { mean: number; none: number; many: number; most: number };
  /** Time between two visits of the same place on the ways: median, and how regular they are (0 = like a clock, 1 = pure chance). */
  rhythm: { median: number; cv: number; within: number };
  /** Share of the time that a guard has a colleague within 20 metres. */
  bunched: number;
  /** Seconds for which a place on the ways stays unwatched, between two visits: the shortest tenth and the median. */
  window: { p10: number; median: number };
  /** For the map: seconds until first seen (-1 never), longest unseen stretch. */
  first: Float32Array; gap: Float32Array; visits: Uint16Array; walked: Uint16Array;
  /** Per square: guards within 40 metres on average, share of the time with one within 25 metres, share of the time in a light. */
  around: Float32Array; close: Float32Array; duty: Float32Array;
  /** Per place given as `spots` (somebody at a lock): share of the moments from which it stays dark for 4 s and for 1.6 s, times a minute a light comes by, and the longest wait for 4 dark seconds. */
  spots: { free: number; quick: number; passes: number; wait: number }[];
}

const pick = (v: number[], f: number) => (v.length ? [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * f))] : NaN);

/** Lets the guards patrol with nobody on the island and counts what their lights fall on. */
export function coverage(t: Terrain, a: Area, seed: number, minutes: number, count = GUARDS, spots: { x: number; y: number; z: number }[] = []): Coverage {
  const around = new Float32Array(a.cells.length), close = new Float32Array(a.cells.length), seenAt = new Int32Array(a.cells.length).fill(-1), dark: Uint8Array[] = spots.map(() => new Uint8Array(Math.ceil((minutes * 60) / 0.4) + 2)); let counts = 0;
  const squad = new Squad(t, { seen() {}, lost() {}, caught() {} }, count), nobody: Quarry = { x: 1e5, y: 0, z: 1e5, mode: 'away' }, n = a.cells.length;
  squad.start(seed, nobody);
  const first = new Float32Array(n).fill(-1), last = new Float32Array(n), gap = new Float32Array(n), since = new Float32Array(n), visits = new Uint16Array(n), lit = new Float32Array(n), walked = new Uint16Array(n), stamp = new Int32Array(n).fill(-1);
  const gaps: number[] = [], per: number[][] = []; let ticks = 0, bunch = 0, men = 0; const nearN: number[] = [], DT = 0.1, EVERY = 4, total = minutes * 60;
  for (let step = 0; squad.time < total; step++) {
    squad.update(DT, nobody); if (step % EVERY) continue; ticks++; const now = squad.time;
    for (const g of squad.men) {
      squad.refresh(g, WINDOW); const f = g.fan, i0 = Math.floor((f.x - RANGE - a.x0) / SIZE), i1 = Math.floor((f.x + RANGE - a.x0) / SIZE), j0 = Math.floor((f.z - RANGE - a.z0) / SIZE), j1 = Math.floor((f.z + RANGE - a.z0) / SIZE);
      const own = a.index[Math.floor((f.x - a.x0) / SIZE) + Math.floor((f.z - a.z0) / SIZE) * a.w]; if (own >= 0 && walked[own] < 65535) walked[own]++;
      for (let j = Math.max(0, j0); j <= Math.min(a.h - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(a.w - 1, i1); i++) {
        const c = a.index[i + j * a.w]; if (c < 0 || stamp[c] === step || !f.holds(a.x[c], a.y[c], a.z[c])) continue; stamp[c] = step;
        if (first[c] < 0) { first[c] = now; gap[c] = Math.max(gap[c], now); visits[c] = 1; since[c] = now; }
        else if (now - last[c] > 8) { gap[c] = Math.max(gap[c], now - last[c]); if (a.zone[c] !== 3) { gaps.push(now - last[c]); (per[c] ??= []).push(now - since[c]); } since[c] = now; visits[c]++; }
        last[c] = now; lit[c] += DT * EVERY;
      }
      men++; if (squad.men.some((o) => o !== g && o.position.distanceTo(g.position) < 20)) bunch++;
    }
    spots.forEach((p, i) => { dark[i][ticks] = squad.men.some((g) => Math.hypot(g.fan.x - p.x, g.fan.z - p.z) < RANGE && g.fan.holds(p.x, p.y, p.z)) ? 0 : 1; });
    if (ticks % 5 === 0) { counts++; for (const g of squad.men) { const p = g.position, i0 = Math.max(0, Math.floor((p.x - 40 - a.x0) / SIZE)), i1 = Math.min(a.w - 1, Math.floor((p.x + 40 - a.x0) / SIZE)), j0 = Math.max(0, Math.floor((p.z - 40 - a.z0) / SIZE)), j1 = Math.min(a.h - 1, Math.floor((p.z + 40 - a.z0) / SIZE));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = a.index[i + j * a.w]; if (c < 0) continue; const d = Math.hypot(a.x[c] - p.x, a.z[c] - p.z); if (d < 40) around[c]++; if (d < 25 && seenAt[c] !== ticks) { seenAt[c] = ticks; close[c]++; } } } }
    if (ticks % 12 === 0) for (let c = 0; c < n; c += 7) { if (a.zone[c] === 3) continue; let k = 0; for (const g of squad.men) if (Math.hypot(g.position.x - a.x[c], g.position.z - a.z[c]) < 60) k++; nearN.push(k); }
  }
  for (let c = 0; c < n; c++) gap[c] = Math.max(gap[c], total - (first[c] < 0 ? 0 : last[c]));
  const byZone = {} as Coverage['byZone']; let in5 = 0, in10 = 0, never = 0;
  ZONES.forEach((z, zi) => {
    const of: number[] = []; for (let c = 0; c < n; c++) if (a.zone[c] === zi) of.push(c);
    const g = of.map((c) => gap[c]), d = of.map((c) => lit[c] / total), share = (f: (c: number) => boolean) => of.filter(f).length / Math.max(1, of.length);
    byZone[z] = { cells: of.length, in5: share((c) => first[c] >= 0 && first[c] <= 300), in10: share((c) => first[c] >= 0 && first[c] <= 600), never: share((c) => first[c] < 0), gapMedian: pick(g, 0.5), gapP90: pick(g, 0.9), gapMax: g.reduce((x, y) => Math.max(x, y), 0), duty: d.reduce((x, y) => x + y, 0) / Math.max(1, d.length), dutyMax: d.reduce((x, y) => Math.max(x, y), 0) };
  });
  for (let c = 0; c < n; c++) { if (first[c] >= 0 && first[c] <= 300) in5++; if (first[c] >= 0 && first[c] <= 600) in10++; if (first[c] < 0) never++; }
  // how regular: for every place with at least four visits, the spread of the times between them
  const cvs: number[] = []; let hits = 0, all = 0;
  for (const v of per) { if (!v || v.length < 4) continue; const m = v.reduce((x, y) => x + y, 0) / v.length, sd = Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / v.length), med = pick(v, 0.5); cvs.push(sd / m); for (const x of v) { all++; if (Math.abs(x - med) < med * 0.3) hits++; } }
  for (let c = 0; c < n; c++) { around[c] /= counts; close[c] /= counts; lit[c] /= total; }
  const at = spots.map((_, i) => { const d = dark[i]; let free = 0, quick = 0, passes = 0, run = 0, wait = 0, longest = 0;
    for (let k = ticks; k >= 1; k--) { run = d[k] ? run + 1 : 0; if (run >= 10) { free++; wait = 0; } else longest = Math.max(longest, ++wait); if (run >= 4) quick++; if (!d[k] && d[k - 1]) passes++; }
    return { free: free / ticks, quick: quick / ticks, passes: passes / minutes, wait: longest * DT * EVERY }; });
  return {
    around, close, duty: lit, spots: at,
    guards: count, minutes, cells: n, byZone, in5: in5 / n, in10: in10 / n, never: never / n,
    near: { mean: nearN.reduce((x, y) => x + y, 0) / nearN.length, none: nearN.filter((k) => !k).length / nearN.length, many: nearN.filter((k) => k >= 3).length / nearN.length, most: nearN.reduce((x, y) => Math.max(x, y), 0) },
    rhythm: { median: pick(per.flat(), 0.5), cv: pick(cvs, 0.5), within: hits / Math.max(1, all) }, bunched: bunch / Math.max(1, men), window: { p10: pick(gaps, 0.1), median: pick(gaps, 0.5) }, first, gap, visits, walked,
  };
}

/** `bolt` sneaks like `cautious` and, once seen, runs straight for the lobby like `careless`. `walker` never runs; `careless` walks on whatever he sees and runs for the lobby once somebody is after him; `cautious` waits for lights to pass, runs past backs and runs away from chasers. */
export type Style = 'walker' | 'careless' | 'cautious' | 'bolt';
export interface Trip { style: Style; from: string; result: 'lobby' | 'caught' | 'late'; /** Reached the lobby with guards still after him. */ hot: boolean; seconds: number; seen: number; lost: number; chased: number; most: number; metres: number; stuck: number; snaps: number; ran: number; /** Seconds of the torch used to pass for one of the staff. */ lit: number }
const WALK = 2.4, RUN = 5.5;

/** A simple player on the ways of the island, from somewhere to the lobby. */
export function trip(t: Terrain, seed: number, from: { name: string; x: number; z: number }, to: { x: number; z: number }, given: Style, count = GUARDS, limit = 600, torch = 0): Trip {
  const style = given === 'bolt' ? 'cautious' : given, bolt = given === 'bolt';
  const random = rng(seed * 7919 + 13), out: Trip = { style: given, from: from.name, result: 'late', hot: false, seconds: 0, seen: 0, lost: 0, chased: 0, most: 0, metres: 0, stuck: 0, snaps: 0, ran: 0, lit: 0 };
  const note: string[] = ((globalThis as { TRACE?: string[] }).TRACE ??= []); let mood = '';
  const squad = new Squad(t, { seen: (g) => { out.seen++; const m = g as Man; note.push(`${style} ${from.name} t=${squad.time.toFixed(0)} seen by ${m.id}${m.ring ? ' (round)' : ''} was ${m.goal?.kind ?? '-'}${m.goal?.faces ? '/door' : ''} wait ${m.wait.toFixed(1)} turns ${m.turns.length} d=${Math.hypot(m.position.x - q.x, m.position.z - q.z).toFixed(1)} rel=${(Math.atan2(Math.sin(Math.atan2(q.x - m.position.x, q.z - m.position.z) - m.angle), Math.cos(Math.atan2(q.x - m.position.x, q.z - m.position.z) - m.angle))).toFixed(2)} bot ${mood}`); }, lost: () => out.lost++, caught: () => { out.result = 'caught'; } }, count);
  const a = t.nearest(from.x, from.z, t.physics.floor(from.x, from.z, 3), 40) ?? t.nearest(from.x, from.z, 1.6, 40), b = t.nearest(to.x, to.z, t.physics.floor(to.x, to.z, 3), 40);
  if (!a || !b) throw new Error(`no way from ${from.name}`);
  let route = t.net.route(a.edge, a.k, b.edge, b.k) as Route; if (!route) throw new Error(`no route from ${from.name}`);
  const q: Quarry = { x: route.x[0], y: route.y[0], z: route.z[0], mode: 'walk' }; squad.start(seed, q);
  let s = 0, k = 0, breath = 1, spent = false, held = 0, flee = 0, fled = false; const DT = 0.05, hold: { pending: { edge: number; k: number } | null } = { pending: null };
  const at = (d: number) => { let i = k; const w = Math.max(0, Math.min(route.length, d)); while (i < route.n - 2 && route.at[i + 1] <= w) i++; while (i > 0 && route.at[i] > w) i--; const u = (w - route.at[i]) / Math.max(1e-4, route.at[i + 1] - route.at[i]); return { i, x: route.x[i] + (route.x[i + 1] - route.x[i]) * u, y: route.y[i] + (route.y[i + 1] - route.y[i]) * u, z: route.z[i] + (route.z[i + 1] - route.z[i]) * u }; };
  /** Would a place be in somebody's light, or nearly? Walls are not counted: he keeps on the safe side. */
  const lit = (x: number, z: number, margin: number) => { for (const g of squad.men) { if (g.state === 'down') continue; const dx = x - g.position.x, dz = z - g.position.z, d = Math.hypot(dx, dz); if (d > RANGE + margin) continue; if (d < 1.5 || Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - g.angle), Math.cos(Math.atan2(dx, dz) - g.angle))) < HALF + 0.12 + margin * 0.07) return g; } return null; };
  const reroute = () => { // another way round: over a post somewhere to the side
    const posts = t.posts.filter((p) => p.kind !== 'garden' && !p.end && Math.hypot(p.x - q.x, p.z - q.z) > 25 && Math.hypot(p.x - q.x, p.z - q.z) < 90); if (!posts.length) return;
    const via = posts[Math.floor(random() * posts.length)], here = t.nearest(q.x, q.z, q.y, 10); if (!here) return;
    const one = t.net.route(here.edge, here.k, via.edge, via.k), two = t.net.route(via.edge, via.k, b.edge, b.k); if (!one || !two || one.length + two.length > route.length - s + 220) return;
    // walks the first part, then plans again from its end
    route = one; s = 0; k = 0; hold.pending = { edge: via.edge, k: via.k };
  };
  /** Off the way, out of a light that comes along it: a place beside it that he can walk to straight, best behind a corner. */
  let hide: { x: number; z: number; y: number; bx: number; by: number; bz: number; phase: 'go' | 'wait' | 'back'; t: number; from: Man } | null = null; const va = new THREE.Vector3(), vb = new THREE.Vector3();
  const cover = (from: Man) => { let best: { x: number; z: number; y: number } | null = null, score = 0; const gp = from.position, hx = Math.sin(from.angle), hz = Math.cos(from.angle);
    for (let a = 0; a < 16; a++) for (const r of [5, 8, 11, 14]) { const x = q.x + Math.sin(a * 0.3927) * r, z = q.z + Math.cos(a * 0.3927) * r; if (t.walk(q.x, q.z, q.y, x, z) < 1 || lit(x, z, 3) || lit((x + q.x) / 2, (z + q.z) / 2, 2) || Math.hypot(x - gp.x, z - gp.z) < Math.hypot(q.x - gp.x, q.z - gp.z) - 2) continue; const y = t.height;
      let near = Infinity; for (const g of squad.men) if (g.state !== 'down') near = Math.min(near, Math.hypot(g.position.x - x, g.position.z - z)); if (near < 7) continue;
      // beside the line he walks on, the further the better; out of his sight is best of all
      const dx = x - gp.x, dz = z - gp.z, off = Math.abs(dx * hz - dz * hx), unseen = !t.physics.clear(va.set(gp.x, gp.y + 1.2, gp.z), vb.set(x, y + 1.2, z), false);
      // not where the man of a lane turns his light to on his round: the gaps before the doors
      if (from.ring && from.ring.some((p) => Math.hypot(p.x - x, p.z - z) < 12.5 && t.physics.clear(va.set(p.x, p.y + 1.2, p.z), vb.set(x, y + 1.2, z), false))) continue;
      const v = Math.min(off, 9) + (unseen ? 6 : 0) + Math.min(near, 14) * 0.2 - r * 0.15; if (off > 4 && v > score) { score = v; best = { x, z, y }; } }
    return best; };
  const straight = (x: number, z: number, y: number, speed: number) => { const d = Math.hypot(x - q.x, z - q.z), m = Math.min(d, speed * DT); if (d > 1e-3) { q.x += ((x - q.x) / d) * m; q.z += ((z - q.z) / d) * m; out.metres += m; } if (d - m < 0.05) { q.y = y; return true; } q.y = t.physics.floor(q.x, q.z, q.y + 0.5); return false; };
  for (; squad.time < limit && out.result === 'late'; ) {
    const chased = squad.chasing > 0; let way = 1, speed = WALK, run = false;
    mood = hide ? `hide/${hide.phase}` : squad.chasing ? 'chased' : 'route';
    if (hide) { // beside the way: there, waiting, and back; if they come after him he runs back to the way first
      const urgent = hide.phase !== 'wait' && Math.hypot(hide.from.position.x - q.x, hide.from.position.z - q.z) < RANGE + 3, sprint = (chased || urgent) && !spent && breath > 0, v = sprint ? RUN : chased ? RULES.tired : WALK; hide.t += DT;
      if (chased && hide.phase !== 'back') { hide.phase = 'back'; // they are after him: to the nearest way that does not lead into their arms, and on from there
        const spot = t.nearest(q.x, q.z, q.y, 30, true), far = (x: number, z: number) => { let d = Infinity; for (const g of squad.men) if (g.chasing) d = Math.min(d, Math.hypot(g.position.x - x, g.position.z - z)); return d; };
        if (spot && (bolt || far(spot.x, spot.z) > far(hide.bx, hide.bz))) { hide.bx = spot.x; hide.by = spot.y; hide.bz = spot.z; const r = t.net.route(spot.edge, spot.k, b.edge, b.k); if (r) { route = r; s = 0; k = 0; hold.pending = null; } } }
      if (hide.phase === 'go') { if (straight(hide.x, hide.z, hide.y, v)) { hide.phase = 'wait'; hide.t = 0; } }
      else if (hide.phase === 'wait') { const g = hide.from, d = Math.hypot(g.position.x - q.x, g.position.z - q.z), f = at(s + 4);
        if (lit(q.x, q.z, 1.5)) { const c = cover(lit(q.x, q.z, 1.5)!); if (c && t.walk(c.x, c.z, c.y, hide.bx, hide.bz) === 1) { hide.x = c.x; hide.z = c.z; hide.y = c.y; hide.phase = 'go'; } else hide.phase = 'back'; }
        else if ((d > 19 || g.state === 'down' || (d > 8 && (q.x - g.position.x) * Math.sin(g.angle) + (q.z - g.position.z) * Math.cos(g.angle) < -0.5 * d && !g.turns.length && g.speed > 0.5)) && !lit(hide.bx, hide.bz, 3.5) && !lit(f.x, f.z, 3.5) && !lit((hide.bx + q.x) / 2, (hide.bz + q.z) / 2, 3)) hide.phase = 'back'; else if (hide.t > 45) { hide.phase = 'back'; held = 26; } }
      else if (!chased && lit(hide.bx, hide.bz, 2) && Math.hypot(hide.x - q.x, hide.z - q.z) < 14) { hide.phase = 'go'; hide.from = lit(hide.bx, hide.bz, 2)!; } // a light on the way again: back into hiding
      else if (straight(hide.bx, hide.bz, hide.by, v)) hide = null;
      if (sprint && (chased || hide?.phase !== 'wait')) { breath -= DT / RULES.breath.run; out.ran += DT; if (breath <= 0) { breath = 0; spent = true; } } else if (!chased) { breath = Math.min(1, breath + DT / RULES.breath.rest); if (spent && breath >= RULES.breath.again) spent = false; }
      if (chased) { out.chased += DT; out.most = Math.max(out.most, squad.chasing); }
      squad.update(DT, q); continue;
    }
    if (!chased && fled) { fled = false; flee = 0; const here = t.nearest(q.x, q.z, q.y, 10), r = here && t.net.route(here.edge, here.k, b.edge, b.k); if (r) { route = r; s = 0; k = 0; } }
    if (chased) { // away from whoever is nearest
      out.chased += DT; out.most = Math.max(out.most, squad.chasing); run = true;
      if (style === 'cautious' && !bolt && (flee -= DT) <= 0) { // every few seconds: a way that leads away from all of them, rather towards the lobby
        flee = 3; const near = (x: number, z: number) => { let d = Infinity; for (const g of squad.men) if (g.chasing) d = Math.min(d, Math.hypot(g.position.x - x, g.position.z - z)); return d; };
        const here = t.nearest(q.x, q.z, q.y, 10), now = near(q.x, q.z), a6 = at(s + 6); let best: Route | null = null, score = near(a6.x, a6.z) > now + 1.5 && s < route.length - 8 ? 1e9 : -Infinity;
        if (here && score < 0) for (const p of t.posts) { const d = Math.hypot(p.x - q.x, p.z - q.z); if (p.kind === 'garden' || d < 30 || d > 110) continue;
          const v = near(p.x, p.z) - 0.3 * Math.hypot(p.x - b.x, p.z - b.z) - (p.end ? 40 : 0); if (v <= score) continue; const r = t.net.route(here.edge, here.k, p.edge, p.k); if (!r || r.length > d * 2 + 20) continue;
          const i = Math.min(r.n - 1, 12); if (near(r.x[i], r.z[i]) < now + 1.5) continue; best = r; score = v; }
        if (best) { route = best; s = 0; k = 0; hold.pending = null; fled = true; }
      }
    } else if (style === 'cautious') {
      const here = lit(q.x, q.z, 1.5), a3 = at(s + 3.5), a7 = at(s + 7.5), a12 = at(s + 12), ahead = lit(a3.x, a3.z, 2.5) ?? lit(a7.x, a7.z, 2.5) ?? lit(a12.x, a12.z, 3.5);
      if (here) { const r = at(s - 5), f = at(s + 5), back = lit(r.x, r.z, 1.5), on = lit(f.x, f.z, 1.5); way = !on ? 1 : !back ? -1 : Math.hypot(f.x - here.position.x, f.z - here.position.z) > Math.hypot(r.x - here.position.x, r.z - here.position.z) ? 1 : -1; run = true; held = 0; }
      else if (ahead) { // out of its way if there is a place for that; otherwise he waits, and steps back when the light comes towards him
        const d = Math.hypot(ahead.position.x - q.x, ahead.position.z - q.z), r = at(s - 4); held += DT;
        if (!(torch > 0 && out.lit < torch)) { const c = d < RANGE + 8 ? cover(ahead) : null; if (c) { hide = { ...c, bx: q.x, by: q.y, bz: q.z, phase: 'go', t: 0, from: ahead }; held = 0; continue; } }
        if (d < RANGE + 6 && !lit(r.x, r.z, 2.5) && s > 1) { way = -1; run = d < RANGE + 2.5; } else way = 0;
        if (held > 25) { held = 0; reroute(); }
      } else { held = Math.max(0, held - DT * 0.5); // near a guard whose back is turned: quickly past
        if (breath > 0.6) for (const g of squad.men) if (g.state !== 'down' && Math.hypot(g.position.x - q.x, g.position.z - q.z) < 14) run = true; }
    }
    // the torch: with it on he passes for one of them, as long as its battery lasts and nobody is after him yet. He saves it for
    // lights that he has waited for in vain, or that are about to fall on him
    if (torch > 0 && style === 'cautious') {
      const want = !chased && out.lit < torch && (lit(q.x, q.z, 3) !== null || (held > 5 && way <= 0)); squad.disguised = want;
      if (want) { out.lit += DT; way = 1; run = false; speed = WALK; held = Math.max(held, 5.1); }
    }
    if (style === 'walker') run = false;
    if (run && !spent && breath > 0) { speed = RUN; breath -= DT / RULES.breath.run; if (breath <= 0) { breath = 0; spent = true; } out.ran += DT; }
    else { if (run && chased) speed = RULES.tired; if (!run) breath = Math.min(1, breath + DT / RULES.breath.rest); if (spent && breath >= RULES.breath.again) spent = false; }
    if (run && spent && !chased) speed = WALK;
    const before = s; s = Math.max(0, Math.min(route.length, s + way * speed * DT)); out.metres += Math.abs(s - before);
    const p = at(s); k = p.i; q.x = p.x; q.y = p.y; q.z = p.z;
    squad.update(DT, q);
    if (s >= route.length - 0.3) {
      if (hold.pending) { const r = t.net.route(hold.pending.edge, hold.pending.k, b.edge, b.k); hold.pending = null; if (r) { route = r; s = 0; k = 0; continue; } }
      if (Math.hypot(q.x - b.x, q.z - b.z) < 4) { out.result = 'lobby'; out.hot = squad.chasing > 0; break; }
      const here = t.nearest(q.x, q.z, q.y, 10), r = here && t.net.route(here.edge, here.k, b.edge, b.k); if (!r) break; route = r; s = 0; k = 0;
    }
  }
  out.seconds = squad.time; out.stuck = squad.info.stuck; out.snaps = squad.info.snaps; return out;
}
