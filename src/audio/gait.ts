// The rhythm of the feet, shared by what one hears (index.ts) and what one sees (world/soundstate.ts, game/hands).
const fade = (x: number) => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };
export type Footing = 'wade' | 'shallow' | string;

// Integrate cycles, preserving progress through acceleration and depth changes.
// These saturating curves give 108/154 spm on land and 78/82 in deep water.
export function stepsPerSecond(speed: number, ground: Footing) {
  const land = 3.84 * speed / (speed + 2.72);
  const wade = 1.425 * speed / (speed + .23) * fade(speed);
  if (ground === 'wade') return wade;
  return ground === 'shallow' ? .45 * land + .55 * wade : land;
}
/** What the feet are in, by the depth of the water around them. */
export const footing = (depth: number, surface: string): Footing => depth >= .34 ? 'wade' : depth > .035 ? 'shallow' : surface;
