import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 0 = far, 1 = mid, 2 = near. */
export type Detail = 0 | 1 | 2;
/** Surface class, read by the one shared building material. */
export const MAT = { wood: 0, thatch: 1, plaster: 2, glass: 3, metal: 4, fabric: 5, poolWater: 6, stone: 7, foliage: 8, paint: 9, lamp: 10, marble: 11, weave: 12, tile: 13, ceramic: 14, mosaic: 15, turf: 16, /** Painted letters that shine a little when the lamps are on. */ sign: 17 } as const;
export type Mat = keyof typeof MAT;
export type V3 = [number, number, number];
export interface AssetMeta {
  /** Size on the ground in metres: x, z. */
  footprint: [number, number];
  height: number;
  /** true: y = 0 is mean sea level. false: y = 0 is the ground. */
  overwater: boolean;
}
/**
 * A pool that people can get into. The model only builds what surrounds it (coping, deck, the outside of a tank): the engine
 * (src/world/pools.ts) takes out whatever the model has drawn inside this outline, then lines the walls and the floor, lays
 * the steps, puts the water on top, cuts the ground away and registers the basin with the collision world.
 */
export interface PoolSpec {
  /** The water's edge in plan, [x, z] in the space of the model, in either direction. */
  outline: [number, number][];
  /** Height of the water surface in the space of the model, and metres of water. The engine keeps the floor above the sea. */
  level: number; depth: number;
  /** Colour of the lining, of the floor when it differs, and of steps and seats. */
  tile: number; floor?: number; pale?: number;
  /** Stairs into the water: they start at edge `edge` (from outline[edge] to the next point), between `from` and `to` (0..1 along it). */
  steps?: { edge: number; from: number; to: number; count: number; run?: number }[];
  /** A seat all around, this far below the surface and this wide; only for outlines without hollow corners. */
  bench?: { below: number; width: number };
  /** Where water falls or bubbles into the pool: [x, z], rings spread from there all the time. */
  stir?: [number, number][];
}
export interface AssetModule { meta: AssetMeta; build(detail: Detail): THREE.BufferGeometry; pools?: PoolSpec[] }

/** Collects parts, then merges them into one non-indexed geometry with position, normal, tint and mat. */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];
  /** Corners added so far. A model that has moving parts notes with it where each of them starts. */
  get corners() { return this.parts.reduce((n, g) => n + g.getAttribute('position').count, 0); }

  add(geometry: THREE.BufferGeometry, mat: Mat, color: number) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const n = g.getAttribute('position').count;
    const c = new THREE.Color(color), tint = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(tint, i * 3);
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', g.getAttribute('position'));
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    out.setAttribute('normal', g.getAttribute('normal'));
    out.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    out.setAttribute('mat', new THREE.BufferAttribute(new Float32Array(n).fill(MAT[mat]), 1));
    this.parts.push(out);
    return this;
  }

  /** Box centred on `at`, turned by `ry` about y. */
  box(size: V3, at: V3, mat: Mat, color: number, ry = 0) {
    return this.add(new THREE.BoxGeometry(...size).rotateY(ry).translate(...at), mat, color);
  }

  /** Upright cylinder or cone; `at` is the centre of its base. */
  cylinder(r0: number, r1: number, h: number, at: V3, mat: Mat, color: number, sides = 8) {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, sides).translate(at[0], at[1] + h / 2, at[2]), mat, color);
  }

  /** Box-section beam between two points. */
  beam(a: V3, b: V3, w: number, h: number, mat: Mat, color: number) {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), len = p.distanceTo(q);
    const m = new THREE.Matrix4().lookAt(p, q, new THREE.Vector3(0, 1, 0)).setPosition(p.add(q).multiplyScalar(0.5));
    return this.add(new THREE.BoxGeometry(w, h, len).applyMatrix4(m), mat, color);
  }

  /** Flat polygon from points in order. It faces the side from which the points run anticlockwise. */
  face(points: V3[], mat: Mat, color: number) {
    const pos: number[] = [];
    for (let i = 1; i < points.length - 1; i++) pos.push(...points[0], ...points[i], ...points[i + 1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return this.add(g, mat, color);
  }

  /** Hip roof with a thick eave. `ridge` is the ridge length along x; 0 gives a pyramid. */
  hipRoof(w: number, d: number, h: number, ridge: number, at: V3, mat: Mat, color: number, thickness = 0.25) {
    const [x, y, z] = at, a = w / 2, b = d / 2, r = ridge / 2;
    const p = (px: number, py: number, pz: number): V3 => [x + px, y + py, z + pz];
    const A = p(-a, 0, b), B = p(a, 0, b), C = p(a, 0, -b), D = p(-a, 0, -b), E = p(-r, h, 0), F = p(r, h, 0);
    this.face(ridge ? [A, B, F, E] : [A, B, F], mat, color); this.face([B, C, F], mat, color);
    this.face(ridge ? [C, D, E, F] : [C, D, E], mat, color); this.face([D, A, E], mat, color);
    const low = ([px, py, pz]: V3): V3 => [px, py - thickness, pz];
    for (const [q, s] of [[A, B], [B, C], [C, D], [D, A]]) this.face([low(q), low(s), s, q], mat, color);
    return this.face([low(D), low(C), low(B), low(A)], mat, color);
  }

  merge(x = 0, y = 0, z = 0, ry = 0) {
    const g = mergeGeometries(this.parts);
    if (ry) g.rotateY(ry);
    return g.translate(x, y, z);
  }
}

/** A small object placed in a building's local space, drawn only near the player. See docs/architecture.md. */
export interface DetailPlacement { item: string; x: number; y: number; z: number; angle: number; scale?: number }

/** A door leaf that moves. Its geometry is in its own space: the hinge line or the leaf centre at the origin, y = 0 at the floor. */
export interface DoorSpec {
  id: string; name: string; at: V3; angle: number;
  /** Movement from closed to open: a turn about y in radians, or a slide in the leaf's own space. */
  open: { turn: number } | { slide: V3 };
  build(): THREE.BufferGeometry; glass?(): THREE.BufferGeometry;
  /** Doors with the same group move together. */
  group?: string;
  /** Where a hand takes hold, one entry per side of the leaf, in the space of the leaf. */
  grips?: DoorGrip[];
}
/** `at`: middle of the handle; `out`: away from the face of the leaf; `axis`: along a bar or lever; `radius` of its section, metres. */
export interface DoorGrip { how: 'lever' | 'bar' | 'knob' | 'slot'; at: V3; out: V3; axis: V3; radius: number }
/** A spot where the player can do something. `look` is a point to look at from there. */
export interface Spot { id: string; kind: 'bed' | 'sofa' | 'lounger' | 'chair' | 'tub' | 'shower' | 'toilet' | 'basin' | 'tv' | 'lamp' | 'minibar' | 'wardrobe' | 'coffee' | 'fan' | 'pool'; name: string; at: V3; look: V3 }
export interface RoomLight { at: V3; color: number; range: number; kind: 'lamp' | 'cove' | 'spot' }
/** A building that can be entered. `glass` is drawn transparent; `build` leaves those panes and the moving doors out. */
export interface RoomModule extends AssetModule {
  glass(): THREE.BufferGeometry;
  /** Thin cloth that light passes through: bed nets and white curtains, as closed or two-sided sheets with folds. Drawn translucent. */
  sheer?(): THREE.BufferGeometry;
  doors: DoorSpec[]; spots: Spot[]; lights: RoomLight[];
  /** For a house that can be locked up: what fills its panes, screens and gaps while nobody may look in, such as drawn curtains. The outside doors are added shut. */
  shut?(detail: Detail): THREE.BufferGeometry;
  /** Openings without a pane or a door through which one can look in, such as a louvred screen: a box and the distance from which nothing can be made out. */
  peeks?: { min: V3; max: V3; reach: number }[];
}
