import * as THREE from 'three/webgpu';
import { hallTables, deckTables, hallZ } from '../../../assets/details/dinner_shared/layout';
import type { Placed } from '../../../world/assets';
import type { CollisionWorld } from '../../../world/physics';
import type { Action, Role } from '../types';
import { t } from '../../../world/language';

// Where somebody can sit, lie or work. All numbers are local coordinates of the building models, copied from their sources in
// src/assets/, and every place is checked against the collision world when the game starts: one that no longer fits is left out.

/** x, height and z in the model, and the angle to face. `group` joins people who belong together: one table, one sofa. */
export interface Local { x: number; y: number; z: number; a: number }
export interface SeatPlan extends Local { kind: 'table' | 'stool' | 'sofa' | 'lounger'; group: number }
export interface PostPlan extends Local { role: Role; name: string; /** Taken in turn. */ actions: Action[]; female?: boolean; /** What one can order here. */ menu?: 'food' | 'drink'; /** Missing at the low setting. */ extra?: boolean }

export interface Seat { venue: string; kind: SeatPlan['kind']; group: string; position: THREE.Vector3; angle: number }
export interface Post extends Omit<PostPlan, 'x' | 'y' | 'z' | 'a'> { venue: string; position: THREE.Vector3; angle: number }

const PI = Math.PI, sides = [-1, 1];

/** Two chairs face each other across a table of the main restaurant; the hall is shifted by -4.1 m. */
function mainHall() {
  const out: SeatPlan[] = [], tables: [number, number][] = [];
  for (const x of [-11.45, -7.42, -3.51, 3.51, 7.42, 11.45]) tables.push([x, 15.723]);
  for (const x of [-11.45, -7.42, -3.51]) for (const z of [2.136, 7.253]) tables.push([x, z]);
  for (const x of [4.78, 10.691]) for (const z of [0.316, 4.271, 8.039]) tables.push([x, z]);
  tables.forEach(([x, z], group) => { for (const s of sides) out.push({ kind: 'table', group, x, y: 0.614, z: z + s * 0.868 - 4.1, a: s > 0 ? PI : 0 }); });
  return out;
}

/** The plan of the lobby bar is turned by half a turn. */
function lounge_bar() {
  const out: SeatPlan[] = [], rx = 4.975, turned = (x: number, y: number, z: number, a: number): Local => ({ x: -x, y, z: -z, a: a + PI });
  for (let j = -6; j <= 6; j++) { const a = j * 0.389; out.push({ kind: 'stool', group: Math.floor((j + 6) / 2), ...turned(rx + 3.736 * Math.sin(a), 0.944, 0.47 - 3.736 * Math.cos(a), -a) }); }
  [[2.14, -7], [7.25, -7], [2.55, 7.58], [7.2, 7.58], [-4.33, -5.55], [-8.14, -5.55]].forEach(([x, z], i) => {
    for (const s of sides) for (const u of [-0.537, 0.537]) out.push({ kind: 'sofa', group: 10 + i, ...turned(x + u, 0.7025, z + s * (1.414 - 0.089), s > 0 ? PI : 0) });
  });
  return out;
}

function beachBar() {
  return Array.from({ length: 9 }, (_, i): SeatPlan => { const a = ((i - 4) * 5.32) / 8; return { kind: 'stool', group: i >> 1, x: 2.474 * Math.sin(a), y: 0.77, z: 2.474 * Math.cos(a), a: a + PI }; });
}

function west_pool() {
  const out: SeatPlan[] = [];
  for (let i = -3; i <= 3; i++) { const a = i * 0.306; out.push({ kind: 'stool', group: (i + 3) >> 1, x: 4 * Math.sin(a), y: 2.316, z: -6.11 + 2.55 * Math.cos(a), a: a + PI }); }
  sides.forEach((s, k) => {
    for (let i = 0; i < 4; i++) { const a = (i * PI) / 2 + 0.36; out.push({ kind: 'table', group: 10 + k, x: s * 7.38 + 1.102 * Math.sin(a), y: 2.011, z: -3.2 + 1.102 * Math.cos(a), a: a + PI }); }
    [[1.64, -1.99, 0], [4.32, -0.46, -PI / 4], [6.81, 2.03, -PI / 4]].forEach(([x, z, a], i) => {
      for (const u of [-0.5, 0.5]) out.push({ kind: 'sofa', group: 20 + k * 3 + i, x: s * (x + u * Math.cos(a) + 0.082 * Math.sin(a)), y: 2.025, z: z - u * Math.sin(a) + 0.082 * Math.cos(a), a: s * a });
    });
    // two loungers below each parasol; the head end points away from +u
    for (const u of s < 0 ? [-1.75, -4.57, -7.39] : [-1.25, -7.15]) for (const v of s < 0 ? [1.64, 4.25, 6.86] : [2.67, 5.62]) for (const o of [-0.52, 0.52]) {
      const w = v + o; out.push({ kind: 'lounger', group: 100 + k * 50 + Math.round(-u * 4) + Math.round(v), x: s * (13 + (u + w) * Math.SQRT1_2), y: 1.946, z: 11.43 + (u - w) * Math.SQRT1_2, a: (s * PI) / 4 });
    }
  });
  return out;
}

function daybreak() {
  const out: SeatPlan[] = [];
  [-3.45, -2.55, -1.65, 2.41, 3.31, 4.21].forEach((x, i) => out.push({ kind: 'stool', group: i >> 1, x, y: 1.127, z: -7.62, a: PI }));
  const sofas: [number, number, number][] = [[-3.35, -4.71, PI], [0.27, -4.71, PI]];
  for (const x of [6.73, 12.73]) for (const z of [-0.13, -5.28]) sofas.push([x, z, z < -1 ? 0 : PI]);
  for (const z of [-10.85, -14.3]) sofas.push([6.26, z, PI / 2], [13.43, z, -PI / 2]);
  sofas.forEach(([x, z, a], i) => { for (const u of [-0.5, 0.5]) out.push({ kind: 'sofa', group: 10 + i, x: x + u * Math.cos(a) + 0.1 * Math.sin(a), y: 0.727, z: z - u * Math.sin(a) + 0.1 * Math.cos(a), a }); });
  let g = 30;
  for (const x of [-13.71, -8.89]) for (const z of [-8.15, -3.29]) { for (const s of sides) for (const t of sides) out.push({ kind: 'table', group: g, x: x + s * 0.414, y: 0.787, z: z + t * 0.866, a: t > 0 ? PI : 0 }); g++; }
  for (const [x, z] of [[-8.03, 5.38], [-8.03, 13.29], [8.78, 4.536], [8.78, 9.064], [8.78, 13.56]]) { for (const t of sides) out.push({ kind: 'lounger', group: g, x: x - 0.1 * Math.sign(x), y: 0.748, z: z + t * 0.625, a: (-Math.sign(x) * PI) / 2 }); g++; }
  return out;
}

function sea_lantern() {
  return [...hallTables, ...deckTables].flatMap(([x, z, a], group) => sides.map((s): SeatPlan => ({ kind: 'table', group, x: x + Math.sin(a) * s * 1.023, y: 2.177, z: z + Math.cos(a) * s * 1.023 + hallZ, a: a + (s > 0 ? PI : 0) })));
}

function lobby() {
  const out: SeatPlan[] = [];
  [[6.24, 6.89, 0.4, 3], [6.48, 2.28, 0.28, 3], [6.86, -2.72, 0.14, 3], [6.51, -7.52, 0, 4], [0.8, -4.83, 0.84, 4], [-8.81, -4.49, 0.49, 4], [-8.82, -8.46, 0.3, 3]].forEach(([x, z, a, n], group) => {
    for (let i = 0; i < n; i++) { const t = a + (i * 2 * PI) / n; out.push({ kind: 'sofa', group, x: x - Math.sin(t) * 1.21, y: 0.583, z: z - Math.cos(t) * 1.21, a: t }); }
  });
  return out;
}

export const SEATS: Record<string, SeatPlan[]> = { main_hall: mainHall(), lobby_lounge: lounge_bar(), beach_bar: beachBar(), west_pool_bar: west_pool(), daybreak_bar: daybreak(), sea_lantern: sea_lantern(), lobby: lobby(), sunbed: [{ kind: 'lounger', group: 0, x: 0, y: 0.375, z: 0, a: 0 }] };

const ring = (a: number): Local => ({ x: -(4.975 + 2.2 * Math.sin(a)), y: 0.15, z: -(0.47 - 2.2 * Math.cos(a)), a: -a });
const bar = { role: 'bartender', name: t('调酒师', 'Bartender'), actions: ['mix', 'wipe', 'serve', 'mix'], menu: 'drink' } as const satisfies Partial<PostPlan>;
const chef = { role: 'chef', name: t('厨师', 'Chef'), actions: ['cook', 'cook', 'serve', 'cook'], menu: 'food' } as const satisfies Partial<PostPlan>;
export const POSTS: Record<string, PostPlan[]> = {
  // behind the buffet islands, where the wok and the carving board stand
  main_hall: [{ ...chef, actions: [...chef.actions], x: -4.03, y: 0.15, z: -10.86, a: 0 }, { ...chef, actions: ['serve', 'cook', 'serve'], x: 3.51, y: 0.15, z: -10.86, a: 0 }],
  lobby_lounge: [{ ...bar, actions: [...bar.actions], ...ring(0.33) }, { ...bar, actions: ['wipe', 'mix', 'serve'], female: true, extra: true, ...ring(-0.62) }],
  beach_bar: [{ ...bar, actions: [...bar.actions], x: 0, y: 0, z: 0.95, a: 0 }],
  west_pool_bar: [{ ...bar, actions: [...bar.actions], x: 0.55, y: 1.52, z: -5.26, a: 0 }],
  daybreak_bar: [{ ...bar, actions: [...bar.actions], x: -1.1, y: 0.3, z: -9.52, a: 0 }, { ...bar, actions: ['serve', 'wipe', 'mix'], female: true, extra: true, x: 2.6, y: 0.3, z: -9.52, a: 0 }],
  lobby: [{ role: 'staff', name: t('前台', 'Reception'), actions: ['stand', 'talk', 'stand'], female: true, x: 11.6, y: 0.15, z: -3.2, a: -PI / 2 }, { role: 'staff', name: t('前台', 'Reception'), actions: ['talk', 'stand', 'stand'], extra: true, x: 11.6, y: 0.15, z: 0.3, a: -PI / 2 }],
  souvenir_shop: [{ role: 'shopkeeper', name: t('店员', 'Shop assistant'), actions: ['stand', 'wipe', 'stand'], female: true, x: 1.82, y: 0.15, z: 0.76, a: 0 }],
};
/** Only this one of the three small shops is the souvenir shop with its Chinese shopkeeper. */
const ONLY: Record<string, string> = { souvenir_shop: 'shop' };

const turned = new THREE.Vector3();
/** A place in the world. Stretched buildings turn directions a little. */
export function toWorld(p: Local, m: THREE.Matrix4) {
  const position = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m); turned.set(Math.sin(p.a), 0, Math.cos(p.a)).transformDirection(m);
  return { position, angle: Math.atan2(turned.x, turned.z) };
}

/** Everything usable in the world. `problems` lists places that do not fit the model any more. */
export function collect(placed: Placed[], physics: CollisionWorld, heroes: { x: number; z: number }[]) {
  const seats: Seat[] = [], posts: Post[] = [], problems: string[] = [], probe = new THREE.Vector3();
  for (const p of placed) {
    const { asset, item, matrix } = p;
    // the player's own two houses, their terraces and the beach in front of them stay free
    if (p.prop && heroes.some((h) => Math.hypot(h.x - item.x, h.z - item.z) < 18)) continue;
    for (const s of SEATS[asset.name] ?? []) {
      const w = toWorld(s, matrix), y = physics.floor(w.position.x, w.position.z, w.position.y + 0.22);
      if (Math.abs(y - w.position.y) > 0.07) { if (!p.prop) problems.push(`${item.id}: ${s.kind} ${s.group} at ${s.x.toFixed(2)}, ${s.z.toFixed(2)}: surface ${(y - w.position.y).toFixed(3)} m off`); continue; }
      seats.push({ venue: item.id, kind: s.kind, group: `${item.id}:${s.group}`, ...w });
    }
    if (ONLY[asset.name] && ONLY[asset.name] !== item.id) continue;
    for (const { x, y, z, a, ...rest } of POSTS[asset.name] ?? []) {
      const w = toWorld({ x, y, z, a }, matrix), floor = physics.floor(w.position.x, w.position.z, w.position.y + 0.3), push = physics.push(probe.copy(w.position), 0.12, 1.75, 0.22, true);
      if (Math.abs(floor - w.position.y) > 0.08 || push > 0.02) { problems.push(`${item.id}: ${rest.name} at ${x}, ${z}: floor ${(floor - w.position.y).toFixed(3)} m off, inside something by ${push.toFixed(3)} m`); continue; }
      w.position.y = floor; posts.push({ venue: item.id, ...rest, ...w });
    }
  }
  return { seats, posts, problems };
}
