import type { AssetMeta } from '../kit';
import { trio } from './bar_lib/cellar';

export const meta: AssetMeta = { footprint: [0.292, 0.102], height: 0.339, overwater: false };
export const build = () => trio(1);
