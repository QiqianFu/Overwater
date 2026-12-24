import { chosen } from './settings';

/**
 * State of the offline recording (?tier=film), for a recorder that draws a film frame by frame and is not part of this repository. In a game it is never on.
 * There a frame may take as long as it likes, so nothing is spread over several frames, nothing fades in with distance, and
 * whatever chooses its detail by distance measures it from the whole way of the camera in the shot instead of from the eye:
 * then no choice changes while the camera moves.
 */
export const offline = {
  on: chosen.tier === 'film',
  /** Where the camera goes in the shot that is being recorded; empty before it is known. */
  path: [] as { x: number; y: number; z: number }[],
  /** The first of the drawings that make up one frame of the film: still shadows are drawn anew with it. */
  first: true,
  /** Metres within which corals grow, and within which they have their finest form; set per shot. */
  reef: { far: 160, near: 45, mid: 110, fine: 18 },
};
/** Squared distance from a point to the nearest place of the camera's way. */
export function pathDistance2(x: number, y: number, z: number, eye: { x: number; y: number; z: number }) {
  let best = (eye.x - x) ** 2 + (eye.y - y) ** 2 + (eye.z - z) ** 2;
  if (offline.path.length) { best = Infinity; for (const p of offline.path) { const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2; if (d < best) best = d; } }
  return best;
}
