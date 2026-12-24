import { offline } from '../offline';
import * as T from 'three/webgpu';
import { cameraPosition, mix, positionWorld, vec2, vec3 } from 'three/tsl';
import { day } from '../daylight';
import { noiseAt } from '../noise';
import { seaStrength, seaTime, ss } from './surf';
import { whitecapsN } from './swellNodes';
import type { SkyColor } from '../materials';

const REACH = offline.on ? 3 : 1;
/** Common above-water appearance beyond the reef, including free riding. */
export function blueWater(sky: SkyColor, level: number, gradient: T.Node<'vec2'>, front: T.Node<'vec4'>, exposure: T.Node<'float'>) {
  const t = seaTime as T.Node<'float'>, p = positionWorld.xz, eye = cameraPosition.sub(positionWorld), d = eye.length(), view = eye.normalize();
  const gust = noiseAt(p.sub(vec2(.58, -.28).mul(t)), 1 / 87.13, .32);
  const warped = p.add(gust.rg.sub(.5).mul(2.6));
  const a = noiseAt(warped.sub(vec2(.35, -.2).mul(t)), 1 / 7);
  const b = noiseAt(vec2(warped.x.mul(.94).sub(warped.y.mul(.34)), warped.x.mul(.34).add(warped.y.mul(.94))).sub(vec2(.31, -.22).mul(t)), 1 / 2.87, .4);
  let wind = a.rg.sub(.5).mul(.16).add(b.rg.sub(.5).mul(.116));
  if (level) wind = wind.add(noiseAt(p.sub(vec2(.16, -.13).mul(t)), 1 / .97).ga.sub(.5).mul(.053).mul(ss(65, 9, d) as T.Node<'float'>));
  // Short wind ripples comb the faces. Break their alignment with the
  // two independently drifting fields rather than repeating a normal tile.
  const comb = noiseAt(vec2(p.x.mul(.88).sub(p.y.mul(.47)), p.y.mul(.88).add(p.x.mul(.47)))
    .sub(vec2(.74, .07).mul(t)).add(a.rg.mul(.22)), 1 / 11.4, .27);
  wind = wind.add(vec2(.136, -.072).mul(comb.b.sub(.5))).mul(comb.r.mul(.72).add(.74));
  const slope = gradient.mul(ss(565 * REACH, 135 * REACH, d)).add(wind.mul(ss(640, 10, d).mul(.83).add(.17)));
  const normal = vec3(slope.x.negate(), 1, slope.y.negate()).normalize();
  const facing = view.dot(normal).clamp(.025, 1), ray = view.negate().reflect(normal);
  const refl = sky(vec3(ray.x, ray.y.abs().add(.065), ray.z).normalize());
  const sun = ray.dot(day.sun).saturate();
  const fresnel = facing.oneMinus().pow(5).mul(ss(520, 28, d).mul(.62).add(.18)).add(.037);
  const glitter = day.sunColor.mul(day.glint).mul(sun.pow(440).mul(4.8).add(sun.pow(37).mul(.09))).mul(day.daylight);
  const light = normal.dot(day.sun).mul(.48).add(.32);
  const sea = day.deepWater.mul(day.light).mul(light).add(day.light.mul(vec3(0, .029, .029)).mul(positionWorld.y.add(.36).max(0)));
  const foam = whitecapsN(p, t, front, d, a, b, gust).mul(seaStrength).mul(exposure);
  const body = mix(sea, refl, fresnel).add(glitter).add(day.sheen.mul(sun.pow(26)));
  return mix(body, day.light.mul(vec3(.94, 1, 1)).add(.042), foam);
}
