import * as THREE from 'three/webgpu';
import { CAMERA_ONLY, MIRRORED } from '../../world/chunks';
import { buildBird, type Detail } from './build';
import { SPECIES } from './species';

const STRIDE = 24, INSTANCE = ['iPos', 'iRot', 'iBeat', 'iWalk', 'iPose', 'iLeg'];
/** Everything that the shader needs to know about one bird; see material.ts. */
export interface Pose {
  x: number; y: number; z: number; size: number; yaw: number; pitch: number; roll: number; open: number;
  phase: number; beat: number; hold: number; seen: number; stride: number; stepPhase: number; nod: number; look: number;
  tilt: number; crouch: number; legs: number; tuck: number;
  /** Turn of the bones of the heron's legs from where they are at rest, used while `legs` is 2 or more: see legs.ts. */
  tibiaR: number; tarsusR: number; tibiaL: number; tarsusL: number;
}
export const restPose = (): Pose => ({ x: 0, y: 0, z: 0, size: 1, yaw: 0, pitch: 0, roll: 0, open: 0, phase: 0, beat: 0, hold: 0, seen: 1, stride: 0, stepPhase: 0, nod: 0, look: 0, tilt: 0, crouch: 0, legs: 0, tuck: 0, tibiaR: 0, tarsusR: 0, tibiaL: 0, tarsusL: 0 });
function write(d: Float32Array, k: number, p: Pose) {
  d[k] = p.x; d[k + 1] = p.y; d[k + 2] = p.z; d[k + 3] = p.size; d[k + 4] = p.yaw; d[k + 5] = p.pitch; d[k + 6] = p.roll; d[k + 7] = p.open; d[k + 8] = p.phase; d[k + 9] = p.beat; d[k + 10] = p.hold; d[k + 11] = p.seen;
  d[k + 12] = p.stride; d[k + 13] = p.stepPhase; d[k + 14] = p.nod; d[k + 15] = p.look; d[k + 16] = p.tilt; d[k + 17] = p.crouch; d[k + 18] = p.legs; d[k + 19] = p.tuck; d[k + 20] = p.tibiaR; d[k + 21] = p.tarsusR; d[k + 22] = p.tibiaL; d[k + 23] = p.tarsusL;
}
/** Copies of one model. */
class Pool {
  readonly mesh: THREE.Mesh; readonly data: Float32Array; count = 0;
  private geometry = new THREE.InstancedBufferGeometry(); private buffer: THREE.InstancedInterleavedBuffer;
  constructor(base: THREE.BufferGeometry, material: THREE.Material, readonly capacity: number) {
    const g = this.geometry; for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a); g.setIndex(base.index);
    this.data = new Float32Array(capacity * STRIDE); this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE); this.buffer.setUsage(THREE.DynamicDrawUsage);
    INSTANCE.forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    g.instanceCount = 0; const m = (this.mesh = new THREE.Mesh(g, material)); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.castShadow = false; m.receiveShadow = true;
  }
  add(p: Pose) { if (this.count < this.capacity) write(this.data, this.count++ * STRIDE, p); }
  flush() {
    this.mesh.visible = this.count > 0; if (!this.count) return;
    this.geometry.instanceCount = this.count; this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, this.count * STRIDE); this.buffer.needsUpdate = true;
  }
}

interface Part { first: number; count: number; base: number; list: Pose[] }
/**
 * Many models in one mesh: what a frame needs of each is listed in a buffer of draw commands (indirect drawing), so that all
 * kinds and detail levels together cost the CPU about as much as one object.
 */
class Batch {
  readonly mesh: THREE.Mesh; readonly parts: Part[] = []; used = 0;
  private geometry = new THREE.InstancedBufferGeometry(); private data: Float32Array; private buffer: THREE.InstancedInterleavedBuffer; private commands: THREE.IndirectStorageBufferAttribute;
  constructor(models: THREE.BufferGeometry[], material: THREE.Material, readonly capacity: number) {
    const total = models.reduce((n, m) => n + m.getAttribute('position').count, 0), corners = models.reduce((n, m) => n + m.index!.count, 0), first = models[0].getAttribute('fly') as THREE.InterleavedBufferAttribute, wide = first.data.stride;
    const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), rest = new Float32Array(total * wide), index = new Uint32Array(corners); let base = 0, at = 0;
    for (const m of models) {
      position.set(m.getAttribute('position').array as Float32Array, base * 3); normal.set(m.getAttribute('normal').array as Float32Array, base * 3); rest.set((m.getAttribute('fly') as THREE.InterleavedBufferAttribute).data.array as Float32Array, base * wide); index.set(m.index!.array as Uint16Array, at);
      this.parts.push({ first: at, count: m.index!.count, base, list: [] }); base += m.getAttribute('position').count; at += m.index!.count;
    }
    const g = this.geometry, shared = new THREE.InterleavedBuffer(rest, wide); g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3)); g.setIndex(new THREE.BufferAttribute(index, 1));
    for (const [k, a] of Object.entries(models[0].attributes)) if ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) g.setAttribute(k, new THREE.InterleavedBufferAttribute(shared, a.itemSize, (a as THREE.InterleavedBufferAttribute).offset));
    this.data = new Float32Array(capacity * STRIDE); this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE); this.buffer.setUsage(THREE.DynamicDrawUsage);
    INSTANCE.forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.commands = new THREE.IndirectStorageBufferAttribute(new Uint32Array(models.length * 5), 5); g.setIndirect(this.commands, [0]); g.instanceCount = 1;
    const m = (this.mesh = new THREE.Mesh(g, material)); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.castShadow = false; m.receiveShadow = true;
  }
  flush() {
    const c = this.commands.array as Uint32Array, offsets: number[] = []; let n = 0;
    for (const p of this.parts) {
      const count = Math.min(p.list.length, this.capacity - n); if (count <= 0) continue; const k = offsets.length * 5;
      for (let i = 0; i < count; i++) write(this.data, (n + i) * STRIDE, p.list[i]);
      c[k] = p.count; c[k + 1] = count; c[k + 2] = p.first; c[k + 3] = p.base; c[k + 4] = n; offsets.push(k * 4); n += count;
    }
    this.used = n; this.mesh.visible = n > 0; if (!n) return; this.geometry.indirectOffset = offsets; this.commands.needsUpdate = true;
    this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, n * STRIDE); this.buffer.needsUpdate = true;
  }
}

/** Draws the birds: one mesh for the heron, which is also seen in the water, and one for all others. */
export class Flock {
  readonly group = new THREE.Group(); readonly triangles: number[][]; private where: Part[][]; private batches: Batch[]; private casters = new Map<number, Pool>(); private poses: Pose[] = []; private next = 0;
  drawn = 0; drawnTriangles = 0;
  constructor(material: THREE.Material, capacity: number) {
    const levels = SPECIES.map((s) => ([2, 1, 0] as Detail[]).map((d) => buildBird(s.shape, d))), mirrored = SPECIES.map((s) => s.id === 'heron'); this.triangles = levels.map((l) => l.map((g) => g.index!.count / 3));
    this.batches = [true, false].map((m) => { const b = new Batch(levels.filter((_, i) => mirrored[i] === m).flat(), material, m ? 24 : capacity); b.mesh.name = m ? 'herons' : 'birds'; b.mesh.layers.set(m ? MIRRORED : CAMERA_ONLY); this.group.add(b.mesh); return b; });
    const at = [0, 0]; this.where = levels.map((l, i) => { const b = mirrored[i] ? 0 : 1; return l.map(() => this.batches[b].parts[at[b]++]); });
    levels.forEach((l, i) => { if (SPECIES[i].size > 0.6) { const p = new Pool(l[1], material, 1); p.mesh.castShadow = true; this.casters.set(i, p); } });
    this.group.matrixAutoUpdate = false; this.group.name = 'birds';
  }
  begin() { this.next = 0; for (const s of this.where) for (const p of s) p.list.length = 0; }
  /** `level`: 0 = finest. The pose is copied. */
  add(species: number, level: number, pose: Pose) { const p = (this.poses[this.next++] ??= { ...pose }); Object.assign(p, pose); this.where[species][level].list.push(p); }
  end() { this.drawn = this.drawnTriangles = 0; for (const b of this.batches) { b.flush(); this.drawn += b.used; } this.where.forEach((s, i) => s.forEach((p, k) => { this.drawnTriangles += p.list.length * this.triangles[i][k]; })); }
  /** Sends the same birds again, as a moving flock would, for measuring. */
  touch() { for (const b of this.batches) b.flush(); }
  /** A mesh that holds just this one bird, for its shadow. */
  caster(species: number, pose: Pose) { const p = this.casters.get(species); if (!p) return null; p.count = 0; p.add(pose); p.flush(); return p.mesh; }
}
