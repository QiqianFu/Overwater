import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type AssetModule, type Detail, type PoolSpec, type RoomModule } from '../assets/kit';
import { CAMERA_ONLY, MIRRORED, lod, placeChunked } from './chunks';
import { inside, lineDistance, type Rect } from './geo';
import type { Heightfield } from './heightfield';
import { bakeSurface, keepSurface } from './materials';
import { noteSize, type Item, type Layout } from './layout';
import type { CollisionWorld } from './physics';
import { privateDeck } from './rooms/plots';
import { stripPools } from './pools';
import { buildElsewhere } from './loading/jobs';

const files = import.meta.glob<AssetModule>(['/src/assets/*.ts', '!/src/assets/kit.ts']);
const fileOf = (name: string) => files[`/src/assets/${name}.ts`];

/** `?rooms=0` shuts the villas that can be entered, for measuring what they cost. */
const CLOSED = typeof location !== 'undefined' && new URLSearchParams(location.search).get('rooms') === '0';

/** The only place that decides which model an entry uses. */
export function assetName(item: Item) {
  // Each floor plan has a cache entry. All still belong to staff_building in play.
  if (item.staff) return item.asset + ':' + JSON.stringify(item.staff);
  const open = `${item.asset}_open`;
  return (item.hero || item.id === 'wv_316') && !CLOSED && fileOf(open) ? open : item.asset;
}

/** Assets left out of the water mirror: small things that never stand at the water's edge. Everything else is mirrored. */
const NOT_MIRRORED = /^(path_lamp|sunbed|hammock|table|chair|dining_\w*set|towel\w*|sign\w*|bicycle|bike\w*)$/;
/** Assets that move later. Each copy is an object of its own, found by its layout id, and never part of a chunk. */
const VEHICLES = /buggy(?!_shelter)|golf_cart/;
/** Things whose stains belong to them and not to the place where they stand. */
const MOVING = /^(buggy|golf_cart|speedboat|dhoni|kayak)$/;

export interface Asset { name: string; meta: AssetMeta; levels: THREE.BufferGeometry[]; missing: boolean; /** Pools that the engine lines and fills, see pools.ts. */ pools?: PoolSpec[]; /** Set for a building that can be entered; src/world/rooms builds it. */ room?: RoomModule }
export interface Placed { item: Item; asset: Asset; matrix: THREE.Matrix4; rect: Rect; prop: boolean }

export async function loadAssets(l: Layout) {
  // rooms are modelled at their true size, the closed versions are stretched to the plot
  for (const i of l.buildings) if (assetName(i).endsWith('_open')) delete i.scale;
  const first = new Map<string, Item>();
  for (const i of [...l.buildings, ...l.props]) { const n = assetName(i), old = first.get(n); if (!old || (!noteSize(old.note) && noteSize(i.note))) first.set(n, i); }
  const out = new Map<string, Asset>(), props = new Set(l.props.map(assetName)), jobs: Promise<void>[] = [];
  await Promise.all([...first].map(async ([key, item]) => {
    const name = item.staff ? item.asset : key;
    const load = fileOf(name), failed = (e: unknown) => console.error(`src/assets/${name}.ts cannot be used, showing a block instead: ${(e as Error).message}`), block = () => placeholder(name, item, props.has(name), l);
    let asset: Asset | null = null;
    if (load) try {
      const file = item.staff ? (await import('../assets/staff_building')).staff(item.staff) : await load(), { meta, pools } = file;
      if (meta.footprint.some((v) => !(v > 0))) throw new Error('meta.footprint is not positive');
      const made: Asset = (asset = { name, meta, levels: [], missing: false, pools, room: 'doors' in file ? file as RoomModule : undefined });
      jobs.push(buildElsewhere(name, item.staff).then((levels) => { levels.forEach(keepSurface); return levels; }, () => buildHere(file)).then((levels) => { made.levels = levels; }).catch((e) => { failed(e); made.levels = block().levels; made.missing = true; }));
    } catch (e) { failed(e); }
    out.set(key, asset ?? block());
  }));
  return Object.assign(out, { /** Settles when the geometry of every model is there as well: until then only sizes, pools and rooms are known. */ built: Promise.all(jobs) });
}

/** The same work as in loading/job.worker.ts, on the page itself. */
function buildHere({ build, pools }: AssetModule) {
  const levels = ([2, 1, 0] as Detail[]).map((d) => build(d));
  levels.forEach((g, i) => { for (const a of ['position', 'normal', 'tint', 'mat']) if (!g.getAttribute(a)?.count) throw new Error(`build(${2 - i}) has no ${a} attribute`); });
  for (const g of levels) bakeSurface(g); // now, or it would interrupt the first frame that shows the asset
  // after that: the stains at the water line of a pool wall are worked out from the water that the model has drawn
  return pools?.length ? levels.map((g) => { const s = stripPools(g, pools); keepSurface(s); return s; }) : levels;
}

/** A plain block of the size in the note. Over water it stands on a deck, so that walking works before the model exists. */
function placeholder(name: string, item: Item, prop: boolean, l: Layout): Asset {
  const [w, d, h] = noteSize(item.note) ?? (prop ? [1, 1, 1] : [10, 8, 5]);
  const wet = !prop && !inside(l.shoreline, item.x, item.z) || /boat|dhoni|ferry|yacht/.test(name);
  const levels = ([2, 1, 0] as Detail[]).map((detail) => {
    const k = new Kit();
    if (prop) return k.box([w, h, d], [0, h / 2, 0], 'paint', 0xb9b2a3).merge();
    const base = wet ? 1.7 : 0.1, depth = wet ? d * 0.62 : d, z = wet ? -d * 0.19 : 0, eave = Math.max(2.4, h * 0.55);
    if (wet) { k.box([w, 0.2, d], [0, base - 0.1, 0], 'wood', 0x9c7550); if (detail) for (const x of [-0.45, 0, 0.45]) for (const q of [-0.45, 0, 0.45]) k.box([0.25, base + 3, 0.25], [x * w, (base - 3) / 2, q * d], 'wood', 0x5d4a39); }
    k.box([w * 0.88, eave, depth * 0.86], [0, base + eave / 2, z], 'wood', 0x7a4a34);
    const long = w >= depth, roof = new Kit().hipRoof(Math.max(w, depth), Math.min(w, depth), Math.max(0.8, h - eave - 0.3), Math.abs(w - depth) * 0.9, [0, 0, 0], 'thatch', 0x93836b).merge(0, base + eave, 0, long ? 0 : Math.PI / 2).translate(0, 0, z);
    const g = k.merge(), all = new THREE.BufferGeometry();
    for (const a of ['position', 'normal', 'tint', 'mat']) { const p = g.getAttribute(a), q = roof.getAttribute(a), v = new Float32Array(p.array.length + q.array.length); v.set(p.array); v.set(q.array, p.array.length); all.setAttribute(a, new THREE.BufferAttribute(v, p.itemSize)); }
    return all;
  });
  return { name, meta: { footprint: [w, d], height: h, overwater: wet }, levels, missing: true };
}

const rectOf = (i: Item, a: Asset): Rect => ({ x: i.x, z: i.z, angle: i.angle, w: a.meta.footprint[0] * (i.scale?.[0] ?? 1), d: a.meta.footprint[1] * (i.scale?.[2] ?? 1) });

export const footprints = (l: Layout, assets: Map<string, Asset>) => l.buildings.map((i) => { const a = assets.get(assetName(i))!; return { ...rectOf(i, a), overwater: a.meta.overwater }; });

/** Buildings and props, standing on the sea, the ground or the pier below them. */
export function buildAssets(parent: THREE.Object3D, movable: THREE.Object3D, labels: THREE.Object3D, l: Layout, assets: Map<string, Asset>, f: Heightfield, fixed: THREE.Material, world: CollisionWorld, o: { lod: number }, moving = fixed) {
  const placed: Placed[] = [], groups = new Map<Asset, Placed[]>(), vehicles = new Map<string, THREE.LOD>();
  for (const [items, prop] of [[l.buildings, false], [l.props, true]] as const) for (const item of items) {
    const base = assets.get(assetName(item))!, { x, z } = item;
    const asset = item.id === 'wv_404' ? privateDeck(base) : base;
    let y = 0;
    if (!asset.meta.overwater) {
      y = f.at(x, z);
      if (prop) for (const p of l.piers) if (p.y > y && lineDistance(p.points, x, z) < p.width / 2 + 0.1) y = p.y;
      // furniture on the terrace of a building stands on its floor, which the collision world already knows
      if (prop) y = Math.max(y, world.floor(x, z, y + 2.6));
    }
    const s = item.scale ?? [1, 1, 1];
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.angle), new THREE.Vector3(...s));
    const e = { item, asset, matrix, rect: rectOf(item, asset), prop };
    placed.push(e);
    const list = groups.get(asset); if (list) list.push(e); else groups.set(asset, [e]);
    if (!prop && !asset.room) world.add(asset.levels[0], matrix);
  }
  for (const [asset, list] of groups) {
    if (asset.room) continue;
    const size = Math.hypot(...asset.meta.footprint, asset.meta.height), prop = list[0].prop, material = MOVING.test(asset.name) ? moving : fixed;
    const range = { near: (prop ? 12 + size * 3 : 40 + size * 1.2) * o.lod, far: (prop ? 40 + size * 9 : 120 + size * 3) * o.lod, hide: prop ? (110 + size * 70) * o.lod : undefined, layer: NOT_MIRRORED.test(asset.name) ? CAMERA_ONLY : MIRRORED };
    if (VEHICLES.test(asset.name)) for (const e of list) {
      const v = lod(asset.levels.map((g) => new THREE.Mesh(g, material)), new THREE.Vector3(), range);
      e.matrix.decompose(v.position, v.quaternion, v.scale); v.name = e.item.id;
      vehicles.set(e.item.id, v); movable.add(v);
    } else {
      placeChunked(parent, asset.levels, material, list.map((e) => e.matrix), range);
      // small and soft things do not stop anybody
      if (prop && asset.meta.height > 0.5 && size > 0.9) for (const e of list) world.add(asset.levels[1], e.matrix);
    }
    if (asset.missing) label(labels, asset, list, o.lod);
  }
  return { placed, vehicles };
}

/** Paints the asset name on a board above each block. */
function label(parent: THREE.Object3D, a: Asset, list: Placed[], scale: number) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const g = c.getContext('2d')!; g.fillStyle = '#123'; g.fillRect(0, 0, 512, 64); g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.fillText(a.name, 256, 46, 500);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteNodeMaterial({ map: t });
  for (const e of list) {
    const s = new THREE.Sprite(m), l = new THREE.LOD(), w = e.prop ? 1.2 : 5;
    s.scale.set(w, w / 8, 1); s.layers.set(CAMERA_ONLY); l.layers.enable(CAMERA_ONLY);
    l.position.setFromMatrixPosition(e.matrix); l.position.y += a.meta.height + (a.meta.overwater ? 1.7 : 0) + w / 8;
    l.addLevel(s, 0); l.addLevel(new THREE.Object3D(), (e.prop ? 18 : 90) * scale); parent.add(l);
  }
}
