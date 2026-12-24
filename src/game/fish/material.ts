import * as THREE from 'three/webgpu';
import { Discard, Fn, attribute, cameraPosition, cameraViewMatrix, cos, faceDirection, float, normalGeometry, positionGeometry, screenCoordinate, sin, smoothstep, texture, time, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { noiseAt } from '../../world/noise';
import { day } from '../../world/daylight';
import type { TimeOfDay } from '../../world/settings';

type F = Node<'float'>; type V3 = Node<'vec3'>; type V4 = Node<'vec4'>;
/** Waves along the body per body length, times 2 pi. */
export const WAVE = 5.5;

/** A cheap pattern of noise per pixel, for fading by leaving out pixels. */
export const speckle = () => screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715)).fract().mul(52.9829189).fract() as unknown as F;
/** Sunlight that the waves gather into moving bright lines; about 1 on average. */
export const dapple = (p: Node<'vec2'>) => noiseAt(p.add(vec2(time.mul(0.31), time.mul(0.17))) as unknown as Node<'vec2'>, 1 / 2.3).r.add(noiseAt(p.sub(vec2(time.mul(0.23), time.mul(-0.2))) as unknown as Node<'vec2'>, 1 / 1.37, 0.4).r).sub(1).abs().oneMinus().pow(5).mul(1.6).add(0.72) as unknown as F;

/**
 * The one material of everything that swims. Each animal is an instance with
 * iPos = x, y, z, length; iDir = heading, pitch, roll, bend; iAnim = phase of the stroke, its size, visibility 0..1, beat of fins or wings.
 * The body wave and the beat of the wings are computed in the vertex shader from the phase, which the simulation advances
 * with the distance swum.
 */
export function fishMaterial(atlas: THREE.Texture, _t: TimeOfDay, far: { value: number }) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  const iPos = attribute<'vec4'>('iPos', 'vec4') as unknown as V4, iDir = attribute<'vec4'>('iDir', 'vec4') as unknown as V4, iAnim = attribute<'vec4'>('iAnim', 'vec4') as unknown as V4, anim = attribute<'vec3'>('anim', 'vec3') as unknown as V3;
  const limit = uniform(far.value).onFrameUpdate(() => far.value);
  const turn = (v: V3) => {
    const cr = cos(iDir.z), sr = sin(iDir.z), cp = cos(iDir.y), sp = sin(iDir.y), cy = cos(iDir.x), sy = sin(iDir.x);
    const y1 = v.y.mul(cr).sub(v.z.mul(sr)), z1 = v.y.mul(sr).add(v.z.mul(cr));
    const x2 = v.x.mul(cp).sub(y1.mul(sp)), y2 = v.x.mul(sp).add(y1.mul(cp));
    return vec3(x2.mul(cy).add(z1.mul(sy)), y2, z1.mul(cy).sub(x2.mul(sy))) as unknown as V3;
  };
  const p = positionGeometry, s = float(0.5).sub(p.x), arg = iAnim.x.sub(s.mul(WAVE));
  const swing = iAnim.y.mul(anim.x), bent = vec3(p.x, p.y.add(iAnim.w.mul(anim.y).mul(sin(iAnim.x.add(anim.z)))), p.z.add(swing.mul(sin(arg))).add(iDir.w.mul(s).mul(s))) as unknown as V3;
  m.positionNode = turn(bent).mul(iPos.w).add(iPos.xyz);
  // the wave shears the body sideways, so the normals lean the other way
  const slope = swing.mul(cos(arg)).mul(-WAVE).add(iDir.w.mul(s).mul(2)), n = normalGeometry;
  const normal = varying(turn(vec3(n.x.add(slope.mul(n.z)), n.y, n.z) as unknown as V3), 'fishNormal');
  const seen = varying(iAnim.z.mul(smoothstep(limit, limit.sub(8), iPos.xyz.sub(cameraPosition).length())), 'fishSeen');
  const nw = normal.normalize().mul(faceDirection) as unknown as V3;
  m.normalNode = cameraViewMatrix.mul(vec4(nw, 0)).xyz;
  const world = varying(turn(bent).mul(iPos.w).add(iPos.xyz), 'fishWorld') as unknown as V3;
  const paint = texture(atlas, uv());
  m.colorNode = Fn(() => {
    Discard(seen.lessThan(speckle().mul(0.98).add(0.01)));
    // under water the light comes in moving patches, strongest on what faces up
    return paint.rgb.mul(dapple(world.xz as unknown as Node<'vec2'>).sub(1).mul(nw.y.max(0)).mul(smoothstep(0.2, -0.3, world.y)).add(1));
  })();
  // scales mirror the sun, and the pale sky above when the fish rolls onto its side in a turn
  const view = cameraPosition.sub(world).normalize(), half = view.add(day.sun).normalize();
  const flash = nw.dot(half).max(0).pow(28).mul(1.4).add(nw.y.max(0).pow(3).mul(iDir.z.abs().add(iDir.w.abs().mul(2)).min(1)).mul(0.9));
  m.emissiveNode = day.sunColor.mul(day.daylight).mul(flash).mul(paint.a).mul(0.55);
  return m;
}
