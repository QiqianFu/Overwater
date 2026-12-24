import * as THREE from 'three/webgpu';
import { Kit } from '../../assets/kit';
import type { Game, GameSystem } from '../game';
import { counter } from '../leisure/bars';
import type { Place, Seats } from '../leisure/seats';
import type { Rest } from '../leisure/rest';
import type { Resident } from '../people/system';
import { Cast } from './cast';
import { Football } from './football';
import { NOTES } from './clues';
import type { Plot } from './plot';
import { Reader } from './reader';
import { Ride } from './ride';
import { Talk, type Extra, type Host } from './talk';
import { lines, ui } from './text';
import { things } from './things';
import type { Hour, Line, Root, ThingData } from './types';
import { StoryWorld } from './world';
import { t } from '../../world/language';

type Leisure = GameSystem & { seats?: Seats; rest?: Rest; sit(s: Place): void };
const wait = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000)), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Metres from the lamp at which the four thoughts of the night swim come. */
const SWUM = [54, 40, 30, 21];

/** The detective story: docs/story.md is the script, zh.json its texts and conditions, plot.ts the rules, and this file joins them to the island. */
export function create(game: Game): GameSystem {
  if (!game.systems.some((s) => 'residents' in s)) return { update() {} }; // an island without people (?life=0) has no story
  return new Tale(game);
}

export class Tale implements GameSystem, Host {
  readonly plot: Plot; readonly world: StoryWorld; readonly cast: Cast; readonly ride: Ride; readonly reader: Reader; readonly talk: Talk;
  private hour: Hour; private awake = false; private version = -1; private retry = 0; private dark = false; private greeted = false; private swum = 0; private led = false; private cup: THREE.Mesh | null = null; private benched = false; private quiet = 0;
  private glance: { to: THREE.Vector3; left: number } | null = null; private voice: { who: string; left: number } | null = null;

  constructor(private game: Game) {
    const { world } = game.ctx; this.plot = game.story.plot; this.hour = world.timeName as Hour;
    this.world = new StoryWorld(game); this.cast = new Cast(game, this.plot, this.world); this.ride = new Ride(game, this.cast, this.world); this.reader = new Reader(game); this.football = new Football(game, this.cast.people.crowd); this.talk = new Talk(game, this.plot, this.reader, this);
    this.cast.people.meet = (r) => this.meet(r); this.world.onLit = (post) => this.lit(post); this.ride.onArrive = () => this.talk.happen('arrived'); this.ride.onLeft = () => this.talk.stop();
    this.plot.onPaper = (id) => { if (!game.economy?.count(id)) game.notify({ kind: 'item', id, count: 1 }); };
    this.plot.onStep = () => game.notify({ kind: 'item', id: NOTES, count: 1, label: ui('added') });
    things(game, this.plot, this.world, (id) => this.usable(id), (o) => this.look(o)); game.tale = this;
    // the golden ray carries the player back: what he saw in the chest is said on the way
    game.story.onFound((id) => { if (id === 'clue.dhoni') this.aside = [...lines('o_chest.lines'), lines('o_bottle.lines')[0]]; });
    if (game.economy?.count('clue.dhoni')) game.story.know('clue.dhoni'); addEventListener('pagehide', () => { if (this.plot.started) this.plot.save(); });
  }

  // ---------------------------------------------------------------- for others and for tests
  reset() { this.talk.stop(); this.reader.close(); this.plot.reset(); }
  jump(step: string) { this.talk.stop(); this.reader.close(); this.plot.jump(step); this.plot.heard.add('o_chest'); this.plot.save(); }
  get speaking() { return this.talk.speaking; }
  key(code: string, down: boolean) { if (this.dark && !this.talk.speaking) return true; return this.talk.key(code, down); }

  // ---------------------------------------------------------------- people
  private place(id: string) { return id === 'musa' ? (this.ride.state === 'parked' ? 'restaurant_back' : '') : this.cast.here.get(id)?.place ?? ''; }
  /** What somebody says first: a hint that is due, or something of his own. */
  private greeting(id: string, roots: Root[] = []) { const hint = this.plot.hint(id); if (hint) return lines(hint).join(t('', ' ')); const own = lines(`${id}.idle`).filter((l) => !roots.some((r) => lines(`${r.id}.lines`)[0]?.includes(l))); return own.length ? own[Math.floor(Math.random() * own.length)] : null; }
  private meet(r: Resident) {
    const w = r.who, id = w.story!, { plot, talk, cast } = this; if (!this.awake) return false; if (talk.speaking) return true;
    if (id === 'musa' && this.ride.state === 'gate' && !plot.flags.has('s5_sunset')) { talk.again(plot.nodes.get('d_musa_arrive')!); return true; }
    const roots = plot.talks(id, this.place(id), this.hour), first = this.greeting(id, roots), hint = !!plot.hint(id), menu = r.post?.menu;
    if (id === 'liang') { if (roots[0]) talk.pick(roots[0]); return true; }
    if (!roots.length && !(hint && menu)) { if (!first) return false; cast.people.chat(w, first); return true; }
    const extras: Extra[] = menu ? [{ label: ui(`menu.${menu}`), act: () => cast.people.serve(w, true) }] : [];
    talk.open(id, roots, first ?? cast.people.words(w), extras); return true;
  }
  /** The counter of the shop: talk first when there is something to talk about. */
  shop(trade: () => void) {
    if (!this.awake || this.place('zhouman') !== 'shop') return false; const roots = this.plot.talks('zhouman', 'shop', this.hour), hint = !!this.plot.hint('zhouman'); if (!roots.length && !hint) return false;
    this.talk.open('zhouman', roots, this.greeting('zhouman') ?? this.cast.people.words(this.cast.person('zhouman')), [{ label: ui('menu.shop'), act: trade }]); return true;
  }

  // ---------------------------------------------------------------- what the talk needs (Host)
  get riding() { return this.ride.state === 'riding'; }
  speaks(who: string | null, seconds: number) { this.hush(); this.voice = who ? { who, left: seconds } : null; }
  /** He is ready to be spoken to again. */
  private hush() { const w = this.cast.persons.get(this.talk.person); if (w) w.talking = Math.min(w.talking, 0.35); }
  async cue(name: string, node: Line) {
    const { game } = this, person = this.plot.root(node).person;
    if (name === 'ride') { if (!this.ride.board()) return false; await wait(1.2); return true; }
    if (name === 'arrive') { await this.behind(() => this.ride.arrive()); return true; }
    if (name === 'sit') {
      const leisure = game.systems.find((s) => 'bars' in s || 'seated' in s) as Leisure | undefined, seat = this.cast.beside.get(person), face = this.cast.person(person).face;
      if (leisure && seat && !leisure.rest && !game.vehicle && seat.position.distanceTo(game.ctx.walker.feet) < 4) { leisure.sit(seat); if (leisure.rest) { this.glance = { to: face, left: 2 }; await wait(1); } } return true;
    }
    if (name === 'knock') { game.ctx.world.sound.play('doorOpen', { position: this.world.point('wv_404', 0, 2.7, -5).toArray(), strength: 0.25 }); await wait(0.9); this.world.dim(true); setTimeout(() => this.world.dim(false), 1300); return true; }
    if (name === 'dark') { this.dark = game.busy = true; game.shade(true); await wait(1); return true; }
    return true;
  }
  over() { this.hush(); this.voice = null; if (this.dark) { this.dark = this.game.busy = false; this.game.shade(false); } }
  /** A short dark screen while something is put elsewhere. */
  private async behind(f: () => void) { const { game } = this; game.busy = true; try { await game.fade(0.3, f); } finally { game.busy = false; } }

  // ---------------------------------------------------------------- things
  private usable(id: string) {
    if (!this.awake || this.talk.speaking || this.game.inventoryOpen) return false;
    switch (id) {
      case 'o_board': return !this.plot.thing('o_board_after', this.hour); case 'o_sign404': return !this.plot.thing('o_sign404_after', this.hour); case 'o_box404': return !this.plot.thing('o_owner_note', this.hour);
      case 'o_order316': case 'o_guestbook': case 'o_curtain': return this.world.inside(); case 'o_tube': return !this.plot.flags.has('s4_villa');
      case 'o_watch': return this.cast.here.has('liang') && !this.talk.active; default: return true;
    }
  }
  private look(o: ThingData) {
    const { plot, talk, reader } = this; if (o.id === 'o_curtain') this.world.pull(true);
    const after = () => { const rows = lines(`${o.id}.after`); if (rows.length && plot.heard.has(o.id) && (o.sets ?? []).every((f) => plot.flags.has(f))) talk.tell(rows); };
    const read = () => { talk.stop(); if (!o.gives) return; plot.looked(o); reader.paper(o.gives, (page) => plot.read(o.gives!, page), after); }, rows = lines(`${o.id}.lines`);
    if (!o.gives && rows.length > 2 && !rows.some((l) => l[0] === '~')) { plot.looked(o); reader.board(o.id); } else if (rows.length) talk.tell(rows, read, o.gives ? undefined : () => plot.looked(o)); else read();
  }
  /** A torch has found the player: a word, and he stands before the lobby. */
  private lit(post: 'bridge' | 'office') {
    const o = this.plot.thing(post === 'bridge' ? 'o_guard2' : 'o_guard1', this.hour); if (!o || this.led || !this.awake) return; this.led = true; this.talk.stop(); const [word, then] = lines(`${o.id}.lines`), { game } = this, { walker, input } = game.ctx;
    game.busy = true; input.clear(); game.say(word, 5);
    void (async () => {
      try { await wait(2.6); await game.fade(0.4, () => {
        game.vehicle = null; const p = this.lobby(), door = this.world.point('lobby', 0, 2, 0); walker.place(p, true); walker.eye.y = walker.feet.y + 1.65; input.intent.yaw = Math.atan2(p.x - door.x, p.z - door.z); input.intent.pitch = 0; input.clear();
      }); this.plot.looked(o); game.say(then.replace(/^~/, ''), 4); } finally { game.busy = false; this.led = false; }
    })();
  }
  private lobby() { const q = this.game.ctx.world.placed.find((p) => p.item.id === 'lobby')!, p = new THREE.Vector3(0, 3, 12.5).applyMatrix4(q.matrix); p.y = this.game.ctx.world.physics.floor(p.x, p.z, 4) + 1.65; return p; }

  // ---------------------------------------------------------------- every frame
  private arrange() {
    const { plot, hour } = this, has = (f: string) => plot.flags.has(f), after = plot.ended && plot.settled;
    this.version = plot.version; const done = this.cast.arrange(hour, this.awake); this.retry = done ? 0 : 1;
    this.world.arrange({ hour, awake: this.awake, key316: has('key316'), tube: !!plot.thing('o_tube', hour) && !has('s4_villa'), office: has('in_duty'), guards: plot.started, lamp: has('s8_office'), tray: hour === 'sunset' && (after || this.ride.state === 'gate'), folder: has('saw_folder') && !after, after, letter: after });
    this.ride.arrange(this.awake && plot.where('musa', hour) !== null); if (this.cup) this.cup.visible = this.cast.here.get('ibu')?.place === 'beach_bar';
  }
  update(dt: number) {
    const { game, plot, talk, cast } = this, { world, walker } = game.ctx; if (!(dt > 0)) return;
    if (this.aside.length && game.mode && (this.pause -= dt) <= 0) { const l = this.aside.shift()!.replace(/^~/, ''); game.say(l, 6); this.pause = 7; }
    const awake = !game.mode && !game.messages.film && !game.raid?.active;
    if (awake !== this.awake) { this.awake = awake; if (!awake) { talk.stop(); this.reader.close(); this.world.arrange({ hour: this.hour, awake: false, key316: plot.flags.has('key316'), tube: false, office: false, guards: false, lamp: false, tray: false, folder: false, after: plot.ended && plot.settled, letter: false }); this.ride.arrange(false); this.football.stop(); game.messages.hold('story', false); this.trespass = 0; } else { this.version = -1; this.cast.tidy(this.ride.r); game.setHint('story', null); } }
    if (!awake) return;
    if (world.timeName !== this.hour) { this.hour = world.timeName as Hour; this.greeted = false; this.swum = 0; if (talk.active) talk.stop(); if (plot.started) plot.turned(this.hour); this.version = -1; }
    if (plot.version !== this.version) this.arrange(); else if (this.retry && (this.retry += dt) > 2) this.arrange();
    if (!document.hidden) plot.tick(dt);
    this.furnish(); this.world.update(); this.ride.update(dt); if (this.cast.here.has('musa') !== this.gated) { this.gated = !this.gated; this.version = -1; }
    if (this.voice) { const w = cast.person(this.voice.who); if (w) w.talking = Math.min(2.8, Math.max(0.3, this.voice.left)); if ((this.voice.left -= dt) <= 0) this.voice = null; } else if (talk.active && talk.person && cast.persons.has(talk.person)) { const w = cast.person(talk.person); w.talking = Math.max(w.talking, 0.3); }
    const eye = game.controller.eye, speaker = talk.active && talk.person ? cast.persons.get(talk.person) : null;
    if (speaker && !this.riding && !this.dark && !game.busy && speaker.face.distanceTo(eye) > 6.5) talk.stop();
    talk.update(dt); if (this.glance) this.turn(dt);

    this.football.update(dt, this.hour === 'dusk');
    // cards wait while somebody speaks, on the way with Musa and in the night swim
    const swims = this.hour === 'night' && plot.flags.has('s8_office') && !plot.ended && walker.mode === 'swim' && Math.hypot(eye.x - this.world.lamp.x, eye.z - this.world.lamp.z) < 75;
    game.messages.hold('story', talk.active || this.riding || this.dark || this.reader.open || swims);

    // the first words after the wreck, when the player is his own master again
    const free = !talk.active && !this.reader.open && !game.choosing && !game.busy && !game.vehicle; this.quiet = free ? this.quiet + dt : 0;
    if (plot.started && !plot.heard.has('o_chest') && this.quiet > 1.2) { const letter = plot.data.objects.find((o) => o.id === 'o_bottle')!; plot.heard.add('o_chest'); plot.save(); const said = plot.opened.has(letter.gives!) ? 2 : 0, words = said === 2 ? lines('o_bottle.lines').slice(1) : [...lines('o_chest.lines'), ...lines('o_bottle.lines')], after = () => talk.tell(lines('o_bottle.after')); this.aside = [];
      talk.tell(words, () => { talk.stop(); if (said === 2) after(); else this.reader.paper(letter.gives!, (page) => plot.read(letter.gives!, page), after); }); return; }
    if (!free) return;
    if (plot.thing('o_enter316', this.hour) && !plot.heard.has('o_enter316') && this.world.inside()) { const o = plot.thing('o_enter316', this.hour)!; talk.tell(lines('o_enter316.lines'), undefined, () => plot.looked(o)); }
    this.early(eye, walker.mode === 'swim');
    if (this.hour !== 'night' || !plot.flags.has('s8_office')) return;
    const old = cast.here.get('liang') && cast.person('liang'), d = old ? old.face.distanceTo(eye) : Infinity; if (d > 8) this.greeted = false;
    if (old && !this.greeted && d < 3.6 && walker.mode === 'walk' && Math.abs(walker.feet.y - old.position.y) < 1.2) { const root = plot.talks('liang', 'v404_deck', 'night').find((r) => !r.option); this.greeted = true; if (root) talk.pick(root); }
    if (!plot.ended && walker.mode === 'swim' && this.swum < SWUM.length && Math.hypot(eye.x - this.world.lamp.x, eye.z - this.world.lamp.z) < SWUM[this.swum]) { const o = plot.thing('o_swim', 'night'), row = lines('o_swim.lines')[this.swum++]; if (o && row) { game.say(row.replace(/^~/, ''), 6); if (this.swum === SWUM.length) plot.looked(o); } }
  }
  /** Somebody who comes to the deck of 404 before he is expected thinks better of it. */
  private trespass = 0;
  private early(eye: THREE.Vector3, swims: boolean) {
    const { plot } = this, at = this.world.atDeck(swims ? eye : this.game.ctx.walker.feet); if (!at && this.trespass) { const q = this.world.lamp; if (Math.hypot(eye.x - q.x, eye.z - q.z) > 45) this.trespass = 0; }
    if (at <= this.trespass || (at === 1 && !swims) || this.cast.here.has('liang') || !plot.thing('o_deck404', this.hour)) return; this.trespass = at; this.talk.tell([lines('o_deck404.lines')[at - 1]]);
  }
  private readonly football: Football;
  private gated = false; private aside: string[] = []; private pause = 1.5;
  /** Seats and a cup that need the bars, which are ready a little later. */
  private furnish() {
    if (this.benched) return; const seats = (this.game.systems.find((s) => 'bars' in s) as Leisure | undefined)?.seats; if (!seats) return; this.benched = true; for (const s of this.world.bench) seats.add(s);
    const stool = this.cast.people.seats.filter((s) => s.venue === 'beach_bar').sort((a, b) => a.position.z - b.position.z)[0]; if (!stool) return;
    const k = new Kit(); k.cylinder(0.055, 0.06, 0.006, [0, 0, 0], 'ceramic', 0xf6f3ea, 18).cylinder(0.026, 0.038, 0.065, [0, 0.006, 0], 'ceramic', 0xf6f3ea, 18).cylinder(0.034, 0.034, 0.002, [0, 0.07, 0], 'ceramic', 0x8a3a16, 18);
    this.cup = this.world.mesh(k); this.cup.position.copy(counter(this.game, stool, 1).at); this.cup.visible = false; const f = new THREE.Vector3(Math.sin(stool.angle), 0, Math.cos(stool.angle)); this.world.lantern(stool.position.clone().addScaledVector(f, 1.1).setY(stool.position.y + 1.35), stool.position.clone().setY(stool.position.y + 0.7)); this.version = -1;
  }
  /** Turns the head to somebody the player has sat down beside. */
  private turn(dt: number) {
    const g = this.glance!, { intent } = this.game.ctx.input, { eye } = this.game.controller; if ((g.left -= dt) <= 0) { this.glance = null; return; } if (g.left > 1.1) return;
    const k = 1 - Math.exp(-dt * 6), yaw = Math.atan2(eye.x - g.to.x, eye.z - g.to.z), pitch = Math.atan2(g.to.y - eye.y, Math.hypot(eye.x - g.to.x, eye.z - g.to.z)); intent.yaw += wrap(yaw - intent.yaw) * k; intent.pitch += (pitch - intent.pitch) * k;
  }
}
