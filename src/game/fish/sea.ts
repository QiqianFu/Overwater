import type { World } from '../../world/world';

/**
 * The one place where the fish ask for the height of the sea. Without a wave model the sea is flat at y = 0.
 */
export interface Sea { height(x: number, z: number, t: number): number; /** Seconds on the clock of the waves. */ time(): number }

export function seaOf(world: World): Sea {
  // src/world/water.ts offers the sea as `surface`, with its own clock: the time of the frame that was drawn last
  const s = (world.water as unknown as { surface?: { height(x: number, z: number, t?: number): number; time: number } }).surface;
  if (s && typeof s.height === 'function') return { height: (x, z, t) => s.height(x, z, t), time: () => s.time };
  return { height: () => 0, time: () => performance.now() / 1000 };
}
