import * as T from 'three/webgpu';
import type { Game, Mode } from '../game';
import { CAMERA_ONLY } from '../../world/chunks';
import { chosen } from '../../world/settings';
import { now } from '../../world/daylight';
import { Shade } from '../fish/shadows';
import { ray, portrait } from './ray';
import { OUT, BACK, BOARD, SCENE, ease, sample, sites, chest } from './route';
import { patrol, circle, feeding, lap } from './patrol';
import { plankton } from './lamp';
import { Dive, note } from './scene';
import { deepWater } from './deep';
import { life } from './life';
import { wreck } from './wreck';
import { t, t as say } from '../../world/language';

const V = T.Vector3, { sin, cos, PI } = Math;
type Phase = 'idle' | 'board' | 'out' | 'scene' | 'back' | 'wait';

class Passage {
  readonly mode = 'ride';
  readonly eye = new V();
  readonly view = new T.Quaternion();
  heading = 0;
  place() { this.leave(); }
  update() { } // Advanced as a game system, once, before the hands.
  private start = new V();
  private forward = new V();
  private towards = new V();
  private from = new T.Quaternion();
  private bag?: Game['messages']['bag'];
  private latch = false;
  private hold = 0;
  private skipping = false;
  private next = 210;
  private warm = 2;
  private lastBeat = -1;
  private lastCall = 0;
  private home = new T.Quaternion();
  private alongside = 0;
  private cruise = 0;
  private resumeFeed = 0;
  private side = new V();
  private readonly glow;
  lamp = false;
  private readonly deep = new T.Group();
  private hover = new V();
  private readonly low = chosen.tier === 'low';
  private readonly shadow = new Shade(now.time, 3);
  readonly animal;
  private readonly water;
  private draw = () => {
    try { this.water.draw(); } catch (e) { this.rescue(e); }
  };
  readonly ship;
  readonly sea;
  readonly dive: Dive;
  readonly root = new T.Group();
  readonly stop: Mode = {
    held: t('金鳐正在带你潜游', 'The golden ray is carrying you'), allows: () => false, quit: () => null,
    keys: [[t('鼠标', 'Mouse'), t('环顾四周', 'Look around')], ['E', t('靠岸后下来', 'Get off at the shore')]],
    key: (code, down) => {
      if (code === 'Escape') { this.latch = false; return false; }
      if (code === 'KeyB' && this.phase === 'wait') return false;
      if (code === 'KeyE') {
        if (down && this.phase === 'wait') this.leave();
        else this.latch = down && this.phase === 'scene' && this.dive.repeat;
      }
      return true;
    },
  };
  phase: Phase = 'idle';
  t = 0;
  clock = 0;
  site = 0;
  present = true;
  constructor(private game: Game) {
    const { scene, walker } = game.ctx;
    this.ship = wreck(game.ctx.world.field);
    this.sea = life(game.ctx.world.field, this.low);
    this.water = deepWater(game);
    this.deep.add(this.sea.all, this.water.group);
    this.dive = new Dive(game, this.low);
    this.deep.add(this.ship.group, this.dive.box.group, this.dive.bottle.group);
    this.glow = plankton(game, this.low);
    this.animal = ray(this.glow);
    this.root.add(this.glow.group, this.animal.body, this.shadow.mesh, this.deep);
    this.root.traverse(o => { o.layers.set(CAMERA_ONLY); o.frustumCulled = false; });
    scene.add(this.root);
    this.site = Number(walker.eye.distanceToSquared(sites[0]) > walker.eye.distanceToSquared(sites[1]));
    try {
      const key = 'maldives.golden.visit';
      if (localStorage.getItem(key)) this.change();
      localStorage.setItem(key, '1');
    } catch { /* session only */ }
    const fish = game.fishPortrait, image = portrait();
    game.fishPortrait = id => id === 'golden' ? image : fish?.(id);
    for (const x of [-4.84, -2.7, 0, 2.7, 4.84]) {
      const position = new V();
      this.offers.push({ x, position });
      game.interactions.add({
        id: 'manta', position, radius: Math.abs(x) > 4 ? 5.75 : 3.65, prompt: () => this.allowed() && this.animal.body.visible ? t('趴上去', 'Climb on') : null,
        act: () => { if (this.allowed()) this.board(); }
      });
    }
  }
  private offers: { x: number; position: T.Vector3 }[] = [];

  private allowed() {
    const g = this.game, w = g.ctx.walker;
    return !this.animal.lit.value && this.alongside > .64 && this.present && this.root.visible && !g.vehicle && !g.mode && !g.raid?.active && !g.messages.film && !g.busy && !g.choosing && !g.inventoryOpen &&
      !w.pool && w.mode !== 'fly' && g.hands.available(1, 40) && g.hands.available(-1, 40);
  }
  private change() {
    this.resumeFeed = this.cruise = this.alongside = 0;
    this.site = Number(Math.random() < .5);
    this.present = Math.random() < .88;
    this.next = 180 + Math.random() * 140;
  }
  private board() {
    const { game: g } = this, { input, camera } = g.ctx;
    g.hands.items?.stow(); g.seeSpecies?.('golden');
    this.start.copy(camera.position); this.eye.copy(this.start);
    this.from.copy(camera.quaternion); this.view.copy(this.from);
    this.hover.copy(this.animal.body.position);
    this.home.copy(this.animal.body.quaternion);
    g.ctx.world.sound.state.vehicle = undefined;
    input.intent.yaw = 0; input.intent.pitch = -.25;
    this.latch = this.skipping = false; this.hold = this.t = this.lastCall = 0;
    // A click on a reward card must wait for the surface, just like B.
    this.bag = g.messages.bag; g.messages.bag = undefined;
    this.dive.begin(); this.phase = 'board'; g.vehicle = this; g.mode = this.stop;
    g.guide('金鳐', [{ text: t('趴稳，让它带你走。移动鼠标环顾四周，回到岸边后按 E 下来。', 'Hold tight and let him take you. Move the mouse to look around; back at the shore, press E to get off.') }]);
  }
  private leave() {
    const { game: g } = this, { walker, input } = g.ctx;
    if (g.ctx.world.den === this.draw) g.ctx.world.den = null;
    this.water.group.visible = false;
    if (this.bag) { g.messages.bag = this.bag; this.bag = undefined; }
    if (g.vehicle === this) g.vehicle = null;
    if (g.mode === this.stop) g.mode = null;
    this.cruise = this.phase === 'wait' ? this.t : 0;
    // Finish the current turn upright after the swimmer slides off.
    this.resumeFeed = this.cruise - this.cruise % (2 * lap) + lap;
    this.alongside = 0;
    this.phase = 'idle'; this.next = 180; this.t = 0;
    g.setHint('manta', null); g.setHint('manta.skip', null);
    const p = this.animal.body.position.clone();
    if (p.distanceToSquared(sites[this.site]) > 24 ** 2) p.copy(sites[this.site]);
    p.x += p.x > sites[this.site].x ? -5.8 : 5.8;
    walker.place(p.setY(.12), true); walker.toggleSwim();
    input.intent.yaw = p.x < this.animal.body.position.x ? -PI / 2 : PI / 2; input.intent.pitch = -.19; input.clear();
  }

  private idle(dt: number) {
    const { game: g, animal: a } = this, { walker, world, camera } = g.ctx;
    const t = this.clock, eye = walker.eye, p = a.body.position;
    const active = this.lamp && now.name === 'night' && !g.raid?.active;
    const lit = active && camera.position.distanceToSquared(feeding) < 94 ** 2;
    this.glow.update(lit, t);
    a.lit.value = Number(lit); a.curl.value = 0;
    this.root.visible = false;
    if (lit) {
      this.alongside = 0;
      const q = circle(t);
      p.copy(q.p); this.heading = q.yaw;
      a.body.rotation.set(q.pitch, q.yaw, q.roll, 'YXZ');
    } else {
      if (active || g.vehicle || g.mode || g.raid?.active || g.messages.film || g.busy) return;
      if ((this.next -= dt) < 0 && sites.every(s => s.distanceToSquared(camera.position) > 85 ** 2 || camera.getWorldDirection(this.forward).dot(this.towards.subVectors(s, camera.position)) < -9)) this.change();
      const base = sites[this.site];
      if (!this.present || camera.position.distanceToSquared(base) > 73 ** 2) return;
      const q = patrol(this.site, this.cruise, this.cruise < this.resumeFeed);
      a.curl.value = q.feed;
      const near = walker.mode !== 'fly' && !q.feed && Math.min(eye.distanceTo(q.p),
        this.alongside ? eye.distanceTo(p) : Infinity) < (this.alongside ? 10 : 8.4);
      if (!this.alongside || this.side.distanceToSquared(base) > 24 ** 2) this.side.copy(q.p);
      this.alongside = T.MathUtils.clamp(this.alongside + dt * (near ? .42 : -.19), 0, 1);
      const u = ease(0, 1, this.alongside);
      this.cruise += dt * (1 - u);
      const x = T.MathUtils.clamp(eye.x - base.x, -7, 7);
      const z = T.MathUtils.clamp(eye.z - base.z + 2.2, 0, 16);
      this.towards.set(base.x + x + 1.28 * sin(.31 * t), -.67 + .087 * sin(.81 * t), base.z + z + .28 * sin(.62 * t));
      if (near) this.side.lerp(this.towards, 1 - Math.exp(-dt * 1.34));
      p.lerpVectors(q.p, this.side, u);
      const yaw = -PI / 2 + .18 * sin(.31 * t);
      this.heading = q.yaw + u * Math.atan2(sin(yaw - q.yaw), cos(yaw - q.yaw));
      a.body.rotation.set(q.pitch * (1 - u), this.heading, q.roll * (1 - u) + .036 * sin(t) * u, 'YXZ');
    }
    this.root.visible = true;
    const distance = eye.distanceTo(p);
    if (distance < 6 && walker.mode !== 'fly' && !g.inventoryOpen) g.seeSpecies?.('golden');
    this.motion(distance, false);
    const beat = Math.floor((a.phase.value - 3.04) / (2 * PI));
    for (const { x, position } of this.offers) {
      const r = Math.abs(x) / 5, z = r > .8 ? .85 : 0, phase = a.phase.value - 1.65 * r - z * .3;
      const y = (sin(phase) + .19 * sin(phase * 2)) * r * r * a.swing.value;
      position.set(x, y + .42 * (1 - r), z).applyQuaternion(a.body.quaternion).add(p);
      if (r > .8 && this.lastBeat !== beat && position.y > -.09 && distance < 30) {
        world.water.disturb(position.x, position.z, .52, 1.1, 0);
        world.sound.play('splashOut', { position: position.toArray(), strength: .14 });
      }
    }
    this.lastBeat = beat;
  }

  private shown = false;
  /** For the film: the animal alone at a place in the sea, looking towards another; null ends it. */
  perform(at: T.Vector3 | null, ahead?: T.Vector3, dt = 0, beat = 1) {
    const { animal: a } = this; this.shown = !!at; if (!at) { this.root.visible = false; return; }
    this.clock += dt * (beat - 1); const f = this.forward.subVectors(ahead!, at).normalize(), yaw = Math.atan2(-f.x, -f.z), turn = Math.atan2(sin(yaw - this.heading), cos(yaw - this.heading));
    this.root.visible = true; a.curl.value = a.lit.value = 0; a.body.position.copy(at); this.heading = yaw; a.body.rotation.set(Math.asin(f.y) + .013 * sin(this.clock * 1.28), yaw, dt ? T.MathUtils.clamp(turn / dt * .5, -.3, .3) : 0, 'YXZ'); this.motion(0, true);
  }

  private motion(d: number, ride: boolean) {
    const { animal: a, clock: t, shadow } = this, p = a.body.position;
    const level = d < (this.low ? 9 : 15) ? 2 : d < 34 ? 1 : 0;
    a.levels.forEach((o, i) => o.visible = i === level);
    const power = .56 + .44 * cos(.53 * t - 1.65);
    a.phase.value = t * 1.28 + .59 * sin(.64 * t);
    a.swing.value = (ride ? .51 + .61 * ease(1.5, 4, -p.y) : .85) * (.4 + .6 * power);
    shadow.begin();
    if (d < 32) {
      const ground = this.game.ctx.world.field.at(p.x, p.z);
      const contact = ride ? ease(10, 21, p.distanceTo(chest)) : 1;
      if (contact && p.y - ground < 4) shadow.add(p.x, ground + .055, p.z, this.heading, 10, 4.5, .64 * contact, .4);
    }
    shadow.end();
  }

  private ride(dt: number) {
    const { game: g, animal: a } = this, { input, world } = g.ctx;
    if (g.vehicle !== this || g.mode !== this.stop) { this.leave(); return; }
    // The buggy system ran earlier and may have found a cart back at the landing.
    world.sound.state.vehicle = undefined;
    const i = input.intent;
    if (this.phase === 'scene' && this.dive.repeat) {
      this.hold = this.latch ? this.hold + dt : 0;
      if (this.hold > .76) this.skipping = true;
      g.setHint('manta.skip', say('按住 E 跳过', 'Hold E to skip'), { area: 'help', priority: 90, progress: this.hold / .76 });
    }
    this.t += dt * (this.skipping ? 12 : 1);
    if (this.phase === 'board' && this.t >= BOARD) { this.phase = 'out'; this.t -= BOARD; }
    if (this.phase === 'out' && this.t >= OUT) { this.phase = 'scene'; this.t -= OUT; this.lastCall = 0; }
    if (this.phase === 'scene' && this.t >= SCENE) {
      this.dive.award(); this.dive.props(SCENE);
      this.phase = 'back'; this.t = 0; this.lastCall = 0;
      this.skipping = false; this.latch = false; g.setHint('manta.skip', null);
    }
    if (this.phase === 'back' && this.t >= BACK) { this.phase = 'wait'; this.t = 0; g.setHint('manta', say('E  下来', 'E  Get off'), { area: 'focus', priority: 92 }); }
    const { phase, t } = this, back = phase === 'back' || phase === 'wait';
    const state = sample(this.site, phase === 'board' ? 0 : phase === 'scene' ? OUT : phase === 'wait' ? BACK : t, back);
    const board = phase === 'board' ? ease(0, BOARD, t) : 1;
    const { p } = state;
    let { yaw, pitch, roll } = state;
    if (phase === 'wait') {
      const loop = patrol(this.site, t, true), u = ease(0, 4, t);
      p.copy(loop.p);
      yaw += u * Math.atan2(sin(loop.yaw - yaw), cos(loop.yaw - yaw));
      pitch *= 1 - u; roll = .46 * loop.roll * u;
    }
    p.y += .042 * sin(this.clock * 1.28);
    if (back && state.k < .027) {
      const surface = world.water.surface.height(p.x, p.z);
      p.y = T.MathUtils.lerp(p.y, surface - .555, 1 - ease(0, .027, state.k));
    }
    // Join the course from the actual boarding point as speed builds.
    if (phase === 'board' || phase === 'out' && t < 9) {
      const origin = sites[this.site], blend = phase === 'board' ? 1 : 1 - ease(0, 9, t);
      const drift = .76 * (phase === 'board' ? t / BOARD : 1);
      p.x += (this.hover.x - origin.x + drift) * blend;
      p.z += (this.hover.z - origin.z) * blend;
      p.y = T.MathUtils.lerp(this.hover.y, p.y, board);
    }
    a.body.position.copy(p);
    a.body.rotation.set(pitch + .013 * sin(this.clock * 1.28), yaw, roll, 'YXZ');
    if (board < 1) a.body.quaternion.slerp(this.home, 1 - board);
    this.heading = a.body.rotation.y;
    this.water.manta.value.copy(a.body.position);
    this.motion(0, true);
    const beat = Math.floor((a.phase.value - 3.04) / (2 * PI));
    if (beat !== this.lastBeat && p.y < -2 && a.swing.value > .66)
      world.sound.play('mantaWing', { strength: .095 * a.swing.value });
    this.lastBeat = beat;
    if (!this.lastCall && phase === 'out' && !this.site && t >= 45 && t < 51 && p.y < -8) {
      this.lastCall = 1; world.sound.play('deepCall', { strength: .09 });
    }
    if (!this.lastCall && phase === 'scene' && t > 3.67) {
      this.lastCall = 1; world.sound.play('wreck', { strength: .19 });
    }
    i.yaw = T.MathUtils.clamp(i.yaw, -2.28, 2.28); i.pitch = T.MathUtils.clamp(i.pitch, -1.23, 1.32);
    const scene = phase === 'scene' ? t : 0;
    if (scene) { i.yaw *= Math.exp(-dt * 2.1); i.pitch = -.25 + (i.pitch + .25) * Math.exp(-dt * 2.1); }
    this.eye.set(0, .708 + .009 * sin(this.clock * 1.28), -.93).applyQuaternion(a.body.quaternion).add(a.body.position);
    this.view.copy(a.body.quaternion).multiply(new T.Quaternion().setFromEuler(new T.Euler(i.pitch, i.yaw, 0, 'YXZ')));
    if (board < 1) {
      const height = this.eye.y;
      this.eye.lerp(this.start, 1 - board);
      if (this.start.y > -.4) this.eye.y = T.MathUtils.lerp(this.start.y, height, ease(.08, 1.34, t));
      else this.eye.y += (.35 + Math.max(0, -this.start.y) * .8) * sin(PI * board);
      this.view.slerp(this.from, 1 - board);
    }
    if (scene) this.dive.swim(scene, this.eye, this.view);
    if (phase === 'wait' && this.bag && this.eye.y > world.water.surface.height(p.x, p.z)) {
      g.messages.bag = this.bag; this.bag = undefined;
      if (!this.dive.repeat && g.story.has(note)) g.messages.bag({ kind: 'item', id: note, count: 1 });
    }
    this.dive.hands(a.body, scene, board);
    this.sea.update(this.site, state.k, this.clock, this.eye, scene, this.dive.repeat, phase === 'out' ? t : -1);
  }
  step(dt: number) {
    const { animal: a, ship, dive } = this;
    if (this.warm >= 0) {
      const level = this.warm--;
      if (level === 2) {
        // The first surface return opens the backpack, including the wallet and any old catch.
        const { messages, economy } = this.game;
        messages.picture?.('money'); messages.picture?.(note);
        for (const lot of economy?.list() ?? []) messages.picture?.(lot.id);
      }
      for (const array of [a.levels, ship.lods, ...this.sea.visitors.map(v => v.levels)]) array.forEach((m, i) => m.visible = i === level);
      this.shadow.begin(); this.shadow.add(0, -90, 0, 0, 1, 1, 1, 1); this.shadow.end();
      this.root.position.y = -100;
      if (level < 2) this.water.warm(level ? .11 : -1.6);
      return;
    }
    if (this.warm === -1) {
      this.glow.bind();
      this.warm--; this.root.position.y = 0; this.root.traverse(o => { o.frustumCulled = true; });
      this.glow.motes.frustumCulled = this.shadow.mesh.frustumCulled = false;
      this.sea.all.traverse(o => o.frustumCulled = false);
    }
    this.clock += dt;
    const riding = this.phase !== 'idle';
    // Keep the wreck, effects and cargo out of the island's matrix traversal.
    if (riding !== !!this.deep.parent) {
      if (riding) this.root.add(this.deep);
      else this.root.remove(this.deep);
    }
    if (!riding) { if (!this.shown) this.idle(dt); return; }
    this.root.visible = true; this.ride(dt);
    if (this.game.vehicle !== this) return;
    const { world } = this.game.ctx;
    const deep = this.eye.y < -.26;
    this.water.group.visible = deep;
    if (deep) world.den = this.draw;
    else if (world.den === this.draw) world.den = null;
    const d = this.eye.distanceTo(chest);
    ship.group.visible = d < 65; dive.box.group.visible = d < 30;
    dive.bottle.group.visible = d < 15 && dive.bottle.group.visible;
    if (ship.group.visible) {
      const level = d < (this.low ? 12 : 19) ? 2 : d < 35 ? 1 : 0;
      ship.lods.forEach((m, i) => m.visible = i === level);
      ship.debris.visible = ship.reef.visible = level > 0;
      if (this.phase === 'out') this.dive.props(0);
    }
  }
  late() { this.glow.late(); }
  rescue(error: unknown) {
    console.error('manta:', error);
    this.glow.update(false, 0);
    this.root.visible = false;
    if (this.phase !== 'idle') this.leave();
    this.warm = -2; this.present = false;
  }
}

export function create(game: Game) {
  const passage = new Passage(game);
  game.manta = passage;
  Object.assign((window as unknown as { island: object }).island, { manta: passage });
  return { update(dt: number) { try { passage.step(dt); } catch (e) { passage.rescue(e); } }, late() { passage.late(); } };
}
