/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { noiseAt } from '../noise';

type N = any;
const { Fn, color, float, hash, instanceIndex, mix, positionGeometry, sin, smoothstep, time, uv, vec2, vec3, vec4 } = TSL as N;

/** What the television shows: the channel of a resort. A white panel with a waving edge and lines of text on the left, on the right a slow pan over a sea at sunset or by day. */
export function screenMaterial(aspect: number) {
  const m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = Fn(() => {
    const s: N = uv(), p: N = s.sub(0.5).mul(vec2(aspect, 1)), slide: N = time.div(14).floor(), part: N = time.div(14).fract(), day: N = slide.mod(2), pan: N = sin(time.mul(0.05)).mul(0.25), q: N = p.add(vec2(pan, 0)), y: N = q.y.sub(0.04);
    const sky: N = mix(mix(color(0xffa45c), color(0xbfe0ee), day), mix(color(0x5d6fae), color(0x3f8fd0), day), smoothstep(0, 0.5, y)).toVar(), sun: N = q.sub(vec2(0.12, 0.13)).length();
    sky.addAssign(color(0xffd9a0).mul(sun.div(-0.12).exp()).mul(0.8)); sky.assign(mix(sky, color(0xfff2cf), smoothstep(0.045, 0.04, sun)));
    const cloud: N = (noiseAt(vec2(q.x.mul(0.7).add(time.mul(0.006)), y.mul(2.6)) as N, 1 / 1.3) as N).r; sky.assign(mix(sky, mix(color(0xe88a78), color(0xffffff), day), smoothstep(0.52, 0.72, cloud).mul(smoothstep(0.02, 0.15, y)).mul(0.55)));
    const depth: N = float(0.09).div(y.negate().max(0.004)), wave: N = (noiseAt(vec2(q.x.mul(depth).mul(1.4), depth.mul(3).add(time.mul(0.22))) as N, 1 / 2.1) as N).g.sub(0.5).mul(smoothstep(0.004, 0.05, y.negate())).add(0.5);
    const glint: N = smoothstep(0.55, 0.8, wave).mul(q.x.sub(0.12).abs().div(float(0.05).sub(y.mul(0.5)).max(0.03)).negate().exp());
    const sea: N = mix(mix(color(0xd98a63), color(0x3fb8c0), day), mix(color(0x1d4f6b), color(0x0f7f9a), day), smoothstep(0, 0.32, y.negate())).mul(wave.mul(0.5).add(0.75)).add(color(0xffd9a0).mul(glint).mul(0.9)).toVar();
    const bank: N = vec2(q.x.add(0.22).div(0.32), y.add(0.17).div(0.045)).length(); sea.assign(mix(sea, color(0xe9b98b), smoothstep(1.05, 0.9, bank))); sea.assign(mix(sea, color(0xffe9d0), smoothstep(0.12, 0.02, bank.sub(1.04).abs()).mul(0.6)));
    const picture: N = mix(sea, sky, smoothstep(-0.002, 0.002, y));
    // the panel, with a bar for a title and a few lines that stand for text; each slide starts from white
    const edge: N = float(0.36).add(sin(s.y.mul(7.2).add(time.mul(0.12))).mul(0.055)).add(sin(s.y.mul(3.1).sub(time.mul(0.07)).add(1)).mul(0.03)), paper: N = color(0xf1f4f8).toVar();
    const bar = (x0: number, x1: number, y0: number, h: number): N => smoothstep(0, 0.004, s.x.sub(x0)).mul(smoothstep(0, 0.004, float(x1).sub(s.x))).mul(smoothstep(0, 0.004, s.y.sub(y0))).mul(smoothstep(0, 0.004, float(y0 + h).sub(s.y)));
    paper.assign(mix(paper, color(0x20386b), bar(0.04, 0.24, 0.84, 0.06))); paper.assign(mix(paper, color(0x7f8ea6), bar(0.05, 0.25, 0.56, 0.018).add(bar(0.05, 0.28, 0.51, 0.012)).add(bar(0.05, 0.22, 0.475, 0.012)).add(bar(0.05, 0.26, 0.44, 0.012)).min(1).mul(0.8)));
    return mix(paper, mix(paper, picture, smoothstep(0, 0.06, part).mul(smoothstep(1, 0.96, part))), smoothstep(-0.002, 0.002, s.x.sub(edge))).mul(0.8);
  })();
  m.fog = false; return m;
}

/** Falling water under a shower head, about 40 thin threads, 2.1 m high. */
export function showerMesh() {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), i: N = instanceIndex;
  const a: N = hash(i).mul(6.283), r: N = hash(i.add(51)).sqrt().mul(0.13), fall: N = positionGeometry.y.oneMinus(), spread: N = fall.mul(0.5).add(1);
  m.positionNode = vec3(a.cos().mul(r).mul(spread).add(positionGeometry.x), positionGeometry.y.mul(2.1), a.sin().mul(r).mul(spread).add(positionGeometry.z));
  const run: N = uv().y.mul(3).add(time.mul(4.4)).add(hash(i.add(9)).mul(7)).fract();
  m.colorNode = vec4(vec3(0.86, 0.93, 0.95), smoothstep(0, 0.3, run).mul(smoothstep(1, 0.6, run)).mul(0.24));
  const g = new THREE.PlaneGeometry(0.004, 1, 1, 6).translate(0, 0.5, 0), mesh = new THREE.InstancedMesh(g, m, 80), t = new THREE.Matrix4(), q = new THREE.Matrix4();
  for (let k = 0; k < 80; k++) mesh.setMatrixAt(k, k % 2 ? t.identity() : q.makeRotationY(Math.PI / 2));
  mesh.frustumCulled = false; return mesh;
}
