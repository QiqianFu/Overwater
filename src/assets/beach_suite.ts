import type { AssetMeta, Detail, PoolSpec } from './kit';
import { build as buildBeach } from './beach_villa';

export const meta: AssetMeta = { footprint: [9.5, 17], height: 5.51, overwater: false };
/** The plunge pool in front of the veranda: a white tub in a raised blue-tiled plinth, steps at the end by the house. */
export const pools: PoolSpec[] = [{
  outline: [[0.14, 1.68], [3.74, 1.68], [3.74, 8.31], [0.14, 8.31]], level: 0.569, depth: 1.2, tile: 0xdcebec, floor: 0xd2e6e8, pale: 0xeef4f2,
  steps: [{ edge: 0, from: 0, to: 1, count: 3, run: 0.29 }],
}];
// Veranda and entry y = 0.35, steps y = 0.175, pool coping y = 0.64, water y = 0.569.

const ivory = 0xece3d2, walnut = 0x79472f;

export function build(detail: Detail) {
  return buildBeach(detail, k => {
    k.roof(9.28, -7.65, 1.04, meta.height);
    k.room(0, 8.02, -7.04, -1.64, 4.75, true);
    k.deck(0, 8.84, -1.83, 1.5);
    k.pool(1.94, 3.98, 1.49, 8.5);
    k.box([3.54, 0.169, 0.4], [-2.21, 0.0905, 1.68], 'stone', 0xb6a796);
    for (const side of [-1, 1]) {
      k.screen(side * 4.45, -1.79, 8.42, 2.26, 0.04, walnut);
      k.post(side * 3.79, 0.76, true);
      k.lamp(side * 2.78, -1.54);
    }
    k.loungers(2.16, -1.13);
    k.settee(-2.41, -0.946);

    // The landward path is recessed between the white privacy wall and the
    // smaller return beside the timber door, as at the entry to suite 166.
    k.box([5.086, 2.297, 1.45], [-1.44, 1.1485, -7.729], 'plaster', ivory);
    k.entry(2.15, -7.04);
    k.box([2.12, 0.35, 1.11], [2.19, 0.175, -7.564], 'stone', 0xb29d86);
    k.box([2.02, 0.169, 0.38], [2.19, 0.0905, -8.31], 'stone', 0xcebda5);
    if (!detail) return;
    k.box([0.18, 2.355, 1.39], [3.39, 1.1775, -7.684], 'plaster', ivory);
    k.box([5.135, 0.056, 1.473], [-1.44, 2.32, -7.749], 'stone', 0xd7cbb5);
    k.box([0.437, 0.357, 0.041], [0.787, 1.59, -8.469], 'metal', 0x785e47);
    k.box([8.06, 0.164, 0.17], [0, 2.868, 0.763], 'wood', walnut);
    for (const side of [-1, 1]) {
      k.box([0.126, 0.189, 5.46], [side * 4.02, 0.111, -4.32], 'stone', 0xbbaa94);
      k.box([0.121, 2.879, 0.149], [side * 4.027, 1.54, -6.928], 'wood', walnut);
      k.lamp(side * 4.353, 4.21, 1.966);
    }
    if (!k.near) return;
    k.box([5.147, 0.215, 0.114], [-1.44, 0.113, -8.421], 'stone', 0xc2b6a5);
    k.lamp(0.78, -8.415, 2.04);
    // Raised brass emblem on the entry plaque.
    for (const s of [-1, 1]) {
      k.beam([0.787 + s * 0.017, 1.49, -8.491], [0.787 + s * 0.109, 1.64, -8.491], 0.012, 0.033, 'metal', 0xe3c48d);
      k.box([0.11, 0.931, 0.12], [-2.945 + s * 0.23, 0.466, 7.904], 'wood', walnut);
    }
    k.box([0.565, 0.115, 0.131], [-2.945, 0.922, 7.904], 'wood', walnut);
    k.box([0.511, 0.068, 0.097], [-2.945, 0.842, 7.904], 'lamp', 0xffcc84);

    // Slatted towel stand and short boardwalk through the sand beside the pool.
    for (const side of [-1, 1])
      k.beam([-4.02, 0.34, side * 0.503], [-4.28, 1.52, side * 0.503], 0.049, 0.059, 'wood', walnut);
    for (let i = 0; i < 3; i++)
      k.box([0.061, 0.044, 1.193], [-4.265 + 0.069 * i, 1.464 - 0.3 * i, 0], 'wood', k.stain(walnut));
    k.box([0.044, 0.52, 0.482], [-4.16, 1.18, -0.12], 'fabric', 0xf1e9d8);
    for (let i = 0; i < 9; i++)
      k.box([0.907, 0.061, 0.371], [-2.24, 0.031, 2.015 + i * 0.505], 'stone', k.stain(0xc8bba6));
    // High shuttered side windows are tucked under the two long eaves.
    for (const side of [-1, 1]) {
      k.box([0.065, 1.15, 2.643], [side * 4.023, 1.931, -4.25], 'glass', 0x203f48);
      for (const end of [-1, 1]) {
        k.box([0.105, 0.09, 2.802], [side * 4.058, 1.931 + 0.569 * end, -4.25], 'wood', walnut);
        k.box([0.107, 1.185, 0.085], [side * 4.048, 1.931, -4.25 + end * 1.341], 'wood', walnut);
      }
      for (let i = 0; i < 10; i++)
        k.box([0.083, 0.075, 2.624], [side * 4.091, 1.45 + 0.106 * i, -4.25], 'wood', k.stain(0x955c3b));
    }
  });
}
