import * as T from 'three/webgpu';
import { jetSound } from '../../audio/jetski';
import { CAMERA_ONLY } from '../../world/chunks';
import type { Game } from '../game';
import { seaOf } from '../fish/sea';
import { createCrowd, type People } from '../people/crowd';
import { BERTH, CG, Hull } from './hull';
import { Course, LAPS, Ride } from './circuit';
import { Craft, models } from './model';
import { Seat } from './seat';
import { hold, rider } from './rider';
import { instrument } from './dash';
import { markers } from './markers';
import { spray } from './spray';
import { openOcean } from './ocean';
import { t } from '../../world/language';

const ordinal = (n: number) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
export const blocked = (game: Game) => !!game.raid?.active;

const RECORD = 'maldives.jetski.v2';
const pad = (n: number) => String(Math.floor(n)).padStart(2, '0');
function clock(t: number) { return pad(t / 60) + '′' + pad(t % 60) + '″' + pad(t * 100 % 100); }
function record() {
  try { const t = Number(localStorage.getItem(RECORD)); if (t > 0 && Number.isFinite(t)) return t; } catch {/* session only */ }
  return Infinity;
}

export class Activity {
  readonly shapes = models();
  readonly fleet = [new Craft(this.shapes, 0)];
  readonly dash = instrument();
  private parked = new Hull();
  private sea;
  private sound = jetSound();
  private racers: ReturnType<typeof rider>[] = [];
  private solo?: People;
  private ocean?: ReturnType<typeof openOcean>;
  private shoreSpray?: ReturnType<typeof spray>;
  private raceSpray?: ReturnType<typeof spray>;
  private warm = 3;
  private restoreIsland?: () => void;
  private film?: Course;
  readonly laps = LAPS;
  lap = 1; rank = 0; speed = 0; time = 0; checkpoint = 0; wrongWay = false; boost = 0;
  turnDistance = 0; turnDirection = 0; // metres, -1 left / +1 right

  private effects?: ReturnType<typeof spray>;
  private circuit?: Course;
  private walls?: ReturnType<typeof markers>;
  private transitioning = false;
  private wait = 0;
  private split = 0;
  private result = '';
  private lastHint = 0;
  private at = new T.Vector3();
  private back = new T.Vector3();
  private stand = new T.Vector3();
  seat: Seat | null = null;
  best = record();
  ms = 0;
  constructor(private game: Game) {
    const { world } = game.ctx;
    this.sea = { ...seaOf(world), time: world.water.sampleTime };
    this.parked.place(this.sea, BERTH.x, BERTH.z, BERTH.yaw);
    const craft = this.fleet[0]; craft.root.add(this.dash.screen); craft.root.visible = false;
    craft.root.traverse(o => o.layers.set(CAMERA_ONLY));
  }

  board(race: boolean) {
    const game = this.game, { walker } = game.ctx;
    if (this.transitioning || game.vehicle || blocked(game)) return;
    this.transitioning = true; game.busy = true; this.back.copy(walker.eye);
    game.hands.items.stow();
    void game.fade(.42, () => {
      try {
        if (!game.vehicle && !blocked(game) && !game.messages.film) this.begin(race);
      } finally { this.transitioning = false; game.busy = false; }
    });
  }
  private begin(race: boolean) {
    const game = this.game, { world, input } = game.ctx;
    const ocean = race ? this.ocean ??= openOcean(game) : null, scene = ocean?.scene ?? game.ctx.scene;
    const course = race ? (this.circuit ??= new Course()) : null;
    const ride = new Ride(ocean?.sea ?? this.sea, course, course ? undefined : (x, z) => {
      if (world.field.at(x, z) < -9) return -10;
      // Includes jetties and moored launches.
      return world.physics.floor(x, z, 2.5);
    });
    this.effects = ocean ? this.raceSpray ??= spray(world.tier.water, true) : this.shoreSpray ??= spray(world.tier.water);
    this.effects.reset();
    for (const m of this.effects.meshes) { m.visible = true; scene.add(m); }
    if (course && ocean) {
      this.walls ??= markers(course, world.tier.water);
      this.walls.visible = true; scene.add(this.walls);
      const { yaw, pitch } = input.intent, hand = game.hands.mesh.mesh, shadow = hand.receiveShadow;
      const { camera } = game.ctx, eye = camera.position.clone(), view = camera.quaternion.clone();
      const shown = hand.visible, pose = hand.matrix.clone();
      const parked = this.fleet[0].root, parent = parked.parent, index = parent?.children.indexOf(parked);
      const previous = world.den, mode = game.mode;
      this.restoreIsland = () => {
        world.den = previous; game.isolated = null; game.mode = mode; hand.receiveShadow = shadow;
        hand.visible = shown; hand.matrix.copy(pose); hand.matrixWorld.copy(pose);
        camera.position.copy(eye); camera.quaternion.copy(view); camera.updateMatrixWorld();
        input.intent.yaw = yaw; input.intent.pitch = pitch;
        if (parent && index !== undefined) {
          parent.add(parked); parent.children.pop(); parent.children.splice(index, 0, parked);
          this.wait = 0; this.update(0, true);
        }
      };
      hand.receiveShadow = false;
      world.den = ocean.draw;
      const key = this.key.bind(this);
      game.isolated = { audio: ocean.audio, update: dt => this.update(dt, false), key };
      game.mode = { key, allows: () => false, held: t('请先结束比赛', 'Finish the race first'), quit: () => () => this.leave(true),
        keys: [['W / S', t('加速 / 刹车', 'Accelerate / brake')], ['A / D', t('转向', 'Steer')], ['V', t('切换视角', 'Change view')], ['R', t('重赛', 'Restart race')], ['E', t('返回泊位', 'Back to the berth')]] };
    }
    const existing = (game.systems.find(s => 'crowd' in s) as { crowd: People } | undefined)?.crowd;
    const crowd = ocean?.crowd ?? existing ?? (this.solo ??= createCrowd(game) as People);
    for (const { id } of ride.field) {
      if (!this.fleet[id]) {
        const craft = new Craft(this.shapes, id); craft.root.traverse(o => o.layers.set(CAMERA_ONLY));
        this.fleet.push(craft);
      }
      const craft = this.fleet[id];
      craft.shell.receiveShadow = craft.bar.receiveShadow = !race;
      scene.add(craft.root);
      this.racers.push(rider(crowd, this.fleet[id], id));
    }
    this.seat = new Seat(game, ride); game.vehicle = this.seat;
    this.reset();
  }
  private reset() {
    this.wait = 0; this.split = 0; this.result = ''; this.lastHint = 0;
    const race = this.seat?.ride.course;
    this.game.setHint('jetski-help', null);
    this.game.setHint('jetski-help', t('W 加速　S 刹车　AD 转向　V 视角', 'W accelerate\u2003S brake\u2003AD steer\u2003V view') + (race ? t('　R 重赛', '\u2003R restart') : '') + t('　E 返回泊位', '\u2003E back to the berth'), { area: 'help', priority: 70, seconds: 6 });
  }
  private leave(returning: boolean) {
    const seat = this.seat; if (!seat) return;
    const { game } = this, { walker, world, input } = game.ctx;
    this.sound.stop(); seat.restore();
    if (game.vehicle === seat) game.vehicle = null;
    this.seat = null;
    for (const r of this.racers) r.remove();
    this.racers.length = 0; if (!this.restoreIsland) this.solo?.update(0);
    for (const c of this.fleet) { c.root.visible = false; c.root.removeFromParent(); }
    for (const m of this.effects!.meshes) { m.visible = false; m.removeFromParent(); }
    if (this.walls) { this.walls.visible = false; this.walls.removeFromParent(); }
    if (this.restoreIsland) {
      for (const c of this.fleet) c.shell.receiveShadow = c.bar.receiveShadow = true;
      this.restoreIsland(); this.restoreIsland = undefined;
    } else world.light.shadows.cast('jetski', null);
    for (const key of ['jetski', 'jetski-help', 'jetski-warn']) game.setHint(key, null);
    if (returning && !seat.ride.course) {
      walker.place(this.back, true); input.intent.pitch = -.19;
      input.intent.yaw = Math.atan2(this.back.x - BERTH.x, this.back.z - BERTH.z);
    }
  }
  // ---------------------------------------------------------------- the film
  private show: Ride | null = null;
  /** While false the riders wait where they are: the film has not begun its shot. */
  rolling = false;
  /**
   * `riders` craft at full speed on the course round the outer reef, from `m` metres after its start, each driven by the
   * same rider who otherwise races against the player. Nobody sits in the player's place: the film looks on from outside.
   */
  perform(m: number, riders: number, race = false, ahead = 3) {
    this.strike(); const { game } = this, { world } = game.ctx, ocean = race ? (this.ocean ??= openOcean(game)) : null, scene = ocean?.scene ?? game.ctx.scene, course = race ? (this.circuit ??= new Course()) : (this.film ??= new Course(true)), ride = (this.show = new Ride(ocean?.sea ?? this.sea, course)), crowd = ocean?.crowd ?? (game.systems.find(s => 'crowd' in s) as { crowd: People } | undefined)?.crowd ?? (this.solo ??= createCrowd(game) as People);
    ride.field.length = Math.max(1, Math.min(riders, 5)); ride.time = 5; this.rolling = false; this.truth = [];
    for (const r of ride.field) {
      r.m = m + [0, -9, -5, -16, -21][r.id]; r.side = [0, 6.5, -6, -2, 9][r.id]; const p = course.at(r.m, r.side), b = r.boat; b.place(this.sea, p.x, p.z, p.yaw); course.at(r.m, 0, r.track);
      b.vx = -Math.sin(p.yaw) * 19; b.vz = -Math.cos(p.yaw) * 19; b.power = 1;
      if (!this.fleet[r.id]) { const craft = new Craft(this.shapes, r.id); craft.root.traverse(o => o.layers.set(CAMERA_ONLY)); this.fleet.push(craft); }
      if (!this.fleet[r.id].root.parent) scene.add(this.fleet[r.id].root); this.racers.push(rider(crowd, this.fleet[r.id], r.id));
    }
    this.effects = race ? this.raceSpray ??= spray(world.tier.water, true) : this.shoreSpray ??= spray(world.tier.water); this.effects.reset(); for (const q of this.effects.meshes) { q.visible = true; if (!q.parent) scene.add(q); }
    if (ocean) { this.walls ??= markers(course, world.tier.water); this.walls.visible = true; scene.add(this.walls); for (const c of this.fleet) c.shell.receiveShadow = c.bar.receiveShadow = false; const before = world.den; world.den = ocean.draw; this.closeOcean = () => { world.den = before; this.walls!.visible = false; this.walls!.removeFromParent(); for (const c of this.fleet) c.shell.receiveShadow = c.bar.receiveShadow = true; }; }
    for (let t = 0; t < ahead; t += 1 / 60) this.ride(1 / 60); return ride.me.boat;
  }
  /**
   * The physics moves in steps of 1/120 s. A recording looks more often than that, so between two steps every craft is shown
   * where its speed has carried it since; its true state is put back before the next step.
   */
  private truth: number[][] = []; private closeOcean: (() => void) | null = null;
  private ride(dt: number) {
    const r = this.show!, { me } = r, b = r.field.map(q => q.boat);
    this.truth.forEach((t, i) => { [b[i].x, b[i].y, b[i].z, b[i].yaw, b[i].pitch, b[i].roll] = t; });
    me.drive(r.course!, r.field, r.time); r.update(dt, me.gas, me.helm); const h = r.ahead;
    this.truth = b.map(q => [q.x, q.y, q.z, q.yaw, q.pitch, q.roll]);
    for (const q of b) { q.x += q.vx * h; q.y += q.vy * h; q.z += q.vz * h; q.yaw += q.turn * h; q.pitch += q.pitchRate * h; q.roll += q.rollRate * h; }
    this.effects!.update(r, dt);
  }
  private play(dt: number) {
    const r = this.show!, { me } = r, { camera, world } = this.game.ctx; if (this.rolling) this.ride(dt);
    for (const q of r.field) { const c = this.fleet[q.id], d = camera.position.distanceTo(this.at.set(q.boat.x, q.boat.y, q.boat.z)) / camera.zoom / world.tier.lod; c.root.visible = true; c.pose(q.boat, d < 14 ? 2 : d < 40 ? 1 : 0); this.racers[q.id].update(q.boat, true, true); }
    const b = me.boat; this.dash.update(b); if (this.rolling) this.sound.update(b.power, b.speed, b.slam, b.dry);
    if (this.closeOcean) { this.walls!.update(camera.position, false); this.ocean!.crowd.update(dt); return; }
    const { shell, bar } = this.fleet[0]; world.light.shadows.cast('jetski', { at: this.at.set(b.x, b.y, b.z), meshes: [shell, bar], weight: 4 });
  }
  strike() {
    if (!this.show) return; this.show = null; this.rolling = false; this.sound.stop(); for (const r of this.racers) r.remove(); this.racers.length = 0; this.solo?.update(0);
    for (const c of this.fleet) { c.root.visible = false; c.root.removeFromParent(); } for (const m of this.effects!.meshes) { m.visible = false; m.removeFromParent(); } this.game.ctx.world.light.shadows.cast('jetski', null); this.closeOcean?.(); this.closeOcean = null;
  }
  key(code: string, down: boolean) {
    const seat = this.seat;
    if (!seat) return this.transitioning && (code.startsWith('Digit') || ['KeyE', 'KeyF', 'KeyP', 'KeyT'].includes(code));
    if (code === 'KeyV') { if (down) { seat.chase = !seat.chase; seat.centre(); } return true; }
    if (code === 'KeyR' && seat.ride.course) {
      if (down) { seat.reset(new Ride(seat.ride.sea, seat.ride.course)); this.effects?.reset(); this.reset(); }
      return true;
    }
    if (code === 'KeyE') {
      if (down) {
        if (seat.ride.me.boat.speed < 1.35 || seat.ride.me.finish) this.leave(true);
        else this.game.setHint('jetski-warn', t('按 S 减速至 5 公里/小时以下，再按 E 返回', 'Press S to slow below 5 km/h, then E to head back'), { seconds: 3, priority: 98 });
      }
      return true;
    }
    return ['KeyP', 'KeyF', 'KeyH'].includes(code) || code.startsWith('Mouse') || code.startsWith('Digit');
  }
  private hud(dt: number, ride: Ride) {
    const { me, course } = ride, b = me.boat, game = this.game;
    if (me.passed !== this.split && !me.finish) {
      this.split = me.passed;
      const marker = this.split % 4;
      game.setHint('jetski-warn', (marker ? t('通过检查点 ', 'Checkpoint ') + marker : t('最后一圈', 'Final lap')) + '　' + clock(ride.time), { area: 'warning', priority: 81, seconds: 1.8 });
    }
    if (me.finish && !this.result) {
      const prize = [0, 32, 22, 16, 10, 6][me.rank];
      const payment = game.economy?.credit(prize);
      const pb = me.finish < this.best;
      if (pb) {
        this.best = me.finish;
        try { localStorage.setItem(RECORD, String(me.finish)); } catch {/* session only */ }
      }
      this.lastHint = 0; this.result = t('第 ' + me.rank + ' 名', ordinal(me.rank) + ' place') + '　' + clock(me.finish) + '　' + (pb ? t('新纪录', 'New record') : t('最佳 ', 'Best ') + clock(this.best)) + (payment === null ? t('　+' + prize + ' 贝币', '\u2003+' + prize + ' cowries') : '');
      game.setHint('jetski-help', t('R 重赛　E 返回泊位', 'R restart\u2003E back to the berth'), { area: 'help', priority: 84 });
    }
    if ((this.lastHint -= dt) > 0) return;
    this.lastHint = .08;
    const speed = this.seat?.chase && !this.result ? Math.round(b.speed * 3.6) : undefined;
    const lap = Math.min(LAPS, Math.floor(me.passed / 4) + 1);
    const text = this.result || (course ? t('名次 ', 'Position ') + ride.position + ' / ' + ride.field.length + t('　圈数 ', '\u2003Lap ') + lap + ' / ' + LAPS + '　' + clock(Math.max(0, ride.time)) : t('自由骑行', 'Free ride'));
    const wrong = course && me.wrong; // there is no direction in free riding
    const warning = wrong ? t('逆行，请掉头', 'Wrong way. Turn round') : b.grounded ? t('搁浅了，按 S 倒车', 'Aground. Press S to reverse') :
      course && ride.time < .85 ? (ride.time < 0 ? t('准备　', 'Ready\u2003') + Math.ceil(-ride.time) : t('出发！', 'Go!')) : undefined;
    const before = game.messages.areas.get('race');
    if (before?.warning !== warning) {
      if (warning) {
        game.setHint('jetski-warn', warning, { area: 'warning', seconds: 3 });
        if (wrong || b.grounded) game.messages.remind('jetski-help');
      } else if (game.messages.areas.get('warning')?.text === before?.warning) game.setHint('jetski-warn', null);
    }
    game.setHint('jetski', text, { area: 'race', speed, warning, progress: course && !this.result ? Math.min(1, Math.max(0, me.m / (course.length * LAPS))) : undefined });
    if (!this.seat?.warm) game.guide('jetski');
  }
  update(dt: number, near: boolean) {
    const { game, seat } = this, { world } = game.ctx;
    if (this.show) { this.play(dt); this.solo?.update(dt); return; }
    if (!seat && this.warm > 0) {
      // Upload every parked LOD during the loading screen.
      const c = this.fleet[0], warm = --this.warm;
      if (!c.root.parent) game.ctx.scene.add(c.root);
      c.root.visible = true; c.pose(this.parked, warm as 0 | 1 | 2);
      c.root.traverse(o => { o.frustumCulled = false; }); this.dash.update(this.parked); return;
    }
    if (!seat && this.warm === 0) {
      this.warm--; this.fleet[0].root.traverse(o => { o.frustumCulled = true; });
    }
    if (!seat) {
      const boat = this.fleet[0], show = near && !blocked(game);
      if (!show && !boat.root.visible) return;
      boat.root.visible = show;
      if (!show) { boat.root.removeFromParent(); return; }
      if (!boat.root.parent) game.ctx.scene.add(boat.root);
      const b = this.parked, d = game.ctx.camera.position.distanceTo(this.at.set(b.x, 0, b.z));
      if (d > 12 && (this.wait -= dt) > 0) return;
      this.wait = .13;
      b.y = this.sea.height(b.x, b.z, world.water.surface.time) + CG;
      this.dash.update(b); this.dash.screen.visible = d < 9;
      boat.pose(b, d < 9 ? 2 : d < 26 ? 1 : 0); return;
    }
    if (game.vehicle !== seat || blocked(game)) { this.leave(false); return; }
    const start = performance.now(), ride = seat.ride, b = ride.me.boat;
    if (!ride.course && world.field.at(b.x, b.z) > -9) {
      this.stand.set(b.x, b.y - CG, b.z);
      if (world.physics.push(this.stand, -.32, 1.72, .87, true) > .001) {
        b.x = this.stand.x; b.z = this.stand.z; b.vx = b.vz = 0;
      }
    }
    for (const r of ride.field) {
      const c = this.fleet[r.id], distance = Math.hypot(b.x - r.boat.x, b.z - r.boat.z), d = distance / world.tier.lod;
      c.root.visible = distance < 190;
      c.pose(r.boat, seat.warm ? (seat.warm % 3) as 0 | 1 | 2 : d < 9 ? 2 : d < 29 ? 1 : 0);
      this.racers[r.id].update(r.boat, c.root.visible && (!!r.id || seat.chase || seat.warm > 0), d < 32);
    }
    if (ride.course && this.ocean) {
      const { crowd, audio } = this.ocean;
      this.walls!.update(seat.eye, !!seat.warm);
      crowd.force.detail = seat.warm ? seat.warm % 3 : undefined;
      crowd.update(dt);
      audio.dt = dt; audio.speed = b.speed; audio.night = world.time.night ?? 0;
      seat.eye.toArray(audio.position); this.at.set(0, 0, -1).applyQuaternion(seat.view).toArray(audio.forward);
    } else this.solo?.update(dt);
    this.dash.screen.visible = true; this.dash.update(b);
    if (ride.course || !seat.chase) hold(game.hands, this.fleet[0], b);
    this.effects!.update(ride, dt);
    this.sound.update(b.power, b.speed, b.slam, b.dry);
    this.speed = b.speed * 3.6; this.time = ride.me.finish || ride.time; this.rank = ride.course ? ride.position : 0;
    this.checkpoint = ride.me.passed; this.lap = Math.min(LAPS, 1 + Math.floor(this.checkpoint / 4));
    this.wrongWay = !!ride.course && ride.me.wrong; this.boost = ride.assist;
    this.turnDirection = this.turnDistance = 0;
    if (ride.course && !ride.me.finish) {
      const { course } = ride, m = course.local(ride.me.m);
      const turn = course.turns.find(t => t.end >= m);
      this.turnDistance = turn ? Math.max(0, turn.m - m) : course.length - m + course.turns[0].m;
      this.turnDirection = (turn ?? course.turns[0]).direction;
    }
    this.hud(dt, ride);
    const { shell, bar } = this.fleet[0];
    if (!ride.course) world.light.shadows.cast('jetski', { at: this.at.set(b.x, b.y, b.z), meshes: [shell, bar], weight: 4 });
    this.ms = performance.now() - start + seat.ms;
  }
}
