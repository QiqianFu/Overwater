import type { V3 } from '../kit';
import { place } from './buffet/table';
import { size, cream } from './buffet/forms';

export const meta = size(560, 390, 162);

export function build() {
  const k = place(false);
  // Folded white linen standing on the plate, with a central pleat.
  const a: V3 = [-94, 13, 74], b: V3 = [57, 13, 74], c: V3 = [-18, 13, -45];
  const apex: V3 = [-24, 151, -15], fold: V3 = [-27, 13, 85];
  k.face([a, fold, apex], 'fabric', cream);
  k.face([fold, b, apex], 'fabric', 0xe7dcc4);
  k.face([c, a, apex], 'fabric', 0xf3ead6);
  k.face([b, c, apex], 'fabric', cream);
  const flap: V3 = [29, 108, 25];
  k.face([a, fold, flap], 'fabric', 0xfff9ee);
  k.face([fold, b, flap], 'fabric', 0xe6d7b9);
  k.face([b, a, flap], 'fabric', 0xf1ebdf);
  return k.finish();
}
