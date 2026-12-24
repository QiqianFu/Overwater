// What is shut during a raid ("夺宝行动"): the villas that stand in the sea west of the island (301-336, 401-404), with their
// walkways, spurs and the cross pier. They hang on one bridge only (`walkway_stem` of data/layout.json), which a barrier cuts
// shortly after it leaves the land. The spa, the restaurant over the water, the dive jetty, the arrival jetty and the lagoon villas (on the shore) stay open.
// Pure data, no three.js. A test checks against the net of ways that the barrier separates exactly this part.

/** A transparent wall across a bridge. `at` is the middle of its foot on the deck; `yaw` turns about +y so that local +z points
 *  along the bridge into the closed part (the wall itself spans local x); metres. */
export interface Barrier { id: string; at: [number, number, number]; yaw: number; width: number; height: number }

// 9 m along the stem from its landing at (-97, 88): the shore is crossed after 3 m, the deck is level at 1.6 here
const AT = [-104.69, 92.68], ALONG = [-0.854, 0.5202];
export const BARRIERS: readonly Barrier[] = [{ id: 'walkway_stem', at: [AT[0], 1.6, AT[1]], yaw: Math.atan2(ALONG[0], ALONG[1]), width: 4.3, height: 3.2 }];

// centre lines of the drivable walkways, simplified to 1.5 m; every villa, spur and deck of the group lies within 38.5 m of them
const LINES: [number, number][][] = [
  [[-97, 88], [-138.9, 112.2], [-161.7, 118.4], [-186.7, 120.1], [-241.7, 111.3]],
  [[-241.7, 111.3], [-270, 100.3], [-313.3, 92.8], [-375, 96.6], [-425.3, 106.2], [-458.7, 116.6], [-483.7, 130.8], [-494.4, 141.7]],
  [[-241.7, 111.3], [-305, 144.2], [-363.3, 155.4], [-400.3, 157.9], [-433.7, 155.8], [-467, 151.7], [-494.4, 141.7]],
  [[-494.4, 141.7], [-523.3, 130.6]],
  [[-494.4, 141.7], [-518.9, 158.9]],
];
const REACH = 42;

/** Signed metres past the barrier along the bridge: positive on the closed side. */
export const beyond = (x: number, z: number) => (x - AT[0]) * ALONG[0] + (z - AT[1]) * ALONG[1];

/** Is this place in the part that is shut in a raid: the villas in the sea, their jetties and the water right around them?
 *  Nothing on land and no other building over water is. */
export function closed(x: number, z: number): boolean {
  if (beyond(x, z) <= 0 || x > -97) return false;
  for (const line of LINES) for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], dx = line[i + 1][0] - ax, dz = line[i + 1][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(x - ax - t * dx, z - az - t * dz) <= REACH) return true;
  }
  return false;
}

/** Does the straight step from a to b go through a barrier? For anything that moves on the deck. */
export function barred(ax: number, az: number, bx: number, bz: number): boolean {
  const a = beyond(ax, az), b = beyond(bx, bz);
  if (a > 0 === b > 0) return false;
  const t = a / (a - b), x = ax + (bx - ax) * t, z = az + (bz - az) * t;
  return Math.hypot(x - AT[0], z - AT[1]) <= BARRIERS[0].width / 2 + 0.6;
}
