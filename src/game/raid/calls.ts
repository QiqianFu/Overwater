import type { Guards, RaidSound } from './types';
import { RULES } from './types';

/** Metres from the player within which steps are heard: of somebody who walks, and of somebody who runs. */
const WALK = 14, RUN = 26;
/** Metres between two steps that are heard. Running it is every other footfall, or the steps of three guards become a drum. */
const STEP = { walk: 0.67, run: 1.76 };
/** Seconds within which a second guard who sees the player does not shout as well. */
const HUSH = 2.5;

/** What the guards are heard doing. They themselves make no sound: this listens to where they are and what they are at. */
export class Calls {
  private paths = new Map<number, { x: number; z: number; way: number }>(); private time = 0; private last = -9; private answer: { due: number; by: number } | null = null;
  constructor(private guards: Guards, private sound: RaidSound) {}
  reset() { this.paths.clear(); this.time = 0; this.last = -9; this.answer = null; }

  /** Somebody has seen the player. True: he shouts; false: a colleague has only just done so. */
  seen(id: number) {
    const g = this.guards.list.find((o) => o.id === id); if (!g || this.time - this.last < HUSH) return false;
    this.last = this.time; this.sound.play('shout', g.position); this.answer = { due: this.time + 0.95, by: id }; return true;
  }

  /** The chase is over: whoever sees him next shouts again, and nobody answers any more. */
  lost() { this.last = -9; this.answer = null; }

  update(dt: number, x: number, z: number) {
    this.time += dt; const { answer, guards } = this;
    if (answer && this.time >= answer.due) { // the nearest of those who come because of the shout
      this.answer = null; const from = guards.list.find((g) => g.id === answer.by), other = from && guards.list.filter((g) => g !== from && g.state === 'chase').sort((a, b) => a.position.distanceToSquared(from.position) - b.position.distanceToSquared(from.position))[0]; if (other && other.position.distanceTo(from.position) < RULES.call + 6) this.sound.play('answer', other.position);
    }
    for (const g of guards.list) {
      let p = this.paths.get(g.id); if (!p) this.paths.set(g.id, (p = { x: g.position.x, z: g.position.z, way: 0 })); const moved = Math.hypot(g.position.x - p.x, g.position.z - p.z); p.x = g.position.x; p.z = g.position.z; if (moved > 1 || g.state === 'down') continue;
      const runs = g.state === 'chase' || g.state === 'cuff', step = runs ? STEP.run : STEP.walk; p.way += moved; if (p.way < step) continue; p.way %= step; if (Math.hypot(g.position.x - x, g.position.z - z) < (runs ? RUN : WALK)) this.sound.play('steps', g.position, runs ? 1 : 0.6);
    }
  }
}
