import { RULES } from '../types';

// The fan of light of a guard's torch, as numbers. The picture on the ground (light.ts) and the decision whether the player is
// seen (squad.ts) both read `win` of the same Fan with the same rule, so that nothing is ever seen outside the light.

/** Directions around a guard in which the reach of his light is measured: the whole circle in BINS steps, fixed in the world. */
export const BINS = 256, STEP = (Math.PI * 2) / BINS;
/** Directions that are kept up to date around the way he faces: 64 of them cover 90 degrees, the fan itself needs 55. */
export const WINDOW = 64;
export const HALF = RULES.sight.half, RANGE = RULES.sight.range;
/** Height above his feet at which the light is cut off by solid things: over railings and sunbeds, under eaves. */
export const BEAM = 1.25;
/** The light reaches floors this far below and above the floor he stands on: down to the sea bed beside a jetty, up a few steps. */
export const BELOW = 4.5, ABOVE = 1.3;
/** Two neighbouring directions whose reach differs by less than this belong to one wall: the edge runs straight between them. */
export const JOIN = 0.8;

const SIN = new Float32Array(BINS), COS = new Float32Array(BINS); for (let b = 0; b < BINS; b++) { SIN[b] = Math.sin(b * STEP); COS[b] = Math.cos(b * STEP); }

export class Fan {
  /** Where he stands and the way he faces. */
  x = 0; y = 0; z = 0; angle = 0;
  /** Per direction: metres to the first solid thing when it was measured, his place along that direction then, and when. */
  readonly reach = new Float32Array(BINS).fill(RANGE); readonly from = new Float32Array(BINS); readonly stamp = new Int32Array(BINS).fill(-1e9);
  /** The first direction of the window, the angle of it, and the reach of each direction of the window as it is now. */
  first = 0; start = 0; readonly win = new Float32Array(WINDOW).fill(RANGE);

  private stale = true;

  /** Puts the window around the way he faces. */
  place(x: number, y: number, z: number, angle: number) {
    this.x = x; this.y = y; this.z = z; this.angle = angle; this.first = Math.round((angle - (WINDOW / 2) * STEP) / STEP); this.start = this.first * STEP; this.stale = true;
  }
  /** Works out the reach in every direction of the window from where he stands now, if that has not been done since he moved. */
  fill() { if (!this.stale) return this.win; this.stale = false; for (let i = 0; i < WINDOW; i++) this.win[i] = this.now((this.first + i) & (BINS - 1)); return this.win; }
  /** Reach in one direction from where he stands now: a wall that was 8 m away is 7 m away after a metre towards it. */
  now(b: number) {
    const r = this.reach[b]; if (r >= RANGE) return RANGE;
    const d = r - (this.x * SIN[b] + this.z * COS[b] - this.from[b]);
    return d < 0 ? 0 : d > RANGE ? RANGE : d;
  }
  set(b: number, reach: number, frame: number) { this.reach[b] = Math.min(RANGE, reach); this.from[b] = this.x * SIN[b] + this.z * COS[b]; this.stamp[b] = frame; this.stale = true; }

  /** Is a point on a floor in the light? The same rule as in the shader of light.ts. */
  holds(px: number, py: number, pz: number) {
    const dx = px - this.x, dz = pz - this.z, d2 = dx * dx + dz * dz; if (d2 > RANGE * RANGE) return false;
    if (py < this.y - BELOW || py > this.y + ABOVE) return false;
    let rel = (Math.atan2(dx, dz) - this.start) % (Math.PI * 2); if (rel < 0) rel += Math.PI * 2;
    let mid = (this.angle - this.start) % (Math.PI * 2); if (mid < 0) mid += Math.PI * 2;
    if (Math.abs(rel - mid) > HALF) return false;
    const f = rel / STEP, i = Math.floor(f); if (i < 0 || i >= WINDOW - 1) return false; this.fill();
    const a = this.win[i], b = this.win[i + 1], t = f - i, r = Math.abs(a - b) < JOIN ? a + (b - a) * t : t < 0.5 ? a : b;
    return d2 < r * r;
  }
  /** The two directions on either side of a point: these decide whether it is in the light. */
  beside(px: number, pz: number) { return Math.floor(Math.atan2(px - this.x, pz - this.z) / STEP); }
}
