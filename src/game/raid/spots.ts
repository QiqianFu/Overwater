import type { Spot } from './state';
import list from '../../../data/raid-spots.json';

/** Places for chests outdoors, worked out and checked by a script beforehand. */
export const SPOTS = list as readonly Spot[];
