import { place } from './buffet/table';
import { size } from './buffet/forms';

export const meta = size(560, 390, 162);

export function build() {
  const k = place(true);
  k.box([82, 9, 173], [213, 7.5, 58], 'fabric', 0xfff8e7, 0.08);
  k.beam([198, 11, -20], [216, 19, 134], 42, 6, 'fabric', 0xebe0cf);
  k.oval([-20, 14, 19], [80, 3, 45], 0xb6551f, 10, 2, -0.33, 'glass');
  for (let i = 0; i < 3; i++)
    k.oval([-59 + i * 27, 24, 10 + i * 9], [19, 13, 29], k.shade(0xfa9364), 6, 3, 0.38);
  for (const [x, z] of [[23, 85], [40, 69], [52, 50], [-54, 79], [-68, 56]])
    k.oval([x, 17, z], [9, 6, 7], k.shade(0x7d9c2b), 5, 2);
  k.leaf([-37, 35, 16], 38, 17, 9, 0.9);
  return k.finish();
}
