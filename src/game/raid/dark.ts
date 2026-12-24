import * as THREE from 'three/webgpu';
import { MAT } from '../../assets/kit';
import { texturesSwapped } from '../../world/chunks';
import type { World } from '../../world/world';

/** Metres around a building within which its lamps are counted as its own. */
const AROUND = 1.2;

/**
 * The houses of the staff lie dark during a raid: no lamp at their walls, no light behind their windows. Lamps go out in the
 * light field; what glows on the model itself is told by the class of its triangles, and all copies share one geometry.
 * Returns what puts everything back. Both take some milliseconds and belong behind a dark screen.
 */
export function darken(world: World, asset = 'staff_building'): () => void {
  const houses = world.placed.filter((p) => !p.prop && p.asset.name === asset), boxes = houses.map(({ asset: a, matrix, item }) => { const g = a.levels[0]; g.computeBoundingBox(); const s = item.scale ?? [1, 1, 1]; return { back: matrix.clone().invert(), box: g.boundingBox!, x: AROUND / s[0], z: AROUND / s[2] }; }), p = new THREE.Vector3();
  world.lamps.douse((x, z) => boxes.some(({ back, box, x: ax, z: az }) => { p.set(x, 0, z).applyMatrix4(back); return p.x > box.min.x - ax && p.x < box.max.x + ax && p.z > box.min.z - az && p.z < box.max.z + az; }));
  const old: { of: THREE.BufferAttribute; was: THREE.TypedArray }[] = [], change = (of: THREE.BufferAttribute, how: (a: THREE.TypedArray) => void) => { old.push({ of, was: of.array.slice() as THREE.TypedArray }); how(of.array); of.needsUpdate = true; };
  for (const g of new Set(houses.flatMap((h) => h.asset.levels))) {
    const mat = g.getAttribute('mat') as THREE.BufferAttribute, lamp: number[] = [];
    change(mat, (a) => { for (let i = 0; i < a.length; i++) { const k = Math.floor(a[i] + 0.5); if (k === MAT.lamp) lamp.push(i); if (k === MAT.lamp || k === MAT.glass) a[i] = MAT.paint; } });
    change(g.getAttribute('tint') as THREE.BufferAttribute, (a) => { for (const i of lamp) for (let k = 0; k < 3; k++) a[i * 3 + k] *= 0.35; });
  }
  texturesSwapped();
  return () => { world.lamps.douse(null); for (const { of, was } of old) { of.array.set(was); of.needsUpdate = true; } texturesSwapped(); };
}
