import * as THREE from 'three/webgpu';

/** Bit 0 = seen by the camera and the water mirror, bit 1 = camera only. */
export const MIRRORED = 0, CAMERA_ONLY = 1;
export const CHUNK = 40;

export interface ChunkOptions {
  /** Distances from which detail 1, detail 0 and (optionally) nothing is drawn. */
  near: number; far: number; hide?: number;
  layer?: number; castShadow?: boolean;
}

/**
 * Draws many copies of one asset. The copies are grouped into 40 m squares: each square is one InstancedMesh per
 * detail level, so it is culled and switched as a whole. `levels` runs from the finest to the coarsest geometry.
 */
export function placeChunked(parent: THREE.Object3D, levels: THREE.BufferGeometry[], material: THREE.Material, matrices: THREE.Matrix4[], o: ChunkOptions) {
  const cells = new Map<string, THREE.Matrix4[]>();
  for (const m of matrices) {
    const key = `${Math.floor(m.elements[12] / CHUNK)},${Math.floor(m.elements[14] / CHUNK)}`;
    const list = cells.get(key); if (list) list.push(m); else cells.set(key, [m]);
  }
  const p = new THREE.Vector3();
  for (const list of cells.values()) {
    const c = new THREE.Vector3();
    for (const m of list) c.add(p.setFromMatrixPosition(m));
    c.divideScalar(list.length);
    const local = list.map((m) => new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z).multiply(m));
    const meshes = levels.map((g) => {
      const mesh = new THREE.InstancedMesh(g, material, list.length);
      local.forEach((m, i) => mesh.setMatrixAt(i, m));
      return mesh;
    });
    parent.add(lod(meshes, c, o));
  }
}

/** One set of detail levels at a position, in the layers shared by all scenery. */
export function lod(meshes: THREE.Mesh[], position: THREE.Vector3, o: ChunkOptions) {
  const l = new THREE.LOD();
  l.position.copy(position);
  l.layers.enable(CAMERA_ONLY);
  meshes.forEach((m, i) => {
    m.layers.set(o.layer ?? MIRRORED);
    m.castShadow = o.castShadow ?? true; m.receiveShadow = true;
    l.addLevel(m, [0, o.near, o.far][i]);
  });
  if (o.hide) l.addLevel(new THREE.Object3D(), o.hide);
  return l;
}

/**
 * Marks everything below `root` as never moving. three.js then neither recomputes its matrices nor writes its uniforms every
 * frame. A material used there must not assign to a plain uniform() while the game runs: put such a uniform into
 * `renderGroup`, which is shared and always written. Uniforms with an onRenderUpdate or onFrameUpdate work in any group.
 */
export function freeze(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  root.updateMatrixWorld = () => {};
  root.traverse((o) => { if (o instanceof THREE.Mesh) { o.static = true; for (const m of [o.material].flat()) cacheUniforms(m as THREE.NodeMaterial); } });
}

const cached = new WeakSet<THREE.Material>();
interface Observer { hasNode: boolean; needsRefresh(o: unknown, frame: unknown): number }
interface UpdateNode { isUniformNode?: boolean; updateType: string; groupNode?: { shared: boolean }; value: unknown }
interface Drawn { object: THREE.Object3D; getNodeBuilderState(): { updateNodes: UpdateNode[] } }
const same = (a: unknown, b: unknown) => a === b || !!(a as { equals?(o: unknown): boolean })?.equals?.(b);
let swaps = 0;
/** Call after another texture has taken the place of one that still objects show: each of them is then bound anew once. Without it they go on reading the old one, which may be gone. */
export const texturesSwapped = () => { swaps++; };
const copy = (v: unknown) => (v as { clone?(): unknown })?.clone?.() ?? v;

/**
 * three.js rewrites all uniforms of a node material for every object in every frame, even of static objects. This stops it.
 * `userData.live` on an object asks for the full treatment while its own uniforms change.
 */
export function cacheUniforms(material: THREE.NodeMaterial) {
  if (cached.has(material) || !material.isNodeMaterial) return;
  cached.add(material);
  const setup = material.setupObserver.bind(material);
  material.setupObserver = (builder) => {
    const observer = setup(builder) as unknown as Observer, refresh = observer.needsRefresh.bind(observer), nodes = observer.hasNode;
    // uniforms that change per frame but are stored per object: the first object of a pass updates them, and only when a
    // value has really changed do the others follow
    let live: UpdateNode[] | null = null, values: unknown[] = [], version = 0, pass = -1; const written = new WeakMap<object, number>(), bound = new WeakMap<object, number>();
    observer.needsRefresh = (o, frame) => {
      const d = o as Drawn, id = (frame as { renderId: number }).renderId;
      if (!live) { live = d.getNodeBuilderState().updateNodes.filter((n) => n.isUniformNode && !n.groupNode?.shared && (n.updateType === 'frame' || n.updateType === 'render')); values = live.map((n) => copy(n.value)); }
      let full = !!d.object.userData.live; if (bound.get(d) !== swaps) { bound.set(d, swaps); full = true; }
      if (live.length) {
        if (id !== pass) { pass = id; full = true; }
        else if (live.some((n, i) => !same(values[i], n.value))) { values = live.map((n) => copy(n.value)); version++; }
        if (written.get(d) !== version) { written.set(d, version); full = true; }
      }
      observer.hasNode = nodes && full;
      return refresh(o, frame);
    };
    return observer as unknown as ReturnType<typeof setup>;
  };
}
