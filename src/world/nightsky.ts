/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CAMERA_ONLY } from './chunks';
import { day } from './daylight';
import { noiseAt } from './noise';

type N = any;
const { cameraPosition, float, hash, instanceIndex, mix, smoothstep, time, uv, vec3, vec4 } = TSL as N;
/** Distance at which the stars and the moon are drawn: beyond everything, within the far plane of the camera. */
const FAR = 5000;

/**
 * Stars and the face of the moon. Neither fits into the sky panorama, where one texel is a sixth of a degree: a star would
 * be a blob six pixels wide. Stars are a few thousand sprites of two pixels, placed by a hash; the moon is one card.
 * `cover(direction)` tells how much cloud the panorama has there. Both are hidden by day and cost nothing then.
 */
export function buildNightSky(scene: THREE.Scene, cover: (direction: N) => N, stars: number) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  {
    const i: N = float(instanceIndex), a: N = hash(i.add(11)).mul(6.2832), y: N = hash(i.add(23)).mul(1.06).sub(0.06), r: N = y.mul(y).oneMinus().max(0).sqrt();
    const d: N = vec3(a.cos().mul(r), y, a.sin().mul(r)).normalize();
    // few bright stars and many faint ones; a band of more of them across the sky stands in for the Milky Way
    const rank: N = hash(i.add(37)), band: N = smoothstep(0.45, 0.0, d.x.mul(0.55).add(d.z.mul(0.35)).add(d.y.mul(-0.75)).abs()), bright: N = rank.pow(7).mul(2.6).add(rank.mul(0.22)).add(0.05).mul(band.mul(0.9).add(0.55));
    const warm: N = hash(i.add(53)), tint: N = mix(vec3(0.72, 0.82, 1), vec3(1, 0.86, 0.68), warm.mul(warm));
    const twinkle: N = (time as N).mul(hash(i.add(71)).mul(3).add(1.5)).add(i).sin().mul(0.22).add(0.88);
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); m.fog = false;
    m.positionNode = (cameraPosition as N).add(d.mul(FAR));
    // two pixels at 1080p and a 60 degree lens; the brightest a little larger
    m.scaleNode = float(FAR * 0.0021).mul(rank.pow(7).mul(0.9).add(1));
    const q: N = uv().sub(0.5).length().mul(2), spot: N = q.mul(q).mul(-4.5).exp().sub(0.011).max(0);
    // dimmed by the haze near the horizon and hidden by clouds
    m.colorNode = vec4(tint.mul(bright).mul(twinkle).mul(spot).mul(smoothstep(-0.02, 0.22, d.y)).mul(cover(d).oneMinus()).mul(day.stars), 1);
    const s = new THREE.Sprite(m) as unknown as THREE.Mesh; (s as unknown as { count: number }).count = stars; s.frustumCulled = false; s.renderOrder = -4; s.layers.set(CAMERA_ONLY);
    group.add(s);
  }
  {
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false }); m.fog = false;
    m.positionNode = (cameraPosition as N).add((day.sun as N).mul(FAR * 0.98));
    m.scaleNode = float(FAR * 0.034); // 1.9 degrees: nearly four times the real moon, as the eye remembers it
    const p: N = uv().sub(0.5).mul(2), r: N = p.length(), disc: N = smoothstep(1.0, 0.96, r);
    // seas and highlands: two scales of noise, darker in a few large patches; the limb is a little darker
    const n: N = noiseAt(p.mul(1.7).add(3.1) as N, 1, 0.2), fine: N = noiseAt(p.mul(6.3) as N, 1, 0.6);
    const seas: N = smoothstep(0.5, 0.64, n.r.mul(0.7).add(n.g.mul(0.3))), face: N = float(1).sub(seas.mul(0.34)).sub(fine.b.sub(0.5).mul(0.12)).mul(r.mul(r).oneMinus().max(0).sqrt().mul(0.3).add(0.7));
    // three quarters full: the shadow is an ellipse on the side away from the sun
    const lit: N = smoothstep(-0.06, 0.06, p.x.add(r.mul(r).oneMinus().max(0).sqrt().mul(0.45)));
    m.colorNode = vec4(vec3(1, 0.97, 0.9).mul(face).mul(lit.mul(0.97).add(0.03)).mul(2.3), disc.mul(cover(day.sun).mul(0.85).oneMinus()));
    const s = new THREE.Sprite(m); s.frustumCulled = false; s.renderOrder = -3; s.layers.set(CAMERA_ONLY);
    group.add(s);
  }
  return group;
}
