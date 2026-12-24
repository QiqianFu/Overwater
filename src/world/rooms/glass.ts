/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { SkyColor, RoomShade } from '../materials';
import { day } from '../daylight';
import type { TimeOfDay } from '../settings';
import { noiseAt } from '../noise';
import { ringShadeN, ringSlopeN } from '../water/ripples';

type N = any;
const { attribute, cameraPosition, positionGeometry, sin, uniform, vec2, faceDirection, float, mix, normalWorldGeometry, positionWorld, reflect, time, vec3, vec4, exp } = TSL as N;

/**
 * Panes. A pane is a thin closed box and only its near face is drawn, so it is seen once from either side. It is blended
 * over the finished frame: the sea (an opaque mesh that reads the frame before it) and the fish are already there, seen
 * from above and, by a diver, from below through the surface.
 */
export function glassMaterial(room: RoomShade, sky: SkyColor) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true });
  const n: N = normalWorldGeometry.normalize(), view: N = positionWorld.sub(cameraPosition).normalize(), tint: N = attribute('tint', 'vec3');
  const facing: N = view.negate().dot(n).clamp(0, 1), plain: N = float(1).sub(facing).pow(5).mul(0.92).add(n.y.abs().greaterThan(0.9).select(0.12, 0.075)); // a floor is of several sheets
  // panes of a bluish grey are frosted: they scatter, so nothing is mirrored in them
  const etched: N = tint.b.greaterThan(tint.g).and(tint.r.lessThan(0.35));
  const bounce: N = reflect(view, n), inside: N = (room.mirror as N)(n, view, etched.select(1, 0)), out: N = sky(vec3(bounce.x, bounce.y.abs(), bounce.z).normalize() as N);
  // seen from a room the pane mirrors the room, from outside the sky
  const image: N = mix(out, inside.rgb, inside.w);
  const fresnel: N = etched.select(0.03, plain);
  // clear ones are green towards the edge, where one looks through more of them
  const frost: N = etched.select(0.82, 0), body: N = float(0.05).add(facing.max(0.2).reciprocal().sub(1).mul(0.035)).min(0.3).max(frost);
  const own: N = mix(tint.mul(tint), tint.sqrt(), frost).mul((room.light as N)(n).rgb).mul(frost.mul(0.1).add(0.26));
  const alpha: N = fresnel.add(body.mul(fresnel.oneMinus()));
  m.colorNode = vec4(image.mul(fresnel).add(own.mul(body)), alpha);
  m.fog = false;
  return m;
}

/** The surface of a pool: ripples, sun glints, the mirrored sky, and blue that thickens with the way the view takes through the water. */
export function poolMaterial(room: RoomShade, sky: SkyColor, _t: TimeOfDay, depth: number) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide }), sun: N = day.sun;
  // rings from what has touched the water (world.water.disturb); this slope is the negative of the usual one
  const touched: N = ringSlopeN(positionWorld.xz, positionWorld.y).toVar();
  const w: N = positionWorld.xz, wave = (p: N, scale: number, o: number): N => (noiseAt(p, scale, o) as N).rg.sub(0.5);
  const slope: N = wave(w.add(time.mul(0.1)), 1 / 1.9, 0).mul(0.1).add(wave(w.mul(1.3).sub(time.mul(0.07)), 1 / 1.1, 0.4).mul(0.08)).add(wave(vec2(w.y, w.x).add(time.mul(vec2(0.13, -0.09))), 1 / 0.43, 0.7).mul(0.07)).sub(touched);
  const n: N = vec3(slope.x, 1, slope.y).normalize().mul(faceDirection), view: N = positionWorld.sub(cameraPosition).normalize(), facing: N = view.negate().dot(n).clamp(0.03, 1);
  const fresnel: N = float(1).sub(facing).pow(5).mul(0.97).add(0.025), bounce: N = reflect(view, n), tint: N = attribute('tint', 'vec3'), E: N = (room.light as N)(vec3(0, 1, 0)).rgb;
  const path: N = float(depth).mul(float(1).add(facing.max(0.35).reciprocal()).mul(0.5)), thick: N = exp(path.mul(-0.75)).oneMinus(), above: N = faceDirection.greaterThan(0);
  const glint: N = bounce.dot(sun).max(0).pow(520).mul((day.sunIntensity as N).div(3).min(1).mul(9));
  const image: N = sky(vec3(bounce.x, bounce.y.abs().max(0.02), bounce.z).normalize() as N), body: N = tint.mul(E.mul(0.3).add(0.42)).mul(slope.x.add(slope.y).mul(3).add(1)).mul(ringShadeN(touched));
  const cover: N = above.select(fresnel.add(thick.mul(fresnel.oneMinus())), float(0.25).add(fresnel.mul(0.6)));
  m.colorNode = vec4(above.select(image.mul(fresnel).add(body.mul(thick).mul(fresnel.oneMinus())).add(glint), body.mul(cover)), cover);
  return m;
}

/**
 * Bed nets and white curtains: thin white cloth that glows with the light from behind. Blended without depth; since every
 * layer has nearly the same colour, the order of the layers does not matter. `breeze` (0..1) lets it sway.
 */
export function clothMaterial(room: RoomShade, top: number) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide }), breeze: N = uniform(0);
  const p: N = positionGeometry, hang: N = float(top).sub(p.y).max(0).mul(0.45).min(1.1), s: N = p.x.mul(1.7).add(p.z.mul(2.3));
  m.positionNode = p.add(vec3(sin(time.mul(0.9).add(s)), 0, sin(time.mul(1.13).add(s.mul(0.8))).add(0.35)).mul(hang.mul(hang)).mul(breeze).mul(0.022));
  const n: N = normalWorldGeometry.normalize().mul(faceDirection), view: N = positionWorld.sub(cameraPosition).normalize(), facing: N = view.dot(n).abs().max(0.12);
  // light on this side, and light that comes through from the other
  const front: N = (room.light as N)(n).rgb, back: N = (room.light as N)(n.negate()).rgb, tint: N = attribute('tint', 'vec3');
  const alpha: N = float(1).sub(exp(float(-0.5).div(facing)));
  m.colorNode = vec4(tint.mul(front.mul(0.55).add(back.mul(0.6))).mul(1 / Math.PI).mul(alpha), alpha);
  return { material: m, breeze };
}
