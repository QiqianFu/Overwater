import type { Lot } from '../economy/items';
import { RULES, type Tool } from './types';

// The whole state of a raid as plain data, and the rules that change it. Nothing here knows the engine: tests/raid.test.mjs runs it in Node.

export type Phase = 'enter' | 'play' | 'picking' | 'inside' | 'cuffed' | 'failed' | 'escaped';
export type DoorState = 'untouched' | 'open' | 'jammed';
/** A thing in the bag. `left`: uses of a knife, rounds in the magazine of a pistol, seconds of light in a torch; 1 for the pliers, which never wear out. */
export interface Thing { id: Tool; left: number }
/** Two places, and loose rounds, which take none. */
export interface Kit { places: [Thing | null, Thing | null]; rounds: number }
/** What lies in a chest. */
export interface Find { coins: number; rounds: number; thing: Thing | null }
export interface RaidState {
  seed: number; phase: Phase;
  /** Seconds since the start. */
  time: number;
  /** Only doors that were tried are listed. */
  doors: Record<string, DoorState>;
  /** Ids of the chests that have been opened: door id and number, or the id of a place outdoors. */
  chests: string[];
  /** Things that he left in a chest, or put there for something better. */
  left: Record<string, Thing>;
  /** The door at which the player kneels or behind which he is. */
  door: string | null;
  /** Seconds at the lock, and with the eyes too far from it. */
  picked: number; strayed: number;
  /** Locks in a row that did not open. */
  streak: number;
  /** 1 = rested, 0 = out of breath. `tired` holds until a part of it is back. */
  breath: number; tired: boolean;
  /** Seconds until the next shot, and whether a new magazine is on its way. */
  wait: number; reloading: boolean;
  kit: Kit; /** The place whose thing is in the hand. */ hand: 0 | 1 | null; found: { coins: number };
  downs: number;
  /** Shots fired, and how far one may stray now, in radians. */
  shots: number; stray: number;
}
export type RoomKind = 'beach' | 'suite' | 'water';
export interface RoomPlan { kind: RoomKind; mirrored: boolean; /** Which of the places for chests of this kind of room are taken. */ spots: number[] }

/** A thing as good as new. A pistol that is found has only what lies in its magazine. */
export const thing = (id: Tool, left: number = id === 'knife' ? RULES.knife.uses : id === 'raidtorch' ? RULES.torch : id === 'pliers' ? 1 : 0): Thing => ({ id, left });
export const emptyKit = (): Kit => ({ places: [null, null], rounds: 0 });
export const copyKit = (k: Kit): Kit => ({ places: k.places.map((t) => t && { ...t }) as Kit['places'], rounds: k.rounds });

/** A number in 0..1 that depends on nothing but the seed and the words: the same raid deals the same cards in any order of play. */
export function chance(seed: number, ...words: (string | number)[]) {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (const c of words.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function createRaid(seed: number, kit: Kit = emptyKit()): RaidState {
  return { seed, phase: 'enter', time: 0, doors: {}, chests: [], left: {}, door: null, picked: 0, strayed: 0, streak: 0, breath: 1, tired: false, wait: 0, reloading: false, kit: copyKit(kit), hand: null, found: { coins: 0 }, downs: 0, shots: 0, stray: RULES.pistol.stray.still };
}
export const doorState = (s: RaidState, id: string): DoorState => s.doors[id] ?? 'untouched';
/** Is the raid going on, in or out of doors? */
export const running = (s: RaidState) => s.phase === 'play' || s.phase === 'picking' || s.phase === 'inside';
/** Seconds until day breaks. */
export const remaining = (s: RaidState) => Math.max(0, RULES.limit - s.time);

// ---------------------------------------------------------------- the bag
export const placeOf = (s: RaidState, id: Tool): 0 | 1 | null => (s.kit.places[0]?.id === id ? 0 : s.kit.places[1]?.id === id ? 1 : null);
export const has = (s: RaidState, id: Tool) => placeOf(s, id) !== null;
/** The thing in the hand; with `id` only when it is that. */
export const inHand = (s: RaidState, id?: Tool) => { const t = s.hand === null ? null : s.kit.places[s.hand]; return t && (!id || t.id === id) ? t : null; };
/** Puts a thing into the first free place. False: both are taken. */
export function stow(s: RaidState, t: Thing) { const i = s.kit.places.indexOf(null); if (i < 0) return false; s.kit.places[i] = t; return true; }
/** Takes what was left in a chest, for the thing in a place, which stays there instead. Rounds in a pistol go with it. */
export function swap(s: RaidState, chest: string, place: 0 | 1) {
  const t = s.left[chest], old = s.kit.places[place]; if (!t || !running(s)) return false; if (s.hand === place) { s.hand = null; s.reloading = false; }
  s.kit.places[place] = t; if (old) s.left[chest] = old; else delete s.left[chest]; return true;
}
/** The torch burns. True at the moment when it goes out. */
export function burn(s: RaidState, dt: number) { const t = inHand(s, 'raidtorch'); if (!t || t.left <= 0) return false; t.left = Math.max(0, t.left - dt); return t.left === 0; }

// ---------------------------------------------------------------- doors
export function startPick(s: RaidState, id: string) {
  if (s.phase !== 'play' || doorState(s, id) !== 'untouched') return false;
  s.phase = 'picking'; s.door = id; s.picked = s.strayed = 0; return true;
}
/** Moving away, or a hand on the shoulder. The lock stays as it was; the time is lost. */
export function stopPick(s: RaidState) { if (s.phase !== 'picking') return false; s.phase = 'play'; s.door = null; s.picked = 0; return true; }
/** `streak`: locks in a row before this one that did not open. */
export const opens = (seed: number, id: string, streak = 0) => chance(seed, 'lock', id) < RULES.pick.chances[Math.min(streak, RULES.pick.chances.length - 1)];
export const pickTime = (s: RaidState) => (has(s, 'pliers') ? RULES.pliers.seconds : RULES.pick.seconds);
/** Returns what the lock did when its time is over. `strayed`: how far the eyes are off it. Hands that slip off jam it; that does not raise the chance, or one would spoil bad doors on purpose. */
export function pick(s: RaidState, dt: number, strayed = 0): 'open' | 'jammed' | 'slipped' | null {
  if (s.phase !== 'picking' || !s.door) return null; const id = s.door;
  s.strayed = strayed >= 1 ? s.strayed + dt : 0; const slipped = s.strayed >= RULES.pick.lost; s.picked += dt; if (!slipped && s.picked < pickTime(s)) return null;
  const open = !slipped && opens(s.seed, id, s.streak); s.doors[id] = open ? 'open' : 'jammed'; if (!slipped) s.streak = open ? 0 : s.streak + 1; s.phase = 'play'; s.door = null; s.picked = s.strayed = 0; return open ? 'open' : slipped ? 'slipped' : 'jammed';
}
export function goIn(s: RaidState, id: string) { if (s.phase !== 'play' || doorState(s, id) !== 'open') return false; s.phase = 'inside'; s.door = id; return true; }
export function goOut(s: RaidState) { if (s.phase !== 'inside') return null; const id = s.door; s.phase = 'play'; s.door = null; return id; }

// ---------------------------------------------------------------- rooms and chests
const KINDS: [RegExp, RoomKind[]][] = [[/^(water|lagoon)_villa|^sunset/, ['water', 'water', 'suite']], [/^beach_villa/, ['beach', 'beach', 'suite']], [/./, ['suite', 'beach']]];
/** Shares of the rooms with no chest, one and two. */
export const CHESTS = [0.1, 0.5, 0.4] as const;
export function planRoom(seed: number, id: string, asset: string, places = 3): RoomPlan {
  const list = KINDS.find(([r]) => r.test(asset))![1], kind = list[Math.floor(chance(seed, 'room', id) * list.length)], r = chance(seed, 'chests', id), n = r < CHESTS[0] ? 0 : r < CHESTS[0] + CHESTS[1] ? 1 : 2;
  const first = Math.floor(chance(seed, 'spot', id) * places), second = (first + 1 + Math.floor(chance(seed, 'spot 2', id) * (places - 1))) % places;
  return { kind, mirrored: chance(seed, 'mirror', id) < 0.5, spots: [first, second].slice(0, n) };
}
export const chestId = (door: string, spot: number) => `${door}#${spot}`;

export interface Spot { id: string; x: number; y: number; z: number; yaw: number; tilt?: number; /** 0..1: nearer to the main buildings. */ value: number; near: string }
/** Places outdoors that hold a chest in this raid: 14 to 18, far from the start and from each other, so that they lie all over the island. */
export function dealSpots(seed: number, all: readonly Spot[], start: readonly [number, number], away = 45): Spot[] {
  const n = 14 + Math.floor(chance(seed, 'spots') * 5), list = all.filter((p) => Math.hypot(p.x - start[0], p.z - start[1]) > away).map((p) => ({ p, r: chance(seed, 'place', p.id) })).sort((a, b) => a.r - b.r), out: Spot[] = [];
  for (let gap = 34; gap >= 8 && out.length < n; gap -= 5) for (const { p } of list) if (out.length < n && out.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > gap)) out.push(p);
  return out;
}

/**
 * What lies in a chest. About every third lock opens: a good raid of ten minutes has some 8 locks with 3 chests behind them
 * and 7 chests from outdoors, an average one that ends well half of that. In rooms 45 to 95, one chest in twelve 180 to 260; outdoors `value` (0..1) decides, 9 to about 110. Prices of the shop for comparison: rods
 * 240 and 560, backpack 300; ten minutes of fishing bring about 270. Nobody finds a second pistol, but the rounds that were in
 * it, and no second pliers. Rounds are scarce: 1 to 3, also in a pistol that is found. tests/raid.test.mjs prints what whole raids bring.
 */
export function contents(seed: number, chest: string, owned: readonly Tool[] = [], value?: number): Find {
  const c = (word: string) => chance(seed, word, chest), out = value !== undefined, f: Find = { coins: 0, rounds: 0, thing: null };
  f.coins = out ? Math.round((12 + 76 * value) * (0.75 + c('coins') * 0.5)) : c('rich') < 0.08 ? 180 + Math.floor(c('coins') * 81) : 45 + Math.floor(c('coins') * 51);
  const few = 1 + Math.floor(c('rounds') * 3); let r = c('arms') / (out ? 0.52 : 1); // outdoors half as much as in the rooms
  if ((r -= 0.12) < 0) f.thing = thing('knife'); else if ((r -= 0.08) < 0) { if (owned.includes('pistol')) f.rounds = few; else f.thing = thing('pistol', few); }
  else if ((r -= 0.1) < 0) { if (!owned.includes('pliers')) f.thing = thing('pliers'); } else if ((r -= 0.1) < 0) f.thing = thing('raidtorch'); else if ((r -= 0.14) < 0) f.rounds = few;
  return f;
}
/**
 * Opens a chest, in the room in which the player is or outdoors with its `value`; null when it has been opened already. Money
 * and rounds are his at once, the thing if a place is free; otherwise it stays in the chest (`left`) until he swaps for it.
 */
export function openChest(s: RaidState, chest: string, value?: number): Find | null {
  if (s.phase !== (value === undefined ? 'inside' : 'play') || s.chests.includes(chest)) return null; s.chests.push(chest);
  const f = contents(s.seed, chest, s.kit.places.flatMap((t) => (t ? [t.id] : [])), value); s.found.coins += f.coins; s.kit.rounds += f.rounds;
  if (f.thing && !stow(s, { ...f.thing })) s.left[chest] = { ...f.thing }; return f;
}

// ---------------------------------------------------------------- breath
/** `running`: he really runs. `wants`: the key is held; who jogs on out of breath does not get it back. Returns the share of his running pace that he manages. */
export function breathe(s: RaidState, dt: number, runs: boolean, wants: boolean, pace = 5.5) {
  if (runs && !s.tired) { s.breath = Math.max(0, s.breath - dt / RULES.breath.run); if (s.breath === 0) s.tired = true; }
  else if (!runs) { s.breath = Math.min(1, s.breath + dt / RULES.breath.rest); if (s.tired && s.breath >= RULES.breath.again) s.tired = false; }
  return s.tired && wants ? RULES.tired / pace : 1;
}

// ---------------------------------------------------------------- weapons
/** Pulls the trigger: a shot, a click because the magazine is empty, or nothing yet. */
export function fire(s: RaidState): 'shot' | 'empty' | null {
  const gun = inHand(s, 'pistol'); if (!gun || s.wait > 0 || s.reloading || !running(s)) return null;
  s.wait = RULES.pistol.every; if (gun.left <= 0) return 'empty'; gun.left--; s.shots++; return 'shot';
}
/** The circle within which a shot may go widens at once with the pace (metres per second) and closes again within half a second. The crosshair shows exactly this. */
export function steady(s: RaidState, dt: number, speed: number) {
  const { still, walk, run } = RULES.pistol.stray, goal = speed < 0.3 ? still : speed < 2.6 ? still + (walk - still) * Math.min(1, speed / 2.2) : walk + (run - walk) * Math.min(1, (speed - 2.6) / 2.4); s.stray += (goal - s.stray) * (1 - Math.exp(-dt * (goal > s.stray ? 14 : 7)));
}
/** Where the shot that was just fired goes, beside the aim: radians to the right and up, evenly spread over the circle. */
export function astray(s: RaidState): [number, number] { const r = s.stray * Math.sqrt(chance(s.seed, 'stray', s.shots)), a = chance(s.seed, 'way', s.shots) * 2 * Math.PI; return [r * Math.cos(a), r * Math.sin(a)]; }
/** How many rounds a new magazine would take now; 0: nothing to do. */
export const lacks = (s: RaidState) => { const gun = inHand(s, 'pistol'); return gun && !s.reloading ? Math.min(RULES.pistol.magazine - gun.left, s.kit.rounds) : 0; };
export function startReload(s: RaidState) { const n = lacks(s); if (n) s.reloading = true; return n; }
/** `done` false: the hands had to do something else, the rounds stay in the pocket. */
export function endReload(s: RaidState, done: boolean) { if (!s.reloading) return; s.reloading = false; const n = lacks(s), gun = inHand(s, 'pistol'); if (done && gun) { gun.left += n; s.kit.rounds -= n; } }
/** The blade in the hand has met somebody. Returns true when this was the last time for it: its place is free then. */
export function wear(s: RaidState) { const k = inHand(s, 'knife'); if (!k || --k.left > 0) return false; s.kit.places[s.hand!] = null; s.hand = null; return true; }
/** Counts a hit in shots to the body; true: he goes down. */
export function wound(hurt: number, by: 'head' | 'body' | 'knife'): { hurt: number; down: boolean } {
  const { body, head } = RULES.pistol, h = hurt + (by === 'body' ? 1 : by === 'head' ? body / head : body); return { hurt: h, down: h >= body };
}

// ---------------------------------------------------------------- the end
export function finish(s: RaidState, won: boolean) { if (s.phase === 'failed' || s.phase === 'escaped') return false; s.phase = won ? 'escaped' : 'failed'; s.door = null; s.reloading = false; s.hand = null; return true; }

const TOOLS: ReadonlySet<string> = new Set<Tool>(['knife', 'pistol', 'pliers', 'raidtorch']);
/** From the backpack: the first two tools and all rounds. Somebody with no tool at all gets a torch at the desk. */
export function kitOf(lots: readonly Lot[]): Kit {
  const k = emptyKit(); let n = 0;
  for (const { id, count, left } of lots) if (id === 'rounds') k.rounds += count; else if (TOOLS.has(id)) for (let i = 0; i < count && n < 2; i++) k.places[n++] = thing(id as Tool, id === 'raidtorch' ? undefined : left);
  if (!n) k.places[0] = thing('raidtorch'); return k;
}
/** Rows of the save. Torches are charged at the desk, so only knives and pistols keep a number. */
export function lotsOf(k: Kit): Lot[] {
  return [...k.places.flatMap((t): Lot[] => (t ? [t.id === 'knife' || t.id === 'pistol' ? { id: t.id, count: 1, left: t.left } : { id: t.id, count: 1 }] : [])), ...(k.rounds ? [{ id: 'rounds', count: k.rounds }] : [])];
}
