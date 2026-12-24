import * as THREE from 'three/webgpu';
import { footing, stepsPerSecond } from '../audio/gait';
import { MAT } from '../assets/kit';
import type { Placed } from './assets';
import { bounds, inside, lineDistance, rectDistance, walkLine } from './geo';
import type { Heightfield } from './heightfield';
import type { Layout } from './layout';
import type { Basin, CollisionWorld } from './physics';
import { gustAt, windTime } from './wind';

// What the sound system hears of the world. The interface is described in docs/architecture.md, section 声音.
export type Surface = 'drySand' | 'wetSand' | 'wood' | 'paved' | 'indoor' | 'shallow';
export interface AudioState {
  dt: number; position: [number, number, number]; forward: [number, number, number];
  mode: 'walk' | 'air' | 'swim' | 'fly' | 'drive' | 'ride';
  speed: number; surface: Surface; waterDepth: number; underwater: boolean;
  shoreDistance: number; shoreDirection: [number, number];
  stiltsNear: number; foliage: number; foliageKind: number; gust: number; indoor: number; night: number;
  /** Steps so far; a foot lands at every whole number. Without it the sound system counts by itself. */
  stride?: number;
  vehicle?: { position: [number, number, number]; speed: number; throttle: number; steer: number; surface: Surface; occupied: boolean };
}
export type SoundEvent = 'mantaWing' | 'deepCall' | 'wreck' | 'splashIn' | 'splashOut' | 'jumpLand' | 'swimStroke' | 'doorOpen' | 'buggyStart' | 'buggyHorn' | 'buggyBrake';
export type BirdSound = 'koel' | 'heron' | 'tern' | 'waterhen' | 'turnstone' | 'bat' | 'wingsLarge' | 'wingsSmall';
export type Play = (name: SoundEvent | BirdSound, options: { position?: [number, number, number]; strength?: number; rate?: number }) => void;

const CELL = 4, SLOW = 0.2, /** Metres per stroke, the distance by which src/audio counts: its own stroke and the one from here then count as one. */ STROKE = 1.38;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Amounts on a 4 m grid, blurred over about 8 m once, so that a query is a single lookup. */
class Density {
  private v: Float32Array;
  constructor(private x0: number, private z0: number, private nx: number, private nz: number) { this.v = new Float32Array(nx * nz); }
  add(x: number, z: number, amount = 1) { const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); if (i >= 0 && j >= 0 && i < this.nx && j < this.nz) this.v[j * this.nx + i] += amount; }
  blur() {
    for (let round = 0; round < 2; round++) for (const [step, a, b] of [[1, this.nx, this.nz], [this.nx, this.nz, this.nx]]) {
      const out = new Float32Array(this.v.length), across = step === 1 ? this.nx : 1;
      for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const k = j * across + i * step; out[k] = 0.5 * this.v[k] + 0.25 * ((i ? this.v[k - step] : 0) + (i + 1 < a ? this.v[k + step] : 0)); }
      this.v = out;
    }
    return this;
  }
  at(x: number, z: number) {
    const a = (x - this.x0) / CELL - 0.5, b = (z - this.z0) / CELL - 0.5, i = Math.floor(a), j = Math.floor(b), u = a - i, w = b - j;
    if (i < 0 || j < 0 || i + 1 >= this.nx || j + 1 >= this.nz) return 0;
    const k = j * this.nx + i, v = this.v;
    return (v[k] * (1 - u) + v[k + 1] * u) * (1 - w) + (v[k + this.nx] * (1 - u) + v[k + this.nx + 1] * u) * w;
  }
}

export class SoundState {
  readonly state: AudioState = {
    dt: 0, position: [0, 0, 0], forward: [0, 0, -1], mode: 'walk', speed: 0, surface: 'drySand', waterDepth: 0, underwater: false,
    shoreDistance: 0, shoreDirection: [1, 0], stiltsNear: 0, foliage: 0, foliageKind: 0, gust: 0, indoor: 0, night: 0,
  };
  /** Set by the enterable buildings: how closed in a place is (0..1), or null outside of them. */
  rooms: ((p: THREE.Vector3) => number | null) | null = null;
  /** The surface of the sea with its waves; without it the sea is flat. */
  sea?: { height(x: number, z: number): number };
  /** How far the present stroke of a swimmer has got, 0..1. The sound of a stroke is played when it starts. */
  get stroked() { return this.stroke / STROKE; }
  /** Footsteps so far: a foot lands at every whole number, the right one at odd numbers. Arms and eyes move with it. */
  stride = 0;
  /** Set by whoever connects the sound system. */
  play: Play = () => {};
  private piles: Density; private palms: Density; private leaves: Density;
  private routes: { points: [number, number][]; half: number; b: ReturnType<typeof bounds> }[];
  private old = new THREE.Vector3(); private look = new THREE.Vector3(); private started = false;
  private slow = 0; private fall = 0; private stroke = 0; private crossed = 0; private air = 0; private indoor = 0;

  constructor(l: Layout, private field: Heightfield, private physics: CollisionWorld, private placed: Placed[], plants: THREE.LOD[], night = 0) {
    this.state.night = night;
    const b = bounds([...l.reefEdge, ...l.shoreline, ...l.piers.flatMap((p) => p.points)]), nx = Math.ceil((b.x1 - b.x0) / CELL) + 8, nz = Math.ceil((b.z1 - b.z0) / CELL) + 8;
    const grid = () => new Density(b.x0 - 16, b.z0 - 16, nx, nz), wet = (x: number, z: number) => field.at(x, z) < 0;
    this.piles = grid(); this.palms = grid(); this.leaves = grid();
    for (const p of l.piers) for (const q of walkLine(p.points, 2)) if (wet(q.x, q.z)) this.piles.add(q.x, q.z);
    const p = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const h of placed) if (!h.prop && h.asset.meta.overwater) {
      const [w, d] = h.asset.meta.footprint;
      for (let x = -w / 2 + 1; x < w / 2; x += 2.5) for (let z = -d / 2 + 1; z < d / 2; z += 2.5) { p.set(x, 0, z).applyMatrix4(h.matrix); if (wet(p.x, p.z)) this.piles.add(p.x, p.z); }
    }
    // the instances tell how many plants stand in a place, the plan tells of which kind they are
    const areas = l.density.map((d) => ({ d, b: bounds(d.points), palm: d.palms / Math.max(0.01, d.palms + d.trees + 0.25 * d.bushes) }));
    for (const o of plants) o.levels[0].object.traverse((g) => {
      if (!(g instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < g.count; i++) {
        g.getMatrixAt(i, m); p.setFromMatrixPosition(m).add(o.position);
        const a = areas.find((q) => p.x > q.b.x0 && p.x < q.b.x1 && p.z > q.b.z0 && p.z < q.b.z1 && inside(q.d.points, p.x, p.z));
        this.leaves.add(p.x, p.z); this.palms.add(p.x, p.z, a?.palm ?? 0.5);
      }
    });
    for (const d of [this.piles, this.palms, this.leaves]) d.blur();
    this.routes = l.paths.filter((r) => r.surface === 'paved').map((r) => ({ points: r.points, half: r.width / 2, b: bounds(r.points) }));
  }

  /** What a foot at this height would step on. */
  surfaceAt(x: number, y: number, z: number): Surface {
    const g = this.physics.under(x, z, y + 0.45);
    if (g.y < -0.04 || (this.physics.basins.length && (this.physics.basin(x, g.y + 0.1, z)?.level ?? -9) > g.y + 0.02)) return 'shallow';
    const roofed = () => this.placed.some((h) => !h.prop && Math.abs(h.rect.x - x) + Math.abs(h.rect.z - z) < h.rect.w + h.rect.d && rectDistance(h.rect, x, z) < 0) && this.physics.covered(x, g.y + 1.9, z);
    if (g.mat === null) {
      if (roofed()) return 'indoor';
      if (this.routes.some((r) => x > r.b.x0 - r.half && x < r.b.x1 + r.half && z > r.b.z0 - r.half && z < r.b.z1 + r.half && lineDistance(r.points, x, z) < r.half)) return 'paved';
      return g.y < 0.3 && this.field.shoreAt(x, z) < 5 ? 'wetSand' : 'drySand';
    }
    if (g.mat === MAT.wood) return this.rooms?.(this.look.set(x, g.y + 1, z)) ? 'indoor' : 'wood';
    if (roofed()) return 'indoor';
    // terraces strewn with sand are modelled as warm-coloured stone
    return g.mat === MAT.stone && g.tint[0] > 0.45 && g.tint[0] - g.tint[2] > 0.2 ? 'drySand' : 'paved';
  }

  /** Share of roof and walls around the ears. */
  private enclosure(p: THREE.Vector3) {
    const known = this.rooms?.(p); if (known != null) return known;
    let roof = 0, wall = 0;
    for (const [x, z] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) roof += Number(this.physics.covered(p.x + x, p.y, p.z + z)) / 5;
    if (roof) for (const [x, z] of [[9, 0], [-9, 0], [0, 9], [0, -9]]) wall += Number(!this.physics.clear(p, this.look.set(p.x + x, p.y, p.z + z), false)) / 4;
    return roof * (0.45 + 0.55 * wall);
  }

  /** Call once per frame after the body has moved: the walker, or the vehicle that carries the player. */
  update(dt: number, walker: { feet: THREE.Vector3; eye: THREE.Vector3; mode: AudioState['mode']; pool?: Basin | null }, camera: THREE.Camera) {
    const s = this.state, { feet, eye, mode } = walker, jumped = !this.started || feet.distanceTo(this.old) > 5;
    const dx = jumped ? 0 : feet.x - this.old.x, dz = jumped ? 0 : feet.z - this.old.z, dy = jumped ? 0 : feet.y - this.old.y, before = s.mode;
    this.air = mode === 'air' ? this.air + dt : 0;
    // the walker is off the floor for a moment on every step down; that is neither a jump nor a landing
    s.dt = dt; s.mode = mode === 'air' && this.air < 0.15 && before !== 'air' && dy <= 0 ? 'walk' : mode; s.speed = Math.hypot(dx, dz) / Math.max(dt, 1e-3);
    eye.toArray(s.position); camera.getWorldDirection(this.look).toArray(s.forward);
    // a swimmer's feet are not where a standing body has them, so his place is that of his eyes
    const swims = mode === 'swim', pool = walker.pool ?? this.physics.basin(feet.x, swims ? eye.y : feet.y + 0.6, feet.z), level = pool ? pool.level : eye.y < 1 && this.sea && this.field.at(eye.x, eye.z) < 0.3 ? this.sea.height(eye.x, eye.z) : 0;
    const under = s.underwater; s.underwater = eye.y < level;
    // under water a swimmer moves up and down as well
    if (swims && s.underwater) s.speed = Math.hypot(dx, dy, dz) / Math.max(dt, 1e-3);
    // steps can stand under water too, so a walker's own feet tell the depth
    s.waterDepth = pool ? Math.max(0, swims ? pool.level - pool.bottom : pool.level - feet.y) : feet.y < 0 && this.field.at(feet.x, feet.z) < 0 ? (swims ? -this.field.at(feet.x, feet.z) : -feet.y) : 0;
    s.gust = gustAt(eye.x, eye.z, windTime());
    if (jumped || (this.slow += dt) >= SLOW) {
      this.slow = 0;
      s.surface = this.surfaceAt(feet.x, feet.y, feet.z);
      const e = 4, d = this.field.shoreAt(eye.x, eye.z), gx = this.field.shoreAt(eye.x + e, eye.z) - this.field.shoreAt(eye.x - e, eye.z), gz = this.field.shoreAt(eye.x, eye.z + e) - this.field.shoreAt(eye.x, eye.z - e), L = Math.hypot(gx, gz);
      s.shoreDistance = Math.abs(d);
      if (L > 0.05) s.shoreDirection = [(-Math.sign(d || 1) * gx) / L, (-Math.sign(d || 1) * gz) / L];
      const leaves = this.leaves.at(eye.x, eye.z), high = clamp(1 - (eye.y - 8) / 30);
      s.stiltsNear = clamp(this.piles.at(eye.x, eye.z) / 1.6) * clamp(1 - (eye.y - 4) / 12);
      s.foliage = clamp(leaves / 1.2) * high; s.foliageKind = leaves > 0.01 ? clamp(this.palms.at(eye.x, eye.z) / leaves) : 0;
      this.indoor = this.enclosure(eye);
      if (jumped) s.indoor = this.indoor;
    }
    s.indoor += (this.indoor - s.indoor) * (1 - Math.exp(-dt * 6));

    const position: [number, number, number] = [feet.x, swims ? Math.min(level, eye.y) : Math.max(pool ? pool.level : 0, feet.y), feet.z];
    const now = s.mode, wade = now === 'walk' && s.waterDepth > 0.3;
    if (!jumped) {
      // wading in from the beach makes no splash; swimming off or falling in does
      if ((now === 'swim' && before !== 'swim') || (wade && before === 'air')) this.play('splashIn', { position, strength: clamp(0.3 + this.fall / 6 + s.speed / 12) });
      if (before === 'swim' && now === 'walk') this.play('splashOut', { position, strength: clamp(0.4 + s.speed / 6) });
      // the head goes under or comes up
      if ((this.crossed += dt) > 0.8 && before === 'swim' && swims && s.underwater !== under) { this.crossed = 0; this.play(under ? 'splashOut' : 'splashIn', { position, strength: clamp(0.14 + Math.abs(dy) / Math.max(dt, 1e-3) / 8) }); }
      if (before === 'air' && now === 'walk' && !wade) this.play('jumpLand', { position, strength: clamp(this.fall / 7) });
    }
    // no two steps take quite the same time
    if (now !== 'walk' || s.speed < 0.045) this.stride = Math.floor(this.stride);
    else this.stride += (Math.min(0.1, dt) * stepsPerSecond(s.speed, footing(s.waterDepth, s.surface))) / (1 + 0.032 * Math.sin(Math.floor(this.stride) * 2.4) + 0.008 * Math.cos(Math.PI * Math.floor(this.stride)));
    s.stride = this.stride;
    this.stroke = now === 'swim' ? this.stroke + Math.min(0.15, dt) * s.speed : 0;
    if (this.stroke >= STROKE) { this.stroke %= STROKE; this.play('swimStroke', { position, strength: clamp(0.57 + 0.35 * Math.min(1, s.speed / 1.35)) }); }
    this.fall = mode === 'air' ? Math.max(0, -dy / Math.max(dt, 1e-3)) : 0;
    this.old.copy(feet); this.started = true;
  }
}
