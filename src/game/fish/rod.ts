import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { standard, items } from '../economy/items';
import { Blank, crank, reel, reelMaterial, seat } from '../economy/tackle';
import { grip } from '../hands/pose';
import { PRIORITY } from '../hands/rig';
import { CAMERA_ONLY } from '../../world/chunks';
import type { Layout } from '../../world/layout';
import { testVilla } from '../../world/walktest';
import type { Game } from '../game';
import type { Habitat } from './habitat';
import { part, type Hand, type Pose } from './hand';
import type { Hud } from './hud';
import type { Sea } from './sea';
import type { Fish, Sim } from './sim';
import { t } from '../../world/language';

const LENGTH = 2.3, LINE = 24, SAFE: [number, number] = [0.22, 0.86];
export type RodState = 'away' | 'ready' | 'charging' | 'flying' | 'waiting' | 'bite' | 'fight' | 'landed';

/**
 * Rod fishing. Rods stand in racks on jetties, decks and a boat. Hold the left button to charge a cast and let go; the float
 * lands and rides the waves; fish that are really there come for the bait, nibble and bite; then the fish is played by
 * reeling with the button while the tension stays between slack and breaking. The right button puts the rod away.
 */
export class Rod {
  state: RodState = 'away';
  /** 0..1, for the gauge and the bend of the rod. */
  power = 0; tension = 0; line = 0;
  readonly float = new THREE.Vector3(); readonly tip = new THREE.Vector3();
  hooked: Fish | null = null;
  readonly group = new THREE.Group();
  readonly racks: THREE.Vector3[] = [];
  private spool: THREE.Mesh; private crank: THREE.BufferGeometry;
  private moving = 0; private rotor = 0;
  private blank!: Blank;
  private eye = new THREE.Vector3();
  /** How far the rod is drawn back and bent; both follow the state of the game softly. */
  private drawn = 0; private loaded = 0;
  private gear = standard;
  private bait = 0;
  private winding = 0; private hub = new THREE.Vector3(); private orientation = new THREE.Quaternion(); private taut: { to: THREE.Vector3; slack: number } | null = null; private seated = new THREE.Vector3(); private drift = new THREE.Quaternion();
  private rod: THREE.Mesh; private string: THREE.Line; private bobber: THREE.Mesh; private ring: THREE.Mesh; private drops: THREE.InstancedMesh;
  private velocity = new THREE.Vector3(); private reeling = false; private pressed = 0; private clock = 0; private whip = 9;
  private nibbles = 0; private nextNibble = 0; private dip = 0; private window = 0; private waited = 0; private told = false; private biter: Fish | null = null;
  private stamina = 0; private strength = 0; private pull = 0; private phase = 0; private until = 0; private strain = 0; private slack = 0; private bearing = 0; private swing = 0; private depth = 0.5;
  private splash = 9; private splashAt = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private dir = new THREE.Vector3(); private m = new THREE.Matrix4();

  constructor(private game: Game, private sim: Sim, private habitat: Habitat, private sea: Sea, private hud: Hud, private hand: Hand, private random: () => number, layout: Layout, material: THREE.Material) {
    this.rod = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: .35 }));
    this.spool = new THREE.Mesh(new THREE.BufferGeometry(), reelMaterial());
    this.crank = this.spool.geometry;
    this.spool.layers.set(CAMERA_ONLY); this.spool.frustumCulled = this.spool.visible = false;
    this.group.add(this.spool);
    this.string = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINE * 3), 3)), new THREE.LineBasicNodeMaterial({ color: 0xf4f8f8, transparent: true, opacity: 0.75 }));
    const up = (y: number) => new THREE.Matrix4().makeTranslation(0, y, 0);
    this.bobber = new THREE.Mesh(mergeGeometries([part(new THREE.SphereGeometry(0.045, 10, 6), 0xf4f2ea, up(0)), part(new THREE.ConeGeometry(0.045, 0.1, 10), 0xe23a2a, up(0.05)), part(new THREE.CylinderGeometry(0.004, 0.004, 0.14, 4), 0x222222, up(0.16)), part(new THREE.SphereGeometry(0.012, 6, 4), 0xff7a2a, up(0.235))]), material);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    this.ring.renderOrder = 12; // over the sea, which is drawn after everything solid
    this.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 5, 3), new THREE.MeshBasicNodeMaterial({ color: 0xe8f6fa }), 10);
    for (const o of [this.rod, this.string, this.bobber, this.ring, this.drops]) { o.visible = false; o.frustumCulled = false; o.castShadow = false; o.layers.set(CAMERA_ONLY); this.group.add(o); }
    this.place(layout, material);
  }

  /** Racks: on the arrival jetty, the head of the dive jetty, some decks of water villas and a dhoni. */
  private place(layout: Layout, material: THREE.Material) {
    const world = this.game.ctx.world, physics = world.physics, probe = new THREE.Vector3(), spots: { p: THREE.Vector3; turn: number }[] = [];
    const free = (x: number, z: number, from: number, low: number, high: number) => {
      const y = physics.floor(x, z, from); if (y < low || y > high) return null;
      return physics.push(probe.set(x, y, z), 0.3, 1.6, 0.3, true) < 0.01 ? new THREE.Vector3(x, y, z) : null;
    };
    for (const [id, share] of [['arrival_jetty', 0.72], ['dive_jetty_head', 0.3], ['dive_jetty_head', 0.8], ['spa_jetty', 0.9], ['lagoon_jetty', 0.85]] as const) {
      const pier = layout.piers.find((q) => q.id === id); if (!pier) continue;
      const a = pier.points[pier.points.length - 2], b = pier.points[pier.points.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      for (const side of [1, -1]) {
        const x = a[0] + (b[0] - a[0]) * share - dz * side * (pier.width / 2 - 0.32), z = a[1] + (b[1] - a[1]) * share + dx * side * (pier.width / 2 - 0.32), p = free(x, z, pier.y + 0.6, pier.y - 0.3, pier.y + 0.3);
        if (p) { spots.push({ p, turn: Math.atan2(-dz * side, dx * side) - Math.PI / 2 }); break; }
      }
    }
    const hero = testVilla(world.placed); let nth = 0;
    for (const v of world.placed) {
      const villa = /water_villa|sunset_suite/.test(v.item.asset), boat = v.item.id === 'dhoni_1';
      if (!(boat || (villa && (v === hero || nth++ % 5 === 0)))) continue;
      const [w, d] = v.asset.meta.footprint; let found: THREE.Vector3 | null = null;
      // a free spot on the open deck: the front corners of a villa, the after deck of a boat
      const tries: [number, number][] = boat ? [[1.1, -4], [-1.1, -4], [1.1, -2], [-1.1, -2], [1.1, 0], [0, -5]] : [[w / 2 - 0.9, d / 2 - 0.7], [-w / 2 + 0.9, d / 2 - 0.7], [w / 2 - 2.2, d / 2 - 0.7], [-w / 2 + 2.2, d / 2 - 0.7], [0, d / 2 - 0.7], ...[1.3, 1.9, 2.6, 3.3].flatMap((back): [number, number][] => [-w / 2 + 0.9, -w / 2 + 2.2, -w / 2 + 3.6, 0, 1.4].map((x) => [x, d / 2 - back]))]; // the corner with the pool is water now, not a floor
      for (const [x, z] of tries) { probe.set(x, 0, z).applyMatrix4(v.matrix); found = free(probe.x, probe.z, boat ? 2.2 : 3, boat ? 0.6 : 1.5, boat ? 1.3 : 2); if (found) break; }
      if (found) spots.push({ p: found, turn: v.item.angle + (boat ? Math.PI / 2 : 0) });
    }
    if (!spots.length) return;
    const wood = 0x8a5a3a, shaft = 0x26323a, m = new THREE.Matrix4();
    const lean = (x: number) => new THREE.Matrix4().makeRotationX(-0.16).setPosition(x, 1.1, -0.12);
    const geometry = mergeGeometries([
      part(new THREE.BoxGeometry(0.62, 0.05, 0.3), wood, m.makeTranslation(0, 0.025, 0)), part(new THREE.BoxGeometry(0.05, 0.95, 0.05), wood, new THREE.Matrix4().makeTranslation(-0.28, 0.5, 0.08)), part(new THREE.BoxGeometry(0.05, 0.95, 0.05), wood, new THREE.Matrix4().makeTranslation(0.28, 0.5, 0.08)),
      part(new THREE.BoxGeometry(0.62, 0.06, 0.07), wood, new THREE.Matrix4().makeTranslation(0, 0.92, 0.08)),
      ...[-0.13, 0.13].flatMap((x) => [part(new THREE.CylinderGeometry(0.001, 0.006, 2.2, 5), shaft, lean(x)), part(new THREE.CylinderGeometry(0.017, 0.017, 0.34, 6), 0xb88a55, new THREE.Matrix4().makeRotationX(-0.16).setPosition(x, 0.2, 0.03)), part(new THREE.CylinderGeometry(0.035, 0.035, 0.035, 8), 0xc9a24a, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x + 0.03, 0.42, 0.0))]),
    ]);
    const racks = new THREE.InstancedMesh(geometry, material, spots.length); racks.frustumCulled = false; racks.castShadow = false; racks.receiveShadow = false; racks.layers.set(CAMERA_ONLY);
    spots.forEach((s, i) => {
      racks.setMatrixAt(i, m.makeRotationY(s.turn).setPosition(s.p));
      const position = s.p.clone().add(new THREE.Vector3(0, 0.9, 0)); this.racks.push(position);
      this.game.interactions.add({ id: `rod_rack_${i}`, position, radius: 2.6, onFoot: true, prompt: () => (this.state === 'away' && !this.hand.held ? t('拿起鱼竿', 'Pick up the rod') : null), act: () => this.take() });
    });
    this.group.add(racks);
  }

  private equip() {
    const gear = this.game.economy?.rod ?? standard;
    if (gear === this.gear && this.moving) return;
    this.gear = gear;
    const { geometry, moving, rotor } = reel(gear.level);
    this.spool.geometry.dispose();
    this.spool.geometry = geometry;
    this.moving = moving; this.rotor = rotor; this.winding = 0;
    this.crank = geometry.clone();
    this.rod.geometry.dispose();
    this.blank = new Blank(gear.level);
    this.rod.geometry = this.blank.geometry;
    this.rod.geometry.setAttribute('color', this.rod.geometry.getAttribute('tint'));
  }
  take() {
    if (this.state !== 'away') return;
    this.equip(); this.state = 'ready'; this.game.guide('fish');
  }
  /** The panel catches mouse-up, so stop winding or charging without casting. */
  pauseInput() {
    if (this.state === 'charging') this.state = 'ready';
    this.reeling = false;
  }
  get holding() { return this.state !== 'away'; }

  /** Nobody swims with a rod in the hand; a fish that is already landed is dealt with first. */
  stow() { if (this.holding && this.state !== 'landed') this.putAway(this.state === 'fight' ? t('下水收竿，鱼脱钩了', 'Into the water: rod away, fish gone') : t('下水自动收竿', 'Rod put away as you go in')); }

  private feedback(text?: string) { this.game.setHint('rod', text ?? null, { seconds: 3, priority: 65 }); }
  private putAway(text?: string) { this.letGo(); this.sim.bait = null; this.state = 'away'; this.hud.bar(null); this.hud.tip(null); this.feedback(text); }
  private letGo() { const f = this.hooked ?? this.biter; if (f && f.held) { f.held = false; f.fear = 1.4; f.mode = 'flee'; f.fromX = this.tip.x; f.fromZ = this.tip.z; } this.hooked = this.biter = null; }
  private retrieve(text?: string) { this.letGo(); this.sim.bait = null; this.state = 'ready'; this.reeling = false; this.hud.tip(null); this.feedback(text); }

  key(code: string, down: boolean): boolean {
    if (this.state === 'away' || this.state === 'landed') return false;
    if (code === 'Mouse2') { if (down) this.putAway(this.state === 'fight' ? t('收起鱼竿，鱼脱钩游走了。', 'You put the rod away, and the fish gets off.') : undefined); return true; }
    if (code !== 'Mouse0') return false;
    if (down) {
      this.pressed = this.clock;
      if (this.state === 'ready') { this.equip(); this.state = 'charging'; this.power = 0; }
      else if (this.state === 'bite') this.strike();
      else if (this.state === 'waiting') this.reeling = true;
      else if (this.state === 'fight') this.reeling = true;
    } else {
      if (this.state === 'charging') this.cast();
      else if (this.state === 'waiting' && this.clock - this.pressed < 0.3 && this.nibbles > 0 && this.clock - this.nextNibble < 0) {
        // a tug while the fish only tests the bait pulls it out of its mouth
        this.feedback(t('提早了，等浮漂沉下去', 'Too soon. Wait till the float goes under')); this.sim.scare(this.float.x, this.float.y - 0.3, this.float.z, 1.5, 0.6); this.nibbles = 0;
      }
      this.reeling = false;
    }
    return true;
  }

  private cast() {
    const power = Math.max(0.12, this.power), rise = Math.max(0.2, Math.min(1.0, this.pitch + 0.42)), speed = (6.5 + 11.5 * power) * this.gear.speed;
    this.dir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.velocity.set(this.dir.x * Math.cos(rise) * speed, Math.sin(rise) * speed, this.dir.z * Math.cos(rise) * speed);
    this.float.copy(this.tip); this.state = 'flying'; this.whip = 0; this.hud.bar(null);
  }

  private land() {
    const g = this.habitat.ground(this.float.x, this.float.z), level = this.sea.height(this.float.x, this.float.z, this.sea.time());
    if (g > level - 0.3) return this.retrieve(t('水太浅，再抛远点', 'Too shallow. Cast further out'));
    this.float.y = level; this.depth = Math.min(0.75, (level - g) * 0.55);
    this.sim.bait = { x: this.float.x, y: level - this.depth, z: this.float.z }; this.sim.scare(this.float.x, level - 0.2, this.float.z, 2.2, 0.85);
    const e = this.game.economy;
    this.bait = e?.count('bait') && !e.give('bait', -1) ? items.get('bait')!.effects.bite! : 0;
    if (this.bait) this.feedback(t('已挂鲜虾饵', 'Shrimp bait on'));
    this.state = 'waiting'; this.nibbles = 0; this.nextNibble = this.clock + 2; this.waited = 0; this.told = false; this.dip = 0.12; this.splashAt.copy(this.float); this.splash = 0;
    this.game.ctx.world.sound.play('splashIn', { position: [this.float.x, level, this.float.z], strength: 0.22 });
  }

  private strike() {
    const f = this.biter; if (!f) return this.retrieve();
    this.hooked = f; this.biter = null; f.held = true; const k = this.sim.keen.indexOf(f); if (k >= 0) this.sim.keen.splice(k, 1);
    for (const o of this.sim.keen) { o.mode = 'school'; o.timer = 5; } this.sim.keen.length = 0; this.sim.bait = null;
    const big = (f.size - f.sp.size[0]) / (f.sp.size[1] - f.sp.size[0]);
    this.strength = f.sp.fight.power * (0.8 + 0.35 * big); this.stamina = f.sp.fight.stamina * (0.7 + 0.6 * big); this.state = 'fight'; this.tension = 0.45; this.strain = this.slack = 0; this.phase = 0; this.until = this.clock + (f.sp.fight.style === 'dives' ? 3 : 1.2); this.pull = this.strength;
    this.line = Math.hypot(f.x - this.tip.x, f.z - this.tip.z); this.bearing = Math.atan2(f.z - this.tip.z, f.x - this.tip.x); this.swing = 0; this.reeling = true;
    this.hud.tip(null); this.feedback(); this.game.ctx.world.sound.play('splashOut', { position: [f.x, 0, f.z], strength: 0.2 });
  }

  /** The fish on the line: how hard it pulls now, by its manner. */
  private fishPull(dt: number, f: Fish) {
    const style = f.sp.fight.style, tired = this.stamina <= 0 ? 0.3 : 0.55 + 0.45 * Math.min(1, this.stamina / f.sp.fight.stamina), r = this.random;
    if (this.clock > this.until) {
      this.phase = this.phase ? 0 : 1;
      if (style === 'runs') this.until = this.clock + (this.phase ? 1.1 + 1.3 * r() : 2.4 + 2.4 * r());
      else if (style === 'jerks') this.until = this.clock + 0.3 + 0.6 * r();
      else if (style === 'dives') this.until = this.clock + (this.phase ? 1.4 + r() : 3 + 2 * r());
      else this.until = this.clock + (this.phase ? 1 + r() : 3 + 2.5 * r());
    }
    // heavy fish lean on the line and surge now and then; others run, shake their heads or dive, and rest in between
    const want = style === 'heavy' ? (this.phase ? 0.97 : 0.58 + 0.12 * Math.sin(this.clock * 0.9)) : style === 'jerks' ? (this.phase ? 0.9 : 0.25 + 0.2 * r()) : this.phase ? 1 : 0.34;
    this.pull += (want * this.strength * tired - this.pull) * (1 - Math.exp(-dt * (style === 'jerks' ? 9 : 3)));
    return this.pull;
  }

  private fight(dt: number, p: Pose) {
    const f = this.hooked!, pull = this.fishPull(dt, f), reel = this.reeling;
    const target = Math.min(1.15, pull * (reel ? 1.05 : 0.45) + (reel ? 0.4 : 0) + (this.line > this.gear.line - 3 ? 0.5 : 0));
    this.tension += (target - this.tension) * (1 - Math.exp(-dt * 2.8));
    const inZone = this.tension > SAFE[0] && this.tension < SAFE[1];
    this.stamina -= dt * (reel ? 1 : 0.4) * (inZone ? 1 : 0.4);
    // the reel wins line while the fish does not run; a running fish takes line from a slack reel
    if (reel) this.line -= dt * 1.45 * Math.max(0, 1 - pull * 1.15) * (this.stamina <= 0 ? 1.6 : 1); else this.line += dt * pull * 2.2;
    this.line = Math.min(this.gear.line, this.line);
    this.strain = Math.max(0, this.strain + (this.tension > 0.93 ? dt : -dt * 0.6)); this.slack = Math.max(0, this.slack + (this.tension < 0.13 ? dt : -dt));
    if (this.strain > 1.25 * this.gear.strength) { this.game.ctx.world.sound.play('swimStroke', { position: [f.x, 0, f.z], strength: 0.3 }); this.retrieve(t(`线断了，太紧时记得松手`, `The line snapped. Let go when it’s too tight`)); this.hud.bar(null); return; }
    if (this.slack > 3.2) { this.retrieve(t(`线松了太久，${f.sp.name}脱钩跑了。`, `Line slack too long. ${f.sp.name}: got away.`)); this.hud.bar(null); return; }
    // where the fish is: on a circle around the rod tip, swinging from side to side and trying to get away
    this.swing += dt * (0.8 + 2.2 * pull); this.bearing += Math.sin(this.swing) * dt * (0.25 + 0.9 * pull) * Math.min(1, 6 / Math.max(2, this.line));
    const flat = Math.max(0.6, this.line), x = this.tip.x + Math.cos(this.bearing) * flat, z = this.tip.z + Math.sin(this.bearing) * flat;
    if (this.sim.open(f, x, z)) { f.x += (x - f.x) * Math.min(1, dt * 6); f.z += (z - f.z) * Math.min(1, dt * 6); } else { this.bearing += dt * 1.2 * (f.member % 2 ? 1 : -1); if (!reel) this.line -= dt * pull * 2.6; }
    const g = this.habitat.ground(f.x, f.z), top = this.sea.height(f.x, f.z, this.sea.time()), deep = f.sp.fight.style === 'dives' && this.phase ? 0.15 : 0.55;
    const half = f.size * 0.3 + 0.08, y = Math.max(g + half, Math.min(top - half, g + (top - g) * (this.line < 4 ? 0.8 : deep)));
    f.y += (y - f.y) * Math.min(1, dt * 3);
    // it faces away from the rod when it runs, across the line otherwise
    const away = Math.atan2(-(f.z - this.tip.z), f.x - this.tip.x), want = away + (this.phase ? 0 : Math.cos(this.swing) > 0 ? 1.3 : -1.3); let turn = want - f.yaw; turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    f.yaw += turn * Math.min(1, dt * 5); f.speed = f.sp.cruise + pull * f.sp.burst * 0.8; f.bend = Math.max(-0.16, Math.min(0.16, turn * 0.2)); f.roll = Math.sin(this.swing * 2.3) * 0.5 * pull; f.pitch = 0;
    f.phase = (f.phase + dt * 6.283 * Math.min(8, 1 + f.speed / f.size * 0.5)) % 6.283;
    this.hud.bar(this.tension, t(`张力 · ${this.line.toFixed(1)} 米`, `Tension · ${this.line.toFixed(1)} m`) + (this.tension > 0.93 ? t(' · 太紧，松手！', ' · too tight, let go!') : this.tension < 0.13 ? t(' · 太松，收线！', ' · too slack, reel!') : t(' · 按住左键收线', ' · hold Left click to reel')), SAFE, !inZone);
    if (this.line < 2.3 || Math.hypot(f.x - p.eye.x, f.z - p.eye.z) < 1.6) { this.hooked = null; this.state = 'landed'; this.hud.bar(null); this.game.ctx.world.sound.play('splashOut', { position: [f.x, 0, f.z], strength: 0.25 }); this.hand.hold(f, 'rod'); }
  }

  private yaw = 0; private pitch = 0;
  update(dt: number, p: Pose, yaw: number, pitch: number) {
    this.clock += dt; this.whip += dt; this.splash += dt; this.yaw = yaw; this.pitch = pitch;
    const s = this.state, shown = s !== 'away';
    this.rod.visible = shown && !this.hand.held; this.string.visible = this.bobber.visible = false;
    this.spool.visible = this.rod.visible;
    this.taut = null;
    this.effects(dt);
    if (!shown) return;
    if (s === 'landed' && !this.hand.held) this.state = 'ready';
    // the rod: held low on the right, raised back while a cast is charged, whipped forward when it is let go
    const back = (this.drawn += ((s === 'charging' ? this.power : 0) - this.drawn) * (1 - Math.exp(-dt * (s === 'charging' ? 40 : 16)))), forward = this.whip < 0.3 ? Math.sin((this.whip / 0.3) * Math.PI) : 0, load = (this.loaded += ((s === 'fight' ? this.tension : s === 'bite' ? 0.35 : 0) - this.loaded) * (1 - Math.exp(-dt * 18)));
    this.a.copy(p.eye).addScaledVector(p.right, 0.24).addScaledVector(p.up, -0.3 + 0.05 * back).addScaledVector(p.forward, 0.4 - 0.1 * back);
    this.dir.copy(p.forward).multiplyScalar(0.86 - 0.75 * back + 0.25 * forward).addScaledVector(p.up, 0.5 + 0.5 * back - 0.3 * forward + 0.2 * load).addScaledVector(p.right, -0.1).normalize();
    const to = s === 'fight' && this.hooked ? this.b.set(this.hooked.x, this.hooked.y, this.hooked.z) : s === 'waiting' || s === 'bite' || s === 'flying' ? this.b.copy(this.float) : null;
    if (this.rod.visible) {
      // Keep the original gameplay endpoint for the cast, line length and fight.
      const bend = new THREE.Vector3();
      if (to) bend.subVectors(to, this.a).projectOnPlane(this.dir).normalize();
      this.tip.copy(this.a).addScaledVector(this.dir, LENGTH * (.93 - .28 * load))
        .addScaledVector(bend, LENGTH * (.06 + .85 * load));
      this.holdRod(dt, p, back);
    }
    if (s === 'charging') { this.power = Math.min(1, this.power + dt / 1.25); this.hud.bar(this.power, t('松开左键抛竿', 'Release Left click to cast')); this.hud.tip(null); }
    else if (s === 'ready') { this.hud.bar(null); this.hud.tip(t('按住左键蓄力，松开抛竿　右键收竿', 'Hold Left click to wind up, release to cast\u2003Right click put away'), 'help'); }
    else if (s === 'flying') {
      this.hud.tip(null);
      for (let n = 0; n < 2; n++) {
        this.velocity.y -= 9.8 * dt * 0.5; this.float.addScaledVector(this.velocity, dt * 0.5);
        const floor = this.game.ctx.world.physics.floor(this.float.x, this.float.z, this.float.y + 0.4), level = this.sea.height(this.float.x, this.float.z, this.sea.time());
        if (floor > level + 0.05 && this.float.y <= floor) { this.retrieve(t('浮漂没入水，再抛一次', 'The float missed the water. Cast again')); break; }
        if (this.float.y <= level && this.velocity.y < 0) { this.land(); break; }
        if (this.float.distanceTo(this.tip) > this.gear.line) this.velocity.multiplyScalar(0.9);
      }
    } else if (s === 'waiting' || s === 'bite') this.wait(dt, p);
    else if (s === 'fight') this.fight(dt, p);
    else this.hud.tip(null);
    // float and line
    const st = this.state;
    if (st === 'flying' || st === 'waiting' || st === 'bite') {
      this.bobber.visible = true;
      if (st !== 'flying') { const level = this.sea.height(this.float.x, this.float.z, this.sea.time()); this.dip += (0 - this.dip) * (1 - Math.exp(-dt * 5)); this.float.y = level - (st === 'bite' ? 0.2 : this.dip) + 0.012 * Math.sin(this.clock * 2.3); if (this.sim.bait) this.sim.bait.y = level - this.depth; }
      this.bobber.position.copy(this.float); this.bobber.rotation.set(st === 'flying' ? 1.2 : 0.12 * Math.sin(this.clock * 1.7), 0, 0.1 * Math.sin(this.clock * 1.3));
      this.taut = { to: this.float, slack: st === 'flying' ? 0.2 : 1 };
    } else if (st === 'fight' && this.hooked) this.taut = { to: new THREE.Vector3(this.hooked.x + Math.cos(this.hooked.yaw) * this.hooked.size * 0.45, this.hooked.y, this.hooked.z - Math.sin(this.hooked.yaw) * this.hooked.size * 0.45), slack: 1 - this.tension };
  }

  private holdRod(dt: number, p: Pose, back: number) {
    const { hands } = this.game, { camera } = this.game.ctx, lens = Math.tan(camera.getEffectiveFOV() * Math.PI / 360);
    const at = new THREE.Vector3(156, (-207 + 70 * back) * lens, -475 + 44 * back);
    // Fit the projected tip to the palm without changing the gameplay trajectory.
    const inverse = p.quaternion.clone().invert();
    const target = this.tip.clone().sub(p.eye).applyQuaternion(inverse).multiplyScalar(1000);
    const pivot = this.tip.clone().sub(this.a).normalize();
    const aim = target.clone().sub(at).normalize().applyQuaternion(p.quaternion);
    const axis = this.dir.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(pivot, aim)).applyQuaternion(inverse);
    const right = new THREE.Vector3(1, 0, 0).projectOnPlane(axis).normalize().applyAxisAngle(axis, .32);
    const up = right.clone().cross(axis);
    const back2 = right.clone().multiplyScalar(-0.99).addScaledVector(up, 0.12).normalize();
    hands.claim(1, { key: 'rod hold', priority: PRIORITY.rod, ease: 0.42, write: (out) => { grip(out, at, axis, back2, seat.radius); out.aim = 1; out.real = 0; } });

    const s = this.state, fishing = s === 'waiting' || s === 'bite' || s === 'fight';
    const rate = s === 'fight' ? 1.45 * Math.max(0, 1 - this.pull * 1.15) * (this.stamina <= 0 ? 1.6 : 1)
      : s === 'waiting' && this.clock - this.pressed > 0.3 ? 2.6 : 0;
    if (this.reeling && rate) {
      this.winding += dt * rate * 2 * Math.PI / 0.94;
      // Crank about X, rotor and bail about Z. Both share the reel draw.
      for (const name of ['position', 'normal']) {
        const from = this.crank.getAttribute(name), to = this.spool.geometry.getAttribute(name) as THREE.BufferAttribute;
        const turn = this.m.makeRotationX(this.winding);
        for (let i = 0; i < this.rotor; i++) {
          if (i === this.moving) turn.makeRotationZ(5 * this.winding);
          const v = this.b.fromBufferAttribute(from, i).applyMatrix4(turn);
          to.setXYZ(i, v.x, v.y, v.z);
        }
        to.needsUpdate = true;
      }
    }
    const center = at.clone().addScaledVector(axis, seat.hand).addScaledVector(up, -seat.height);
    this.hub.copy(center); this.orientation.setFromRotationMatrix(this.m.makeBasis(right, up, axis.clone().negate()));
    this.blank.bend(target.sub(center).applyQuaternion(this.orientation.clone().invert()), 5 * this.winding);
    if (!fishing) return;
    // A short knob fits just the index finger and thumb. Curl the other
    // fingers freely so they do not wrap an imaginary extension of the axle.
    const angle = this.winding + crank.rest;
    const knob = center.addScaledVector(right, crank.knob)
      .addScaledVector(up, crank.reach * Math.cos(angle)).addScaledVector(axis, -crank.reach * Math.sin(angle));
    const F = new THREE.Vector3(0, .9, -1).projectOnPlane(right).normalize();
    const N = F.clone().cross(right), n = crank.radius + 15, f = 65;
    const wrist = knob.addScaledVector(right, -29).addScaledVector(N, -n).addScaledVector(F, -f);
    hands.claim(-1, { key: 'rod crank', priority: PRIORITY.rod, ease: 0.38, follow: 1, write: (out) => {
      out.frame({ wrist, T: right, F, N }).shape(0, 1, {
        section: x => x > 18 ? [{ n, f, radius: crank.radius - 1.6 }] : [],
        thumb: new THREE.Vector3(31, n + 8, f - crank.radius + .5),
      }); out.aim = 1; out.real = 0;
    } });
  }

  /** After the hands: the rod goes where the right hand really is, and the line starts at its tip. */
  late() {
    if (this.rod.visible) {
      const { hands } = this.game; hands.carry(this.spool, 1, this.hub, this.orientation);
      this.rod.position.copy(this.spool.position); this.rod.quaternion.copy(this.spool.quaternion); this.rod.scale.copy(this.spool.scale);
      const shift = hands.drift(1, this.drift, this.seated); hands.toWorld(this.eye.copy(this.blank.eye).applyQuaternion(this.orientation).add(this.hub).applyQuaternion(this.drift).add(shift), this.eye);
    }
    if (this.taut) this.thread(this.taut.to, this.taut.slack);
  }

  private wait(dt: number, p: Pose) {
    const sim = this.sim, f0 = this.float;
    this.waited += dt;
    if (f0.distanceTo(this.tip) > this.gear.line + 6) return this.retrieve(t('走得太远，已收线', 'You walked too far; line reeled in'));
    if (this.state === 'bite') {
      this.hud.tip(t('左键 提竿', 'Left click  Strike'), 'focus');
      if (this.clock > this.window) { const f = this.biter; this.biter = null; if (f) { f.held = false; f.fear = 1.2; f.mode = 'flee'; f.fromX = f0.x; f.fromZ = f0.z; } this.retrieve(t('慢了一步，鱼把饵吃掉跑了。', 'Too slow. The fish took the bait and ran.')); }
      else if (this.biter) { const f = this.biter; f.x += (f0.x - f.x) * dt * 4; f.z += (f0.z - f.z) * dt * 4; }
      return;
    }
    if (this.reeling && this.clock - this.pressed > 0.3) {
      // winding in: the float comes back across the water
      this.dir.set(this.tip.x - f0.x, 0, this.tip.z - f0.z); const d = this.dir.length();
      if (d < 2.4) return this.retrieve();
      f0.addScaledVector(this.dir.normalize(), dt * 2.6); if (sim.bait) { sim.bait.x = f0.x; sim.bait.z = f0.z; }
      if (this.habitat.ground(f0.x, f0.z) > -0.3) return this.retrieve();
      this.hud.tip(t('正在收线', 'Reeling in')); return;
    }
    let close = 0, nearest: Fish | null = null, best = Infinity;
    for (const f of sim.keen) { const d = Math.hypot(f.x - f0.x, f.z - f0.z); if (d < 0.75) { close++; if (d < best) { best = d; nearest = f; } } }
    this.hud.tip(close ? t('等浮漂沉下去', 'Wait for the float to go under') : sim.keen.length ? t('有鱼靠近', 'Something is nosing about') : t('等待咬钩 · 按住左键收线', 'Waiting for a bite · hold Left click to reel in'));
    if (close && this.clock > this.nextNibble) {
      const keen = nearest!.sp.rod;
      if (this.nibbles >= 1 && this.random() < 0.3 + 0.4 * keen + 0.15 * this.nibbles + this.gear.bite + this.bait) {
        this.state = 'bite'; this.biter = nearest; nearest!.held = true; this.window = this.clock + 1.7; this.dip = 0.2;
        this.game.ctx.world.sound.play('splashIn', { position: [f0.x, f0.y, f0.z], strength: 0.18 });
      } else { this.nibbles++; this.dip = 0.035 + 0.03 * this.random(); this.nextNibble = this.clock + (0.9 + 1.8 * this.random()) / (1 + this.gear.bite + this.bait); this.game.ctx.world.sound.play('swimStroke', { position: [f0.x, f0.y, f0.z], strength: 0.08 }); }
    }
    if (!this.told && this.waited > 22 && !sim.keen.length) {
      let any = false; for (const f of sim.fish) if (f.sp.rod > 0 && Math.hypot(f.x - f0.x, f.z - f0.z) < 9) { any = true; break; }
      if (!any) { this.told = true; this.feedback(t('附近没鱼咬钩，去栈桥试试', 'Nothing biting here. Try a jetty')); }
    }
    void p;
  }

  /** The line from the rod tip to a point, hanging more the slacker it is. */
  private thread(to: THREE.Vector3, slack: number) {
    const pos = this.string.geometry.getAttribute('position') as THREE.BufferAttribute, d = this.eye.distanceTo(to), sag = Math.min(1.2, d * 0.09) * Math.max(0.03, slack);
    for (let i = 0; i < LINE; i++) { const t = i / (LINE - 1); pos.setXYZ(i, this.eye.x + (to.x - this.eye.x) * t, this.eye.y + (to.y - this.eye.y) * t - sag * 4 * t * (1 - t), this.eye.z + (to.z - this.eye.z) * t); }
    pos.needsUpdate = true; this.string.visible = true;
  }

  /** The splash of the float: a ring that widens and drops that fly up. */
  private effects(dt: number) {
    const t = this.splash, on = t < 1.1; this.ring.visible = on; this.drops.visible = t < 0.7; if (!on) return;
    const level = this.sea.height(this.splashAt.x, this.splashAt.z, this.sea.time());
    this.ring.position.set(this.splashAt.x, level + 0.012, this.splashAt.z); this.ring.scale.setScalar(0.12 + 0.75 * Math.sqrt(t)); (this.ring.material as THREE.Material).opacity = 0.6 * (1 - t / 1.1) ** 1.5;
    if (this.drops.visible) {
      for (let i = 0; i < this.drops.count; i++) { const a = i * 2.4, v = 0.5 + 0.35 * ((i * 7) % 5) / 5, up = 1.5 + 0.2 * (i % 3), y = up * t - 4.9 * t * t; this.drops.setMatrixAt(i, this.m.makeTranslation(this.splashAt.x + Math.cos(a) * v * t, level + Math.max(-0.05, y), this.splashAt.z + Math.sin(a) * v * t)); }
      this.drops.instanceMatrix.needsUpdate = true;
    }
    void dt;
  }
}
