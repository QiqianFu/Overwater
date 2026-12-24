import { offline } from '../offline';
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraViewMatrix, float, hash, instanceIndex, int, mix, modelWorldMatrix, normalWorldGeometry, positionGeometry, positionLocal, positionView, positionWorld, smoothstep, texture, time, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { plantAtlas } from './atlas';

type F = Node<'float'>; type V3 = Node<'vec3'>;
const DULL = [0.72, 0.8, 0.7] as const, FRESH = [1.22, 1.12, 0.95] as const;
const pcg = (seed: number) => { const s = (Math.imul(seed, 747796405) + 2891336453) >>> 0, w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0; return (((w >>> 22) ^ w) >>> 0) / 2 ** 32; };
/** The shade that foliageMaterial gives to instance `i`, for merged meshes. */
export function leafShade(i: number): [number, number, number] {
  const h = pcg(i + 3), k = pcg(i + 91) * 0.3 + 0.85;
  return DULL.map((d, a) => (d + (FRESH[a] - d) * h) * k) as [number, number, number];
}

/** Where the wind blows to, and how fast its gusts cross the island (m/s). */
export const WIND = { x: 0.82, z: 0.57, speed: 6.5 };
/** Beyond this distance the glint of the sun on leaves has faded out; merged far squares have none. */
const GLINT_END = 95;

/**
 * Leaves, stems and trunks of every plant. Near plants are instanced and textured from the atlas (`merged` = false); far
 * squares are one mesh each without texture, whose vertices carry the plant's shade and random numbers (see place.ts).
 * Both move in the same wind, so nothing stops or jumps where the two meet.
 */
export function foliageMaterial(wind: boolean, merged = false) {
  const m = new THREE.MeshPhongNodeMaterial({ side: THREE.DoubleSide });
  const tint = attribute<'vec3'>('tint', 'vec3'), far = attribute<'vec4'>('far', 'vec4'), near = attribute<'vec4'>('wind', 'vec4');
  // x = sway, y = flutter, z = branch phase, w = palm motion
  const w = merged ? vec4(far.x, 0, far.z, far.y) : near;
  // Compaction changes instanceIndex. Both leaf colour and wind phase need the original slot.
  const index = (merged ? int(far.w.add(0.5)) : Fn((builder: THREE.NodeBuilder) =>
    builder.geometry?.hasAttribute('plantId') ? attribute<'uint'>('plantId', 'uint') : instanceIndex)()) as unknown as typeof instanceIndex;
  const h = hash(index.add(3)) as F, k = hash(index.add(91)) as F;
  let base = tint as unknown as V3;
  if (!merged) {
    const uvl = attribute<'vec3'>('uvl', 'vec3'), leaf = attribute<'vec2'>('leaf', 'vec2');
    const picture = texture(plantAtlas(), uvl.xy).depth(int(uvl.z.add(0.5)));
    // many samples a pixel resolve leaves that the mipmap for one sample would blur away
    const texel = offline.on ? picture.bias(float(-1.5)) : picture;
    m.maskNode = texel.a.greaterThan(0.42);
    // every plant gets its own shade; merged far squares carry it in their vertices (see leafShade)
    base = tint.mul(texel.rgb.mul(255 / 128)).mul(mix(vec3(...DULL), vec3(...FRESH), h).mul(k.mul(0.3).add(0.85))) as unknown as V3;
    // a leaf seen against the sun lets its light through: brighter and yellower. The true face comes from the screen derivatives.
    const sun = uniform(new THREE.Vector3(0, 1, 0)).onRenderUpdate(({ scene }) => {
      const s = scene as (THREE.Scene & { userData: { sunDirection?: THREE.Vector3 } }) | null; if (!s) return undefined;
      if (!s.userData.sunDirection) s.traverse((o) => { const l = o as THREE.DirectionalLight; if (l.isDirectionalLight && !s.userData.sunDirection) s.userData.sunDirection = l.position.clone().sub(l.target.position).normalize(); });
      return s.userData.sunDirection;
    });
    const face = positionWorld.dFdx().cross(positionWorld.dFdy()).normalize(), eye = cameraPosition.sub(positionWorld).normalize();
    const facing = face.mul(face.dot(eye).sign());
    const behind = smoothstep(0.05, 0.6, facing.dot(sun).negate()).mul(leaf.y);
    base = base.mul(mix(vec3(1), vec3(1.75, 1.62, 0.7), behind)) as unknown as V3;
    const close = smoothstep(GLINT_END, GLINT_END * 0.5, positionView.z.negate());
    m.specularNode = vec3(1, 0.97, 0.9).mul(leaf.x).mul(close).mul(0.07);
    m.shininessNode = float(48);
  } else { m.specularNode = vec3(0); m.shininessNode = float(26); }
  m.colorNode = base;
  // the stored normals point away from the crown; do not flip them on the back of a leaf, or half of the leaves turn black
  m.normalNode = cameraViewMatrix.mul(vec4(normalWorldGeometry, 0)).xyz.normalize();
  if (wind) {
    // positionLocal already includes the instance matrix here; the far squares only need their own offset
    const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz, g = merged ? world : positionGeometry;
    // coconut palms keep the motion they always had: each palm on its own
    const phase = time.mul(1.2).add(h.mul(6.28));
    const flutter = time.mul(3.1).add(g.x.mul(1.9)).add(g.z.mul(2.3)).add(h.mul(20)).sin().mul(0.28);
    const lull = time.mul(0.31).add(k.mul(1.5)).sin().mul(0.35).add(0.75);
    const palm = vec3(phase.sin().add(flutter).mul(lull), flutter.mul(0.5), phase.mul(0.83).add(1).sin().mul(lull)).mul(w.w);
    // everything else leans with gusts that travel downwind, so neighbours move one after the other
    const along = world.x.mul(WIND.x).add(world.z.mul(WIND.z)), across = world.z.mul(WIND.x).sub(world.x.mul(WIND.z));
    const g1 = along.mul(0.07).sub(time.mul(0.07 * WIND.speed)).add(across.mul(0.045).add(time.mul(0.13)).sin().mul(1.3)).sin();
    const g2 = along.mul(0.19).sub(time.mul(0.19 * WIND.speed * 0.8)).add(across.mul(0.11)).sin();
    const gust = g1.mul(0.32).add(g2.mul(0.18)).add(0.5);
    // the plant rocks back and forth while it leans; the phase runs through its crown, and each branch adds its own
    const turn = w.z.mul(6.283), rock = time.mul(1.9).sub(along.mul(0.45)).add(across.mul(0.3)).add(turn.mul(0.35)).sin();
    const lean = gust.mul(0.75).add(rock.mul(gust.mul(0.45).add(0.2)));
    const branch = time.mul(2.7).add(turn).add(along.mul(0.8)).sin().mul(gust.mul(0.5).add(0.3));
    const tremble = time.mul(7.3).add(world.x.mul(5.1)).add(world.y.mul(6.3)).add(world.z.mul(4.7)).add(turn.mul(3)).sin().add(time.mul(11.9).add(world.x.mul(8.3)).sub(world.z.mul(7.1)).sin().mul(0.5)).mul(gust.mul(0.7).add(0.3)).mul(w.y);
    const push = vec2(WIND.x, WIND.z).mul(lean.mul(w.x)).add(vec2(WIND.z, -WIND.x).mul(branch.mul(w.x).mul(0.35).add(tremble.mul(0.5))));
    const sink = lean.mul(w.x).abs().mul(-0.18).add(branch.mul(w.x).mul(0.2)).add(tremble);
    m.positionNode = positionLocal.add(palm).add(vec3(push.x, sink, push.y));
  }
  return m;
}
