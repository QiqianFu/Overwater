/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { MAT, type DetailPlacement, type DoorSpec, type RoomModule } from '../../assets/kit';
import type { Placed } from '../assets';
import { CAMERA_ONLY, MIRRORED, texturesSwapped } from '../chunks';
import { buildingMaterial, keepSurface, type RoomShade, type SkyColor } from '../materials';
import type { Collider, CollisionWorld } from '../physics';
import { poolSheet } from '../pools';
import type { Walker } from '../player';
import { day } from '../daylight';
import { offline } from '../offline';
import type { Tier, TimeOfDay } from '../settings';
import { screenMaterial, showerMesh } from './effects';
import { VoxelGrid, type LeafCells } from './grid';
import { clothMaterial, glassMaterial, poolMaterial } from './glass';
import * as suite from '../../assets/rooms/suite';
import { Beach, places, separate } from './beach';
import { RoomVolume } from './light';
import { classOf, join, pieces, screenAt, sheets, split } from './parts';

type N = any;
const { Fn, If, cubeTexture, float, lights: lightList, reflect, uniformArray, vec3, vec4 } = TSL as N;

/** Leaves that move as one, in the building's space. */
export interface DoorGroup {
  id: string; name: string; leaves: Leaf[];
  /** 0 = shut, 1 = open, and where it is going. */
  at: number; goal: number;
  /** Seconds for the whole way. */
  time: number;
  /** A cupboard: what stands behind the closed leaves is hidden. */
  cabinet: THREE.Box3 | null; glazed: boolean;
  /** Seconds that somebody has stood in the way. */
  held: number;
  /** Seconds until it starts to move: the time a hand takes to reach the handle. */
  wait: number;
}
interface Leaf { spec: DoorSpec; /** Its matrix in the building when shut. */ home: THREE.Matrix4; group: THREE.Group; solids: Collider[]; geometry: THREE.BufferGeometry; closed: THREE.Box3; cells?: LeafCells }
export interface Lamp { index: number; at: THREE.Vector3; base: number }
/** An opening through which somebody outside can look in: seen from the side `out` along `axis` (0 = from both), up to `reach` metres away. */
interface Portal { box: THREE.Box3; axis: 0 | 1 | 2; out: number; reach: number; door: DoorGroup | null }
/** From here on nobody can tell open curtains from drawn ones, metres. */
const FAR = 150;
/** A shut door without glass shows no more than a crack, which is thinner than a pixel from here on. */
const CRACK = 20;
interface Chamber { box: THREE.Box3; eye: THREE.Vector3 }

const owner = new WeakMap<THREE.Object3D, Room>();
const ease = (t: number) => t * t * (3 - 2 * t);

/** One building that can be entered: its moving doors, panes, pool, light and switches. What the player does is in src/game/rooms. */
export class Room {
  readonly doors: DoorGroup[] = [];
  readonly chambers: Chamber[];
  readonly lamps: Lamp[];
  volume: RoomVolume;
  beach?: Beach;
  readonly suite: boolean;
  readonly places: ReturnType<typeof places>;
  readonly collisions: THREE.BufferGeometry[] = [];
  shell?: THREE.BufferGeometry;
  resident = true;
  entered = false;
  blocked = false;
  private mirror = (TSL as N).uniform(new THREE.Matrix4());
  private source: Room;
  private selected?: LeafCells[];
  private privacy?: THREE.Mesh;
  private closedCells: LeafCells[] = []; private openedCells: LeafCells[] = [];
  private extras: { mesh: THREE.Mesh; door?: DoorGroup }[] = [];
  private power: number[] = [];
  readonly lod = new THREE.LOD();
  readonly fans: { spot: string; mesh: THREE.Object3D; on: boolean; speed: number }[] = [];
  readonly screens: { spot: string; mesh: THREE.Mesh; on: boolean }[] = [];
  readonly showers: { spot: string; mesh: THREE.Mesh }[] = [];
  readonly material: THREE.MeshStandardNodeMaterial; readonly detailMaterial: THREE.MeshStandardNodeMaterial;
  readonly inverse: THREE.Matrix4; readonly times = { voxels: 0, doors: 0, rooms: 0, meshes: 0, light: 0, mirrors: 0 };
  /** Shut up: curtains drawn, nothing indoors exists for the eye, the mirror in the sea or the shadows. See lock(). */
  sealed: boolean;
  /** What the game wants: may somebody go in? Rooms brings `sealed` in line with it when nobody can see the change. */
  open: boolean;
  /** Still locked up, but the light for the coming guest is being worked out, or is ready. */
  waking = false;
  /** Called when the still shadows have changed. */
  onShadow: () => void = () => {};
  readonly outdoors: DoorGroup[] = [];
  private live = new THREE.Group(); private inner = new THREE.Group(); private shut = new THREE.Group(); private portals: Portal[] = [];
  private casts: { mesh: THREE.Mesh; when: 'open' | 'sealed' }[] = []; private distant: { full: THREE.Mesh; shut: THREE.Mesh } | null = null;
  /** Everything has been drawn once while loading; from then on only what can be seen. */
  private warm = false;
  private targets: THREE.CubeRenderTarget[] = []; private due = 0;
  private settled = new Set<Leaf>();
  private cubes: N[] = []; private grid: VoxelGrid; private moving = new Set<DoorGroup>();
  private cloth: { mesh: THREE.Mesh; breeze: N } | null = null; private glow: N; private probe = new THREE.Vector3(); private point = new THREE.Vector3(); private pose = new THREE.Matrix4();

  constructor(readonly placed: Placed, readonly module: RoomModule, readonly physics: CollisionWorld, far: THREE.Material, o: { sky: SkyColor; time: TimeOfDay; tier: Tier; sun: THREE.DirectionalLight; torch?: THREE.Light; surface: Tier['surface'] | -1; /** Starts locked up. */ sealed?: boolean }, source?: Room) {
    this.suite = module === suite;
    const beach = this.suite || placed.asset.name === 'beach_villa_open';
    this.places = beach && !this.suite ? places(placed) : []; this.source = source ?? this;
    this.sealed = !!o.sealed && !!module.shut; this.open = !this.sealed;
    const { asset, matrix } = placed, near = new THREE.Group(); let t0 = performance.now(); const lap = (k: keyof Room['times']) => { const t = performance.now(); this.times[k] += t - t0; t0 = t; };
    this.inverse = matrix.clone().invert();
    if (source) {
      this.resident = false;
      this.grid = source.grid; this.chambers = source.chambers; this.volume = source.volume; this.lamps = source.lamps;
      this.material = source.material; this.detailMaterial = source.detailMaterial; this.power = source.power.slice();
      this.closedCells = source.closedCells; this.openedCells = source.openedCells;
      for (const g of source.collisions.slice(0,2)) physics.add(g,matrix);
      const copies = new Map<THREE.Object3D,THREE.Object3D>();
      const copy = <T extends THREE.Object3D>(x:T) => copies.get(x)! as T;
      const clone = (x: THREE.Object3D) => {
        const c = x.clone(false); copies.set(x,c); for (const child of x.children) c.add(clone(child)); return c;
      };
      if (beach) {
        this.inner = clone(source.inner) as THREE.Group; near.add(this.inner);
        this.lod.addLevel(near,0);
      } else {
        for (const level of source.lod.levels) this.lod.addLevel(clone(level.object),level.distance);
        this.inner = copy(source.inner); this.live = copy(source.live); this.shut = copy(source.shut);
        const privacy = copy(source.privacy!);
        privacy.scale.y = .33; privacy.position.y = 1.945*(1-privacy.scale.y);
        privacy.updateMatrix();
        physics.add(privacy.geometry,matrix.clone().multiply(privacy.matrix));
        this.casts = source.casts.map(c => ({ ...c, mesh: copy(c.mesh) }));
        if (source.distant) this.distant = { full: copy(source.distant.full), shut: copy(source.distant.shut) };
        this.resident = true; this.shell = source.shell; this.glow = source.glow; this.cubes = source.cubes;
        this.volume = new RoomVolume(this.grid,matrix,module.lights,o.time,source.volume.setting,source.volume);
        this.volume.power.splice(0,this.power.length,...this.power);
        for (const b of physics.basins.filter(b => b.inverse === source.inverse)) physics.basins.push({ ...b, inverse: this.inverse });
      }
      for (const g of source.doors) {
        const leaves = g.leaves.map(l => {
          const reach = [0.25,0.5,0.75,1].map(s => matrix.clone().multiply(this.place(l.spec,s,this.pose)));
          const solids = l.solids.map(c => physics.add(c.source, matrix.clone().multiply(l.home), reach));
          return { ...l, group: copy(l.group), solids };
        });
        const door = { ...g, leaves }; this.doors.push(door);
        if (source.outdoors.includes(g)) this.outdoors.push(door);
      }
      this.portals = source.portals.map(p => ({ ...p, door: p.door && this.doors[source.doors.indexOf(p.door)] }));
      for (const f of source.fans) this.fans.push({ ...f, mesh: copy(f.mesh) });
      for (const v of source.screens) this.screens.push({ ...v, mesh: copy(v.mesh) });
      for (const v of source.showers) this.showers.push({ ...v, mesh: copy(v.mesh) });
      if (source.cloth) this.cloth = { ...source.cloth, mesh: copy(source.cloth.mesh) };
      matrix.decompose(this.lod.position,this.lod.quaternion,this.lod.scale);
      this.lod.name = placed.item.id; this.lod.layers.enable(CAMERA_ONLY); this.lod.updateMatrixWorld(true);
      return;
    }
    const full = asset.levels[0]; full.computeBoundingBox();
    const box = full.boundingBox!.clone().expandByScalar(0.6); box.min.y = Math.max(box.min.y, asset.meta.overwater ? -0.5 : -0.3);
    this.grid = new VoxelGrid(box.min, box.max); const sheer = module.sheer?.(); this.grid.build(full, sheer); lap('voxels');

    // ---- doors
    const groups = new Map<string, DoorSpec[]>(); for (const d of module.doors) { const k = d.group ?? d.id, l = groups.get(k); if (l) l.push(d); else groups.set(k, [d]); }
    const panes: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 | null }[] = [], glass = module.glass(); panes.push({ geometry: glass, matrix: null });
    for (const [id, specs] of groups) {
      const leaves = specs.map((spec): Leaf => {
        const geometry = spec.build(), pane = spec.glass?.(), group = new THREE.Group(), closed = this.place(spec, 0, new THREE.Matrix4());
        group.matrixAutoUpdate = false; group.matrix.copy(closed); geometry.computeBoundingBox();
        group.userData.parts = [geometry, pane]; if (pane) panes.push({ geometry: pane, matrix: closed.clone() });
        const reach = [0.25, 0.5, 0.75, 1].map((s) => matrix.clone().multiply(this.place(spec, s, new THREE.Matrix4())));
        const solids = [geometry, pane].filter((g) => !!g).map((g) => physics.add(g!, matrix.clone().multiply(closed), reach));
        return { spec, home: closed, group, solids, geometry, closed: geometry.boundingBox!.clone().applyMatrix4(closed) };
      });
      const span = Math.max(...leaves.map((l) => { const s = l.geometry.boundingBox!.getSize(new THREE.Vector3()); return Math.max(s.x, s.z); })), glazed = leaves.some((l) => !!l.spec.glass), g: DoorGroup = { id, name: specs[0].name, leaves, at: 0, goal: 0, time: span < 0.75 && !glazed ? 0.7 : leaves.length > 2 ? 1.7 : 1.1, cabinet: null, glazed, held: 0, wait: 0 };
      if (span < 0.75 && !glazed) {
        // the leaves swing to the front, so the shelves are on the other side
        const shut = new THREE.Box3(), open = new THREE.Box3(); for (const l of leaves) { shut.union(l.closed); open.union(l.geometry.boundingBox!.clone().applyMatrix4(this.place(l.spec, 1, this.pose))); }
        const size = shut.getSize(new THREE.Vector3()), way = open.getCenter(new THREE.Vector3()).sub(shut.getCenter(new THREE.Vector3())), axis = size.x < size.z ? 'x' : 'z';
        g.cabinet = shut.clone(); if (way[axis] > 0) g.cabinet.min[axis] -= 0.7; else g.cabinet.max[axis] += 0.7;
      }
      this.doors.push(g);
    }
    for (const g of this.doors) for (const l of g.leaves) l.cells = this.grid.leaf(l.geometry, l.group.matrix); this.grid.doors([], [], this.allCells()); lap('doors');
    // a hollow that holds nothing to use, such as the space under the roof, is no room
    const used = [...module.spots, ...module.lights].map((s) => new THREE.Vector3(...s.at));
    this.chambers = this.grid.findRooms(panes, used, Math.min(...module.doors.map((d) => d.at[1]))).slice(0, 4);
    for (const g of this.doors) {
      const out = beach ? g.id === 'entrance' || g.id === 'deck'
        : !g.cabinet && g.leaves.some(l => this.grid.outer(l.geometry,l.group.matrix).some(v => v));
      if (out) this.outdoors.push(g);
      for (const l of g.leaves) (out && !beach ? this.live : this.inner).add(l.group);
    }
    for (const g of this.doors) for (const l of g.leaves) {
      this.closedCells.push(l.cells!); this.openedCells.push(g.cabinet ? l.cells! : this.grid.leaf(l.geometry,this.place(l.spec,1,this.pose)));
    }
    near.add(this.live, this.inner, this.shut); lap('rooms');

    // ---- lamps: by day the hidden cove lights and the low step lights burn
    const floor = module.spots.length ? Math.min(...this.chambers.map((c) => c.box.min.y)) : 0;
    this.lamps = module.lights.map((l, index) => ({ index, at: new THREE.Vector3(...l.at), base: l.kind === 'cove' || (l.kind === 'spot' && l.at[1] < floor + 1) ? 1 : 0 }));
    this.volume = new RoomVolume(this.grid, matrix, module.lights, o.time, this.suite ? 'suite' : asset.meta.overwater ? 'sea' : 'land');
    const dark = (o.time.night ?? 0) > 0.3;
    this.lamps.forEach((l) => { this.volume.power[l.index] = dark ? 1 : l.base; });
    this.power = this.volume.power.slice();
    this.glow = uniformArray(this.lamps.length ? this.lamps.map((l) => { const c = new THREE.Color(module.lights[l.index].color); return new THREE.Vector4(c.r, c.g, c.b, dark ? 1 : l.base); }) : [new THREE.Vector4()], 'vec4');

    // ---- materials
    this.glow.onObjectUpdate(({ object }: N) => {
      const room = owner.get(object) ?? this;
      this.glow.array.forEach((v: THREE.Vector4, i: number) => v.w = room.volume.power[i]);
    });
    const shade = this.shade(), sun = lightList(o.torch ? [o.sun, o.torch] : [o.sun]);
    const make = (detail: Tier['surface'] | -1) => { const m = buildingMaterial(o.sky, o.time, false, false, detail, shade); m.lightsNode = sun as unknown as typeof m.lightsNode; return m; };
    this.material = make(o.surface); this.detailMaterial = make(-1); const pane = glassMaterial(shade, o.sky);

    // ---- meshes. Fans, screens and the pool leave the fixed model
    const pools = sheets(full).filter((b) => (b.max.x - b.min.x) * (b.max.z - b.min.z) > 3), rest = new Map<string, THREE.BufferGeometry>(); let body = full;
    const water = split(body, (t) => classOf(body, t) === MAT.poolWater); body = water[0];
    let screen: THREE.BufferGeometry | undefined;
    if (!beach) {
      // The last villa has no neighbour to screen off. Keep its rail below eye level.
      const pos = body.attributes.position;
      [body,screen] = split(body,t => {
        for (let i=t*3;i<t*3+3;i++)
          if (pos.getX(i)>-6.7 || pos.getY(i)<1.94 || pos.getY(i)>3.9 || pos.getZ(i)<1.25) return false;
        return true;
      });
      physics.add(screen,matrix);
    }
    this.collisions.push(body,glass); physics.add(body,matrix); physics.add(glass,matrix);
    for (const s of module.spots) if (s.kind === 'fan') {
      // the blades: what lies round the axis of the fan and clear of it, in a flat slice near its hub
      const at = new THREE.Vector3(...(s.look[1] > s.at[1] ? s.look : s.at)), p = body.getAttribute('position'), v = new THREE.Vector3(), c = new THREE.Vector3(...s.at); let out = 0;
      const parts = split(body, (t) => { let far = 0, ok = true; for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, t * 3 + k); const r = Math.hypot(v.x - at.x, v.z - at.z); far = Math.max(far, r); if (r > 0.95 || v.y > c.y + (beach ? .08 : .75) || v.y < c.y - 0.4) ok = false; } if (ok && far > 0.13) out++; return ok && far > 0.13; });
      if (out > 20) { body = parts[0]; rest.set(s.id, parts[1].translate(-at.x, 0, -at.z)); }
    }
    const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, layer: number, cast: boolean) => { keepSurface(g); const x = new THREE.Mesh(g, m); x.layers.set(layer); x.castShadow = cast; x.receiveShadow = true; parent.add(x); return x; };
    const parted = (g: THREE.BufferGeometry) => { const o = this.grid.outer(g); return split(g, (t) => o[t] === 1); };
    if (beach) {
      const { interior, shell } = this.suite ? {interior:body,shell:undefined} : separate(body); this.shell = shell;
      add(interior,this.material,this.inner,CAMERA_ONLY,false);
      add(glass,pane,this.inner,CAMERA_ONLY,false).renderOrder = 5;
    } else {
      this.privacy = add(screen!,this.material,this.live,MIRRORED,true);
      add(screen!,far,this.shut,MIRRORED,false);
      const [indoor, facade] = parted(body); this.shell = facade; add(facade, this.material, this.live, MIRRORED, true);
      this.casts.push({ mesh: add(indoor, this.material, this.inner, MIRRORED, true), when: 'open' });
      parted(glass).forEach((g, i) => { if (g.getAttribute('position').count) add(g, pane, i ? this.live : this.inner, CAMERA_ONLY, false).renderOrder = 5; });
    }
    if (sheer) { sheer.computeBoundingBox(); const c = clothMaterial(shade, sheer.boundingBox!.max.y); this.cloth = { mesh: add(sheer, c.material, this.inner, CAMERA_ONLY, false), breeze: c.breeze }; }
    for (const s of module.spots) {
      const blades = rest.get(s.id); if (blades) { const at = s.look[1] > s.at[1] ? s.look : s.at, hub = new THREE.Group(); hub.position.set(at[0], 0, at[2]); this.inner.add(hub); add(blades, this.material, hub, CAMERA_ONLY, false); this.fans.push({ spot: s.id, mesh: hub, on: true, speed: 0 }); }
      const screen = s.kind === 'tv' ? screenAt(body, new THREE.Vector3(...s.at)) : null;
      if (screen) { const m = new THREE.Mesh(new THREE.PlaneGeometry(screen.size.x, screen.size.y), screenMaterial(screen.size.x / screen.size.y)); m.matrixAutoUpdate = false; m.matrix.copy(screen.matrix); m.layers.set(CAMERA_ONLY); this.inner.add(m); this.screens.push({ spot: s.id, mesh: m, on: false }); }
    }
    for (const s of module.spots) if (s.kind === 'shower') { const m = showerMesh(); m.position.set(...s.at); m.layers.set(CAMERA_ONLY); m.renderOrder = 6; this.inner.add(m); this.showers.push({ spot: s.id, mesh: m }); }
    for (const g of this.doors) for (const l of g.leaves) {
      const [geometry, p] = l.group.userData.parts; delete l.group.userData.parts;
      this.collisions.push(...l.solids.map(c => c.source));
      if (!beach || this.suite || !this.outdoors.includes(g)) add(geometry, this.material, l.group, beach ? CAMERA_ONLY : MIRRORED, false); if (p) add(p, pane, l.group, CAMERA_ONLY, false).renderOrder = 5;
    }
    let deep = 0;
    for (const b of pools) {
      const top = matrix.elements[13] + b.max.y; let bottom = top - 1.2; const c = b.getCenter(this.point).applyMatrix4(matrix); bottom = physics.floor(c.x, c.z, top);
      physics.basins.push({ level: top, bottom, box: b, inverse: this.inverse }); deep = Math.max(deep, top - bottom);
    }
    // a pool gets the water of all pools (pools.ts), which shows its real floor; a bath or a bowl keeps a simple film
    const p = water[1].getAttribute('position'), inPool = (t: number) => pools.some((b) => b.clone().expandByScalar(0.05).containsPoint(this.point.fromBufferAttribute(p, t * 3).add(this.probe.fromBufferAttribute(p, t * 3 + 1)).add(this.probe.fromBufferAttribute(p, t * 3 + 2)).divideScalar(3)));
    const [film, sheet] = split(water[1], inPool);
    if (sheet.getAttribute('position').count) near.add(poolSheet(sheet, deep, 0x2a5f95, o.sky, o.time, o.tier));
    if (film.getAttribute('position').count) { const m = poolMaterial(shade, o.sky, o.time, 0.4); (beach ? [film] : parted(film)).forEach((g, i) => { if (g.getAttribute('position').count) add(g, m, i ? this.live : this.inner, CAMERA_ONLY, false).renderOrder = 4; }); }
    if (!beach) this.findPortals(glass);

    const rest2 = (beach ? [] : asset.levels.slice(1)).map((g) => { const m = new THREE.Mesh(g, far); m.layers.set(MIRRORED); m.castShadow = m.receiveShadow = true; return m; }), size = Math.hypot(...asset.meta.footprint, asset.meta.height);
    if (module.shut) {
      // Locked up it wears the material of all other houses, which reads the lamps of the island and lights the drawn curtains by night.
      const leaves = this.outdoors.flatMap((g) => g.leaves.map((l) => l.geometry.clone().applyMatrix4(l.home)));
      add(this.shell!, far, this.shut, MIRRORED, false); add(join([module.shut(2), ...leaves]), far, this.shut, MIRRORED, false);
      const middle = rest2[0], shell = parted(middle.geometry)[1], m = add(join([shell, module.shut(1)]), far, new THREE.Group(), MIRRORED, true), both = new THREE.Group();
      both.add(middle, m); this.distant = { full: middle, shut: m }; this.casts.push({ mesh: middle, when: 'open' }, { mesh: m, when: 'sealed' }); (rest2 as THREE.Object3D[])[0] = both;
    }
    this.lod.layers.enable(CAMERA_ONLY); matrix.decompose(this.lod.position, this.lod.quaternion, this.lod.scale); this.lod.name = placed.item.id;
    [near, ...rest2].forEach((m, i) => this.lod.addLevel(m, [0, 32 * (offline.on ? o.tier.lod : Math.min(1, o.tier.lod)), (120 + size * 3) * o.tier.lod][i]));
    this.lod.updateMatrixWorld(true); lap('meshes');
  }

  // Meshes share one shader. Its probe maps and world-to-room transform follow the draw.
  bind() {
    // Static transforms, except for hinges and fans which update their own matrices.
    this.lod.updateMatrixWorld(true);
    this.lod.updateMatrixWorld = () => {};
    this.bindPart(this.lod);
  }

  bindPart(group: THREE.Object3D) {
    const master = this.source.volume;
    group.traverse(m => {
      if (!(m instanceof THREE.Mesh)) return;
      owner.set(m,this);
      m.onBeforeRender = () => master.bind(this.volume, this.inverse);
    });
  }

  addDetail(geometry: THREE.BufferGeometry, key: string) {
    const mesh = new THREE.Mesh(geometry,this.detailMaterial); mesh.receiveShadow = true; mesh.layers.set(CAMERA_ONLY);
    this.extras.push({ mesh, door: this.doors.find(d => d.id === key) });
    this.inner.add(mesh);
  }

  contains(q: THREE.Vector3) {
    if (this.suite) return q.x > 0 && q.x < 4 && q.y > .25 && q.y < 3.04 && q.z >= -7.05 && q.z <= -1.62;
    const right = q.z > -.83 && q.z < .52 ? 1.94 : 2.29;
    return q.x > -2.29 && q.x < right && q.y > .25 && q.y < 3.05 && q.z > -7.9 && q.z <= 4.81;
  }
  outsideDoor(g: DoorGroup, q: THREE.Vector3) {
    if (g.id === 'deck') return q.z >= (this.suite ? -1.79 : 4.72);
    return !this.blocked && (this.suite ? q.z < -6.94 : q.x > 1.8);
  }
  get pending() { return this.moving.size > 0; }
  attach(v: RoomVolume, renderer: THREE.WebGPURenderer, t: TimeOfDay) {
    this.volume = v; this.resident = true;
    v.toLocal.value.copy(this.inverse); v.retime(t); v.clear(renderer);
    v.power.splice(0,v.power.length,...this.power); v.refresh([], 3); this.waking = true;
  }
  release() {
    for (const g of this.doors) if (g.goal || g.at) { this.swing(g,0); g.goal = g.wait = 0; for (const l of g.leaves) l.group.updateMatrixWorld(true); }
    for (const s of this.showers) s.mesh.visible = false;
    this.moving.clear(); this.settled.clear();
    this.doors.flatMap(g => g.leaves).forEach((l,i) => l.cells = this.closedCells[i]);
    this.resident = this.entered = this.waking = false; this.shown = false;
    return this.volume;
  }

  // ---------------------------------------------------------------- who can see in
  /** Finds the openings of the house: outside doors, panes between a room and the open air, and what the model names. */
  private findPortals(glass: THREE.BufferGeometry) {
    const size = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3();
    const add = (box: THREE.Box3, reach: number, door: DoorGroup | null) => {
      box.getSize(size); box.getCenter(c); const axis = (size.x < size.y && size.x < size.z ? 0 : size.y < size.z ? 1 : 2) as 0 | 1 | 2;
      const air = (s: number) => { q.copy(c); q.setComponent(axis, c.getComponent(axis) + s * (size.getComponent(axis) / 2 + 0.3)); return this.grid.airAt(q) === 2; }, a = air(1), b = air(-1);
      if (a && b) return; // a railing out of doors
      this.portals.push({ box, axis, out: a === b ? 0 : a ? 1 : -1, reach, door });
    };
    for (const g of this.outdoors) add(g.leaves.reduce((b, l) => b.union(l.closed), new THREE.Box3()), Infinity, g);
    const outer = this.grid.outer(glass); for (const b of pieces(glass, (t) => outer[t] === 1)) add(b, Infinity, null);
    for (const p of this.module.peeks ?? []) add(new THREE.Box3(new THREE.Vector3(...p.min), new THREE.Vector3(...p.max)), p.reach, null);
  }
  /** Is a place in the world shut off from the open air by the walls, panes and closed doors of this house? */
  holds(p: THREE.Vector3) { return this.grid.airAt(this.local(p, this.point)) < 2; }
  /** Does something lie well inside, behind the outermost layer of the house? */
  within(p: THREE.Vector3) { return this.grid.airAt(this.local(p, this.point)) === 0; }
  /** Could anything indoors be seen from here? Errs on the side of yes: everything behind an opening on this side of the house counts. */
  sees(eye: THREE.Vector3) {
    if (this.beach) {
      const q = this.local(eye,this.probe);
      if (this.contains(q)) return true;
      if (!this.suite && q.y > 2.76 && q.z < 0 && q.y < 18) return true;
      return this.outdoors.some(g => g.at > 0 && this.outsideDoor(g,q));
    }
    if (this.holds(eye)) return true;
    const q = this.local(eye, this.probe);
    for (const p of this.portals) {
      const far = p.box.distanceToPoint(q), side = p.out * (q.getComponent(p.axis) - (p.out > 0 ? p.box.min : p.box.max).getComponent(p.axis));
      if (far > (p.door && !p.door.glazed && p.door.at === 0 ? CRACK : p.reach)) continue;
      // a floor of glass also shows from above, by its mirror image in the sea
      if (side > -0.4 || (p.axis === 1 && far < 12) || !p.out) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- locked up or open
  /** Which meshes throw a still shadow. */
  cast() { for (const c of this.casts) c.mesh.castShadow = (c.when === 'sealed') === this.sealed; }
  private dress() {
    this.cast(); if (!this.warm) return;
    this.live.visible = !this.sealed; this.shut.visible = this.sealed; if (this.sealed) this.inner.visible = false;
    if (this.distant) { this.distant.full.visible = !this.sealed; this.distant.shut.visible = this.sealed; }
  }
  /** Draws the curtains and locks up, or opens the house for a guest, at once. Rooms calls it when nobody can see it. */
  lock(sealed: boolean) {
    if (sealed === this.sealed || !this.module.shut) return;
    if (sealed) { for (const g of this.doors) if (g.goal || g.at) this.setDoor(g, false); for (const s of this.screens) s.on = s.mesh.visible = false; for (const s of this.showers) s.mesh.visible = false; }
    else { if (!this.waking) this.wake(); this.due ||= this.chambers.length * 6; }
    this.sealed = sealed; this.waking = false; this.dress(); this.onShadow();
  }
  /** Starts to work out the light for a guest, a few rays per frame. */
  wake() { this.waking = true; this.volume.refresh([], 4); }
  /** May the house be locked up: everybody out and the outside doors shut? */
  vacant(eye: THREE.Vector3, walker?: Walker) { return this.outdoors.every((g) => !g.at && !g.goal) && !this.holds(eye) && !(walker && this.holds(this.chest.copy(walker.feet).setY(walker.feet.y + 1))); }
  private chest = new THREE.Vector3();
  /** Once per frame: what is indoors is drawn only while somebody can look in. */
  show(eye: THREE.Vector3) { if (this.warm) this.inner.visible = !this.sealed && this.sees(eye); }
  showCourt?: (on: boolean) => void;
  set shown(on: boolean) {
    if (!this.warm) return;
    if (on !== this.inner.visible) this.showCourt?.(!on);
    this.lod.visible = this.inner.visible = on;
    if (on) for (const e of this.extras) e.mesh.visible = !e.door || e.door.at > .02;
  }
  get shown() { return this.inner.visible; }

  /** The leaf's matrix in the building, `s` = how far it is open. */
  private place(d: DoorSpec, s: number, out: THREE.Matrix4) {
    const o = d.open as { turn?: number; slide?: [number, number, number] }, m = new THREE.Matrix4();
    out.makeRotationY(d.angle).setPosition(...d.at);
    if (o.slide) out.multiply(m.makeTranslation(o.slide[0] * s, o.slide[1] * s, o.slide[2] * s));
    if (o.turn) out.multiply(m.makeRotationY(o.turn * s));
    return out;
  }
  /** The handles of a group as they stand now, in the world; `s`: as they would stand when it is open that far. */
  grips(g: DoorGroup, s = ease(g.at)) {
    return g.leaves.flatMap((l) => (l.spec.grips ?? []).map((o) => { const m = new THREE.Matrix4().multiplyMatrices(this.placed.matrix, this.place(l.spec, s, new THREE.Matrix4())); return { leaf: l, grip: o, at: new THREE.Vector3(...o.at).applyMatrix4(m), out: new THREE.Vector3(...o.out).transformDirection(m), axis: new THREE.Vector3(...o.axis).transformDirection(m) }; }));
  }
  allCells() { return this.doors.flatMap((g) => g.leaves.map((l) => l.cells!)); }

  /** What the materials of this building read. */
  private shade(): RoomShade {
    const v = this.volume.shade(true), blank = () => { const t = new THREE.CubeTexture(Array.from({ length: 6 }, () => { const c = document.createElement('canvas'); c.width = c.height = 1; c.getContext('2d'); return c; })); t.needsUpdate = true; return t; };
    const boxes = this.chambers.map((c) => ({ min: vec3(...c.box.min.toArray()), max: vec3(...c.box.max.toArray()), eye: vec3(...c.eye.toArray()) }));
    // each room starts with an empty picture of its own: three.js binds nodes that hold the same texture as one, and then every
    // room would mirror the first
    this.cubes = boxes.map(() => cubeTexture(blank())); const back: N = this.mirror;
    const mirror = (n: N, view: N, rough: N): N => Fn(() => {
      const out: N = vec4(0).toVar(), r: N = reflect(view, n).toVar(), p: N = v.local.add(v.turn(n).mul(0.2)).toVar(), d: N = v.turn(r).toVar();
      boxes.forEach((b, i) => If(p.greaterThan(b.min).all().and(p.lessThan(b.max).all()), () => {
        // where the mirrored ray meets the walls of this room, seen from the middle of the room
        const far: N = b.max.sub(p).div(d).max(b.min.sub(p).div(d)), hit: N = p.add(d.mul(far.x.min(far.y).min(far.z))).sub(b.eye);
        const world: N = vec4(hit, 0).mul(back).xyz; // the transpose of a turn undoes it
        out.assign(vec4(this.cubes[i].sample(world).level(rough.mul(6)).rgb, 1));
      }));
      return out;
    })();
    const glow: N = this.glow, count = Math.max(1, this.lamps.length), at: N = uniformArray(this.lamps.length ? this.lamps.map((l) => l.at) : [new THREE.Vector3(0, -99, 0)], 'vec3');
    const lamp = (tint: N): N => Fn(() => {
      const best: N = float(0.55).toVar(), out: N = tint.mul(day.lamps).toVar();
      (TSL as N).Loop({ start: 0, end: count, type: 'int', name: 'near' }, ({ near }: N) => { const e: N = at.element(near).sub(v.local).length(); If(e.lessThan(best), () => { best.assign(e); const g: N = glow.element(near); out.assign(tint.mul(g.rgb).mul(g.w.mul(1.9).add(0.02))); }); });
      return out;
    })();
    return { light: v.light, mirror, lamp } as unknown as RoomShade;
  }

  /** Another time of day: the light outside changes, and by night the lamps are on when the guest comes home. */
  retime(renderer: THREE.WebGPURenderer, t: TimeOfDay) {
    if (this.beach) {
      this.beach.retime(t);
      this.lamps.forEach(l => this.power[l.index] = (t.night ?? 0) > .3 ? 1 : l.base);
      if (!this.resident) return;
      this.volume.power.splice(0,this.power.length,...this.power);
      this.waking = false;
    }
    this.selectDoors(); this.volume.retime(t);
    const dark = (t.night ?? 0) > 0.3;
    for (const l of this.lamps) { const v = dark || l.base ? 1 : 0; this.volume.power[l.index] = v; if (!this.beach) this.glow.array[l.index].w = v; }
    if (!this.sealed) this.volume.bake(renderer); else { this.volume.clear(renderer); if (this.waking) this.wake(); }
  }

  /** Light and mirror images, while loading. */
  bake(renderer: THREE.WebGPURenderer) { if (!this.resident) return; const t = performance.now(); if (this.sealed) this.volume.clear(renderer); else this.volume.bake(renderer); this.times.light = performance.now() - t; }

  /** One look around from the middle of every room, for whatever is polished there. */
  look(renderer: THREE.WebGPURenderer, scene: THREE.Scene, before: (eye: THREE.Vector3) => void, retired: THREE.CubeRenderTarget[]) {
    if (this.beach) {
      if (!this.warm) {
        this.warm = true; this.shown = false;
        for (const s of this.screens) s.mesh.visible = false;
        for (const s of this.showers) s.mesh.visible = false;
      }
      if (this.beach.raid || this.beach.cache[0] !== this) return;
      const was = this.shown; this.shown = true;
      this.source.mirror.value.copy(this.inverse);
      this.source.capture(renderer, scene, before, retired, this);
      this.shown = was; return;
    }
    // what is switched off was drawn while loading, so that its first use later does not stop the game
    for (const s of this.screens) s.mesh.visible = s.on; for (const s of this.showers) s.mesh.visible = false;
    this.warm = true; this.dress(); if (this.sealed) { this.due = this.chambers.length * 6; return; }
    this.inner.visible = true; this.source.mirror.value.copy(this.inverse);
    this.capture(renderer,scene,before,retired,this);
  }
  private capture(renderer: THREE.WebGPURenderer, scene: THREE.Scene, before: (eye: THREE.Vector3) => void, retired: THREE.CubeRenderTarget[], host: Room) {
    const t = performance.now();
    const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel(), xr = renderer.xr.enabled;
    const done = this.chambers.map((_, i) => {
      const { target, camera } = this.eye(renderer, i, true); camera.position.copy(this.chambers[i].eye).applyMatrix4(host.placed.matrix); camera.updateMatrixWorld(true); this.fresher = null;
      try { before(camera.position); camera.update(renderer, scene); return target; } catch (error) {
        // CubeCamera restores these only after its sixth side; the last complete image stays in use
        renderer.setRenderTarget(previous, face, level); renderer.xr.enabled = xr; target.dispose(); console.warn('Room reflection failed', this.placed.item.id, error); return null;
      }
    });
    done.forEach((d, i) => { if (d) this.reflect(i, d, retired); }); this.times.mirrors += performance.now() - t; this.due = 0;
  }
  /** A camera that looks around from the middle of a room. */
  private eye(renderer: THREE.WebGPURenderer, i: number, start: boolean) {
    // a new image each time: the polished things in the picture still read the old one
    if (start) { this.fresher?.dispose(); this.fresher = new THREE.CubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, /* as the screen: a shader that reads the depth of the picture is written for one number of samples */ samples: renderer.samples }); }
    const target = this.fresher!, camera = new THREE.CubeCamera(0.05, 3000, target);
    camera.position.copy(this.chambers[i].eye).applyMatrix4(this.placed.matrix); camera.updateMatrixWorld(true); for (const k of camera.children) k.layers.enableAll();
    return { target, camera };
  }
  private fresher: THREE.CubeRenderTarget | null = null;
  /** Puts a finished image in the place of the old one, which goes at once or, while other rooms may still show it, to `retired`. */
  private reflect(i: number, target: THREE.CubeRenderTarget, retired?: THREE.CubeRenderTarget[]) {
    const old = this.targets[i]; this.cubes[i].value = target.texture; this.targets[i] = target; texturesSwapped(); if (old) { if (retired) retired.push(old); else old.dispose(); }
  }
  /** The mirror images that are still missing, one side of one room per call. The new image replaces the old when all six are done. */
  get blank() { return this.due > 0; }
  glance(renderer: THREE.WebGPURenderer, scene: THREE.Scene) {
    const n = this.chambers.length * 6 - this.due, i = Math.floor(n / 6), side = n % 6, { target, camera } = this.eye(renderer, i, !side), { texture } = target;
    if (camera.coordinateSystem !== renderer.coordinateSystem) { camera.coordinateSystem = renderer.coordinateSystem; camera.updateCoordinateSystem(); }
    const before = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel(), auto = texture.mipmapsAutoUpdate, { visible } = this.inner;
    this.source.mirror.value.copy(this.inverse); this.inner.visible = true; texture.mipmapsAutoUpdate = side === 5 && auto;
    renderer.setRenderTarget(target, side); renderer.render(scene, camera.children[side] as THREE.PerspectiveCamera); renderer.setRenderTarget(before, face, level);
    texture.mipmapsAutoUpdate = auto; this.inner.visible = visible; this.due--; if (side === 5) { this.fresher = null; this.reflect(i, target); }
  }

  /** Fades cupboards' contents: true while the small object at a place in the building may be seen. */
  gate(d: DetailPlacement) {
    const g = this.cupboard(d), indoors = !!this.module.shut && this.grid.airAt(this.point.set(d.x, d.y + 0.05, d.z)) === 0; if (!g && !indoors) return null;
    return { key: g?.id ?? 'indoors', open: () => (!indoors || !this.sealed) && (!g || g.at > 0.02) };
  }
  private cupboard(d: DetailPlacement) { return this.doors.find((q) => q.cabinet && q.cabinet.containsPoint(this.point.set(d.x, d.y + 0.03, d.z))); }

  local(p: THREE.Vector3, out = new THREE.Vector3()) { return out.copy(p).applyMatrix4(this.inverse); }
  /** Which room a place in the world belongs to, or -1. */
  chamberAt(p: THREE.Vector3) { const q = this.local(p, this.point); if (this.grid.indoor[this.grid.probeIndex(q)] !== 1) return -1; return this.chambers.findIndex((c) => c.box.containsPoint(q)); }

  setLamps(lamps: Lamp[], on: boolean) {
    if (this.beach) {
      for (const l of lamps) { this.power[l.index] = +on; if (this.resident) this.volume.power[l.index] = +on; }
      if (this.resident) this.volume.refresh();
      return;
    }
    for (const l of lamps) { const v = on ? 1 : 0; this.volume.power[l.index] = v; this.glow.array[l.index].w = v; }
    this.volume.refresh(); if (this.warm && !this.sealed) this.due = this.chambers.length * 6;
  }
  isOn(l: Lamp) { return (this.beach ? this.power : this.volume.power)[l.index] > 0; }

  setDoor(g: DoorGroup, open: boolean, wait = 0) {
    if (this.beach && open && this.blocked && g.id === 'entrance') return;
    if (open && this.beach) this.entered = true;
    if (open && this.sealed) this.lock(false);
    g.wait = wait; g.goal = open ? 1 : 0; g.held = 0; this.moving.add(g);
    for (const l of g.leaves) this.settled.delete(l);
  }

  /** Puts every leaf of a group at `s` (0 = shut), or leaves all as they were when the walker cannot get out of the way. */
  private swing(g: DoorGroup, s: number, walker?: Walker) {
    const pose = (at: number) => { for (const l of g.leaves) { this.place(l.spec, at, l.group.matrix); for (const c of l.solids) this.physics.move(c, this.pose.multiplyMatrices(this.placed.matrix, l.group.matrix)); } };
    pose(ease(s));
    if (walker && walker.mode !== 'fly') {
      const { feet } = walker, low = 0.3, p = this.probe.copy(feet), moved = this.physics.push(p, low, 1.78, 0.29, true);
      if (moved > 1e-4) {
        // the leaf may nudge somebody aside, but only a little, onto the same floor, and never into or through anything
        const rest = this.physics.push(this.point.copy(p), low, 1.78, 0.28, true), floor = this.physics.floor(p.x, p.z, feet.y + 0.4), a = this.point.copy(feet).setY(feet.y + 1), b = p.clone().setY(feet.y + 1);
        if (moved > 0.12 || rest > 0.004 || Math.abs(floor - feet.y) > 0.2 || !this.physics.clear(a, b, false)) { pose(ease(g.at)); return false; }
        feet.x = p.x; feet.z = p.z;
      }
    }
    g.at = s; this.beach?.turn(g); return true;
  }

  /** True while anything in the building moves or changes. */
  get busy() { return this.moving.size > 0 || this.settled.size > 0 || (this.resident && this.volume.busy) || (!this.sealed && this.blank); }
  /** True when no door moves and the light stands still. */
  get calm() { return !this.moving.size && !this.settled.size && (!this.resident || !this.volume.busy); }

  // The two water villas are too far apart to draw together, but their doors can settle at the same time.
  private selectDoors() {
    if (this.beach) { this.beach.select(this); return; }
    const previous = this.source.selected ?? this.closedCells, next = this.allCells();
    const old: LeafCells[] = [], moved: LeafCells[] = [];
    next.forEach((c,i) => { if (c !== previous[i]) { old.push(previous[i]); moved.push(c); } });
    if (old.length) this.volume.patch(this.grid.doors(old,moved,next));
    this.source.selected = next;
  }

  /** Once per frame when the player is near. */
  update(renderer: THREE.WebGPURenderer, dt: number, walker?: Walker, inside = false) {
    if (!this.resident) return;
    for (const g of this.moving) {
      if ((g.wait -= dt) > 0) continue;
      const step = dt / g.time, s = g.goal ? Math.min(1, g.at + step) : Math.max(0, g.at - step);
      if (this.swing(g, s, walker)) g.held = 0; else if ((g.held += dt) > 1.2) { g.goal = 1 - g.goal; g.held = 0; } // somebody stays in the way: go back
      for (const l of g.leaves) l.group.updateMatrixWorld(true);
      if (g.at === g.goal) { this.moving.delete(g); if (!g.cabinet) for (const l of g.leaves) this.settled.add(l); }
    }
    // Both end positions already have their cells in the shared grid.
    if (this.settled.size) {
      this.doors.flatMap(g => g.leaves).forEach((l,i) => {
        if (this.settled.has(l)) l.cells = l.group.matrix.equals(l.home) ? this.closedCells[i] : this.openedCells[i];
      });
      this.settled.clear(); this.volume.refresh();
    }
    if (this.inner.visible) for (const f of this.fans) { f.speed += ((f.on ? 1 : 0) - f.speed) * (1 - Math.exp(-dt / 1.6)); if (f.speed > 0.004) { f.mesh.rotation.y -= f.speed * 5.2 * dt; f.mesh.updateMatrixWorld(true); } }
    if (this.cloth && (!this.beach || this.shown)) {
      const open = this.doors.some((g) => g.glazed && g.at > 0.3 && g.leaves.some((l) => l.closed.max.y - l.closed.min.y > 1.8)) ? 1 : 0.06, b = this.cloth.breeze; b.value += (open - b.value) * (1 - Math.exp(-dt / 2));
      this.cloth.mesh.renderOrder = inside ? 7 : 3; // panes lie behind the curtains from inside, before them from outside
    }
    if (this.volume.busy) this.selectDoors();
    this.volume.update(renderer, dt, this.waking && !!this.beach);
    if (this.beach && !this.volume.busy) this.waking = false;
  }

  /** Share of the way to the open air that is open, for the sound: glazed doors and the entrance of the room. */
  openness(chamber: number) {
    const box = this.chambers[chamber]?.box; if (!box) return 1; let area = 0;
    for (const g of this.doors) if (!g.cabinet && g.at > 0) for (const l of g.leaves) if (box.distanceToPoint(l.closed.getCenter(this.probe)) < 0.4) { const s = l.closed.getSize(this.probe); area += Math.max(s.x, s.z) * s.y * g.at; }
    return Math.min(1, area / 6);
  }
}

/** All buildings of the island that can be entered. Only the one near the player costs anything. */
export class Rooms {
  beach?: Beach;
  suites?: Beach;
  private rows: Beach[] = [];
  raidMode(raid: boolean) { for (const row of this.rows) row.mode(raid); }
  readonly list: Room[] = []; current: Room | null = null; inside = -1;
  /** Follows the eye getting used to the dimness of a room. */
  exposure = 1; private last = 0; private probe = new THREE.Vector3();
  constructor(readonly physics: CollisionWorld) {}
  /** What opening and locking up needs of the world: the camera of this frame, and leave to render the mirror images of a room. */
  camera: THREE.PerspectiveCamera | null = null;
  glance: ((r: Room) => boolean) | null = null;
  private frustum = new THREE.Frustum(); private clip = new THREE.Matrix4(); private box = new THREE.Box3();
  /** Is the house out of the picture, or so far off that its near version is not drawn? */
  private unseen(r: Room) {
    const c = this.camera; if (!c) return false; const { footprint: [w, d], height } = r.placed.asset.meta;
    this.box.min.set(-w / 2, -3, -d / 2); this.box.max.set(w / 2, height + 0.3, d / 2);
    if (r.lod.position.distanceTo(c.position) > FAR) return true;
    c.updateMatrixWorld(); return !this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).multiply(r.placed.matrix), c.coordinateSystem).intersectsBox(this.box);
  }

  /** Opens and locks up houses where nobody can see it, a little work per frame. */
  private tend(renderer: THREE.WebGPURenderer, eye: THREE.Vector3, dt: number, walker?: Walker) {
    for (const r of this.list) {
      if (r.beach) continue;
      if (r !== this.current && !r.calm) r.update(renderer, dt);
      if (r.sealed) {
        if (!r.open) { r.waking = false; continue; }
        if (!r.waking) r.wake(); else if (!r.calm) continue; else if (this.unseen(r)) r.lock(false);
      } else if (!r.open) { if (r.vacant(eye, walker) && this.unseen(r)) r.lock(true); } else if (r.blank && r.calm) this.glance?.(r);
    }
  }

  villa(id: string) { return this.beach?.houses.get(id) ?? this.suites?.houses.get(id); }

  unlock(id: 'wv_316', open = true) {
    const room = this.of(id);
    if (room) room.open = open;
  }

  async villas(placed: Placed[], scenery: THREE.Group, far: THREE.Material, options: ConstructorParameters<typeof Room>[4], renderer: THREE.WebGPURenderer) {
    const host = this.of('wv_309'), empty = placed.find(p => p.item.id === 'wv_316');
    if (host && empty) {
      const copy = new Room(empty,host.module,this.physics,far,{ ...options, sealed:true },host);
      host.bind(); copy.bind(); this.list.push(copy);
    }
    const model = this.list.find(r => r.placed.asset.name === 'beach_villa_open'), closed = placed.filter(p => p.asset.name === 'beach_villa');
    if (!model || !closed.length) return;
    const all = [model];
    for (const p of closed) {
      const matrix = p.matrix.clone().scale(new THREE.Vector3(-1/(p.item.scale?.[0] ?? 1),1,1));
      const r = new Room({ ...p, matrix, asset: model.placed.asset },model.module,this.physics,far,options,model);
      all.push(r); this.list.push(r);
    }
    this.beach = new Beach(model,all,scenery,closed,this.physics,options.time,far,options.tier.lod,renderer);
    await this.beach.furnish();
    for (const r of all) r.bind();
    this.rows.push(this.beach);

    const plots = placed.filter(p => p.asset.name === 'beach_suite');
    if (!plots.length) return;
    const asset = { ...plots[0].asset, name:'suite', meta:suite.meta, levels:[suite.build(2)], room:suite };
    const keys: Room[] = [];
    for (const p of plots) {
      if (p.item.scale) continue;
      const [,first,second] = p.item.id.split('_');
      for (const n of [first,second]) {
        const matrix = p.matrix.clone().scale(new THREE.Vector3(n===first ? 1 : -1,1,1));
        const item = { ...p.item, id:'bs_'+n };
        const r = new Room({...p,item,asset,matrix},suite,this.physics,far,options,keys[0]);
        r.blocked = n===second;
        keys.push(r); this.list.push(r);
      }
    }
    if (!keys.length) return;
    this.suites = new Beach(keys[0],keys,scenery,plots,this.physics,options.time,far,options.tier.lod,renderer);
    this.rows.push(this.suites);
    await this.suites.furnish(suite.details);
    for (const r of keys) r.bind();
  }

  of(id: string) { return this.list.find((r) => r.placed.item.id === id); }

  /** Call once per frame before the scene is drawn. */
  update(renderer: THREE.WebGPURenderer, eye: THREE.Vector3, walker?: Walker, step?: number) {
    const now = performance.now(), dt = step ?? Math.min(0.1, (now - this.last) / 1000); this.last = now;
    this.current = null;
    for (const row of this.rows) this.current = row.update(eye,this.camera,renderer) ?? this.current;
    for (const r of this.list) if (!r.beach && r.lod.position.distanceTo(eye) < 40) this.current = r;
    this.inside = this.current ? this.current.chamberAt(eye) : -1;
    if (walker && !this.current && walker.reach === .32) walker.reach = .46;
    if (walker && this.current) {
      const q = this.current.local(walker.feet, this.probe), [w,d] = this.current.placed.asset.meta.footprint;
      // Restore the outdoor stride before the last step out of a plunge pool.
      const furnished = this.current.suite ? q.z < 1.45 && q.z > -7.05 && q.x > 0 && q.x < 4 :
        Math.abs(q.x) < w/2 && Math.abs(q.z) < d/2;
      walker.reach = furnished ? .32 : .46;
    }
    this.current?.update(renderer, dt, walker, this.inside >= 0); this.tend(renderer, eye, dt, walker);
    for (const r of this.list) if (!r.beach) r.show(eye);
    let working = this.current?.volume.busy ?? false;
    for (const row of this.rows) if (!row.raid) {
      for (const r of row.cache) {
        const moved = r.pending || r === this.current;
        if (r !== this.current && !r.calm && (!working || r.pending)) { r.update(renderer,dt,r.lod.position.distanceToSquared(eye) < 100 ? walker : undefined); working = true; }
        if (moved) r.shown = row.visible(r,eye,this.camera);
      }
    }
    const goal = this.inside >= 0 ? 1.5 : 1; this.exposure += (goal - this.exposure) * (1 - Math.exp(-dt / (goal > this.exposure ? 0.7 : 0.35)));
    return this.exposure;
  }

  /** For the sound: null outside, else how much of the open air is shut out. */
  enclosure = (p: THREE.Vector3): number | null => {
    for (const r of this.list) if (!r.beach?.raid && r.lod.position.distanceTo(p) < 15) { const c = r.chamberAt(p); if (c >= 0) return 1 - 0.42 * Math.sqrt(r.openness(c)); }
    return null;
  };
}

