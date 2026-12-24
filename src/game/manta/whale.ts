import * as T from 'three/webgpu';
import { attribute, mix, normalWorld, positionGeometry, positionWorld, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { Kit, type V3 } from '../../assets/kit';
import { day } from '../../world/daylight';
import { dapple } from '../fish/material';
import { sample } from './route';

const { sin: s, cos, PI } = Math;
const slate = 0x4b697e, pearl = 0xc1d3d2;
const trunk = [
  // Station, half beam, back, belly. The lower jaw overhangs the rostrum.
  [-5.85, .025, .04, -.03], [-5.31, .16, .19, -.14], [-4.63, .21, .29, -.26],
  [-3.7, .32, .48, -.44], [-2.73, .55, .75, -.62], [-1.82, .82, .94, -.91],
  [-.5, 1.09, 1.12, -1.21], [.8, 1.24, 1.22, -1.42], [1.95, 1.31, 1.24, -1.48],
  [2.8, 1.27, 1.08, -1.38], [3.62, 1.16, .85, -1.21], [4.42, 1.03, .68, -.97],
  [5.11, .86, .54, -.74], [5.67, .62, .38, -.53], [5.99, .33, .23, -.34], [6.1, .02, .01, -.11],
];

// A smooth loft with shared normals across the seam.
function loft(rows: number[][], n: number, at: (row: number[], a: number) => V3) {
  const points = [], faces = [];
  for (const [i, row] of rows.entries()) for (let j = 0; j < n; j++) {
    points.push(...at(row, 2 * PI * j / n));
    const a = i * n + j, b = i * n + (j + 1) % n;
    if (i) faces.push(a - n, b - n, a, b - n, b, a);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3)); g.setIndex(faces); g.computeVertexNormals();
  return g;
}

function humpback(level: number) {
  const k = new Kit(), n = [10, 20, 36][level];
  const skin = ([x, width, top, bottom]: number[], a: number): V3 =>
    [x, (top + bottom + (top - bottom) * cos(a)) / 2, width * s(a)];
  k.add(loft(trunk, n, skin), 'wood', slate);
  const line = (path: V3[], r: number, tint: number) => k.add(new T.TubeGeometry(
    new T.CatmullRomCurve3(path.map(p => new T.Vector3(...p))), level === 2 ? 24 : 10, r, 5), 'paint', tint);
  const blob = (p: V3, size: V3, c: number) => k.add(new T.SphereGeometry(1, 12, 7).scale(...size).translate(...p), 'paint', c);
  // Low swept dorsal hump, notched flukes and long, tapered pectorals.
  k.add(loft([[-3.34, -1.22, .47], [-2.91, -1.86, .85], [-2.87, -2.36, 1.17],
    [-2.96, -2.63, 1.34], [-3.06, -3.04, 1.41]], n, ([a, b, y], t) =>
    [a + (b - a) * (.5 + .5 * cos(t)), y, (b - a) * .09 * s(t)]), 'paint', slate);
  for (const side of [-1, 1]) {
    const fin = (rows: number[][], tint: number) => k.add(loft(rows, n, ([a, b, z, y], t) =>
      [a + (b - a) * (.5 + .5 * cos(t)), y + side * (b - a) * .084 * s(t), z * side]), 'paint', tint);
    fin([[-5.85, -4.69, 0, 0], [-6.22, -4.69, .23, -.02], [-6.31, -4.86, .73, -.03],
      [-6.35, -5.18, 1.38, .04], [-6.53, -5.61, 1.96, .16], [-6.82, -6.17, 2.36, .32],
      [-7.12, -6.79, 2.63, .42], [-7.21, -7.2, 2.67, .46]], slate);
    fin([[.31, 1.76, .86, -.42], [.28, 1.69, 1.42, -.54], [.09, 1.45, 1.92, -.72],
      [-.43, 1.16, 2.41, -.92], [-.85, .72, 2.92, -1.13], [-1.12, .16, 3.39, -1.34],
      [-1.55, -.54, 3.94, -1.49], [-1.86, -1.24, 4.3, -1.47], [-1.98, -1.93, 4.45, -1.42]], pearl);
    if (!level) continue;
    blob([2.86, .041, 1.247 * side], [.169, .115, .054], 0x233849);
    blob([2.89, .036, 1.28 * side], [.084, .072, .038], 0x060e16);
    blob([2.921, .06, 1.314 * side], [.018, .014, .009], 0xeaf7ff);
    const jaw = trunk.slice(9).map((row, i) => skin(row, side * (1.62 - .24 * s(i * .55))));
    line(jaw, .032, 0x182d3d);
    line(jaw.map(([x, y, z]) => [x, y - .068, z]), .045, 0x8ca4ae);
  }
  return k.merge();
}

export function whale(low: boolean) {
  const group = new T.Group(), shapes = [0, 1, 2].map(humpback);
  const pair = [1, .48].map(size => {
    const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), phase = uniform(0);
    const p = positionGeometry, stem = smoothstep(.6, -7, p.x);
    const wave = sin(phase.add(p.x.mul(.52))).mul(stem.mul(stem).mul(1.22).add(.032));
    const fins = smoothstep(1.2, 4.45, p.z.abs()).mul(smoothstep(-3, 0, p.x));
    m.positionNode = vec3(p.x, p.y.add(wave).add(sin(phase.mul(.6)).mul(fins).mul(.48)), p.z);
    const tint = attribute('tint', 'vec3');
    const ivory = smoothstep(-.12, -.72, p.y.add(p.z.abs().mul(.12))).mul(smoothstep(-4.6, 1.2, p.x));
    const fin = smoothstep(1.1, 2.83, p.z.abs()).mul(smoothstep(-3.2, -1.6, p.x));
    const base = mix(tint, vec3(.13, .25, .33), smoothstep(.49, .58, tint.r).mul(fin.oneMinus()).mul(smoothstep(-.2, -.48, p.y)));
    const skin = mix(base, vec3(.54, .65, .68), ivory.mul(attribute('mat', 'float').lessThan(.5).select(1, 0)));
    const sun = day.sunLight.mul(normalWorld.dot(day.sun).max(0)).mul(.23).mul(mix(1, dapple(positionWorld.xz), .22));
    const light = day.skyLight.mul(normalWorld.y.mul(.21).add(.32)).add(sun).mul(vec3(.51, .78, .92));
    m.colorNode = skin.mul(light.add(vec3(.045, .093, .135).mul(normalWorld.y.mul(.45).add(1))));
    const meshes = shapes.map(g => new T.Mesh(g, m));
    meshes.forEach(o => o.scale.setScalar(size));
    return { meshes, phase };
  });
  const levels = shapes.map((_, i) => new T.Group().add(...pair.map(v => v.meshes[i])));
  group.add(...levels);
  const pass = sample(0, 53.8, false).p;
  function update(t: number, eye: T.Vector3) {
    const dive = T.MathUtils.smoothstep(t, 49, 55);
    group.position.set(pass.x + (t - 49.5) * 1.09, -12.34 - 5.1 * dive, pass.z + .22 * (t - 49));
    group.rotation.set(.13 * s(t * .54), -.2, -.04 - .25 * s(PI * dive), 'YXZ');
    const d = group.position.distanceTo(eye), level = d < (low ? 10 : 18) ? 2 : d < 31 ? 1 : 0;
    levels.forEach((o, i) => o.visible = i === level);
    pair[0].phase.value = t * .87; pair[1].phase.value = t * 1.41 + .7;
    const calf = pair[1].meshes[level];
    calf.position.set(-2.85 + .39 * s(t * .74), 2 + .25 * cos(t), -1.98);
    calf.rotation.set(-.14, .16, .11 * cos(t * .87));
  }
  return { group, levels, update };
}
