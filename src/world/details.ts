import { offline } from './offline';
import * as THREE from 'three/webgpu';
import { hash, instanceIndex, interleavedGradientNoise, positionView, screenCoordinate, smoothstep, uniform } from 'three/tsl';
import type { AssetMeta, DetailPlacement } from '../assets/kit';
import type { Placed } from './assets';
import { CAMERA_ONLY, cacheUniforms } from './chunks';
import { rectDistance } from './geo';
import type { CollisionWorld } from './physics';

const itemFiles = import.meta.glob<{ meta: AssetMeta; build(): THREE.BufferGeometry }>('/src/assets/details/*.ts');
const placementFiles = import.meta.glob<{ details: DetailPlacement[] }>('/src/details/*.ts');
const CELL = 8, FORGET = 1, FADE = 0.3;
/** Limits per frame, so that arriving at a restaurant never costs a long frame. */
const RAYS = 6, NEW_MESHES = 5;

interface Cell {
  list: { item: string; matrix: THREE.Matrix4 }[]; points: THREE.Vector3[]; sphere: THREE.Sphere;
  meshes: THREE.InstancedMesh[] | null; triangles: number; drawn: number;
  /** The point that was visible last, how long ago that was, and how far the cell has faded in. */
  spot: number; unseen: number; show: number;
  material?: THREE.MeshStandardNodeMaterial; /** False while a cupboard hides it. */ open?: () => boolean;
}
/** What a building may change: the material of its small objects, and which of them stand behind a cupboard door. */
export interface Special { material: THREE.MeshStandardNodeMaterial; gate(d: DetailPlacement): { key: string; open(): boolean } | null }
interface Host { placed: Placed; cells: Cell[] | null; loading: boolean }

/**
 * Small objects that exist only near the player. A building's file in src/details/ is read when he comes close; its objects
 * are grouped into 8 m squares, one InstancedMesh per object type in a square. The main camera alone sees them.
 */
export class Details {
  readonly group = new THREE.Group();
  /** What was drawn or prepared so far. */
  readonly info = { cells: 0, meshes: 0, instances: 0, triangles: 0, hidden: 0, buildMs: 0, slowestMs: 0, updateMs: 0 };
  readonly problems = new Set<string>();
  enabled = true;
  private hosts: Host[]; private items = new Map<string, Promise<THREE.BufferGeometry | null>>(); private ready = new Map<string, THREE.BufferGeometry | null>();
  private jobs: (() => void)[] = []; private turn = 0; private last = 0; private random = 1; private shown = new Set<Cell>();

  constructor(placed: Placed[], private physics: CollisionWorld, private material: THREE.MeshStandardNodeMaterial, readonly range: number, private special: (p: Placed) => Special | undefined = () => undefined) {
    this.group.matrixWorldAutoUpdate = false; this.group.updateMatrixWorld = () => {};
    this.hosts = placed.filter((p) => !p.prop && placementFiles[`/src/details/${p.asset.name}.ts`]).map((p) => ({ placed: p, cells: null, loading: false }));
    const all = [material, ...this.hosts.map((h) => special(h.placed)?.material).filter((m) => !!m)] as THREE.MeshStandardNodeMaterial[]; this.materials = all;
    for (const m of all) cacheUniforms(m);
    // objects arrive one after another over the last fifth of the range, each as a fine pattern of pixels that fills up
    const show = uniform(0).onObjectUpdate(({ object }) => object!.userData.show as number), end = hash(instanceIndex.add(31)).mul(-0.1).add(1).mul(range);
    for (const m of all) m.maskNode = smoothstep(end, end.sub(range * 0.12), positionView.length()).mul(show).greaterThan(interleavedGradientNoise(screenCoordinate.xy)) as unknown as typeof material.maskNode;
  }
  private materials: THREE.MeshStandardNodeMaterial[] = [];

  /** Something that uses the material, to be drawn once while loading: compiling it later would stop the game for a moment. */
  warm() {
    const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['tint', 3], ['mat', 1]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * n), n));
    const all = this.materials.map((x) => { const m = this.mesh(g, 1, x); m.setMatrixAt(0, new THREE.Matrix4()); m.frustumCulled = false; this.group.add(m); return m; });
    return () => { this.group.remove(...all); };
  }

  private mesh(g: THREE.BufferGeometry, count: number, material = this.material) {
    const m = new THREE.InstancedMesh(g, material, count);
    m.layers.set(CAMERA_ONLY); m.castShadow = false; m.receiveShadow = true; m.userData.show = 0; m.static = true; return m;
  }

  private item(name: string) {
    let p = this.items.get(name);
    if (!p) {
      const load = itemFiles[`/src/assets/details/${name}.ts`];
      const fail = (e: unknown) => { this.problems.add(`${name}: ${(e as Error).message ?? e}`); this.ready.set(name, null); return null; };
      p = !load ? Promise.resolve(fail('no such file in src/assets/details/')) : load().then((f) => new Promise<THREE.BufferGeometry | null>((done) => this.jobs.push(() => {
        try {
          const g = f.build(); for (const a of ['position', 'normal', 'tint', 'mat']) if (!g.getAttribute(a)?.count) throw new Error(`no ${a} attribute`);
          this.ready.set(name, g); done(g);
        } catch (e) { done(fail(e)); }
      }))).catch(fail);
      this.items.set(name, p);
    }
    return p;
  }

  private async load(h: Host) {
    h.loading = true;
    const name = h.placed.asset.name;
    try {
      const { details } = await placementFiles[`/src/details/${name}.ts`]();
      await Promise.all([...new Set(details.map((d) => d.item))].map((i) => this.item(i)));
      this.jobs.push(() => { h.cells = this.split(h.placed, details.filter((d) => this.ready.get(d.item))); });
    } catch (e) { this.problems.add(`src/details/${name}.ts: ${(e as Error).message}`); h.cells = []; }
    h.loading = false;
  }

  /** Checks every placement of every building: how far its foot is above (or below, negative) the nearest surface of the model. */
  async audit() {
    const out: Record<string, { placed: number; loose: { item: string; gap: number; at: number[] }[] }> = {};
    for (const h of this.hosts) {
      const { details } = await placementFiles[`/src/details/${h.placed.asset.name}.ts`](), loose: { item: string; gap: number; at: number[] }[] = [], p = new THREE.Vector3();
      for (const d of details) { p.set(d.x, d.y, d.z).applyMatrix4(h.placed.matrix); const gap = p.y - this.physics.floor(p.x, p.z, p.y + 0.06); if (Math.abs(gap) > 0.012) loose.push({ item: d.item, gap: Math.round(gap * 1000) / 1000, at: [d.x, d.y, d.z].map((v) => Math.round(v * 100) / 100) }); }
      out[h.placed.item.id] = { placed: details.length, loose };
    }
    return out;
  }

  /** World matrices: the building's stretch moves an object but does not deform it. */
  private split(p: Placed, details: DetailPlacement[]) {
    const cells = new Map<string, Cell>(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), s = new THREE.Vector3(), box = new THREE.Box3(), special = this.special(p);
    for (const d of details) {
      const at = new THREE.Vector3(d.x, d.y, d.z).applyMatrix4(p.matrix), gate = special?.gate(d), key = `${Math.floor(at.x / CELL)},${Math.floor(at.z / CELL)},${gate?.key ?? ''}`;
      let c = cells.get(key); if (!c) cells.set(key, (c = { list: [], points: [], sphere: new THREE.Sphere(), meshes: null, triangles: 0, drawn: 0, spot: 0, unseen: Infinity, show: 0, material: special?.material, open: gate?.open }));
      c.list.push({ item: d.item, matrix: new THREE.Matrix4().compose(at, q.setFromAxisAngle(up, p.item.angle + d.angle), s.setScalar(d.scale ?? 1)) });
      c.points.push(at.clone().setY(at.y + 0.12));
    }
    for (const c of cells.values()) { box.setFromPoints(c.points).getBoundingSphere(c.sphere); c.sphere.radius += 0.4; }
    return [...cells.values()];
  }

  private fill(c: Cell) {
    const kinds = new Map<string, THREE.Matrix4[]>(), back = new THREE.Matrix4().makeTranslation(c.sphere.center.clone().negate());
    for (const { item, matrix } of c.list) { const l = kinds.get(item), m = back.clone().multiply(matrix); if (l) l.push(m); else kinds.set(item, [m]); }
    c.meshes = [...kinds].map(([item, list]) => {
      const g = this.ready.get(item)!, m = this.mesh(g, list.length, c.material); list.forEach((x, i) => m.setMatrixAt(i, x));
      m.position.copy(c.sphere.center); m.updateMatrix(); m.matrixWorld.copy(m.matrix); m.name = item;
      c.triangles += (g.getAttribute('position').count / 3) * list.length;
      return m;
    });
  }

  /** Can any object of the cell be seen past walls? The point that was visible last time is tried first. */
  private look(c: Cell, eye: THREE.Vector3) {
    if (this.physics.clear(eye, c.points[c.spot])) { c.unseen = 0; return; }
    this.random = (this.random * 16807) % 2147483647; c.spot = this.random % c.points.length;
  }

  /** True when nothing is left to load, build or fade. */
  get idle() { return !this.jobs.length && !this.hosts.some((h) => h.loading) && ![...this.shown].some((c) => c.show < 1 || c.drawn < (c.meshes?.length ?? 0)); }

  /** Call once per frame, before the scene is drawn. */
  update(eye: THREE.Vector3) {
    this.group.visible = this.enabled; if (!this.enabled) return;
    const start = performance.now(), dt = Math.min(0.1, (start - this.last) / 1000); this.last = start;
    // one building block at a time: a geometry, or the squares of one building
    const job = this.jobs.shift();
    if (job) { job(); const ms = performance.now() - start; this.info.buildMs += ms; this.info.slowestMs = Math.max(this.info.slowestMs, ms); }
    const near: Cell[] = [];
    for (const h of this.hosts) {
      const d = offline.on && offline.path.length ? Math.min(...offline.path.map((p) => rectDistance(h.placed.rect, p.x, p.z))) : rectDistance(h.placed.rect, eye.x, eye.z);
      if (d > this.range + 14 || (!offline.on && Math.abs(eye.y - h.placed.matrix.elements[13]) > this.range + 14)) continue;
      if (!h.cells) { if (!h.loading && !this.jobs.length) void this.load(h); continue; }
      for (const c of h.cells) if (offline.on || c.sphere.center.distanceTo(eye) - c.sphere.radius < this.range) near.push(c);
    }
    for (let i = 0; i < Math.min(RAYS, near.length); i++) { const c = near[this.turn++ % near.length]; if (!c.open || c.open()) this.look(c, eye); }
    if (offline.on) for (const c of near) c.unseen = 0; // walls hide what they hide; nothing waits to be found
    let budget = offline.on ? Infinity : NEW_MESHES;
    const inside = new Set(near), info = this.info; info.cells = info.meshes = info.instances = info.triangles = info.hidden = 0;
    for (const c of near) {
      c.unseen += dt; if (c.open && !c.open()) c.unseen = Infinity;
      if (c.unseen > FORGET) { info.hidden++; continue; }
      if (!c.meshes) { if (budget < NEW_MESHES && !offline.on) continue; this.fill(c); }
      // the first use of a mesh creates its GPU data, so a few are added per frame
      while (c.drawn < c.meshes!.length && budget > 0) { const m = c.meshes![c.drawn++]; m.userData.show = c.show; this.group.add(m); budget--; }
      this.shown.add(c);
    }
    for (const c of this.shown) {
      const on = inside.has(c) && c.unseen <= FORGET;
      c.show = Math.max(0, Math.min(1, c.show + (offline.on ? (on ? 1 : -1) : (on ? dt : -dt) / FADE)));
      if (!c.show && !on) { this.group.remove(...c.meshes!); c.drawn = 0; this.shown.delete(c); continue; }
      for (const m of c.meshes!) { m.userData.live = m.userData.show !== c.show; m.userData.show = c.show; }
      info.cells++; info.meshes += c.drawn; info.instances += c.list.length; info.triangles += c.triangles;
    }
    info.updateMs += (performance.now() - start - info.updateMs) * 0.05;
  }
}
