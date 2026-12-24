import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [22, 6], height: 5.85, overwater: true };
// Deck y = 1.60 throughout. The pier meets the centre of the -z edge.

const joist = 0x68432f, beam = 0x5a3e2d, ivory = 0xe9e1ca;
const stain = [0x985936, 0xa86543, 0x935b3c, 0x9e6041, 0x965738];
const shakes = [0x817365, 0x776758, 0x918272, 0x786d63, 0x978572, 0x847668, 0x6e635a];

function platform(k: Kit, detail: Detail) {
  const random = rng(226);
  const rows = [1, 18, 39][detail];
  const pitch = 6 / rows;
  for (let i = 0; i < rows; i++) {
    const z = -3 + pitch * (i + 0.5);
    if (!detail) k.box([22, 0.34, 6], [0, 1.43, 0], 'wood', 0x995c3b);
    else {
      // Stagger butt joints over the joists, alternating between the two halves.
      const joint = i % 2 ? 1.5 : -1.5;
      const cuts = detail === 2 ? [-11, joint, 11] : [-11, 11];
      for (let j = 1; j < cuts.length; j++) {
        const a = cuts[j - 1], b = cuts[j];
        k.box([b - a - 0.004, 0.089, pitch - 0.005], [(a + b) / 2, 1.5555, z],
          'wood', stain[Math.floor(random() * stain.length)]);
      }
    }
  }
  const xs = [-10.5, -7.5, -4.5, -1.5, 1.5, 4.5, 7.5, 10.5];
  for (const x of xs) {
    for (const z of detail ? [-2.58, 0, 2.58] : [-2.58, 2.58]) {
      k.box([0.242, 4.34, 0.242], [x, -0.83, z], 'wood', 0x584330);
    }
    if (detail) k.box([0.165, 0.204, 5.944], [x, 1.413, 0], 'wood', joist);
  }
  if (!detail) return;
  for (const z of [-2.58, 0, 2.58]) k.box([21.88, 0.211, 0.227], [0, 1.214, z], 'wood', beam);
  if (detail === 2) {
    for (let i = -10; i <= 10; i++) {
      if (i % 3 !== 0) k.box([0.097, 0.173, 5.916], [i, 1.432, 0], 'wood', joist);
    }
  }
  for (const s of [-1, 1]) {
    k.box([21.974, 0.25, 0.078], [0, 1.396, 2.959 * s], 'wood', 0x854427);
    k.box([0.084, 0.243, 5.874], [s * 10.946, 1.398, 0], 'wood', 0x7d462d);
    for (let i = 1; i < xs.length; i++) {
      for (const dir of [-1, 1]) {
        const z = s * 2.58 + dir * 0.149;
        k.beam([xs[i - 1], 0.344 + dir * 0.79, z], [xs[i], 0.344 - dir * 0.79, z], 0.078, 0.132, 'wood', joist);
      }
    }
    // Cleats on the unobstructed landing wings.
    for (const x of [-9.34, -6.62, 6.62, 9.34]) {
      k.box([0.345, 0.048, 0.082], [x, 1.692, s * 2.749], 'metal', 0x999087);
      k.box([0.122, 0.089, 0.075], [x, 1.638, s * 2.749], 'metal', 0x706860);
    }
  }
}

// A raised central gable with a hipped wing tucked into each end.
// Horizontal courses meet along the hips. The end slopes gain one tile per row.
function roof(k: Kit, detail: Detail) {
  const random = rng(158);
  const slate = () => detail ? shakes[Math.floor(random() * shakes.length)] : 0x827466;
  function section(x0: number, x1: number, left: number, right: number,
    halfDepth: number, eave: number, high: number, middle: boolean) {
    const rows = [1, 6, middle ? 15 : 12][detail];
    const columns = [1, middle ? 8 : 4, middle ? 24 : 11][detail];
    const underside: V3 = [(x0 + x1) / 2, eave - 0.126, 0];
    // Each side runs clockwise on the plan as viewed from below.
    const corners: V3[] = [[x0, eave, halfDepth], [x1, eave, halfDepth],
      [x1, eave, -halfDepth], [x0, eave, -halfDepth]];
    const ridge: V3[] = [[left, high, 0], [right, high, 0], [right, high, 0], [left, high, 0]];
    for (let side = 0; side < 4; side++) {
      const next = (side + 1) % 4;
      const end = side % 2 === 1, gable = end && corners[side][0] === ridge[side][0];
      function course(i: number): V3[] {
        const count = end ? (gable ? Math.min(i, 1) : i) : columns;
        const t = i / rows;
        return Array.from({ length: count + 1 }, (_, j) => {
          const offset = !end && j > 0 && j < count && i > 0 ? (random() - 0.5) * 0.135 : 0;
          const u = (j + offset) / (count || 1);
          const mix = (id: number) => ridge[id][0] * (1 - t) + corners[id][0] * t;
          return [mix(side) * (1 - u) + mix(next) * u, high + t * (eave - high),
            t * (corners[side][2] * (1 - u) + corners[next][2] * u)];
        });
      }
      let above = course(0);
      for (let i = 1; i <= rows; i++) {
        const line = course(i);
        for (let j = 1; j < line.length; j++) {
          const points = [above[j - 1], line[j - 1], line[j]];
          if (above[j]) points.push(above[j]);
          const tone = slate();
          k.face(points, 'wood', gable ? joist : detail && i % 2 ? tone - 0x070605 : tone);
        }
        above = line;
      }
      const low = above.map(([x, , z]): V3 => [x, underside[1], z]);
      for (let j = 1; j < low.length; j++) {
        k.face([low[j - 1], low[j], above[j], above[j - 1]], 'wood', 0x594536);
        k.face([low[j], low[j - 1], underside], 'wood', 0x79563d);
      }
    }
  }
  section(-5.58, -2.52, -3.23, -2.52, 2.773, 3.94, 5.34, false);
  section(2.52, 5.58, 2.52, 3.23, 2.773, 3.94, 5.34, false);
  section(-2.63, 2.63, -2.63, 2.63, 2.982, 4.066, 5.81, true);
  if (!detail) return;
  k.box([5.29, 0.082, 0.146], [0, 5.809, 0], 'wood', 0x645747);
  for (const s of [-1, 1]) {
    k.box([0.687, 0.077, 0.13], [s * 2.927, 5.342, 0], 'wood', 0x65574b);
    for (const t of [-1, 1]) {
      k.beam([s * 5.579, 3.94, t * 2.772], [s * 3.23, 5.34, 0], 0.128, 0.085, 'wood', 0x6e5b4c);
      k.beam([s * 2.637, 4.064, t * 2.978], [s * 2.637, 5.791, t * 0.034], 0.094, 0.086, 'wood', 0x604736);
    }
  }
}

function framing(k: Kit, detail: Detail) {
  for (const x of [-4.39, -1.59, 1.59, 4.39]) {
    for (const z of [-2.13, 2.13]) {
      if (!detail) k.box([0.187, 2.38, 0.187], [x, 2.78, z], 'plaster', ivory);
      else k.cylinder(0.109, 0.099, 2.081, [x, 1.584, z], 'plaster', ivory, detail === 2 ? 12 : 8);
      if (detail === 2) {
        k.cylinder(0.127, 0.12, 0.106, [x, 1.59, z], 'stone', 0xb8a786, 8);
        k.cylinder(0.113, 0.144, 0.082, [x, 3.551, z], 'wood', 0xcfb991, 8);
      }
    }
    if (detail) k.box([0.179, 0.194, 5.307], [x, 3.726, 0], 'wood', joist);
  }
  if (!detail) return;
  for (const s of [-1, 1]) {
    k.box([10.367, 0.173, 0.17], [0, 3.685, s * 2.13], 'wood', beam);
    k.box([5.227, 0.161, 0.121], [0, 3.902, s * 2.799], 'wood', joist);
    k.box([0.128, 0.155, 5.46], [s * 5.366, 3.751, 0], 'wood', beam);
  }
  const count = detail === 2 ? 24 : 12;
  for (let i = 0; i <= count; i++) {
    const x = 10.32 * (i / count - 0.5), raised = Math.abs(x) < 2.5;
    k.box([0.08, raised ? 0.204 : 0.108, raised ? 5.882 : 5.447],
      [x, raised ? 3.851 : 3.785, 0], 'wood', i % 2 ? 0x795338 : 0x724b34);
  }
}

export function furnishings(k: Kit, detail: Detail, small = false) {
  const wicker = 0xb09c7b, linen = 0xeee4cf, deck = 1.6;
  // Two seating groups leave the view straight through to the sea open.
  function sofa(x: number, z: number, width: number, yaw: number) {
    const local = (dx: number, y: number, dz: number): V3 =>
      [x + dx * Math.cos(yaw) + dz * Math.sin(yaw), deck + y, z - dx * Math.sin(yaw) + dz * Math.cos(yaw)];
    if (!detail) {
      k.box([width, 0.741, 0.734], local(0, 0.364, 0), 'wood', 0xbca884, yaw);
      return;
    }
    k.box([width, 0.331, 0.74], local(0, 0.154, 0), 'wood', 0x907351, yaw);
    k.box([width - 0.011, 0.541, 0.113], local(0, 0.516, -0.339), 'wood', wicker, yaw);
    k.box([width - 0.182, 0.114, 0.631], local(0, 0.37, 0.031), 'fabric', linen, yaw);
    for (const s of [-1, 1]) {
      k.box([0.103, 0.305, 0.687], local(s * (width / 2 - 0.052), 0.441, 0.042), 'wood', wicker, yaw);
    }
    const count = width > 1 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const w = (width - 0.196) / count;
      const centre = local(w * (i - (count - 1) / 2), 0.599, -0.196);
      k.add(new THREE.BoxGeometry(w - 0.018, 0.36, 0.157).rotateX(-0.174).rotateY(yaw)
        .translate(...centre), 'fabric', i ? 0xd8c8a4 : 0xe6d7b8);
    }
    if (detail === 2) {
      // Narrow upright reeds stand out on the woven back facing arriving guests.
      const n = Math.floor(width / 0.073);
      for (let i = 1; i < n; i++) {
        const dx = width * (i / n - 0.5);
        const section = (y: number) => [local(dx - 0.014, y, -0.391),
          local(dx + 0.014, y, -0.391), local(dx, y, -0.404)];
        const a = section(0.27), b = section(0.766);
        k.face([...a].reverse(), 'wood', wicker).face(b, 'wood', wicker);
        for (let j = 0; j < 3; j++) {
          const next = (j + 1) % 3;
          k.face([a[j], a[next], b[next], b[j]], 'wood', 0x927d60);
        }
      }
    }
  }
  if (small) {
    for (const s of [-1, 1]) sofa(.91 * s, -1.23, .96, -s * .24);
    return;
  }
  for (const s of [-1, 1]) {
    sofa(2.635 * s, -1.635, 1.839, 0);
    if (detail) {
      sofa(3.896 * s, -0.681, 0.911, -s * Math.PI / 2);
      k.box([1.045, 0.061, 0.552], [s * 2.691, 2.021, -0.315], 'wood', joist);
      k.box([0.797, 0.411, 0.424], [s * 2.691, 1.798, -0.315], 'wood', 0x826345);
    }
    for (const x of [1.545, 4.848]) {
      const z = x > 3 ? 0.991 : 1.306;
      if (!detail) {
        k.box([0.438, 0.923, 0.438], [s * x, 2.047, z], 'foliage', 0x4e6435);
        continue;
      }
      k.cylinder(0.166, 0.234, 0.513, [s * x, 1.592, z], 'stone', 0x443632, detail === 2 ? 10 : 6);
      k.add(new THREE.IcosahedronGeometry(1, 0).scale(0.319, 0.333, 0.318).translate(s * x, 2.335, z),
        'foliage', 0x47702c);
      if (detail === 2) {
        const random = rng(120 * x + s);
        for (let i = 0; i < 19; i++) {
          const a = i * 2.4, r = 0.158 + random() * 0.23;
          const leaf = new THREE.OctahedronGeometry(1).scale(0.063, 0.216, 0.042)
            .rotateX(r * 2.2).translate(0, 2.53 - 0.48 * r + 0.077 * random(), r * 0.73)
            .rotateY(a).translate(s * x, 0, z);
          k.add(leaf, 'foliage', random() > 0.4 ? 0x5c8236 : 0x396730);
        }
      }
    }
    // Slim marker lights at the two berth ends.
    if (detail) k.cylinder(0.039, 0.026, 2.138, [s * 9.8, 1.594, 1.95], 'metal', 0x443c38, 6);
    else k.box([0.067, 2.174, 0.067], [s * 9.8, 2.678, 1.95], 'metal', 0x3c3935);
    k.box([0.197, 0.14, 0.167], [s * 9.8, 3.763, 1.95], 'metal', 0x393633);
    if (detail) k.box([0.163, 0.057, 0.174], [s * 9.8, 3.756, 1.95], 'glass', 0x315257);
  }
  // The counter is to the visitor's left when looking from -z towards +z.
  k.box([0.872, 1.264, 0.572], [4.135, 2.228, -2.569], 'wood', 0x824225);
  if (detail) {
    k.box([0.943, 0.069, 0.647], [4.135, 2.869, -2.569], 'wood', beam);
    k.box([0.924, 0.09, 0.611], [4.135, 1.637, -2.569], 'wood', joist);
    const random = rng(57);
    for (let i = 0; i < 10; i++) {
      k.box([0.817, 0.108, 0.028], [4.135, 1.752 + 0.113 * i, -2.858], 'wood',
        stain[Math.floor(random() * stain.length)]);
    }
  }
}

export function build(detail: Detail) {
  const k = new Kit();
  platform(k, detail);
  roof(k, detail);
  framing(k, detail);
  furnishings(k, detail);
  return k.merge();
}
