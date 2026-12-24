import * as T from 'three/webgpu';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, hash, mix, vec3 } from 'three/tsl';
import { Kit, MAT, type V3 } from '../../assets/kit';
import type { RodEffect } from './items';

type Level = RodEffect['level'];
// Millimetres, crank axle at the origin. The rod points along -Z, guides underneath.
export const seat = { height: 83, hand: 65, radius: 15.5 };
export const crank = { reach: 49, knob: -93, radius: 10, rest: 2.28 };
const finishes = [
  { carbon: 0x30353b, thread: 0x515763, grip: 0x414347, body: 0x414954, rim: 0x969ba1, trim: 0x717880 },
  { carbon: 0x243535, thread: 0x185b51, grip: 0xd4b381, body: 0x304947, rim: 0xb7bdb9, trim: 0x619287 },
  { carbon: 0x202127, thread: 0x692f32, grip: 0x27272b, body: 0x353a40, rim: 0x81878e, trim: 0xb49360 },
];
const rubber = 0x222529, graphite = 0x282d33, line = 0xb7c4bd, half = Math.PI / 2;
// A little pore contrast on cork, matte EVA and the fine ridges of wound line.
// Stock coordinates stay in millimetres in both the thumbnail and the held model.
export function reelMaterial() {
  const material = new T.MeshStandardNodeMaterial();
  const p = attribute('stock', 'vec3'), mat = attribute('mat', 'float');
  const grip = mat.equal(MAT.wood), spool = mat.equal(MAT.weave);
  const cell = p.mul(vec3(.31, .31, 1.6)).floor();
  const grain = hash(cell.x.mul(7).add(cell.y.mul(31)).add(cell.z.mul(193)).add(50000));
  const pores = grain.mul(.12).add(.94).sub(grain.pow(16).mul(.36));
  const wound = p.z.mul(5).add(p.x.mul(.14)).sin().mul(.085).add(.94);
  material.colorNode = attribute('tint', 'vec3').mul(grip.select(pores, spool.select(wound, 1)));
  material.roughnessNode = mix(.37, .76, grip.select(1, 0));
  return material;
}

const roller: V3 = [-29, 0, -73];

// Turned parts. Separate end rings give sharp boundaries even at a change of finish.
class Parts extends Kit {
  profile(axis: 'x' | 'z', y: number, sides: number, start: number, radius: number,
          ...steps: [end: number, radius: number, color: number][]) {
    for (const [end, r, color] of steps) {
      const g = new T.CylinderGeometry(r, radius, end - start, sides, 1, true);
      const mid = (start + end) / 2;
      if (axis === 'x') g.rotateZ(-half).translate(mid, y, 0);
      else g.rotateX(half).translate(0, y, mid);
      this.add(g, color === line ? 'weave' : finishes.some(f => f.grip === color) ? 'wood' : 'metal', color);
      start = end; radius = r;
    }
  }
  wire(a: V3, b: V3, radius: number, color: number, sides = 4) {
    const p = new T.Vector3(...a), q = new T.Vector3(...b), d = q.clone().sub(p);
    const tube = new T.CylinderGeometry(radius, radius, d.length(), sides, 1, true);
    tube.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()));
    this.add(tube.translate(...p.lerp(q, .5).toArray()), 'metal', color);
  }
}

export function reel(level: Level, angle = crank.rest) {
  const k = new Parts(), { grip, body, rim, trim } = finishes[level], h = seat.height;
  const { reach, knob, radius } = crank;
  // Dogleg crank, bearing, and a 26 mm mushroom knob.
  k.profile('x', 0, 8, -48, 0, [-47, 7, rim], [-40, 8, body], [-26, 6, rim]);
  k.beam([-43, 0, 0], [-48, 26, 0], 6, 9, 'metal', body);
  k.beam([-48, 25, 0], [-65, reach, 0], 6, 8, 'metal', body);
  k.profile('x', reach, 8, knob - 13, 0, [knob - 12, 7, trim], [knob - 9, radius, rubber],
    [knob + 7, radius - 1, rubber], [knob + 13, 5, body], [-62, 4, rim], [-61, 0, body]);
  const moving = k.corners;

  // Rotor with two swept arms, line roller and sprung bail wire.
  k.profile('z', 0, 12, -49, 21, [-47, 25, rim], [-36, 24, body], [-27, 15, graphite]);
  for (const s of [-1, 1]) {
    k.beam([s*20, 0, -40], [s*32, 0, -64], 6, 12, 'metal', body);
    k.wire([s*32, 0, -64], [s*30, 0, -74], 4.8, rim, 6);
  }
  k.wire([-33, 0, -73], [-24, 0, -73], 4, trim, 8);
  let last: V3 = roller;
  for (let i = 1; i <= 10; i++) {
    const a = Math.PI * i / 10;
    const next: V3 = [-29*Math.cos(a), -29*Math.sin(a), -73-31*Math.sin(a)];
    k.wire(last, next, 1.2, rim);
    last = next;
  }
  k.wire([-18, 0, -69], roller, .55, line, 3);
  const rotor = k.corners;

  // Fixed spool, drag cap and line pack, behind two narrow lips.
  k.profile('z', 0, 14, -96, 0, [-95, 9, graphite], [-89, 13, body], [-87, 22, rim],
    [-84, 23, trim], [-83, 19, graphite], [-62, 19, line], [-61, 23, rim],
    [-58, 23, trim], [-49, 22, body]);
  // Gear case, side plate, stem and foot.
  k.profile('z', 0, 10, -31, 15, [-16, 21, body], [7, 22, body], [28, 15, body],
    [32, 12, rim], [36, 8, graphite], [37, 0, graphite]);
  k.profile('x', 0, 12, -32, 6, [-28, 10, graphite], [-25, 11, trim], [-21, 21, body],
    [-17, 22, rim], [15, 22, body], [20, 18, body], [22, 0, graphite]);
  k.beam([0, 12, 7], [0, 40, 20], 12, 16, 'metal', body);
  k.beam([0, 39, 20], [0, 72, 10], 9, 14, 'metal', body);
  k.box([14, 6, 58], [0, h-14, 7], 'metal', graphite);

  // Foregrip, locking nut, reel seat, rear grip and butt cap.
  const bands: [number, number, number][] = [];
  if (level === 2) bands.push([171, 15.88, grip], [172, 16, trim]);
  if (level) bands.push([176, 16.35, grip], [179, 16.62, body]);
  k.profile('z', h, 14, -85, 6, [-83, 11, rim], [-79, 13, graphite], [-44, 14, grip],
    [-41, 15, trim], [-28, 15, body], [-25, 13, rim], [24, 13, graphite],
    [29, 15.5, body], [34, 15.5, trim], [167, 15.5, grip], ...bands, [183, 17, grip],
    [185, 17, trim], [195, 16, rubber], [198, 12, graphite], [199, 0, body]);
  if (level) {
    for (const z of [-37, -32]) k.profile('z', h, 14, z, 15.4, [z+1.5, 15.4, rim]);
  }
  const geometry = k.merge();
  const turn = new T.Matrix4().makeRotationX(angle), v = new T.Vector3();
  for (const a of [geometry.attributes.position, geometry.attributes.normal]) {
    for (let i = 0; i < moving; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(turn);
      a.setXYZ(i, v.x, v.y, v.z);
    }
  }
  geometry.setAttribute('stock', geometry.attributes.position.clone());
  return { geometry, moving, rotor };
}

// Distance ahead of the reel, standoff, ring radius. Close spacing near the tip.
const guides = [[475, 37, 13], [840, 24, 9], [1160, 16, 6], [1440, 12, 4.5],
  [1680, 9, 3.8], [1880, 8, 3.5], [2050, 6, 3]];
const end = guides.at(-1)![0], root = 80;
function blank(level: Level) {
  const k = new Parts(), { carbon, thread, rim } = finishes[level], h = seat.height;
  const radius = (s: number) => 1 + 5 * (end - s) / (end - root);
  let start = root, last = roller;
  for (const [s, drop, r] of guides) {
    const foot = s - 14;
    const section = (a: number, b: number, color: number) =>
      k.profile('z', h, 6, -b, radius(b), [-a, radius(a), color]);
    // More samples near the hand where perspective magnifies the bend.
    const n = Math.ceil((foot-start) / (s < 1000 ? 50 : 100));
    const step = (foot-start) / n;
    for (let i = 0; i < n; i++) section(start+i*step, start+(i+1)*step, carbon);
    section(foot, s, thread);
    start = s;
    const center: V3 = [0, h-drop, -s];
    k.add(new T.TorusGeometry(r, r > 6 ? 1.25 : .85, 3, r > 6 ? 12 : 8).translate(...center), 'metal', graphite);
    for (const sign of [-1, 1])
      k.wire([0, h-radius(s)+.5, -s+9], [sign*r*.85, h-drop+r*.5, -s], .9, rim, 3);
    k.wire(last, center, .48, line, 3);
    last = center;
  }
  return k.merge();
}

export function rodModel(level: Level) {
  const shaft = blank(level);
  shaft.setAttribute('stock', shaft.attributes.position.clone());
  return mergeGeometries([shaft, reel(level, 0).geometry])
    .rotateX(half).rotateY(half).translate(-seat.height, 199, 0).scale(.001, .001, .001);
}

/** Deform in reel coordinates. Only compute one tangent per cross section.
 * Each eye and its two feet pivot together. The spans of line stay straight. */
export class Blank {
  readonly geometry: T.BufferGeometry;
  private rest: T.BufferGeometry;
  private stations = new Map<number, number[]>();
  private rotation = new T.Quaternion();
  private point = new T.Vector3();
  private tangent = new T.Vector3();
  private forward = new T.Vector3(0, 0, -1);
  private lastTip = new T.Vector3();
  private lastSpin = NaN;
  readonly eye = new T.Vector3();

  constructor(level: Level) {
    this.rest = mergeVertices(blank(level));
    this.geometry = this.rest.clone();
    const pos = this.rest.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = -pos.getZ(i);
      // Vertices at the roller belong to the rotating pickup.
      const s = z < root - 2 ? 0 : guides.find(([d]) => Math.abs(d-z) < 11)?.[0] ?? Math.round(z * 2) / 2;
      if (!this.stations.has(s)) this.stations.set(s, []);
      this.stations.get(s)!.push(i);
    }
  }

  bend(tip: T.Vector3, spin: number) {
    if (spin === this.lastSpin && this.lastTip.distanceToSquared(tip) < 1e-6) return;
    this.lastTip.copy(tip); this.lastSpin = spin;
    const { position, normal } = this.geometry.attributes, rest = this.rest.attributes;
    const { point, rotation, tangent, forward } = this;
    const dx = tip.x, dy = tip.y - seat.height, dz = tip.z + end;
    for (const [s, vertices] of this.stations) {
      const t = (s - root) / (end - root);
      if (s === 0) rotation.setFromAxisAngle(forward, -spin);
      else {
        tangent.set(2*t*dx, 2*t*dy, root-end + 3*t*t*dz).normalize();
        rotation.setFromUnitVectors(forward, tangent);
      }
      const x = s ? t*t*dx : 0, y = s ? seat.height + t*t*dy : 0, z = s ? -s+t*t*t*dz : 0;
      for (const i of vertices) {
        point.fromBufferAttribute(rest.position, i);
        if (s) { point.y -= seat.height; point.z += s; }
        point.applyQuaternion(rotation);
        position.setXYZ(i, point.x+x, point.y+y, point.z+z);
        point.fromBufferAttribute(rest.normal, i).applyQuaternion(rotation);
        normal.setXYZ(i, point.x, point.y, point.z);
      }
      if (s === end) this.eye.set(0, -guides.at(-1)![1], 0).applyQuaternion(rotation).add(tip);
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}
