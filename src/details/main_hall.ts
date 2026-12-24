import type { DetailPlacement } from '../assets/kit';
import { rng } from '../spike/geometry';

export const details: DetailPlacement[] = [];
const random = rng(9201);
const jitter = (amount: number) => (random() * 2 - 1) * amount;
const back = Math.PI;

// Use the unshifted hall coordinates throughout, just as in the building.
function put(name: string, x: number, y: number, z: number, angle: number, scale = 1) {
  details.push({ item: 'buffet_' + name, x, y, z: z - 4.1, angle, scale });
}

type Group = [name: string, dx: number, dz: number, angle?: number, scale?: number];
function display(x: number, z: number, top: number, groups: Group[]) {
  for (const [item, dx, dz, turn = 0, scale] of groups) put(item, x + dx, top, z + dz, turn, scale);
}

// The stone caps are 1.84 m deep. Stage the front row under the warm strip,
// leaving the line z = -5.51 - 0.187 clear at both canopy uprights.
function island(x: number, groups: Group[], cards: number[]) {
  const top = 1.037 + 0.164 / 2;
  display(x, -5.51, top, groups);
  for (const dx of cards)
    put('label', x + dx + jitter(0.039), top, -5.51 + 0.764 + jitter(0.025), jitter(0.13));
}

// Sushi, iced seafood and salads. The second side opens onto the wall aisle.
island(-9.36, [
  ['plates', -1.98, 0.45], ['plates', -1.94, 0.06, 0.24, 0.86],
  ['sushi', -1.42, 0.39, -0.07, 1.12], ['maki', -0.78, 0.31, 0.21, 1.07],
  ['prawns', -0.14, 0.36, 0, 1.21], ['sushi', 0.56, 0.42, 0.09],
  ['maki', 1.13, 0.33, -0.08], ['sauces', 1.66, 0.4, 0.13],
  ['bowls', 2.04, 0.49], ['bowls', 1.99, 0.17, 0, 0.88],
  ['linen', -1.9, -0.58, back - 0.14], ['salad', -1.32, -0.52, back],
  ['salad', -0.73, -0.61, back + 0.09, 0.94], ['sauces', -0.13, -0.58, back + 0.12],
  ['prawns', 0.49, -0.55, back - 0.06], ['salad', 1.16, -0.52, -0.19, 1.06],
  ['plates', 1.76, -0.58, 0, 1.06], ['bowls', 2.08, -0.59],
  ['bowls', -1.24, -0.08, 0, 0.83], ['orchids', -0.29, -0.113, -0.28],
  ['bowls', 0.61, -0.06], ['bowls', 0.86, -0.09, 0, 0.81],
], [-1.39, -0.8, -0.14, 0.56, 1.16]);

// Wok, bamboo steamers, fried rice and sauces.
island(-3.07, [
  ['linen', -1.83, 0.39, -0.12], ['dimsum', -1.27, 0.35, 0.18],
  ['rice', -0.66, 0.37, -0.13], ['wok', 0.045, 0.32, 0.04, 1.09],
  ['dimsum', 0.76, 0.4, 0, 1.08], ['sauces', 1.34, 0.38, 0.12],
  ['plates', 1.85, 0.47], ['bowls', 1.84, 0.08],
  ['bowls', -1.83, -0.51], ['bowls', -1.51, -0.58, 0, 0.93],
  ['wok', -0.96, -0.5, back - 0.045], ['rice', -0.26, -0.57, back, 0.95],
  ['braise', 0.44, -0.5, back + 0.035], ['dimsum', 1.13, -0.57, back],
  ['linen', 1.79, -0.56, back - 0.11], ['sauces', -0.56, -0.055, back, 0.86],
  ['bowls', 0.78, -0.042, 0, 0.94], ['bowls', 1.09, -0.07],
], [-1.26, -0.67, 0.09, 0.78, 1.34]);

// Carvery and hot service. The roll-top lids open away from each guest.
island(3.32, [
  ['plates', -1.96, 0.43], ['plates', -1.94, 0.02, 0, 0.94],
  ['braise', -1.39, 0.31, -0.07], ['curry', -0.68, 0.37, -0.028],
  ['carving', 0.19, 0.316, 0.046, 1.08], ['braise', 1.02, 0.34, 0.08],
  ['linen', 1.62, 0.37, -0.11], ['plates', 2, 0.41, 0, 0.86],
  ['bowls', -1.94, -0.54], ['curry', -1.36, -0.55, back + 0.04, 1.04],
  ['rice', -0.67, -0.54, back], ['braise', 0, -0.56, back],
  ['curry', 0.75, -0.51, back - 0.06], ['sauces', 1.41, -0.6, back],
  ['plates', 1.95, -0.53], ['sauces', -0.64, -0.094, 0.06],
  ['bowls', 0.88, -0.077, 0, 0.9], ['bowls', 1.18, -0.081],
], [-1.39, -0.66, 0.27, 1.02]);

// Fresh-cut fruit. Keep tall crowns behind the platters.
island(9.33, [
  ['bowls', -1.79, 0.5], ['bowls', -1.8, 0.21, 0, 0.92],
  ['papaya', -1.29, 0.39, -0.13], ['coconuts', -0.67, 0.37, 0.07],
  ['melon', 0, 0.34, 0.03, 1.24], ['pineapple', 0.68, 0.33, -0.108],
  ['papaya', 1.27, 0.4, 0.11, 0.93], ['plates', 1.76, 0.35],
  ['linen', -1.7, -0.59, back - 0.08], ['pineapple', -1.13, -0.52, back + 0.11],
  ['melon', -0.54, -0.56, back - 0.09], ['coconuts', 0.064, -0.54, back, 1.08],
  ['papaya', 0.69, -0.53, back - 0.08], ['melon', 1.25, -0.55, back, 0.94],
  ['bowls', 1.75, -0.61], ['orchids', -0.9, -0.064, -0.09],
  ['bowls', 0.04, -0.063], ['bowls', 0.31, -0.101, 0, 0.86],
  ['orchids', 1.03, -0.072, back + 0.1, 0.91],
], [-1.26, -0.65, 0, 0.69, 1.29]);

// Wall runs are centred at +/-7.19, between x = 2.62 and 11.76 in magnitude.
const wall = 1.112 + 0.092 / 2;
display(-7.19, -9.045, wall, [
  ['coffee', -3.89, -0.121], ['cups', -3.9, 0.344, 0.06, 0.92],
  ['cups', -3.12, 0.27, -0.08], ['linen', -3.13, -0.194, -0.045],
  ['juice', -2.44, -0.147], ['cups', -2.435, 0.301],
  ['plates', -1.767, 0.214, 0, 0.87],
  ['pastries', -1.18, 0.184, -0.06], ['tower', -0.547, 0.212, 0, 0.94],
  ['pastries', 0.087, 0.166, 0.046], ['bread', 0.794, 0.207, -0.11],
  ['plates', 1.43, 0.23], ['linen', 1.935, 0.146, 0.06],
  ['cheese', 2.56, 0.17, -0.083], ['bread', 3.26, 0.161, 0.031, 1.04],
  ['cheese', 3.967, 0.164, 0.067], ['bowls', 4.4, 0.26, 0, 0.91],
]);
display(7.19, -9.045, wall, [
  ['plates', -4.279, 0.22, 0, 0.87], ['salad', -3.76, 0.165, 0.06, 0.93],
  ['sauces', -3.153, 0.162, -0.08], ['salad', -2.566, 0.184, 0, 0.93],
  ['salad', -1.976, 0.168, -0.057, 0.92], ['bowls', -1.524, 0.177],
  ['linen', -1.067, 0.166, 0.077], ['pastries', -0.45, 0.16, 0.044],
  ['tower', 0.246, 0.211], ['pastries', 0.923, 0.152, -0.067],
  ['plates', 1.587, 0.237], ['bowls', 2.02, 0.254], ['bowls', 2.07, -0.157, 0, 0.92],
  ['gelato', 3.009, -0.038], ['sauces', 4.066, -0.163],
  ['linen', 4.102, 0.271, -0.08],
]);
for (const x of [-8.37, -7.11, -4.59, -3.93, -3.23, 3.44, 4.61, 5.21, 6.76, 8.14])
  put('label', x + jitter(0.05), wall, -9.045 + 0.46, jitter(0.055));

// Narrow upper shelves between the wall piers.
for (const [x, pieces] of [
  [-7.25, ['pastries', 'melon', 'tower', 'pastries']],
  [-4.16, ['bread', 'cheese', 'bread', 'orchids']],
  [4.16, ['pineapple', 'coconuts', 'melon', 'pineapple']],
  [7.25, ['melon', 'pastries', 'papaya', 'orchids']],
] as const) {
  pieces.forEach((piece, i) => {
    const scale = piece === 'tower' ? 0.79 : 0.91 + jitter(0.025);
    put(piece, x + (i - 1.5) * 0.599 + jitter(0.021), 1.502 + 0.026 / 2,
      -9.332 + jitter(0.006), jitter(0.054), scale);
  });
}

// Two chairs per table. Leave the central candle clear, with the water
// bottle and flowers beside it. Some guests have started eating.
function table(x: number, z: number, used = 0) {
  const top = 0.846 + 0.116 / 2;
  for (const s of [-1, 1]) {
    const supper = used === s || used === 2;
    put(supper ? 'supper' : 'setting', x + jitter(supper ? 0.044 : 0.014), top, z + s * (0.332 + jitter(0.006)),
      (s === 1 ? 0 : back) + jitter(supper ? 0.072 : 0.037));
  }
  const side = random() > 0.5 ? 1 : -1;
  put('orchids', x + side * (0.399 + jitter(0.036)), top, z + jitter(0.006),
    (side === 1 ? back : 0) + jitter(0.096), 0.91 + jitter(0.05));
}
for (const x of [-11.45, -7.42, -3.51, 3.51, 7.42, 11.45]) table(x, 15.723, x === 3.51 ? 2 : x === -7.42 ? -1 : 0);
for (const x of [-11.45, -7.42, -3.51]) for (const z of [2.136, 7.253]) table(x, z, x === -3.51 ? 1 : 0);
for (const x of [4.78, 10.691]) for (const z of [0.316, 4.271, 8.039]) table(x, z, z === 4.271 ? 2 : 0);
