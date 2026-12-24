import type * as THREE from 'three/webgpu';

// The borders between the parts of the raid ("夺宝行动"), see docs/architecture.md.

/** Numbers of the rules. Every part reads them from here, so that they can be tuned in one place. */
export const RULES = {
  /** Metres per second. The player walks at 2.4 and runs at 5.5 (world/player.ts); out of breath he makes `tired`. */
  guard: { walk: 1.3, chase: 4.0 }, tired: 3.4,
  /** Seconds of running with a full breath, seconds until it is full again, and the share needed before one can run again. */
  breath: { run: 16, rest: 12, again: 0.25 },
  /** The fan of light on the ground. Exactly what lies in it is seen: half its angle in radians, its radius, and how long one must be in it. */
  sight: { half: 0.48, range: 12, seconds: 0.25 },
  /** Guards within `call` metres of one who has seen the player come as well. A chase ends when all of them are further than `lose` for `seconds`. */
  call: 25, lose: { metres: 20, seconds: 1.5 },
  cuff: { reach: 1.2, seconds: 0.8 },
  /** Seconds at a lock (with the pliers in the bag `pliers.seconds`), and the chance that it opens: it rises with every lock in a row that did not (some 3.2 locks to an open door), and one that opens takes it back to the start. A lock that did not open is jammed until the raid is over. */
  pick: { seconds: 4, chances: [0.15, 0.2, 0.35, 0.6, 0.9, 0.95, 1], /** After so many failures in a row he is told that he is getting the feel of it. */ feel: 3, /** Eyes off the lock: after a turn of `warn` radians he is told, and after `lost` seconds with the hands off it (WeaponView.strayed = 1) the lock is jammed. */ warn: 0.26, lost: 0.2 },
  pliers: { seconds: 1.6 },
  /** Seconds until day breaks and the raid has failed, and when that is announced. */
  limit: 600, notices: [180, 60],
  /** Seconds of light in a torch. */
  torch: 45,
  /** Shots to the head and to the body that put a guard down. */
  pistol: { magazine: 6, head: 1, body: 3, every: 0.28, reload: 1.7, range: 60,
    /** A shot strays by up to this angle in radians, more while walking and running: beyond a few metres it can miss although the aim is good. */
    stray: { still: 0.012, walk: 0.03, run: 0.07 },
    /** Guards within this many metres hear a shot and come to the place where it was fired; they chase only if they see the player there. */
    heard: 28 },
  /** One stab puts a guard down. It works on a guard within reach only, and the blade is worn out after `uses`. */
  knife: { reach: 2.0, seconds: 0.5, uses: 5 },
} as const;

/** `down` is final: he lies there until the raid is over. */
export type GuardState = 'patrol' | 'look' | 'chase' | 'cuff' | 'return' | 'down';
export interface Guard {
  readonly id: number; state: GuardState;
  /** The point on the floor between his feet, and the way he faces (rotation about +y, he looks along local +z). */
  readonly position: THREE.Vector3; angle: number;
  /** Hits taken so far, counted in shots to the body. */
  hurt: number;
}

/** src/game/raid/guards/: where the guards are, what they see, and whom they chase. Knows nothing of weapons, loot or doors. */
export interface Guards {
  readonly list: readonly Guard[];
  /** Guards who are after the player now. */
  readonly chasing: number;
  /** Set by the raid every frame: the player passes for one of the staff (his torch is on). Guards who are not chasing then do not
   *  react to him in their light, and one who came for a shot searches on without being alarmed; those already chasing go on.
   *  The moment it is false again they see him as usual, after the usual short delay. */
  disguised: boolean;
  /** Places them for a new raid, never within 35 metres or in sight of the player. */
  start(seed: number): void;
  stop(): void;
  update(dt: number): void;
  /** The player is behind a closed door: every chase ends at once, and the guards near that door walk away from it. */
  hidden(at: THREE.Vector3 | null): void;
  /** A shot at a place: guards within `metres` turn, walk there quickly with state `look`, search a few seconds and go back. No shouting, no chase unless one sees him. */
  noise(at: THREE.Vector3, metres: number): void;
  /** First guard on a line of sight (direction of length 1), walls in the way counted. */
  ray(from: THREE.Vector3, direction: THREE.Vector3, range: number): { guard: Guard; part: 'head' | 'body'; point: THREE.Vector3; distance: number } | null;
  /** The guard a knife would reach: near, roughly in front, nothing in between. */
  near(from: THREE.Vector3, direction: THREE.Vector3, reach: number): Guard | null;
  /** Puts a guard down (`dead`), or lets him flinch; one who is hit knows where the player is. */
  strike(guard: Guard, dead: boolean, from: THREE.Vector3): void;
  /** Called when a guard first sees the player, when nobody chases him any more, and when the handcuffs close. */
  on: { seen(guard: Guard): void; lost(): void; caught(guard: Guard): void };
}

export type Weapon = 'knife' | 'pistol';
/** What takes one of the two places of the bag; the names are those of the items in the save. */
export type Tool = Weapon | 'pliers' | 'raidtorch';
/** src/game/raid/weapons/: what the player's hands and weapons look like. Only pictures: whether something hits is decided in combat.ts. */
export interface WeaponView {
  readonly held: Weapon | null;
  /** Takes a weapon in hand or puts it away. `ready` is false until the hands are there. */
  take(weapon: Weapon | null): void;
  readonly ready: boolean;
  /** Each plays once and calls back at the moment that counts: the blade arriving, the new magazine in place. */
  fire(empty: boolean): void;
  reload(rounds: number, done: () => void): void;
  stab(target: THREE.Vector3, hit: () => void): void;
  /** Both wrists come forward and the cuffs close; about RULES.cuff.seconds long. */
  cuffed(done: () => void): void;
  /** Bent over a lock, until it is called with null. `progress` from 0 to 1. */
  picking(progress: number | null, lock?: THREE.Vector3, tool?: 'pick' | 'pliers'): void;
  /** 0 while the tool can follow the lock, 1 when it has lost contact. */
  strayed(lock: THREE.Vector3): number;
  /** Drops everything at once, for the end of a raid. */
  reset(): void;
  /** In GameSystem.update and .late, see hands/rig.ts. */
  update(dt: number): void; late(dt: number): void;
}
/** The raid's chest: `open` from 0 to 1. Made by weapons/chest.ts, placed by rooms.ts and outdoors.ts. */
export interface Chest { readonly object: THREE.Object3D; open: number; /** Nothing lies in it any more. */ empty: boolean; dispose(): void }

/** Names of the new sounds, made by src/audio and played with RaidSound.play. */
export type RaidCue =
  | 'shout' | 'answer' | 'lost' | 'cuffs' | 'fall'
  | 'shot' | 'dry' | 'reload' | 'stab' | 'draw'
  | 'pick' | 'snip' | 'unlock' | 'jam' | 'door' | 'chest' | 'breath' | 'steps' | 'escaped' | 'failed';
export interface RaidSound { play(cue: RaidCue, at?: THREE.Vector3, volume?: number): void; /** Tension music or pulse, 0 to 1. */ tension(amount: number): void }
