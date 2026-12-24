import * as THREE from 'three/webgpu';
import { Stage } from '../../demo/stage';
import type { Economy } from '../economy/logic';
import type { Game, GameSystem, Interaction, Mode } from '../game';
import { PRIORITY } from '../hands/rig';
import type { People } from '../people/system';
import { Combat } from './combat';
import { darken } from './dark';
import { findDoors, type Door } from './doors';
import { RaidHud } from './hud';
import { NAMES, named, rows, words } from './loot';
import { Outdoors } from './outdoors';
import { showResult, type Why } from './result';
import { FILL, Rooms } from './rooms';
import { SPOTS } from './spots';
import { breathe, chestId, createRaid, dealSpots, doorState, finish, goIn, goOut, has, kitOf, lotsOf, openChest, pick, pickTime, placeOf, planRoom, remaining, running, startPick, steady, stopPick, swap, type RaidState } from './state';
import { Calls } from './calls';
import { createGuards } from './guards';
import { createRaidSound } from './sound';
import { createWeapons } from './weapons';
import { createChest } from './weapons/chest';
import { RULES, type Chest, type Tool } from './types';
import { closed } from './zone';
import { quote, t, t as say } from '../../world/language';

/** Where a raid can begin: in the open part of the island, all of them more than 150 m from the reception desk, on every side of it. */
export const STARTS: readonly (readonly [number, number])[] = [[-66, 87], [-7, 52], [32.4, 74], [38, 112], [408, -79], [374, -54]];
/** The customers' side of the reception desk in the space of the lobby: x of its edge, and the length one can stand at (z). */
const DESK = { x: 10.1, y: 1.24, z: [-5.6, 2.4] } as const, HERE = 2.1;
/** Seconds of darkness between inside and outside. */
const BLINK = 0.28;
const SHOUTS = t(['站住！别跑！', '喂！谁在那儿？', '有人！快过来！', '那边的，站住！'], ['Stop! Don’t run!', 'Oi! Who’s there?', 'Intruder! Over here!', 'You there, stop!']);
const KEYS = [['W A S D', t('走动', 'Walk')], ['Shift', t('跑，会累', 'Run (tiring)')], ['E', t('撬门、开箱、进出', 'Pick, open, enter')], [t('1 2 滚轮', '1 2 Scroll'), t('拿出、收起随身的东西', 'Draw or put away')], [t('左键', 'Left click'), t('使用手里的东西', 'Use what you hold')], ['R', t('换弹', 'Reload')], ['V', t('举起手电', 'Raise torch')], ['B', t('身上的东西', 'What you carry')], ['X', t('游泳', 'Swim')]] as const;
/** Keys that keep their meaning; all others are switched off during a raid. */
const FREE = new Set(['Escape', 'KeyM', 'Minus', 'Equal', 'KeyV', 'KeyN', 'KeyX', 'KeyE', 'KeyC', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export function create(game: Game): GameSystem { return new Raid(game); }

/** The raid from the first dark screen to the page with the result. Outside of a raid update() is one comparison. Rules: docs/architecture.md. */
export class Raid implements GameSystem {
  state: RaidState | null = null; readonly doors: Door[]; /** Doors left out because nobody can stand before them: the second house of every double beach villa. */ readonly problems: string[];
  readonly guards; readonly weapons; readonly sound; readonly calls: Calls; readonly combat: Combat; readonly rooms: Rooms; readonly outdoors: Outdoors; readonly hud = new RaidHud();
  /** In force while a raid is going on. Its key() must not be one of this object, or it would be asked at other times too. */
  private mode: Mode = { quit: () => this.quit, held: t('行动还没有结束，先回到前台撤离', 'The heist isn’t over. Get back to reception first'), keys: KEYS, allows: (i) => this.own.has(i), key: (code, down) => this.pressed(code, down) };
  /** For tests: the seed and the starting place of the next raid. */
  next: { seed?: number; start?: number } = {};
  /** The door before the player, near enough to use. */
  near: Door | null = null;
  /** The list that asks what to swap is open for this chest. */ private asked: { chest: string; at: THREE.Vector3 } | null = null;
  /** The guards take him for one of them. */ disguised = false;
  private script: Generator<number | void> | null = null; private pause = 0; private dark = 0; private stage: Stage | null = null; private home = 'noon'; private own = new Set<Interaction>(); private desk: THREE.Matrix4 | null; private at = new THREE.Vector3(); private local = new THREE.Vector3(); private last = new THREE.Vector3(); private pulse = 0; private notice: string | null = null; private taught = new Set<string>(); private panting = 0; private bag: Game['messages']['bag']; private light: (() => void) | null = null; private noticed = 0; /** A chest outdoors is being opened: the one scene in which he can be caught. */ private kneels = false; private grabbed = false; private away = 0;

  constructor(private game: Game) {
    const { world } = game.ctx, found = findDoors(world.placed, world.physics); this.doors = found.doors; this.problems = found.problems;
    this.guards = createGuards(game); this.rooms = new Rooms(game, createChest); this.outdoors = new Outdoors(game, createChest); this.weapons = createWeapons(game); this.sound = createRaidSound(game); this.calls = new Calls(this.guards, this.sound); this.combat = new Combat(game, () => this.state, this.guards, this.weapons, this.hud, this.sound);
    this.guards.on.seen = (g) => { game.setHint('raid.lost', null); if (this.calls.seen(g.id)) this.shout(g.id); this.teach('chase', t('跑远，或者撬开一扇门躲进去', 'Run far, or force a door and hide inside'), 5); }; this.guards.on.lost = () => { this.calls.lost(); if (this.state && running(this.state)) { this.sound.play('lost'); if (this.state.phase !== 'inside') game.setHint('raid.lost', t('甩掉了', 'You lost them'), { priority: 65, seconds: 2.5 }); } }; this.guards.on.caught = () => this.caught();
    const lobby = world.placed.find((p) => p.item.id === 'lobby'); this.desk = lobby?.matrix ?? null; const self = this;
    this.add({ id: 'raid.desk', get position() { return self.counter(); }, radius: HERE, onFoot: true, prompt: () => (this.state ? (this.state.phase === 'play' ? t('撤离', 'Get away') : null) : this.script ? null : t('夺宝行动', 'The Heist')), act: () => { if (this.state) this.escape(); else this.ask(); } });
    this.add({ id: 'raid.door', get position() { return self.near?.lock ?? self.at.set(0, -99, 0); }, radius: 2.3, onFoot: true, prompt: () => { const d = this.near, s = this.state; if (!d || s?.phase !== 'play') return null; const now = doorState(s, d.id); return now === 'jammed' ? null : now === 'open' ? t('进屋', 'Go in') : t('撬门', 'Pick the lock'); }, act: () => this.useDoor() });
    this.add({ id: 'raid.leave', position: this.rooms.door, radius: 1.75, prompt: () => (this.state?.phase === 'inside' && !this.script ? t('出门', 'Go out') : null), act: () => { this.script = this.out(); } });
    for (const i of [0, 1]) this.add({ id: `raid.chest.${i}`, get position() { return self.rooms.chests[i]?.at ?? self.at.set(0, -99, 0); }, radius: 1.75, sight: true, prompt: () => { const c = this.rooms.chests[i]; return c && this.state?.phase === 'inside' ? this.offers(chestId(this.state.door!, c.spot)) : null; }, act: () => { const c = this.rooms.chests[i]; if (c) this.use(c.chest, c.at, chestId(this.state!.door!, c.spot)); } });
    this.add({ id: 'raid.ground', get position() { return self.box?.at ?? self.at.set(0, -99, 0); }, radius: 2, onFoot: true, prompt: () => (this.box && this.state?.phase === 'play' && this.faces(this.box.chest) ? this.offers(this.box.spot.id) : null), act: () => { const c = this.box; if (c) this.use(c.chest, c.at, c.spot.id, c.spot.value); } });
    addEventListener('wheel', (e) => { const s = this.state; if (s && !this.script && running(s) && s.phase !== 'picking' && !game.choosing && document.pointerLockElement && e.deltaY && performance.now() - this.turned > 120) { this.turned = performance.now(); this.combat.turnTo(e.deltaY > 0 ? 1 : -1); } }, { passive: true });
    game.raid = this; Object.assign((window as unknown as { island?: object }).island ?? {}, { raid: this }); if (game.economy?.interrupted) this.notice = t('上次的夺宝行动中途离开了，按失败算：找到的和带去的东西都没了。', 'You left in the middle of your last heist, so it counts as failed: what you found and what you took with you are gone.');
  }
  get active() { return !!this.state || !!this.script; }
  private add(i: Interaction) { this.own.add(i); this.game.interactions.add(i); }
  private get people() { return this.game.systems.find((s) => 'residents' in s) as People | undefined; }

  /** The point of the counter that is nearest to the player. */
  private counter() {
    if (!this.desk) return this.at.set(0, -99, 0); const { feet } = this.game.ctx.walker, m = this.desk; this.local.copy(feet).applyMatrix4(INVERSE.copy(m).invert()); return this.at.set(DESK.x, DESK.y, Math.max(DESK.z[0], Math.min(DESK.z[1], this.local.z))).applyMatrix4(m);
  }
  private shout(n: number) { this.game.say(quote(t('员工', 'Staff'), SHOUTS[(n + (this.state?.chests.length ?? 0) + this.shouts++) % SHOUTS.length]), 2.4); }
  private shouts = 0;
  private teach(key: string, text: string, seconds = 4.5) { if (this.taught.has(key)) return; this.taught.add(key); this.game.setHint(`raid.${key}`, text, { priority: 45, seconds }); }

  // ---------------------------------------------------------------- keys
  private pressed(code: string, down: boolean) {
    const s = this.state; if (code === 'Escape' || code === 'KeyM' || code === 'Minus' || code === 'Equal') return false; if (!s || this.script || !running(s)) return true;
    if (code === 'Mouse0') { if (s.phase === 'picking') return true; if (this.weapons.held) { if (down) this.combat.use(); return true; } return !this.game.hands.items?.holding; }
    if (code === 'Mouse2') { if (down && s.phase !== 'picking') this.combat.away(); return true; }
    if (code === 'Digit1' || code === 'Digit2') { if (down && s.phase !== 'picking') this.combat.choose(code === 'Digit1' ? 0 : 1); return true; }
    if (code === 'KeyR') { if (down && s.phase !== 'picking') this.combat.reload(); return true; }
    if (code === 'KeyB') { if (down) this.hud.list(this.hud.listing ? null : s); return true; }
    if (code === 'KeyV') { if (down && s.phase !== 'picking') this.combat.torch(); return true; }
    return !FREE.has(code);
  }

  // ---------------------------------------------------------------- beginning
  private ask() {
    this.game.choose(t('夺宝行动 · 失败会丢掉找到的和带去的', 'The Heist · fail and you lose what you carry and find'), [t('现在出发', 'Set off now')], (i) => { if (i === 0) this.begin(); });
  }
  /** Starts a raid, or says why not. `before` runs as soon as the screen is dark. */
  begin(before?: () => void): string | null {
    const { game } = this; if (this.state || this.script || game.mode) return t('行动已经开始了', 'The heist has already begun'); this.stage ??= new Stage(game);
    const no = before ? null : this.stage.busy(); if (no) { const text = no.replace(t(/再看短片|，再看短片/, /watching the film/), t('再出发', 'setting off')); game.setHint('raid.no', text, { priority: 80, seconds: 3 }); return text; }
    game.mode = this.mode; this.script = this.start(before); return null;
  }

  private *start(before?: () => void): Generator<number | void> {
    const { game, hud } = this, { world, walker, input } = game.ctx, seed = this.next.seed ?? Math.floor(Math.random() * 2 ** 31), n = this.next.start ?? Math.floor(Math.random() * STARTS.length); this.next = {}; const busy = game.busy; game.busy = true;
    hud.words(t('夺宝行动', 'The Heist'), t(['十分钟后天亮。找到箱子，带着东西回到前台。', '避开员工脚下的光。'], ['Day breaks in ten minutes. Find the chests and get back to reception with what you take.', 'Stay out of the light at the staff’s feet.'])); yield* this.fade(1, 0.5); before?.();
    // a buggy stays where the player has left it; everything else is given back at the end
    if (game.vehicle) { game.vehicle = null; const fleet = game.systems.find((s) => 'carts' in s); fleet?.update(1 / 60); }
    game.busy = false; this.stage!.enter(true, false); game.busy = true; for (const r of world.rooms.list) for (const g of r.doors) if (g.goal > 0) r.setDoor(g, false); game.hands.items?.drop(); this.people?.away(true); this.bag = game.messages.bag; for (const c of [...game.messages.cards]) game.messages.remove(c); game.messages.found = true; game.messages.bag = () => { if (this.state) hud.list(this.state); };
    this.home = world.timeName; if (this.home !== 'night') world.retime('night'); this.light = darken(world); yield;
    const economy = game.economy as Economy | undefined, [x, z] = STARTS[n % STARTS.length]; walker.place(new THREE.Vector3(x, 4, z), true); walker.eye.y = walker.feet.y + 1.65; const c = this.counter(); input.intent.yaw = Math.atan2(walker.feet.x - c.x, walker.feet.z - c.z); input.intent.pitch = 0; input.clear(); this.last.copy(walker.feet);
    const kit = kitOf(economy?.list() ?? []); this.state = createRaid(seed, kit); economy?.beginRaid(lotsOf(kit)); this.combat.reset(); this.weapons.reset(); this.guards.prepare(); this.outdoors.start(dealSpots(seed, SPOTS.filter((p) => !closed(p.x, p.z)), [x, z])); yield; this.guards.start(seed); this.guards.hidden(null); this.calls.reset();
    // everything that comes later is drawn once now
    for (const id of ['money', 'knife', 'pistol', 'rounds', 'pliers', 'raidtorch']) game.messages.picture?.(id);
    const back = this.rooms.warm(this.doors[0]); for (let i = 0; i < 3; i++) yield; back(); this.last.copy(walker.feet); const seen = this.outdoors.warm(); for (let i = 0; i < 150 && (i < 20 || !this.stage!.ready); i++) yield; seen();
    hud.words(null); this.rooms.light(FILL); this.taught.clear(); hud.show(true); hud.indoors(false); this.state.phase = 'play'; game.busy = busy; yield* this.fade(0, 0.7); this.noticed = 0; this.grabbed = this.kneels = false; game.guide('raid');
  }
  private *fade(to: number, seconds: number): Generator<number | void> { const from = this.dark; for (let t = 0; t < seconds;) { t += this.dt; this.dark = from + (to - from) * Math.min(1, t / seconds); this.hud.shade(this.dark); yield; } this.dark = to; this.hud.shade(to); }
  private dt = 0;

  // ---------------------------------------------------------------- doors, rooms, chests
  private useDoor() {
    const d = this.near, s = this.state; if (!d || !s) return; if (doorState(s, d.id) === 'open') { this.script = this.into(d); return; }
    this.combat.away(); this.game.hands.items.drop(); if (startPick(s, d.id)) { this.game.setHint('raid.stopped', null); this.last.copy(this.game.ctx.walker.feet); this.game.ctx.camera.getWorldDirection(this.facing); if (!has(s, 'pliers')) this.sound.play('pick', d.lock); /* the pliers are heard when they bite, see weapons */ }
  }
  private picking(s: RaidState, dt: number) {
    const { game } = this, { intent } = game.ctx.input, d = this.near, moves = intent.forward || intent.right || intent.up || game.ctx.walker.feet.distanceTo(this.last) > 0.25;
    if (moves || !d || d.id !== s.door) { this.stopPicking(s); game.setHint('raid.stopped', t('撬到一半，锁没坏', 'Stopped halfway. The lock is unharmed'), { priority: 66, seconds: 1.6 }); return; }
    const off = this.weapons.strayed(d.lock), done = pick(s, dt, off); if (!done) { const p = Math.min(1, s.picked / pickTime(s)), slips = off > 0 || game.ctx.camera.getWorldDirection(this.local).angleTo(this.facing) > RULES.pick.warn; this.weapons.picking(p, d.lock, has(s, 'pliers') ? 'pliers' : 'pick'); game.setHint('raid.pick', slips ? t('手要滑开了 · 看回门锁', 'Your hand is slipping · look back at the lock') : t('正在撬锁 · 别移开视线', 'Picking the lock · don’t look away'), { area: 'focus', progress: p, priority: 100 }); return; }
    this.weapons.picking(null); game.setHint('raid.pick', null); if (done === 'slipped') game.setHint('raid.stopped', t('手离开了锁', 'Your hand left the lock'), { priority: 66, seconds: 2.4 }); if (done === 'jammed' && s.streak >= RULES.pick.feel) game.setHint('raid.feel', t('手感越来越熟了', 'You’re getting the feel of it'), { priority: 50, seconds: 4 }); this.sound.play(done === 'open' ? 'unlock' : 'jam', d.lock); if (done === 'open') game.setHint('raid.lock', t('锁开了', 'Unlocked'), { priority: 50, seconds: 2.6 }); // a jammed one says so as long as one stands there
  }
  /** Where he looked when he set to work. */ private facing = new THREE.Vector3();
  private stopPicking(s: RaidState) { stopPick(s); this.sound.play('pick', undefined, 0); this.weapons.picking(null); this.game.setHint('raid.pick', null); }
  private *into(d: Door): Generator<number | void> {
    const { game } = this, s = this.state!; if (!goIn(s, d.id)) return; game.busy = true; this.guards.hidden(d.at); this.combat.away(); this.sound.play('door', d.at); game.setHint('raid.lock', null); yield* this.fade(1, BLINK);
    const plan = planRoom(s.seed, d.id, d.asset); this.rooms.enter(d, plan, (spot) => s.chests.includes(chestId(d.id, spot))); this.hud.indoors(true); yield; yield; game.busy = false; yield* this.fade(0, BLINK * 1.4);
    if (!plan.spots.length) game.setHint('raid.empty', t('屋里空空的', 'Nothing in this room'), { priority: 50, seconds: 2.5 });
  }
  private *out(): Generator<number | void> {
    const { game } = this, { walker, input } = game.ctx, s = this.state!, d = this.doors.find((o) => o.id === s.door)!; game.busy = true; this.combat.away(); this.sound.play('door'); yield* this.fade(1, BLINK);
    this.rooms.leave(); goOut(s); walker.place(this.at.copy(d.stand).setY(d.stand.y + 1.65), true); walker.eye.y = walker.feet.y + 1.65; input.intent.yaw = Math.atan2(-d.out.x, -d.out.z); input.intent.pitch = 0; this.hud.indoors(false); this.guards.hidden(null); yield; yield; game.busy = false; yield* this.fade(0, BLINK * 1.4);
  }
  /** What E does at a chest: opens it, or takes what is still in it. */
  private offers(id: string) { const s = this.state!, t = s.left[id]; return this.script || this.game.choosing ? null : t ? say(`拿${NAMES[t.id]}`, `Take the ${NAMES[t.id].toLowerCase()}`) : s.chests.includes(id) ? null : say('打开箱子', 'Open the chest'); }
  private use(chest: Chest, at: THREE.Vector3, id: string, value?: number) { if (this.state!.left[id]) this.swaps(id, at.clone()); else this.script = this.open(chest, at.clone(), id, value); }
  /** The chest outdoors that is close enough, and whether he stands on its open side. */
  private box: ReturnType<Outdoors['near']> = null;
  private faces(c: Chest) { const m = c.object.matrixWorld.elements, { feet } = this.game.ctx.walker; return (feet.x - m[12]) * m[8] + (feet.z - m[14]) * m[10] > 0.05; }
  private turned = 0;

  private got(id: Tool) {
    const s = this.state!, k = (placeOf(s, id) ?? 0) + 1; this.game.notify({ kind: 'item', id, count: 1 });
    this.teach(id, { knife: t(`${k}  拿刀，贴近员工后左键出刀`, `${k}  Draw the knife; get close and Left click to strike`), pistol: t(`${k}  拿枪，左键开枪，R 换弹`, `${k}  Draw the pistol; Left click fires, R reloads`), pliers: t('有了钳子，撬锁快得多，带着就行', 'Pliers make picking much faster. Just carry them'), raidtorch: t(`${k}  举起手电，员工会当你是同事`, `${k}  Raise the torch and the staff take you for one of theirs`) }[id], 5);
  }
  /** Something lies in a chest and the bag may be full: he takes it for something else, or leaves it there. He can walk away from the list. */
  private swaps(id: string, at: THREE.Vector3) {
    const { game } = this, s = this.state!, t = s.left[id], free = s.kit.places.indexOf(null); if (!t) return; const take = (i: 0 | 1) => { if (s.hand === i) this.combat.away(); if (swap(s, id, i)) this.got(t.id); };
    if (free >= 0) { take(free as 0 | 1); return; } this.asked = { chest: id, at };
    game.choose(say(`换上${named(t)}？`, `Swap for: ${named(t)}?`), s.kit.places.map((p) => say(`放下${named(p!)}`, `Drop: ${named(p!)}`)), (i) => { this.asked = null; if (i !== null && this.state === s && running(s)) { const old = s.kit.places[i]!; take(i as 0 | 1); game.setHint('raid.haul', say(`${NAMES[old.id]}留在箱子里了`, `${NAMES[old.id]} left in the chest`), { priority: 50, seconds: 3 }); } else game.setHint('raid.haul', say(`${NAMES[t.id]}还在箱子里`, `${NAMES[t.id]} still in the chest`), { priority: 50, seconds: 3 }); }, say('不拿', 'Leave it'));
  }
  private unask() { if (!this.asked) return; this.asked = null; this.game.dismiss(); }

  private low = 0;
  /** Both hands under the edge of the lid; what lies inside is the player's once it stands open. `value` for one outdoors: there he can be seen and caught meanwhile. */
  private *open(chest: Chest, front: THREE.Vector3, id: string, value?: number): Generator<number | void> {
    const { game } = this, { hands } = game, s = this.state!, o = chest.object, turn = new THREE.Quaternion(), hinge = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), q = new THREE.Quaternion(), MOST = 1.55; this.combat.away(); hands.items.drop(); game.busy = true; this.kneels = value !== undefined; this.sound.play('chest', front);
    o.updateWorldMatrix(true, false); o.getWorldQuaternion(turn); hinge.set(0, 0.32, -0.205).applyMatrix4(o.matrixWorld);
    // a step to its front and down on one knee
    const { walker, input } = game.ctx, { intent } = input, from = walker.feet.clone(), to = new THREE.Vector3(0, 0, 0.74).applyMatrix4(o.matrixWorld).setY(value === undefined ? walker.feet.y : game.ctx.world.physics.floor(front.x, front.z, walker.feet.y + 0.5)), yaw = intent.yaw, pitch = intent.pitch, aim = Math.atan2(to.x - hinge.x, to.z - hinge.z), way = Math.atan2(Math.sin(aim - yaw), Math.cos(aim - yaw));
    for (let t = 0; t < 1;) { t = Math.min(1, t + this.dt / 0.42); const k = t * t * (3 - 2 * t); walker.feet.lerpVectors(from, to, k); walker.eye.x = walker.feet.x; walker.eye.z = walker.feet.z; intent.yaw = yaw + way * k; intent.pitch = pitch + (-0.62 - pitch) * k; this.low = KNEEL * k; walker.eye.y = walker.feet.y + 1.65 - this.low; yield; }
    const edge = (side: number, a: number) => { q.copy(turn).multiply(TURN.setFromAxisAngle(X, -a)); return { at: new THREE.Vector3(side * 0.17, 0.012, 0.416).applyQuaternion(q).add(hinge), out: new THREE.Vector3(0, 0, 1).applyQuaternion(q), up: new THREE.Vector3(0, 1, 0).applyQuaternion(q) }; };
    const free = hands.acts && hands.available(1, PRIORITY.act) && hands.available(-1, PRIORITY.act); let at = 0; if (free) hands.acts.lift(edge, MOST, (a) => { at = a / MOST; chest.open = Math.max(chest.open, at); });
    for (let t = 0; t < 2.2 && at < 0.995; ) { t += this.dt; if (!free) { at = Math.min(1, t / 0.9); chest.open = at; } walker.eye.y = walker.feet.y + 1.65 - this.low; yield; } chest.open = 1; this.outdoors.opened(id); const find = openChest(s, id, value), left = s.left[id]; if (!find) { game.busy = this.kneels = false; this.low = 0; return; }
    if (find.thing && !left) this.got(find.thing.id); if (find.rounds) game.notify({ kind: 'item', id: 'rounds', count: find.rounds }); if (find.coins) game.notify({ kind: 'money', amount: find.coins }); game.setHint('raid.haul', t(`找到${words(find, !left)}`, `Found: ${words(find, !left)}`), { priority: 50, seconds: 3.2 });
    for (let t = 0; t < 1;) { walker.eye.y = walker.feet.y + 1.65 - this.low; if (t || !hands.acts?.busy(1)) { t = Math.min(1, t + this.dt / 0.4); this.low = KNEEL * (1 - t * t * (3 - 2 * t)); if (t > 0.45) chest.empty = true; } yield; } game.busy = this.kneels = false; this.low = 0; if (left) this.swaps(id, front);
  }

  // ---------------------------------------------------------------- the end
  private caught() {
    const s = this.state; if (!s || !running(s) || s.phase === 'inside') return; if (this.script) { if (!this.kneels) { this.grabbed = true; return; } this.rise(); } // in the middle of another scene it waits, as the guards will not try again
    this.clear(s); s.phase = 'cuffed'; this.sound.play('cuffs'); this.script = this.led();
  }
  private *led(): Generator<number | void> { const { game } = this; game.busy = true; let shut = false; this.weapons.cuffed(() => { shut = true; }); for (let t = 0; t < 2.5 && !shut; t += this.dt) yield; yield 0.35; yield* this.end(false, 'caught'); }
  /** From the pause menu: given up, which counts as caught. Null while there is nothing to give up, or no longer. */
  private get quit() { const s = this.state; return s && running(s) ? () => this.fail('quit') : null; }
  private fail(why: Why) { const s = this.state!; if (this.script) this.rise(); this.clear(s); this.script = this.end(false, why); }
  /** Drops whatever he was at. */
  private clear(s: RaidState) { if (s.phase === 'picking') this.stopPicking(s); this.combat.away(); this.hud.list(null); this.unask(); this.disguised = this.guards.disguised = false; }
  /** Breaks off the scene before a chest. */
  private rise() { this.script = null; this.pause = 0; this.low = 0; this.kneels = false; for (const i of [1, -1] as const) this.game.hands.acts?.stop(i); }
  private escape() { const s = this.state; if (!s || s.phase !== 'play' || this.script) return; this.unask(); this.script = this.end(true, 'out'); }

  private *end(won: boolean, why: Why): Generator<number | void> {
    const { game, hud } = this, { world, walker, input } = game.ctx, s = this.state!; game.busy = true; this.low = 0; this.grabbed = this.kneels = false; const list = rows(s); if (!finish(s, won)) { game.busy = false; return; }
    // the whole result in one entry of the save, before anything else can go wrong
    const stored = game.economy?.endRaid(won ? lotsOf(s.kit) : null, s.found.coins) ?? []; this.sound.play(won ? 'escaped' : 'failed'); this.sound.tension(0); hud.show(false); yield* this.fade(1, 0.8);
    this.rooms.leave(); this.rooms.light(0); this.outdoors.stop(); this.light?.(); this.light = null; this.guards.stop(); this.weapons.reset(); this.combat.reset(); game.breath = 1; for (const c of [...game.messages.cards]) game.messages.remove(c); game.messages.found = false; game.messages.bag = this.bag; game.messages.dialogue.length = 0; for (const k of ['pick', 'lock', 'lost', 'jam', 'haul', 'arms', 'stopped', 'empty', 'chase', 'knife', 'pistol', 'pliers', 'raidtorch', 'back', 'screen', 'feel']) game.setHint(`raid.${k}`, null);
    game.busy = false; this.people?.away(false); this.stage!.leave(); if (world.timeName !== this.home) world.retime(this.home); game.vehicle = null;
    if (this.desk) { const p = this.at.set(8.35, 2.4, -1.6).applyMatrix4(this.desk), look = this.local.set(DESK.x, 1.2, -1.6).applyMatrix4(this.desk); walker.place(p, true); walker.eye.y = walker.feet.y + 1.65; input.intent.yaw = Math.atan2(walker.feet.x - look.x, walker.feet.z - look.z); input.intent.pitch = -0.06; } input.clear();
    let read = false; showResult(game, { state: s, list, won, why, stored, wallet: game.economy?.wallet ?? 0 }, () => { read = true; }); while (!read) yield; this.state = null; game.mode = null; for (let i = 0; i < 120 && (i < 6 || !this.stage!.ready); i++) yield; yield* this.fade(0, 0.7); hud.remove();
  }

  // ---------------------------------------------------------------- every frame
  update(dt: number) {
    if (!this.state && !this.script) { if (this.notice && !document.body.classList.contains('menu')) { this.game.say(this.notice, 7); this.notice = null; } return; }
    this.dt = dt; const s = this.state;
    if (s && running(s)) this.play(s, dt); if (this.state) this.weapons.update(dt); // to the very end: the cuffs stay on while the screen darkens
    if (this.script && (this.pause -= dt) <= 0) { this.pause = 0; const now = this.script; let r; try { r = now.next(); } catch (e) { this.rescue(e); return; } if (r.done) { if (this.script === now) this.script = null; } else if (typeof r.value === 'number') this.pause = r.value; }
  }
  /** Something has gone wrong in the middle of a scene: the player must never stay behind a dark screen or unable to move. */
  private rescue(e: unknown) {
    console.error('raid:', e); this.script = null; this.pause = 0; this.low = 0; this.kneels = false; this.dark = 0; this.hud.shade(0); this.game.busy = false; const s = this.state;
    if (s && running(s)) return; // goes on where he is
    this.rooms.leave(); this.rooms.light(0); this.outdoors.stop(); this.light?.(); this.light = null; this.guards.stop(); this.weapons.reset(); this.combat.reset(); this.game.economy?.endRaid(s?.phase === 'enter' ? lotsOf(s.kit) : null); /* one that never began costs nothing */ this.game.breath = 1; this.game.messages.found = false; this.people?.away(false); this.state = null; this.game.mode = null; this.hud.show(false); this.hud.remove();
  }
  late(dt: number) { if (this.state) this.weapons.late(dt); }

  /** The time runs out. True: that was the end. */
  private watch(s: RaidState) {
    const left = remaining(s), { notices } = RULES; this.hud.time(left);
    if (this.noticed < notices.length && left <= notices[this.noticed]) { const m = notices[this.noticed++] / 60; this.game.say(m > 1 ? t(`天快亮了，还有${'零一二三四五'[m]}分钟。`, `Nearly daybreak: ${['no', 'one', 'two', 'three', 'four', 'five'][m]} minutes left.`) : t('只剩一分钟，天就要亮了。', 'One minute left before daybreak.'), 4); }
    if (left > 0 || (this.script && !this.kneels)) return false; this.fail('late'); return true;
  }
  /** Chests on the ground, the screen on the bridge, the list that is open. */
  private surroundings(s: RaidState, dt: number) {
    const { game, outdoors } = this, { eye, feet } = game.ctx.walker; if (this.asked && (this.guards.chasing || this.asked.at.distanceTo(eye) > 2.6)) this.unask(); if (s.phase === 'inside') { this.box = null; return; }
    outdoors.update(eye); this.box = outdoors.near(eye); game.setHint('raid.back', this.box && !this.script && s.phase === 'play' && !s.chests.includes(this.box.spot.id) && !this.faces(this.box.chest) ? t('箱子要从正面打开', 'Open the chest from the front') : null, { priority: 40 });
    if ((this.away -= dt) < 0) { this.away = 0.25; game.setHint('raid.screen', outdoors.screen(feet) < 4 ? t('通往水屋的桥已封闭', 'The bridge to the water villas is closed') : null, { area: 'warning', priority: 40 }); }
  }

  private play(s: RaidState, dt: number) {
    const { game, hud } = this, { walker, input } = game.ctx, { feet } = walker; s.time += dt; this.disguised = this.guards.disguised = s.phase === 'play' && this.combat.lit && !this.guards.chasing && walker.mode !== 'swim' && !this.kneels; this.guards.update(dt); if (this.grabbed && !this.script) { this.grabbed = false; this.caught(); } if (!running(s)) return; if (this.watch(s)) return; if (s.phase !== 'inside') this.calls.update(dt, feet.x, feet.z); const chased = this.guards.chasing;
    if (s.phase !== 'inside') { let best = Infinity; this.near = null; const { yaw } = input.intent; for (const d of this.doors) { const l = Math.hypot(d.stand.x - feet.x, d.stand.z - feet.z); if (l > 2.2 || Math.abs(d.stand.y - feet.y) > 1 || (s.phase === 'picking' && d.id !== s.door)) continue; const x = d.lock.x - feet.x, z = d.lock.z - feet.z, v = l - (1.6 * (-Math.sin(yaw) * x - Math.cos(yaw) * z)) / Math.hypot(x, z); /* of two doors in a corner the one he looks at */ if (v < best) { best = v; this.near = d; } } } else this.near = null; this.surroundings(s, dt);
    game.setHint('raid.jam', this.near && s.phase === 'play' && doorState(s, this.near.id) === 'jammed' ? t('锁已卡死，打不开', 'The lock has jammed') : null, { priority: 55 }); if (s.phase === 'picking') this.picking(s, dt);
    // running tires, whatever makes him slower
    const fast = input.intent.fast && !game.busy && (input.intent.forward !== 0 || input.intent.right !== 0), speed = Math.hypot(feet.x - this.last.x, feet.z - this.last.z) / Math.max(dt, 1e-3); game.breath = breathe(s, dt, fast && walker.mode !== 'swim' && speed > 2.7, fast && walker.mode !== 'swim'); if (s.phase !== 'picking') this.last.copy(feet);
    if (s.tired && (this.panting -= dt) <= 0) { this.panting = 1.6; this.sound.play('breath'); } if (!s.tired) this.panting = 0;
    steady(s, dt, walker.mode === 'air' ? 5.5 : speed); if (this.weapons.held === 'pistol') hud.spread((Math.tan(s.stray) * innerHeight) / 2 / Math.tan((game.ctx.camera.getEffectiveFOV() * Math.PI) / 360));
    this.combat.update(dt); hud.state(s, this.disguised); hud.hunted(chased > 0); this.pulse += ((chased ? 1 : 0) - this.pulse) * (1 - Math.exp(-dt * 1.6)); this.sound.tension(this.pulse < 0.01 ? 0 : this.pulse);
    if (s.phase !== 'inside') { const c = this.counter(); hud.point(input.intent.yaw, c.x - feet.x, c.z - feet.z); }
  }
}
/** How far the eyes come down before a chest. */
const KNEEL = 0.6;
const INVERSE = new THREE.Matrix4(), TURN = new THREE.Quaternion();
