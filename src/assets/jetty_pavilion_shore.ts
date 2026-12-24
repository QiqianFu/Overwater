import type { AssetMeta, Detail } from './kit';
import { build as pavilion } from './jetty_pavilion_small';

export const meta: AssetMeta = { footprint: [7, 6], height: 5.88, overwater: true };

// The same shelter on a wider landing.
export function build(detail: Detail) { return pavilion(detail, meta.footprint[0]); }
