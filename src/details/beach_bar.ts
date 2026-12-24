import type { DetailPlacement } from '../assets/kit';
import { cellar, service } from './bar_lib/service';

export const details: DetailPlacement[] = [];
const surface = service(details, 699);
function polar(a: number, r: number, y = 1.1) {
  return surface(r * Math.sin(a), y, r * Math.cos(a), a);
}

// The central post passes through both tiers, leaving a ring of usable shelf.
for (const [n, r, y] of [[8, 0.461, 1.224 + 0.084], [6, 0.34, 1.745 + 0.067]]) {
  for (let i = 0; i < n; i++) {
    const a = (i + (n === 6 ? 0.36 : 0)) * Math.PI * 2 / n;
    polar(a, r, y)(cellar[(i + n) % 3], 0, 0, 0, 0.935 + 0.029 * (i % 4));
  }
}

// Five bays between the six posts at 30 + 60n degrees. Keep the gate clear.
polar(0, 1.52)('fruit');
polar(-0.188, 1.836)('sunrise', 0, 0, 0.27);
polar(0.026, 1.81)('snacks');
polar(0.219, 1.787)('coconut');
polar(0.388, 1.473)('shakers');
polar(-0.349, 1.458)('tumblers', 0, 0, 0, 0.89);
polar(-1.098, 1.536)('draught', 0, 0, Math.PI);
polar(-0.784, 1.855)('daiquiri');
polar(-0.919, 1.807)('snacks');
polar(-1.33, 1.81)('menu', 0, 0, 0.14);
polar(0.798, 1.825)('coconut', 0, 0, -0.23);
polar(1.066, 1.553)('champagne', 0, 0, 0.12);
polar(1.282, 1.832)('sunrise');
polar(1.377, 1.456)('tumblers', 0, 0, 0, 0.94);
polar(-2.072, 1.673)('stemware');
polar(-2.349, 1.456)('wine');
polar(-1.79, 1.436)('gin');
polar(2.061, 1.497)('fruit');
polar(2.291, 1.817)('daiquiri');
polar(1.915, 1.812)('snacks');
for (const s of [-1, 1]) {
  polar(1.786 * s, 1.807)('lantern');
  polar(2.438 * s, 1.779)('menu', 0, 0, s * 0.21);
}
