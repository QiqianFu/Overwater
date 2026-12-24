import * as THREE from 'three/webgpu';
import type { Spot } from '../../assets/kit';
import type { Controller, Intent, Walker } from '../../world/player';
import type { Room } from '../../world/rooms';
import { t } from '../../world/language';

/** Height of the eyes over the thing one lies or sits on, and what E says. Kinds that are missing here take no pose. */
const POSES: Partial<Record<Spot['kind'], { up: number; act: string }>> = {
  bed: { up: 0.36, act: t('躺下', 'Lie down') }, sofa: { up: 0.7, act: t('坐下', 'Sit down') }, chair: { up: 0.72, act: t('坐下', 'Sit down') }, lounger: { up: 0.5, act: t('躺下晒太阳', 'Lie in the sun') },
  tub: { up: 0.62, act: t('泡个澡', 'Have a soak') }, toilet: { up: 0.7, act: t('坐下', 'Sit down') }, shower: { up: 1.6, act: t('冲个澡', 'Take a shower') }, pool: { up: 0, act: t('泡在水里', 'Loll in the water') },
};
export const poseOf = (s: Spot) => POSES[s.kind];

const ease = (t: number) => t * t * (3 - 2 * t);

/** Where the eyes go for a spot. The model gives the surface; the seat below is measured, so that a revised model still fits. */
export function eyeAt(room: Room, s: Spot) {
  const p = new THREE.Vector3(...s.at).applyMatrix4(room.placed.matrix), up = poseOf(s)!.up;
  if (s.kind === 'pool') { const b = room.physics.basin(p.x, p.y + 0.5, p.z); p.y = (b?.level ?? p.y + 1.2) + 0.14; return p; }
  if (s.kind === 'tub') { p.y += up; return p; }
  const y = room.physics.floor(p.x, p.z, p.y + 0.3); p.y = (Math.abs(y - p.y) < 0.4 ? y : p.y) + up; return p;
}

/** The player lying or sitting somewhere: the camera glides there and back, and the head stays free to turn. */
export class Resting implements Controller {
  readonly mode = 'walk' as const; readonly resting = true;
  readonly eye = new THREE.Vector3(); readonly feet: THREE.Vector3;
  private from = new THREE.Vector3(); private to: THREE.Vector3; private t = 0; private turn = [0, 0]; private leaving = false;
  constructor(readonly room: Room, readonly spot: Spot, private walker: Walker, private intent: Intent, private done: () => void) {
    this.feet = walker.feet; this.from.copy(walker.eye); this.eye.copy(this.from); this.to = eyeAt(room, spot);
    const d = new THREE.Vector3(...spot.look).applyMatrix4(room.placed.matrix).sub(this.to); if (Math.hypot(d.x, d.z) < 0.4) d.set(0, 0, 1).transformDirection(room.placed.matrix);
    const yaw = Math.atan2(-d.x, -d.z), delta = yaw - intent.yaw; this.turn = [Math.atan2(Math.sin(delta), Math.cos(delta)), Math.max(-0.5, Math.min(0.5, Math.atan2(d.y, Math.hypot(d.x, d.z)))) - intent.pitch];
  }
  get settled() { return this.t >= 1 && !this.leaving; }

  update(dt: number) {
    const before = ease(this.t); this.t = Math.min(1, this.t + dt / (this.leaving ? 0.7 : 1.1)); const now = ease(this.t), part = now - before;
    this.eye.lerpVectors(this.from, this.to, now);
    if (!this.leaving) { this.intent.yaw += this.turn[0] * part; this.intent.pitch += this.turn[1] * part; } // added to what the mouse does
    if (this.leaving && this.t === 1) this.done();
  }

  /** Back onto the feet, at the place where the player stood before or the nearest one that is free. */
  rise() {
    if (this.leaving) return; const w = this.walker, { physics } = this.room, p = new THREE.Vector3(), start = w.feet.clone();
    const free = (x: number, z: number) => { const y = physics.floor(x, z, start.y + 0.45); return Math.abs(y - start.y) < 0.35 && physics.push(p.set(x, y, z), 0.46, 1.78, 0.29, true) < 0.01; };
    if (!physics.basin(start.x, start.y + 0.5, start.z) && !free(start.x, start.z)) for (let i = 1; i < 200; i++) {
      const r = 0.1 * Math.sqrt(i) * 1.6, x = start.x + Math.cos(i * 2.4) * r, z = start.z + Math.sin(i * 2.4) * r;
      if (free(x, z)) { p.y = physics.floor(x, z, start.y + 0.45); w.feet.copy(p); break; }
    }
    this.leaving = true; this.t = 0; this.from.copy(this.eye); this.to = w.feet.clone(); this.to.y += 1.65; w.eye.copy(this.to);
  }
  place() { /* a jump to a view ends the rest, see main.ts */ }
}
