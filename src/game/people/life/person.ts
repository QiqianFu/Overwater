import * as THREE from 'three/webgpu';
import type { Action, Figure, Look } from '../types';

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Something that people on foot keep clear of. Velocities in metres per second. */
export interface Body { x: number; z: number; vx: number; vz: number; r: number }

/** Somebody on the island. The figure exists only while the player could see it. */
export class Person {
  figure: Figure | null = null;
  readonly position = new THREE.Vector3(); angle = 0; action: Action = 'stand'; speed = 0; gaze: THREE.Vector3 | null = null;
  /** Middle of the face, for whoever looks at this person. */
  readonly face = new THREE.Vector3();
  /** Seconds that a conversation with the player goes on. */
  talking = 0; waved = false;
  /** Seconds this person has been looking at the player, and rests from it. */
  looked = 0;
  /** Set for the people of the story (game/story/cast.ts): their id there. */
  story?: string;
  /** What this person says; see lines.ts. */
  constructor(readonly look: Look, readonly name: string, readonly lines: string) {}

  /** Hands the state over to the drawing. */
  show() { const f = this.figure; if (!f) return; f.position.copy(this.position); f.angle = this.angle; f.action = this.action; f.speed = this.speed; f.gaze = this.gaze; }
  /** Turns towards an angle at a natural rate. */
  turn(to: number, dt: number, rate = 3.2) { const d = wrap(to - this.angle), m = rate * dt; this.angle = wrap(this.angle + (Math.abs(d) < m ? d : Math.sign(d) * Math.min(Math.abs(d), Math.max(m, Math.abs(d) * dt * 5)))); }
}
