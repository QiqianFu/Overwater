import { offline } from '../../world/offline';
import { TIMES, chosen } from '../../world/settings';
import * as THREE from 'three/webgpu';
import { loadLayout } from '../../world/layout';
import type { Game, GameSystem } from '../game';
import { Habitat } from './habitat';
import { fishMaterial } from './material';
import { buildModels } from './models';
import { reefMaterial, skinMaterial } from './reef/material';
import { Reef } from './reef/reef';
import { Shoal } from './render';
import { seaOf } from './sea';
import { Shade } from './shadows';
import { Sim, type Favourite, type Threat } from './sim';
import { rng } from '../../spike/geometry';
import { Hand, propMaterial, type Pose } from './hand';
import { Hud } from './hud';
import { CatchLog } from './log';
import { Rod } from './rod';

/** What each quality tier gets: animals simulated at once, how far they and the reef life are drawn. */
const LEVELS = {
  low: { cap: 170, far: 30, shade: 10, reef: { far: 44, mid: 15, near: 6, share: 0.6 } },
  medium: { cap: 320, far: 44, shade: 18, reef: { far: 62, mid: 22, near: 9 } },
  high: { cap: 520, far: 60, shade: 28, reef: { far: 90, mid: 34, near: 13 } },
  film: { cap: 320, far: 60, shade: 60, reef: { ...offline.reef } },
};

/**
 * The living sea: fish, rays, turtles and reef life, catching by hand, rod fishing and the catch log.
 * Page options: ?fish=0 leaves all of it out, ?fishdebug=1 shows counts.
 */
export async function create(game: Game): Promise<GameSystem> {
  const q = new URLSearchParams(location.search);
  if (q.get('fish') === '0') return { update() {} };
  const { world, scene, camera, walker, input } = game.ctx, tierName = chosen.tier as keyof typeof LEVELS, level = LEVELS[tierName] ?? LEVELS.medium;
  const lod = tierName === 'low' ? 0.6 : tierName === 'high' ? 1.5 : tierName === 'film' ? 100 : 1, time = TIMES[chosen.time as 'noon'];
  const { layout } = await loadLayout(q.get('layout') === 'fixture');
  const habitat = new Habitat(world, layout), sea = seaOf(world), models = await buildModels();
  const far = { value: level.far }, reefFar = { value: level.reef.far };
  // Favourite places of the fish: under the glass floor of the villa that can be entered, and more lightly before the decks of
  // the other water villas and along the arrival jetty.
  const favourites: Favourite[] = [], spot = new THREE.Vector3();
  for (const p of world.placed) {
    if (!/water_villa|sunset_suite/.test(p.item.asset)) continue;
    const open = /_open$/.test(p.asset.name) || p.item.hero;
    if (open) { spot.set(0, 0, -2.17).applyMatrix4(p.matrix); favourites.push({ x: spot.x, z: spot.z, weight: 1 }); }
    spot.set(0, 0, p.asset.meta.footprint[1] / 2 + 1.5).applyMatrix4(p.matrix); favourites.push({ x: spot.x, z: spot.z, weight: open ? 0.9 : 0.5 });
  }
  // A few coral heads off the decks of the water villas, to the side of each sea stair so that the way in and out stays
  // open, on sand that is 1 to 1.5 m deep and never below a deck or a glass floor.
  const gardens: { x: number; z: number }[] = [], gr = rng(4242);
  for (const p of world.placed) {
    if (!/water_villa|sunset_suite/.test(p.item.asset)) continue;
    const [fw, fd] = p.asset.meta.footprint;
    for (const side of [-1, 1]) {
      if (gr() > 0.3) continue;
      spot.set(side * (fw / 2 + 1.5 + 3 * gr()), 0, fd / 2 + 5 + 11 * gr()).applyMatrix4(p.matrix);
      const depth = -habitat.ground(spot.x, spot.z);
      if (depth < 0.95 || depth > 1.6 || habitat.lane(spot.x, spot.z) || habitat.shade(spot.x, spot.z) > 0.02 || habitat.beyond(spot.x, spot.z) > -4 || gardens.some((g) => Math.hypot(g.x - spot.x, g.z - spot.z) < 16)) continue;
      gardens.push({ x: spot.x, z: spot.z });
    }
  }
  for (const id of ['arrival_jetty', 'dive_jetty']) { const pier = layout.piers.find((q) => q.id === id); if (pier) for (let i = 1; i < pier.points.length; i++) for (const t of [0.3, 0.8]) favourites.push({ x: pier.points[i - 1][0] + (pier.points[i][0] - pier.points[i - 1][0]) * t, z: pier.points[i - 1][1] + (pier.points[i][1] - pier.points[i - 1][1]) * t, weight: 0.8 }); }
  const sim = new Sim(habitat, sea, models.built, { cap: level.cap, far: level.far, lod, coarse: tierName === 'low' }, favourites, gardens);
  const reefLod = offline.on ? 1 : lod, skinFar = { value: level.reef.mid * reefLod };
  const reef = new Reef(habitat, reefMaterial(reefFar), level.reef, sim.anemones, skinMaterial(skinFar), gardens); sim.reef = reef;
  const shoal = new Shoal(models.built, fishMaterial(models.atlas, time, far), level.cap);
  const shade = new Shade(time, 256);
  const group = new THREE.Group(); group.name = 'sea life'; group.add(reef.group, shoal.group, shade.mesh); scene.add(group);

  const random = rng(977), hud = new Hud(game), log = new CatchLog(models, game), props = propMaterial();
  game.seeSpecies = id => log.see(id);
  game.fishPortrait = id => {
    const i = models.built.findIndex(m => m.species.id === id);
    return i < 0 ? undefined : models.portrait(i).url;
  };
  const hand = new Hand(game, sim, hud, log, random, props), rod = new Rod(game, sim, habitat, sea, hud, hand, random, layout, props);
  game.messages.log = id => log.toggle(id);
  game.cancelMouse = () => rod.pauseInput();
  group.add(rod.group);

  const last = new THREE.Vector3(), threats: Threat[] = [], look = new THREE.Euler(0, 0, 0, 'YXZ'), to = new THREE.Vector3();
  const pose: Pose = { eye: new THREE.Vector3(), forward: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), quaternion: new THREE.Quaternion(), yaw: 0, wading: false, swimming: false, speed: 0 };
  const gather = { x: 0, z: 0 };
  let speed = 0, started = false, wasWet = false, slowed = false, glance = 0;
  const stats = { cpuMs: 0, worstMs: 0, frames: 0 };
  const step = (dt: number) => {
    const t0 = performance.now(), c = game.controller, eye = pose.eye, onFoot = c === walker && walker.mode !== 'fly';
    eye.copy(c.eye);
    look.set(input.intent.pitch, input.intent.yaw, 0); pose.quaternion.setFromEuler(look); pose.yaw = input.intent.yaw;
    pose.forward.set(0, 0, -1).applyQuaternion(pose.quaternion); pose.right.set(1, 0, 0).applyQuaternion(pose.quaternion); pose.up.set(0, 1, 0).applyQuaternion(pose.quaternion);
    // how fast the player moves; being put somewhere else is not movement
    const moved = eye.distanceTo(last); speed = !started || moved > 4 ? 0 : speed + (moved / Math.max(dt, 1e-3) - speed) * (1 - Math.exp(-dt * 6)); last.copy(eye); started = true; pose.speed = speed;
    const ground = habitat.ground(eye.x, eye.z), surface = ground < 0 ? sea.height(eye.x, eye.z, sea.time()) : 0, feet = walker.feet.y, depth = surface - feet;
    pose.swimming = onFoot && walker.mode === 'swim' && !walker.pool; // the sea is out of reach from a pool
    if (onFoot && walker.mode === 'swim') rod.stow();
    pose.wading = onFoot && !pose.swimming && ground < surface - 0.25 && depth > 0.25 && feet < ground + 0.35;
    // legs in the water go slower, unless the player hurries; hurrying is what frightens fish
    if (pose.wading) { game.pace = input.intent.fast ? 0.62 : Math.max(0.45, 1 - 0.5 * depth); slowed = true; } else if (slowed) { game.pace = 1; slowed = false; }
    // Inland the sea is out of sight: the distance to which it is alive shrinks to nothing over some thirty metres from the beach.
    const inland = ground > 0.3 && c === walker && walker.mode !== 'fly' ? Math.max(0, -habitat.offshore(eye.x, eye.z)) : 0, share = Math.max(0, Math.min(1, 1 - (inland - 8) / 30));
    far.value = sim.options.far = level.far * share; reefFar.value = reef.options.far = (offline.on ? offline.reef.far : level.reef.far) * share;
    threats.length = 0;
    const wet = pose.wading || pose.swimming;
    if (c !== walker && ground < -0.2 && eye.y < 4) threats.push({ x: eye.x, y: -0.3, z: eye.z, speed: Math.max(speed, 1.5), power: 2.2, reach: 0 });
    else if (wet) threats.push({ x: eye.x, y: pose.swimming ? eye.y - 0.25 : Math.max(ground + 0.3, surface - 0.5), z: eye.z, speed, power: 1, reach: 0 });
    // jumping in makes a splash that everything nearby flees from
    if (wet && !wasWet && started && (speed > 2.2 || pose.swimming)) sim.scare(eye.x, surface - 0.3, eye.z, 5, 1.3);
    wasWet = wet;
    sim.threats = threats; sim.swimmer = pose.swimming ? { x: eye.x, y: eye.y - 0.2, z: eye.z, speed } : null;
    // somebody who stands on a deck or a jetty over the water draws the fish that live around the piles
    const over = onFoot && !wet && ground < -0.6 && feet > surface + 0.4 && speed < 2;
    // the spot is where the line of sight meets the water: straight below for somebody who looks down through a glass floor
    if (over) { const flat = Math.hypot(pose.forward.x, pose.forward.z) || 1, reach = pose.forward.y < -0.05 ? Math.min(6, ((eye.y - surface) * flat) / -pose.forward.y) : 6; gather.x = eye.x + (pose.forward.x / flat) * reach; gather.z = eye.z + (pose.forward.z / flat) * reach; }
    sim.gather = over ? gather : null;
    sim.update(dt, eye.x, eye.y, eye.z);
    const driving = c !== walker;
    const carries = game.hands.items?.holding ?? false; if (carries && (rod.holding || hand.held)) game.hands.items.drop();
    if ((driving || carries) && !rod.holding) hud.tip(null);
    hand.update(dt, pose, driving || rod.holding || carries || !!game.mode); rod.update(dt, pose, input.intent.yaw, input.intent.pitch);
    // species that come into clear view go into the log
    if ((glance -= dt) < 0) {
      glance = 0.5;
      for (const f of sim.fish) {
        if (f.seen < 0.9 || log.entries.get(f.sp.id)?.seen) continue;
        const d = to.set(f.x - eye.x, f.y - eye.y, f.z - eye.z).length(); if (d > 3 + f.size * 22 || to.dot(pose.forward) / d < 0.8) continue;
        log.see(f.sp.id);
      }
    }
    const cpu = performance.now() - t0; stats.cpuMs += (cpu - stats.cpuMs) * 0.05; stats.worstMs = Math.max(stats.worstMs, cpu); stats.frames++;
  };
  /** After the hands have found their place: what they carry, and everything that swims. */
  const show = () => {
    // The passage has its own plain fish and smooth reef life.
    group.visible = game.vehicle !== game.manta;
    if (!group.visible) return;
    const t0 = performance.now(), { eye } = pose; rod.late();
    skinFar.value = level.reef.mid * reefLod * (offline.on ? 1 : camera.zoom); if (offline.on) { reef.options.mid = offline.reef.mid; reef.options.near = offline.reef.near; skinFar.value = offline.reef.mid; }
    reef.update(eye, offline.on ? 1 : lod * camera.zoom); if (offline.on) for (let n = 0; n < 150 && reef.busy; n++) reef.update(eye, 1);
    shoal.begin(); shade.begin(); sim.draw(shoal, eye.x, eye.y, eye.z, camera.zoom, shade, level.shade * Math.min(1, far.value / level.far)); hand.draw(shoal); shoal.end(); shade.end();
    stats.cpuMs += (performance.now() - t0) * 0.05;
  };
  const key = (code: string, down: boolean) => {
    if (game.vehicle) return false;
    if (hand.held) return hand.key(code, down, pose, false);
    if (rod.holding) return rod.key(code, down);
    return game.hands.items?.holding ? false : hand.key(code, down, pose, false);
  };
  const api = {
    sim, reef, shoal, habitat, models, group, stats, level, step, gardens, input, hand, rod, log, pose, hud, sea, favourites,
    /** The school of a species whose home is nearest to a point. */
    nearestSchool: (id: string, x: number, z: number) => { let best = null as null | { x: number; z: number; count: number }, d = Infinity; for (const s of sim.schools) if (s.sp.id === id && Math.hypot(s.x - x, s.z - z) < d) { d = Math.hypot(s.x - x, s.z - z); best = { x: s.x, z: s.z, count: s.count }; } return best; },
    /** Schools and animals per species over the whole sea. */
    census: () => { const out: Record<string, [number, number]> = {}; for (const s of sim.schools) { const e = (out[s.sp.id] ??= [0, 0]); e[0]++; e[1] += s.count; } return out; },
    /** Runs the sea and the fishing for some seconds without drawing, for the tests. */
    forward: (seconds: number, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) step(dt); },
  };
  Object.assign((window as unknown as { island?: object }).island ?? {}, { fish: api });
  return { update: step, late: show, key };
}
