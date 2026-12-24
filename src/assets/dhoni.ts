import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [4.8, 18], height: 3.9, overwater: true };
// Working deck y = 0.88 (0.896 on planks), stern dive platform y = 0.34.

const timber = 0x88472d, rail = 0x5d3425, teak = 0xb77d4a, cream = 0xeae2cb;
const ocean = 0x196468, steel = 0xa7b5b2, black = 0x273335;

export const frames = [
  [-8.36, 1.68, 1.34, -0.58], [-7.65, 1.95, 1.31, -0.75], [-6.5, 2.19, 1.28, -0.9],
  [-5, 2.33, 1.25, -0.98], [-3, 2.39, 1.24, -1.04], [-1, 2.4, 1.24, -1.05],
  [1, 2.38, 1.27, -1.02], [2.8, 2.29, 1.32, -0.93], [4, 2.14, 1.4, -0.84],
  [5.15, 1.89, 1.52, -0.69], [6.15, 1.55, 1.69, -0.43], [7, 1.12, 1.91, -0.13],
  [7.74, 0.62, 2.19, 0.23], [8.36, 0.095, 2.57, 0.65],
];

export const curve = [
  [0.48, 8.17, 0.095, 0.17], [1.18, 8.34, 0.14, 0.235], [2.15, 8.57, 0.13, 0.31],
  [2.65, 8.65, 0.105, 0.34], [3.12, 8.855, 0.09, 0.145], [3.47, 8.85, 0.08, 0.11],
  [3.71, 8.74, 0.07, 0.09], [3.86, 8.56, 0.064, 0.075], [3.9, 8.38, 0.05, 0.055],
];

export function build(detail: Detail): THREE.BufferGeometry {
  const k = new Kit(), near = detail === 2, random = rng(1817);
  function plank() {
    return [0x874329, 0x914c30, 0x824327, 0x9a5434][Math.floor(random() * 4)];
  }

  // Transverse frames from the wide, transom stern to the narrow stem.
  // Each gives z, half beam, gunwale height and keel height.
  const ids = [[0, 5, 10, 13], [0, 2, 5, 7, 9, 11, 12, 13], frames.map((_, i) => i)][detail];
  const strakes = near ? 7 : 1;
  const colors = [ocean, ocean, cream, ...Array.from({length: strakes}, () => near ? plank() : timber),
    ocean, cream, rail, teak];
  const hull = ids.map(i => {
    const [station, w, h, y] = frames[i];
    const z = !detail && !i ? -9 : station;
    const p = (x: number, v: number): V3 => [x*w, v, z];
    const turn = Math.max(-0.23, y + 0.08);
    const half = [p(0.76, turn)];
    if (detail) {
      half.push(p(0.86, turn+0.31), p(0.88, turn+0.39));
      for (let j = 1; j <= strakes; j++) {
        const t = j/strakes;
        half.push(p(0.88 + 0.11*t + 0.018*Math.sin(Math.PI*t),
          (turn+0.39)*(1-t) + (h-0.19)*t));
      }
      const inner = Math.max(0.42, 1-0.16/w);
      half.push(p(1, h-0.08), p(1, h), p(inner, h), p(inner, 0.88));
    } else half.push(p(1, h));
    return [p(0, y), ...half, ...half.slice().reverse().map(([x,v]) => [-x,v,z] as V3)];
  });
  for (let i = 1; i < hull.length; i++) {
    const a = hull[i-1], b = hull[i];
    for (let j = 0; j < a.length; j++) {
      const t = (j+1) % a.length, line = Math.min(j, a.length-1-j);
      const col = detail ? colors[line] ?? teak : [ocean, timber, teak][line];
      k.face([a[j], a[t], b[t], b[j]], col === ocean || col === cream ? 'paint' : 'wood', col);
    }
  }
  for (const end of [0, hull.length-1]) {
    const r = hull[end];
    for (const tri of THREE.ShapeUtils.triangulateShape(r.map(([x,y]) => new THREE.Vector2(x,y)), [])) {
      k.face((end ? tri : tri.reverse()).map(i => r[i]), 'wood', timber);
    }
  }

  // The carved stem sweeps out over the water then curls back towards the deck.
  const stem = (detail ? curve : [curve[0], [3.12,8.71,0.101,0.29], curve[8]]).map(([y,z,x,d]): V3[] =>
    [[-x,y,z+d],[x,y,z+d],[x,y,z-d],[-x,y,z-d]]);
  k.face(stem[0].slice().reverse(), 'wood', rail);
  for (let i = 1; i < stem.length; i++) {
    for (let j = 0; j < 4; j++) {
      const t = (j+1) % 4;
      k.face([stem[i-1][j], stem[i-1][t], stem[i][t], stem[i][j]], 'wood', i === 6 ? teak : rail);
    }
  }
  k.face(stem[stem.length-1], 'wood', teak);

  k.box([4.18, 0.17, 12.1], [0, 3.235, -1.35], 'paint', cream);
  for (const s of [-1, 1]) {
    for (const z of detail ? [-6.88, -4.12, -1.36, 1.4, 4.16] : [-6.88, 4.16]) {
      const x = 1.84*s;
      if (!detail) {
        const a: V3[] = [[x-0.09,1.2,z+0.07],[x+0.09,1.2,z+0.07],[x,1.2,z-0.1]];
        const b: V3[] = a.map(([u,,v]) => [u,3.16,v]);
        k.face(a.slice().reverse(), 'wood', rail).face(b, 'wood', rail);
        for (let j = 0; j < 3; j++) {
          const t = (j+1)%3;
          k.face([a[j],a[t],b[t],b[j]], 'wood', rail);
        }
        continue;
      }
      k.box([0.12, 2.28, 0.12], [x, 2.015, z], 'wood', near ? plank() : timber);
      if (near) {
        k.box([0.155, 0.21, 0.155], [x, 1.23, z], 'metal', steel);
        for (const dir of [-1, 1]) {
          k.beam([x, 2.745, z+dir*0.046], [x, 3.11, z+dir*0.42], 0.082, 0.08, 'wood', rail);
        }
      }
    }
    if (!detail) continue;
    k.box([0.13, 0.16, 12], [1.84*s, 3.087, -1.35], 'wood', rail);
    k.box([0.062, 0.086, 12.12], [2.075*s, 3.211, -1.35], 'paint', ocean);

    // Inward-facing seats and restraint bars behind them for the cylinders.
    const x = 1.13*s;
    k.box([0.54, 0.115, 7.58], [x, 1.2975, -1.97], 'wood', teak);
    k.box([0.41, 0.39, 7.46], [x, 1.065, -1.97], 'wood', timber);
    k.box([0.09, 0.16, 7.55], [1.405*s, 1.655, -1.97], 'wood', rail);
    if (!near) {
      for (const z of [-5.65, -1.76, 1.64]) {
        k.box([0.074, 0.84, 0.085], [1.404*s, 1.297, z], 'wood', rail);
      }
      for (const z of [-3.12, 0.44]) {
        k.box([0.335, 0.79, 1.73], [1.647*s, 1.273, z], 'metal', steel);
      }
      continue;
    }
    for (let i = 0; i < 4; i++) {
      k.box([0.121, 0.026, 7.53], [x+(i-1.5)*0.132, 1.361, -1.97], 'wood',
        random() < 0.5 ? 0xc08b54 : 0xb87f49);
    }
    for (const z of [-5.65, -4.08, -1.76, -0.78, 1.64]) {
      k.box([0.074, 0.84, 0.085], [1.404*s, 1.297, z], 'wood', rail);
      k.box([0.46, 0.068, 0.082], [1.6*s, 1.53, z], 'metal', steel);
    }
    for (const z of [-3.65, -3.08, -2.51, -0.18, 0.39, 0.96]) {
      const tank = 1.647*s;
      k.cylinder(0.155, 0.155, 0.73, [tank, 0.89, z], 'metal', steel, 8);
      k.cylinder(0.158, 0.065, 0.1, [tank, 1.615, z], 'metal', 0xc7cfca, 8);
      k.cylinder(0.051, 0.051, 0.105, [tank, 1.71, z], 'metal', black, 5);
      k.cylinder(0.16, 0.16, 0.085, [tank, 1.42, z], 'fabric', black, 8);
    }
    k.box([0.045, 0.06, 7.55], [1.805*s, 1.49, -1.97], 'metal', steel);
    // Boarding ladder and the handrails at the open stern.
    k.beam([s*0.46, -0.61, -8.954], [s*0.46, 1.09, -8.954], 0.06, 0.055, 'metal', steel);
    k.beam([s*0.46, 1.09, -8.954], [s*0.46, 1.335, -8.29], 0.058, 0.055, 'metal', steel);
    for (const z of [-6.88, 1.4]) {
      k.add(new THREE.TorusGeometry(0.31, 0.078, 5, 14).rotateY(Math.PI/2)
        .translate(1.977*s, 2.24, z), 'fabric', 0xde5825);
      for (const dy of [-0.31, 0.31]) {
        k.box([0.168, 0.16, 0.112], [1.977*s, 2.24+dy, z], 'fabric', cream);
      }
    }
  }
  if (detail) {
    k.box([3.1, 0.16, 0.75], [0, 0.26, -8.625], 'wood', teak);
    // Forward steering console and dark windscreen, open to the aft deck.
    k.box([2.6, 1.03, 1.12], [0, 1.39, 3.575], 'wood', timber);
    k.box([2.72, 0.105, 1.28], [0, 1.946, 3.575], 'wood', teak);
    k.box([3.5, 1.18, 0.075], [0, 2.555, 4.14], 'glass', 0x20464d);
    for (const x of [-1.74, 0, 1.74]) {
      k.box([0.085, 1.49, 0.105], [x, 2.42, 4.14], 'wood', rail);
    }
  }
  if (near) {
    for (let i = -9; i <= 9; i++) {
      k.box([0.186, 0.024, 12.98], [i*0.193, 0.884, -1.69], 'wood',
        [0xb17a4c, teak, 0xbb8453][Math.floor(random()*3)]);
    }
    for (let i = 0; i <= 8; i++) {
      k.box([4.08, 0.085, 0.095], [0, 3.113, -7.09+i*1.44], 'wood', plank());
    }
    for (const y of [-0.47, -0.19, 0.09]) {
      k.box([0.92, 0.046, 0.09], [0, y, -8.955], 'metal', steel);
    }
    k.box([1.04, 0.461, 0.229], [0, 1.092, -8.264], 'wood', rail);
    for (const [y, z] of [[0.65, -8.53], [0.96, -8.49], [1.26, -8.4], [1.11, -8.09]]) {
      k.box([0.87, 0.105, 0.37], [0, y, z], 'wood', teak);
    }
    k.box([0.115, 0.32, 0.4], [0.6, 1.69, 2.91], 'metal', steel);
    k.add(new THREE.TorusGeometry(0.25, 0.031, 5, 14).translate(0.6, 1.71, 2.706), 'wood', rail);
    for (let i = 0; i < 3; i++) {
      k.add(new THREE.BoxGeometry(0.043, 0.22, 0.043).translate(0, 0.14, 0)
        .rotateZ(i*2*Math.PI/3).translate(0.6, 1.71, 2.706), 'metal', steel);
    }
    k.box([1.72, 0.12, 1.42], [0, 0.93, 5.98], 'wood', rail);
    for (let i = -4; i <= 4; i++) {
      k.box([0.172, 0.042, 1.34], [i*0.184, 1.005, 5.98], 'wood', plank());
    }
    k.cylinder(0.14, 0.14, 0.38, [0, 0.87, 7.34], 'metal', black);
    k.cylinder(0.19, 0.19, 0.055, [0, 1.24, 7.34], 'metal', steel);
  }
  return k.merge();
}
