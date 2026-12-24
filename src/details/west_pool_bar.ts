import type { DetailPlacement } from '../assets/kit';
import { cellar, lounge, lunch, service } from './bar_lib/service';

export const details: DetailPlacement[] = [];
const surface = service(details, 801);
const island = surface(0, 2.4 + 0.032, -6.11);
island('espresso', 0.04, 0);
island('shakers', -0.61, 0.127);
island('fruit', 1.08, 0.037);
for (let i = 0; i < 3; i++) {
  island(cellar[i], -1.164 + 0.317 * i, -0.169, 0.024);
  island('tumblers', 0.59, (i - 1) * 0.133, -0.012, 0.93);
}
island('champagne', -1.061, 0.087, 0.1, 0.93);

// The two ellipses at y=2.615 have offsets -0.61 and +0.12.
function counter(a: number, offset = -0.25) {
  return surface((3.45 + offset) * Math.sin(a), 2.615, -6.11 + (1.95 + offset) * Math.cos(a),
    Math.atan2((1.95 + offset) * Math.sin(a), (3.45 + offset) * Math.cos(a)));
}
counter(-0.16, -0.41)('draught', 0, 0, Math.PI);
counter(0.16, -0.39)('shakers');
counter(0, -0.08)('menu', 0, 0, -0.1);
for (const s of [-1, 1]) {
  counter(s * 0.333, -0.09)(s < 0 ? 'coconut' : 'sunrise', 0, 0, s * 0.3);
  counter(s * 0.525, -0.2)('snacks');
  counter(s * 0.653, -0.121)(s < 0 ? 'water' : 'daiquiri');
  counter(s * 0.9, -0.14)('lantern');
  counter(s * 1.15)(s < 0 ? 'champagne' : 'fruit');
  counter(s * 1.53)('menu', 0, 0, -s * 0.13);
  counter(s * 1.86)('tumblers');
  counter(s * 2.14)(s < 0 ? 'stemware' : 'draught', 0, 0, Math.PI);
  counter(s * 2.39)('lantern');
  for (let i = 0; i < 3; i++) {
    counter(s * (2.55 + i * 0.113), -0.343)(cellar[(i + s + 1) % 3], 0, 0, 0, 1.03 - i * 0.039);
    counter(s * (2.56 + i * 0.153), -0.086)('tumblers', 0, 0, 0, 0.97);
  }

  // Round tabletops and the four chair normals under each end hip.
  const x = s * 7.38, y = 2.219 + 0.075, z = -3.2;
  surface(x, y, z)('lantern');
  for (let i = 0; i < 4; i++) {
    const a = 0.36 + i * Math.PI / 2;
    const seat = surface(x + 0.535 * Math.sin(a), y, z + 0.535 * Math.cos(a), a);
    const order = s < 0 ? ['fish', 'salad', 'club', 'setting'] : ['burger', 'setting', 'pizza', 'salad'];
    lunch(seat, order[i], ['water', 'daiquiri', 'sunrise', 'water'][i], s);
  }

  const sofas = [[1.64, -1.99, 0], [4.32, -0.46, -0.7854], [6.81, 2.03, -0.7854]];
  sofas.forEach(([u, v, a], i) => {
    const table = surface(s * (u + 1.09 * Math.sin(a)), 1.52 + 0.42 + 0.009,
      v + 1.09 * Math.cos(a), Math.PI + s * a);
    lounge(table, i + (s < 0 ? 0 : 3));
  });
}
