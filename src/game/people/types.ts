import type * as THREE from 'three/webgpu';

// The border between how people look and move (crowd.ts, body/) and who they are and what they do (system.ts, life/).
export type Role = 'chef' | 'bartender' | 'waiter' | 'shopkeeper' | 'staff' | 'guest';
/** Everything else about a person (skin, hair, build, clothes) follows from the seed and the role. */
export interface Look {
  seed: number; role: Role; female: boolean;
  outfit?: { skin?: number; hair?: number; shirt?: number; trousers?: number; girth?: number; watch?: boolean; longSleeves?: boolean; /** No sunglasses, and hair that ends at the chin. */ plain?: boolean };
}
export type Action =
  | 'stand' | 'talk' | 'wave' | 'walk'
  | 'cook' | 'mix' | 'wipe' | 'serve' // standing at a counter in front of them; its top is about 0.95 m high
  | 'sit' | 'eat' | 'drive'           // on a chair; `drive` holds the wheel of a buggy
  | 'lie' | 'read'                    // on a sun lounger
  | 'patrol' | 'alert' | 'chase' | 'cuff' | 'hit' | 'fall'; // guards of the raid, a torch in the right hand: walking, pointing and shouting, running, closing handcuffs, flinching, falling down and lying there

export interface Figure {
  readonly look: Look;
  /** Standing and walking: the point on the floor between the feet. Sitting: the middle of the seat's surface. Lying: the middle of the lounger's surface, head towards local -z. */
  position: THREE.Vector3;
  /** Rotation about +y; the person faces local +z. */
  angle: number;
  action: Action;
  /** Metres per second over the ground; sets the rhythm of the steps. */
  speed: number;
  /** A point in the world to turn the head to, within what a neck can do. */
  gaze: THREE.Vector3 | null;
  /** Runs in his own clothes and not in those of a guard. */
  casual?: boolean;
  /** Set it on a guard: the crowd draws a torch in his hand and writes where its lens is and where it points, in the world. */
  torch?: { readonly position: THREE.Vector3; readonly direction: THREE.Vector3 };
  /** The player's own body, seen from its eyes: without head and arms, not in the mirror. `phase`: his footsteps, see SoundState.stride. */
  self?: { shown: boolean; /** Seen from outside, with head and arms. */ whole: boolean; phase: number | null; shadow: boolean };
}
export interface Crowd {
  add(look: Look): Figure;
  remove(figure: Figure): void;
  /** Once per frame, after all figures have been moved. Culls, picks the level of detail and animates. */
  update(dt: number): void;
}
