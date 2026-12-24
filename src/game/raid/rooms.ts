/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAMERA_ONLY } from '../../world/chunks';
import { noiseAt } from '../../world/noise';
import type { Collider } from '../../world/physics';
import type { Game } from '../game';
import type { Door } from './doors';
import type { RoomKind, RoomPlan } from './state';
import type { Chest } from './types';

type N = any;
const { Fn, attribute, float, fract, fwidth, mix, positionLocal, sin, smoothstep, uniform, uv, vec2 } = TSL as N;

/** Rooms hang this high above their doors, where nothing of the island is. */
const HIGH = 300;
/** Surfaces of the rooms. */
const KIND = { floor: 0, boards: 1, plaster: 2, tile: 3, trim: 4, paint: 5 } as const;
type Surface = keyof typeof KIND;
type Quad = [number, number, number];

interface Layout {
  /** Width (x from -w/2), depth (z from 0, the wall with the door) and height. */
  w: number; d: number; h: number; /** Middle of the door. */ door: number;
  /** Walls that divide it: x0, z0, x1, z1. */
  walls: [number, number, number, number][];
  /** Where a chest can stand: x, z, and the way its front faces about y (0 = +z). */
  spots: [number, number, number][];
  wall: Surface; floor: Surface; ceiling: Surface; colours: { wall: number; floor: number; ceiling: number; trim: number; door: number };
  /** Distance of the beams under the ceiling; 0: none. */ beams: number; /** Height of a panelling of boards. */ dado?: number;
}
const R = Math.PI, H = R / 2;
export const LAYOUTS: Record<RoomKind, Layout> = {
  beach: { w: 5.4, d: 6.2, h: 2.75, door: -1.2, walls: [[-2.7, 3.9, 0.55, 4.02]], spots: [[2.36, 1.7, -H], [-1.5, 5.87, R], [2.1, 5.87, R]], wall: 'plaster', floor: 'floor', ceiling: 'boards', beams: 1.3,
    colours: { wall: 0xcdbfa4, floor: 0x8d5d3c, ceiling: 0xa8835e, trim: 0x7a5236, door: 0x6f4329 } },
  suite: { w: 7.4, d: 5.6, h: 2.9, door: -2.3, walls: [[0.34, 0, 0.46, 3.3]], spots: [[3.37, 1.3, -H], [-3.37, 3.7, H], [2.2, 5.27, R]], wall: 'plaster', floor: 'floor', ceiling: 'plaster', beams: 0, dado: 1.05,
    colours: { wall: 0xc3c6b4, floor: 0x70482f, ceiling: 0xd6cfbf, trim: 0x6e4932, door: 0x5b3827 } },
  water: { w: 5, d: 8.4, h: 3, door: 0, walls: [[-2.5, 2.7, -0.7, 2.82], [0.7, 2.7, 2.5, 2.82], [-0.5, 5.7, 2.5, 5.82]], spots: [[-2.17, 4.4, H], [2.17, 1.4, -H], [1.3, 8.07, R]], wall: 'boards', floor: 'floor', ceiling: 'boards', beams: 1.4,
    colours: { wall: 0xa47a55, floor: 0x7a5136, ceiling: 0xb59169, trim: 0x644632, door: 0x6a4932 } },
};
/** Thickness of what stands out from the walls, and size of the door. */
const DOOR = { w: 0.94, h: 2.12 }, CELL = 0.2;

/** One material for all rooms: boards, planks, plaster and tiles worked out from the place on the surface, darker towards corners. */
function surfaceMaterial(blobs: N[]) {
  const m = new THREE.MeshStandardNodeMaterial(); const at: N = uv(), kind: N = attribute('kind', 'float'), tint: N = attribute('tint', 'vec3'), shade: N = attribute('shade', 'float'), is = (k: Surface): N => kind.sub(KIND[k]).abs().lessThan(0.5);
  const hash = (p: N): N => fract(sin(p.dot(vec2(12.9898, 78.233))).mul(43758.5453));
  /** Boards along v, `w` wide and `l` long, each a little different. x = brightness, y = 0 in the gaps. */
  const planks = (p: N, w: number, l: number, gap: number): N => {
    const a: N = p.x.div(w), row: N = a.floor(), b: N = p.y.div(l).add(hash(vec2(row, 3.7))), one: N = hash(vec2(row, b.floor())), soft: N = fwidth(a).mul(1.2).add(gap / w);
    const u: N = a.fract(), v: N = b.fract(), side: N = smoothstep(0, soft, u.min(u.oneMinus())), end: N = smoothstep(0, fwidth(b).mul(1.2).add(gap / l), v.min(v.oneMinus()));
    const grain: N = noiseAt(vec2(p.x.mul(1.7).add(one.mul(7)), p.y.mul(0.6).add(one.mul(3))), 1).b, cloud: N = noiseAt(p.add(one.mul(5)), 0.9).r;
    return vec2(one.mul(0.3).add(0.74).add(grain.sub(0.5).mul(0.5)).add(cloud.sub(0.5).mul(0.28)), side.mul(end));
  };
  const look: N = Fn(() => {
    const floor: N = planks(at, 0.145, 1.9, 0.0018), wall: N = planks(at.yx, 0.17, 3.1, 0.004);
    const worn: N = noiseAt(at, 0.23, 0.31).r, spot: N = noiseAt(at, 1.7, 0.7).g, fine: N = noiseAt(at, 5.1).a;
    const wood: N = mix(float(0.3), float(1), floor.y).mul(floor.x).mul(worn.mul(0.36).add(0.82)), board: N = mix(float(0.34), float(1), wall.y).mul(wall.x);
    // plaster: broad clouds, the trowel, and a little grime above the floor
    const grime: N = smoothstep(0.55, 0.05, at.y.add(worn.sub(0.5).mul(0.5))).mul(0.16), plaster: N = worn.sub(0.5).mul(0.2).add(spot.sub(0.5).mul(0.13)).add(fine.sub(0.5).mul(0.05)).add(1).sub(grime);
    const g: N = at.div(0.42), f: N = g.fract(), e: N = f.min(f.oneMinus()), tile: N = mix(float(0.55), hash(g.floor()).mul(0.13).add(0.92).add(spot.sub(0.5).mul(0.2)), smoothstep(0, fwidth(g).x.add(fwidth(g).y).add(0.012), e.x.min(e.y)));
    const trim: N = noiseAt(at, 1.3).b.sub(0.5).mul(0.42).add(1), paint: N = spot.sub(0.5).mul(0.1).add(1);
    return is('floor').select(wood, is('boards').select(board, is('plaster').select(plaster, is('tile').select(tile, is('trim').select(trim, paint)))));
  })();
  m.colorNode = tint.mul(look); m.roughnessNode = is('floor').select(float(0.5), is('tile').select(float(0.36), is('plaster').select(float(0.96), float(0.66))));
  // the soft dark under a chest
  let under: N = float(1); for (const b of blobs) { const o: N = positionLocal.xz.sub(b.xy), c: N = b.z.cos(), s: N = b.z.sin(), q: N = vec2(o.x.mul(c).sub(o.y.mul(s)), o.x.mul(s).add(o.y.mul(c))).abs().sub(vec2(0.31, 0.2)).max(0).length(); under = under.mul(smoothstep(0, 0.24, q.add(positionLocal.y.max(0).mul(0.8))).mul(0.62).add(0.38).max(b.w.oneMinus())); }
  m.aoNode = shade.mul(under); m.colorNode = m.colorNode!.mul(shade.mul(under).mul(0.4).add(0.6)) as typeof m.colorNode; m.fog = false; return m;
}

/** Builds one room: what is seen, with the shade of its corners in the vertices, and the solid boxes for walking. */
function build(l: Layout) {
  const { w, d, h, door } = l, half = w / 2, P: number[] = [], U: number[] = [], K: number[] = [], T: number[] = [], S: number[] = [], nor: number[] = [];
  const solid: THREE.Box3[] = [], box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  const shell = [box(-half - 1, -1, -1, half + 1, 0, d + 1), box(-half - 1, h, -1, half + 1, h + 1, d + 1), box(-half - 0.4, 0, -1, -half, h, d + 1), box(half, 0, -1, half + 0.4, h, d + 1), box(-half, 0, -0.4, half, h, 0), box(-half, 0, d, half, h, d + 0.4)];
  const walls = l.walls.map(([a, b, c, e]) => box(a, 0, b, c, h, e)); solid.push(...shell, ...walls);
  const colour = new THREE.Color(), p = new THREE.Vector3();
  /** How much of the light reaches a point: every surface close by takes some of it, except the one the point lies on (`own`). */
  const open = (x: number, y: number, z: number, own: Set<THREE.Box3>) => { let s = 1; p.set(x, y, z); for (const b of solid) if (!own.has(b)) { const g = b.distanceToPoint(p); s *= 1 - 0.42 * Math.exp(-g / 0.3) - 0.1 * Math.exp(-g / 1.1); } return s; };
  /** A flat piece from a corner along two edges, seen from the side of u x v. `turn`: its length runs along u and the pattern with it. */
  const quad = (o: Quad, u: Quad, v: Quad, kind: Surface, tint: number, uv0 = [0, 0], turn = false) => {
    const L = Math.hypot(...u), M = Math.hypot(...v), a = Math.max(1, Math.ceil(L / CELL)), b = Math.max(1, Math.ceil(M / CELL)), n = new THREE.Vector3(...u).cross(new THREE.Vector3(...v)).normalize(), side = Math.abs(n.x) > 0.5 ? 0.86 : n.y < -0.5 ? 0.92 : 1; colour.set(tint);
    const middle = new THREE.Vector3(o[0] + (u[0] + v[0]) / 2, o[1] + (u[1] + v[1]) / 2, o[2] + (u[2] + v[2]) / 2).addScaledVector(n, -0.01), own = new Set(solid.filter((s) => s.containsPoint(middle))), slim = kind === 'trim' || (kind === 'paint' && L < 2); // what is nailed to a wall is not in its shade
    const grid: number[] = []; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) grid.push(open(o[0] + (u[0] * i) / a + (v[0] * j) / b + n.x * 0.002, o[1] + (u[1] * i) / a + (v[1] * j) / b + n.y * 0.002, o[2] + (u[2] * i) / a + (v[2] * j) / b + n.z * 0.002, own) * side); if (slim) grid.forEach((g, i) => { grid[i] = 0.55 * side + 0.45 * g; });
    for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const f = (i + s) / a, g = (j + t) / b; P.push(o[0] + u[0] * f + v[0] * g, o[1] + u[1] * f + v[1] * g, o[2] + u[2] * f + v[2] * g); nor.push(n.x, n.y, n.z); const q = [uv0[0] + L * f, uv0[1] + M * g]; U.push(...(turn ? [q[1], q[0]] : q)); K.push(KIND[kind]); T.push(colour.r, colour.g, colour.b); S.push(grid[(j + t) * (a + 1) + i + s]);
    }
  };
  /** A box without the sides named in `leave`. */
  const block = (b: THREE.Box3, kind: Surface, tint: number, leave = '', turn = false) => {
    const { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } } = b, X = x1 - x0, Y = y1 - y0, Z = z1 - z0, t = turn;
    if (!leave.includes('f')) quad([x0, y0, z1], [X, 0, 0], [0, Y, 0], kind, tint, [x0, y0], t); if (!leave.includes('b')) quad([x1, y0, z0], [-X, 0, 0], [0, Y, 0], kind, tint, [x0, y0], t);
    if (!leave.includes('r')) quad([x1, y0, z1], [0, 0, -Z], [0, Y, 0], kind, tint, [z0, y0], t); if (!leave.includes('l')) quad([x0, y0, z0], [0, 0, Z], [0, Y, 0], kind, tint, [z0, y0], t);
    if (!leave.includes('t')) quad([x0, y1, z1], [X, 0, 0], [0, 0, -Z], kind, tint, [x0, 0], t); if (!leave.includes('u')) quad([x0, y0, z0], [X, 0, 0], [0, 0, Z], kind, tint, [x0, 0], t);
  };
  const c = l.colours, cut = l.dado ?? 0, up = (o: [number, number], u: [number, number]) => { if (cut) quad([o[0], 0, o[1]], [u[0], 0, u[1]], [0, cut, 0], 'boards', c.trim + 0x2a1c12, [0, 0], true); quad([o[0], cut, o[1]], [u[0], 0, u[1]], [0, h - cut, 0], l.wall, c.wall, [o[0] * 3 + o[1], cut]); };
  quad([-half, 0, d], [w, 0, 0], [0, 0, -d], l.floor, c.floor); quad([-half, h, 0], [w, 0, 0], [0, 0, d], l.ceiling, c.ceiling, [0, 1], l.ceiling === 'boards');
  up([-half, 0], [w, 0]); up([half, d], [-w, 0]); up([-half, d], [0, -d]); up([half, 0], [0, d]);
  // skirting, a rail over the panelling and a moulding under the ceiling, along every wall
  const run = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number) => {
    const strip = (y: number, high: number, deep: number, tint: number) => block(box(Math.min(x0, x1, x0 + nx * deep), y, Math.min(z0, z1, z0 + nz * deep), Math.max(x0, x1, x0 + nx * deep), y + high, Math.max(z0, z1, z0 + nz * deep)), 'trim', tint, '', true);
    strip(0, 0.105, 0.018, c.trim); strip(h - 0.07, 0.07, 0.03, l.ceiling === 'boards' ? c.trim : c.ceiling); if (cut) strip(cut, 0.045, 0.028, c.trim);
  };
  const jamb = DOOR.w / 2 + 0.085; run(-half, 0, door - jamb, 0, 0, 1); run(door + jamb, 0, half, 0, 0, 1); run(-half, d, half, d, 0, -1); run(-half, 0, -half, d, 1, 0); run(half, 0, half, d, -1, 0);
  for (const b of walls) {
    const { min: a, max: e } = b, ends: string[] = []; if (a.x <= -half + 0.01) ends.push('l'); if (e.x >= half - 0.01) ends.push('r'); if (a.z <= 0.01) ends.push('b'); if (e.z >= d - 0.01) ends.push('f');
    const X = e.x - a.x, Z = e.z - a.z; if (!ends.includes('f')) up([a.x, e.z], [X, 0]); if (!ends.includes('b')) up([e.x, a.z], [-X, 0]); if (!ends.includes('r')) up([e.x, e.z], [0, -Z]); if (!ends.includes('l')) up([a.x, a.z], [0, Z]);
    if (X > Z) { run(a.x, e.z, e.x, e.z, 0, 1); run(a.x, a.z, e.x, a.z, 0, -1); } else { run(e.x, a.z, e.x, e.z, 1, 0); run(a.x, a.z, a.x, e.z, -1, 0); }
    // a post closes the free ends
    const post = (x: number, z: number) => block(box(x - 0.085, 0, z - 0.085, x + 0.085, h, z + 0.085), 'trim', c.trim, 'tu'), mx = (a.x + e.x) / 2, mz = (a.z + e.z) / 2;
    if (X > Z) { if (!ends.includes('l')) post(a.x, mz); if (!ends.includes('r')) post(e.x, mz); } else { if (!ends.includes('b')) post(mx, a.z); if (!ends.includes('f')) post(mx, e.z); }
  }
  if (l.beams) for (let z = l.beams / 2; z < d; z += l.beams) block(box(-half, h - 0.15, z - 0.055, half, h, z + 0.055), 'trim', c.trim, 'tlr', true);
  // the door by which one came in: frame, leaf with two panels, handle and lock
  const x0 = door - DOOR.w / 2, x1 = door + DOOR.w / 2; block(box(x0, 0.012, 0, x1, DOOR.h, 0.022), l.floor === 'tile' ? 'paint' : 'trim', c.door, 'bu');
  for (const s of [-1, 1]) block(box(Math.min(door + s * DOOR.w / 2, door + s * jamb), 0, 0, Math.max(door + s * DOOR.w / 2, door + s * jamb), DOOR.h + 0.09, 0.05), 'trim', c.trim, 'bu'); block(box(x0, DOOR.h, 0, x1, DOOR.h + 0.09, 0.05), 'trim', c.trim, 'b', true);
  for (const [y0, y1] of [[0.2, 0.92], [1.12, 1.94]]) { for (const s of [-1, 1]) block(box(door + s * 0.33 - 0.018, y0, 0.022, door + s * 0.33 + 0.018, y1, 0.034), 'trim', c.door, 'b', true); for (const y of [y0, y1]) block(box(door - 0.348, y - 0.018, 0.022, door + 0.348, y + 0.018, 0.034), 'trim', c.door, 'b', true); }
  block(box(door + 0.375, 0.93, 0.022, door + 0.425, 1.13, 0.03), 'paint', 0x8d7a55, 'b'); block(box(door + 0.27, 1.045, 0.062, door + 0.41, 1.066, 0.08), 'paint', 0xb19a6c); block(box(door + 0.39, 1.045, 0.03, door + 0.41, 1.066, 0.062), 'paint', 0xb19a6c);
  const g = new THREE.BufferGeometry(), set = (n: string, v: number[], k: number) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(v), k)); set('position', P, 3); set('normal', nor, 3); set('uv', U, 2); set('kind', K, 1); set('tint', T, 3); set('shade', S, 1);
  const hard = mergeGeometries(solid.map((b) => { const s = b.getSize(new THREE.Vector3()), m = b.getCenter(new THREE.Vector3()); return new THREE.BoxGeometry(s.x, s.y, s.z).translate(m.x, m.y, m.z); })); g.computeBoundingSphere(); return { seen: g, hard };
}

const mirror = (l: Layout): Layout => ({ ...l, door: -l.door, walls: l.walls.map(([a, b, c, d]) => [-c, b, -a, d]), spots: l.spots.map(([x, z, a]) => [-x, z, -a]) });
/** Least light on what the player holds, out of doors during a raid. */
export const FILL = 0.08;
export interface PlacedChest { spot: number; chest: Chest; /** Front edge of the lid. */ at: THREE.Vector3 }

/**
 * The closed space behind a door that has been picked. It hangs high above the house. While the player is in it, the
 * picture consists of the room and what he carries: nothing of the island is drawn, neither shadows nor the mirror of the sea.
 */
export class Rooms {
  readonly group = new THREE.Group(); inside = false;
  readonly chests: PlacedChest[] = []; /** Middle of the inner side of the door at the height of the handle. */ readonly door = new THREE.Vector3();
  private built = new Map<string, { layout: Layout; mesh: THREE.Mesh; hard: THREE.BufferGeometry }>(); private colliders: Collider[] = []; private crate = new THREE.BoxGeometry(0.66, 0.46, 0.44).translate(0, 0.23, 0);
  private blobs: N[] = [uniform(new THREE.Vector4()), uniform(new THREE.Vector4())]; private material = surfaceMaterial(this.blobs); private mine = new Set<THREE.Object3D>(); private reach = 0; private ears: ((p: THREE.Vector3) => number | null) | null = null;

  constructor(private game: Game, private make: () => Chest) { this.group.name = 'raid room'; this.group.visible = false; game.ctx.scene.add(this.group); this.group.matrixAutoUpdate = false; const { hands } = game; for (const o of [this.group, hands.mesh.mesh, hands.items?.mesh, hands.items?.bite]) if (o) this.mine.add(o); }

  /** All there is to see indoors: the room, the player's hands and what they hold. His weapons come and go in the scene, so they are known by name (weapons/index.ts). */
  private visible(o: THREE.Object3D) { return (o as THREE.Light).isLight || o.name === 'raid weapons' || this.mine.has(o); }

  private room(kind: RoomKind, mirrored: boolean) {
    const key = `${kind}${mirrored}`; let r = this.built.get(key); if (r) return r; const layout = mirrored ? mirror(LAYOUTS[kind]) : LAYOUTS[kind], { seen, hard } = build(layout), mesh = new THREE.Mesh(seen, this.material);
    mesh.layers.set(CAMERA_ONLY); mesh.visible = false; mesh.frustumCulled = false; this.group.add(mesh); this.built.set(key, (r = { layout, mesh, hard })); return r;
  }

  /** Puts the player into the room behind a door. The caller has darkened the screen. */
  enter(door: Door, plan: RoomPlan, opened: (spot: number) => boolean) {
    const { layout, mesh, hard } = this.room(plan.kind, plan.mirrored), { walker, world, input } = this.game.ctx, m = this.group.matrix, { physics } = world;
    m.makeRotationY(Math.atan2(-door.out.x, -door.out.z)); const shift = new THREE.Vector3(layout.door, 0, 0).applyMatrix4(m); m.setPosition(door.at.x - shift.x, HIGH, door.at.z - shift.z); this.group.matrixWorldNeedsUpdate = true;
    for (const r of this.built.values()) r.mesh.visible = r.mesh === mesh; this.colliders.push(physics.add(hard, m)); this.blobs.forEach((b) => b.value.set(0, 0, 0, 0));
    plan.spots.forEach((spot, i) => {
      const [x, z, a] = layout.spots[spot], chest = this.make(), o = chest.object; o.position.set(x, 0, z); o.rotation.set(0, a, 0); o.traverse((c) => { c.layers.set(CAMERA_ONLY); }); this.group.add(o); chest.empty = opened(spot); chest.open = chest.empty ? 1 : 0; this.blobs[i].value.set(x, z, a, 1);
      o.updateMatrix(); const w = m.clone().multiply(o.matrix); this.colliders.push(physics.add(this.crate, w)); this.chests.push({ spot, chest, at: new THREE.Vector3(0, 0.36, 0.2).applyMatrix4(w) });
    });
    this.door.set(layout.door + 0.3, 1.1, 0.06).applyMatrix4(m); this.group.updateMatrixWorld(true);
    walker.place(new THREE.Vector3(layout.door, 1.65, 0.62).applyMatrix4(m), true); this.reach = walker.reach; walker.reach = 0.28; input.intent.yaw = Math.atan2(door.out.x, door.out.z); input.intent.pitch = -0.08; this.show(true);
  }
  leave() {
    if (!this.inside) return; const { walker, world } = this.game.ctx; this.show(false); for (const c of this.colliders.splice(0)) world.physics.remove(c); for (const c of this.chests.splice(0)) { this.group.remove(c.chest.object); c.chest.dispose(); } walker.reach = this.reach;
  }

  /** A little light on hands, tools and weapons alone: in the night they would be lost against it, and nothing around them may get brighter. 0 in the rooms, which have their own. */
  light(amount: number) { this.game.hands.light.fill.value = amount; }

  /** Weak light from everywhere, the same at any hour. The lights stay in the scene, because without one of them every material would have to be compiled again. */
  private show(on: boolean) {
    const { world, renderer, scene, camera } = this.game.ctx, { sun, ambient } = world.light, { time, sound } = world; this.inside = this.group.visible = on;
    this.light(on ? 0 : FILL);
    if (on) { this.ears = sound.rooms; sound.rooms = () => 1; sun.intensity = 0; ambient.color.set(0xffe9cc); ambient.groundColor.set(0xcda982); ambient.intensity = 1.65; world.den = () => { const all = scene.children; scene.children = all.filter((o) => this.visible(o)); try { renderer.render(scene, camera); } finally { scene.children = all; } }; }
    else { sound.rooms = this.ears; world.den = null; sun.intensity = time.sunIntensity; ambient.color.set(time.ambientSky); ambient.groundColor.set(time.ambientGround); ambient.intensity = time.ambientIntensity; }
  }

  /** Draws all rooms and a chest once in the dark, so that nothing has to be compiled or sent to the graphics card at the first door. */
  warm(door: Door) {
    const { walker, input } = this.game.ctx, eye = walker.eye.clone(), { yaw, pitch } = input.intent; for (const k of Object.keys(LAYOUTS) as RoomKind[]) for (const m of [false, true]) this.room(k, m);
    this.enter(door, { kind: 'beach', mirrored: false, spots: [0, 1] }, () => false); for (const r of this.built.values()) r.mesh.visible = true;
    return () => { this.leave(); for (const r of this.built.values()) r.mesh.visible = false; walker.place(eye, true); input.intent.yaw = yaw; input.intent.pitch = pitch; };
  }
}
