/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CAMERA_ONLY } from '../../../world/chunks';
import { frameDepth } from '../../../world/water/frame';
import { ABOVE, BELOW, HALF, JOIN, RANGE, STEP, WINDOW, type Fan } from './fan';

// The fans of light on the ground. A box around each fan is drawn after everything solid; every pixel of it finds the
// point of the world it shows from the depth of the picture so far and asks whether that point lies in the fan: within the
// angle, within the reach of the light in its direction (the numbers of Fan.win, which also decide whether the player is
// seen), on a floor near the guard's own. So the light lies on sand, planks, steps and bushes alike, never floats and never
// flickers against the ground, and a wall cuts it where it cuts the guard's sight.

type N = any;
const { Discard, Fn, abs, atan, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraWorldMatrix, clamp, cos, float, floor, fwidth, instanceIndex, int, min, mix, mod, perspectiveDepthToViewZ, positionGeometry, screenUV, select, sin, smoothstep, storage, uniform, varying, vec3, vec4 } = TSL as N;

/** Numbers per fan in the buffer: place, angle, window, colour, strength, then the reach of every direction of the window. */
const HEAD = 12, STRIDE = HEAD + WINDOW;
/** Colours of a torch that searches, of one that has noticed something, and of one that is after the player. */
export const TINTS = [new THREE.Color(1, 0.9, 0.7), new THREE.Color(1, 0.55, 0.08), new THREE.Color(1, 0.1, 0.06)];

export class FanLight {
  readonly group = new THREE.Group(); readonly data: Float32Array; count = 0;
  /** How strongly the fan brightens what is there, and how much light it adds on top; for tuning. */
  readonly lift = uniform(1.0); readonly glow = uniform(0.1);
  private buffer: THREE.StorageBufferAttribute; private meshes: THREE.Mesh[] = []; private geometry: THREE.InstancedBufferGeometry; private warm = 4;

  constructor(readonly capacity: number) {
    this.data = new Float32Array(capacity * STRIDE); this.buffer = new THREE.StorageBufferAttribute(this.data, 1); this.buffer.setUsage(THREE.DynamicDrawUsage);
    const box = new THREE.BoxGeometry(1, 1, 1), g = (this.geometry = new THREE.InstancedBufferGeometry()); g.setAttribute('position', box.getAttribute('position')); g.setIndex(box.index); g.instanceCount = 1;
    const store: N = storage(this.buffer, 'float', capacity * STRIDE).toReadOnly(), base: N = instanceIndex.mul(STRIDE), head = (i: number): N => store.element(base.add(i));
    // the box: from the guard forwards as far as the light goes, as wide as the fan at its end, from the sea bed to the knee
    const angle: N = head(3), s: N = sin(angle), c: N = cos(angle), local: N = positionGeometry, forward: N = local.z.add(0.5).mul(RANGE + 0.4), side: N = local.x.mul(2 * RANGE * Math.sin(HALF) + 1), up: N = mix(-BELOW - 0.2, ABOVE + 0.2, local.y.add(0.5));
    const position: N = vec3(head(0).add(s.mul(forward)).add(c.mul(side)), head(1).add(up), head(2).add(c.mul(forward)).sub(s.mul(side)));
    const flat = (n: N, name: string): N => (varying(n, name) as N).setInterpolation('flat');
    const origin: N = flat(vec3(head(0), head(1), head(2)), 'fanOrigin'), window: N = flat(vec3(head(4), head(5), head(9)), 'fanWindow'), tint: N = flat(vec3(head(6), head(7), head(8)), 'fanTint'), first: N = flat(float(base).add(HEAD), 'fanFirst');
    const amount: N = Fn(() => {
      // the point of the world behind this pixel
      const project: N = cameraProjectionMatrix, ndc: N = screenUV.mul(2).sub(1), ray: N = cameraWorldMatrix.mul(vec4(ndc.x.div(project.element(int(0)).x), ndc.y.negate().div(project.element(int(1)).y), -1, 0)).xyz;
      const there: N = perspectiveDepthToViewZ(frameDepth(screenUV), cameraNear, cameraFar).negate(), under: N = cameraPosition.add(ray.mul(there)).toVar();
      // over the sea the light lies on the water, not on the bed below it
      const wet: N = under.y.lessThan(-0.02).and(cameraPosition.y.greaterThan(0.05)), point: N = select(wet, cameraPosition.add(ray.mul(cameraPosition.y.div(ray.y.negate().max(1e-4)))), under).toVar();
      const dx: N = point.x.sub(origin.x), dz: N = point.z.sub(origin.z), r: N = dx.mul(dx).add(dz.mul(dz)).sqrt().toVar(), high: N = point.y.sub(origin.y);
      const rel: N = mod(atan(dx, dz).sub(window.x), Math.PI * 2).toVar(), f: N = rel.div(STEP), i: N = clamp(floor(f), 0, WINDOW - 2).toVar(), t: N = f.sub(i);
      const a: N = store.element(int(first.add(i))), b: N = store.element(int(first.add(i).add(1))), reach: N = select(abs(a.sub(b)).lessThan(JOIN), mix(a, b, t), select(t.lessThan(0.5), a, b));
      // metres inside the outline; its edge is one pixel wide wherever one looks from
      const within: N = min(float(HALF).sub(abs(rel.sub(window.y))).mul(r), reach.sub(r)).toVar(), soft: N = clamp(fwidth(within), 0.003, 0.2);
      const edge: N = smoothstep(0, soft.mul(1.3), within), band: N = smoothstep(-BELOW, -BELOW + 0.5, high).mul(smoothstep(ABOVE, ABOVE - 0.25, high));
      const out: N = edge.mul(band).mul(window.z).toVar(); Discard(out.lessThan(0.004));
      // brightest a few steps ahead of him, weaker towards the end; nothing at his own feet
      return out.mul(smoothstep(0.2, 1.2, r)).mul(mix(1, 0.55, smoothstep(2, RANGE, r))).mul(select(wet, 0.6, 1));
    })();
    const make = (add: boolean) => {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide }); m.fog = false; m.toneMapped = false; m.positionNode = position;
      if (add) m.blending = THREE.AdditiveBlending; else { m.blending = THREE.CustomBlending; m.blendSrc = THREE.DstColorFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
      m.colorNode = vec4(tint.mul(amount).mul(add ? this.glow : this.lift), 1);
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = add ? 8.8 : 8.7; mesh.layers.set(CAMERA_ONLY); mesh.castShadow = mesh.receiveShadow = false;
      this.meshes.push(mesh); this.group.add(mesh);
    };
    // first it brightens what is there, as light does: sand more than dark planks; then a little light of its own, for the black corners
    make(false); make(true);
    // one fan of no strength is drawn in the first frames, so that the shaders are ready before the first raid
    this.data[9] = 0; this.meshes[0].onBeforeRender = () => { if (this.warm > 0 && --this.warm === 0 && !this.count) this.show(0); };
  }

  begin() { this.count = 0; }
  /** `strength` 0..1 fades a fan in the distance; `mix` 0..2 runs through TINTS. */
  add(f: Fan, strength: number, tone: number) {
    if (this.count >= this.capacity) return; const d = this.data, k = this.count++ * STRIDE, i = Math.min(1, Math.floor(tone)), u = tone - i, a = TINTS[i], b = TINTS[i + 1];
    let mid = (f.angle - f.start) % (Math.PI * 2); if (mid < 0) mid += Math.PI * 2; let start = f.start % (Math.PI * 2); if (start < 0) start += Math.PI * 2;
    d[k] = f.x; d[k + 1] = f.y; d[k + 2] = f.z; d[k + 3] = f.angle; d[k + 4] = start; d[k + 5] = mid; d[k + 6] = a.r + (b.r - a.r) * u; d[k + 7] = a.g + (b.g - a.g) * u; d[k + 8] = a.b + (b.b - a.b) * u; d[k + 9] = strength;
    d.set(f.fill(), k + HEAD);
  }
  end() { this.show(this.count); if (this.count) { this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, this.count * STRIDE); this.buffer.needsUpdate = true; } }
  private show(n: number) { const on = n > 0 || this.warm > 0; for (const m of this.meshes) { m.visible = on; (m as unknown as { count: number }).count = Math.max(1, n); } this.geometry.instanceCount = Math.max(1, n); if (!n) this.data[9] = 0; if (!n && on) this.buffer.needsUpdate = true; }
  dispose() { this.group.removeFromParent(); this.geometry.dispose(); for (const m of this.meshes) (m.material as THREE.Material).dispose(); }
}
