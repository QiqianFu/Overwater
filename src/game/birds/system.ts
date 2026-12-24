import * as THREE from 'three/webgpu';
import { rng } from '../../spike/geometry';
import { loadLayout } from '../../world/layout';
import { TIMES, chosen } from '../../world/settings';
import { seaOf } from '../fish/sea';
import { Shade } from '../fish/shadows';
import type { Game, GameSystem } from '../game';
import { birdMaterial } from './material';
import { Flock } from './render';
import { Sim, type Numbers, type Player } from './sim';
import { Sites } from './sites';
import { SPECIES } from './species';

/** What each quality tier gets. `lod` scales the size on screen at which finer models are taken. */
const LEVELS: Record<string, Numbers & { lod: number }> = {
  low: { herons: 6, flocks: 2, flock: 4, waterhens: 3, koels: 3, bats: 2, terns: 14, fishers: 3, frigates: 2, lod: 0.6 },
  medium: { herons: 9, flocks: 3, flock: 6, waterhens: 5, koels: 5, bats: 4, terns: 26, fishers: 5, frigates: 3, lod: 1 },
  high: { herons: 11, flocks: 4, flock: 7, waterhens: 6, koels: 6, bats: 5, terns: 40, fishers: 7, frigates: 4, lod: 1.6 },
  film: { herons: 9, flocks: 3, flock: 6, waterhens: 5, koels: 5, bats: 4, terns: 26, fishers: 5, frigates: 3, lod: 100 },
};

/** Birds and flying foxes over the island, and their voices. ?birds=0 leaves them out. */
export async function create(game: Game): Promise<GameSystem> {
  const q = new URLSearchParams(location.search); if (q.get('birds') === '0') return { update() {} };
  const { world, scene, camera, walker, renderer } = game.ctx, level = LEVELS[chosen.tier] ?? LEVELS.medium, time = TIMES[chosen.time as 'noon'];
  // all desktop drivers offer this; without it the birds of all kinds but the first would be drawn in the wrong place
  if (!(renderer.backend as unknown as { hasFeature(name: string): boolean }).hasFeature('indirect-first-instance')) { console.warn('no birds: this graphics card cannot draw them'); return { update() {} }; }
  const { layout } = await loadLayout(q.get('layout') === 'fixture'), sea = seaOf(world), random = rng(4711), t0 = performance.now();
  const sites = new Sites(world, layout, random), t1 = performance.now(), voices: { name: string; at: number[]; strength: number; rate: number; t: number }[] = [];
  const sim = new Sim(sites, layout, level, (x, z) => sea.height(x, z, sea.time()), random, (name, position, strength, rate) => { if (voices.length < 400) voices.push({ name, at: [...position], strength, rate, t: sim.time }); world.sound.play(name, { position, strength, rate }); });
  const flock = new Flock(birdMaterial(time), 160), shade = new Shade(time, 40), group = new THREE.Group(); group.name = 'birds'; group.matrixAutoUpdate = false; group.add(flock.group, shade.mesh); scene.add(group);
  const stats = { cpuMs: 0, sitesMs: t1 - t0, buildMs: performance.now() - t1 }, player: Player = { x: 0, y: 0, z: 0, speed: 0, alarm: 1 }, last = new THREE.Vector3(), forward = new THREE.Vector3(), moving = { at: new THREE.Vector3(), meshes: [] as THREE.Mesh[] }, screen = new THREE.Vector2(); let started = false;
  // send every model to the graphics card now, not when the first bird comes near
  { const all = [...Array(3).keys()].flatMap((k) => SPECIES.map((_, i) => ({ i, k }))), at = camera.position; flock.begin(); for (const { i, k } of all) flock.add(i, k, { ...sim.birds[0].pose, x: at.x, y: at.y - 60, z: at.z, seen: 0 }); flock.end(); await renderer.compileAsync(group, camera, scene); }

  const step = (dt: number, render = true) => {
    const start = performance.now(), c = game.controller, eye = c.eye, moved = eye.distanceTo(last); player.speed = !started || moved > 4 ? 0 : player.speed + (moved / Math.max(dt, 1e-3) - player.speed) * (1 - Math.exp(-dt * 5)); last.copy(eye); started = true;
    player.x = eye.x; player.y = eye.y; player.z = eye.z; player.alarm = c === walker ? 1 : 1.5;
    // whoever only flies about to look is not noticed
    if (c === walker && walker.mode === 'fly') { player.alarm = 0; player.speed = 0; }
    sim.update(dt, player);
    if (render) {
      camera.getWorldDirection(forward); renderer.getDrawingBufferSize(screen); flock.begin();
      sim.draw(flock, { x: eye.x, y: eye.y, z: eye.z, fx: forward.x, fy: forward.y, fz: forward.z }, (screen.y * 0.866) * camera.zoom, level.lod); flock.end(); shadows(eye);
    }
    stats.cpuMs += (performance.now() - start - stats.cpuMs) * 0.03;
  };
  /** A real shadow for the nearest heron or flying fox, in the map shared with vehicles (shadows.cast); soft spots for the others. */
  const shadows = (eye: THREE.Vector3) => {
    const maps = world.light.shadows; let best = null as (typeof sim.birds)[0] | null, d = 16; shade.begin();
    for (const b of sim.birds) if (b.sp.size > 0.6 && !b.perch && b.distance < d && b.pose.y - sites.ground(b.pose.x, b.pose.z) < 6) { d = b.distance; best = b; }
    for (const b of sim.birds) {
      if (b === best || b.distance > 34 || b.perch) continue; const p = b.pose, g = b.spot && b.spot.kind !== 'shallow' && b.state !== 'fly' ? p.y : Math.max(sites.ground(p.x, p.z), b.sp.id === 'heron' ? -0.4 : 0), up = p.y - g; if (up > 2.5 || sites.height(p.x, p.z) > g + 0.6 && b.state === 'fly') continue;
      const h = up + b.sp.shape.hip, s = b.sp.size * p.size * (0.55 + 0.5 * p.open); shade.add(p.x + shade.lean[0] * h * p.size, g + 0.02, p.z + shade.lean[1] * h * p.size, p.yaw, s * 1.05, s * (0.5 + 0.8 * p.open), (1 - up / 2.5) * 0.75 * shade.strength * Math.min(1, (34 - b.distance) / 8), 0.35);
    }
    shade.end();
    if (best) { const mesh = flock.caster(best.kind, best.pose); if (mesh) { moving.meshes[0] = mesh; const k = best.pose; moving.at.set(k.x, k.y + 0.5, k.z); maps.cast('bird', moving); } else maps.cast('bird', null); } else maps.cast('bird', null);
    void eye;
  };
  const api = { sim, sites, flock, stats, group, voices, step, species: SPECIES, player };
  Object.assign((window as unknown as { island?: object }).island ?? {}, { birds: api });
  return { update: (dt) => step(dt) };
}
