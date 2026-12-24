import * as THREE from 'three/webgpu';
import type { Torch } from '../../../world/torch';
import type { Game } from '../../game';
import { createCrowd } from '../../people/crowd';
import { appearance } from '../../people/body/looks';
import type { Net } from '../../people/life/net';
import type { Crowd, Figure } from '../../people/types';
import type { Guard, Guards } from '../types';
import { meet, outline, shape } from './hits';
import { FanLight, TINTS } from './light';
import { LENS, Squad, type Man, type Quarry } from './squad';
import { Terrain, type Doorstep } from './terrain';
import { findDoors } from '../doors';

// The guards of the raid as the game sees them: the squad (squad.ts) decides, this file shows it: figures of the crowd, a real
// torch each (world.torch) and the fan on the ground (light.ts). See docs/architecture.md.

/** Fans drawn at once, metres up to which a fan and a torch are shown, and directions of light measured anew per frame. */
const SHOW = { low: { fans: 6, far: 110, rays: 10 }, medium: { fans: 10, far: 150, rays: 16 }, high: { fans: 14, far: 190, rays: 26 } };
interface Shown { figure: Figure; torch: Torch; tone: number; scale: number }

export interface GuardsOfTheRaid extends Guards {
  /** Works out the ways and posts, about a second and a half: call it while the screen is dark. start() does it otherwise. */
  prepare(): void;
  /** Where a guard can be hit now, in the world: for tests and for drawing it. */
  volumes(guard: Guard): ReturnType<typeof outline>;
  readonly squad: Squad | null; readonly cost: { ms: number; rays: number; fans: number };
}

export function createGuards(game: Game): GuardsOfTheRaid {
  const { world, camera, walker } = game.ctx, { physics } = world, tier = SHOW[world.tier.lod < 0.8 ? 'low' : world.tier.lod > 1.2 ? 'high' : 'medium'];
  const people = game.systems.find((s) => 'residents' in s && 'crowd' in s) as unknown as { crowd: Crowd; net: Net } | undefined;
  let crowd: Crowd | null = people?.crowd ?? null, own = false, squad: Squad | null = null, hidden = false;
  const light = new FanLight(tier.fans), shown = new Map<Man, Shown>(), quarry: Quarry = { x: 0, y: 0, z: 0, mode: 'walk' }, near: { g: Man; d: number }[] = [];
  const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), ball = new THREE.Sphere();
  const from = new THREE.Vector3(), to = new THREE.Vector3(), tone = new THREE.Color(), cost = { ms: 0, rays: 0, fans: 0 };
  world.scene.add(light.group);

  const prepare = () => { squad ??= new Squad(new Terrain(physics, world.layout, world.bushes, people?.net, doorsteps(world.placed, physics)), api.on); };
  const player = () => {
    const f = walker.feet, swim = walker.mode === 'swim';
    quarry.x = f.x; quarry.z = f.z; quarry.y = swim ? (walker.pool ? walker.pool.level : 0) : f.y; quarry.mode = hidden || game.vehicle || walker.mode === 'fly' ? 'away' : swim ? 'swim' : 'walk'; return quarry;
  };
  const clear = () => { for (const s of shown.values()) { crowd?.remove(s.figure); s.torch.dispose(); } shown.clear(); light.begin(); light.end(); cost.ms = cost.rays = cost.fans = 0; };

  const api: GuardsOfTheRaid = {
    get list() { return (squad?.men ?? []) as readonly Guard[]; }, get chasing() { return squad?.chasing ?? 0; }, get squad() { return squad; }, cost, prepare, disguised: false,
    on: { seen() {}, lost() {}, caught() {} },
    start(seed) {
      prepare(); clear(); hidden = false; api.disguised = false; squad!.start(seed, player());
      if (!crowd) { crowd = createCrowd(game); own = true; }
      for (const g of squad!.men) {
        const look = { seed: g.seed, role: 'staff' as const, female: g.female }, figure = crowd.add(look), torch = world.torch();
        figure.torch = { position: new THREE.Vector3(), direction: new THREE.Vector3() }; figure.position.copy(g.position); figure.angle = g.angle; figure.action = 'patrol';
        torch.angle = 0.5; torch.edge = 0.55; torch.range = 14; torch.power = 1; torch.shadow = true; torch.beam = true;
        shown.set(g, { figure, torch, tone: 0, scale: appearance(look).scale });
      }
    },
    stop() { squad?.stop(); clear(); hidden = false; },
    update(dt) {
      if (!squad?.running) return; const t0 = performance.now(), rays = squad.info.rays, eye = camera.position;
      squad.disguised = api.disguised; squad.update(dt, player()); near.length = 0; frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const g of squad.men) {
        const s = shown.get(g); if (!s) continue; const f = s.figure, p = g.position, d = p.distanceTo(eye), down = g.state === 'down';
        f.position.copy(p); f.angle = g.angle; f.action = g.action; f.speed = g.speed; f.gaze = down ? null : g.gaze;
        s.tone += Math.max(-dt * 5, Math.min(dt * 9, g.alarm - s.tone));
        // the torch: where the crowd says his hand holds it, or about there; it points at the ground in the middle of the fan
        const t = s.torch; t.on = !down && d < tier.far + 40; if (!t.on) continue; t.shadow = d < 20; // a shadow map is drawn anew every frame: only for those close by
        const sn = Math.sin(g.angle), cs = Math.cos(g.angle), held = f.torch && f.torch.position.lengthSq() > 0 && f.torch.position.distanceToSquared(p) < 9;
        if (held) t.position.copy(f.torch!.position); else t.position.set(g.fan.x, p.y + LENS.high * s.scale, g.fan.z);
        t.direction.set(p.x + sn * 7.5 - t.position.x, p.y + 0.1 - t.position.y, p.z + cs * 7.5 - t.position.z);
        const i = Math.min(1, Math.floor(s.tone)), u = s.tone - i; t.color.copy(WHITE).lerp(tone.copy(TINTS[i]).lerp(TINTS[i + 1], u), Math.min(1, s.tone) * 0.75);
        // only fans that can be in the picture are drawn and kept fresh; what decides about the player is measured in the squad anyway
        if (d < tier.far && frustum.intersectsSphere(ball.set(to.set(g.fan.x, p.y, g.fan.z), 13.5))) near.push({ g, d });
      }
      // the fans of the nearest; the nearer, the more often the reach of the light is measured anew
      near.sort((a, b) => a.d - b.d); near.length = Math.min(near.length, tier.fans); light.begin(); let left = tier.rays;
      near.forEach(({ g, d }, i) => { const n = Math.min(left, d < 30 ? 6 : d < 70 ? 3 : 1, Math.max(1, Math.ceil(left / (near.length - i)))); left -= squad!.refresh(g, n); light.add(g.fan, 1 - Math.max(0, Math.min(1, (d - tier.far + 30) / 30)), shown.get(g)!.tone); });
      light.end(); cost.ms += (performance.now() - t0 - cost.ms) * 0.05; cost.rays = squad.info.rays - rays; cost.fans = near.length;
      if (own) crowd!.update(dt); // where the people of the island are left out altogether, nobody else does it
    },
    hidden(at) { hidden = !!at; squad?.hidden(at ? { x: at.x, z: at.z } : null); },
    noise(at, metres) { squad?.noise(at, metres); },
    ray(origin, direction, range) {
      if (!squad?.running) return null; let best: Man | null = null, part: 'head' | 'body' = 'body', distance = range;
      for (const g of squad.men) {
        if (g.state === 'down') continue; const p = g.position, ax = p.x - origin.x, ay = p.y + 0.9 - origin.y, az = p.z - origin.z, along = ax * direction.x + ay * direction.y + az * direction.z; if (along < -1.5 || along > distance + 1.5 || ax * ax + ay * ay + az * az - along * along > 2.6) continue;
        const hit = meet(origin, direction, p, g.angle, shown.get(g)?.scale ?? 1, shape(g.action, g.speed)); if (hit && hit.distance < distance) { distance = hit.distance; best = g; part = hit.part; }
      }
      if (!best) return null; const point = new THREE.Vector3().copy(origin).addScaledVector(direction, distance);
      // a wall or a trunk before him takes the shot
      if (distance > 0.05 && !squad.terrain.clear(from.copy(origin), to.copy(origin).addScaledVector(direction, distance - 0.03), best.around(squad.terrain))) return null;
      return { guard: best, part, point, distance };
    },
    near(origin, direction, reach) {
      if (!squad?.running) return null; let best: Man | null = null, score = Infinity;
      for (const g of squad.men) {
        if (g.state === 'down') continue; const p = g.position, dx = p.x - origin.x, dz = p.z - origin.z, flat = Math.hypot(dx, dz); if (flat > reach || Math.abs(p.y + 1.1 - origin.y) > 1.6) continue;
        // roughly in front: within 50 degrees of where the player looks, level
        const L = Math.hypot(direction.x, direction.z) || 1, ahead = flat < 0.3 ? 1 : (dx * direction.x + dz * direction.z) / (flat * L); if (ahead < 0.64) continue;
        if (!squad.terrain.clear(from.copy(origin), to.set(p.x, p.y + 1.15, p.z), g.around(squad.terrain))) continue;
        const v = flat + (1 - ahead) * 2; if (v < score) { score = v; best = g; }
      }
      return best;
    },
    strike(guard, dead) { squad?.strike(guard as Man, dead); },
    volumes(guard) { const g = guard as Man; return outline(g.position, g.angle, shown.get(g)?.scale ?? 1, shape(g.action, g.speed)); },
  };
  return api;
}
const WHITE = new THREE.Color(1, 0.93, 0.8);
/** The doors of the villas, for the posts before them. The staff houses are not broken into any more. */
export const doorsteps = (placed: Parameters<typeof findDoors>[0], physics: Parameters<typeof findDoors>[1]): Doorstep[] => findDoors(placed, physics).doors.filter((d) => d.asset !== 'staff_building').map((d) => ({ x: d.stand.x, y: d.stand.y, z: d.stand.z, ox: d.out.x, oz: d.out.z }));
