import type { AssetMeta } from '../kit';
import { warmer } from './dinner_shared/warmer';

export const meta: AssetMeta = { footprint: [0.514,0.322], height: 0.167, overwater: false };
export function build() { return warmer(false); }
