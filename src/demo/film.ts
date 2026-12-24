import { offline } from '../world/offline';
import * as THREE from 'three/webgpu';
import type { Game } from '../game/game';
import type { Intent } from '../world/player';
import type { SoundPlayer } from '../world/sound';
import { curve, type Key } from './curve';
import { Screen } from './screen';
import { SHOTS, type Shot } from './script';
import { Stage, type Mark } from './stage';
import { t } from '../world/language';

/** Seconds of the fades: within one time of day, and where the time changes. */
const FADES = { cut: [0.45, 0.7], hour: [1, 1.3] }, FADE_IN = 0.7, NEAREST = 8, LONGEST = 240, HELP = t('空格 暂停　　← → 切换镜头　　Esc 退出', 'Space pause\u2003\u2003← → change shot\u2003\u2003Esc leave');
const EYE = 1.65, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), soft = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };

/**
 * Plays the shots of script.ts inside the running game. A free camera is the walker in flying mode, whom birds, fish and people
 * do not notice; in shots of play the walker or the buggy moves as if somebody held the keys. Between two shots the screen is
 * dark for a moment: there the next place is visited once, so that nothing loads or appears before the eyes of the audience.
 */
export class Film {
  playing = false; paused = false;
  /** Number of the shot and seconds into it; negative while it is prepared. */
  shot = 0; time = -1; private home: string | null = null;
  readonly stage: Stage;
  /** For the recorder: more that has to be settled before a shot begins, and how many frames that may take. */
  settled: () => boolean = () => true; patience = LONGEST;
  /** How dark the screen is, 0 to 1. */
  get darkness() { return this.dark; }
  private screen = new Screen(); private run: Generator<void> | null = null; private jump: number | null = null; private once = false; private hint = 0; private dark = 1; private quiet = false;
  private want: Intent;
  private eye = new THREE.Vector3(); private aim = new THREE.Vector3(); private v = new THREE.Vector3(); private mark: Mark = { at: new THREE.Vector3(), dx: 1, dz: 0 };

  constructor(private game: Game, private sound: SoundPlayer | null) {
    this.stage = new Stage(game); this.want = game.ctx.input.intent;
    addEventListener('resize', () => { this.once = true; });
  }

  start(from = 0) {
    if (this.playing) return; const no = this.stage.busy(); if (no) { this.game.setHint('film', no, { seconds: 3, priority: 80 }); return; }
    this.game.messages.film = this.playing = true; this.paused = false; this.hint = 5; this.jump = null; this.dark = 1; this.screen.open(); this.screen.dark(1);
    this.game.systems.push(this.steady); document.exitPointerLock?.(); this.stage.enter(); this.run = this.reel(from);
  }

  /** True when the film took the key. While it plays no key reaches the game but those of the sound. */
  key(code: string, down: boolean) {
    if (!this.playing) return false;
    if (down) {
      if (code === 'Escape') { this.paused = false; this.jump = SHOTS.length; this.mute(false); }
      else if (code === 'Space') { this.paused = !this.paused; this.mute(this.paused); this.hint = 1.5; }
      else if (code === 'ArrowRight' || code === 'ArrowLeft') { this.paused = false; this.mute(false); this.jump = Math.max(0, (this.jump ?? this.shot) + (code === 'ArrowRight' ? 1 : -1)); }
      else return !(code === 'KeyM' || code === 'Minus' || code === 'Equal');
    }
    return true;
  }
  private mute(on: boolean) { const a = this.sound?.audio; if (!a || on === this.quiet) return; this.quiet = on; a.muted = on || this.sound!.muted; }

  /** Call first thing in a frame. Returns what the body shall do, or null when this frame is not to be drawn at all. */
  frame(dt: number): Intent | null {
    if (this.paused) {
      const at = `${this.shot + 1} / ${SHOTS.length}`;
      this.screen.keys(t(`已暂停　　${at}　　${HELP}`, `Paused\u2003\u2003${at}\u2003\u2003${HELP}`));
      if (this.once) { this.once = false; return this.want; }
      // the clock of the wind goes on by itself in every frame
      const clock = (this.game.ctx.renderer as unknown as { _nodes?: { nodeFrame?: { time: number; deltaTime: number } } })._nodes?.nodeFrame; if (clock) clock.time -= clock.deltaTime;
      return null;
    }
    this.once = false; this.dt = dt; const w = this.want; w.forward = w.right = w.up = 0; w.fast = false;
    this.stage.update(dt);
    if (this.run!.next().done) { this.game.messages.film = this.playing = false; this.run = null; this.screen.close(); this.game.systems.splice(this.game.systems.indexOf(this.steady), 1); return this.game.ctx.input.read(); }
    this.hint = Math.max(0, this.hint - dt); this.screen.keys(HELP, Math.min(1, this.hint)); this.screen.dark(this.dark);
    return w;
  }
  private dt = 0;

  // ---------------------------------------------------------------- the reel
  private *reel(from: number): Generator<void> {
    const { world } = this.game.ctx;
    for (this.shot = from; this.shot < SHOTS.length;) {
      const s = SHOTS[this.shot], move = this.camera(s); this.time = -1; this.dark = 1; this.screen.words([], 0);
      const before = SHOTS[this.shot - 1], after = SHOTS[this.shot + 1], fresh = this.game.ctx.world.timeName !== (s.time ?? this.home ?? this.game.ctx.world.timeName);
      const fadeIn = s.cut ? 1e-3 : (fresh || !before ? FADES.hour : FADES.cut)[1], fadeOut = after?.cut ? 1e-3 : (!after || after.time !== s.time ? FADES.hour : FADES.cut)[0];
      yield* this.prepare(s, move);
      const cues = [...(s.cues ?? [])].sort((a, b) => a.at - b.at); let t = 0;
      while (t < s.seconds && this.jump === null) {
        this.time = this.stage.time = t; this.stage.live = true; while (cues.length && cues[0].at <= t) this.stage.do(cues.shift()!.do);
        world.water.freeze(s.sea + t); move(t, this.dt); this.lens(s, t); this.screen.words(s.words, t); this.screen.hud(s.hud, t);
        this.dark = Math.max(1 - soft(t / fadeIn), soft((t - s.seconds + fadeOut) / fadeOut));
        yield; t += this.dt;
      }
      // skipped: a quick end, while everything still moves
      if (this.jump !== null) { for (let k = this.dark; k < 1; k += this.dt / 0.25) { this.dark = k; world.water.freeze(s.sea + t); move(t, this.dt); yield; t += this.dt; } this.shot = this.jump; this.jump = null; } else this.shot++;
      this.dark = 1; this.screen.words([], 0); this.screen.hud(undefined, 0); this.stage.clear();
    }
    this.time = -1; world.water.freeze(null); world.gain = 1; if (this.home && this.home !== world.timeName) world.retime(this.home); this.home = null; this.stage.leave(); this.screen.dark(1); this.mute(false);
    // back in the game: the place of the player is drawn a few times before it is shown. The body is his own again and only stands.
    this.shot = SHOTS.length - 1; for (let i = 0; i < LONGEST && (i < NEAREST * 2 || !this.stage.ready); i++) yield;
    for (let k = 0; k < 1; k += this.dt / FADE_IN) { this.dark = 1 - soft(k); yield; }
  }

  /** In the dark: visits the way of the camera, sets the scene, and waits until nothing is left to load, build or fade. */
  private *prepare(s: Shot, move: (t: number, dt: number) => void): Generator<void> {
    const { world } = this.game.ctx; this.home ??= world.timeName;
    // a shot may ask for a time of day; the others play at the time at which the film was started
    { const want = s.time ?? this.home; if (want !== world.timeName) world.retime(want); world.gain = s.gain ?? 1; }
    const { stage } = this, { patience } = this, ready = () => stage.ready && this.settled(), wait = function* (least: number) { for (let i = 0; i < patience && (i < least || !ready()); i++) yield; };
    world.water.freeze(s.sea); this.lens(s, 0);
    if (s.move.kind === 'path') for (const k of [0.99, 0.5]) { move(s.seconds * k, 0); yield* wait(NEAREST); }
    this.place(s); yield; for (const d of s.cast ?? []) stage.do(d);
    move(0, 0); yield; if (offline.on) { for (let i = 0; i < patience && (i < 100 || !ready()); i++) { move(0, 0); yield; } }
    stage.deal(s.seed ?? 7, s.walkers ?? 12, s.tide ?? 100); move(0, 0);
    for (let i = 0; i < patience && (i < NEAREST * 2 || !ready()); i++) { move(0, 0); yield; }
  }

  private lens(s: Shot, t: number) {
    const { camera } = this.game.ctx, fov = s.lens ? curve(s.lens)(t)[0] : 50, zoom = Math.tan(Math.PI / 6) / Math.tan((fov * Math.PI) / 360);
    if (Math.abs(zoom - camera.zoom) > 1e-5) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
  }

  // ---------------------------------------------------------------- the camera
  /** Carries the camera down stairs and into the water in one glide in shots of play. */
  private steady = { off: 0, wet: 0, fall: 0, last: NaN, update: (dt: number) => {
    const s = this.steady, { walker } = this.game.ctx, m = SHOTS[this.shot]?.move; if (m?.kind !== 'body' || this.time < 0 || this.game.vehicle || dt <= 0) { s.off = s.fall = s.wet = 0; s.last = NaN; return; }
    const y = walker.feet.y + EYE; if (Number.isNaN(s.last)) s.last = walker.eye.y;
    // a spring that does not swing: soft on foot, and ever tighter once the body floats
    s.wet = walker.mode === 'swim' ? Math.min(1, s.wet + dt / 1.5) : 0; const w = 4.5 + 16 * s.wet * s.wet, n = Math.max(1, Math.ceil(dt * 60));
    for (let i = 0; i < n; i++) { s.fall += (-w * w * (s.last - y) - 2 * w * s.fall) * (dt / n); s.last += (s.fall * dt) / n; }
    s.off = s.last - y;
    walker.eye.y = y + s.off;
  } };
  /** Points of a script lie in the space of a building or of a place on the outer reef when the shot names one. */
  private world(s: Shot, keys: readonly Key[]): Key[] {
    const { world } = this.game.ctx, reef = s.reef && world.field.slope.spots.find((q) => q.id === s.reef); let m = s.house ? world.placed.find((p) => p.item.id === s.house)?.matrix : undefined;
    if (reef) { const [x, z] = reef.out; m = new THREE.Matrix4().makeBasis(this.v.set(-z, 0, x), new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 0, z)).setPosition(reef.x, reef.y, reef.z); }
    if (!m) { if (s.house || s.reef) this.stage.faults.push(`${s.id}: no such place`); return [...keys]; }
    return keys.map(([t, x, y, z]) => { this.v.set(x, y, z).applyMatrix4(m); return [t, this.v.x, this.v.y, this.v.z] as Key; });
  }
  private look(aim: THREE.Vector3, eye: THREE.Vector3) { const dx = aim.x - eye.x, dz = aim.z - eye.z; this.want.yaw = Math.atan2(-dx, -dz); this.want.pitch = Math.atan2(aim.y - eye.y, Math.hypot(dx, dz)); }
  private fly() { const { walker } = this.game.ctx; walker.place(this.eye, false); this.look(this.aim, this.eye); }

  /** Puts the body where a shot of play begins. */
  private place(s: Shot) {
    const { walker } = this.game.ctx; if (s.move.kind !== 'body' && !(s.move.kind === 'own' && s.move.from)) return;
    const [, x, y, z] = this.world(s, [[0, ...s.move.from!]])[0]; walker.place(this.v.set(x, y + EYE, z), true); walker.eye.y = walker.feet.y + EYE;
  }

  /** What moves the camera in a shot. Called once a frame with the seconds since its start; 0 again and again while it is prepared. */
  private camera(s: Shot): (t: number, dt: number) => void {
    const m = s.move, { stage, eye, aim, want } = this, { walker } = this.game.ctx, out: number[] = [], { mark } = this;
    if (m.kind === 'path') { const e = curve(this.world(s, m.eye)), l = curve(this.world(s, m.look)); return (t) => { eye.fromArray(e(t, out)); aim.fromArray(l(t, out)); this.fly(); }; }
    if (m.kind === 'track') {
      // a frame of reference at the subject (ahead, up, right): as it is at the start, or going along
      const e = curve(m.eye), l = curve(m.look), at = new THREE.Vector3(), seen = new THREE.Vector3(), first = new THREE.Vector3(), goal = new THREE.Vector3(), before = new THREE.Vector3(), pace = new THREE.Vector3(), calm = new THREE.Vector3(), lead = new THREE.Vector3(); let high = 0, dx = 1, dz = 0;
      const put = (o: THREE.Vector3, p: THREE.Vector3, [a, u, r]: number[]) => o.set(p.x + dx * a - dz * r, p.y + u, p.z + dz * a + dx * r);
      return (t, dt) => {
        if (!stage.mark(m.of, mark)) { if (!eye.lengthSq()) return; this.fly(); return; }
        if (t === 0) { dx = mark.dx; dz = mark.dz; at.copy(mark.at); first.copy(mark.at); before.copy(mark.at); pace.set(mark.dx, 0, mark.dz).multiplyScalar(mark.speed ?? 0); calm.copy(pace); const s = m.soft ?? 0.25; seen.copy(mark.at).addScaledVector(pace, -s); if (m.along) at.addScaledVector(pace, -s * (m.share ?? 1)); high = seen.y; if (m.ground !== undefined) at.y = m.ground; }
        const k = 1 - Math.exp(-dt / (m.soft ?? 0.25)); seen.lerp(mark.at, k); if (m.along) { goal.copy(first).lerp(mark.at, m.share ?? 1); const y = at.y; at.lerp(goal, k); if (m.calm) at.y = y + (goal.y - y) * (1 - Math.exp(-dt / m.calm)); } if (m.calm) { high += (mark.at.y - high) * (1 - Math.exp(-dt / m.calm)); }
        // the eyes follow softly and yet do not fall behind something fast: they look ahead by as much as they lag
        if (dt > 0) { pace.lerp(lead.subVectors(mark.at, before).divideScalar(dt), 1 - Math.exp(-dt / 0.13)); calm.lerp(pace, 1 - Math.exp(-dt / 0.13)); before.copy(mark.at); } lead.copy(seen).addScaledVector(calm, m.along ? m.soft ?? 0.25 : 0);
        if (m.calm) lead.y = high; put(eye, at, e(t, out)); put(aim, lead, l(t, out)); this.fly();
      };
    }
    if (m.kind === 'road') {
      const back = curve(m.back), up = curve(m.up), high = new THREE.Vector3(); let first = true;
      return (t, dt) => {
        if (!stage.behind(back(t)[0], this.v) || !stage.mark('buggy', mark)) return; const k = first || t === 0 ? 1 : 1 - Math.exp(-dt / 0.3); first = false;
        eye.lerp(this.v.setY(this.v.y + up(t)[0]), k); high.copy(mark.at); high.y += m.aim; aim.lerp(high, t === 0 ? 1 : 1 - Math.exp(-dt / 0.22)); this.fly();
      };
    }
    if (m.kind === 'seat') {
      const turn = curve(m.turn), tilt = curve(m.tilt); let before = 0;
      return (t) => { const { cart } = stage; if (!cart) return; const a = turn(t)[0]; if (t === 0) { want.yaw = cart.car.yaw + Math.PI + a; before = a; } want.yaw += a - before; before = a; want.pitch = tilt(t)[0]; };
    }
    if (m.kind === 'own') return () => {}; // whoever plays the scene moves the body and its eyes
    // the body: walks from point to point while the eyes go their own way
    const look = curve(this.world(s, m.look)), way = this.world(s, m.way.map(([x, z]) => [0, x, 0, z] as Key)), pace = m.way.map((w) => w[2]), up = m.up && curve(m.up); let i = 0, going = 0, yaw = NaN, pitch = 0;
    return (t, dt) => {
      if (t === 0) { i = 0; going = 0; yaw = NaN; }
      aim.fromArray(look(t, out)); this.look(aim, walker.eye); const k = Number.isNaN(yaw) ? 1 : 1 - Math.exp(-dt / 0.16); if (k === 1) { yaw = want.yaw; pitch = want.pitch; } else { yaw += wrap(want.yaw - yaw) * k; pitch += (want.pitch - pitch) * k; } want.yaw = yaw; want.pitch = pitch;
      if (t <= (m.wait ?? 0)) return; if (up) want.up = up(t)[0];
      while (i < way.length && Math.hypot(way[i][1] - walker.feet.x, way[i][3] - walker.feet.z) < 0.35) i++;
      const p = way[i], goal = p ? pace[i] : 0; going += (goal - going) * (1 - Math.exp(-dt / 0.35)); const q = p ?? way[way.length - 1]; if (!q || going < 0.02) return;
      const course = Math.atan2(-(q[1] - walker.feet.x), -(q[3] - walker.feet.z)) - yaw; want.forward = Math.cos(course) * going; want.right = -Math.sin(course) * going;
    };
  }
  /** Seconds of the whole film without the dark between the shots. */
  static get seconds() { return SHOTS.reduce((n, s) => n + s.seconds, 0); }
  get shots() { return SHOTS; }
}
