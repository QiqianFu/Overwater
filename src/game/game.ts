import * as THREE from 'three/webgpu';
import { Story } from './story/story';
import type { Economy } from './economy/logic';
import type { Input } from '../world/input';
import type { Controller, Walker } from '../world/player';
import type { AudioState } from '../world/soundstate';
import type { World } from '../world/world';
import { Choice } from './ui/choice';
import { Guides, type GuidePage } from './ui/guide';
import { MessageHud } from './ui/hud';
import type { HintOptions, Notice } from './ui/messages';
import type { Hands } from './hands/rig';
import type { RaidSound } from './raid/types';
import { t } from '../world/language';

/** Something the player can use when close to it and looking roughly at it. */
export interface Interaction {
  id: string;
  /** World position; it may move. */
  position: THREE.Vector3;
  radius: number;
  /** Text after "E ", in the player's language; null hides it for now. */
  prompt(): string | null;
  act(): void;
  /** Set for the few things that can also be used from inside a vehicle. */
  fromVehicle?: boolean;
  /** Set for things in houses: they are offered only when no wall or closed door is in between. */
  sight?: boolean;
  /** Set for things that need firm ground, such as getting into a car: they are not offered to a swimmer. */
  onFoot?: boolean;
}
export interface GameSystem {
  /** Runs every frame before the camera is placed. */
  update(dt: number): void;
  /** Runs after the hands have found their place in this frame: for things that the hands carry. */
  late?(dt: number): void;
  /** Return true when the key was used. Codes as in KeyboardEvent.code; the mouse gives 'Mouse0' and 'Mouse2'. */
  key?(code: string, down: boolean): boolean;
}
/** A way of playing that takes over from ordinary life, such as the raid: it sees every key first and says what can be used. */
export interface Mode {
  key(code: string, down: boolean): boolean;
  allows(i: Interaction): boolean;
  /** Why the start page, another preset or another time of day have to wait. */
  readonly held: string;
  /** What gives it up, or null while that is not possible. */
  quit(): (() => void) | null;
  /** Its keys, for the pause menu. */
  readonly keys: readonly (readonly [string, string])[];
}
export interface GameContext {
  renderer: THREE.WebGPURenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera;
  world: World; walker: Walker; input: Input;
}

/** Shared services of all gameplay: interactions, the active controller, items, messages and the save file. */
export class Game {
  readonly interactions = new Set<Interaction>();
  readonly systems: GameSystem[] = [];
  /** Takes the place of the walker while set, for example a vehicle. */
  vehicle: Controller | null = null;
  /** While set, walking is blocked but looking around is not. */
  busy = false;
  /** Share of the normal pace at which the walker moves: below 1 while something slows the player down, such as wading. */
  pace = 1;
  /** The same for somebody out of breath; the two add up. */
  breath = 1;
  mode: Mode | null = null;
  /** A separate scene with its own simulation and listener. Keep island systems and interactions asleep. */
  isolated: (GameSystem & { audio: AudioState }) | null = null;
  /** The raid, once it is loaded; see raid/system.ts. */
  raid?: { /** A raid is going on, or its first or last dark screen. */ readonly active: boolean; readonly sound: RaidSound; begin(before?: () => void): string | null };
  economy?: Economy;
  manta?: Controller & { lamp: boolean };
  readonly story = new Story(this);
  /** Talks of the story, once it is loaded; see story/system.ts. It hears E before everything else while somebody speaks. */
  tale?: { /** Somebody speaks: nothing else is offered. */ readonly speaking: boolean; key(code: string, down: boolean): boolean; /** The counter of the shop: true when she has something else to say first. */ shop(trade: () => void): boolean };
  seeSpecies?: (id: string) => boolean;
  inventoryOpen = false;
  fishPortrait?: (id: string) => string | undefined;
  readonly items = new Map<string, number>();
  /** The one pair of hands of the player, made in index.ts. Claim a hand, see hands/rig.ts; never draw one. */
  hands!: Hands;
  readonly messages = new MessageHud();
  cancelMouse?: () => void;
  /** Set by whoever can change the time of day: called while the screen is dark after the player has slept. May return a message. */
  sleep: (() => string | void) | null = null;
  private focus: Interaction | null = null; private curtain = document.createElement('div');
  private choice = new Choice(this);
  readonly guides = new Guides(this);
  private to = new THREE.Vector3(); private ahead = new THREE.Vector3();

  readonly ctx: GameContext;
  constructor(ctx: GameContext) {
    this.ctx = ctx;
    this.messages.root.classList.toggle('night', ctx.world.timeName === 'night');
    ctx.world.onTime((_, name) => this.messages.root.classList.toggle('night', name === 'night'));
    this.curtain.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity 0.8s';
    document.body.append(this.curtain);
    try { for (const [k, n] of JSON.parse(localStorage.getItem('items') ?? '[]')) this.items.set(k, n); } catch { /* a damaged save starts empty */ }
  }

  /** What E would use now. */
  get focused() { return this.focus; }

  /** Darkens the screen, does something, and lightens it again after `seconds`. */
  async fade(seconds: number, during: () => void) {
    const wait = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
    this.curtain.style.opacity = '1'; await wait(0.9); try { during(); await wait(seconds); } finally { this.curtain.style.opacity = '0'; }
  }

  /** Keeps the screen dark until it is called with false. */
  shade(on: boolean) { this.curtain.style.opacity = on ? '1' : '0'; this.messages.root.style.cssText = on ? 'position:relative;z-index:1' : ''; } // the subtitles stay readable

  get controller(): Controller { return this.vehicle ?? this.ctx.walker; }

  say(text: string, seconds?: number) { this.messages.say(text, seconds); }
  setHint(source: string, text: string | null, options?: HintOptions) { this.messages.setHint(source, text, options); }
  notify(notice: Notice) { this.messages.notify(notice); }

  give(item: string, count = 1, mm?: number) {
    if (this.economy) {
      const reason = this.economy.give(item, count, mm);
      if (reason) this.setHint('inventory', reason, { priority: 95, seconds: 4 });
      return reason;
    }
    this.items.set(item, Math.max(0, (this.items.get(item) ?? 0) + count));
    try { localStorage.setItem('items', JSON.stringify([...this.items])); } catch { /* session only */ }
    return null;
  }

  guide(id: string, pages?: readonly GuidePage[]) { this.guides.show(id, pages); }

  /** `heard`: rows that are shown paler; `look`: the mouse goes on turning the head. */
  choose(title: string, options: string[], done: (index: number | null) => void, close: string = t('离开', 'Leave'), more?: { heard?: boolean[]; look?: boolean }) {
    this.choice.show(title, options, done, close, more);
  }
  get choosing() { return this.choice.open; }
  dismiss() { this.choice.dismiss(); }

  key(code: string, down: boolean): boolean {
    if (this.inventoryOpen || this.messages.film || this.guides.open) return true;
    if (this.choosing) { if (down) this.choice.key(code); return true; }
    if (code === 'KeyQ') { this.messages.help(down); return true; }
    if (this.isolated) return this.isolated.key?.(code, down) ?? false;
    if (this.mode?.key(code, down)) return true;
    if (this.tale?.key(code, down)) return true;
    if (code === 'KeyB' || code === 'KeyJ') {
      if (down) this.messages.open(code === 'KeyB' ? 'B' : 'J');
      return true;
    }
    for (const s of this.systems) if (s.key?.(code, down)) return true;
    if (down && code === 'KeyE' && this.focus) { this.focus.act(); return true; }
    return false;
  }

  update(dt: number) {
    if (this.isolated) {
      this.isolated.update(dt); this.hands.update(dt); this.messages.update(dt); return;
    }
    for (const s of this.systems) s.update(dt);
    this.hands?.update(dt); for (const s of this.systems) s.late?.(dt);
    const { camera } = this.ctx; camera.getWorldDirection(this.ahead);
    let best = Infinity; this.focus = null;
    if (!this.tale?.speaking) for (const i of this.interactions) {
      if (this.mode && !this.mode.allows(i)) continue;
      const d = this.to.subVectors(i.position, camera.position).length();
      if (d > i.radius || (this.vehicle ? !i.fromVehicle : i.onFoot && this.ctx.walker.mode === 'swim') || !i.prompt()) continue;
      const turn = 1 - this.to.normalize().dot(this.ahead); // 0 straight ahead, 1 at a right angle
      if (turn > 0.75 && d > 0.8) continue;
      const score = d / i.radius + turn * 2; if (score >= best) continue;
      // the last 35 cm are left out: a thing often lies inside its own model
      if (i.sight && d > 0.5 && !this.ctx.world.physics.clear(camera.position, this.to.multiplyScalar(d - 0.35).add(camera.position), false)) continue;
      best = score; this.focus = i;
    }
    const use = this.focus?.prompt();
    this.setHint('use', use ? `E  ${use}` : null, { area: 'focus', priority: 60, person: this.focus?.id === 'person' });
    this.messages.update(dt);
  }
}
