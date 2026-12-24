import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';

export const meta: AssetMeta = { footprint: [0.64, 4], height: 0.39, overwater: false };

export function build(detail: Detail) {
  const k = new Kit();
  const gold = 0xffb416, orange = 0xf58711, rim = 0x333638, well = 0x302c29;
  // Stations from bow to stern. The fourth column is half the cockpit opening.
  const stations = [
    [-1.78, 0.088, 0.125], [-1.35, 0.19, 0.052], [-0.91, 0.257, 0.015],
    [-0.53, 0.294, 0], [-0.44, 0.3, 0, 0.067], [-0.32, 0.309, 0, 0.14],
    [-0.08, 0.32, 0, 0.19], [0.22, 0.32, 0, 0.205], [0.42, 0.31, 0, 0.176],
    [0.5, 0.307, 0, 0.105], [0.72, 0.288, 0], [1.22, 0.223, 0.035], [1.68, 0.112, 0.109],
  ];
  const bow: V3 = [0, 0.39, -2], stern: V3 = [0, 0.339, 2];
  const rows = detail ? stations : [stations[0], stations[2], stations[4], stations[9], stations[11]];
  // Looking from +z each loop runs counterclockwise, starting at the port gunwale.
  const rings = rows.map(([z, w, rise, c]): V3[] => {
    const sheer = 0.205 + rise * 0.71, top = 0.295 + rise * 0.56;
    const left: V3 = [-w, sheer, z], right: V3 = [w, sheer, z];
    if (!detail) return [left, [0, rise, z], right, [0, top, z]];
    const hull: V3[] = [left, [-w * 0.73, rise + 0.053, z], [-w * 0.29, rise, z],
      [w * 0.29, rise, z], [w * 0.73, rise + 0.053, z], right,
      [w * 0.78, top, z], [-w * 0.78, top, z]];
    if (c) hull.splice(7, 0, [c + 0.018, top, z], [c, 0.328, z], [c, 0.074, z],
      [-c, 0.074, z], [-c, 0.328, z], [-c - 0.018, top, z]);
    return hull;
  });
  for (let i = 0; i < rings.length; i++) {
    const a = rings[i], b = rings[i + 1];
    const sides = detail ? 6 : 2;
    for (let j = 0; j < a.length; j++) {
      const next = (j + 1) % a.length;
      const color = j < sides - 1 ? orange : gold;
      if (i === 0) k.face([bow, a[next], a[j]], 'paint', color);
      if (!b) {
        k.face([a[j], a[next], stern], 'paint', color);
      } else if (a.length === b.length || j < sides) {
        const inside = a.length === 14 && j >= 7 && j <= 11;
        const tint = inside ? (j === 9 ? well : rim) : !detail && i === 2 && j >= sides ? 0x4e4039 : color;
        k.face([a[j], a[next], b[next], b[j]], 'paint', tint);
      }
    }
    if (b && a.length !== b.length) {
      // Cap the two ends of the recessed well and join its shoulders to the deck.
      const [plain, open] = a.length === 8 ? [a, b] : [b, a];
      const cap = (points: V3[], color: number) => k.face(a === plain ? points : points.reverse(), 'paint', color);
      cap([plain[6], plain[7], open[11], open[8]], gold);
      cap([plain[6], open[8], open[7]], gold);
      cap([plain[6], open[7], open[6]], gold);
      cap([plain[7], open[13], open[12]], gold);
      cap([plain[7], open[12], open[11]], gold);
      cap([open[8], open[11], open[10], open[9]], well);
      k.face([a[a.length - 1], a[0], b[0], b[b.length - 1]], 'paint', gold);
    }
  }
  const hatches = [[-1.12, 0.316, 0.125], [0.957, 0.307, 0.159]];
  if (detail === 1) {
    for (const [z, y, r] of hatches) k.cylinder(r, 0, 0.032, [0, y - 0.003, z], 'paint', rim, 5);
  }
  if (detail === 2) {
    // Rubber coaming, moulded seat and webbing back support.
    for (const s of [-1, 1]) {
      for (let i = 4; i < 9; i++) {
        const edge = (j: number): V3 => [s * stations[j][3], 0.327 + 0.004 * Math.sin(j), stations[j][0]];
        k.beam(edge(i), edge(i + 1), 0.024, 0.017, 'paint', rim);
      }
      k.box([0.043, 0.081, 0.227], [s * 0.135, 0.132, 0.16], 'paint', 0x494745);
    }
    k.box([0.289, 0.042, 0.32], [0, 0.094, 0.172], 'fabric', 0x524f4c);
    k.add(new THREE.BoxGeometry(0.29, 0.225, 0.056).rotateX(0.31).translate(0, 0.215, 0.371), 'fabric', rim);
    for (const [z, y, r] of hatches) {
      k.cylinder(r, r, 0.042, [0, y - 0.029, z], 'paint', rim, 20);
      k.cylinder(r * 0.82, r * 0.82, 0.014, [0, y + 0.01, z], 'paint', 0x4a4e4d, 20);
    }
    for (const s of [-1, 1]) {
      for (const [z, y, w, end, h, width] of [[-0.933, 0.312, 0.178, -0.554, 0.303, 0.217],
        [1.186, 0.323, 0.164, 1.52, 0.356, 0.096]]) {
        k.beam([s * w, y + s * 0.003, z], [-s * width, h + s * 0.003, end], 0.009, 0.008, 'fabric', rim);
        for (const [x, cy, cz] of [[s * w, y, z], [s * width, h, end]]) {
          k.cylinder(0.016, 0.013, 0.022, [x, cy - 0.018, cz], 'paint', rim, 6);
        }
      }
    }
  }
  return k.merge();
}
