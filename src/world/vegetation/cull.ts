import { offline } from '../offline';
import * as THREE from 'three/webgpu';

// Side-plane normals include roll, aspect and lens changes. For a sphere centre p,
// the change in signed distance is at most MOVE + TURN * |p - oldEye|.
// Ignore near/far altogether, including the variable near plane in aerial shots.
const MOVE = 0.6, TURN = 0.045;
class View {
  eye = new THREE.Vector3();
  frustum = new THREE.Frustum();
  private matrix = new THREE.Matrix4();

  read(camera: THREE.Camera) {
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
  }

  covers(next: View) {
    if (this.eye.distanceToSquared(next.eye) > MOVE * MOVE) return false;
    for (let i = 0; i < 4; i++) {
      if (this.frustum.planes[i].normal.distanceToSquared(next.frustum.planes[i].normal) > TURN * TURN) return false;
    }
    return true;
  }

  // Negative: omit. Positive: the entire cell is inside. Zero: check its plants.
  test(s: THREE.Sphere) {
    const limit = -s.radius - MOVE - TURN * (s.center.distanceTo(this.eye) + s.radius);
    let inside = 1;
    for (let i = 0; i < 4; i++) {
      const d = this.frustum.planes[i].distanceToPoint(s.center);
      if (d < limit) return -1;
      if (d < s.radius) inside = 0;
    }
    return inside;
  }
}

// Max displacement in foliageMaterial, applied *after* the instance transform.
// Lean <= 1.4, branch <= .8, tremble <= 1.5, palm <= hypot(1.408,.14,1.1).
function windRadius(g: THREE.BufferGeometry) {
  const w = g.getAttribute('wind');
  let r = 0;
  for (let i = 0; i < w.count; i++) r = Math.max(r, 1.6 * Math.abs(w.getX(i)) + 1.7 * Math.abs(w.getY(i)) + 1.8 * Math.abs(w.getW(i)));
  return r + 0.01;
}

class Cell {
  bounds = new THREE.Sphere();
  state = 0;
}

/** A second set of instance data only. Geometry buffers, material and sort centre stay shared. */
class Batch {
  private short: THREE.InstancedMesh;
  private ids: THREE.InstancedBufferAttribute;
  private balls: THREE.Sphere[] = [];
  private cells: Cell[] = [];

  constructor(readonly full: THREE.InstancedMesh, grid: Map<string, Cell>, wind: number) {
    const g = full.geometry, out = new THREE.BufferGeometry();
    if (!full.boundingSphere) full.computeBoundingSphere();
    Object.assign(out.attributes, g.attributes); out.index = g.index; out.boundingSphere = g.boundingSphere;
    this.ids = new THREE.InstancedBufferAttribute(new Uint32Array(full.count).fill(0xffffffff), 1);
    out.setAttribute('plantId', this.ids);
    const mesh = this.short = new THREE.InstancedMesh(out, full.material, full.count);
    mesh.count = 0; mesh.layers.mask = full.layers.mask; mesh.receiveShadow = full.receiveShadow;
    mesh.matrixWorld.copy(full.matrixWorld); mesh.boundingSphere = full.boundingSphere;
    mesh.static = true;
    mesh.onAfterRender = () => { mesh.userData.live = false; };
    const m = new THREE.Matrix4();
    for (let i = 0; i < full.count; i++) {
      full.getMatrixAt(i, m); m.premultiply(full.matrixWorld);
      const ball = g.boundingSphere!.clone().applyMatrix4(m);
      ball.radius += wind;
      const key = Math.floor(ball.center.x / 10) + ',' + Math.floor(ball.center.z / 10);
      let cell = grid.get(key);
      if (!cell) grid.set(key, cell = new Cell());
      cell.bounds.union(ball); this.balls.push(ball); this.cells.push(cell);
    }
  }

  select(view: View) {
    const mesh = this.short, ids = this.ids.array, src = this.full.instanceMatrix.array, dst = mesh.instanceMatrix.array;
    let n = 0, changed = false;
    for (let i = 0; i < this.balls.length; i++) {
      const side = this.cells[i].state;
      if (side < 0 || (side === 0 && view.test(this.balls[i]) < 0)) continue;
      if (ids[n] !== i) {
        ids[n] = i;
        for (let k = 0; k < 16; k++) dst[16 * n + k] = src[16 * i + k];
        changed = true;
      }
      n++;
    }
    if (changed) {
      this.ids.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.live = true; // cacheUniforms: upload even if the last selection was off screen
    }
    mesh.count = n;
    return n === 0 ? null : n === this.full.count ? this.full : mesh;
  }
}

// Fixed slots keep an entirely rejected kind out of the draw list without
// shrinking and growing a JavaScript array on every turn.
const empty = new THREE.Object3D();
empty.visible = false;

class Level {
  readonly full: THREE.Object3D[];
  readonly selected: THREE.Object3D[];
  private batches: (Batch | null)[];
  private cells: Cell[];
  private pending = -1;
  private start = 0;
  epoch = -1;

  constructor(readonly group: THREE.Object3D, winds: Map<THREE.BufferGeometry, number>) {
    const grid = new Map<string, Cell>();
    this.full = group.children; this.selected = this.full.slice();
    this.batches = this.full.map(m => {
      if (!(m instanceof THREE.InstancedMesh) || !m.geometry.hasAttribute('wind')) return null;
      if (!winds.has(m.geometry)) winds.set(m.geometry, windRadius(m.geometry));
      return new Batch(m, grid, winds.get(m.geometry)!);
    });
    this.cells = Array.from(grid.values());
  }

  refresh(view: View, epoch: number, stop: number) {
    if (this.pending !== epoch) {
      for (const cell of this.cells) cell.state = view.test(cell.bounds);
      this.pending = epoch; this.start = 0;
    }
    // Dense squares can span frames. Publish only a complete selection for this view.
    while (this.start < this.full.length) {
      const i = this.start++;
      const batch = this.batches[i], mesh = batch ? batch.select(view) : this.full[i];
      this.selected[i] = mesh ?? empty;
      if (this.start % 4 === 0 && this.start < this.full.length && performance.now() >= stop) return false;
    }
    this.epoch = epoch;
    return true;
  }
}

/** Install after shadow collection. Only switch lists when three builds a camera's render list.
 * A nested reflection cannot change the objects already submitted to the main list. */
export class PlantCull {
  private view = new View();
  private next = new View();
  private epoch = 0;
  private main: THREE.Camera | null = null;
  private chunks: { lod: THREE.LOD; levels: Level[] }[] = [];
  private cursor = 0;

  constructor(lods: THREE.LOD[]) {
    const winds = new Map<THREE.BufferGeometry, number>();
    for (const lod of lods) {
      const levels = lod.levels.slice(0, 2).map(l => new Level(l.object, winds));
      this.chunks.push({ lod, levels });
      // Keep the original close level and at least 16 m of shore around the
      // mirrored eye, even for an asymmetric chunk with a tree at its edge.
      let reach = 0;
      for (const mesh of levels[1].full) if (mesh instanceof THREE.InstancedMesh) {
        const a = mesh.instanceMatrix.array;
        for (let i = 12; i < a.length; i += 16) reach = Math.max(reach, Math.hypot(a[i], a[i + 2]));
      }
      const update = lod.update;
      lod.update = camera => {
        const treeZoom = camera.userData.treeZoom;
        if (treeZoom) {
          const far = lod.levels[2], distance = far.distance;
          far.distance = Math.min(distance, Math.max(distance * treeZoom, reach + 16) / (camera as THREE.PerspectiveCamera).zoom);
          try { update.call(lod, camera); } finally { far.distance = distance; }
        } else update.call(lod, camera);
        const level = levels[lod.getCurrentLevel()];
        if (level) level.group.children = camera === this.main && level.epoch === this.epoch ? level.selected : level.full;
      };
    }
  }

  update(camera: THREE.PerspectiveCamera) {
    this.main = camera;
    this.next.read(camera);
    if (!this.epoch || !this.view.covers(this.next)) {
      const old = this.view; this.view = this.next; this.next = old;
      this.epoch++; this.cursor = 0;
    }
    // Visit fine chunks first. On a cut or fast turn, unscheduled chunks immediately
    // use their full lists. A newly crossed LOD boundary is safe for the same reason.
    const n = this.chunks.length;
    if (this.cursor >= 2 * n) return;
    const stop = performance.now() + 0.025;
    let left = offline.on ? Infinity : 2;
    while (this.cursor < 2 * n) {
      const k = this.cursor++, i = k < n ? 0 : 1, { lod, levels } = this.chunks[k % n];
      const d = lod.position.distanceTo(camera.position) / camera.zoom;
      if (d < lod.levels[i].distance || d >= lod.levels[i + 1].distance) continue;
      if (!levels[i].refresh(this.view, this.epoch, stop)) { this.cursor = k; break; }
      if (--left === 0 || performance.now() >= stop) break;
    }
  }
}
