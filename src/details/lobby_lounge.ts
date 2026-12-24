import type { DetailPlacement } from '../assets/kit';
import { rng } from '../spike/geometry';
import { cellar, drinks, service } from './bar_lib/service';

export const details: DetailPlacement[] = [];
const surface = service(details, 721), random = rng(781);
// The building merges with rotation.y = PI, including its stepped display.
const cx = -(11.75 - 1.8) / 2, cz = -0.47;
for (let tier = 0; tier < 3; tier++) {
  const y = 0.976 + tier * 0.347 + 0.069 / 2;
  const n = 10 - tier;
  for (const s of [-1, 1]) {
    const shelf = surface(cx, y, cz + s * (0.665 - tier * 0.221), s === 1 ? 0 : Math.PI);
    for (let j = 0; j < n; j++) {
      const type = cellar[(tier + Math.floor(random() * 2.85)) % 3];
      shelf(type, (j - (n - 1) / 2) * 0.31, random() * 0.032 - 0.015, random() * 0.12 - 0.06,
        0.91 + random() * 0.091);
    }
  }
}

function counter(a: number, r = 2.938) {
  return surface(cx - r * Math.sin(a), 1.283, cz + r * Math.cos(a), -a);
}
// Leave the rear service gate open. Brass counter lights occupy every odd stool.
for (let i = -6; i <= 6; i++) {
  const a = i * 0.389;
  if (i % 2) {
    counter(a, 3.079)(drinks[(i + 6 + (i < 0 ? 1 : 0)) % 4], 0.247, 0, -0.29);
    counter(a, 2.93)('snacks', -0.316, -0.023);
  } else if (i === -6 || i === 6) {
    counter(a)('menu', 0, 0.043, Math.sign(i) * 0.24);
  } else {
    counter(a, 3.068)(i === 0 ? 'daiquiri' : 'water', -0.12, 0, 0.36);
  }
}
counter(0.73, 2.818)('shakers');
counter(1.52, 2.849)('fruit');
counter(-0.814, 2.855)('champagne', 0, 0, 0.19);
counter(-1.51, 2.822)('draught', 0, 0, Math.PI);
counter(-2.689)('espresso', 0, 0, Math.PI);
counter(2.69)('stemware');
for (const a of [-2.158, -1.777, -0.512, -0.158, 0.139, 0.48, 1.025, 1.802, 2.171, 2.431])
  counter(a, 2.744)('tumblers', 0, 0, 0.019, 0.93);

const tables = [[2.14, -7], [7.25, -7], [2.55, 7.58], [7.2, 7.58], [-4.33, -5.55], [-8.14, -5.55]];
tables.forEach(([x, z], i) => {
  const table = surface(-x, 0.432 + 0.051, -z);
  table('lantern', 0, -0.025);
  table(i % 2 ? 'snacks' : 'menu', 0.343, 0.055, -0.23);
  if (i === 2) table('champagne', -0.332, -0.028, 0.32);
  else table(i % 2 ? 'pizza' : 'snacks', -0.345, -0.024, i * 0.34);
  table(drinks[(i + 2) % 4], 0.084, 0.38, 0.23);
  if (i !== 0) table(i % 2 === 1 ? 'daiquiri' : 'sunrise', -0.104, -0.361, 2.81);
});
