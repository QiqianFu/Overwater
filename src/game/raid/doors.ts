import * as THREE from 'three/webgpu';
import type { Placed } from '../../world/assets';
import type { CollisionWorld } from '../../world/physics';
import { closed } from './zone';

/**
 * A front door as the model has it: middle of the sill, the way out of the house, and the lock. The numbers are those of the
 * model sources (src/assets/<asset>.ts; there `entry()`, `bay(…, true)` and `panel(…, true)`). `clear`: metres from the leaf to where one stands.
 */
interface LocalDoor { at: [number, number, number]; out: [number, number]; lock: [number, number, number]; clear: number }
export interface Door {
  /** Building, and `.1`, `.2` … where it has several. */
  id: string; asset: string;
  /** Middle of the leaf at the height of the sill; the lock; the direction out of the house, level and of length 1; the feet of somebody who works at the lock. */
  at: THREE.Vector3; lock: THREE.Vector3; out: THREE.Vector3; stand: THREE.Vector3;
}

const both = (d: LocalDoor): LocalDoor[] => [1, -1].map((s) => ({ ...d, at: [s * d.at[0], d.at[1], d.at[2]], out: [s * d.out[0], 0], lock: [s * d.lock[0], d.lock[1], d.at[2] - s * (d.lock[2] - d.at[2])] }));
/** `entry()` of beach_villa.ts in a wall that faces the land: the handle is 0.374 m beside the middle. */
const land = (x: number, z: number): LocalDoor => ({ at: [x, 0.35, z - 0.05], out: [0, -1], lock: [x - 0.374, 1.43, z - 0.14], clear: 0.68 });

const LOCAL: Record<string, LocalDoor[]> = {
  beach_villa: [{ at: [-2.3, 0.35, -1.73], out: [-1, 0], lock: [-2.38, 1.43, -1.356], clear: 0.86 }],
  family_villa: both({ at: [5, 0.35, -2.23], out: [1, 0], lock: [5.08, 1.43, -1.856], clear: 0.86 }),
  beach_suite: [land(2.15, -7.04)],
  beach_residence: [land(-2.018, -7.35)],
  beach_residence_small: [land(-1.45, -6.6)],
  lagoon_villa: [{ at: [-2.34, 1.6, -4.62], out: [0, -1], lock: [-2.75, 2.56, -4.69], clear: 0.6 }],
  water_villa: [{ at: [0, 1.6, -4.95], out: [0, -1], lock: [-0.181, 2.8, -5.05], clear: 0.75 }],
  sunset_suite: [{ at: [0, 1.6, -6.05], out: [0, -1], lock: [-0.181, 2.8, -6.15], clear: 0.75 }],
};

/** All doors of the raid: guest rooms in the part of the island that is open. The houses of the staff are dark and shut. `problems` lists those that nobody can stand in front of; they are left out. */
export function findDoors(placed: readonly Placed[], physics: CollisionWorld) {
  const doors: Door[] = [], problems: string[] = [], p = new THREE.Vector3(), eye = new THREE.Vector3();
  /** Can one walk 6 metres away from here? Some gaps between the villas are closed at both ends. Feels its way in steps of 15 cm, always on from the furthest place. */
  const leads = (from: THREE.Vector3) => {
    const S = 0.15, seen = new Set(['0,0']), open = [{ i: 0, j: 0, y: from.y, d: 0 }];
    for (let n = 0; open.length && n < 6000; n++) {
      let b = 0; for (let k = 1; k < open.length; k++) if (open[k].d > open[b].d) b = k; const [{ i, j, y, d }] = open.splice(b, 1); if (d > 6) return true;
      for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const u = i + a, v = j + c, key = `${u},${v}`; if (seen.has(key)) continue; seen.add(key); const x = from.x + u * S, z = from.z + v * S, f = physics.floor(x, z, y + 0.46);
        if (Math.abs(f - y) < 0.5 && physics.push(eye.set(x, f, z), 0.46, 1.78, 0.28, true) < 0.03) open.push({ i: u, j: v, y: f, d: Math.hypot(u, v) * S });
      }
    }
    return false;
  };
  for (const b of placed) {
    // the two houses of the player open with a key and are left alone
    const list = LOCAL[b.asset.name]; if (b.prop || !list || b.item.hero || closed(b.item.x, b.item.z)) continue;
    list.forEach((d, i) => {
      const id = list.length > 1 ? `${b.item.id}.${i + 1}` : b.item.id, at = new THREE.Vector3(...d.at).applyMatrix4(b.matrix), lock = new THREE.Vector3(...d.lock).applyMatrix4(b.matrix), out = new THREE.Vector3(d.out[0], 0, d.out[1]).transformDirection(b.matrix).setY(0).normalize();
      const why = (() => {
        for (const far of [0, 0.12, 0.25]) for (const side of [0, 0.15, -0.15]) {
          p.copy(at).addScaledVector(out, d.clear + far); p.x += out.z * side; p.z -= out.x * side; p.y = physics.floor(p.x, p.z, at.y + 0.5);
          if (Math.abs(p.y - at.y) > 0.5 || physics.push(eye.copy(p), 0.46, 1.78, 0.28, true) > 0.03) continue;
          if (physics.clear(eye.copy(p).setY(p.y + 1.65), lock.clone().addScaledVector(out, 0.1), false)) return leads(p.clone()) ? null : 'shut in between two houses';
        }
        return Math.abs(p.y - at.y) > 0.5 ? `floor ${p.y.toFixed(2)} under a sill at ${at.y.toFixed(2)}` : 'no room or no sight of the lock';
      })();
      if (why) problems.push(`${id} (${b.asset.name}): ${why}`); else doors.push({ id, asset: b.asset.name, at, lock, out, stand: p.clone() });
    });
  }
  return { doors, problems };
}
