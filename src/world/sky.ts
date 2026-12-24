import * as THREE from 'three/webgpu';
import {
  Fn, cameraPosition, color, equirectDirection, equirectUV, float, fog, mix, positionView, positionWorld, positionWorldDirection, renderGroup, smoothstep, texture, uniform, uv, vec3, vec4,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { day } from './daylight';
import type { SkyColor } from './materials';
import { noiseAt } from './noise';
import type { Tier, TimeOfDay } from './settings';
import { buildNightSky } from './nightsky';
import { CachedShadow } from './shadows';

type V3 = Node<'vec3'>;

/** Computes the sky once into a panorama. The background, glass and water all read it. */
export function bakeSky(renderer: THREE.WebGPURenderer, t: TimeOfDay, into?: THREE.RenderTarget) {
  const target = into ?? new THREE.RenderTarget(2048, 1024, { type: THREE.HalfFloatType, depthBuffer: false });
  target.texture.wrapS = THREE.RepeatWrapping;
  const sun = new THREE.Vector3(...(t.skySun ?? t.sun)).normalize();
  const m = new THREE.NodeMaterial();
  m.fragmentNode = Fn(() => {
    const d = equirectDirection(uv()).toVar(), y = d.y.max(0);
    const s = d.dot(vec3(sun.x, sun.y, sun.z)).clamp(0, 1);
    const base = mix(color(t.horizon), color(t.zenith), y.pow(0.45)).toVar();
    if (t.glow !== undefined) {
      // a low sun: the horizon burns on its side of the sky and stays cool on the other, and the band is narrow
      const flat = d.xz.normalize().dot(vec3(sun.x, 0, sun.z).normalize().xz).mul(0.5).add(0.5), side = flat.pow(2.2), low = float(1).sub(y).pow(7);
      base.assign(mix(base, color(t.glow), side.mul(low).mul(0.92)));
      base.addAssign(color(t.glow).mul(s.pow(5).mul(0.35)).mul(float(1).sub(y).pow(3)));
    }
    base.addAssign(color(t.sunColor).mul(s.pow(8).mul(0.1).add(s.pow(90).mul(0.35))).mul(t.halo ?? 1));
    // small trade-wind clouds on a flat layer, thinning out overhead
    const p = d.xz.div(y.add(0.12)) as unknown as Node<'vec2'>;
    const n = noiseAt(p, 0.13).r.mul(0.6).add(noiseAt(p, 0.41, 0.3).r.mul(0.28)).add(noiseAt(p, 1.3, 0.6).g.mul(0.12));
    const cut = float(1 - t.cloudCover) as Node<'float'>, c = smoothstep(cut, cut.add(0.2), n).mul(smoothstep(0.01, 0.12, d.y)).mul(smoothstep(0.95, 0.35, y).mul(0.75).add(0.15));
    let cloud = color(t.cloudColor).mul(smoothstep(cut.add(0.3), cut, n).mul(0.25).add(0.85)) as unknown as V3;
    // clouds near a low sun are lit from below and from the side: their thin edges take its colour
    if (t.cloudGlow !== undefined) cloud = mix(cloud, color(t.cloudGlow), s.mul(0.5).add(0.5).pow(3).mul(smoothstep(cut.add(0.34), cut, n).mul(0.75).add(0.25))) as unknown as V3;
    base.assign(mix(base, cloud, c.mul(0.9)));
    if (!t.moon) base.addAssign(color(t.sunColor).mul(smoothstep(0.99985, 0.99996, s)).mul(30).mul(float(1).sub(c)));
    return vec4(base.mul(t.skyIntensity), c); // alpha: how much cloud, for the stars
  })();
  const quad = new THREE.QuadMesh(m), before = renderer.getRenderTarget();
  renderer.setRenderTarget(target); quad.render(renderer); renderer.setRenderTarget(before);
  m.dispose();
  return target;
}

export const skyColor = (map: THREE.Texture): SkyColor => (direction) => texture(map, equirectUV(direction)).level(float(0)).rgb as unknown as V3;

export function buildSky(renderer: THREE.WebGPURenderer, scene: THREE.Scene, t: TimeOfDay, tier: Tier, resort: { center: THREE.Vector3; radius: number }) {
  const panorama = bakeSky(renderer, t), map = panorama.texture, sky = skyColor(map);
  scene.backgroundNode = sky(positionWorldDirection as unknown as V3);
  const under = uniform(0).setGroup(renderGroup); // read by still objects too, see freeze() in chunks.ts
  // In a pool: height of its surface (far below everything = not in a pool). Its water is clear, and what stands above it is seen through little of it.
  const pool = uniform(-999).setGroup(renderGroup);
  const distance = positionView.length();
  const haze = float(1).sub(distance.mul(day.fogDensity.negate()).exp());
  // Under water every colour is lost at its own rate, red first: pale sand turns blue-green within some ten metres, shapes
  // stay clear to 10 m, are outlines at 20 m and have gone into the colour of the water at 30 to 40 m (a clear day on an atoll).
  const murk = vec3(1).sub(vec3(-0.075, -0.042, -0.034).mul(distance).exp());
  // What takes their place is sunlight scattered by the water between: bright towards the surface and dark downwards, less
  // and bluer the deeper the eye is, and little where the eye is in a cave (`gloom`, set per frame), so that no even bright
  // veil lies over what is dark.
  const gloom = uniform(0).setGroup(renderGroup), deep = cameraPosition.y.min(0);
  const rise = positionWorld.sub(cameraPosition).normalize().y, dive = day.diveWater.mul(smoothstep(-0.55, 0.5, rise).mul(0.85).add(0.4)).mul(day.level)
    .mul(vec3(0.09, 0.034, 0.02).mul(deep).exp()).mul(gloom.mul(-0.75).add(1));
  const ray = positionWorld.sub(cameraPosition), inside = pool.greaterThan(-900).and(under.greaterThan(0.5)), out = pool.sub(cameraPosition.y).max(0).div(ray.y.max(0.0001)).min(1); // share of the way that lies in the water
  const basin = color(0x58c3d6).mul(day.level), tint = float(1).sub(distance.mul(out).mul(-0.055).exp());
  scene.fogNode = fog(inside.select(basin, mix(day.fogColor, dive, under)) as unknown as V3, inside.select(vec3(tint), mix(vec3(haze), murk, under)) as unknown as Node<'float'>);
  const ambient = new THREE.HemisphereLight(t.ambientSky, t.ambientGround, t.ambientIntensity); scene.add(ambient);
  const sun = new THREE.DirectionalLight(t.sunColor, t.sunIntensity);
  sun.position.set(...t.sun).normalize().multiplyScalar(450);
  sun.castShadow = true; scene.add(sun, sun.target);
  const shadows = new CachedShadow(sun, tier, resort);
  (sun.shadow as unknown as { shadowNode: unknown }).shadowNode = shadows;
  scene.userData.sunDirection = new THREE.Vector3(...t.sun).normalize(); // read by the leaves, see vegetation/material.ts
  const night = buildNightSky(scene, (d: Node) => texture(map, equirectUV(d as unknown as V3)).level(float(0)).a, tier.lod < 1 ? 1400 : 2600);
  night.visible = !!t.moon;
  /** Another time of day: the same lights and the same panorama, with new values. */
  const retime = (next: TimeOfDay) => {
    bakeSky(renderer, next, panorama); night.visible = !!next.moon;
    ambient.color.set(next.ambientSky); ambient.groundColor.set(next.ambientGround); ambient.intensity = next.ambientIntensity;
    sun.color.set(next.sunColor); sun.intensity = next.sunIntensity; sun.position.set(...next.sun).normalize().multiplyScalar(450);
    (scene.userData.sunDirection as THREE.Vector3).set(...next.sun).normalize();
    shadows.turn(sun.position.clone().normalize());
  };
  return { sky, sun, ambient, night, shadows, under, pool, gloom, retime };
}
