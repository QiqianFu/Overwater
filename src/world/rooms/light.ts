/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { RoomLight } from '../../assets/kit';
import { day } from '../daylight';
import type { TimeOfDay } from '../settings';
import { STEP, VOXEL, VoxelGrid } from './grid';

type N = any;
const { Break, Fn, If, Loop, Return, float, instanceIndex, int, ivec3, mix, normalize, positionWorld, sign, smoothstep, storage, texture3D, textureStore, uint, uniform, uniformArray, vec3, vec4 } = TSL as N;
/** Rays per probe in one pass, and how many of them a frame traces while the player is there. */
const RAYS = 96, PER_FRAME = 6;
/** Seconds in which new light replaces the old: doors and switches change it softly. */
const FADE = 0.12;
/** Eyes adapt to a room, a fixed exposure does not: daylight counts this much more in there.
 *  Over the sea it is cooler than the ambient light of the island, which has the colour of sand in it. */
const DAYLIGHT = { sea: [4.7, 5.1, 5.5], land: [6.4, 5.9, 5.2], suite: [4.25, 4.18, 4.05] } as const;
/** Candela-like strength of the kinds of lamps, in the units of the sun of settings.ts. */
const POWER = { lamp: 0.6, cove: 0.12, spot: 0.4 } as const;
const MAX_LIGHTS = 48, WHITE = new THREE.Color(1, 1, 1);

// A single voxel buffer and probe list for all orientations of one model.
function layout(grid: VoxelGrid) {
  const [px, py, pz] = grid.probes, [nx, ny, nz] = grid.n;
  // only probes under a roof, beside or below something need rays; the rest see the open sky
  const top = new Int16Array(px * pz).fill(-9);
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) for (let y = ny - 1; y >= 0; y--) if (grid.data[x + nx * (y + ny * z)] >>> 24 > 60) { const k = (x >> 1) + px * (z >> 1); top[k] = Math.max(top[k], y >> 1); break; }
  const list: number[] = [], R = 3;
  for (let z = 0; z < pz; z++) for (let x = 0; x < px; x++) {
    let h = -9; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (x + i >= 0 && x + i < px && z + j >= 0 && z + j < pz) h = Math.max(h, top[x + i + px * (z + j)]);
    for (let y = 0; y < Math.min(py, h + 3); y++) list.push(x + px * (y + py * z));
  }

  return {
    solid: new THREE.StorageBufferAttribute(grid.data, 1),
    active: new THREE.StorageBufferAttribute(new Uint32Array(list), 1),
    rooms: new THREE.StorageBufferAttribute(new Uint32Array(grid.indoor), 1),
  };
}

const EVENING = new THREE.Color(1, 0.74, 0.5);
/**
 * The light inside one building. Probes on a 0.2 m grid gather sky, sun and lamps by rays through the voxels of the model;
 * what a surface throws back comes from the probes themselves, so every pass adds one more bounce. A probe keeps the mean
 * light (rgb), its main direction, whether it lies in a room, and whether the sun reaches it. Everything runs in compute
 * shaders, a few rays per frame, and starts again when a door or a lamp changes.
 *
 * In the open the probes hold exactly the ambient light of the rest of the island, so there is no visible border.
 */
export class RoomVolume {
  readonly map: THREE.Storage3DTexture; readonly way: THREE.Storage3DTexture;
  readonly toLocal = uniform(new THREE.Matrix4());
  /** Brightness of every lamp, 0..1. */
  readonly power: number[] = [];
  private lamp: { at: N; tint: N };
  private first = uniform(0); private rate = uniform(1);
  private trace: N; private take: N; private fade: N; private write: N; private solid: THREE.StorageBufferAttribute;
  private ray = -1; private passes = 0; private rest = 0;
  /** Dispatches so far, for the measurements. */
  readonly info = { probes: 0, active: 0, traced: 0, passes: 0 };

  private shared: ReturnType<typeof layout>;
  constructor(readonly grid: VoxelGrid, matrix: THREE.Matrix4, readonly lights: RoomLight[], t: TimeOfDay, readonly setting: keyof typeof DAYLIGHT, source?: RoomVolume) {
    this.toLocal.value.copy(matrix).invert();
    const [px, py, pz] = grid.probes, [nx, ny, nz] = grid.n, total = px * py * pz;
    const tex = () => { const m = new THREE.Storage3DTexture(px, py, pz); m.type = THREE.HalfFloatType; m.format = THREE.RGBAFormat; return m; };
    this.map = tex(); this.way = tex();
    this.shared = source?.shared ?? layout(grid);
    this.solid = this.shared.solid;
    const cells: N = storage(this.solid, 'uint').toReadOnly();
    const active: N = storage(this.shared.active, 'uint').toReadOnly(), rooms: N = storage(this.shared.rooms, 'uint').toReadOnly();
    this.info.probes = total; this.info.active = this.shared.active.count;
    const buffer = (): N => storage(new THREE.StorageBufferAttribute(new Float32Array(total * 8), 4), 'vec4');
    const sum = buffer(), goal = buffer(), shown = buffer();

    // the ambient light of the island, as light arriving from a direction, in the same units as the probes
    // the values are set by retime(), so that another time of day needs no new shaders
    const e = this.env, v3 = (c: N): N => c;
    const mean: N = e.mean, tilt: N = e.tilt, water: N = e.water;
    const open: N = vec4(v3(mean), 0), openWay: N = vec4(0, e.tiltLum, 0, 1);
    const beam: N = e.beam, toSun: N = e.toSun;
    const arrives = (d: N, y: N): N => { const g: N = v3(mean).add(v3(tilt).mul(d.y.mul(1.5))).max(0); return setting === 'sea' ? mix(g, v3(water), smoothstep(-0.05, -0.35, d.y).mul(smoothstep(14, 9, y)).mul(0.75)) : g; };
    this.retime(t);

    const cell = (c: N): N => cells.element(c.x.add(c.y.add(c.z.mul(ny)).mul(nx)).toUint()), size: N = vec3(px, py, pz);
    const inTexture = (voxel: N): N => voxel.div(STEP).add(0.25).div(size); // probe i stands in the middle of voxel STEP * i
    const spot = (i: N): N => ivec3(i.mod(px).toInt(), i.div(px).mod(py).toInt(), i.div(px * py).toInt());
    const evaluate = (a: N, b: N, n: N): N => { const l: N = a.dot(vec3(0.3, 0.59, 0.11)).max(1e-4); return a.mul(b.dot(n).div(l).clamp(-0.85, 1.6).add(1)); };

    /** Follows a ray from the middle of a voxel. xyz = light that arrives along it, w = share that reached the end. */
    const march = (from: N, d: N, reach: N, lit: boolean, gain: N = vec3(1)): N => {
      const at: N = ivec3(from).toVar(), go: N = ivec3(sign(d)).toVar(), per: N = vec3(1).div(d.abs().max(1e-5)).toVar(), next: N = per.mul(0.5).toVar(), left: N = float(1).toVar(), got: N = vec3(0).toVar(), dist: N = float(0).toVar(), n: N = vec3(0).toVar(), out: N = int(0).toVar();
      Loop({ start: int(0), end: int(nx + ny + nz), name: 'march' }, () => {
        If(next.x.lessThan(next.y).and(next.x.lessThan(next.z)), () => { dist.assign(next.x); next.x.addAssign(per.x); at.x.addAssign(go.x); n.assign(vec3(d.x.sign().negate(), 0, 0)); })
          .ElseIf(next.y.lessThan(next.z), () => { dist.assign(next.y); next.y.addAssign(per.y); at.y.addAssign(go.y); n.assign(vec3(0, d.y.sign().negate(), 0)); })
          .Else(() => { dist.assign(next.z); next.z.addAssign(per.z); at.z.addAssign(go.z); n.assign(vec3(0, 0, d.z.sign().negate())); });
        If(at.x.lessThan(0).or(at.y.lessThan(0)).or(at.z.lessThan(0)).or(at.x.greaterThanEqual(nx)).or(at.y.greaterThanEqual(ny)).or(at.z.greaterThanEqual(nz)), () => { out.assign(1); Break(); });
        If(dist.greaterThan(reach), () => { Break(); });
        const v: N = cell(at).toVar(), a: N = v.shiftRight(uint(24)).toFloat().div(255);
        If(a.greaterThan(0.04), () => {
          if (lit) {
            const paint: N = vec3(v.bitAnd(uint(255)).toFloat(), v.shiftRight(uint(8)).bitAnd(uint(255)).toFloat(), v.shiftRight(uint(16)).bitAnd(uint(255)).toFloat()).div(255).pow(0.85).toVar(), albedo: N = mix(paint, vec3(paint.dot(vec3(0.3, 0.59, 0.11))), 0.5); // half the colour: eyes balance the white of a room
            const p: N = inTexture(from.add(0.5).add(d.mul(dist)).add(n.mul(1.6))), A: N = texture3D(this.map, p).level(float(0)), B: N = texture3D(this.way, p).level(float(0));
            got.addAssign(albedo.mul(evaluate(A.rgb, B.xyz, n).add(beam.mul(n.dot(toSun).max(0)).mul(B.w))).mul(left.mul(a)).mul(mix(gain, vec3(1), A.w)));
          }
          left.mulAssign(a.oneMinus());
          If(left.lessThan(0.03), () => { Break(); });
        });
      });
      return lit ? vec4(got.add(out.greaterThan(0).select(arrives(d, float(at.y)).mul(gain), vec3(0)).mul(left)), left) : vec4(0, 0, 0, left);
    };

    // ---- one step of a pass: PER_FRAME rays, and a share of the lamps
    const pos = Array.from({ length: MAX_LIGHTS }, (_, i) => { const l = lights[i], p = l ? new THREE.Vector3(...l.at).sub(grid.min).divideScalar(VOXEL) : new THREE.Vector3(); return new THREE.Vector4(p.x, p.y, p.z, l ? l.range / VOXEL : 0); });
    this.lamp = { at: uniformArray(pos, 'vec4'), tint: uniformArray(Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()), 'vec4') };
    const used = Math.min(MAX_LIGHTS, lights.length); for (let i = 0; i < used; i++) this.power.push(1);
    this.trace = Fn(() => {
      const i: N = active.element(instanceIndex).toVar(), from: N = vec3(spot(i)).mul(STEP).toVar(), k: N = i.mul(2);
      If(cell(ivec3(from)).shiftRight(uint(24)).greaterThan(150), () => { Return(); });
      const a: N = vec3(0).toVar(), b: N = vec3(0).toVar(), full: N = vec3(...DAYLIGHT[setting]), gain: N = mix(vec3(1), full, rooms.element(i).equal(uint(1)).select(float(1), float(0))).toVar(); If(rooms.element(i).equal(uint(3)), () => { gain.assign(vec3(3)); }); // seen from the room through a floor of glass
      Loop({ start: int(0), end: int(PER_FRAME), name: 'turn' }, ({ turn }: N) => {
        const q: N = turn.toFloat().add(this.first), z: N = q.add(0.5).mul(2 / RAYS).oneMinus(), r: N = z.mul(z).oneMinus().sqrt(), phi: N = q.mul(2.39996323), d: N = normalize(vec3(phi.cos().mul(r), z, phi.sin().mul(r)).add(1e-4));
        const L: N = march(from, d, float(1e4), true, gain).rgb.toVar();
        a.addAssign(L); b.addAssign(d.mul(L.dot(vec3(0.3, 0.59, 0.11))).mul(2));
      });
      a.divAssign(RAYS); b.divAssign(RAYS);
      if (used) Loop({ start: int(0), end: int(used), name: 'lamp' }, ({ lamp }: N) => {
        If(lamp.mod(int(RAYS / PER_FRAME)).equal(this.first.div(PER_FRAME).toInt()), () => {
          const tint: N = this.lamp.tint.element(lamp).toVar(), to: N = this.lamp.at.element(lamp).xyz.sub(from.add(0.5)).toVar(), far: N = to.length().toVar(), range: N = this.lamp.at.element(lamp).w;
          If(tint.w.greaterThan(0.001).and(far.lessThan(range.mul(1.5))), () => {
            // the last 25 cm are free: a lamp stands in its own shade or behind a moulding
            const d: N = to.div(far.max(0.5)), seen: N = far.lessThan(3).select(float(1), march(from, d, far.sub(2.5), false).w);
            const metres: N = far.mul(VOXEL), E: N = tint.xyz.mul(seen).div(metres.mul(metres).add(0.12)).mul(smoothstep(range.mul(1.5), range.mul(0.6), far));
            a.addAssign(E.mul(0.25)); b.addAssign(d.mul(E.dot(vec3(0.3, 0.59, 0.11))).mul(0.5));
          });
        });
      });
      If(this.first.lessThan(0.5), () => { sum.element(k).assign(vec4(a, 0)); sum.element(k.add(1)).assign(vec4(b, march(from, toSun, float(1e4), false).w)); })
        .Else(() => { sum.element(k).addAssign(vec4(a, 0)); sum.element(k.add(1)).addAssign(vec4(b, 0)); });
    })().compute(this.info.active);
    this.take = Fn(() => { const k: N = active.element(instanceIndex).mul(2).toVar(); goal.element(k).assign(sum.element(k)); goal.element(k.add(1)).assign(sum.element(k.add(1))); })().compute(this.info.active);
    this.fade = Fn(() => { const k: N = active.element(instanceIndex).mul(2).toVar(); for (const o of [0, 1]) shown.element(k.add(o)).assign(mix(shown.element(k.add(o)), goal.element(k.add(o)), this.rate)); })().compute(this.info.active);
    const inside = (c: N): N => rooms.element(c.x.add(c.y.add(c.z.mul(py)).mul(px)).toUint());
    this.write = Fn(() => {
      const i: N = active.element(instanceIndex).toVar(), c: N = spot(i).toVar(), a: N = shown.element(i.mul(2)).toVar(), b: N = shown.element(i.mul(2).add(1)).toVar(), kind: N = inside(c).toVar(), room: N = kind.equal(uint(1)).select(float(1), float(0)).toVar(), hollow: N = kind.equal(uint(2)).toVar();
      const full: N = cell(c.mul(STEP)).shiftRight(uint(24)).greaterThan(150).or(hollow).toVar();
      If(full.or(room.greaterThan(0)), () => {
        // inside something solid: the mean of the free neighbours, first of those in the same room; in the air of a room a
        // little of them, which hides that the rays are few
        const own: N = full.select(float(0), float(3)), w: N = own.add(1e-4).toVar(); a.mulAssign(own); b.mulAssign(own);
        for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
          const q: N = c.add(ivec3(...d)).clamp(ivec3(0), ivec3(px - 1, py - 1, pz - 1)).toVar(), j: N = q.x.add(q.y.add(q.z.mul(py)).mul(px)).toUint().mul(2), g: N = cell(q.mul(STEP)).shiftRight(uint(24)).greaterThan(150).or(inside(q).equal(uint(2))).select(float(0), hollow.or(inside(q).toFloat().equal(room)).select(float(1), float(0.02))).toVar();
          a.addAssign(shown.element(j).mul(g)); b.addAssign(shown.element(j.add(1)).mul(g)); w.addAssign(g);
        }
        a.divAssign(w); b.divAssign(w);
      });
      textureStore(this.map, c, vec4(a.rgb, room)).toWriteOnly(); textureStore(this.way, c, b).toWriteOnly();
    })().compute(this.info.active);
    this.begin = Fn(() => { const c: N = spot(instanceIndex); shown.element(instanceIndex.mul(2)).assign(open); shown.element(instanceIndex.mul(2).add(1)).assign(openWay); textureStore(this.map, c, open).toWriteOnly(); textureStore(this.way, c, openWay).toWriteOnly(); })().compute(total);
  }
  private begin: N;
  private env = { mean: uniform(new THREE.Color()), tilt: uniform(new THREE.Color()), tiltLum: uniform(0), water: uniform(new THREE.Color()), beam: uniform(new THREE.Color()), toSun: uniform(new THREE.Vector3(0, 1, 0)) };

  /** The light outside at a time of day. Call bake() or refresh() after it. */
  retime(t: TimeOfDay) {
    const e = this.env, sky = new THREE.Color(t.ambientSky).multiplyScalar(t.ambientIntensity), ground = new THREE.Color(t.ambientGround).multiplyScalar(t.ambientIntensity);
    e.mean.value.copy(sky).add(ground).multiplyScalar(0.5); const tilt = e.tilt.value.copy(sky).sub(ground).multiplyScalar(0.5); e.tiltLum.value = tilt.r * 0.3 + tilt.g * 0.59 + tilt.b * 0.11;
    const sun = e.toSun.value.set(...t.sun).normalize().transformDirection(this.toLocal.value);
    e.water.value.set(0x2fc4b4).multiplyScalar(0.3 * (t.sunIntensity * Math.max(0, sun.y) + t.ambientIntensity)); e.beam.value.set(t.sunColor).multiplyScalar(t.sunIntensity);
    this.evening = (t.night ?? 0) > 0.3;
  }
  /** After dark the lamps of a room are what lights it: they are turned up and their light is that of a 2700 K bulb. By day they only fill in. */
  private evening = false;

  /** The open air everywhere: for a house that is shut up. */
  clear(renderer: THREE.WebGPURenderer) {
    // the shaders are made now: the first guest should not wait for them
    if (!this.built) { this.built = true; for (const n of [this.trace, this.take, this.fade, this.write]) renderer.compute(n); }
    renderer.compute(this.begin); this.ray = -1; this.rest = 0;
  }
  private built = false;

  /** Everything at once, while loading. */
  bake(renderer: THREE.WebGPURenderer, passes = 4) {
    this.built = true; this.ray = -1; this.rest = 0; renderer.compute(this.begin); this.setLamps(); this.rate.value = 1;
    for (let p = 0; p < passes; p++) {
      for (let r = 0; r < RAYS; r += PER_FRAME) { this.first.value = r; renderer.compute(this.trace); }
      renderer.compute(this.take); renderer.compute(this.fade); renderer.compute(this.write);
    }
  }

  private setLamps() {
    const c = new THREE.Color();
    this.lights.slice(0, MAX_LIGHTS).forEach((l, i) => { c.set(l.color).lerp(WHITE, 0.4); if (this.evening) c.multiply(EVENING); const k = POWER[l.kind] * this.power[i] * (this.evening ? 3.2 : 1); this.lamp.tint.array[i].set(c.r * k, c.g * k, c.b * k, k); });
  }

  patch(ranges: (readonly [number, number])[]) {
    for (const [from, n] of ranges) this.solid.addUpdateRange(from, n);
    if (ranges.length) this.solid.needsUpdate = true;
  }

  /** A door or a lamp has changed. `ranges`: the parts of the voxels to send again. */
  refresh(ranges: (readonly [number, number])[] = [], passes = 2) {
    this.setLamps(); this.patch(ranges);
    this.passes = Math.max(passes, this.ray >= 0 ? this.passes : 0); this.ray = 0;
  }

  /** Once per frame near the building: traces a few rays while something is still changing. */
  update(renderer: THREE.WebGPURenderer, dt: number, preparing = false) {
    if (this.ray < 0 && this.rest <= 0) return;
    this.rate.value = preparing ? 1 : 1 - Math.exp(-dt / FADE); const work: N[] = [];
    if (this.ray >= 0) {
      this.first.value = this.ray; work.push(this.trace); this.ray += PER_FRAME; this.info.traced++;
      if (this.ray >= RAYS) { work.push(this.take); this.info.passes++; this.rest = FADE * 6; this.ray = --this.passes > 0 ? 0 : -1; }
    }
    if (this.rest > 0) { work.push(this.fade, this.write); this.rest = preparing ? 0 : this.rest - dt; }
    renderer.compute(work); this.solid.clearUpdateRanges();
  }
  get busy() { return this.ray >= 0 || this.rest > 0; }

  // Only draw nodes follow the current mesh. The compute pass keeps its own bindings.
  private drawMap: N; private drawWay: N; private drawLocal: N;
  bind(v: RoomVolume, inverse: THREE.Matrix4) {
    this.drawMap.value = v.map; this.drawWay.value = v.way; this.drawLocal.value = inverse;
  }
  shade(shared = false) {
    const map = this.drawMap = texture3D(this.map), way = this.drawWay = texture3D(this.way);
    const local = this.drawLocal = shared ? uniform(new THREE.Matrix4()) : this.toLocal;
    const [px, py, pz] = this.grid.probes, p: N = local.mul(vec4(positionWorld, 1)).xyz, turn = (n: N): N => local.mul(vec4(n, 0)).xyz;
    const sky: N = day.skyLight, ground: N = day.groundLight;
    const place = (n: N): N => p.add(n.mul(0.17)).sub(vec3(...(this.grid.min.toArray() as [number, number, number]))).div(VOXEL * STEP).add(0.25).div(vec3(px, py, pz));
    const within = (q: N): N => { const e: N = q.min(q.oneMinus()).mul(vec3(px, py, pz)); return smoothstep(0.3, 2, e.x.min(e.y).min(e.z)); };
    return {
      local: p, turn,
      /** Light on a surface: rgb, and in w how far the place counts as outdoors. */
      light: (normal: N): N => {
        const n: N = turn(normal).toVar(), q: N = place(n).toVar(), a: N = map.sample(q).level(float(0)).toVar(), b: N = way.sample(q).level(float(0)), k: N = within(q);
        const l: N = a.rgb.dot(vec3(0.3, 0.59, 0.11)).max(1e-4), E: N = a.rgb.mul(b.xyz.dot(n).div(l).clamp(-0.85, 1.6).add(1)), free: N = mix(ground, sky, normal.y.mul(0.5).add(0.5));
        // Out of doors but under an eave the rays find little: the walls there still get the light that sand, sea and the
        // rest of the house throw back, which the probes of one house do not know. A third of the open light stands in for it.
        const lifted: N = mix(E.max(free.mul(0.33)), E, a.w);
        return vec4(mix(free, lifted, k), a.w.mul(k).oneMinus());
      },
      /** Light that arrives from a direction, blurred: for sheen on floors and for what glass mirrors. */
      from: (offset: N, direction: N): N => {
        const q: N = place(turn(offset)), a: N = map.sample(q).level(float(0)), b: N = way.sample(q).level(float(0)), l: N = a.rgb.dot(vec3(0.3, 0.59, 0.11)).max(1e-4);
        return vec4(a.rgb.mul(b.xyz.dot(turn(direction)).mul(1.6).div(l).clamp(-0.9, 3).add(1)), a.w.mul(within(q)));
      },
    };
  }
}
