import * as THREE from 'three/webgpu';
import type { Game } from '../game/game';
import type { Man, Squad } from '../game/raid/guards/squad';
import type { RoomPlan } from '../game/raid/state';
import type { Raid } from '../game/raid/system';
import { FILL } from '../game/raid/rooms';
import { curve, type Key } from './curve';

/** One of the staff with his torch: where he walks, how far he turns while he stands still (on his feet he always faces the way he goes), how alarmed he is (0 searching, 1 has noticed something, 2 after the player), and whether he runs. */
export interface Walk { path: Key[]; turn?: Key[]; alarm?: [number, number][]; run?: boolean; female?: boolean; seed?: number }
export interface Heist {
  men?: Walk[];
  /** At the lock of a door (see raid/doors.ts): how far the pick has come. */
  pick?: { door: string; progress: Key[]; /** Radians by which the eyes wander from the lock: to the left, and up. */ glance?: Key[] };
  /** Behind a door that has been picked: a chest that the player walks up to and opens at `at` seconds. */
  chest?: { door: string; plan: RoomPlan; at: number; /** Metres he stands away from it at first. */ away: number };
  /** How loud the pulse of the chase is. */ tension?: [number, number][];
}
const KNEEL = 0.62, X = new THREE.Vector3(1, 0, 0), ease = (a: number, b: number, t: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const last = (keys: [number, number][] | undefined, t: number) => { let v = 0; for (const [at, x] of keys ?? []) if (t >= at) v = x; return v; };

/**
 * Scenes of the raid for the film. The staff, their light, the hands at the lock, the rooms and the chests are those of the raid
 * itself, but nobody decides anything: every step is written in the script. No raid is going on, nothing is counted or saved.
 */
export class HeistStage {
  /** Seconds since the shot began; set every frame. */ t = 0;
  private raid: Raid; private squad: Squad | null = null; private count = 0; private o: Heist | null = null; private ways: ((t: number, out?: number[]) => number[])[] = []; private turns: (((t: number, out?: number[]) => number[]) | null)[] = [];
  private lift = false; private from = new THREE.Vector3(); private hinge = new THREE.Vector3(); private to = new THREE.Vector3(); private yaw = 0; private low = 0; private headings: number[] = []; private cry = -1;

  constructor(private game: Game) { this.raid = game.raid as unknown as Raid; }
  private get people() { return this.game.systems.find((s) => 'residents' in s) as unknown as { away(on: boolean): void } | undefined; }

  begin(o: Heist, fault: (what: string) => void) {
    const { raid, game } = this; if (!raid) return fault('no raid'); this.o = o; this.t = 0; this.lift = false; this.low = 0; this.cry = -1; this.people?.away(true); raid.rooms.light(FILL);
    if (o.men?.length) {
      raid.guards.prepare(); const q = (this.squad = raid.guards.squad!), own = q as unknown as { count: number; update(dt: number): void; place(g: Man): void }; this.count = own.count; own.count = o.men.length; raid.guards.start(o.men[0].seed ?? 5); raid.guards.hidden(null);
      this.headings = []; this.ways = o.men.map((m) => curve(m.path)); this.turns = o.men.map((m) => (m.turn ? curve(m.turn) : null));
      own.update = () => { q.frame++; q.men.forEach((g, i) => { this.step(g, i); own.place(g); }); };
    }
    if (o.chest) {
      const d = raid.doors.find((q) => q.id === o.chest!.door); if (!d) return fault(`door ${o.chest.door}`); raid.rooms.enter(d, o.chest.plan, () => false);
      const c = raid.rooms.chests[0].chest.object, { walker, input } = game.ctx; c.updateWorldMatrix(true, false); this.hinge.set(0, 0.32, -0.205).applyMatrix4(c.matrixWorld); this.to.set(0, 0, 0.78).applyMatrix4(c.matrixWorld); this.from.set(0, 0, 0.78 + o.chest.away).applyMatrix4(c.matrixWorld);
      this.yaw = Math.atan2(this.to.x - this.hinge.x, this.to.z - this.hinge.z); input.intent.yaw = this.yaw; walker.place(this.from.clone().setY(this.from.y + 1.65), true);
    }
    if (o.pick && !raid.doors.some((d) => d.id === o.pick!.door)) fault(`door ${o.pick.door}`);
  }
  end() {
    if (!this.o) return; const { raid } = this; this.o = null; raid.rooms.leave(); raid.rooms.light(0); raid.weapons.picking(null); raid.weapons.reset(); raid.sound.tension(0); for (const i of [1, -1] as const) this.game.hands.acts?.stop(i);
    if (this.squad) { const own = this.squad as unknown as { count: number; update?: unknown }; raid.guards.stop(); delete own.update; own.count = this.count; this.squad = null; } this.people?.away(false);
  }

  private step(g: Man, i: number) {
    const m = this.o!.men![i], t = Math.max(0, this.t), a = this.ways[i](t), b = this.ways[i](t + 0.05), vx = (b[0] - a[0]) / 0.05, vz = (b[1] - a[1]) / 0.05, v = Math.hypot(vx, vz), { physics } = this.game.ctx.world;
    const [x, z] = a, c = this.ways[i](t + 0.6), dx = c[0] - x, dz = c[1] - z; if (Math.hypot(dx, dz) > 0.05) this.headings[i] = Math.atan2(dx, dz); g.angle = (this.headings[i] ?? 0) + (this.turns[i]?.(t)[0] ?? 0) * Math.max(0, 1 - v / 0.4);
    g.position.set(x, physics.floor(x, z, 3.2), z); g.speed = v; g.action = m.run && v > 0.5 ? 'chase' : last(m.alarm, t) === 1 ? 'alert' : 'patrol'; g.state = m.run ? 'chase' : 'patrol'; g.alarm = last(m.alarm, t);
  }

  /** In GameSystem.update: before the hands. */
  update = (dt: number) => {
    const o = this.o; if (!o) return; const { raid, game } = this, { walker, input } = game.ctx, t = Math.max(0, this.t);
    if (o.men) raid.guards.update(dt); raid.weapons.update(dt); if (this.t >= 0) raid.sound.tension(last(o.tension, t));
    if (o.pick) {
      const d = raid.doors.find((q) => q.id === o.pick!.door); if (!d) return; const p = curve(o.pick.progress)(t)[0]; raid.weapons.picking(p, d.lock); if (this.t >= 0 && this.cry < 0) { this.cry = 0; raid.sound.play('pick', d.lock); }
      const g = o.pick.glance ? curve(o.pick.glance)(t) : [0, 0], e = walker.eye, dx = d.lock.x - e.x, dz = d.lock.z - e.z; input.intent.yaw = Math.atan2(-dx, -dz) + g[0]; input.intent.pitch = Math.atan2(d.lock.y - e.y, Math.hypot(dx, dz)) + g[1];
    }
    if (o.chest) {
      const c = raid.rooms.chests[0]; if (!c) return; const { at } = o.chest, k = ease(0.1, at, t), down = ease(at - 0.25, at + 0.25, t); this.low = KNEEL * down;
      walker.feet.lerpVectors(this.from, this.to, k); walker.eye.set(walker.feet.x, walker.feet.y + 1.65 - this.low + 0.012 * Math.sin(k * 12), walker.feet.z); input.intent.yaw = this.yaw + 0.05 * (1 - k); input.intent.pitch = -0.2 - 0.18 * k - 0.24 * down;
      if (t > at && !this.lift) {
        this.lift = true; raid.sound.play('chest', c.at); const turn = c.chest.object.getWorldQuaternion(new THREE.Quaternion()), q = new THREE.Quaternion(), MOST = 1.55;
        const edge = (side: number, a: number) => { q.copy(turn).multiply(new THREE.Quaternion().setFromAxisAngle(X, -a)); return { at: new THREE.Vector3(side * 0.17, 0.012, 0.416).applyQuaternion(q).add(this.hinge), out: new THREE.Vector3(0, 0, 1).applyQuaternion(q), up: new THREE.Vector3(0, 1, 0).applyQuaternion(q) }; };
        game.hands.acts.lift(edge, MOST, (a) => { c.chest.open = Math.max(c.chest.open, a / MOST); });
      }
    }
  };
  late = (dt: number) => { if (this.o) this.raid.weapons.late(dt); };
  play(cue: 'shout' | 'door' | 'unlock' | 'jam' | 'answer' | 'breath' | 'lost', i = -1) { const at = i >= 0 ? this.squad?.men[i]?.position : undefined; this.raid.sound.play(cue, at); }
}
