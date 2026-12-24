import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';
import { board, letters } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [8, 6], height: 4.92, overwater: false };
// Open sand floor y = 0, service counter y = 1.08.
const timber = 0x573726, pole = 0x856242, black = 0x1e2b34;
const colors = [0xe4ae25, 0x2786ac, 0xeb6229, 0x198b8f];
// Successive courses step up at the exposed butt. At the hips all four
// planes use the same section, including the short vertical shadow edges.
function roof(k: Kit, detail: Detail) {
  const a = 4, b = 3, eave = 3.1, rise = 1.75;
  const random = rng(417), colors = [0x84796d, 0x75695f, 0x807466, 0x6b625b, 0x776e66, 0x70675f];
  if (!detail) {
    k.hipRoof(2 * a, 2 * b, rise, 2 * (a - b), [0, eave, 0], 'wood', 0x786e63, 0.19);
    return;
  }
  const near = detail === 2, rows = near ? 13 : 5;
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
      const count = near && tiles ? Math.max(1, Math.round(span / 0.31)) : 1;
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

// Rounded double-ended SUPs lean back against a padded rack. All the trim
// is placed in board coordinates before tipping the complete profile.
function boards(k: Kit, detail: Detail) {
  const near = detail === 2;
  if (detail) {
    k.box([1.851, 0.103, 0.124], [2.542, 1.492, 1.917], 'fabric', black);
    for (const x of [1.693, 3.409]) k.box([0.086, 1.574, 0.095], [x, 0.787, 1.914], 'wood', pole);
  }
  for (const i of [0, 1]) {
    const x = 2.142 + i * 0.804, angle = i ? -0.435 : -0.465;
    const tilt = (g: THREE.BufferGeometry) => g.rotateX(angle).translate(x, near ? 0.043 : 0.031, 2.751);
    const color = i ? 0x1699b1 : 0xe8ac29;
    if (!detail) {
      k.add(tilt(new THREE.BoxGeometry(0.698, 3.057, 0.132).translate(0, 1.528, 0)), 'paint', color);
      continue;
    }
    const profile = new THREE.Shape();
    profile.moveTo(0, 0);
    profile.bezierCurveTo(0.406, 0, 0.347, 0.78, 0.355, 1.51);
    profile.bezierCurveTo(0.36, 2.36, 0.25, 3.165, 0, 3.165);
    profile.bezierCurveTo(-0.25, 3.165, -0.36, 2.36, -0.355, 1.51);
    profile.bezierCurveTo(-0.347, 0.78, -0.406, 0, 0, 0);
    k.add(tilt(new THREE.ExtrudeGeometry(profile, {depth:0.116, curveSegments:near ? 6 : 3,
      bevelEnabled:near, bevelSize:0.017, bevelThickness:0.015, bevelSegments:2}).translate(0, 0, -0.058)), 'paint', color);
    k.add(tilt(new THREE.BoxGeometry(0.54, 1.634, 0.027).translate(0, 1.307, 0.067)), 'fabric', 0xe8e3cb);
    if (near) {
      k.add(tilt(new THREE.BoxGeometry(0.102, 0.169, 0.016).translate(0, 1.512, 0.083)), 'fabric', black);
      for (const t of [-1, 1]) {
        k.add(tilt(new THREE.BoxGeometry(0.047, 1.589, 0.008).translate(t * 0.193, 1.307, 0.083)), 'paint', color);
        k.add(tilt(new THREE.BoxGeometry(0.013, 0.52, 0.015).rotateZ(t * 0.782).translate(0, 2.455, 0.083 + t * 0.009)), 'fabric', black);
      }
      k.add(tilt(new THREE.BoxGeometry(0.053, 0.519, 0.019).translate(0, 0.272, 0.077)), 'paint', 0xffffff);
      k.add(tilt(new THREE.BoxGeometry(0.029, 0.224, 0.217).translate(0, 0.354, -0.156)), 'paint', black);
    }
  }
}

function paddles(k: Kit, near: boolean) {
  // Double blades stacked horizontally along the open west return.
  for (const z of [-0.854, 0.722]) k.box([0.105, 2.032, 0.111], [-3.273, 1.016, z], 'wood', pole);
  for (let i = 0; i < (near ? 7 : 4); i++) {
    const y = 0.462 + i * (near ? 0.213 : 0.423), x = -3.392, color = [black, 0xd29a50, 0xe9e4d1][i % 3];
    k.box([0.038, 0.038, 1.953], [x, y, -0.055], 'metal', i % 2 ? black : 0x3284a4);
    for (const t of [-1, 1]) {
      if (near) {
        k.box([0.17, 0.039, 0.036], [-3.35, y - 0.032, -0.055 + t * 0.788], 'wood', pole);
        k.add(new THREE.SphereGeometry(1, 8, 4).scale(0.023, 0.093, 0.302)
          .translate(x, y, -0.055 + t * 1.096), 'paint', color);
      } else k.box([0.044, 0.143, 0.465], [x, y, t * 1.121 - 0.055], 'paint', color);
    }
  }
}

/** The name on the closed back, where the path comes from, and above the counter on the side of the beach. */
function names(k: Kit, detail: Detail) {
  for (const face of [{ at: [0, 1.75, -2.49] as V3, yaw: Math.PI }, { at: [-0.7, 2.4, 2.48] as V3 }]) {
    const back = 'yaw' in face, size = back ? 1 : 0.62;
    board(k, detail, face, { w: 3.1 * size, h: 0.95 * size, color: 0x1c6f82, rim: 0xf2ead6, mat: 'paint', lamp: true });
    if (detail < 2) continue;
    letters(k, NAMES.watersports.en, face, { font: 'ROUND', cap: 0.38 * size, color: 0xfaf3e0, mat: 'sign', v: 0.12 * size, depth: 0.008 });
    letters(k, NAMES.watersports.kind, face, { font: 'ROUND', cap: 0.15 * size, color: 0xffcb5c, mat: 'sign', v: -0.28 * size, depth: 0.008 });
  }
}

function outfitter(k: Kit, detail: Detail) {
  const near = detail === 2;
  k.box([2.72, 1.02, 0.556], [-0.327, 0.51, 0.832], 'wood', timber);
  k.box([2.937, 0.099, 0.805], [-0.327, 1.031, 0.852], 'wood', 0x9a6844);
  if (!detail) {
    k.box([2.44, 0.812, 0.184], [1.584, 1.703, -1.335], 'fabric', 0xc45724);
    return;
  }
  const random = rng(39);
  if (near) for (let i = 0; i < 19; i++) {
    k.box([0.132, 0.914, 0.061], [-1.606 + 0.142 * i, 0.494, 1.125], 'wood', random() < 0.5 ? 0x936643 : 0x8e5c39);
  }
  for (const x of [-2.98, 0, 2.98]) k.box([0.11, 2.34, 0.111], [x, 1.17, -1.43], 'wood', pole);
  k.box([6.16, 0.062, 0.081], [0, 2.17, -1.424], 'metal', 0x9faca4);
  k.box([3.099, 0.063, 0.555], [-1.523, 1.23, -1.394], 'wood', 0x986844);
  for (let i = 0; i < 5; i++) {
    const x = 0.402 + 0.553 * i, z = -1.391, color = i === 2 ? 0xf0aa21 : 0xea5721;
    k.box([0.421, 0.582, 0.11], [x, 1.656, z], 'fabric', color);
    if (!near) continue;
    for (const t of [-1, 1]) {
      k.box([0.18, 0.53, 0.142], [x + t * 0.106, 1.608, z + 0.093], 'fabric', color);
      k.beam([x + t * 0.164, 1.811, z + 0.11], [x + t * 0.075, 1.985, z], 0.097, 0.091, 'fabric', color);
      k.beam([x + t * 0.189, 1.929, z], [x, 2.097, -1.424], 0.027, 0.023, 'metal', black);
    }
    k.box([0.019, 0.123, 0.023], [x, 2.131, -1.424], 'metal', black);
    for (const y of [1.458, 1.626]) {
      k.box([0.425, 0.047, 0.04], [x, y, z + 0.155], 'fabric', black);
      k.box([0.066, 0.056, 0.031], [x, y, z + 0.181], 'metal', 0x465258);
    }
    k.box([0.083, 0.08, 0.016], [x + 0.102, 1.761, z + 0.166], 'fabric', 0xf8eacc);
  }
  for (let i = 0; i < 6; i++) {
    const x = -2.661 + 0.464 * i;
    if (near) {
      mask(k, x, 1.302, -1.193, colors[i % 4]);
      fins(k, x, 2.128, -1.371, colors[(i + 1) % 4]);
    } else k.box([0.305, 0.63, 0.084], [x, 1.849, -1.366], 'paint', colors[i % 4]);
  }
  if (near) {
    for (let i = 0; i < 3; i++) mask(k, -1.299 + 0.352 * i, 1.119, 1.071, colors[i]);
    fins(k, 0.694, 1.049, 1.294, 0x2288b2);
  }
  paddles(k, near);
}

export function build(detail: Detail) {
  const k = new Kit(), random = rng(72);
  roof(k, detail);
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    const x = s * 3.433, z = t * 2.31;
    k.box([0.184, 2.907, 0.183], [x, 1.4775, z], 'wood', pole);
    if (detail) {
      k.beam([x, 2.107, z], [x - s * 0.649, 2.754, z], 0.111, 0.117, 'wood', timber);
      k.beam([x, 2.116, z], [x, 2.764, z - t * 0.626], 0.107, 0.113, 'wood', timber);
      if (detail === 2) k.box([0.235, 0.276, 0.238], [x, 0.138, z], 'stone', 0xb7aa94);
    }
  }
  k.box([6.86, 2.883, 0.128], [0, 1.4515, -2.32], 'wood', 0x59392c);
  if (detail) for (const s of [-1, 1]) {
    k.box([7.473, 0.193, 0.185], [0, 2.763, s * 2.31], 'wood', timber);
    k.box([0.164, 0.187, 4.614], [s * 3.433, 2.761, 0], 'wood', timber);
    if (detail === 2) {
      for (let i = -6; i <= 6; i++) k.box([0.088, 0.111, 1.066], [0.554 * i, 2.881, 2.418 * s], 'wood', pole);
      for (let i = -3; i <= 3; i++) k.box([1.061, 0.114, 0.092], [3.43 * s, 2.884, i * 0.523], 'wood', pole);
      k.cylinder(0.017, 0.017, 0.363, [s * 1.641, 2.558, 0.456], 'metal', black);
      k.cylinder(0.206, 0.081, 0.155, [s * 1.641, 2.412, 0.456], 'wood', timber, 12);
      k.cylinder(0.121, 0.118, 0.069, [s * 1.641, 2.357, 0.456], 'lamp', 0xffdfaa, 12);
    }
  }
  if (detail === 2) for (let j = 0; j < 18; j++) for (const s of [-1, 1]) {
    k.box([6.679, 0.149, 0.046], [0, 0.101 + j * 0.157, -2.32 + s * 0.075], 'wood', random() < 0.5 ? 0x674633 : 0x603e2d);
  }
  boards(k, detail);
  outfitter(k, detail);
  names(k, detail);
  return k.merge();
}
