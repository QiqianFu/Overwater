/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import { Fn, If, cameraPosition, texture, vec2, vec3 } from 'three/tsl';
import { rng } from '../../spike/geometry';
import { day } from '../daylight';
import { causticGain, seaTime, ss } from './surf';

type N = any;
const SIZE = 256, RAYS = 768;

/**
 * Light focused by a rippled surface onto a plane below it. The pattern is derived from the slopes of the waves: every ray of
 * a fine grid is bent by the slope of three octaves of ripples where it enters, and counted where it lands. The plane lies
 * short of the focal depth of most ripples, near the focal depth of the ripples, so the result is uneven filaments with bright knots where several of them cross. Two different fields in r and g, 0..1 = 0..4 times the mean brightness; both tile.
 */
function pattern(seed: number, out: Uint8Array, channel: number) {
  const r = rng(seed), waves: { kx: number; kz: number; p: number; a: number }[] = [];
  while (waves.length < 44) {
    const kx = Math.round((r() - 0.5) * 46), kz = Math.round((r() - 0.5) * 46), k = Math.hypot(kx, kz);
    if (k < 4.5 || k > 23) continue;
    waves.push({ kx, kz, p: r() * 6.283, a: 1 / k ** 1.75 });
  }
  // how strongly the rays converge is the curvature of the surface: scale it so that focusing is partial
  const curve = Math.sqrt(waves.reduce((s, w) => s + (w.a * (w.kx * w.kx + w.kz * w.kz)) ** 2 / 2, 0)), focus = 1.05 / curve;
  // cos(A + B) = cos A cos B - sin A sin B: one table per wave and axis
  const N = waves.length, table = (f: (w: (typeof waves)[0], i: number) => number) => { const t = new Float32Array(N * RAYS); for (let i = 0; i < RAYS; i++) for (let n = 0; n < N; n++) t[i * N + n] = f(waves[n], i); return t; };
  const ca = table((w, i) => Math.cos((6.2832 * w.kx * i) / RAYS + w.p)), sa = table((w, i) => Math.sin((6.2832 * w.kx * i) / RAYS + w.p)), cb = table((w, j) => Math.cos((6.2832 * w.kz * j) / RAYS)), sb = table((w, j) => Math.sin((6.2832 * w.kz * j) / RAYS));
  const kx = Float64Array.from(waves, (w) => w.kx), kz = Float64Array.from(waves, (w) => w.kz), size = Float64Array.from(waves, (w) => w.a);
  const acc = new Float32Array(SIZE * SIZE);
  for (let j = 0; j < RAYS; j++) for (let i = 0; i < RAYS; i++) {
    let gx = 0, gz = 0;
    for (let n = 0, u = i * N, v = j * N; n < N; n++) { const c = (ca[u + n] * cb[v + n] - sa[u + n] * sb[v + n]) * size[n]; gx += c * kx[n]; gz += c * kz[n]; }
    const x = ((((i / RAYS - gx * focus) % 1) + 1) % 1) * SIZE, z = ((((j / RAYS - gz * focus) % 1) + 1) % 1) * SIZE;
    const a = Math.floor(x) % SIZE, b = Math.floor(z) % SIZE, fx = x - Math.floor(x), fz = z - Math.floor(z), a1 = (a + 1) % SIZE, b1 = (b + 1) % SIZE;
    acc[b * SIZE + a] += (1 - fx) * (1 - fz); acc[b * SIZE + a1] += fx * (1 - fz); acc[b1 * SIZE + a] += (1 - fx) * fz; acc[b1 * SIZE + a1] += fx * fz;
  }
  const mean = (RAYS * RAYS) / (SIZE * SIZE);
  for (let k = 0; k < SIZE * SIZE; k++) out[k * 4 + channel] = Math.min(255, Math.round((acc[k] / mean / 4) * 255));
}

let map: THREE.DataTexture | undefined;
export function causticTexture() {
  if (map) return map;
  const data = new Uint8Array(SIZE * SIZE * 4);
  pattern(11, data, 0); pattern(23, data, 1);
  map = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true;
  return map;
}

/**
 * Factor on the colour of a surface under water, a vec3: the dancing net of light that waves focus on it. 1 above the surface.
 * `position` is the world position, `away` the distance from the camera, `sun` the direction to the sun.
 * `layers` = 2 on medium and high; 0 leaves it out.
 */
export function causticsN(position: N, away: N, layers: number): N {
  if (layers <= 0) return vec3(1);
  const t = causticTexture(), lean: N = day.lean;
  return Fn(() => {
    const light: N = vec3(1).toVar();
    If(position.y.lessThan(0.02).and(position.y.greaterThan(-9)).and(away.lessThan(130)), () => {
      const depth: N = position.y.negate().max(0);
      // follow the ray of the sun up to the surface, so that the net also lies right on posts and legs
      const p: N = position.xz.add(lean.mul(depth));
      // the swell above shifts the pattern a little, so that it never slides as one rigid sheet
      const q: N = p.add(vec2(p.y.mul(0.83).add(seaTime.mul(0.9)).sin(), p.x.mul(0.71).sub(seaTime.mul(0.8)).add(2).sin()).mul(0.07));
      // seen at a flat angle the filaments merge into an even brightness, as they do with distance and with depth
      const steep: N = cameraPosition.y.sub(position.y).abs().div(away.max(0.3)).clamp(0, 1);
      const blur: N = away.mul(0.09).max(1).log2().add(depth.mul(0.55)).add(ss(0.35, 0.05, steep).mul(1.6));
      // two layers of 2.6 m and 1.9 m (filaments 10 to 30 cm apart) that cross each other fast; their product is bright where lines of both meet
      const a: N = texture(t, vec2(q.x.mul(0.94).add(q.y.mul(0.34)), q.y.mul(0.94).sub(q.x.mul(0.34))).div(2.6).add(vec2(0.085, 0.052).mul(seaTime))).level(blur).r.mul(4);
      const b: N = texture(t, vec2(q.x.mul(0.5).sub(q.y.mul(0.87)), q.x.mul(0.87).add(q.y.mul(0.5))).div(1.9).sub(vec2(0.071, -0.097).mul(seaTime))).level(blur).g.mul(4);
      const net: N = a.min(b).mul(1.55).mul(0.6).add(a.mul(b).mul(0.4));
      // nothing right at the surface, strongest from knee to chest depth, fading below; stronger under the steeper patches of chop
      const patch: N = p.x.mul(0.13).add(p.y.mul(0.21).add(seaTime.mul(0.3)).sin().mul(1.7)).sin().mul(0.25).add(0.85);
      const focus: N = ss(0, 0.35, depth).mul(depth.mul(-0.2).exp()).mul(ss(70, 18, away)).mul(ss(0.02, 0.3, steep).mul(0.7).add(0.3)).mul(causticGain).mul(patch);
      // red is bent least and blue most, which fringes the lines
      const fringe: N = a.sub(b).mul(0.05);
      light.assign(vec3(fringe.add(1), 1, fringe.negate().add(1)).mul(net.sub(1).mul(0.42).clamp(-0.28, 1.6).mul(focus)).add(1).max(0.5));
    });
    return light;
  })();
}
