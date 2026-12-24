import * as THREE from 'three/webgpu';
import { rng } from '../spike/geometry';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';

export const meta: AssetMeta = { footprint: [5.6, 16], height: 5.15, overwater: false };
// Room and covered deck y = 0.35, beach step y = 0.175. The rear court is at grade.

const cream = 0xeee3ce, iron = 0x302926, mahogany = 0x58352a, teak = 0x986040;
const linen = 0xf6eddb, lagoon = 0x21464b;
const soffit = 3.04;

// The four plans use the same joinery, roof construction and veranda furniture.
// All dimensions below are in the local coordinates of the finished building.
class BeachKit extends Kit {
  readonly detail: Detail;
  readonly near: boolean;
  private random = rng(113);

  constructor(detail: Detail) {
    super();
    this.detail = detail;
    this.near = detail === 2;
  }

  stain(base: number, range = 9) {
    return base + Math.round((2 * this.random() - 1) * range) * 0x010101;
  }

  // Hips run from the four corners to the ends of the ridge, on either axis.
  roof(width: number, back: number, front: number, height: number, clay = false, vaulted = false) {
    const a = width / 2, b = (front - back) / 2, z = front - b;
    const tile = clay ? 0xa36148 : 0x676f7b, cap = clay ? 0x844730 : 0x505866;
    const ring = (t: number, y: number): V3[] => {
      const inset = Math.min(a, b) * t, x = a - inset, d = b - inset;
      return [[-x, y, z + d], [x, y, z + d], [x, y, z - d], [-x, y, z - d]];
    };
    const along = (p: V3, q: V3, t: number): V3 =>
      [p[0] + t * (q[0] - p[0]), p[1], p[2] + t * (q[2] - p[2])];
    const join = (lower: V3[], upper: V3[], shade: number, tiled = false, material: 'stone' | 'wood' = 'stone') => {
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        const p = lower[i], q = lower[j], r = upper[j], s = upper[i];
        const length = Math.hypot(q[0] - p[0], q[2] - p[2]);
        const count = tiled ? Math.max(1, Math.round(length / (clay ? 0.382 : 0.48))) : 1;
        const point = r[0] === s[0] && r[2] === s[2];
        for (let n = 0; n < count; n++) {
          const l = n / count, h = (n + 1) / count;
          const corners = [along(p, q, l), along(p, q, h), along(s, r, h)];
          if (!point) corners.push(along(s, r, l));
          const tint = tiled ? this.stain(shade, 11) : shade;
          // A rolled leading edge on the most visible courses. Each crown
          // tapers to the straight edge beneath the course above it.
          if (clay && tiled && !point && (width < 7 || (i === 0 && p[1] < 3.6))) {
            const [a, b, c, d] = corners;
            const crown = along(a, b, 0.5), end = along(d, c, 0.5);
            crown[1] += 0.028;
            this.face([a, b, crown], 'stone', cap);
            this.face([a, crown, end, d], 'stone', tint);
            this.face([crown, b, c, end], 'stone', tint);
          } else this.face(corners, material, tint);
        }
      }
    };
    const bottom = ring(0, soffit), eave = ring(0, 3.24);
    if (!vaulted) this.face([...bottom].reverse(), 'wood', 0xb17954);
    join(bottom, eave, mahogany, false, 'wood');
    const rows = this.near ? Math.round(Math.min(a, b) / 0.34) : this.detail ? 4 : 1;
    const peak = height - (this.detail ? 0.10 : 0);
    let edge = eave;
    for (let i = 1; i <= rows; i++) {
      const t = i / rows, y = 3.24 + (peak - 3.24) * t;
      const next = ring(t, y - (i === rows ? 0 : 0.035));
      join(edge, next, this.near ? this.stain(tile, 5) : tile, this.near);
      edge = ring(t, y);
      if (i < rows) join(next, edge, cap);
    }
    if (!this.detail) return;
    for (let i = 0; i < 4; i++) this.beam(eave[i], edge[i], 0.16, 0.094, 'stone', cap);
    this.beam([edge[0][0], peak + 0.03, edge[0][2]], [edge[2][0], peak + 0.03, edge[2][2]],
      0.21, 0.14, 'stone', cap);
    for (const sign of [-1, 1]) {
      this.box([width + 0.018, 0.048, 0.068], [0, 3.185, z + sign * b], 'wood', 0x372925);
      if (!this.near) continue;
      for (let x = -a + 0.28; x < a - 0.12; x += 0.63) {
        const depth = sign > 0 ? 3.05 : vaulted ? 0.585 : 0.8;
        this.box([0.074, 0.125, depth], [x, 2.99, z + sign * (b - depth / 2 + 0.025)], 'wood', this.stain(mahogany));
      }
      for (let v = -b + 0.92; v < b - 0.74; v += 0.72) {
        const reach = vaulted && z + v < 4.9 ? 0.30 : 0.82;
        this.box([reach, 0.108, 0.08], [sign * (a - reach / 2 - 0.01), 3, z + v], 'wood', this.stain(mahogany));
      }
    }
  }

  deck(x: number, width: number, back: number, front: number) {
    const length = front - back, h = this.near ? 0.317 : 0.35;
    this.box([width, h, length], [x, h / 2, back + length / 2], 'wood', this.near ? mahogany : 0x906043);
    if (!this.near) return;
    const count = Math.ceil(length / 0.154), pitch = length / count;
    for (let i = 0; i < count; i++) {
      const z = back + (i + 0.5) * pitch;
      const boards = Math.ceil(width / 4.6);
      let left = x - width / 2;
      for (let j = 1; j <= boards; j++) {
        const right = x - width / 2 + width * (j === boards ? 1 : (j + (i % 3 - 1) * 0.28) / boards);
        this.box([right - left - 0.006, 0.038, pitch - 0.006], [(left + right) / 2, 0.331, z], 'wood', this.stain(0x976546, 15));
        left = right;
      }
    }
  }

  // The body ends behind the drapery. Jambs and the lintel return to the glass line.
  room(x: number, width: number, back: number, front: number, opening: number, timber: boolean, shift = 0, sideDoor = 0) {
    const trim = timber ? 0x955936 : iron, cx = x + shift;
    const recess = sideDoor && this.detail ? 0.46 : 0;
    this.box([width - recess, 3.05, front - back - 0.16],
      [x - sideDoor * recess / 2, 1.531, (back + front - 0.16) / 2], 'plaster', cream);
    if (recess) {
      const edge = x + sideDoor * width / 2, door = back + 2.96;
      const jamb = edge - sideDoor * (recess / 2 + 0.008);
      for (const [a, b] of [[back + 0.007, door - 0.81], [door + 0.81, front - 0.166]])
        this.box([recess + 0.016, 3.036, b - a], [jamb, 1.534, (a + b) / 2], 'plaster', cream);
      this.box([recess + 0.023, 0.38, 1.632], [jamb, 2.865, door], 'plaster', cream);
      this.box([0.18, 0.35, 1.64], [edge - sideDoor * 0.379, 0.175, door], 'stone', 0xb39e87);
      this.box([0.345, 0.17, 1.637], [edge - sideDoor * 0.139, 0.09, door], 'stone', 0xcfbfa9);
      this.entry(edge - sideDoor * recess, door, sideDoor);
    }
    if (this.detail) {
      for (const s of [-1, 1]) {
        const w = (width - opening) / 2 - s * shift;
        this.box([w - 0.004, 2.71, 0.235], [cx + s * (opening + w) / 2, 1.691, front - 0.086], 'plaster', cream);
      }
      this.box([opening + 0.05, 0.26, 0.22], [cx, 2.921, front - 0.084], 'plaster', cream);
    }
    const pane = opening / 4;
    if (!this.detail) {
      const w = opening / 2 + 0.058;
      this.face([[cx - w, 0.35, front - 0.055], [cx + w, 0.35, front - 0.055],
        [cx + w, 2.87, front - 0.055], [cx - w, 2.87, front - 0.055]], 'wood', trim);
    }
    this.face([[cx - opening / 2, 0.36, front - 0.1], [cx + opening / 2, 0.36, front - 0.1],
      [cx + opening / 2, 2.8, front - 0.1], [cx - opening / 2, 2.8, front - 0.1]], 'fabric', linen);
    for (let i = 0; i < 4; i++) {
      const left = cx + (i - 2) * pane, dark = i === (shift < 0 ? 1 : 2);
      const z = front + (i === 1 || i === 2 ? 0.024 : 0);
      const folds = this.near && !dark ? 14 : 1;
      for (let j = 0; j < folds; j++) {
        const margin = this.detail ? 0 : 0.034;
        const a = left + pane * j / folds + margin, b = left + pane * (j + 1) / folds - margin;
        const tint = dark ? lagoon : folds === 1 ? 0xc9cabe : this.stain(j % 2 ? 0xd4d3c7 : 0xbebfb5, 6);
        this.face([[a, 0.35, z], [b, 0.35, z], [b, 2.82, z], [a, 2.82, z]], 'glass', tint);
      }
    }
    if (!this.detail) return;
    for (let i = -2; i <= 2; i++)
      this.box([timber ? 0.097 : 0.065, 2.48, 0.105], [cx + i * pane, 1.57, front + 0.036], timber ? 'wood' : 'metal', trim);
    for (const y of [0.39, 2.79])
      this.box([opening + 0.12, 0.088, 0.165], [cx, y, front + 0.027], timber ? 'wood' : 'metal', trim);
    if (!this.near) return;
    this.box([opening, 0.025, 0.235], [cx, 0.366, front + 0.082], 'metal', 0x998169);
    for (const s of [-1, 1]) {
      const u = cx + s * 0.084;
      for (const y of [1.18, 1.53])
        this.box([0.04, 0.038, 0.104], [u, y, front + 0.074], 'metal', 0x584437);
      this.cylinder(0.017, 0.017, 0.41, [u, 1.15, front + 0.127], 'metal', 0xbea786);
    }
  }

  post(x: number, z: number, wide = false) {
    const w = wide ? 0.205 : 0.115;
    if (!this.detail) {
      this.face([[x - w / 2, 0.35, z], [x + w / 2, 0.35, z],
        [x + w / 2, 3.04, z], [x - w / 2, 3.04, z]], 'wood', wide ? teak : mahogany);
      return;
    }
    this.box([w, 2.72, w], [x, 1.69, z], 'wood', wide ? teak : mahogany);
    if (wide) this.box([0.334, 0.55, 0.334], [x, 0.61, z], 'plaster', cream);
    if (this.near) {
      this.box([w + 0.054, 0.105, w + 0.054], [x, 2.885, z], 'wood', mahogany);
      this.box([w + 0.026, 0.08, w + 0.026], [x, wide ? 0.918 : 0.405, z], 'metal', iron);
    }
  }

  lamp(x: number, z: number, y = 2.22) {
    if (!this.detail) return;
    this.box([0.155, 0.25, 0.155], [x, y, z], 'metal', iron);
    this.box([0.133, 0.07, 0.133], [x, y - 0.145, z], 'lamp', 0xffca81);
    if (this.near) this.box([0.17, 0.026, 0.17], [x, y - 0.187, z], 'metal', iron);
  }

  screen(x: number, back: number, front: number, top: number, base: number, color: number) {
    const length = front - back, z = front - length / 2;
    const n = this.near ? Math.round((top - base) / 0.134) : 1;
    const dy = (top - base) / n;
    for (let i = 0; i < n; i++)
      this.box([0.057, dy - (this.near ? 0.009 : 0), length], [x, base + (i + 0.5) * dy, z], 'wood', this.stain(color));
    if (!this.detail) return;
    const posts = Math.ceil(length / 1.58);
    for (let i = 0; i <= posts; i++)
      this.box([0.106, top + 0.02, 0.092], [x, top / 2 + 0.018, back + 0.05 + (length - 0.1) * i / posts], 'wood', mahogany);
    this.box([0.119, 0.06, length + 0.01], [x, top + 0.028, z], 'wood', mahogany);
  }

  loungers(cx: number, back: number) {
    for (const sign of [-1, 1]) {
      const x = cx + sign * 0.63;
      if (!this.detail) {
        this.face([[x - 0.4, 0.76, back + 1.96], [x + 0.4, 0.76, back + 1.96],
          [x + 0.4, 0.76, back + 0.7], [x - 0.4, 0.76, back + 0.7]], 'fabric', linen);
        this.face([[x - 0.4, 0.76, back + 0.7], [x + 0.4, 0.76, back + 0.7],
          [x + 0.4, 1.15, back], [x - 0.4, 1.15, back]], 'fabric', linen);
        continue;
      }
      this.box([0.83, 0.094, 1.98], [x, 0.612, back + 0.99], 'wood', teak);
      this.box([0.79, 0.116, 1.245], [x, 0.714, back + 1.344], 'fabric', linen);
      this.beam([x, 0.72, back + 0.72], [x, 1.114, back + 0.058], 0.784, 0.112, 'fabric', linen);
      if (!this.near) {
        for (const dz of [0.07, 1.91])
          this.box([0.77, 0.24, 0.076], [x, 0.46, back + dz], 'wood', teak);
        continue;
      }
      for (const s of [-1, 1]) {
        for (const dz of [0.07, 1.91]) this.box([0.075, 0.24, 0.076], [x + s * 0.37, 0.46, back + dz], 'wood', this.stain(teak));
        this.beam([x + s * 0.341, 0.63, back + 0.06], [x + s * 0.341, 0.99, back + 0.133], 0.036, 0.052, 'wood', mahogany);
      }
      this.beam([x, 0.675, back + 0.694], [x, 1.045, back + 0.023], 0.777, 0.042, 'wood', teak);
      for (const i of [-1, 0, 1]) {
        const towel = new THREE.CylinderGeometry(0.079, 0.079, i ? 0.095 : 0.34, 8);
        this.add(towel.rotateZ(Math.PI / 2).translate(x + i * 0.218, 0.847, back + 1.55), 'fabric', i ? linen : 0xe8af69);
      }
    }
    if (this.detail) this.box([0.35, 0.365, 0.46], [cx, 0.526, back + 1.16], 'wood', mahogany);
    if (this.near) for (let i = -2; i <= 2; i++)
      this.box([0.071, 0.043, 0.51], [cx + i * 0.08, 0.727, back + 1.16], 'wood', this.stain(teak));
  }

  entry(x: number, z: number, side = 0) {
    // Local positive depth points out of the wall.
    const door = (w: number, h: number, d: number, u: number, y: number, v: number, color: number) =>
      this.box([w, h, d], [x + (side ? side * v : -u), y, z + (side ? -side * u : -v)], 'wood', color, side ? Math.PI / 2 : 0);
    if (!this.detail) return;
    door(1.13, 2.29, 0.058, 0, 1.485, 0.019, mahogany);
    if (!this.near) return;
    for (let i = -3; i <= 3; i++) door(0.137, 2.13, 0.021, i * 0.142, 1.45, 0.055, this.stain(teak));
    for (const s of [-1, 1]) door(0.089, 2.334, 0.11, s * 0.548, 1.47, 0.04, mahogany);
    door(1.207, 0.101, 0.118, 0, 2.598, 0.04, mahogany);
    door(0.054, 0.33, 0.076, 0.374, 1.43, 0.099, iron);
    this.lamp(x + (side ? side * 0.068 : -0.868), z - (side ? side * 0.7 : 0.07));
  }

  // Pool outline in plan, with an optional projecting stair bay on the right.
  // The continuous blue apron returns over the coping to the recessed water.
  pool(x: number, width: number, back: number, front: number, bay = 0) {
    const left = x - width / 2, right = x + width / 2;
    const outline = (inset: number, y: number): V3[] => {
      const a = left + inset, b = right - inset, c = back + inset, f = front - inset;
      const p: V3[] = [[a, y, f], [b, y, f], [b, y, c - bay]];
      if (bay) p.push([b - 1.86 + inset * 2, y, c - bay], [b - 1.86 + inset * 2, y, c]);
      p.push([a, y, c]);
      return p;
    };
    const base = outline(0, 0.012), lip = outline(0, 0.64);
    const inner = outline(0.19, 0.64), water = outline(0.19, 0.569);
    const glaze = bay ? 0x428caa : 0x416faa;
    const mix = (a: V3, b: V3, t: number): V3 =>
      [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < base.length; i++) {
      const j = (i + 1) % base.length;
      const n = this.near ? Math.round(Math.hypot(base[j][0] - base[i][0], base[j][2] - base[i][2]) / (bay ? 0.15 : 0.096)) : 1;
      const rows = this.near ? (bay ? 4 : 6) : 1;
      for (let m = 0; m < n; m++) {
        const a = m / n, b = (m + 1) / n;
        const p = mix(base[i], base[j], a), q = mix(base[i], base[j], b);
        const r = mix(lip[i], lip[j], b), s = mix(lip[i], lip[j], a);
        for (let l = 0; l < rows; l++) {
          const low = l / rows, high = (l + 1) / rows;
          this.face([mix(p, s, low), mix(q, r, low), mix(q, r, high), mix(p, s, high)], 'stone', this.stain(glaze, 18));
        }
        this.face([s, r, mix(inner[i], inner[j], b), mix(inner[i], inner[j], a)], 'stone', this.stain(glaze + 0x1a1810, 13));
      }
      this.face([inner[i], inner[j], water[j], water[i]], 'stone', glaze);
    }
    // Split the concave plan into its swimming and shallow sections.
    const main = (p: V3[]) => [p[0], p[1], [p[1][0], p[1][1], p.at(-1)![2]] as V3, p.at(-1)!];
    this.face(main(base).reverse(), 'stone', glaze);
    this.face(main(water), 'poolWater', bay ? 0x2195a3 : 0x278fc1);
    if (bay) {
      this.face([base[4], base[3], base[2], main(base)[2]], 'stone', glaze);
      this.face([main(water)[2], water[2], water[3], water[4]], 'poolWater', 0x72c2cd);
    }
    if (this.detail) {
      const end = right - 0.191, start = bay ? water[4][0] : left + 0.191;
      for (let i = 0; i < 3; i++) {
        const z = back - bay + 0.194 + i * 0.288;
        this.face([[start, 0.572, z + 0.268], [end, 0.572, z + 0.268],
          [end, 0.572, z], [start, 0.572, z]], 'poolWater', [0x92d2da, 0x70bfcd, 0x51adca][i]);
      }
    }
  }

  settee(x: number, z: number) {
    if (!this.detail) {
      this.face([[x - 0.837, 0.789, z + 0.38], [x + 0.837, 0.789, z + 0.38],
        [x + 0.837, 1.24, z - 0.305], [x - 0.837, 1.24, z - 0.305]], 'fabric', linen);
      return;
    }
    this.box([1.66, 0.214, 0.72], [x, 0.549, z], 'wood', teak);
    this.box([1.55, 0.146, 0.67], [x, 0.721, z + 0.045], 'fabric', linen);
    for (const s of [-1, 1]) {
      this.beam([x + s * 0.39, 0.769, z - 0.167], [x + s * 0.39, 1.254, z - 0.304], 0.76, 0.184, 'fabric', 0xe2d5bc);
      this.box([0.091, 0.598, 0.678], [x + s * 0.83, 0.641, z], 'wood', teak);
      if (this.near) {
        this.box([0.36, 0.34, 0.152], [x + s * 0.544, 0.96, z - 0.018], 'fabric', 0x427e81, -s * 0.36);
        this.box([0.115, 0.046, 0.74], [x + s * 0.83, 0.953, z], 'wood', 0xb27949);
      }
    }
    this.cylinder(0.132, 0.091, 0.368, [x, 0.342, z + 1.004], 'wood', mahogany);
    this.cylinder(0.394, 0.394, 0.064, [x, 0.706, z + 1.004], 'wood', teak, this.near ? 16 : 8);
  }

  // The walled garden is open to the sky. Leave its sand floor to the terrain.
  court(x: number, width: number, back: number, end: number) {
    const depth = end - back;
    if (!this.detail) {
      // Three capped walls without hidden undersides or end faces.
      const left = x - width / 2, right = x + width / 2;
      const corners: V3[] = [[left, 0, end], [left, 0, back], [right, 0, back], [right, 0, end]];
      const inner: V3[] = [[left + 0.15, 0, end], [left + 0.15, 0, back + 0.16],
        [right - 0.15, 0, back + 0.16], [right - 0.15, 0, end]];
      const high = ([a, , b]: V3): V3 => [a, 2.41, b];
      for (let i = 0; i < 3; i++) {
        const a = corners[i], b = corners[i + 1], c = inner[i + 1], d = inner[i];
        this.face([b, a, high(a), high(b)], 'plaster', i === 1 ? 0xd0ae88 : cream);
        this.face([d, c, high(c), high(d)], 'plaster', cream);
        this.face([high(b), high(a), high(d), high(c)], 'stone', cream);
      }
      this.face([[x - 1.2, 0.56, back + 1.33], [x + 1.2, 0.56, back + 1.33],
        [x + 1.2, 0.56, back + 0.21], [x - 1.2, 0.56, back + 0.21]], 'stone', linen);
      return;
    }
    this.box([width, 2.39, 0.158], [x, 1.195, back + 0.089], 'stone', 0xd0ae88);
    for (const s of [-1, 1])
      this.box([0.145, 2.365, depth - 0.137], [x + s * (width / 2 - 0.084), 1.19, (back + end + 0.17) / 2], 'plaster', cream);
    this.box([width + 0.012, 0.064, 0.19], [x, 2.41, back + 0.095], 'plaster', cream);
    const z = back + 0.767;
    this.box([2.42, 0.554, 1.12], [x, 0.277, z], 'stone', 0xf5efe2);
    this.face([[x - 1, 0.558, z + 0.4], [x + 1, 0.558, z + 0.4],
      [x + 1, 0.558, z - 0.4], [x - 1, 0.558, z - 0.4]], 'stone', 0xabc4c4);
    const pitch = (depth - 1.38) / 4;
    for (let i = 0; i < 4; i++)
      this.box([0.78, 0.102, pitch * 0.74], [x, 0.051, back + 1.38 + pitch * (i + 0.5)], 'stone', 0xbdb1a1);
    if (!this.near) return;
    for (const s of [-1, 1]) {
      this.box([2.44, 0.076, 0.17], [x, 0.586, z + s * 0.483], 'plaster', 0xfaf5ed);
      this.box([0.215, 0.072, 0.8], [x + s * 1.11, 0.585, z], 'plaster', 0xfaf5ed);
      this.box([0.5, 0.206, 0.065], [x + s * 1.06, 1.22 + s * 0.27, back + 0.18], 'stone', 0x54443c);
    }
    this.cylinder(0.025, 0.025, 0.215, [x, 0.62, z - 0.468], 'metal', 0xb6b6a9);
    this.box([0.045, 0.038, 0.29], [x, 0.818, z - 0.345], 'metal', 0xbab9ad);
    for (let i = 0; i < 12; i++) {
      const count = i % 2 ? 5 : 4;
      for (let j = 0; j < count; j++) {
        const u = x + (width - 0.34) * (j / count - 0.5);
        const v = u + (width - 0.34) / count - 0.008, y = i * 0.194 + 0.01;
        this.face([[u, y, back + 0.171], [v, y, back + 0.171], [v, y + 0.187, back + 0.171],
          [u, y + 0.187, back + 0.171]], 'stone', this.stain(0xcaa783, 19));
      }
    }
    for (const s of [-1, 1])
      this.box([0.169, 0.055, depth - 0.192], [x + s * (width / 2 - 0.084), 2.393, back + depth / 2 + 0.1], 'plaster', cream);
    this.lamp(x - width / 2 + 0.221, end - 0.794, 2.06);
    // Dressed stone on the path side with a rendered plinth and coping.
    for (let row = 0; row < 7; row++) {
      const n = row % 2 ? 6 : 5;
      for (let j = 0; j < n; j++) {
        const a = x + (width - 0.21) * (j / n - 0.5);
        const b = a + (width - 0.21) / n - 0.012, y = 0.193 + row * 0.298;
        this.face([[b, y, back], [a, y, back], [a, y + 0.282, back], [b, y + 0.282, back]], 'stone', this.stain(0xd6b796, 11));
      }
    }
  }

  cladding(x: number, hand: number, back: number, front: number) {
    const a = x + hand * 0.033;
    const wall: V3[] = [[a, 0.29, front], [a, 0.29, back], [a, 2.97, back], [a, 2.97, front]];
    this.face(hand > 0 ? wall : wall.reverse(), 'wood', 0x92593b);
  }

  villaRoom(x: number, width: number, halfDepth: number, hand: number, cuts?: Cuts) {
    const back = 3.31 - halfDepth, front = halfDepth - 3.1;
    const outside = x + hand * width / 2;
    this.room(x, width, back, front, width - 1.45, false, -hand * 0.31, hand);
    this.court(x, width, -halfDepth, back);
    if (cuts) cuts.trim = this.corners;
    this.screen(outside - hand * 0.07, front + 0.02, halfDepth - 0.46, 2.02, 0.56, mahogany);
    this.post(outside - hand * 0.116, halfDepth - 0.355);
    this.lamp(outside - hand * 0.55, front + 0.105);
    this.loungers(x - hand * 0.49, front + 0.366);
    if (!this.near) {
      this.cladding(outside, hand, back + 4, front);
      return;
    }
    // Timber skirting, vertical corner trim and a high louvred bathroom light.
    const side = outside + hand * 0.025;
    const jambs = cuts ? [-0.86, 0.55] : [back + 2.151, back + 3.769];
    for (const [a, b] of [[back + 0.01, jambs[0]], [jambs[1], front - 0.01]])
      this.box([0.067, 0.28, b - a], [side, 0.151, (a + b) / 2], 'stone', 0x998677);
    for (const z of [back + 0.068, front - 0.104, cuts ? -0.9 : back + 2.02, cuts ? 0.59 : back + 3.94])
      this.box([0.081, 2.735, 0.112], [side, 1.651, z], 'wood', mahogany);
    this.box([0.048, 0.68, 1.34], [side, 2.151, back + 1.01], 'glass', lagoon);
    for (let i = 0; i < 8; i++)
      this.box([0.06, 0.054, 1.38], [side + hand * 0.033, 1.85 + i * 0.086, back + 1.01], 'wood', this.stain(mahogany));
    // Overlapping weatherboards. Only the exposed slope and the lip are visible.
    const start = cuts ? 0.6 : back + 4, a = hand > 0 ? front - 0.12 : start, b = hand > 0 ? start : front - 0.12;
    for (let i = 0; i < 18; i++) {
      const y = 0.29 + i * 0.15, top = side + hand * 0.009, edge = side + hand * 0.031;
      this.face([[edge, y, a], [edge, y, b], [top, y + 0.15, b], [top, y + 0.15, a]], 'wood', this.stain(0x915739));
      this.face([[top, y, a], [top, y, b], [edge, y, b], [edge, y, a]], 'wood', mahogany);
    }
  }
}

// The furnished version keeps this exterior around its own walls and courtyard.
interface Cuts { room: number; trim: number }
export function single(k: BeachKit, cuts?: Cuts) {
  k.roof(6.04, -5.24, 7.92, meta.height, true, !!cuts);
  k.deck(0, 5.56, cuts ? 4.74 : 4.71, 7.65);
  k.box([4.94, 0.167, 0.37], [0, 0.0915, 7.815], 'wood', teak);
  if (cuts) cuts.room = k.corners;
  k.villaRoom(0, 5.42, 8, -1, cuts);
  k.screen(2.627, 4.94, 7.49, 2.934, 0.345, 0xa7683b);
  k.post(2.636, 7.58);
  k.lamp(2.53, 6.66);
  if (!k.near) k.cladding(2.71, 1, -4.66, 4.81);
  if (k.near) {
    for (let i = 0; i < 19; i++)
      k.box([0.069, 0.134, 9.46], [2.722, 0.393 + i * 0.141, 0.08], 'wood', k.stain(0x925a3b));
    // Stiles and a shuttered bathroom window break up the blind side wall.
    for (const z of [-4.58, -2.28, 0.08, 2.44, 4.74])
      k.box([cuts ? 0.094 : 0.088, 2.802, 0.096], [2.731, 1.648, z], 'wood', mahogany);
    k.box([0.085, 0.286, 9.42], [2.712, 0.153, 0.08], 'stone', 0x998677);
    k.box([0.024, 1.09, 1.781], [2.759, 1.87, -3.43], 'glass', lagoon);
    for (const s of [-1, 1]) {
      k.box([0.073, 0.092, 1.941], [2.76, 1.87 + s * 0.572, -3.43], 'wood', mahogany);
      k.box([0.072, 1.121, 0.077], [2.756, 1.87, -3.43 + s * 0.918], 'wood', mahogany);
    }
    for (let i = 0; i < 11; i++)
      k.box([0.035, 0.073, 1.794], [2.78, 1.401 + i * 0.094, -3.43], 'wood', k.stain(0x67402e));
    k.box([5.49, 0.085, 0.094], [0, 2.878, 7.6], 'wood', mahogany);
  }
}

export function build(detail: Detail, plan: (k: BeachKit) => void = single): THREE.BufferGeometry {
  const k = new BeachKit(detail);
  plan(k);
  return k.merge();
}
