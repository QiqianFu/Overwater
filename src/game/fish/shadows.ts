import * as THREE from 'three/webgpu';
import { attribute, cos, float, mix, positionGeometry, sin, smoothstep, uv, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { CAMERA_ONLY } from '../../world/chunks';
import { now } from '../../world/daylight';
import type { TimeOfDay } from '../../world/settings';

const STRIDE = 8;

/**
 * Soft dark spots on the sea bed below the animals near the player. They stand in for real shadows, which fish do not
 * cast: the cached shadow maps hold only things that never move. A spot multiplies what is already drawn, so it is
 * drawn after the bed and before the sea, which then shows it through the surface like everything else.
 */
export class Shade {
  readonly mesh: THREE.Mesh;
  private data: Float32Array; private buffer: THREE.InstancedInterleavedBuffer; private geometry = new THREE.InstancedBufferGeometry(); private count = 0;
  /** Horizontal offset of a shadow per metre of height above the bed, and how dark shadows are at this time of day. */
  get lean(): [number, number] { const sun = now.sun; return [-sun.x / Math.max(0.2, sun.y), -sun.z / Math.max(0.2, sun.y)]; }
  get strength() { return Math.max(0, Math.min(1, (now.sun.y - 0.15) * 2.5)) * Math.min(1, now.time.sunIntensity / 2); }

  constructor(_t: TimeOfDay, readonly capacity: number) {
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (const k of ['position', 'uv']) this.geometry.setAttribute(k, quad.getAttribute(k)); this.geometry.setIndex(quad.index);
    this.data = new Float32Array(capacity * STRIDE); this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE); this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('sPos', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0)); this.geometry.setAttribute('sSize', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    this.geometry.instanceCount = 0;
    const m = new THREE.MeshBasicNodeMaterial({ depthWrite: false, fog: false, toneMapped: false });
    // result = what is there, times the colour of this material: white leaves it as it is
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.ZeroFactor; m.blendDst = THREE.SrcColorFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
    const at = attribute<'vec4'>('sPos', 'vec4') as unknown as Node<'vec4'>, size = attribute<'vec4'>('sSize', 'vec4') as unknown as Node<'vec4'>, p = positionGeometry;
    const x = p.x.mul(size.x), z = p.z.mul(size.y), c = cos(at.w), s = sin(at.w);
    m.positionNode = vec3(x.mul(c).add(z.mul(s)).add(at.x), at.y, z.mul(c).sub(x.mul(s)).add(at.z));
    const d = uv().sub(0.5).length().mul(2);
    m.colorNode = vec3(mix(float(1), float(0.3), smoothstep(1, size.w, d).mul(size.z))); // linear: about 0.58 on screen
    this.mesh = new THREE.Mesh(this.geometry, m);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.castShadow = this.mesh.receiveShadow = false; this.mesh.visible = false;
    this.mesh.renderOrder = 1; // after the bed, before the sea
    this.mesh.layers.set(CAMERA_ONLY);
  }

  begin() { this.count = 0; }
  /** A spot at a place on the bed: length and width in metres, darkness 0..1, and how sharp its edge is (0 = soft, 1 = hard). */
  add(x: number, y: number, z: number, yaw: number, length: number, width: number, dark: number, sharp: number) {
    if (this.count >= this.capacity) return;
    const d = this.data, k = this.count++ * STRIDE; d[k] = x; d[k + 1] = y; d[k + 2] = z; d[k + 3] = yaw; d[k + 4] = length; d[k + 5] = width; d[k + 6] = dark; d[k + 7] = 0.85 * sharp;
  }
  end() {
    this.mesh.visible = this.count > 0; if (!this.count) return;
    this.geometry.instanceCount = this.count; this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, this.count * STRIDE); this.buffer.needsUpdate = true;
  }
}
