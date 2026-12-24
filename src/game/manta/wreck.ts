import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from 'three/webgpu';
import { attribute, mix, normalWorld, positionWorld, vec2, vec3 } from 'three/tsl';
import { frames, curve } from '../../assets/dhoni';
import { Kit, type V3 } from '../../assets/kit';
import { rng } from '../../spike/geometry';
import { day } from '../../world/daylight';
import { noiseAt } from '../../world/noise';
import { dapple } from '../fish/material';
import type { Heightfield } from '../../world/heightfield';
import { chest } from './route';

const V = T.Vector3, { sin, cos, PI } = Math;
const wood = 0x734f36, dark = 0x3e3029, tarnish = 0x437569, brass = 0xc38c43;

function rope(k: Kit, path: V3[], r = .035, c = 0x958265) {
  k.add(new T.TubeGeometry(new T.CatmullRomCurve3(path.map(p => new V(...p))), 18, r, 5), 'weave', c);
}
function rock(k: Kit, p: V3, size: V3, c: number) {
  k.add(new T.IcosahedronGeometry(1, 0).scale(...size).translate(...p), 'stone', c);
}

// A cargo hull laid over to port. The working deck is gone between stations 4 and 7.
function hull(level: number) {
  const k = new Kit(), rand = rng(325), full = level === 2;
  const frame = (i: number, side: number, t: number, inset = 0): V3 => {
    const [z, w, h, b] = frames[i], beam = side * (w * (.32 + .68 * Math.sqrt(t)) - inset);
    return [1.28 * z, .21 + (b + (h - b) * t) * 1.26 + .21 * beam + .013 * z, -2.73 + beam * 1.22 - .21 * t];
  };
  for (const side of [-1, 1]) for (let i = 0; i < frames.length; i++) {
    const here = (t: number) => frame(i, side, t, .065);
    if (level) for (let j = 0; j < 4; j++) {
      if (i === 5 && side === 1 && j > 0) break;
      k.beam(here(j / 4), here((j + 1) / 4), .18, .22, 'wood', j === 3 ? wood : dark);
    }
    if (!i) continue;
    const broken = side === 1 && i >= 5 && i <= 7;
    const rows = [2, 5, 10][level];
    for (let j = 0; j < rows; j++) {
      if (broken && (i !== 7 || j / rows > .41) || (i === 3 || i === 8 || side < 0 && i === 6) && j / rows > .58 && j % 3 === 0) continue;
      const a = j / rows, b = (j + .97) / rows, p = frame(i, side, a), q = frame(i, side, b);
      if (broken || i === 4 && side === 1) { p[0] -= rand() * .68; q[0] -= rand() * .7; }
      const plank = [0x77563d, 0x694734, 0x5f4939, 0x506051, 0x826149][Math.floor(rand() * 5)];
      k.face([frame(i - 1, side, a), p, q, frame(i - 1, side, b)], 'wood', plank);
      if (full) k.beam(frame(i - 1, side, b), q, .034, .024, 'wood', dark);
    }
    if (!broken) k.beam(frame(i - 1, side, 1), frame(i, side, 1), .23, .21, 'wood', i % 4 ? tarnish : wood);
    if (side < 0 && i % 2 && i !== 5) k.beam(here(.8), frame(i, 1, .8), .2, .19, 'wood', wood);
    if (side === 1 && (i < 4 || i > 8)) k.face([frame(i - 1, side, .79), frame(i, side, .79), frame(i, -side, .79), frame(i - 1, -side, .79)], 'wood', dark);
  }
  const stem = curve.map(([y, z]): V3 => [z * 1.28, .24 + y * 1.26, -2.9 - y * .08]);
  for (let j = 1; j < stem.length; j++) k.beam(stem[j - 1], stem[j], .19, curve[j][3] + .14, 'wood', j > 5 ? tarnish : wood);
  for (let j = 0; j < 6; j++) k.beam(frame(0, -1, .25 + j * .135), frame(0, 1, .25 + j * .135), .18, .31, 'wood', wood);
  // Snapped mast, canted yard and slack stays.
  k.beam([-3, .05, -2.3], [-3.38, 5.24, -3.72], .38, .41, 'wood', wood);
  k.beam([-3.36, 5.22, -3.7], [6.7, 1.5, -3], .31, .28, 'wood', 0x825f47);
  k.beam([-5.5, 3.47, -4], [-1.8, 4.2, -3.3], .16, .21, 'wood', dark);
  if (level) {
    rope(k, [[-9, 1.5, -1], [-6, 1.9, -2], [-3.35, 5.19, -3.72], [2, 1.36, -4.8], [10, 3.4, -3.1]]);
    rope(k, [[-3.45, 5.21, -3.73], [-1, 2.93, -3.5], [1.4, 2.12, -3.2], [4.3, 2.45, -3.19]]);
    rope(k, [[-5.46, 3.5, -4], [-5.43, 1.1, -3], [-6, 2.1, -.12], [-6.5, .14, .8], [-8, -.56, 2]], .052);
    for (let i = 0; i < 6; i++) k.add(new T.TorusGeometry(.29, .052, 5, 12).rotateX(1.3).translate(-3.34, 4.65 + i * .09, -3.61), 'weave', 0x998866);
  }
  // Broken deck joists down in the hold, with a few boards still hanging from the nails.
  if (level) {
    for (let j = 0; j < 8; j++) {
      const x = -3.6 + j * .97;
      k.beam([x, -.23, -.18], [x, .54 + .48 * rand(), -5.22], .135, .17, 'wood', dark);
      k.beam([x, .46, -5.19], [x, 1.39, -5.62], .17, .17, 'wood', wood);
    }
    for (let j = 0; j < 13; j++) {
      const z = -4.63 + j * .31;
      const y = .52 - j * .044;
      k.beam([-5.17, 1.43, z], [-3.5 + rand() * 1.9, y, z + .08], .28, .08, 'wood', j % 2 ? wood : dark);
      k.beam([1.05 + rand(), y, z], [5.12, 1.55, z], .28, .08, 'wood', j % 3 ? dark : wood);
    }
    for (const s of [-1, 1]) {
      const x = s * 1.03;
      k.beam([x, -.19, -.12], [x * 1.14, .48, -.44], .15, .22, 'wood', dark);
      k.beam([x * 1.14, .48, -.44], [x * 1.3, .96, -.57], .16, .2, 'wood', wood);
    }
    rope(k, [[-3.19, 2.45, .06], [-2.22, .31, .14], [-1.29, .97, -.53], [-.91, .12, -1.33]], .047);
    rope(k, [[3.22, 2.21, .03], [2.13, .61, .14], [1.42, .89, -.46], [.97, .1, -.87]], .037);
  }
  const roll = rng(1071);
  for (let i = 0; i < (level === 0 ? 6 : 22); i++) {
    const side = roll() < .5 ? -1 : 1, j = Math.floor(roll() * 13) + 1;
    if (side === 1 && j >= 5 && j <= 7) continue;
    const p = new V(...frame(j, side, 1)).lerp(new V(...frame(j - 1, side, 1)), roll()), r = .08 + .25 * roll();
    rock(k, p.toArray(), [r * 1.45, r * .69, r], i % 5 === 1 ? 0xac7766 : 0x555d37);
    if (full && i % 3 === 0) for (let u = 0; u < 7; u++) {
      const x = p.x + roll() * .39, y = p.y + roll() * .06, z = p.z + roll() * .23;
      k.beam([x, y, z], [x - .12, y - .19 - .7 * roll(), z + .14], .033, .065, 'foliage', 0x64612e);
    }
  }
  return k.merge();
}

function cargo(field: Heightfield) {
  const k = new Kit(), r = rng(777);
  for (const [x, z] of [[-2.8, .48], [-3.9, 1.1], [3.95, .53], [6, 1], [-5, -1.5]]) {
    const y = z < 0 ? 1.69 : field.at(x, chest.z + z) - chest.y + .23;
    k.box([.82, .84, .85], [x, y, z], 'wood', wood);
    for (const a of [-.36, .36]) {
      k.box([.07, .85, .93], [x + a, y, z], 'wood', 0x997456);
      k.box([.8, .085, .94], [x, y + a, z], 'wood', 0x826549);
    }
    k.beam([x - .37, y - .36, z + .46], [x + .37, y + .36, z + .46], .096, .065, 'wood', dark);
  }
  for (const [x, z] of [[-1.21, .4], [1.36, -.32], [2.36, .65], [-4.5, 1.5]]) {
    const y = field.at(x, chest.z + z) - chest.y - .24;
    const profile = [[.07, 0], [.23, .32], [.245, .52], [.2, .63], [.093, .72], [.087, .89], [.12, .9], [.12, .95], [0, .95]];
    k.add(new T.LatheGeometry(profile.map(([a, b]) => new T.Vector2(a, b)), 14).translate(x, y, z), 'ceramic', 0xa95432);
    for (const s of [-1, 1]) rope(k, [[x + s * .08, y + .85, z], [x + s * .235, y + .78, z], [x + s * .206, y + .59, z]], .026, 0xa95432);
  }
  // A plain grouper watches from the broken side.
  const head = new Kit();
  const blob = (p: V3, scale: V3, c: number) => head.add(new T.SphereGeometry(1, 16, 10).scale(...scale).translate(...p), 'paint', c);
  blob([0, 0, 0], [.31, .38, .78], 0x695944);
  blob([0, -.06, .64], [.205, .05, .13], 0x262026);
  blob([0, -.101, .665], [.201, .042, .138], 0xb58a5c);
  for (const side of [-1, 1]) {
    blob([side * .178, .078, .549], [.071, .064, .054], 0xc08b44);
    blob([side * .194, .08, .577], [.051, .044, .041], 0x0b1817);
    head.face([[side * .19, 0, .18], [side * .58, -.21, -.27], [side * .48, -.24, -.4], [side * .19, -.16, .04]], 'paint', 0x685344);
  }
  head.face([[0, .22, .36], [0, .49, .21], [0, .41, -.38], [0, .17, -.58]], 'paint', 0x4a4330);
  head.face([[0, .15, -.51], [0, .24, -1.03], [0, -.21, -1.02], [0, -.18, -.51]], 'paint', 0x695944);
  const grouper = head.merge().scale(.78, .78, .78).rotateY(-.81).translate(2.22, .86, -.215);
  const g = k.merge();
  const loose = new Kit();
  for (let i = 0; i < 38; i++) {
    const x = (i % 2 ? -1 : 1) * (1 + r() * 9), z = .28 + r() * 3;
    loose.box([r() * 2 + .47, .12, .21], [x, field.at(x, chest.z + z) - chest.y - .02, z], 'wood', i % 2 ? dark : wood, r() * 1.9);
  }
  for (let i = 0; i < 7; i++) rope(loose, Array.from({ length: 13 }, (_, j) => [-.87 + (.31 + .015 * i) * cos(j * PI / 6), -.145 + i * .043, 1.1 + (.21 + .016 * i) * sin(j * PI / 6)]), .027);
  return mergeGeometries([g, loose.merge(), grouper]);
}

function growth() {
  const k = new Kit();
  // Layered plate coral, with broad rolled edges.
  for (const [x, y, z, w, tilt] of [[0, .07, 0, .52, .08], [-.16, .21, .07, .37, -.32], [.17, .32, -.12, .31, .42]]) {
    k.add(new T.SphereGeometry(1, 12, 6).scale(w, .096, w * .77).rotateZ(tilt).translate(x, y, z),
      'stone', x > 0 ? 0xed9864 : x < 0 ? 0xb85d44 : 0x996146);
  }
  return k.merge();
}

export function weathered() {
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
  const w = positionWorld, n = normalWorld, tint = attribute('tint', 'vec3');
  const uv = vec2(w.x.add(w.z.mul(.65)), w.y.add(w.z.mul(.47)));
  const grain = noiseAt(uv, 1.3).g.mul(.46).add(noiseAt(uv, .29).r.mul(.92));
  const grainLines = noiseAt(vec2(uv.x.mul(.16), uv.y.mul(4)), 1.29).g;
  const scale = noiseAt(uv, 2.7).r.mul(.72).add(.36).add(grainLines.mul(.44));
  const lit = day.skyLight.mul(n.y.mul(.11).add(.25)).add(day.sunLight.mul(n.dot(day.sun).max(0).mul(.34)).mul(dapple(w.xz)));
  const old = mix(tint, vec3(.089, .12, .066), grain.smoothstep(.74, 1.17).mul(.77));
  m.colorNode = old.mul(lit.mul(vec3(.46, .81, .94)).add(vec3(.065, .14, .19))).mul(scale);
  return m;
}

export function wreck(field: Heightfield) {
  const group = new T.Group(), m = weathered();
  group.position.copy(chest);
  const lods = [0, 1, 2].map(i => new T.Mesh(hull(i), m)), debris = new T.Mesh(cargo(field), m);
  const reef = new T.InstancedMesh(growth(), m, 27), obj = new T.Object3D(), r = rng(872);
  for (let i = 0; i < 27; i++) {
    const x = (i % 2 ? 1 : -1) * (.75 + r() * 8.9), y = i < 2 ? .01 : -.08 - .008 * x * x;
    const z = .46 + r() * 2.3;
    if (i < 2) obj.position.set(i ? -.85 : .91, y, -.63);
    else if (i < 13) obj.position.set(x, field.at(x, chest.z + z) - chest.y - .07, z);
    else {
      const station = [1, 2, 3, 4, 8, 9, 10, 11, 12, 4, 3, 10, 11, 12][i - 13], [u, w, h] = frames[station];
      obj.position.set(1.28 * u, .18 + h * 1.26 + .21 * w + .013 * u, -2.94 + w * 1.22);
    }
    obj.rotation.y = r() * 7; obj.scale.setScalar(i < 2 ? (i ? .35 : .54) : i < 13 ? .4 + r() * .93 : .32 + r() * .5); obj.updateMatrix(); reef.setMatrixAt(i, obj.matrix);
  }
  group.add(...lods, debris, reef);
  return { group, lods, debris, reef };
}

export function coffer() {
  const base = new Kit(), top = new Kit(), coins = new Kit(), r = rng(154);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      base.box([.984, .108, .063], [0, .051 + i * .112, side * .304], 'wood', i % 2 ? wood : 0x874c29);
      base.box([.062, .108, .565], [side * .46, .051 + i * .112, 0], 'wood', wood);
    }
    base.box([1.02, .046, .05], [0, .448, .32 * side], 'metal', brass);
    for (const x of [-.44, -.274, .274, .44]) {
      base.box([.065, .48, .026], [x, .23, side * .339], 'metal', tarnish);
      base.box([.019, .46, .03], [x, .23, side * .34], 'metal', brass);
    }
  }
  base.box([1, .09, .68], [0, .032, 0], 'wood', dark);
  base.box([.129, .134, .039], [0, .351, .35], 'metal', brass);
  base.box([.022, .061, .044], [0, .36, .354], 'metal', dark);
  const rim = (a: number, x: number): V3 => [x, .191 * sin(a), .32 + .332 * cos(a)];
  for (let i = 0; i < 12; i++) {
    const a = i * PI / 12, b = a + PI / 12;
    top.face([rim(a, -.49), rim(a, .49), rim(b, .49), rim(b, -.49)], 'wood', i % 2 ? wood : 0x945332);
    for (const x of [-.46, -.275, .275, .46]) top.beam(rim(a, x), rim(b, x), .069, .029, 'metal', i % 5 ? tarnish : brass);
    for (const x of [-.49, .49]) top.face([[x, 0, .32], rim(a, x), rim(b, x)], 'wood', wood);
  }
  top.box([1, .044, .04], [0, 0, .651], 'metal', brass);
  top.box([.085, .065, .055], [0, -.043, .658], 'metal', brass);
  // A milled edge and a shell on each face.
  coins.cylinder(.04, .04, .01, [0, -.01, 0], 'metal', 0x966123, 16);
  coins.cylinder(.039, .038, .002, [0, 0, 0], 'metal', 0xd69737, 16);
  coins.cylinder(.03, .03, .001, [0, .003, 0], 'metal', 0xd69235, 16);
  for (let j = -3; j <= 3; j++) coins.beam([0, .005, .014], [.023 * sin(j * .36), .005, .006 - .027 * cos(j * .36)], .003, .002, 'metal', 0xfad577);
  const gleam = new T.MeshBasicNodeMaterial();
  gleam.colorNode = attribute('tint', 'vec3').mul(normalWorld.y.max(0).mul(.61).add(.35)).mul(day.level.mul(.9).add(.26));
  const money = new T.InstancedMesh(coins.merge(), gleam, 9), pose = new T.Object3D();
  for (let j = 0; j < money.count; j++) {
    pose.scale.setScalar(1.64);
    pose.position.set((j % 3 - 1) * .19 + .09 * r(), .341 + .012 * r(), (Math.floor(j / 3) - 1) * .121 + .058 * r());
    pose.rotation.set(.69 * r() - .36, 6.28 * r(), .62 * r() - .28);
    pose.updateMatrix(); money.setMatrixAt(j, pose.matrix);
  }
  // Rolled edges and a depression in the oiled cloth under the bottle.
  const cloth = new T.PlaneGeometry(.87, .55, 54, 38).rotateX(-PI / 2);
  const p = cloth.attributes.position, tint = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), w = z - .038 + .069 * x;
    const d = Math.hypot(Math.max(0, Math.abs(x + .09) - .113), w);
    const fold = sin(58 * x + 19 * z + 3 * cos(27 * z)) + cos(44 * z - 7 * x + 1.5 * sin(x * 19));
    const ridge = Math.exp(-((d - .082) ** 2) * 930);
    const dent = Math.exp(-d * d * 480), edge = Math.max(Math.abs(x) / .435, Math.abs(z) / .275);
    p.setY(i, .306 + .043 * ridge - .04 * dent + .013 * fold - .087 * edge ** 9);
    const shade = (.84 + .083 * fold - .52 * dent) * (1 - .76 * edge ** 5);
    tint.push(.46 * shade, .297 * shade, .129 * shade);
  }
  cloth.computeVertexNormals();
  cloth.setAttribute('tint', new T.Float32BufferAttribute(tint, 3));
  const m = weathered(), group = new T.Group(), lid = new T.Mesh(top.merge(), m);
  lid.position.set(0, .47, -.32); group.add(new T.Mesh(base.merge(), m), lid, money, new T.Mesh(cloth, m));
  return { group, lid, money };
}
