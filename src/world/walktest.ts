import * as THREE from 'three/webgpu';
import type { Placed } from './assets';
import { lineDistance, rectDistance, walkLine, type Rect } from './geo';
import type { Layout } from './layout';
import type { CollisionWorld } from './physics';
import { Walker, type Intent } from './player';
import type { SoundState, Surface } from './soundstate';

const G = 0.4;

/** Finds a dry walking route on the collision world, or explains how close it came. With `wade` it looks for the nearest step below the water instead of `to`. */
export function findRoute(w: CollisionWorld, from: THREE.Vector3, to: THREE.Vector3, wade = false, limit = 400000) {
  interface N { i: number; j: number; y: number; g: number; h: number; prev: N | null }
  const heap: N[] = [], best = new Map<string, number>(), probe = new THREE.Vector3();
  const cost = (n: N) => n.g + n.h * 1.2;
  const push = (n: N) => { heap.push(n); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (cost(heap[p]) <= cost(heap[k])) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; for (let k = 0; ;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && cost(heap[c + 1]) < cost(heap[c])) c++; if (cost(heap[k]) <= cost(heap[c])) break; [heap[k], heap[c]] = [heap[c], heap[k]]; k = c; } } return top; };
  const key = (i: number, j: number, y: number) => `${i},${j},${Math.round(y / 1.5)}`;
  const far = (i: number, j: number) => (wade ? 1 : Math.hypot(from.x + i * G - to.x, from.z + j * G - to.z));
  push({ i: 0, j: 0, y: w.floor(from.x, from.z, from.y + 0.5), g: 0, h: far(0, 0), prev: null });
  let closest = heap[0], seen = 0;
  while (heap.length && seen++ < limit) {
    const n = pop();
    if (n.h < closest.h) closest = n;
    if (wade ? n.y < -0.3 : n.h < 0.5 && Math.abs(n.y - to.y) < 1) { const path: THREE.Vector3[] = []; for (let p: N | null = n; p; p = p.prev) path.push(new THREE.Vector3(from.x + p.i * G, p.y, from.z + p.j * G)); return { path: path.reverse(), seen, closest: n.h }; }
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      const i = n.i + a, j = n.j + b, x = from.x + i * G, z = from.z + j * G, y = w.floor(x, z, n.y + 0.36);
      if (y < (wade ? -0.9 : 0.05) || y < n.y - 0.38) continue;
      if (w.poolWithin(x, z, 0.45)) continue; // a visitor walks around a pool, not along its coping
      const g = n.g + G * Math.hypot(a, b), k = key(i, j, y);
      if ((best.get(k) ?? Infinity) <= g + 1e-6) continue;
      if (w.push(probe.set(x, y, z), 0.46, 1.78, 0.31, true) > 0.03) continue;
      // the step itself: half way, still standing on the lower floor
      if (Math.abs(y - n.y) > 0.08 && w.push(probe.set(x - a * G / 2, Math.min(y, n.y), z - b * G / 2), 0.46, 1.78, 0.29, true) > 0.03) continue;
      best.set(k, g); push({ i, j, y, g, h: far(i, j), prev: n });
    }
  }
  return { path: null, seen, closest: closest.h, at: [from.x + closest.i * G, closest.y, from.z + closest.j * G] };
}

/** Drives the real walking controller along a route, as a visitor with a keyboard would. */
export function walkRoute(w: CollisionWorld, path: THREE.Vector3[]) {
  const body = new Walker(w), want: Intent = { forward: 1, right: 0, up: 0, fast: false, yaw: 0, pitch: 0 };
  body.place(path[0].clone().setY(path[0].y + 1.7), true);
  const track: number[][] = [], modes = new Set<string>();
  let k = 0, lowest = Infinity, drop = 0, seconds = 0, still = 0;
  while (k < path.length - 1 && seconds < 1200) {
    while (k < path.length - 1 && Math.hypot(path[k].x - body.feet.x, path[k].z - body.feet.z) < 0.3) k++;
    want.yaw = Math.atan2(body.feet.x - path[k].x, body.feet.z - path[k].z);
    const y = body.feet.y, x = body.feet.x, z = body.feet.z;
    body.update(1 / 60, want); seconds += 1 / 60; modes.add(body.mode);
    drop = Math.max(drop, y - body.feet.y); lowest = Math.min(lowest, body.feet.y);
    still = Math.hypot(body.feet.x - x, body.feet.z - z) < 0.002 ? still + 1 : 0;
    if (still > 120) break;
    if (Math.round(seconds * 60) % 120 === 0) track.push(body.feet.toArray().map((v) => Math.round(v * 100) / 100));
  }
  const last = path[path.length - 1];
  for (let i = 0; i < 180 && k >= path.length - 1 && Math.hypot(last.x - body.feet.x, last.z - body.feet.z) > 0.12; i++) { want.yaw = Math.atan2(body.feet.x - last.x, body.feet.z - last.z); body.update(1 / 60, want); }
  const length = path.reduce((s, p, i) => s + (i ? p.distanceTo(path[i - 1]) : 0), 0);
  return { arrived: k >= path.length - 1 && Math.abs(body.feet.y - last.y) < 0.1, seconds: Math.round(seconds), length: Math.round(length), lowest, biggestDropPerFrame: drop, modes: [...modes], end: body.feet.toArray(), track };
}

/** The villa used by the view `villa_deck` and by the walk test. */
export const testVilla = (placed: Placed[]) => placed.find((p) => p.item.asset === 'water_villa' && Math.hypot(p.item.x + 361, p.item.z - 80) < 12) ?? placed.find((p) => /water_villa/.test(p.item.asset));

/**
 * Walks from a point to a water villa: to its sea deck if rooms are open, else to the landing in front of its closed door.
 * Then goes from the sea deck down its stairs into the water and back up.
 */
export function walkTest(w: CollisionWorld, placed: Placed[], from: THREE.Vector3) {
  const villa = testVilla(placed); if (!villa) return { arrived: false, reason: 'the layout has no water villa' };
  const d = villa.asset.meta.footprint[1] / 2, at = (x: number, z: number) => { const p = new THREE.Vector3(x, 3.2, z).applyMatrix4(villa.matrix); p.y = w.floor(p.x, p.z, p.y); return p; };
  // a spot on the sea deck that no furniture occupies
  const deck = () => {
    const free: THREE.Vector3[] = [], probe = new THREE.Vector3();
    for (let x = -5; x <= 5; x += 0.25) for (let z = d - 3.5; z <= d - 0.6; z += 0.25) { const p = at(x, z); if (Math.abs(p.y - 1.7) < 0.12 && w.push(probe.copy(p), 0.46, 1.78, 0.4, true) < 0.01) free.push(p); }
    const wish = at(-1.5, d - 2.4);
    return free.sort((a, b) => a.distanceTo(wish) - b.distanceTo(wish))[0] ?? wish;
  };
  const goals = { 'sea deck': deck(), landing: at(0, 0.7 - d) } as const, tried: Record<string, unknown> = {};
  let main: Record<string, unknown> = { arrived: false };
  for (const [name, goal] of Object.entries(goals)) {
    const r = findRoute(w, from, goal);
    if (r.path) { main = { goal: name, floor: goal.y, ...walkRoute(w, r.path) }; break; }
    tried[name] = { closest: r.closest, at: 'at' in r ? r.at : null };
  }
  return { ...main, tried, stairs: seaStairs(w, goals['sea deck']) };
}

/** From a deck down the nearest steps into the sea, a few strokes out, and back up the same way. */
function seaStairs(w: CollisionWorld, deck: THREE.Vector3) {
  const { path } = findRoute(w, deck, deck, true);
  if (!path || path.length < 3) return { passed: false, reason: 'no steps lead from this deck into the water' };
  const body = new Walker(w), want: Intent = { forward: 1, right: 0, up: 0, fast: false, yaw: 0, pitch: 0 }, modes: string[] = [body.mode];
  body.place(path[0].clone().setY(path[0].y + 1.7), true);
  const step = () => { body.update(1 / 60, want); if (modes[modes.length - 1] !== body.mode) modes.push(body.mode); };
  const follow = (points: THREE.Vector3[]) => { for (const p of points) for (let i = 0; i < 600 && Math.hypot(p.x - body.feet.x, p.z - body.feet.z) > 0.25; i++) { want.yaw = Math.atan2(body.feet.x - p.x, body.feet.z - p.z); step(); } };
  follow(path); const bottom = body.feet.y;
  for (let i = 0; i < 240; i++) step();
  const swam = body.mode === 'swim';
  follow([...path].reverse());
  return { steps: path.length, from: path[0].toArray(), water: path[path.length - 1].toArray(), bottom, swam, back: body.feet.y, modes, passed: swam && Math.abs(body.feet.y - path[0].y) < 0.1 };
}
/** Follows the middle of every drivable route and lists the places where the ground jumps more than a buggy wheel can take. */
export function driveTest(w: CollisionWorld, l: Layout) {
  const bumps: { id: string; x: number; z: number; step: number }[] = [];
  let metres = 0;
  const routes = [...l.paths, ...l.piers].filter((r) => r.drivable), ends: Record<string, number[]> = {};
  for (const r of routes) {
    const pts = walkLine(r.points, 0.2), top = (x: number, z: number) => w.floor(x, z, Math.max(w.ground.at(x, z), ...l.piers.filter((p) => lineDistance(p.points, x, z) < p.width / 2).map((p) => p.y)) + 0.15);
    let y = top(pts[0].x, pts[0].z); metres += pts[pts.length - 1].s;
    for (const p of pts) { const n = w.floor(p.x, p.z, y + 0.45); if (Math.abs(n - y) > 0.08) bumps.push({ id: r.id, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, step: Math.round((n - y) * 100) / 100 }); y = n; }
    for (const p of [pts[0], pts[pts.length - 1]]) (ends[`${p.x.toFixed(1)},${p.z.toFixed(1)}`] ??= []).push(top(p.x, p.z));
  }
  const gaps = Object.entries(ends).filter(([, v]) => Math.max(...v) - Math.min(...v) > 0.08);
  return { routes: routes.length, metres: Math.round(metres), bumps: bumps.length, worst: bumps.sort((a, b) => Math.abs(b.step) - Math.abs(a.step)).slice(0, 8), gaps };
}

const VENUES = /lobby|main_hall|lobby_lounge|souvenir_shop|dive_centre|daybreak_bar|west_pool_bar|sea_lantern|spa_reception|beach_bar|kids_club|watersports_hut|sports_complex|jetty_pavilion|buggy_shelter/;

/** Can a visitor walk from the nearest path or pier to a roofed spot inside each public building? */
export function venueTest(w: CollisionWorld, l: Layout, placed: Placed[]) {
  const roads = [...l.paths, ...l.piers].flatMap((r) => walkLine(r.points, 1).map((p) => ({ x: p.x, z: p.z, y: 'y' in r ? r.y : w.ground.at(p.x, p.z) }))), out: Record<string, unknown> = {}, probe = new THREE.Vector3();
  for (const v of placed.filter((p) => VENUES.test(p.asset.name))) {
    const [fw, fd] = v.asset.meta.footprint, spots: THREE.Vector3[] = [];
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      const p = new THREE.Vector3((i / 10) * fw, 0, (j / 10) * fd).applyMatrix4(v.matrix); p.y = w.floor(p.x, p.z, v.matrix.elements[13] + 2.6);
      if (w.covered(p.x, p.y + 1.9, p.z) && w.push(probe.copy(p), 0.46, 1.78, 0.35, true) < 0.01) spots.push(p);
    }
    const centre = new THREE.Vector3().setFromMatrixPosition(v.matrix); spots.sort((a, b) => Math.hypot(a.x - centre.x, a.z - centre.z) - Math.hypot(b.x - centre.x, b.z - centre.z));
    const start = roads.map((r) => ({ r, d: Math.hypot(r.x - centre.x, r.z - centre.z) })).filter((q) => rectDistance(v.rect, q.r.x, q.r.z) > 0.5).sort((a, b) => a.d - b.d)[0].r;
    const from = new THREE.Vector3(start.x, w.floor(start.x, start.z, start.y + 0.3), start.z);
    let ok = false, closest = Infinity, at: unknown = null;
    for (const s of spots.filter((_, i) => i < 3 || i % 6 === 0)) { const r = findRoute(w, from, s, false, 30000); if (r.closest < closest) { closest = r.closest; at = [...(('at' in r && r.at) || []), 'goal', ...s.toArray()].map((v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v)); } if (r.path) { ok = true; break; } }
    // lowest step from the ground outside onto the floor, all around the footprint
    let rise = Infinity;
    for (let t = 0; t < 1; t += 0.01) for (const [a, b] of [[t - 0.5, 0.5], [t - 0.5, -0.5], [0.5, t - 0.5], [-0.5, t - 0.5]]) {
      const f = (grow: number) => { const p = new THREE.Vector3(a * fw + Math.sign(a) * (Math.abs(a) === 0.5 ? grow : 0), 0, b * fd + Math.sign(b) * (Math.abs(b) === 0.5 ? grow : 0)).applyMatrix4(v.matrix); return [w.floor(p.x, p.z, 2.6), w.ground.at(p.x, p.z)]; };
      const [y, g] = f(-0.5), out = f(0.5)[0]; if (y > g + 0.05 && out > 0.05) rise = Math.min(rise, y - out);
    }
    out[v.item.id] = ok ? 'ok' : { asset: v.asset.name, spots: spots.length, lowestStep: Math.round(rise * 100) / 100, closest: Math.round(closest * 10) / 10, at };
  }
  return out;
}

/** Faults of placement that the engine does not hide: overlapping buildings, and furniture in the water or inside walls. */
export function audit(placed: Placed[]) {
  const corners = (r: Rect) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => { const x = (a * r.w) / 2, z = (b * r.d) / 2, c = Math.cos(r.angle), s = Math.sin(r.angle); return [r.x + x * c + z * s, r.z - x * s + z * c]; });
  const depth = (a: Rect, b: Rect) => Math.min(...[a, b].flatMap((r) => [[Math.cos(r.angle), -Math.sin(r.angle)], [Math.sin(r.angle), Math.cos(r.angle)]]).map(([x, z]) => { const span = (r: Rect) => corners(r).map(([u, v]) => u * x + v * z), p = span(a), q = span(b); return Math.min(Math.max(...p) - Math.min(...q), Math.max(...q) - Math.min(...p)); }));
  const houses = placed.filter((p) => !p.prop), overlap: string[] = [], wet: string[] = [], indoors: string[] = [];
  houses.forEach((a, i) => { for (const b of houses.slice(i + 1)) { const d = depth(a.rect, b.rect); if (d > 0.6) overlap.push(`${a.item.id} x ${b.item.id} ${d.toFixed(1)}m`); } });
  for (const p of placed) if (p.prop && !p.asset.meta.overwater) {
    if (p.matrix.elements[13] < 0.05) wet.push(p.item.id);
    const inside = houses.find((h) => rectDistance(h.rect, p.item.x, p.item.z) < -0.3); if (inside) indoors.push(`${p.item.id} in ${inside.item.id}`);
  }
  return { overlap, wet, indoors };
}

/** From the bridge through a door into the hall of the speciality restaurant, and out of another door onto a dining platform. */
export function seaLanternTest(w: CollisionWorld, l: Layout, placed: Placed[]) {
  const pier = l.piers.find((p) => p.id === 'sea_lantern_bridge'), house = placed.find((p) => p.asset.name === 'sea_lantern');
  if (!pier || !house) return { passed: false, reason: 'no bridge or no restaurant in the layout' };
  const spots: { p: THREE.Vector3; x: number; z: number; roof: boolean }[] = [], probe = new THREE.Vector3(), HALL = -3.25, base = house.matrix.elements[13];
  for (let x = -13; x <= 13; x += 0.4) for (let z = -13; z <= 13; z += 0.4) {
    const p = new THREE.Vector3(x, 0, z).applyMatrix4(house.matrix); p.y = w.floor(p.x, p.z, base + 2.3);
    if (Math.abs(p.y - base - 1.7) < 0.05 && w.push(probe.copy(p), 0.46, 1.78, 0.32, true) < 0.01) spots.push({ p, x, z, roof: w.covered(p.x, p.y + 1.9, p.z) });
  }
  const inHall = spots.filter((s) => s.roof && Math.hypot(s.x, s.z - HALL) < 5).sort((a, b) => Math.hypot(a.x, a.z - HALL) - Math.hypot(b.x, b.z - HALL))[0];
  const outside = spots.filter((s) => !s.roof && s.z > HALL && Math.hypot(s.x, s.z - HALL) > 10).sort((a, b) => b.z - a.z)[0];
  if (!inHall || !outside) return { passed: false, reason: 'no free floor', hall: !!inHall, platform: !!outside };
  const [x, z] = pier.points[0], start = new THREE.Vector3(x, w.floor(x, z, pier.y + 0.3), z), legs: Record<string, unknown>[] = [];
  for (const [name, a, b] of [['bridge to hall', start, inHall.p], ['hall to platform', inHall.p, outside.p]] as const) {
    const r = findRoute(w, a, b); if (!r.path) { legs.push({ name, arrived: false, closest: r.closest, at: 'at' in r ? r.at : null }); continue; }
    const { track, ...walked } = walkRoute(w, r.path); legs.push({ name, ...walked });
  }
  return { passed: legs.every((g) => g.arrived), legs };
}

/** Places where one can go straight from the beach into the sea. `at(d)` is the point `d` metres inland. */
function beachLines(w: CollisionWorld, l: Layout) {
  const shore = (x: number, z: number) => w.ground.shoreAt(x, z), dry = (x: number, z: number) => w.floor(x, z, 5) < w.ground.at(x, z) + 0.01;
  const lines: { at(d: number): [number, number] }[] = [];
  l.shoreline.forEach(([x, z], i) => {
    const [u, v] = l.shoreline[(i + 1) % l.shoreline.length], L = Math.hypot(u - x, v - z) || 1; let nx = (v - z) / L, nz = (x - u) / L;
    if (shore(x + nx * 4, z + nz * 4) < shore(x - nx * 4, z - nz * 4)) { nx = -nx; nz = -nz; }
    const at = (d: number): [number, number] => [x + nx * d, z + nz * d];
    if ([-14, -8, -4, 0, 4, 10].every((d) => dry(...at(d)) && Math.abs(shore(...at(d)) - d) < 2)) lines.push({ at });
  });
  return lines;
}

/** A dry way from the arrival jetty to a beach near by, and on into deep water: the route of the sound check. */
export function seaRoute(w: CollisionWorld, l: Layout, from: THREE.Vector3) {
  const near = beachLines(w, l).map((n) => ({ n, d: Math.hypot(n.at(3)[0] - from.x, n.at(3)[1] - from.z) })).sort((a, b) => a.d - b.d);
  const probe = new THREE.Vector3();
  /** Distance to water that is too deep to stand in, with nothing in the way; 0 if there is none. */
  const deep = (n: { at(d: number): [number, number] }) => {
    for (let d = 3; d > -80; d -= 0.4) {
      const [x, z] = n.at(d), y = Math.max(w.floor(x, z, 1.5), -1.6);
      if (w.push(probe.set(x, y, z), 0.46, 1.78, 0.4, true) > 0.01) return 0;
      if (y < -1.45) return d - 14;
    }
    return 0;
  };
  for (const { n, end } of near.map((q) => ({ n: q.n, end: q.d < 150 ? deep(q.n) : 0 })).filter((q) => q.end).slice(0, 40)) {
    const [x, z] = n.at(3), r = findRoute(w, from, new THREE.Vector3(x, w.floor(x, z, 5), z), false, 60000);
    if (r.path) return { path: r.path.map((p) => [p.x, p.z]), sea: n.at(end) };
  }
  return null;
}

/** Does the sound state name the right surface in places whose surface is known, and report a walk into the sea? */
export function soundTest(w: CollisionWorld, l: Layout, placed: Placed[], sound: SoundState) {
  const from = new THREE.Vector3(195.4, 0, 66); from.y = w.floor(from.x, from.z, 3.2);
  const lines = beachLines(w, l);
  const line = lines[0], lobby = placed.find((p) => p.asset.name === 'lobby'), out: Record<string, { got: Surface; want: Surface; x: number; z: number }> = {};
  const check = (name: string, x: number, z: number, y: number, want: Surface) => { out[name] = { got: sound.surfaceAt(x, y, z), want, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 }; };
  check('jetty', from.x, from.z, from.y, 'wood');
  if (line) for (const [name, d, want] of [['beach', 10, 'drySand'], ['swash', 0.8, 'wetSand'], ['shallows', -4, 'shallow']] as const) { const [x, z] = line.at(d); check(name, x, z, w.floor(x, z, 5), want); }
  // the hall is L-shaped, so its centre lies outside; this is the middle of the rear wing
  if (lobby) { const { x, z } = new THREE.Vector3(0, 0, -6).applyMatrix4(lobby.matrix); check('lobby', x, z, w.floor(x, z, lobby.matrix.elements[13] + 1.2), 'indoor'); }
  // walk in and out of the sea and jump on the beach
  const events: string[] = [], before = sound.play, body = new Walker(w), camera = new THREE.PerspectiveCamera(), want: Intent = { forward: 1, right: 0, up: 0, fast: false, yaw: 0, pitch: 0 };
  let ms = 0, frames = 0;
  if (line) {
    sound.play = (n) => { events.push(n); };
    const [x, z] = line.at(4), [u, v] = line.at(-14); body.place(new THREE.Vector3(x, 5, z), true);
    const go = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) { body.update(1 / 60, want); const t = performance.now(); sound.update(1 / 60, body, camera); ms += performance.now() - t; frames++; } };
    want.forward = 0; want.up = 1; go(0.1); want.up = 0; go(1.2); want.forward = 1;
    want.yaw = Math.atan2(x - u, z - v); go(14); want.yaw += Math.PI; go(22);
    sound.play = before;
  }
  const failed = Object.entries(out).filter(([, c]) => c.got !== c.want).map(([n]) => n), missing = ['jumpLand', 'splashIn', 'splashOut'].filter((e) => !events.includes(e));
  return { passed: !!line && !!lobby && !failed.length && !missing.length, failed, missing, surfaces: out, events: events.join(' '), msPerFrame: +(ms / Math.max(1, frames)).toFixed(4) };
}
