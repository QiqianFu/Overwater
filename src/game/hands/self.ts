import * as THREE from 'three/webgpu';
import type { Game } from '../game';
import { DRIVER_SEAT, type People } from '../people/crowd';
import { LEGS } from '../people/body/mesh';
import type { Rest } from '../leisure/rest';
import type { Figure } from '../people/types';

const SHIRT = 0x6d99a3, SHORTS = 0xb9a585, SANDALS = 0x4a3424, SKIN = 0xc88b69, HEIGHT = 1.07;

/**
 * The player's own trunk, legs and feet, which he sees when he looks down, and his shadow. It is one more figure of the
 * crowd (people/crowd.ts) with the same mesh and movements; without a crowd (?life=0) there is no body.
 */
export class Self {
  private crowd?: People;
  private figure: Figure | null = null; private p = new THREE.Vector3();
  constructor(private game: Game) { game.hands.mesh.shirt = new THREE.Color(SHIRT); }

  private wear() {
    const crowd = (this.game.systems.find((s) => 'crowd' in s) as unknown as { crowd: People } | undefined)?.crowd; if (!crowd) return null; this.crowd = crowd;
    const f = crowd.add({ seed: 11, role: 'guest', female: false }), { look } = crowd.inspect(f)!, c = new THREE.Color();
    [SKIN, 0x241a15, SHIRT, SHORTS, SANDALS].forEach((hex, i) => c.set(hex).toArray(look.colours, i * 3)); look.leg = LEGS[0]; look.shoe = 0; look.pattern = 0; look.girth = 1; look.scale = HEIGHT; look.habit.fill(0.4); look.parts &= 0b111110;
    f.self = { shown: false, whole: false, phase: null, shadow: true }; return (this.figure = f);
  }

  update() {
    const { game } = this, { walker, input } = game.ctx, f = this.figure ?? this.wear(); if (!f) return; const c = game.controller, s = f.self!, i = input.intent, down = Math.sin(Math.max(0, Math.min(1.4, -i.pitch)));
    if ('leisure' in c) {
      const rest = c as Rest;
      f.action = rest.lying ? 'lie' : 'sit'; f.position.copy(rest.seat.position); f.angle = rest.seat.angle; f.speed = 0;
      this.crowd!.inspect(f)!.body.recline = rest.recline;
      s.whole = false; s.phase = null; s.shown = rest.bodyVisible; s.shadow = true; return;
    }
    const seat = c.mode === 'drive' || c.mode === 'ride' ? (c as unknown as { car?: { toWorld(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3; yaw: number } | null; chase?: boolean; mode: string }) : null;
    if (seat?.car) {
      const x = c.mode === 'drive' ? DRIVER_SEAT[0] : -DRIVER_SEAT[0]; f.action = c.mode === 'drive' ? 'drive' : 'sit'; seat.car.toWorld(this.p.set(x, DRIVER_SEAT[1], DRIVER_SEAT[2] - 0.09), f.position); f.angle = seat.car.yaw; f.speed = 0; s.phase = null;
      s.shown = i.pitch < -0.1; s.shadow = false; s.whole = !!seat.chase; return;
    }
    s.whole = false; const stands = c === walker && (walker.mode === 'walk' || walker.mode === 'air'); s.shadow = stands; s.shown = stands && i.pitch < -0.3; if (!stands) { f.position.set(0, -900, 0); return; }
    // the chest is behind the eyes, further so when the head is bent; see shoulderAt in gait.ts
    const back = 0.045 + 0.105 * down + 0.07 * THREE.MathUtils.smoothstep(-i.pitch, 1.05, 1.5), g = game.hands.gait; f.position.set(walker.feet.x + Math.sin(i.yaw) * back, walker.eye.y - 1.65, walker.feet.z + Math.cos(i.yaw) * back); f.angle = i.yaw + Math.PI;
    const speed = g.pace; f.action = speed > 0.12 ? 'walk' : 'stand'; f.speed = Math.min(speed, 3.4); s.phase = g.phase / 2;
  }
}
