// Dimensions before the hall is shifted to the footprint centre. Angles are about +Y.
export const hallZ = -3.25;
export const tableTop = 2.482;
export const clothTop = 2.494;
export const counter = { x: -5.87, z: 0, length: 4.4, width: 0.94, top: 2.68 };
export const hallTables: [number, number, number][] = [
  [-2.03, -5.32, -0.11], [2.03, -5.32, 0.11],
  [-1.75, -2.17, 0], [1.96, -2.17, 0.08],
  [-1.75, 0.97, 0], [1.96, 0.97, -0.08],
  [-2, 5.31, 0], [2, 5.31, 0],
  [-4.03, -2.4, 0], [-4.03, 0.8, 0],
  [5.32, -2.36, -0.12], [5.32, 1.48, 0.15],
];
export const deckTables: typeof hallTables = [];
for (const a of [-Math.PI / 4, 0, Math.PI / 4]) {
  for (const x of [-1.34, 1.34]) {
    deckTables.push([x * Math.cos(a) + 14.05 * Math.sin(a), 14.05 * Math.cos(a) - x * Math.sin(a), a]);
  }
}
