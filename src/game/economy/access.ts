import { Vector3 } from 'three/webgpu';
import type { DoorGroup, Room } from '../../world/rooms';
import type { Game } from '../game';
import { VILLA } from './items';

const here = new Vector3();
function exterior(g: DoorGroup) { return g.id === 'entry' || g.id === 'bed-fold' || g.id === 'bath-fold'; }
// All three outside doors of 309 lie across local Z. Allow departure even at the threshold.
function outside(game: Game, room: Room, g: DoorGroup, clearance = 0) {
  const z = room.local(game.ctx.walker.feet, here).z;
  const plane = g.leaves[0].closed;
  const distance = z - (plane.max.z + plane.min.z) / 2;
  return (g.id === 'entry' ? -distance : distance) > clearance;
}
/** Before the game has started: is the house locked up? Afterwards the room pass decides, see rooms/system.ts. Address: ?locked=0|1; the benchmark sees it open. */
export function startsLocked(id: string) {
  if (id !== VILLA || typeof location === 'undefined') return false;
  const q = new URLSearchParams(location.search);
  if (q.has('locked')) return q.get('locked') === '1';
  if (q.get('bench') === '1') return false;
  try { const save = JSON.parse(localStorage.getItem('items') ?? 'null'); return !(save?.version === 1 && save.villa); } catch { return true; }
}
/** May the player go into this house now? */
export function admitted(game: Game, room: Room) { return room.placed.item.id !== VILLA || !game.economy || !!game.economy.villa; }
export function locked(game: Game, room: Room, g: DoorGroup) {
  return room.placed.item.id === VILLA && game.economy && !game.economy.villa &&
    exterior(g) && g.goal < .5 && outside(game, room, g);
}
export function secureVilla(game: Game, room: Room) {
  if (room.placed.item.id !== VILLA || !game.economy || game.economy.villa) return;
  for (const g of room.doors) {
    if (g.goal && exterior(g) && outside(game, room, g, 1.2)) room.setDoor(g, false);
  }
}
