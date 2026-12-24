import type { DetailPlacement } from '../assets/kit';
import { rng } from '../spike/geometry';
import { cellar, drinks, lounge, lunch, service } from './bar_lib/service';

export const details: DetailPlacement[] = [];
const surface = service(details, 844), random = rng(701);
const bar = surface(0, 1.382 + 0.077, -8.59);
const bench = surface(0, 1.17 + 0.0305, -10.53);
for (let i = 0; i < 11; i++) {
  const x = -3.27 + i * 0.73;
  for (let j = 0; j < 3; j++) {
    const shelf = surface(x, 1.33 + (i % 2) * 0.216 + j * 0.51 + 0.027, -10.655);
    if (j === 2 && i % 3 !== 1) continue;
    for (const s of [-1, 1]) {
      const type = cellar[Math.floor(random() * 3)];
      shelf(type, s * 0.159, random() * 0.073 - 0.032, s * 0.049, 0.91 + random() * 0.137);
    }
  }
  // A clear strip in front of the projecting shelves.
  if (i % 4 === 3) bench('shakers', x, 0.17);
  else if (i % 4 === 2) bench('tumblers', x, 0.17);
  else bench(cellar[i % 3], x + 0.08, 0.168);
}
bar('espresso', 3.97, -0.188, Math.PI);
bar('champagne', 3.19, -0.179, -0.21);
bar('fruit', 2.48, -0.115);
bar('draught', -2.88, -0.222, Math.PI);
bar('shakers', -2.28, -0.24);
bar('champagne', -3.72, -0.171);
for (const [i, x] of [-3.45, -2.55, -1.65, 2.41, 3.31, 4.21].entries()) {
  bar(drinks[i % 4], x + random() * 0.122, 0.308, random() - 0.5);
  if (i === 1 || i === 4) bar('snacks', x - 0.331, 0.242);
}
for (const x of [-3.94, -0.914, 1.754, 4.678]) bar('menu', x, 0.238, x > 0 ? -0.19 : 0.17);
for (const x of [-1.87, 0.04, 3.72]) bar('lantern', x, 0.343);
for (let j = 0; j < 5; j++) {
  const x = -0.66 + j * 0.523;
  bar('stemware', x, -0.364);
  bar('tumblers', x + 0.023, -0.122, 0, 0.98);
  if (j % 2) bar(cellar[j % 3], x - 0.08, 0.053);
}

// Parasol poles pierce the centre of the four teak terrace tables.
let index = 0;
for (const x of [-13.71, -8.89]) for (const z of [-8.15, -3.29]) {
  const y = 1.052 + 0.083 / 2;
  surface(x, y, z)('lantern', -0.16, 0.094, 0.13);
  if (index % 8 === 0) surface(x, y, z)('menu', 0.17, -0.104, 0.12);
  for (const t of [-1, 1]) for (const s of [-1, 1]) {
    const a = t === 1 ? 0 : Math.PI;
    const seat = surface(x + s * 0.414, y, z + t * 0.355, a);
    const order = ['salad', 'burger', 'club', 'fish', 'pizza', 'salad', 'setting', 'setting'];
    lunch(seat, index < 8 ? order[index] : 'setting', index < 8 ? drinks[index % 4] : 'water', t);
    index++;
  }
}

let sofaIndex = 0;
function sofa(x: number, z: number, a: number) {
  lounge(surface(x + 1.053 * Math.sin(a), 0.3 + 0.377 + 0.073 / 2,
    z + 1.053 * Math.cos(a), Math.PI + a), sofaIndex++);
}
for (const x of [-3.35, 0.27]) sofa(x, -4.71, Math.PI);
for (const x of [6.73, 12.73]) for (const z of [-0.13, -5.28]) sofa(x, z, z < -1 ? 0 : Math.PI);
for (const z of [-10.85, -14.3]) {
  sofa(6.26, z, Math.PI / 2);
  sofa(13.43, z, -Math.PI / 2);
}

// Paired sun loungers, with the table on the pool side of each pair.
const parasols = [[-8.03, 5.38], [-8.03, 13.29], [8.78, 4.536], [8.78, 9.064], [8.78, 13.56]];
parasols.forEach(([x, z], i) => {
  const s = Math.sign(x);
  const table = surface(x - s * 1.415, 0.739 + 0.026, z, s * Math.PI / 2);
  if (i === 3) {
    table('coconut', -0.106, -0.086, 0.35);
    table('sunrise', 0.093, 0.128, -0.23);
  } else {
    table('towels', -0.094, 0.007, 0.081 - 0.035 * i, 0.97);
    if (i !== 1) table(i === 2 ? 'daiquiri' : 'water', 0.149, 0.114, -0.146);
  }
});
