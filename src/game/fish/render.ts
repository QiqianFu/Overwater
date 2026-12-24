import * as THREE from 'three/webgpu';
import { CAMERA_ONLY } from '../../world/chunks';
import type { Built } from './models';

const STRIDE = 12;
interface Pool { mesh: THREE.Mesh; geometry: THREE.InstancedBufferGeometry; buffer: THREE.InstancedInterleavedBuffer; data: Float32Array; count: number }

/** Draws the animals: per species and detail level one instanced mesh, filled anew every frame. */
export class Shoal {
  readonly group = new THREE.Group();
  private pools: Pool[][];
  drawn = 0; triangles = 0;

  constructor(built: Built[], material: THREE.Material, readonly capacity: number) {
    this.pools = built.map((b) => b.levels.map((base, level) => {
      const geometry = new THREE.InstancedBufferGeometry();
      for (const k of ['position', 'normal', 'uv', 'anim']) geometry.setAttribute(k, base.getAttribute(k));
      geometry.setIndex(base.index);
      const cap = Math.min(capacity, b.species.school[1] * 10 + 8), data = new Float32Array(cap * STRIDE), buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
      buffer.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); geometry.setAttribute('iDir', new THREE.InterleavedBufferAttribute(buffer, 4, 4)); geometry.setAttribute('iAnim', new THREE.InterleavedBufferAttribute(buffer, 4, 8));
      geometry.instanceCount = 0;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `${b.species.id}.${2 - level}`; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.visible = false; mesh.matrixAutoUpdate = false;
      mesh.layers.set(CAMERA_ONLY); // the mirror shows what is above the water only
      this.group.add(mesh);
      return { mesh, geometry, buffer, data, count: 0 };
    }));
    this.group.matrixAutoUpdate = false;
  }

  begin() { for (const s of this.pools) for (const p of s) p.count = 0; }

  /** `level`: 0 = finest. */
  add(species: number, level: number, x: number, y: number, z: number, size: number, yaw: number, pitch: number, roll: number, bend: number, phase: number, amp: number, seen: number, beat: number) {
    const p = this.pools[species][level]; if ((p.count + 1) * STRIDE > p.data.length) return;
    const d = p.data, k = p.count++ * STRIDE;
    d[k] = x; d[k + 1] = y; d[k + 2] = z; d[k + 3] = size; d[k + 4] = yaw; d[k + 5] = pitch; d[k + 6] = roll; d[k + 7] = bend; d[k + 8] = phase; d[k + 9] = amp; d[k + 10] = seen; d[k + 11] = beat;
  }

  end() {
    this.drawn = this.triangles = 0;
    for (const s of this.pools) for (const p of s) {
      p.mesh.visible = p.count > 0; if (!p.count) continue;
      p.geometry.instanceCount = p.count; this.drawn += p.count; this.triangles += p.count * (p.geometry.index!.count / 3);
      p.buffer.clearUpdateRanges(); p.buffer.addUpdateRange(0, p.count * STRIDE); p.buffer.needsUpdate = true;
    }
  }
}
