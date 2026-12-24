import * as THREE from 'three/webgpu';
import { assetName, buildAssets, footprints, loadAssets } from './assets';
import { freeze } from './chunks';
import { bounds } from './geo';
import { CELL, buildHeightfield } from './heightfield';
import { Details } from './details';
import type { Layout } from './layout';
import { LampField } from './lamps';
import { nightLights } from './nightlights';
import { Torches } from './torch';
import { buildingMaterial } from './materials';
import { CollisionWorld } from './physics';
import { buildBreakwaters, buildPiers } from './piers';
import { buildPools, planPools, poolHoles } from './pools';
import { now, setDay } from './daylight';
import { TIMES, type Tier, type TimeOfDay } from './settings';
import { causticGain } from './water/surf';
import { swimmingHoles } from './rooms/plots';
import { Room, Rooms } from './rooms';
import { startsLocked } from '../game/economy/access';
import { buildSky } from './sky';
import { SoundState } from './soundstate';
import { buildGround } from './terrain';
import { PlantCull } from './vegetation/cull';
import { Roofs } from './vegetation/roofs';
import { plant } from './vegetation/scatter';
import { buildWater } from './water';

export interface WorldOptions { tier: Tier; time: TimeOfDay; /** Its name in TIMES. */ timeName?: string; wind: boolean; labels: boolean; /** 0 = flat sea, for checking the mirror. */ ripples: number; /** -1 = without sand relief and weathering, for measuring their cost. */ surface?: -1; /** Models that are already on their way. */ assets?: ReturnType<typeof loadAssets>; /** Called between the long steps with the share that is done, so that the page can answer meanwhile. */ step?(done: number): Promise<void> }

export async function buildWorld(renderer: THREE.WebGPURenderer, l: Layout, o: WorldOptions) {
  const times: Record<string, number> = {};
  let t0 = performance.now();
  const lap = (k: string) => { const t = performance.now(); times[k] = Math.round(t - t0); t0 = t; };
  setDay(o.time, o.timeName ?? 'noon');
  const scene = new THREE.Scene(), scenery = new THREE.Group(), labels = new THREE.Group(), movable = new THREE.Group();
  scene.add(scenery); labels.visible = o.labels; scene.add(labels, movable);

  const assets = await (o.assets ?? loadAssets(l)); lap('assets');
  const rects = footprints(l, assets), field = buildHeightfield(l, rects.filter((r) => !r.overwater), rects.filter((r) => r.overwater && r.w * r.d > 90));
  swimmingHoles(field); lap('heights');
  await o.step?.(0.2);
  const sunk = planPools(l, (i) => { const a = assets.get(assetName(i)); return a && { pools: a.pools, overwater: a.meta.overwater }; }, field);
  const surface = o.surface ?? o.tier.surface, ground = buildGround(l, field, surface, poolHoles(sunk)); scenery.add(ground.group); lap('ground');
  await o.step?.(0.45);
  const b = bounds([...l.shoreline, ...l.buildings.map((i): [number, number] => [i.x, i.z]), ...l.piers.flatMap((p) => p.points)]);
  const resort = { center: new THREE.Vector3((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2), radius: Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 20 };
  const light = buildSky(renderer, scene, o.time, o.tier, resort);
  const torches = new Torches(light.shadows, o.tier); scene.add(torches.light, torches.group);

  const physics = new CollisionWorld(field), solid = buildingMaterial(light.sky, o.time, false, false, surface), moving = buildingMaterial(light.sky, o.time, false, true, surface);
  buildPiers(scenery, l, field, rects, buildingMaterial(light.sky, o.time, true, false, surface), physics, o.tier);
  const rocks = buildBreakwaters(scenery, l, field, solid, physics, o.tier); lap('piers');
  await o.step?.(0.5);
  await assets.built; lap('models');
  const { placed, vehicles } = buildAssets(scenery, movable, labels, l, assets, field, solid, physics, o.tier, moving); lap('buildings');
  await o.step?.(0.6);
  const pools = buildPools(scene, sunk, physics, light.sky, o.time, o.tier); lap('pools');
  await o.step?.(0.65);
  const rooms = new Rooms(physics);
  for (const p of placed) if (p.asset.room && p.item.id !== 'wv_316') rooms.list.push(new Room(p, p.asset.room, physics, solid, { sky: light.sky, time: o.time, tier: o.tier, sun: light.sun, torch: torches.light, surface, sealed: startsLocked(p.item.id) }));
  await rooms.villas(placed,scenery,solid,{ sky: light.sky, time: o.time, tier: o.tier, sun: light.sun, torch: torches.light, surface },renderer);
  for (const r of rooms.list) { movable.add(r.lod); r.bake(renderer); } lap('rooms');
  await o.step?.(0.8);
  const plants = plant(scenery, l, field, rects, { wind: o.wind, lod: o.tier.lod, share: o.tier.plants, roofs: new Roofs(placed) });
  await o.step?.(0.97);
  for (const t of plants.trunks) physics.addTrunk(t);
  ground.shadeAt(plants.trunks); // damp shade and litter around the trunks
  ground.shadeAt(plants.grass.map((g) => ({ x: g.x, z: g.z, r: g.r * 0.45 })), 0.4, 0.9); // grass holds the damp: the sand under a patch is a little darker, and fades out beyond it
  lap('plants');
  const extra = nightLights(placed, pools.list, field, physics, plants.trunks);
  const lamps = new LampField(rooms.beach?.lampPlots(placed) ?? placed, assets, field, physics, o.tier, extra.lamps, extra.glows); scene.add(lamps.light); if (lamps.sprites) { lamps.sprites.visible = o.time.lamps > 0.5; scene.add(lamps.sprites); } lap('lamps');
  const details = new Details(placed.filter(p => !rooms.villa(p.item.id) && p.item.id !== 'wv_316'), physics, buildingMaterial(light.sky, o.time, false, false, -1), /* food and glasses are clean */ o.tier.details,
    (p) => { const r = rooms.of(p.item.id); return r && { material: r.detailMaterial, gate: (d) => r.gate(d) }; }); scene.add(details.group);
  const water = buildWater(scene, ground, light.sky, o.time, o.tier, o.ripples, physics, lamps);
  {
    // per frame: the pools, and how dark the water around the eye is (in a cave of the outer reef little light is scattered into the view)
    const prepare = water.prepare, sl = field.slope; let gloom = 0, before = 0;
    water.prepare = (camera) => {
      prepare(camera); eye = camera.position; rooms.camera = camera; pools.update(camera.position, water.surface.time);
      const p = camera.position, i = Math.round((p.x - field.x0) / CELL), j = Math.round((p.z - field.z0) / CELL), k = j * field.nx + i;
      const dark = p.y < 0 && i >= 0 && j >= 0 && i < field.nx && j < field.nz && p.y < sl.under[k] ? sl.shade[k] : 0;
      const now = performance.now(); gloom += (dark - gloom) * (1 - Math.exp((before - now) / 250)); before = now; light.gloom.value = gloom; // by the clock, not by the frame
    };
  }

  const sound = new SoundState(l, field, physics, placed, plants.lods); lap('sound'); sound.rooms = rooms.enclosure;

  let fullTriangles = 0;
  scenery.traverse((m) => { if (m instanceof THREE.LOD) m.levels[0].object.traverse((g) => { if (g instanceof THREE.Mesh) fullTriangles += (g.geometry.getAttribute('position').count / 3) * ((g as THREE.InstancedMesh).count ?? 1); }); });
  // nothing in the scenery moves, so its matrices are computed once; vehicles stay in a group of their own
  scene.updateMatrixWorld(true);
  freeze(scenery); freeze(labels);
  light.shadows.collect([scenery, movable], plants.lods);
  let eye: THREE.Vector3 | null = null;
  for (const r of rooms.list) { r.cast(); r.onShadow = () => { if (eye && eye.distanceTo(r.lod.position) < o.tier.nearRange * 1.3) light.shadows.renew(); }; } // further away the map is drawn anew on the way there
  // the mirror images of a room that has been opened wait until the guest comes near, when the sharp shadows cover the house
  rooms.glance = (r) => {
    if (!eye || eye.distanceTo(r.lod.position) > o.tier.nearRange * 0.6 || light.shadows.busy) return false;
    const { still } = water.info; water.info.still = true; r.glance(renderer, scene); water.info.still = still; return true;
  };
  const missing = [...assets.values()].filter((a) => a.missing).map((a) => a.name);
  const world = { plantCull: new PlantCull(plants.lods), layout: l, time: o.time as TimeOfDay, /** Opens the lens further than the time of day does; for shots of the film. */ gain: 1, timeName: o.timeName ?? 'noon', tier: o.tier, bushes: plants.bushes, scene, scenery, movable, ground, field, physics, placed, vehicles, water, pools, light, lamps, torches,
    /** A torch or any other carried spot light: see Torch in torch.ts. It starts switched off. */
    torch: () => torches.make(), sound, details, rooms, /** Set while the player is in a closed space that has nothing to do with the island (game/raid/rooms.ts): draws the picture instead of the world. */ den: null as (() => void) | null, times, missing, fullTriangles, counts: { ...plants.counts, rocks, buildings: l.buildings.length, props: l.props.length } };
  const listeners: ((t: TimeOfDay, name: string) => void)[] = [];
  /**
   * Another time of day, without building anything again: new numbers for the shaders, a new sky panorama, the shadow maps
   * drawn from the new sun, the two rooms lit anew. The caller hides the frame in which it happens. Returns its milliseconds.
   */
  const retime = (name: string) => {
    const t0 = performance.now(), t = (TIMES as Record<string, TimeOfDay>)[name]; if (!t) throw new Error(`unknown time "${name}"`);
    setDay(t, name); world.time = t; world.timeName = name; causticGain.value = now.daylight;
    light.retime(t); if (lamps.sprites) lamps.sprites.visible = t.lamps > 0.5; for (const r of rooms.list) r.retime(renderer, t);
    sound.state.night = t.night ?? 0; for (const f of listeners) f(t, name);
    return performance.now() - t0;
  };
  sound.state.night = o.time.night ?? 0;
  return Object.assign(world, { retime, /** Calls back after every change of the time of day. */ onTime: (f: (t: TimeOfDay, name: string) => void) => { listeners.push(f); } });
}
export type World = Awaited<ReturnType<typeof buildWorld>>;
