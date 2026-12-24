import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { letters, mark, signLamp } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [17.4, 9.9], height: 6.08, overwater: false };
// Timber deck and shop floor y = 0.34, broad front step y = 0.17.
const timber = 0x55392b, door = 0x332b26, cream = 0xeee9d9;
const silver = 0xaab0ab, black = 0x1d282c;
const boards = [0x986c51, 0x956b53, 0x8d674e, 0xa0785a, 0x8b6248];
// Successive courses step up at the exposed butt. At the hips all four
// planes use the same section, including the short vertical shadow edges.
function roof(k: Kit, detail: Detail) {
  const a = 8.7, b = 4.88, eave = 3.65, rise = 2.36;
  const random = rng(417), colors = [0x84796d, 0x75695f, 0x807466, 0x6b625b, 0x776e66, 0x70675f];
  if (!detail) {
    k.hipRoof(2 * a, 2 * b, rise, 2 * (a - b), [0, eave, 0], 'wood', 0x786e63, 0.19);
    return;
  }
  const near = detail === 2, rows = near ? 19 : 5;
  const ring = (r: number, y: number): V3[] => [
    [r - a, y, b - r], [a - r, y, b - r], [a - r, y, r - b], [r - a, y, r - b]
  ];
  const under = ring(0, eave - 0.19);
  k.face([...under].reverse(), 'wood', timber);
  let last = under;
  const band = (next: V3[], tiles: boolean) => {
    for (let side = 0; side < 4; side++) {
      const j = (side + 1) % 4, p = last[side], q = last[j], u = next[side], v = next[j];
      const span = Math.hypot(p[0] - q[0], p[2] - q[2]);
      const count = near && tiles ? Math.max(1, Math.round(span / 0.348)) : 1;
      const mix = (l: V3, r: V3, t: number): V3 =>
        [l[0] + (r[0] - l[0]) * t, l[1], l[2] + (r[2] - l[2]) * t];
      for (let i = 0; i < count; i++) {
        const lo = i / count, hi = (i + 1) / count;
        const pts = [mix(p, q, lo), mix(p, q, hi), mix(u, v, hi)];
        if (u[0] !== v[0] || u[2] !== v[2]) pts.push(mix(u, v, lo));
        if (tiles) k.face(pts, 'wood', colors[Math.floor(random() * colors.length)]);
        else k.face(pts, 'wood', timber);
      }
    }
    last = next;
  };
  band(ring(0, eave), false);
  for (let i = 1; i <= rows; i++) {
    const r = b * i / rows, y = eave + rise * i / rows;
    band(ring(r, y - (i === rows ? 0 : 0.024)), true);
    if (i < rows) band(ring(r, y), false);
  }
  const ridge = a - b;
  k.box([ridge * 2 + 0.11, 0.142, 0.19], [0, eave + rise, 0], 'wood', 0x786e63);
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    k.beam([a * s, eave, b * t], [ridge * s, eave + rise - 0.03, 0], 0.139, 0.119, 'wood', 0x786e63);
  }
}

function deck(k: Kit, detail: Detail) {
  const random = rng(217), near = detail === 2;
  k.box([17.08, near ? 0.279 : 0.34, 8.84], [0, near ? 0.1395 : 0.17, 0.112], 'wood', near ? timber : 0x926b54);
  k.box([5.32, 0.166, 0.448], [0, 0.087, 4.726], 'wood', 0x926c50);
  if (near) {
    for (let i = 0; i < 116; i++) {
      const x = (i - 57.5) * 0.147;
      k.box([0.142, 0.066, 3.996], [x, 0.307, 2.532], 'wood', boards[Math.floor(random() * 5)]);
    }
    k.box([16.96, 0.065, 4.81], [0, 0.307, -1.899], 'wood', 0x91674c);
    for (const z of [4.638, 4.836]) k.box([5.334, 0.04, 0.189], [0, 0.154, z], 'wood', 0xa27758);
    k.box([17.1, 0.132, 0.051], [0, 0.26, 4.517], 'wood', 0x724930);
    for (const s of [-1, 1]) for (let i = -12; i <= 12; i++) {
      k.box([0.093, 0.118, 1.207], [i * 0.681, 3.416, s * 4.216], 'wood', timber);
    }
  }
  if (detail) {
    for (const x of [-8.14, -4.96, -2.36, 2.36, 5.01, 8.14]) {
      k.box([0.169, 3.125, 0.17], [x, 1.897, 4.017], 'wood', timber);
      if (near) {
        k.box([0.23, 0.253, 0.232], [x, 0.454, 4.017], 'stone', 0xb4a690);
        for (const s of [-1, 1]) k.beam([x, 2.718, 4.017], [x + s * 0.549, 3.305, 4.017], s < 0 ? 0.088 : 0.092, 0.11, 'wood', timber);
      }
    }
    k.box([16.92, 0.191, 0.191], [0, 3.297, 4.017], 'wood', 0x634430);
    for (const s of [-1, 1]) {
      for (const z of [-4.06, 0.75]) k.box([0.164, 3.12, 0.186], [s * 8.138, 1.898, z], 'wood', timber);
      k.box([0.175, 0.174, 8.38], [s * 8.138, 3.295, 0], 'wood', timber);
      if (near) {
        for (let i = -5; i <= 5; i++) k.box([0.87, 0.109, 0.091], [s * 8.206, 3.42, i * 0.663], 'wood', timber);
        for (const y of [0.593, 1.271]) k.box([0.091, 0.084, 3.315], [s * 8.138, y, 2.38], 'wood', timber);
        for (let i = 0; i < 15; i++) k.box([0.049, 0.691, 0.053], [s * 8.135, 0.932, 0.959 + i * 0.201], 'wood', 0x704832);
      }
    }
  } else for (const x of [-8.14, -2.36, 2.36, 8.14]) k.box([0.18, 3.14, 0.18], [x, 1.9, 4.017], 'wood', timber);
}

// Oval plaque with raised letters.
function sign(k: Kit, detail: Detail) {
  const x = -6.465, y = 2.036, z = 1.186;
  k.add(new THREE.CylinderGeometry(1, 1, 0.107, detail === 2 ? 40 : 12).scale(1.083, 1, 0.71)
    .rotateX(Math.PI / 2).translate(x, y, z), 'wood', 0xb78255);
  if (detail < 2) return;
  const face = { at: [x, y, 1.24] as V3 };
  signLamp(k, face, 0.9, 0.79);
  mark(k, { at: [x, y + 0.36, 1.24] }, 0.62, 0xffd692, 0x4b2a22, 0.008, 'wood');
  letters(k, NAMES.dive.en, face, { cap: 0.32, color: 0x4b2a22, mat: 'wood', depth: 0.024, v: -0.06 });
  letters(k, NAMES.dive.kind, face, { cap: 0.13, color: 0x4b2a22, mat: 'wood', v: -0.41 });
}

function shop(k: Kit, detail: Detail) {
  const near = detail === 2, random = rng(804);
  k.box([16.25, 3.164, 0.202], [0, 1.902, -4.026], 'plaster', cream);
  for (const s of [-1, 1]) {
    k.box([0.19, 3.158, 4.691], [s * 8.023, 1.898, -1.591], 'plaster', cream);
    k.box([5.946, 3.147, 0.217], [s * 5.151, 1.897, 0.704], 'plaster', cream);
    if (!detail) continue;
    k.box([0.083, 1.29, 2.93], [s * 8.14, 2.09, -1.67], 'wood', door);
    k.box([0.055, 1.146, 2.797], [s * 8.178, 2.09, -1.67], 'glass', 0x233f46);
    k.box([4.73, 1.024, 0.085], [s * 4.305, 2.177, -4.142], 'wood', door);
    k.box([4.567, 0.891, 0.041], [s * 4.305, 2.173, -4.19], 'glass', 0x254349);
    if (near) {
      for (let i = -2; i <= 2; i++) k.box([0.114, 1.207, 0.057], [s * 8.185, 2.09, -1.67 + i * 0.699], 'wood', timber);
      for (let i = -3; i <= 3; i++) k.box([0.068, 0.983, 0.121], [s * 4.305 + i * 0.761, 2.177, -4.194], 'wood', door);
      k.box([4.86, 0.097, 0.28], [s * 4.305, 1.636, -4.201], 'stone', 0xc2b9a7);
    }
  }
  k.box([4.377, 0.517, 0.221], [0, 3.231, 0.707], 'wood', timber);
  k.box([4.367, 0.975, 0.354], [0, 0.812, 0.755], 'wood', 0x704834);
  k.box([4.618, 0.102, 0.81], [0, 1.34, 0.868], 'wood', 0xa67650);
  k.box([1.95, 2.527, 0.097], [-3.61, 1.59, 0.852], 'wood', door);
  if (near) {
    for (const x of [-7.831, -6.465, -5.099]) k.box([0.091, 2.39, 0.244], [x, 1.521, 0.935], 'wood', timber);
  } else k.box([2.895, 2.38, 0.123], [-6.465, 1.52, 1.025], 'wood', timber);
  if (!detail) {
    k.box([2.014, 1.39, 0.1], [-6.465, 2.036, 1.156], 'wood', 0xb78255);
    return;
  }
  if (near) for (let i = 0; i < 22; i++) {
    k.box([2.943, 0.098, 0.071], [-6.465, 0.415 + i * 0.107, 1.103], 'wood', random() < 0.5 ? 0x704936 : 0x694433);
  }
  sign(k, detail);
  for (const s of [-1, 1]) {
    const x = -3.61 + s * 0.459;
    k.box([0.889, 2.365, 0.07], [x, 1.549, 0.926], 'wood', 0x252526);
    k.box([0.763, 0.801, 0.046], [x, 2.222, 0.962], 'glass', 0x1a3238);
    if (near) {
      for (let i = 0; i < 21; i++) k.add(new THREE.BoxGeometry(0.746, 0.039, 0.078)
        .rotateX(0.37).translate(x, 0.494 + i * 0.057, 0.98), 'wood', 0x3a3530);
      k.box([0.254, 0.065, 0.017], [x, 1.898, 0.992], 'metal', 0xdacdb9);
      k.box([0.037, 0.173, 0.093], [-3.61 + s * 0.097, 1.464, 1.003], 'metal', silver);
      k.box([0.138, 0.034, 0.037], [-3.61 + s * 0.151, 1.518, 1.053], 'metal', silver);
    }
    k.box([0.117, 1.738, 0.293], [s * 2.169, 2.147, 0.739], 'wood', timber);
    k.box([0.181, 0.234, 0.151], [s * 2.397, 2.554, 0.927], 'lamp', 0xffdeaa);
    k.box([0.24, 0.057, 0.23], [s * 2.397, 2.691, 0.925], 'metal', door);
    k.box([0.116, 2.712, 0.16], [s * 1.85, 1.686, -0.689], 'wood', timber);
  }
  for (const y of [1.53, 2.24]) k.box([3.826, 0.054, 0.474], [0, y, -0.631], 'wood', 0x87583d);
  if (near) for (let i = 0; i < 29; i++) k.box([0.141, 0.937, 0.066], [(i - 14) * 0.15, 0.823, 0.956], 'wood', boards[Math.floor(random() * 5)]);
}

// Hanging pairs of fins with tapered blades and contrasting foot pockets.
function fins(k: Kit, x: number, y: number, z: number, color: number) {
  for (const s of [-1, 1]) {
    const u = x + s * 0.098;
    k.box([0.114, 0.214, 0.077], [u, y - 0.093, z], 'fabric', 0x242b2c);
    k.box([0.083, 0.084, 0.028], [u, y - 0.043, z + 0.033], 'fabric', 0x101b21);
    k.add(new THREE.CylinderGeometry(0.073, 0.129, 0.462, 4)
      .rotateY(Math.PI / 4).scale(1, 1, 0.164).translate(u, y - 0.402, z), 'paint', color);
    for (const t of [-1, 1]) k.beam([u + t * 0.05, y - 0.179, z + 0.01], [u + t * 0.087, y - 0.627, z + 0.015],
      0.012, 0.014, 'paint', 0x243c46);
  }
}

function mask(k: Kit, x: number, y: number, z: number, color: number) {
  k.box([0.178, 0.079, 0.065], [x, y, z], 'fabric', color);
  for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.038, 0.038, 0.032, 8)
    .scale(1, 1, 0.78).rotateX(Math.PI / 2).translate(x + s * 0.043, y, z + 0.024), 'glass', 0x21484e);
  k.beam([x + 0.078, y - 0.027, z], [x + 0.132, y + 0.266, z - 0.056], 0.022, 0.024, 'paint', color);
  k.box([0.027, 0.045, 0.028], [x + 0.13, y + 0.254, z - 0.053], 'paint', 0xf1672f);
}

function equipment(k: Kit, detail: Detail) {
  const near = detail === 2;
  // Galvanised rack, rubber boots, spun shoulders and DIN valves.
  k.box([2.34, 0.127, 0.711], [3.586, 0.392, 1.872], 'wood', timber);
  if (detail) {
    for (const x of [2.49, 4.68]) k.box([0.067, 0.943, 0.632], [x, 0.873, 1.872], 'metal', 0x505b58);
    for (const z of [1.589, 1.855, 2.166]) k.box([2.31, 0.071, 0.053], [3.586, 1.254, z], 'metal', 0x455652);
    for (let i = 0; i < 8; i++) for (const z of near ? [1.724, 2.004] : [2.004]) {
      const x = 2.729 + i * 0.244;
      k.cylinder(0.099, 0.099, 0.779, [x, 0.454, z], 'metal', i % 3 ? silver : 0xbec4bd, near ? 12 : 6);
      k.cylinder(0.1, 0.038, 0.078, [x, 1.232, z], 'metal', silver, near ? 12 : 6);
      if (near) {
        k.cylinder(0.107, 0.107, 0.109, [x, 0.452, z], 'fabric', black, 10);
        k.cylinder(0.101, 0.101, 0.092, [x, 1.082, z], 'paint', i % 4 ? 0xeec343 : 0x40a39e, 12);
        k.box([0.041, 0.111, 0.053], [x, 1.357, z], 'metal', 0x85877f);
        k.box([0.101, 0.027, 0.036], [x + 0.029, 1.385, z], 'metal', black);
      }
    }
  } else k.box([2.238, 0.904, 0.58], [3.586, 0.898, 1.872], 'metal', silver);
  for (const x of [5.82, 7.084]) {
    k.box([1.17, 0.688, 0.773], [x, 0.685, 3.107], 'paint', 0x247e97);
    if (!detail) continue;
    k.box([1.127, 0.024, 0.717], [x, 1.036, 3.107], 'poolWater', 0x79c8ce);
    for (const t of [-1, 1]) {
      k.box([1.201, 0.103, 0.053], [x, 1.057, 3.107 + t * 0.367], 'paint', 0x70b7bf);
      k.box([0.053, 0.092, 0.69], [x + t * 0.57, 1.061, 3.107], 'paint', 0x70b7bf);
    }
    if (near) {
      k.cylinder(0.022, 0.022, 0.991, [x, 0.334, 2.661], 'metal', silver);
      k.box([0.042, 0.043, 0.347], [x, 1.31, 2.817], 'metal', silver);
      k.box([0.053, 0.09, 0.051], [x, 1.286, 2.966], 'metal', silver);
    }
  }
  if (!detail) return;
  for (const x of [5.202, 7.707]) k.box([0.07, 2.28, 0.079], [x, 1.472, 1.461], 'metal', silver);
  k.box([2.649, 0.052, 0.059], [6.443, 2.564, 1.461], 'metal', silver);
  for (let i = 0; i < 5; i++) {
    const x = 5.503 + i * 0.466, z = 1.461 + (i % 2) * 0.114;
    k.box([0.351, 0.717, 0.122], [x, 2.003, z], 'fabric', black);
    for (const s of [-1, 1]) {
      k.beam([x + s * 0.074, 1.713, z], [x + s * 0.11, 0.823, z], 0.134, 0.104, 'fabric', black);
      if (near) {
        k.beam([x + s * 0.161, 2.305, z], [x + s * 0.243, 1.659, z + 0.095], 0.1, 0.092, 'fabric', black);
        k.beam([x, 2.485, 1.461], [x + s * 0.19, 2.317, z], s < 0 ? 0.019 : 0.021, 0.024, 'metal', silver);
        k.box([0.046, 0.274, 0.021], [x + s * 0.122, 2.209, z + 0.058], 'fabric', i % 2 ? 0x2b7f9e : 0x687077);
      }
    }
    if (near) k.box([0.022, 0.137, 0.023], [x, 2.527, 1.461], 'metal', silver);
  }
  // Collection bench with the red equipment crates.
  k.box([2.69, 0.093, 0.502], [-6.462, 0.786, 1.657], 'wood', 0x88583d);
  for (const x of [-7.515, -5.412]) {
    k.box([0.109, 0.451, 0.445], [x, 0.562, 1.661], 'wood', timber);
    if (!near) k.box([0.573, 0.281, 0.39], [x, 0.482, 2.26], 'paint', 0xa93135);
    else {
      k.box([0.57, 0.026, 0.391], [x, 0.352, 2.26], 'paint', 0xa1282c);
      for (const t of [-1, 1]) {
        k.box([0.023, 0.277, 0.388], [x + t * 0.272, 0.491, 2.26], 'paint', 0xb52a31);
        for (let j = -6; j <= 6; j++) k.box([0.012, 0.263, 0.017], [x + j * 0.043, 0.486, 2.26 + t * 0.188], 'paint', 0xd54847);
        for (let j = 0; j < 6; j++) k.box([0.569, 0.014, 0.024], [x, 0.393 + j * 0.041, 2.26 + t * 0.19], 'paint', 0xc32f35);
        k.box([0.581, 0.027, 0.033], [x, 0.621, 2.26 + t * 0.183], 'paint', 0xc53938);
      }
      k.box([0.253, 0.089, 0.025], [x, 0.517, 2.464], 'paint', 0xac3037);
      k.box([0.143, 0.031, 0.007], [x, 0.521, 2.478], 'paint', 0xf2c6a7);
    }
  }
  if (!near) {
    for (let i = 0; i < 8; i++) {
      k.box([0.331, 0.62, 0.102], [-1.547 + i * 0.437, 1.915, -0.362], 'paint', i % 2 ? 0x247395 : 0xe49629);
    }
    return;
  }
  // Drying rail beside the rinse stations with a striped towel folded over it.
  for (const x of [2.903, 4.276]) k.box([0.053, 0.062, 0.258], [x, 2.467, 0.92], 'metal', silver);
  k.box([1.589, 0.047, 0.046], [3.59, 2.475, 1.022], 'metal', silver);
  for (const side of [-1, 1]) {
    const length = side > 0 ? 0.694 : 0.401;
    k.box([0.558, length, 0.025], [3.255, 2.496 - length / 2, 1.022 + 0.034 * side], 'fabric', 0xf3ebd8);
  }
  k.box([0.56, 0.029, 0.095], [3.255, 2.503, 1.022], 'fabric', 0xecdfc7);
  for (let i = 0; i < 4; i++) k.box([0.559, 0.072, 0.009], [3.255, 1.902 + i * 0.168, 1.069], 'fabric', 0xd19a59);
  const colors = [0xefbe33, 0x2166ad, 0x2c97a5, 0xe97527];
  for (let i = 0; i < 8; i++) {
    const x = -1.547 + i * 0.437;
    fins(k, x, 2.232, -0.362, colors[i % 4]);
    mask(k, x, 2.309, -0.462, colors[(i + 2) % 4]);
  }
  for (let i = 0; i < 4; i++) mask(k, -1.58 + 0.319 * i, 1.431, 1.069, colors[i]);
  fins(k, 1.638, 1.349, 1.314, colors[1]);
}

export function build(detail: Detail) {
  const k = new Kit();
  deck(k, detail);
  roof(k, detail);
  shop(k, detail);
  equipment(k, detail);
  return k.merge();
}
