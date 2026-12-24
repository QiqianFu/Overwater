import { time } from 'three/tsl';
import { WIND } from './vegetation/material';

/** The clock of the shaders in seconds, as used by the last frame. */
export const windTime = () => (time as unknown as { value: number }).value;

/**
 * Strength of the wind, 0-1, at a place and time: the only copy on the CPU of `gust` in vegetation/material.ts, which bends
 * the plants on the GPU. Change both together.
 */
export function gustAt(x: number, z: number, t: number) {
  const along = x * WIND.x + z * WIND.z, across = z * WIND.x - x * WIND.z;
  const g1 = Math.sin(along * 0.07 - t * 0.07 * WIND.speed + Math.sin(across * 0.045 + t * 0.13) * 1.3);
  const g2 = Math.sin(along * 0.19 - t * 0.19 * WIND.speed * 0.8 + across * 0.11);
  return g1 * 0.32 + g2 * 0.18 + 0.5;
}
