import * as THREE from 'three/webgpu';
import type { Detail } from '../../../assets/kit';
import { sculptPart, type Person } from '../../shared/person';

const { sin, cos, PI, abs, sign } = Math;

/** How a vertex is coloured: shares of the figure's skin and hair, of the garment colour `code`, and a fixed colour. */
export interface Ink { a: number; b: number; c: number; code: number; k: [number, number, number] }
export const SKIN: Ink = { a: 1, b: 0, c: 0, code: 0, k: [0, 0, 0] };
export const HAIR: Ink = { a: 0, b: 1, c: 0, code: 0, k: [0, 0, 0] };
export const cloth = (code: number): Ink => ({ a: 0, b: 0, c: 1, code, k: [0, 0, 0] });
export const fixed = (hex: number, light = 1): Ink => { const c = new THREE.Color(hex); return { a: 0, b: 0, c: 0, code: 0, k: [c.r * light, c.g * light, c.b * light] }; };

export interface Pt {
  x: number; y: number; z: number; shade?: number; ink?: Ink;
  /** How far along the garment the point lies; it is cloth where this is below the figure's limit, skin beyond. -1 = always cloth. */
  cut?: number;
  /** Local offset in mm and shade change, or the seated pelvis weight on a skirt. */
  lid?: [number, number];
  tailor?: [number, number, number, number];
  /** Two bones and the weight of the first. */
  w?: [number, number, number];
}
/** Height, half width, half depth, centre z, shade, centre x. */
export type Ring = { y: number; w: number; d: number; z?: number; shade?: number; x?: number; cut?: number; bones?: [number, number, number]; ink?: Ink };

/** Collects smooth patches in millimetres. Every patch shares normals inside itself. */
export class Sculpt {
  pos: number[] = []; tint: number[] = []; paint: number[] = []; skin: number[] = []; cut: number[] = []; index: number[] = [];
  panelNormals = new Map<number, [number, number, number, number]>();
  cheeks: [number, number, number] | null = null;
  tailor: number[] = [];
  part = 0; ink: Ink = SKIN; bones: [number, number, number] = [0, 0, 1];
  /** While set, points pushed at the same place share one normal: for the doubled rings where a sleeve or a trouser leg can end. */
  twins = false; private twin: number[] = [];

  get count() { return this.pos.length / 3; }

  push(p: Pt, lid: [number, number] = p.lid ?? [0, 0]) {
    const k = p.ink ?? this.ink, s = p.shade ?? 1, w = p.w ?? this.bones;
    if (this.twins) this.twin.push(this.count);
    const [dx, dy, dz, v] = p.tailor ?? [0, 0, 0, 0];
    this.tailor.push(dx * 0.001, dy * 0.001, dz * 0.001, v);
    this.pos.push(p.x, p.y, p.z); this.tint.push(k.k[0] * s, k.k[1] * s, k.k[2] * s); this.paint.push(k.a * s, k.b * s, k.c * s, k.code);
    this.skin.push(w[0], w[1], w[2], this.part); this.cut.push(p.cut ?? -1, lid[0], lid[1]);
  }

  /** A sheet of (n + 1) x (rows + 1) points; `wrap` joins the last column to the first. It is turned to face away from its middle. */
  grid(n: number, rows: number, sample: (i: number, j: number) => Pt, wrap = false, orient = true) {
    const first = this.count, stride = wrap ? n : n + 1, start = this.index.length;
    for (let j = 0; j <= rows; j++) for (let i = 0; i < stride; i++) {
      this.push(sample(i, j));
      if (j && i < n) {
        const a = first + (j - 1) * stride + i, b = i + 1 === stride ? a - i : a + 1;
        this.index.push(a, b, a + stride, b, b + stride, a + stride);
      }
    }
    if (!orient) return;
    const p = this.pos, c = [0, 0, 0], m = this.count - first;
    for (let i = first * 3; i < p.length; i++) c[i % 3] += p[i] / m;
    let out = 0;
    for (let t = start; t < this.index.length; t += 3) {
      const [a, b, d] = [this.index[t] * 3, this.index[t + 1] * 3, this.index[t + 2] * 3];
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[a], vy = p[d + 1] - p[a + 1], vz = p[d + 2] - p[a + 2];
      out += (uy * vz - uz * vy) * (p[a] - c[0]) + (uz * vx - ux * vz) * (p[a + 1] - c[1]) + (ux * vy - uy * vx) * (p[a + 2] - c[2]);
    }
    if (out < 0) for (let t = start; t < this.index.length; t += 3) { const s = this.index[t + 1]; this.index[t + 1] = this.index[t + 2]; this.index[t + 2] = s; }
  }

  /** Stacked sections, each a rounded ellipse; `square` below 1 flattens front and back. */
  loft(n: number, rings: Ring[], x = 0, square = 1, shape?: (p: Pt, ring: Ring, angle: number) => void) {
    this.grid(n, rings.length - 1, (i, j) => {
      const r = rings[j], a = (i * 2 * PI) / n, c = cos(a);
      const p: Pt = { x: x + (r.x ?? 0) + r.w * sin(a), y: r.y, z: (r.z ?? 0) + r.d * sign(c) * abs(c) ** square, shade: r.shade, cut: r.cut, w: r.bones, ink: r.ink };
      shape?.(p, r, a);
      return p;
    }, true);
  }

  /** Round sections along a line: x, y, z, radius and shade of each point. */
  tube(n: number, path: [number, number, number, number, number?][], across = new THREE.Vector3(1, 0, 0), flat = 1) {
    const pts = path.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const frames = pts.map((p, j) => {
      const dir = pts[Math.min(pts.length - 1, j + 1)].clone().sub(pts[Math.max(j - 1, 0)]).normalize();
      const u = across.clone().projectOnPlane(dir).normalize(), v = u.clone().cross(dir);
      return { p, u: u.multiplyScalar(path[j][3] * flat), v: v.multiplyScalar(path[j][3]) };
    });
    this.grid(n, path.length - 1, (i, j) => {
      const { p, u, v } = frames[j], a = (i * 2 * PI) / n;
      return { x: p.x + u.x * sin(a) + v.x * cos(a), y: p.y + u.y * sin(a) + v.y * cos(a), z: p.z + u.z * sin(a) + v.z * cos(a), shade: path[j][4] };
    }, true);
  }

  /** A box between two corners. */
  box(a: [number, number, number], b: [number, number, number], shade = 1) {
    const ring = (y: number, s: number): Ring => ({ y, w: (abs(b[0] - a[0]) / 2) * s, d: (abs(b[2] - a[2]) / 2) * s, z: (a[2] + b[2]) / 2, shade });
    const corners = (p: Pt, _: Ring, angle: number) => { const k = 1 / Math.max(abs(sin(angle)), abs(cos(angle))); p.x = (a[0] + b[0]) / 2 + (p.x - (a[0] + b[0]) / 2) * k; p.z = (a[2] + b[2]) / 2 + (p.z - (a[2] + b[2]) / 2) * k; };
    const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    this.grid(4, 3, (i, j) => { const r = [ring(y0, 0.001), ring(y0, 1), ring(y1, 1), ring(y1, 0.001)][j], t = ((i + 0.5) * PI) / 2, p: Pt = { x: (a[0] + b[0]) / 2 + r.w * sin(t), y: r.y, z: r.z! + r.d * cos(t), shade }; corners(p, r, t); return p; }, true);
  }

  /** A sculpted part of shared/person.ts. Its colours are split into shares of skin, hair and cap by building it with different ones. */
  graft(kind: 'face' | 'crown' | 'hand', detail: Detail, o: { side?: number; cap?: boolean; female?: boolean; place: (x: number, y: number, z: number) => [number, number, number]; bones: (iris: number) => [number, number, number]; hat?: number }) {
    const make = (skin: number, hair: number, cap: number) => sculptPart({ skin, hair, build: 1, cap: o.cap ? cap : null, pose: 'standing', outfit: { shirt: 0, trim: 0, trousers: 0, sandals: 0 } } satisfies Person, detail, kind, o.side ?? 1);
    const base = make(0, 0, 0), bySkin = make(0xffffff, 0, 0).rgb, byHair = make(0, 0xffffff, 0).rgb, byCap = o.cap ? make(0, 0, 0xffffff).rgb : base.rgb, first = this.count;
    for (let i = 0; i < base.xyz.length / 3; i++) {
      const k: [number, number, number] = [base.rgb[i * 3], base.rgb[i * 3 + 1], base.rgb[i * 3 + 2]], share = (v: number[]) => (v[i * 3] - k[0] + v[i * 3 + 1] - k[1] + v[i * 3 + 2] - k[2]) / 3;
      let a = share(bySkin), b = share(byHair); const c = share(byCap);
      let [x, y, z] = [base.xyz[i * 3], base.xyz[i * 3 + 1], base.xyz[i * 3 + 2]];
      if (o.female && kind === 'face') {
        // no stubble, a narrower jaw and a shorter chin, a little more colour on the lips
        if (a > 0.05 && b > 0) { a += b; b = 0; }
        if (b === 0 && a > 0.25 && a < 0.6 && k[0] > 0.04) { k[0] *= 1.35; k[1] *= 1.1; k[2] *= 1.1; }
        const t = THREE.MathUtils.smoothstep(-y, 25, 100); x *= 1 - 0.085 * t; if (y < -80) y = -80 + (y + 80) * 0.88;
        z -= 2.5 * THREE.MathUtils.smoothstep(y, 5, 22) * THREE.MathUtils.smoothstep(z, 70, 90); // a flatter brow
      }
      const [px, py, pz] = o.place(x, y, z), far = o.place(x, y + base.close[i * 2], z + base.close[i * 2 + 1]);
      this.push({ x: px, y: py, z: pz, ink: { a, b, c, code: o.hat ?? 0, k }, w: o.bones(base.iris[i]) }, [far[1] - py, far[2] - pz]);
    }
    for (const i of base.index) this.index.push(first + i);
  }

  /** Metres, smooth normals. */
  finish() {
    const g = new THREE.BufferGeometry(), n = this.count, pos = new Float32Array(n * 3), cut = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) pos[i] = this.pos[i] * 0.001;
    for (let i = 0; i < n; i++) { cut[i * 3] = this.cut[i * 3]; cut[i * 3 + 1] = this.cut[i * 3 + 1] * 0.001; cut[i * 3 + 2] = this.cut[i * 3 + 2] * 0.001; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('tailor', new THREE.BufferAttribute(new Float32Array(this.tailor), 4));
    g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(this.tint), 3));
    g.setAttribute('paint', new THREE.BufferAttribute(new Float32Array(this.paint), 4));
    g.setAttribute('skin', new THREE.BufferAttribute(new Float32Array(this.skin), 4));
    g.setAttribute('cut', new THREE.BufferAttribute(cut, 3));
    g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.index), 1) : new THREE.BufferAttribute(new Uint16Array(this.index), 1));
    g.computeVertexNormals();
    const normal = g.getAttribute('normal'), at = new Map<string, number[]>();
    for (const i of this.twin) { const k = `${this.pos[i * 3].toFixed(2)},${this.pos[i * 3 + 1].toFixed(2)},${this.pos[i * 3 + 2].toFixed(2)}`, list = at.get(k); if (list) list.push(i); else at.set(k, [i]); }
    const sum = new THREE.Vector3(), one = new THREE.Vector3();
    for (const list of at.values()) if (list.length > 1) { sum.set(0, 0, 0); for (const i of list) sum.add(one.fromBufferAttribute(normal, i)); sum.normalize(); for (const i of list) normal.setXYZ(i, sum.x, sum.y, sum.z); }
    for (const [i, [x, y, z, w]] of this.panelNormals) {
      one.fromBufferAttribute(normal, i).lerp(sum.set(x, y, z), w).normalize();
      normal.setXYZ(i, one.x, one.y, one.z);
    }
    // Soften the light across the cheeks and jaw without blurring the lip
    // margins or nose. Only visits the skull itself, once at build time.
    if (this.cheeks) {
      const [first, n, rows] = this.cheeks, source = normal.clone();
      for (let j = 1;j<rows - 1;j++) for (let i = 0;i<n;i++) {
        const id = first + j * n + i, strength = abs(this.pos[3 * id])>18 ? 0.62 : 0.18;
        sum.set(0, 0, 0);
        for (const step of [-n, n, i === 0 ? n - 1 : -1, i === n - 1 ? 1 - n: 1]) sum.add(one.fromBufferAttribute(source, id + step));
        one.fromBufferAttribute(source, id).lerp(sum.normalize(), strength).normalize();
        normal.setXYZ(id, one.x, one.y, one.z);
      }
    }
    return g;
  }
}
