import * as T from 'three/webgpu';
import { attribute, cameraPosition, float, normalGeometry, positionGeometry, varying, vec3 } from 'three/tsl';
import { day } from '../../world/daylight';
import { swellN } from '../../world/water/swellNodes';
import { seaStrength, seaTime } from '../../world/water/surf';
import { BEAM, Course, RISE, RUN, type Point } from './circuit';
import { wrap } from './hull';
import { Shell } from './model';

const navy = 0x092344, ice = 0xf6ffff, orange = 0xff540a, gold = 0xffc211, aqua = 0x00eedb, blue = 0x0563ba;
const { sin, cos, PI } = Math;
type Mark = Point & { scale?: number };

function buoy(col: number, detail: 0 | 1 | 2) {
  const m = new Shell(detail), n = [5, 8, 12][detail];
  m.rod(col, [0, -.6, 0], [0, 1.7, 0], .89, .47, n);
  m.rod(ice, [0, .81, 0], [0, 1.09, 0], .65, .6, n);
  if (detail) {
    m.rod(navy, [0, -.06, 0], [0, .23, 0], .91, .86, n);
    m.rod(navy, [0, 1.68, 0], [0, 1.91, 0], .48, .33, n);
    m.rod(col, [0, 1.9, 0], [0, 2.17, 0], .24, .19, n);
  }
  if (detail === 2) m.add(new T.TorusGeometry(.81, .053, 4, 14).rotateX(PI / 2).translate(0, .38, 0), ice);
  return m;
}

function flag(m: Shell, x: number, y: number, z: number, col: number) {
  m.rod(navy, [x, y, z], [x, y + 4, z], .06);
  for (let j = 0; j < 5; j++) {
    m.box(j === 1 ? ice : col, [x + .24 + j * .45, y + 3.3 - j * .042, z + .14 * sin(j)], [.49, 1.22 - .09 * j, .058], 0, [0, -.28 * cos(j), -.08]);
  }
}

function arch(finish: boolean) {
  const m = new Shell(0), col = finish ? orange : blue;
  for (const s of [-1, 1]) {
    const x = 19 * s;
    m.rod(col, [x, -1.6, 0], [x, 5.3, 0], 1.08, .88, 12);
    m.rod(navy, [x, -.5, 0], [x, .72, 0], 1.58, 1.32, 12);
    for (let j = 0; j < 3; j++) m.rod(ice, [x, 1 + .6 * j, 0], [x, 1.26 + .6 * j, 0], 1.03, 1.03, 12);
    m.tube(col, [[x, 5.24, 0], [x - s * .18, 6.47, 0], [x - s * .89, 7.1, 0], [x - s * 2, 7.2, 0]], .9, 8);
    flag(m, x, 6.8, 0, finish ? gold : aqua);
  }
  m.rod(navy, [-17.2, 7.2, 0], [17.2, 7.2, 0], .96, .96, 12);
  m.box(col, [0, 8.16, 0], [34.2, .29, .8]);
  const count = finish ? 38 : 16;
  for (let i = 0; i < count; i++) {
    const x = 34 * ((i + .5) / count - .5);
    if (finish) m.box(ice, [x, i % 2 ? 7.63 : 6.77, .954], [34 / count, .86, .08]);
    else m.box(i % 2 ? aqua : ice, [x, 7.2, .95], [.9, 1.42, .08], 0, [0, 0, -.38]);
  }
  return m;
}

function pontoon() {
  const m = new Shell(0);
  for (const x of [-2.5, 0, 2.5]) m.rod(navy, [x, 0, -9], [x, 0, 9], .83, .83, 10);
  m.box(ice, [0, .82, 0], [7, .4, 18]);
  for (let i = 0; i < 18; i++) m.box(0xc78950, [0, 1.06, i - 8.5], [6.93, .12, .95]);
  for (const s of [-1, 1]) {
    for (const x of [-2, 2]) m.rod(ice, [x, 1, 3 * s], [x, 4, 3 * s], .11);
    flag(m, 2, 1, s * 8, orange);
    m.box(blue, [0, 4.46, 1.86 * s], [5.3, .23, 4], 0, [.25 * s, 0, 0]);
    m.box(ice, [0, 3.93, s * 3.74], [5.3, .33, .17]);
  }
  m.box(navy, [0, 1.72, 0], [4.35, 1.3, 6]);
  for (let j = -3; j <= 3; j++) m.add(new T.TorusGeometry(.48, .12, 5, 12).rotateY(PI / 2).translate(-3.55, 1, j * 2.5), orange);
  return m;
}

function rescueBoat() {
  const m = new Shell(0);
  m.loft([[-5.6, .14, 1.25], [-4.2, 1.3, 1.07], [-2.4, 1.67, .8], [1, 1.72, .72], [4.7, 1.54, .65]],
    ([, w, y]) => [[0, -.57, navy], [w * .9, .1, orange], [w, y, ice], [0, y, ice]], 1);
  for (const s of [-1, 1]) {
    m.tube(orange, [[0, 1.15, -5.3], [1.38 * s, .94, -4], [1.72 * s, .74, -2], [1.65 * s, .57, 4.68]], .32, 9);
    for (const z of [-1.2, 2.3]) m.rod(ice, [1.13 * s, .75, z], [1.13 * s, 3.28, z], .068);
    m.box(navy, [s * .57, .61, 5.1], [.88, 1.39, .92], 0, [.18, 0, 0]);
    m.box(ice, [s * .57, .88, 5.1], [.92, .14, .99]);
  }
  m.box(ice, [0, 1.35, .2], [2.24, 1.19, 2.65]);
  m.box(0x185875, [0, 2.35, -.92], [2.14, .95, .12], 0, [.29, 0, 0]);
  m.box(orange, [0, 3.3, .44], [2.95, .27, 4.8]);
  m.box(ice, [0, 3.56, .44], [2.13, .29, .56]);
  flag(m, 0, 3.3, 1.6, gold);
  return m;
}

function arrow(side: number) {
  const m = new Shell(0);
  m.rod(navy, [0, -1.2, 0], [0, 2.45, 0], .21);
  m.rod(orange, [0, -.6, 0], [0, .72, 0], .98, .61);
  m.box(navy, [0, 3.32, 0], [6.45, 2.53, .19]);
  for (const y of [2.11, 4.53]) m.box(ice, [0, y, .12], [6.45, .094, .08]);
  for (const x of [-2, 0, 2]) for (const s of [-1, 1])
    m.box(gold, [x, 3.32 + s * .42, .141], [1.42, .53, .064], 0, [0, 0, -s * side * .75]);
  return m;
}

function forkSign() {
  const m = new Shell(0);
  m.rod(navy, [0, -1.2, 0], [0, 5, 0], .36);
  m.rod(orange, [0, -.83, 0], [0, .98, 0], 1.4, 1);
  for (const s of [-1, 1]) {
    const col = s < 0 ? gold : aqua;
    m.box(navy, [s * 2.52, 4.6, 0], [5, 3.44, .3]);
    m.box(col, [s * 2.52, 6.27, .17], [5, .21, .1]);
    m.box(col, [s * 2.4, 4.52, .17], [3, .62, .1], 0, [0, 0, s * .63]);
    m.box(col, [s * 3.53, 4.68, .17], [.62, 2, .1]);
    m.box(col, [s * 2.84, 5.36, .17], [2, .62, .1]);
  }
  return m;
}

// A low floating boom between the marks, with the same lateral profile
// as the soft barrier. Sample the water separately along its length.
function booms(course: Course) {
  const pos: number[] = [], colors: number[] = [], edge: number[] = [], indices: number[] = [];
  for (const inside of [false, true]) for (const s of [-1, 1]) {
    const color = new T.Color(s < 0 ? orange : aqua), start = inside ? course.fork - 94 : 0;
    const length = inside ? 188 : course.length, count = Math.ceil(length / 1.8);
    for (let i = 0; i <= count; i++) {
      const m = start + length * i / count, f = course.forkAt(m);
      const side = f ? inside ? s < 0 ? f.b : f.a : s < 0 ? f.min : f.max : course.width(m) * s;
      const k = pos.length / 3;
      for (const b of [-1, 0, 1]) {
        const p = course.at(m, side + b * .22);
        edge.push(b * cos(p.yaw), -b * sin(p.yaw));
        pos.push(p.x, b ? -.08 : .32, p.z); colors.push(color.r, color.g, color.b);
      }
      if (i) for (const j of [k, k + 1]) indices.push(j - 3, j, j + 1, j - 3, j + 1, j - 2);
    }
  }
  const mat = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('edge', new T.Float32BufferAttribute(edge, 2));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3)); g.setIndex(indices);
  const height = swellN(positionGeometry.xz, seaTime, float(.5)).y.mul(seaStrength);
  const show = cameraPosition.xz.sub(positionGeometry.xz).length().sub(cameraPosition.y.mul(2)).smoothstep(180, 260);
  // Keep distant lines at least one pixel wide from the air.
  const aerial = cameraPosition.y.smoothstep(50, 490), extra = attribute('edge', 'vec2').mul(aerial.mul(.72));
  mat.positionNode = positionGeometry.add(vec3(extra.x, height.sub(show.mul(2)).add(aerial.mul(.68)), extra.y));
  mat.colorNode = attribute('color', 'vec3').mul(day.level.mul(.87).add(.43));
  return new T.Mesh(g, mat);
}

function ramp() {
  const m = new Shell(0), rise = RISE + .47, angle = Math.atan(rise / RUN), len = Math.hypot(RUN, rise);
  const board = (col: number, x: number, y: number, w: number) =>
    m.box(col, [x, RISE - rise / 2 + y, RUN / 2], [w, .16, len], 0, [angle, 0, 0]);
  board(navy, 0, -.11, BEAM * 2);
  for (const s of [-1, 1]) {
    board(orange, (BEAM - .39) * s, .06, .78); board(ice, (BEAM - .92) * s, .06, .22);
    m.rod(orange, [s * (BEAM - .4), -.81, 0], [s * (BEAM - .4), RISE, 0], .39, .39, 8);
    for (const z of [1.6, 3.8, 6]) m.box(gold, [s * 1.32, RISE - z * rise / RUN + .04, z], [3.3, .09, .94], 0, [angle, s * -.51, s * .13]);
  }
  m.box(ice, [0, RISE, 0], [BEAM * 2, .24, .27]);
  return m;
}

/** One draw per repeated shape. The anchor heaves as a unit, so an arch
 * stays rigid even with the two feet on opposite faces of a swell. */
export function markers(course: Course, level: number) {
  const group = new T.Group(), select: ((eye: T.Vector3, all: boolean) => void)[] = [];
  group.add(booms(course));
  const mat = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
  const pose = attribute('anchor', 'vec4'), size = attribute('size', 'vec4'), p = positionGeometry;
  const h = swellN(pose.xy, seaTime, float(.5)).y.mul(seaStrength).mul(size.y);
  const rotate = (x: T.Node<'float'>, z: T.Node<'float'>) => x.mul(pose.z).add(z.mul(pose.w));
  const x = p.x.mul(size.x);
  mat.positionNode = vec3(rotate(x, p.z), p.y, rotate(p.z, x.negate())).add(vec3(pose.x, h, pose.y));
  const n = normalGeometry, normal = vec3(rotate(n.x, n.z), n.y, rotate(n.z, n.x.negate()));
  const light = normal.dot(day.sun).max(0).mul(.88).add(n.y.mul(.15)).add(.57);
  const tint = attribute('color', 'vec3'), bright = tint.r.max(tint.g).max(tint.b);
  mat.colorNode = varying(tint.mul(light.mul(day.level.mul(.9).add(.17)).add(bright.mul(.31))));
  function batch(shape: Shell, marks: Mark[], lift = .76, near = 0, far = 410) {
    const g = new T.InstancedBufferGeometry(), model = shape.build();
    g.index = model.index; g.attributes = model.attributes; g.instanceCount = marks.length;
    const anchors = new T.InstancedBufferAttribute(new Float32Array(4 * marks.length), 4);
    const sizes = new T.InstancedBufferAttribute(new Float32Array(4 * marks.length), 4);
    g.setAttribute('anchor', anchors); g.setAttribute('size', sizes);
    const prev = new Int32Array(marks.length).fill(-1);
    select.push((eye, all) => {
      let n = 0, changed = false;
      for (let i = 0; i < marks.length; i++) {
        const p = marks[i], d = (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 + eye.y ** 2;
        if (!all && (d < near * near || (d >= far * far && (far < 180 || eye.y < 65)))) continue;
        if (prev[n] !== i) {
          changed = true; prev[n] = i;
          anchors.setXYZW(n, p.x, p.z, cos(p.yaw), sin(p.yaw)); sizes.setXYZW(n, p.scale ?? 1, lift, 0, 0);
        }
        n++;
      }
      g.instanceCount = n;
      if (changed) anchors.needsUpdate = sizes.needsUpdate = true;
    });
    const mesh = new T.Mesh(g, mat); mesh.frustumCulled = false; group.add(mesh);
  }
  const low = level === 0, count = Math.ceil(course.length / (low ? 15 : 12));
  for (const s of [-1, 1]) {
    const marks: Mark[] = [], signs: Mark[] = [], col = s < 0 ? orange : aqua;
    for (let i = 0; i < count; i++) {
      const m = i * course.length / count, w = course.width(m), fork = course.forkAt(m);
      marks.push(course.at(m, fork ? s < 0 ? fork.min : fork.max : w * s));
      if (fork?.gap) marks.push(course.at(m, s < 0 ? fork.b : fork.a));
    }
    for (let m = 5; m < course.length; m += 23) {
      const turn = wrap(course.at(m + 42).yaw - course.at(m - 15).yaw);
      if (turn * s < .39) continue;
      const p = course.at(m, (course.width(m) + 2) * s);
      p.yaw -= s * .49; signs.push(p);
    }
    const near = low ? 0 : 32, mid = low ? 63 : 99;
    if (!low) batch(buoy(col, 2), marks, 1, 0, near);
    batch(buoy(col, 1), marks, 1, near, mid); batch(buoy(col, 0), marks, 1, mid, 245);
    batch(arrow(-s), signs, .45, 0, 180);
  }
  const divider = course.forkAt(course.fork - 79)!;
  batch(forkSign(), [course.at(course.fork - 79, (divider.a + divider.b) / 2)], .56, 0, 200);
  const gates = [1, 2, 3].map(i => i * course.length / 4).concat(course.narrow);
  batch(arch(true), [course.at(0)], .38);
  batch(arch(false), gates.map(m => ({ ...course.at(m), scale: course.width(m) / 19 })), .38);
  batch(ramp(), course.ramps.map(r => r.at), .55);
  batch(pontoon(), [course.at(0, 26)], .65);
  const boats = [28, 216, 378, 564, 869, 1075, 1240, 1430, 1658, 1864, 2065, 2240, 2420, 2590];
  batch(rescueBoat(), boats.map((m, i) => {
    const p = course.at(m, (i % 2 ? 1 : -1) * (32 + i % 3 * 5)); p.yaw += .3 + i % 4 * .42; return p;
  }));
  const last = new T.Vector3(Infinity, 0, 0);
  return Object.assign(group, { update(eye: T.Vector3, warm: boolean) {
    if (!warm && last.distanceToSquared(eye) < 12) return;
    if (!warm) last.copy(eye); else last.x = Infinity;
    for (const f of select) f(eye, warm);
  } });
}
