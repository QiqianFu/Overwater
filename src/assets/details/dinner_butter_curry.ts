import type { AssetMeta } from '../kit';
import { curry } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.224, 0.174], height: 0.075, overwater: false };
export function build() { return curry(false); }
