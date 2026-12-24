import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type PoolSpec, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { letters, signLamp } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [12, 15.5], height: 5.88, overwater: false };
/** The paddling pool: an octagon, ankle to knee deep for a child. */
export const pools: PoolSpec[] = [{
  outline: ([[-1.284, 1.744], [1.284, 1.744], [1.744, 1.284], [1.744, -1.284], [1.284, -1.744], [-1.284, -1.744], [-1.744, -1.284], [-1.744, 1.284]] as [number, number][]).map(([x, z]): [number, number] => [3.014 + x, 4.933 + z]),
  level: 0.21, depth: 0.36, tile: 0x8fd3dc, floor: 0x9adbe0,
}];
// Clubhouse and veranda y = 0.32, step y = 0.16, yard y = 0, paddling pool water y = 0.21.

const clay = 0xa56750, edge = 0x784836, wood = 0x915935, cream = 0xf2e6cb;
const aqua = 0x279caa, blue = 0x347593, coral = 0xe16c46, yellow = 0xf5bc4c, green = 0x83ad57;
const accents = [aqua, yellow, coral, green, blue];

export function build(detail: Detail) {
  const k = new Kit(), near = detail === 2, random = rng(909);
  const tone = (c: number, v = 6) => c + Math.round((random() * 2 - 1) * v) * 0x010101;

  // Hipped roof with a short ridge, shadow lines at the overlaps and
  // individually shaded pan tiles. The exposed underside is stained timber.
  const outline = (t: number, drop = 0): V3[] => {
    const a = 6 - 5 * t, b = 5 * (1 - t), y = 3.64 + (detail ? 2.15 : 2.24) * t - drop;
    return [[-a, y, -2.75 + b], [a, y, -2.75 + b], [a, y, -2.75 - b], [-a, y, -2.75 - b]];
  };
  const bottom = outline(0, 0.206), eave = outline(0), ridge = outline(1);
  k.face([...bottom].reverse(), 'wood', 0xb58155);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    k.face([bottom[i], bottom[j], eave[j], eave[i]], 'wood', edge);
    if (detail) k.beam(eave[i], ridge[i], 0.183, 0.114, 'stone', edge);
    const rows = near ? 16 : 1;
    for (let row = 0; row < rows; row++) {
      const a = outline(row / rows), b = outline((row + 1) / rows);
      const lip = row + 1 < rows ? outline((row + 1) / rows, 0.026) : b;
      if (lip !== b) k.face([lip[i], lip[j], b[j], b[i]], 'stone', edge);
      const n = near ? Math.ceil(Math.hypot(a[i][0] - a[j][0], a[i][2] - a[j][2]) / 0.32) : 1;
      const shade = near ? tone(clay, 5) : clay;
      const at = (ring: V3[], u: number): V3 => [ring[i][0] + (ring[j][0] - ring[i][0]) * u,
        ring[i][1], ring[i][2] + (ring[j][2] - ring[i][2]) * u];
      for (let m = 0; m < n; m++) {
        const u = m / n, v = (m + 1) / n;
        const points = [at(a, u), at(a, v), at(lip, v)];
        if (row + 1 < rows || i % 2 === 0) points.push(at(lip, u));
        k.face(points, 'stone', near ? tone(shade, 8) : shade);
      }
    }
  }
  if (detail) k.box([2.13, 0.14, 0.2], [0, 5.81, -2.75], 'stone', edge);
  if (near) {
    for (let i = -9; i <= 9; i++) {
      k.box([0.089, 0.16, 1.91], [i * 0.58, 3.37, 1.16], 'wood', tone(wood));
      k.box([0.089, 0.16, 0.7], [i * 0.58, 3.37, -7.267], 'wood', tone(wood));
    }
    for (const s of [-1, 1]) for (let i = 0; i < 14; i++)
      k.box([0.81, 0.15, 0.09], [s * 5.455, 3.377, -6.84 + i * 0.568], 'wood', tone(wood));
  }

  k.box([10.88, 0.32, 9.24], [0, 0.16, -2.54], 'stone', 0xc2ae8d);
  k.box([10.5, 3.22, 7.45], [0, 1.88, -3.255], 'plaster', cream);
  if (detail) {
    k.box([2.84, 0.16, 0.41], [0, 0.08, 2.296], 'stone', 0xd9c6a7);
    k.box([10.79, 0.21, 0.16], [0, 3.233, 1.813], 'wood', wood);
    for (const s of [-1, 1]) {
      for (const x of [s * 5.09, s * 1.55]) {
        k.box([0.174, 3.01, 0.174], [x, 1.784, 1.813], 'paint', aqua);
        if (near) {
          k.box([0.23, 0.34, 0.23], [x, 0.472, 1.813], 'paint', blue);
          k.box([0.214, 0.107, 0.212], [x, 3.042, 1.813], 'paint', yellow);
          for (const u of [-1, 1]) if (Math.abs(x + u) < 5)
            k.beam([x + u * 0.066, 2.62, 1.813], [x + u * 0.67, 3.16, 1.813], 0.101, 0.134, 'wood', wood);
        }
      }
      if (near) {
        for (const z of [-6.935, 0.421])
          k.box([0.138, 3.113, 0.143], [s * 5.217, 1.87, z], 'paint', aqua);
        if (s > 0) for (let i = 0; i < 6; i++)
          k.box([10.44, 0.112, 0.049], [0, 0.406 + i * 0.12, 0.485], 'wood', tone(0xc19160));
        k.box([0.057, 0.731, 7.375], [s * 5.246, 0.688, -3.255], 'wood', 0xb08052);
        for (let j = 0; j < 14; j++)
          k.box([0.089, 0.73, 0.046], [s * 5.255, 0.69, -6.68 + j * 0.525], 'wood', tone(wood));
      }
    }
  } else for (const x of [-5.09, 5.09]) k.box([0.2, 3.16, 0.2], [x, 1.86, 1.813], 'paint', aqua);

  // Use a local tangent along each wall and the outward normal for depth.
  function opening(x: number, z: number, nx: number, nz: number, color: number, door = false) {
    const width = door ? 2.08 : 1.78, height = door ? 2.42 : 1.56, y = door ? 1.53 : 1.87;
    const point = (u: number, h: number, d: number): V3 => [x + u * nz + d * nx, h, z - u * nx + d * nz];
    const rect = (w: number, h: number, d: number): V3[] => [
      point(-w / 2, y - h / 2, d), point(w / 2, y - h / 2, d),
      point(w / 2, y + h / 2, d), point(-w / 2, y + h / 2, d),
    ];
    const batten = (w: number, h: number, depth: number, u: number, cy: number, d: number, c: number) =>
      k.box(nx ? [depth, h, w] : [w, h, depth], point(u, cy, d), 'paint', c);
    if (detail) {
      batten(width, height - 0.016, 0.076, 0, y, 0.02, color);
      if (near) {
        for (const s of [-1, 1]) {
          batten(0.111, height - 0.005, 0.14, s * (width / 2 - 0.05), y, 0.069, color);
          batten(width - 0.2, 0.104, 0.127, 0, y + s * (height / 2 - 0.048), 0.072, color);
        }
        batten(0.066, height - 0.174, 0.057, 0, y, 0.094, color);
        batten(width - 0.182, 0.065, 0.046, 0, y + 0.362, 0.09, cream);
        if (!door) {
          batten(width + 0.14, 0.084, 0.23, 0, y - height / 2 - 0.012, 0.094, wood);
          for (const s of [-1, 1]) batten(0.035, 1.386, 0.035, s * 0.396, y, 0.085, cream);
        } else {
          for (const s of [-1, 1]) {
            batten(0.89, 0.41, 0.061, s * 0.496, 0.637, 0.087, blue);
            k.box([0.039, 0.32, 0.074], point(s * 0.118, 1.34, 0.101), 'metal', 0xdcb668);
          }
        }
      }
    } else if (nz > 0) k.face(rect(width, height, 0.02), 'paint', color);
    k.face(rect(width - 0.197, height - 0.19, 0.065), 'glass', 0x214b50);
  }
  opening(0, 0.47, 0, 1, aqua, true);
  for (const s of [-1, 1]) {
    opening(s * 2.14, 0.47, 0, 1, s < 0 ? yellow : coral);
    opening(s * 4.216, 0.47, 0, 1, s < 0 ? coral : yellow);
    for (let i = 0; i < 3; i++) opening(s * 5.25, -5.53 + 2.32 * i, s, 0, accents[i + 1]);
  }
  for (let i = 0; i < 4; i++) opening((i - 1.5) * 2.54, -6.98, 0, -1, accents[i]);

  // Painted name board and a little carved crab over the entrance.
  function oval(at: V3, size: V3, color: number, angle = 0) {
    k.add(new THREE.SphereGeometry(1, 10, 6).scale(...size).rotateZ(angle).translate(...at), 'paint', color);
  }
  if (detail) {
    k.box([2.72, 0.547, 0.13], [0, 3.042, 1.932], 'paint', blue);
    if (near) {
      signLamp(k, { at: [0, 3.042, 2] }, 1.3, 0.33, 0.22);
      letters(k, NAMES.kids.en, { at: [0.3, 3.042, 2] }, { font: 'ROUND', cap: 0.235, color: cream, mat: 'sign', space: 0.04 });
      // a crab at the left end: shell, eyes, two claws and three pairs of legs
      const x = -1.02, y = 3.02;
      oval([x, y, 2.02], [0.15, 0.105, 0.05], coral);
      for (const s of [-1, 1]) {
        oval([x + s * 0.052, y + 0.13, 2.03], [0.03, 0.034, 0.026], cream);
        oval([x + s * 0.052, y + 0.135, 2.055], [0.013, 0.016, 0.01], 0x233433);
        oval([x + s * 0.205, y + 0.1, 2.025], [0.062, 0.043, 0.035], coral, s * 0.9);
        k.beam([x + s * 0.12, y + 0.03, 2.012], [x + s * 0.19, y + 0.08, 2.012], 0.026, 0.026, 'paint', coral);
        for (let i = 0; i < 3; i++) k.beam([x + s * (0.12 - i * 0.03), y - 0.04 - i * 0.02, 2.01], [x + s * (0.21 - i * 0.035), y - 0.1 - i * 0.04, 2.01], 0.02, 0.02, 'paint', coral);
      }
      for (const x of [-1.16, 1.16]) {
        k.box([0.165, 0.25, 0.117], [x, 2.46, 0.516], 'metal', edge);
        k.box([0.123, 0.18, 0.117], [x, 2.46, 0.577], 'lamp', 0xffdf99);
      }
    }
  }

  // Fence runs follow the yard clockwise from the west side of the veranda.
  // Rails sit behind the pickets and the centre opening lines up with the door.
  function fence(x: number, z: number, dx: number, dz: number, length: number) {
    const at = (u: number, h: number, d: number): V3 => [x + dx * u - dz * d, h, z + dz * u + dx * d];
    const span = (w: number, h: number, depth: number): V3 => dx ? [w, h, depth] : [depth, h, w];
    if (!detail) {
      k.box(span(length - 0.074, 0.81, 0.064), at(length / 2, 0.465, 0), 'paint', 0xa7bb99);
      return;
    }
    const bays = Math.ceil(length / 2.05);
    for (let i = 0; i <= bays; i++) {
      const u = i * length / bays;
      if (dz && (dz > 0 ? i === bays : i === 0)) continue;
      k.box([0.12, 1.032, 0.12], at(u, 0.516, 0), 'paint', aqua);
      if (near) k.box([0.153, 0.076, 0.153], at(u, 1.048, 0), 'paint', yellow);
    }
    for (const y of [0.269, 0.773])
      k.box(span(length - 0.112, 0.089, 0.054), at(length / 2, y, -0.024), 'wood', wood);
    const n = near ? Math.round(length / bays / 0.166) : 3;
    for (let i = 0; i < bays; i++) for (let j = 0; j < n; j++) {
      const u = (i + (j + 0.5) / n) * length / bays, c = accents[(i * n + j) % accents.length];
      if (!near) {
        k.box(span(length / bays / n * 0.72, 0.796, 0.054), at(u, 0.504, 0.029), 'paint', c);
        continue;
      }
      const h = 0.932 + 0.022 * Math.cos(u * 2.4);
      const profile = (d: number) => [at(u - 0.058, 0.092, d), at(u + 0.058, 0.092, d),
        at(u + 0.058, h - 0.046, d), at(u, h, d), at(u - 0.058, h - 0.046, d)];
      const front = profile(0.051), back = profile(-0.004);
      k.face(front, 'paint', tone(c));
      k.face([...back].reverse(), 'paint', c);
      front.forEach((p, a) => {
        const b = (a + 1) % front.length;
        k.face([back[a], back[b], front[b], p], 'paint', c);
      });
    }
  }
  fence(-5.39, 2.146, 0, 1, 5.524);
  fence(-5.39, 7.67, 1, 0, 4.45);
  fence(0.94, 7.67, 1, 0, 4.45);
  fence(5.39, 7.67, 0, -1, 5.524);

  // Octagonal wading pool with bullnose coping and a blue ceramic fascia.
  const rim = (r: number, y: number): V3[] => {
    const a = r - 0.46;
    return [[-a, r], [a, r], [r, a], [r, -a], [a, -r], [-a, -r], [-r, -a], [-r, a]]
      .map(([x, z]) => [3.014 + x, y, 4.933 + z]);
  };
  const water = rim(1.744, 0.21), floor = rim(2.004, 0.006);
  k.face(water, 'poolWater', 0x65d2d8);
  const rings = detail ? [floor, rim(2.004, 0.253), rim(2.042, 0.27), rim(2.042, 0.326),
    rim(2, 0.357), rim(1.744, 0.357), water] : [floor, rim(2.004, 0.29), water];
  k.face([...floor].reverse(), 'stone', 0xc5b395);
  for (let j = 1; j < rings.length; j++) {
    const a = rings[j - 1], b = rings[j];
    for (let i = 0; i < 8; i++) {
      const next = (i + 1) % 8;
      const n = near && (j === 1 || j === 5) ? (i % 2 ? 3 : 12) : 1;
      const split = (ring: V3[], t: number): V3 => [ring[i][0] + (ring[next][0] - ring[i][0]) * t,
        ring[i][1], ring[i][2] + (ring[next][2] - ring[i][2]) * t];
      for (let m = 0; m < n; m++) {
        const p = m / n, q = (m + 1) / n;
        k.face([split(a, p), split(a, q), split(b, q), split(b, p)], 'stone',
          j === 1 ? tone(0x419bb2, 12) : tone(0xe4d2aa));
      }
    }
  }

  // Sandpit with painted corner seats, pail and a little sand castle.
  k.box([2.04, 0.16, 2.43], [-2.162, 0.09, 5.271], 'stone', 0xe7c98f);
  if (detail) for (const s of [-1, 1]) {
    k.box([2.24, 0.224, 0.112], [-2.162, 0.12, 5.271 + s * 1.256], 'wood', tone(wood));
    k.box([0.112, 0.228, 2.398], [-2.162 + s * 1.062, 0.114, 5.271], 'wood', tone(wood));
    if (near) for (const t of [-1, 1])
      k.box([0.48, 0.065, 0.436], [-2.162 + s * 0.9, 0.25, 5.271 + t * 1.11], 'paint', t * s > 0 ? yellow : coral);
  }
  if (near) {
    k.cylinder(0.092, 0.136, 0.186, [-2.69, 0.157, 5.68], 'paint', aqua, 10);
    k.cylinder(0.125, 0.124, 0.01, [-2.69, 0.336, 5.68], 'paint', blue, 10);
    k.box([0.51, 0.216, 0.448], [-1.96, 0.252, 5.104], 'stone', 0xcea66c);
    for (const x of [-2.193, -1.727]) for (const z of [4.903, 5.305])
      k.cylinder(0.122, 0.094, 0.289, [x, 0.165, z], 'stone', 0xd8b276, 9);
  }

  // Shaded slide tower. The rails and bed follow the same easing curve.
  const cx = -4.311, cz = 3.791;
  k.hipRoof(1.603, 1.62, 0.495, 0, [cx, 2.58, cz], 'paint', coral, 0.087);
  if (detail) {
    k.box([1.19, 0.11, 1.144], [cx, 1.218, cz], 'wood', wood);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) k.box([0.108, 2.523, 0.108], [cx + s * 0.535, 1.2615, cz + t * 0.507], 'paint', blue);
      k.box([0.075, 0.085, 1.077], [cx + s * 0.535, 2.001, cz], 'paint', yellow);
      if (near) {
        for (let i = -2; i <= 2; i++) k.box([0.045, 0.727, 0.045], [cx + s * 0.535, 1.617, cz + 0.165 * i], 'paint', aqua);
        k.beam([cx + s * 0.404, 0.039, 2.57], [cx + s * 0.404, 1.286, 3.257], 0.083, 0.093, 'paint', blue);
      }
    }
    if (near) for (let i = 1; i <= 5; i++)
      k.box([0.826, 0.061, 0.142], [cx, 0.207 * i, 2.57 + i * 0.114], 'wood', tone(wood));
  } else k.box([1.05, 2.51, 1.04], [cx, 1.255, cz], 'paint', blue);
  const sections = near ? 12 : detail ? 3 : 1;
  function slide(t: number, u: number, h: number): V3 {
    return [cx + u, 1.226 - 1.011 * t * t * (3 - 2 * t) + h, 4.31 + t * 2.522];
  }
  if (detail) {
    // Sweep a single U section so there are no flat joints on the curved chute.
    const section = (t: number) => [[-0.417, -0.047], [0.417, -0.047], [0.417, 0.185],
      [0.347, 0.185], [0.347, 0.047], [-0.347, 0.047], [-0.347, 0.185], [-0.417, 0.185]]
      .map(([x, y]) => slide(t, x, y));
    for (let i = 0; i < sections; i++) {
      const a = section(i / sections), b = section((i + 1) / sections);
      a.forEach((p, j) => {
        const next = (j + 1) % a.length;
        k.face([p, a[next], b[next], b[j]], 'paint', j % 4 === 0 ? yellow : coral);
      });
    }
    for (const t of [0, 1]) {
      const ring = section(t);
      for (const indices of [[0, 1, 4, 5], [1, 2, 3, 4], [5, 6, 7, 0]]) {
        const cap = indices.map(i => ring[i]);
        k.face(t ? cap : cap.reverse(), 'paint', indices[0] === 0 ? yellow : coral);
      }
    }
  } else k.beam(slide(0, 0, 0), slide(1, 0, 0), 0.767, 0.094, 'paint', yellow);
  if (near) for (const s of [-1, 1]) k.box([0.073, 0.248, 0.084], [cx + s * 0.31, 0.124, 6.624], 'metal', blue);
  return k.merge();
}
