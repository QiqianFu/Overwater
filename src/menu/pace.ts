/** Keeps the frames below a limit. It counts from due time to due time, so that the average is right on any screen. */
export class FrameLimit {
  /** Frames per second; 0 = no limit. */
  limit = 0; private due = 0;
  /** May a frame be drawn now? Milliseconds. */
  pass(now: number) {
    if (!this.limit) return true;
    const step = 1000 / this.limit; if (now < this.due - Math.min(2, step * 0.15)) return false; // the screen is never exactly on time
    this.due = Math.max(this.due + step, now - step * 0.5); if (this.due < now - 1 || this.due > now + step) this.due = now + step; return true;
  }
}

const mid = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
/** Seconds between two looks at the times; frames per look at the least. */
const LOOK = 1.2, LEAST = 20, STEP = 0.05;

/**
 * Chooses the share of the full resolution at which the picture is drawn, from the time that the graphics card needs for a
 * frame. It goes down soon, when most frames of a second were too slow; it goes up late and in small steps, and only when the
 * finer picture is expected to fit with room to spare. What has once turned out too fine is not tried again for a minute.
 */
export class Adaptive {
  min = 0.5; max = 1;
  value = 1;
  private times: number[] = []; private gaps: number[] = []; private at = 0; private calm = 0; private wall = Infinity; private wallUntil = 0; private raised = -1e9;
  /** Milliseconds that a frame may take. */ budget = 1000 / 60;

  restart(value: number, now: number) { this.value = Math.min(this.max, Math.max(this.min, value)); this.times.length = this.gaps.length = 0; this.at = now + 1500; this.calm = 0; }

  /**
   * One frame: milliseconds on the graphics card (null when the browser does not tell) and since the last frame. Returns the
   * new share when it changes, else null.
   */
  frame(now: number, gpu: number | null, gap: number) {
    if (now < this.at) { this.times.length = this.gaps.length = 0; return null; } // the first moments after a change do not count
    if (gpu !== null) this.times.push(gpu); if (gap < 250) this.gaps.push(gap);
    const { budget } = this, known = this.times.length > this.gaps.length / 2; if (now - this.at < LOOK * 1000 || this.gaps.length < Math.min(LEAST, 900 / budget)) return null;
    // without the times of the card only the pace of the frames is known: fine, or late
    const t = known ? mid(this.times) : mid(this.gaps) > budget * 1.2 ? mid(this.gaps) : budget * 0.6; this.times.length = this.gaps.length = 0; this.at = now;
    if (now > this.wallUntil) this.wall = Infinity;
    // about a quarter of the work, such as the shadows, does not depend on the resolution
    const expect = (v: number) => t * (0.25 + 0.75 * (v / this.value) ** 2), snap = (v: number) => Math.round(v / STEP) * STEP;
    if (t > budget * 0.92 && this.value > this.min) {
      let v = this.value; while (v > this.min + 1e-6 && expect(v) > budget * 0.78) v -= STEP;
      if (now - this.raised < 15000 || this.value < this.wall) { this.wall = this.value; this.wallUntil = now + 60000; }
      return this.change(snap(v), now);
    }
    const v = snap(this.value + STEP * 2); this.calm = this.value < this.max && expect(Math.min(v, this.max)) < budget * 0.75 && v < this.wall ? this.calm + 1 : 0;
    if (this.calm < 3) return null; this.raised = now; return this.change(v, now);
  }
  private change(v: number, now: number) { v = Math.min(this.max, Math.max(this.min, v)); this.calm = 0; if (Math.abs(v - this.value) < 1e-3) return null; this.value = v; this.at = now + 400; return v; }
}

/** What each preset costs compared with medium, at the same number of pixels per page pixel (low draws fewer by itself). */
const COST = { low: 0.6, medium: 1, high: 2.4 };
/** The preset that a card can manage at 60 frames a second, from the milliseconds of a frame at preset `tier` drawn at `scale`. */
export function advise(ms: number, tier: keyof typeof COST, scale: number): { tier: keyof typeof COST; ms: number } {
  const full = tier === 'low' ? 0.6 : 1, medium = (ms / (0.25 + 0.75 * (scale / full) ** 2)) / COST[tier];
  return { ms: +medium.toFixed(2), tier: medium * COST.high < 12.5 ? 'high' : medium < 13.5 ? 'medium' : 'low' };
}
