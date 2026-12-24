import * as THREE from 'three/webgpu';
import type { Stage } from '../demo/stage';
import type { Game } from '../game/game';
import { HOURS } from '../game/time/system';
import type { Input } from '../world/input';
import type { Intent, Walker } from '../world/player';
import { TIERS, type Tier } from '../world/settings';
import type { SoundPlayer } from '../world/sound';
import type { World } from '../world/world';
import { Glide, LENS, sway } from './backdrop';
import type { Engine, Menu } from './menu';
import { Adaptive, FrameLimit, advise } from './pace';
import { query, straight } from './route';
import { settings, type Level, type Settings } from './store';
import { t } from '../world/language';

export interface Parts {
  renderer: THREE.WebGPURenderer; camera: THREE.PerspectiveCamera; world: World; walker: Walker; input: Input; sound: SoundPlayer | null; hud: HTMLElement; tier: Tier; tierName: string;
  /** Sets the opening angle of the lens. */ lens(fov: number): void;
  setTime(name: string): Promise<number>; filming(): boolean;
}
/** Where the player was when the page was loaded again for other settings. */
interface Place { eye: number[]; yaw: number; pitch: number; swims: boolean; flies: boolean; time: string; title: boolean }
const KEY = 'maldives.resume', FAR = 130;
/** The place to come back to, if this page was loaded for that. It is good for one time only. */
export function resume(): Place | null {
  try { const p = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Place | null; sessionStorage.removeItem(KEY); return p && p.eye.length === 3 && p.eye.every(Number.isFinite) ? p : null; } catch { return null; }
}

/**
 * Between the menu and the game: start page, way into the game, pause, and what the settings change in the running game.
 * While somebody plays, all of it costs one comparison a frame.
 */
export class Session implements Engine {
  state: 'load' | 'title' | 'enter' | 'play' | 'pause' = 'load';
  readonly limit = new FrameLimit(); readonly adaptive = new Adaptive();
  game: Game | null = null;
  private t = 0; private stage: Stage | null = null; private away = false; private glide: Glide | null = null; private eye = new THREE.Vector3(); private turn = new THREE.Quaternion(); private goal = { eye: new THREE.Vector3(), turn: new THREE.Quaternion() };
  private still: Intent; private last = 0; private gpu: number | null = null; private fresh = false; private paces: number[] = []; private drawn = 0; private sums: number[] = []; private from: { lod: THREE.LOD; far: number[] }[] | null = null; private base: number; private curtain = document.createElement('div'); private busy = false; private asked = 0;

  constructor(private p: Parts, private menu: Menu) {
    this.still = { forward: 0, right: 0, up: 0, fast: false, yaw: 0, pitch: 0 }; this.base = p.tier.lod;
    this.curtain.style.cssText = 'position:fixed;inset:0;z-index:1400;pointer-events:none;opacity:0;visibility:visible!important;background:linear-gradient(#cfe3e6,#eef0e6);transition:opacity .45s'; this.curtain.id = 'poster-fade';
    settings.onChange((k) => this.apply(k)); for (const k of ['scale', 'fps', 'mouse', 'debug', 'ui'] as const) this.apply(k); if (settings.get('detail')) this.apply('detail');
    p.input.lock = () => { if (this.state === 'play' && !p.filming()) this.lock(); };
    document.addEventListener('pointerlockchange', () => {
      if (this.state !== 'play') return;
      if (!document.pointerLockElement) {
        // The Esc that has just closed the menu also lets go of the mouse again: that is not a wish for another pause.
        if (performance.now() - this.resumed < 700) { this.lock(); return; }
        this.escape();
      } else this.game?.setHint('pointer', null);
    });
    for (const type of ['keydown', 'keyup'] as const) addEventListener(type, (e) => { if (e.code === 'Escape') this.esc = type === 'keydown' ? performance.now() : 0; }, true);
    addEventListener('resize', () => this.apply('scale'));
    p.world.onTime((_, name) => { if (!p.filming() && !this.turning) settings.note('time', name); });
  }

  // ---------------------------------------------------------------- every frame
  /** False: this frame is left out. `now` in milliseconds. */
  due(now: number) { if (!this.limit.pass(now)) return false; this.pace(now); return true; }
  /** In the pause nothing moves but the sea and the wind. */
  get halted() { return this.state === 'pause' || !!this.game?.guides.open; }
  /** What the body shall do while the menu has the camera, else null. */
  want(dt: number): Intent | null {
    if (this.state !== 'title' && this.state !== 'enter') return null; const { walker, input } = this.p, { eye, turn } = this; let lens = LENS;
    if (this.state === 'title') { this.t += dt; sway(this.t, eye, turn); }
    else if (this.glide) { this.t += dt / this.glide.seconds; lens = this.glide.at(this.t, eye, turn); if (this.t >= 1) { this.arrive(); return this.still; } }
    walker.place(eye, false); const e = new THREE.Euler().setFromQuaternion(turn, 'YXZ'); input.intent.yaw = this.still.yaw = e.y; input.intent.pitch = this.still.pitch = e.x; this.p.lens(lens); return this.still;
  }
  /** After the game has placed the camera. */
  look() { if (this.state === 'title' || this.state === 'enter') { this.p.camera.position.copy(this.eye); this.p.camera.quaternion.copy(this.turn); } }
  /** Milliseconds that the card has worked on a frame. */
  measured(ms: number) { this.gpu = ms; this.fresh = true; }

  private pace(now: number) {
    const gap = now - this.last; this.last = now; if (gap > 0 && gap < 1000) { this.paces[this.drawn++ % 60] = gap; }
    if (settings.get('scale') === 'auto' && this.state !== 'load') { const v = this.adaptive.frame(now, this.fresh ? this.gpu : null, gap); if (v !== null) this.p.renderer.setPixelRatio(v); }
    if (this.state === 'title' && this.t > 2 && this.fresh && this.sums.length < 90 && this.sums.push(this.gpu!) === 90) {
      settings.set('measured', advise(this.sums.sort((a, b) => a - b)[45], this.p.tierName as Level, this.p.renderer.getPixelRatio()));
    }
    this.fresh = false;
  }

  // ---------------------------------------------------------------- start page and pause
  /** Everything is loaded: shows the start page over the living picture, or goes straight into the game. */
  async begin(back: Place | null, plain: boolean) {
    document.body.append(this.curtain);
    if (back) this.put(back);
    this.game!.guides.enable(query.has('guides') ? query.get('guides') === '1' : !straight);
    if (plain) { this.state = 'play'; this.apply('bob'); if (!back) this.hint(); return; }
    await this.title(); this.apply('bob');
  }
  private put(b: Place) { const { walker, input } = this.p; walker.place(new THREE.Vector3().fromArray(b.eye), !b.flies); if (b.swims) walker.toggleSwim(b.pitch); input.intent.yaw = b.yaw; input.intent.pitch = b.pitch; }

  /** Takes the player off the stage as the film does: rod, buggy, bed and purse are given back exactly as they were. */
  private async title() {
    this.stage ??= new (await import('../demo/stage')).Stage(this.game!); this.goal.eye.copy(this.game!.controller.eye); this.seated = !!this.game!.vehicle; this.stage.enter(true); this.away = true; this.p.walker.mode = 'fly'; this.t = 0; this.state = 'title'; this.sums.length = 0; this.want(0);
  }
  private back() { if (!this.away) return; this.away = false; this.stage!.leave(); this.p.lens(60); }

  enter() {
    if (this.busy) return; this.resumed = performance.now(); this.lock();
    if (this.state === 'pause') { this.state = 'play'; this.menu.hide(); this.p.input.clear(); return; }
    if (this.state !== 'title') return;
    const { eye, turn } = this;
    if (this.seated || eye.distanceTo(this.goal.eye) > FAR) { void this.cut(() => { this.menu.hide(); this.back(); this.state = 'play'; this.hint(); }); return; }
    // where the player stands and looks is known once everything has been given back; then the camera is taken away again
    this.menu.hide(); this.back(); this.goal.eye.copy(this.p.walker.eye); this.goal.turn.setFromEuler(new THREE.Euler(this.p.input.intent.pitch, this.p.input.intent.yaw, 0, 'YXZ'));
    const { walker, input } = this.p; this.pose = { feet: walker.feet.clone(), eye: walker.eye.clone(), mode: walker.mode, pool: walker.pool, yaw: input.intent.yaw, pitch: input.intent.pitch };
    this.glide = new Glide(eye, turn, this.goal.eye, this.goal.turn, [LENS, 60]); this.t = 0; this.state = 'enter'; document.body.classList.add('menu'); this.want(0);
  }
  private seated = false; private pose: { feet: THREE.Vector3; eye: THREE.Vector3; mode: Walker['mode']; pool: Walker['pool']; yaw: number; pitch: number } | null = null;
  private arrive() {
    const { walker, input } = this.p, h = this.pose!; walker.place(h.eye, false); walker.feet.copy(h.feet); walker.eye.copy(h.eye); walker.mode = h.mode; walker.pool = h.pool; this.still.yaw = input.intent.yaw = h.yaw; this.still.pitch = input.intent.pitch = h.pitch;
    this.p.lens(60); this.state = 'play'; this.glide = null; this.pose = null; document.body.classList.remove('menu'); input.clear(); this.hint();
  }
  private hint() { this.game!.guide('island'); }
  get guides() { return this.game!.guides.list; }
  replay(id: string) {
    if (this.state !== 'pause' || this.busy) return;
    this.enter();
    this.game!.guides.show(id, undefined, true);
  }

  /** From the start page into the raid: everything is given back to the player in the dark, and then the raid takes over. */
  raid() {
    if (this.busy || this.state !== 'title') return; this.busy = true; this.lock();
    const no = this.game!.raid?.begin(() => { this.menu.hide(); this.back(); this.state = 'play'; this.p.input.clear(); this.busy = false; }) ?? null; if (no !== null || !this.game!.raid) { this.busy = false; if (document.pointerLockElement) document.exitPointerLock(); }
  }
  /** Gives the raid up, from the pause. */
  get quit() { const q = this.game?.mode?.quit(); return q ? () => { this.enter(); if (this.state === 'play') q(); } : null; }
  get held() { return this.game?.mode?.held ?? null; }
  get keys() { return this.game?.mode?.keys ?? null; }

  /** Through a bright veil, for places too far apart to glide. */
  private async cut(during: () => unknown) {
    if (this.busy) return; this.busy = true; const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    try { this.curtain.style.opacity = '1'; await wait(480); await during(); await wait(350); } finally { this.curtain.style.opacity = '0'; this.busy = false; }
  }

  async leave() {
    if (this.state !== 'pause' || this.busy) return null; if (this.held) return this.held; this.stage ??= new (await import('../demo/stage')).Stage(this.game!);
    const no = this.stage.busy(); if (no) return no.replace(t(/再看短片|，再看短片/, /watching the film/), t('再回到起始页', 'going back to the title screen'));
    void this.cut(async () => { this.menu.hide(); await this.title(); this.menu.show('title'); }); return null;
  }

  /** The key Esc, or the mouse has been let go: closes what is open, else opens the pause menu. */
  escape() {
    const { game } = this; if (this.state !== 'play' || this.busy || !game || game.inventoryOpen || this.p.filming()) return;
    if (game.guides.escape()) {
      if (!document.pointerLockElement) game.setHint('pointer', t('点击画面继续', 'Click the picture to carry on'), { seconds: 5 });
      return;
    }
    const log = game.systems.length ? (window as unknown as { island: { fish?: { log?: { open: boolean; toggle(): void } } } }).island.fish?.log : undefined;
    if (log?.open) { log.toggle(); return; } if (game.choosing) { game.key('Backspace', true); return; }
    this.state = 'pause'; if (document.pointerLockElement) document.exitPointerLock(); this.menu.show('pause');
  }

  /** Catches the mouse. After Esc a browser refuses that for a good second: then once more. */
  private lock() {
    const c = this.p.renderer.domElement, turn = ++this.asked; c.focus?.();
    // not while Esc is still down: the browser would take it for the wish to be let go
    if (this.esc && performance.now() - this.esc < 600) { setTimeout(() => { if (turn === this.asked && this.state === 'play') this.lock(); }, 60); return; }
    const go = async (again: boolean) => { try { await (c.requestPointerLock() as unknown as Promise<void> | undefined); } catch { if (again) setTimeout(() => { if (turn === this.asked && (this.state === 'play' || this.state === 'enter')) void go(false); }, 1400); else if (this.state === 'play') this.game?.setHint('pointer', t('点击画面继续', 'Click the picture to carry on'), { seconds: 4 }); } };
    void go(true);
  }

  // ---------------------------------------------------------------- what the settings change
  private apply(key: keyof Settings) {
    const { p } = this;
    if (key === 'scale' || key === 'fps') {
      this.limit.limit = settings.get('fps'); const s = settings.get('scale'), own = p.tier.pixelRatio; this.adaptive.max = Math.max(1, Math.min(2, this.sharpest)); this.adaptive.budget = 1000 / Math.max(30, settings.get('fps') || 60);
      if (key === 'fps') { this.adaptive.restart(p.renderer.getPixelRatio(), performance.now()); return; }
      const v = s === 'auto' ? (p.renderer.getPixelRatio() < this.adaptive.min ? own : Math.min(own, this.adaptive.max)) : s; this.adaptive.restart(v, performance.now()); if (Math.abs(p.renderer.getPixelRatio() - v) > 1e-3) p.renderer.setPixelRatio(v);
    } else if (key === 'detail' || key === 'preset') this.detail(TIERS[settings.get('detail') ?? (p.tierName as keyof typeof TIERS)]);
    else if (key === 'ui') document.documentElement.style.setProperty('--ui-scale', String(settings.get('ui')));
    else if (key === 'mouse') p.input.sensitivity = settings.get('mouse');
    else if (key === 'fly') { if (!settings.get('fly') && p.walker.mode === 'fly' && !this.away) p.walker.toggleFly(); }
    else if (key === 'debug') p.hud.style.display = settings.get('debug') ? '' : 'none';
    else if (key === 'bob') { if (this.game) this.game.hands.gait.view = settings.get('bob') ? 1 : 0; }
    else if (key === 'time') void this.retime();
  }
  private turning = false; /** When play went on, and since when Esc is down (0: it is not). */ private resumed = -Infinity; private esc = 0;
  private async retime() {
    if (this.turning || this.state === 'load' || this.held) return; this.turning = true;
    try { while (this.busy) await new Promise((r) => setTimeout(r, 60)); while (settings.get('time') !== this.p.world.timeName) await this.cut(() => this.p.setTime(settings.get('time'))); } finally { this.turning = false; this.menu.refresh(); }
  }
  /** Moves the distances at which things change their detail. Plants near by stay fine on every level, see vegetation/scatter.ts. */
  private detail(to: { lod: number; mirrorLod: number }) {
    const { world, tier } = this.p; if (!this.from) { this.from = []; world.scene.traverse((o) => { if (o instanceof THREE.LOD) this.from!.push({ lod: o, far: o.levels.map((l) => l.distance) }); }); }
    const k = to.lod / this.base; tier.lod = to.lod; tier.mirrorLod = to.mirrorLod;
    for (const { lod, far } of this.from) lod.levels.forEach((l, i) => { l.distance = Math.max(Math.min(far[i], 32), far[i] * k); });
  }

  reload() {
    if (this.held) return;
    const { walker, input, world } = this.p, title = this.state === 'title'; if (this.away) this.back();
    const c = this.game!.controller, own = c === walker, at = own ? walker.eye : c.eye, place: Place = { eye: at.toArray(), yaw: input.intent.yaw, pitch: input.intent.pitch, swims: own && walker.mode === 'swim', flies: own && walker.mode === 'fly', time: world.timeName, title };
    try { sessionStorage.setItem(KEY, JSON.stringify(place)); } catch { /* begins at the jetty */ } this.state = 'load'; setTimeout(() => location.reload(), 380);
  }
  touched() { this.p.sound?.start(); }
  private level?: HTMLElement;
  private hideLevel = 0;
  soundKey(code: string) {
    if (!this.p.sound?.key(code)) return false;
    const level = this.level ??= document.createElement('output');
    level.className = 'volume-level';
    level.textContent = this.p.sound.label;
    if (!level.isConnected) document.body.append(level);
    clearTimeout(this.hideLevel);
    this.hideLevel = window.setTimeout(() => level.remove(), 1800);
    return true;
  }
  get tier() { return this.p.tierName; }
  /** The purse, for the cheat; null while there is none to fill. */
  get coins() { return this.held ? null : this.game?.economy?.wallet ?? null; }
  grant(amount: number) { this.game?.economy?.credit(amount); }
  get time() { return this.turning ? settings.get('time') : this.p.world.timeName; }
  get times() { return HOURS.map((h) => ({ id: h.id, name: h.name })); }
  get sharpest() { return Math.max(1, Math.min(2, devicePixelRatio)); }
  report() {
    const g = this.paces.filter((x) => x > 0), c = this.p.renderer.domElement; if (g.length < 20) return '';
    const fps = Math.round(1000 / (g.reduce((a, b) => a + b, 0) / g.length));
    return t(`每秒 ${fps} 帧　渲染 ${c.width} × ${c.height}`, `${fps} fps\u2003rendering ${c.width} × ${c.height}`);
  }
}
