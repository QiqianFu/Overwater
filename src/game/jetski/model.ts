import * as T from 'three/webgpu';
import { attribute, cameraPosition, mix, normalWorld, positionWorld, vec3 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { day } from '../../world/daylight';
import { CG, type Hull } from './hull';

type P = [number, number, number];
type Detail = 0 | 1 | 2;
const V = T.Vector3, { PI } = Math;
const ink = 0x162233, rubber = 0x10151d, slate = 0x384456, steel = 0xacbcca, ice = 0xf2f5f4;
const paint = -1, flash = -2, glass = -3, lamp = -4, tail = -5;
export const liveries = [[0x00bfd2, 0xedff42], [0xff5224, 0xffdc45], [0x8043ea, 0xf88dff], [0xffbd0c, 0xff642a], [0x6edc41, 0x1d92fe]];
export const BAR: P = [0, .964, -0.465], GRIP = 0.326;
export const SEAT: P = [0, 0.646, 0.175];
const colour = new T.Color();

/** Separate surfaces share a single indexed buffer including the paint mask.
 * Profiles run from bow (-Z) to transom. A band has a crease against the next
 * one but continuous normals along its length, like a moulded strake. */
export class Shell {
  pos: number[] = []; rgb: number[] = []; finish: number[] = []; index: number[] = []; normal: number[] = [];
  constructor(readonly detail: Detail) { }
  private vertex(x: number, y: number, z: number, col: number, gloss: number) {
    this.pos.push(x, y, z);
    colour.setHex(col === lamp ? 0xb9faff : col === tail ? 0xff2810 : col < 0 ? 0xffffff : col);
    this.rgb.push(colour.r, colour.g, colour.b);
    this.finish.push(+(col === paint), +(col === flash), col === glass ? 2 : gloss, +(col === lamp || col === tail));
  }
  add(g: T.BufferGeometry, col: number, gloss = 0.2) {
    const p = g.attributes.position, n = g.attributes.normal, start = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.vertex(p.getX(i), p.getY(i), p.getZ(i), col, gloss);
      this.normal.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    for (let i = 0; i < (g.index?.count ?? p.count); i++) this.index.push(start + (g.index?.getX(i) ?? i));
  }
  box(col: number, at: P, size: P, radius = 0, rotation: P = [0, 0, 0], gloss = 0.18) {
    const g = radius && (this.detail === 2 || (this.detail === 1 && radius >= .02)) ? new RoundedBoxGeometry(...size, this.detail === 2 && radius > .02 ? 2 : 1, radius) : new T.BoxGeometry(...size);
    this.add(g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation, 'YXZ')).setPosition(...at)), col, gloss);
  }
  rod(col: number, a: P, b: P, radius: number, end = radius, sides = [5, 9, 16][this.detail]) {
    const x = new V(...a), y = new V(...b);
    const g = new T.CylinderGeometry(end, radius, x.distanceTo(y), sides);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), y.sub(x).normalize()));
    this.add(g.translate(...x.lerp(new V(...b), .5).toArray()), col, col === steel ? .92 : .2);
  }
  tube(col: number, pts: P[], r: number, segments = 12) {
    this.add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new V(...p))), segments, r, this.detail === 2 ? 10 : 6), col);
  }
  // The perimeter starts at the keel on the centre line and runs up the right side.
  loft(profiles: number[][], section: (profile: number[]) => [number, number, number][], steps: number) {
    if (!this.detail && profiles.length > 5) profiles = profiles.filter((_, i) => i === 0 || i === profiles.length - 1 || i % 2 === 1);
    const rows: number[][] = [];
    for (let i = 0; i < profiles.length - 1; i++) for (let k = 0; k < steps; k++) {
      const t = k / steps, p = profiles[i], q = profiles[i + 1];
      rows.push(p.map((a, j) => {
        const d = q[j] - a, m = (q[j] - (profiles[i - 1] ?? p)[j]) * .5, n = ((profiles[i + 2] ?? q)[j] - a) * .5;
        return a + t * (m + t * (3 * d - 2 * m - n + t * (m + n - 2 * d)));
      }));
    }
    rows.push(profiles.at(-1)!);
    const sides = rows.map(section);
    for (const s of [1, -1]) {
      for (let i = 1; i < sides[0].length; i++) {
        const g = new T.BufferGeometry(), pos: number[] = [], index: number[] = [];
        sides.forEach((row, j) => {
          for (const [x, y] of [row[i - 1], row[i]]) pos.push(s * x, y, rows[j][0]);
          const a = j * 2;
          if (j) index.push(...(s === 1 ? [a - 2, a - 1, a, a, a - 1, a + 1] : [a - 2, a, a - 1, a, a + 1, a - 1]));
        });
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
        const tint = sides[0][i][2]; this.add(g, tint, tint === rubber ? .06 : .64);
      }
    }
    for (const j of [0, rows.length - 1]) {
      const edge = sides[j].map(([x, y]) => new T.Vector2(x, y));
      const face = new T.ShapeGeometry(new T.Shape([...edge, ...edge.slice(1, -1).reverse().map(p => new T.Vector2(-p.x, p.y))]));
      if (!j) face.rotateY(PI);
      this.add(face.translate(0, 0, rows[j][0]), ink);
    }
  }
  build() {
    const g = new T.BufferGeometry();
    for (const [name, data, size] of [['position', this.pos, 3], ['normal', this.normal, 3], ['color', this.rgb, 3], ['finish', this.finish, 4]] as const)
      g.setAttribute(name, new T.Float32BufferAttribute(data, size));
    g.setIndex(this.index); g.computeBoundingSphere();
    return g;
  }
}

function body(d: Detail) {
  const m = new Shell(d), hi = d === 2;
  // z, half breadth, keel, rub rail, height of foredeck above rail, half width of pedestal
  const frames = [
    [-1.805, .028, .384, .397, .018, .018], [-1.72, .212, .14, .36, .097, .178],
    [-1.5, .408, -.055, .303, .226, .327], [-1.12, .542, -.211, .243, .364, .43],
    [-.79, .61, -.28, .201, .449, .482], [-.58, .627, -.297, .183, .359, .396],
    [-.36, .63, -.3, .177, .305, .246], [.02, .624, -.3, .171, .318, .21],
    [.61, .6, -.285, .17, .352, .247], [1.04, .574, -.25, .177, .325, .24],
    [1.26, .556, -.211, .18, .163, .19], [1.4, .544, -.189, .183, .032, .1],
    [1.57, .515, -.117, .185, .026, .08], [1.636, .441, .036, .191, .018, .06],
  ];
  m.loft(frames, ([, w, k, r, h, t]) => {
    const a = r - k, y = r + h, l = t + (w - t) * .6;
    return [
      [0, k, ink], [.46 * w, k + a * .22, ink], ...(d ? [[.52 * w, k + a * .21, slate], [.55 * w, k + a * .28, ink]] : []),
      [.79 * w, k + a * .43, ink], [.86 * w, k + a * .43, paint], [.85 * w, k + a * .5, ink],
      [.968 * w, r - .051, ice], [w, r - .036, rubber], [w, r + .018, rubber],
      [.984 * w, r + .03, slate], [.982 * w, r + .059, paint], [.91 * w, r + .077, paint],
      [.838 * w, r + .041, ice], [l, r + .02, rubber], [t, r + .044, slate],
      [.964 * t, r + h * .58, ink], [.91 * t, r + h * .67, flash], [t * .976, r + h * .89, paint],
      [.86 * t, y, paint], [.64 * t, y + h * .062, ice], [0, y + h * .105, ink],
    ] as P[];
  }, [1, 2, 6][d]);
  // Two height changes, stitched side gussets and a narrow waist at the rider's knees.
  m.loft([[-.39, .035, .50, .656], [-.27, .135, .48, .68], [-.055, .173, .47, .646], [.18, .189, .472, .646],
  [.35, .211, .491, .687], [.467, .226, .508, .751], [.675, .238, .51, .737],
  [.839, .235, .501, .752], [.925, .233, .493, .806], [1.149, .209, .414, .792], [1.243, .14, .376, .74], [1.261, .10, .397, .696]],
    ([, w, b, t]) => [[0, b, ink], [w * .82, b, ink], [w, b + .042, slate], [w * 1.03, t - .064, ink],
    [w, t - .051, paint], [w * .94, t - .023, slate], [w * .74, t - .006, rubber], [0, t, rubber]], [1, 2, 6][d]);
  // Intake cowl, storage lid and instrument binnacle.
  m.loft([[-1.63, .057, .438, .477], [-1.38, .22, .483, .642], [-1.024, .329, .558, .796], [-.819, .354, .613, .899],
  [-.71, .292, .595, .902], [-.595, .171, .493, .746], [-.352, .099, .46, .64]],
    ([, w, b, t]) => [[0, b, ink], [w, b, ink], [w, b + .25 * (t - b), paint], [w * .83, t - .042, paint],
    [w * .68, t - .016, ink], [w * .63, t - .01, flash], [w * .48, t + .006, ink], [0, t + .02, slate]], [1, 3, 5][d]);
  m.loft([[-1.34, .148, .612, .641], [-1.23, .195, .633, .746], [-1.06, .235, .68, .937],
  [-.904, .247, .712, 1.117], [-.793, .221, .746, 1.112], [-.721, .194, .808, 1.031]],
    ([, w, b, t]) => [[0, b, ink], [w * .8, b, ink], [w, b + (t - b) * .35, paint], [w * .93, b + (t - b) * .64, ink],
    [w * .76, b + (t - b) * .89, slate], [w * .69, b + (t - b) * .92, paint], [w * .65, t, ink], [0, t, ink]], [1, 2, 4][d]);
  m.box(rubber, [0, 1.024, -.719], [.433, .208, .065], .029, [-.56, 0, 0]);
  m.box(ink, [0, 1.127, -.805], [.467, .031, .171], .012, [-.14, 0, 0]);
  m.rod(ink, [0, .559, -.61], BAR, .112, .067);
  for (const s of [-1, 1]) {
    const x = (v: number) => v * s;
    // Elevated aft navigation strips remain visible over the white water.
    m.box(tail, [x(.187), .552, 1.239], [.115, .049, .048], .012, [.15, x(.46), 0]);
    m.box(lamp, [x(.322), .755, -.876], [.047, .022, .156], .01, [.34, 0, 0]);
    if (d) {
      m.box(lamp, [x(.193), 1.064, -.708], [.012, .035, .018], .006, [-.56, 0, 0]);
      // Wing mirrors with a pale horizon across the convex glass.
      m.rod(ink, [x(.264), .789, -.845], [x(.414), .9, -.857], .059, .04);
      m.box(paint, [x(.442), .927, -.873], [.235, .125, .122], .047, [-.248, x(-.33), x(.18)], .8);
      m.box(ink, [x(.428), .934, -.827], [.219, .114, .066], .029, [-.248, x(-.33), x(.18)]);
      const mirror = new T.SphereGeometry(1, hi ? 16 : 8, hi ? 9 : 5);
      // Slight crown of the glass spreads the horizon across its face.
      const pos = mirror.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const square = (a: number) => Math.sign(a) * Math.pow(Math.abs(a), .57);
        pos.setXYZ(i, square(pos.getX(i)) * .098, square(pos.getY(i)) * .045, pos.getZ(i) * .012);
      }
      mirror.computeVertexNormals();
      m.add(mirror.rotateZ(x(.18)).rotateX(-.248).rotateY(x(-.33)).translate(x(.419), .941, -.798), glass);
      m.box(rubber, [x(.38), .213, .47], [.198, .022, 1.56], .01);
      m.box(slate, [x(.362), .24, -.287], [.18, .061, .26], .018, [.26, 0, 0]);
      m.box(rubber, [x(.263), .224, 1.433], [.4, .023, .294], .011);
      m.tube(ink, [[x(.209), .473, .795], [x(.288), .573, .975], [x(.271), .614, 1.207], [x(.135), .485, 1.239]], .025, hi ? 16 : 7);
      m.box(tail, [x(.406), .165, 1.632], [.114, .019, .02], .008);
      m.box(ink, [x(.323), .476, -1.28], [.088, .058, .34], .019, [-.36, x(.47), x(-.27)]);
      m.box(lamp, [x(.347), .497, -1.28], [.041, .026, .273], .007, [-.36, x(.47), x(-.27)]);
      for (let i = 0; i < 3; i++) m.box(rubber, [x(.311 + i * .013), .671 - i * .039, -.895], [.038, .022, .256], .009, [.26, 0, x(-.26)]);
      if (hi) {
        for (let i = 0; i < 28; i++) m.box(slate, [x(.383), .226, -.209 + i * .052], [.163, .006, .014], 0, [0, x(-.29), 0]);
        for (let i = 0; i < 7; i++) m.box(slate, [x(.27), .237, 1.316 + i * .039], [.338, .005, .013]);
        m.tube(steel, [[x(.479), .211, .982], [x(.513), .29, 1.068], [x(.495), .282, 1.184], [x(.464), .21, 1.233]], .011);
        m.tube(ink, [[x(.103), .978, -.467], [x(.155), .892, -.525], [x(.133), .725, -.511], [x(.074), .6, -.58]], .009);
        for (let i = 0; i < 4; i++) m.box(i === 0 ? flash : ice, [x(.557 - .012 * i), .266, -.762 - i * .062], [.019, .018, .044], 0, [.19, x(-.21), 0]);
      }
    }
  }
  if (d) {
    m.rod(ink, [0, -.06, 1.349], [0, -.06, 1.617], .15, .115);
    m.rod(steel, [0, -.06, 1.62], [0, -.06, 1.716], .109, .093);
    m.rod(0x030711, [0, -.06, 1.709], [0, -.06, 1.719], .081);
    m.tube(steel, [[-.257, .108, 1.617], [-.207, .069, 1.765], [.207, .069, 1.765], [.257, .108, 1.617]], .012);
    m.rod(rubber, [-.166, .067, 1.773], [.166, .067, 1.773], .025);
    m.box(rubber, [0, .762, -1.219], [.173, .023, .027], .01, [.414, 0, 0]);
  }
  return m.build();
}

function steering(d: Detail) {
  const m = new Shell(d);
  m.rod(steel, [-.406, 0, 0], [.406, 0, 0], .014);
  m.box(ink, [0, 0, 0], [.298, .087, .097], .036);
  if (d) {
    m.box(slate, [0, .012, .038], [.268, .057, .047], .018, [-.35, 0, 0]);
    m.box(paint, [0, .018, .06], [.166, .029, .015], .008, [-.35, 0, 0]);
    for (let i = -1; i < 2; i++) m.box(ink, [i * .024, .019, .069], [.013, .019, .005], 0, [-.35, 0, -.39]);
  }
  for (const s of [-1, 1]) {
    const along = (col: number, a: number, b: number, r: number) => m.rod(col, [s * a, 0, 0], [s * b, 0, 0], r);
    along(rubber, .247, .4, .017);
    if (!d) continue;
    along(paint, .393, .405, .021); along(ink, .237, .254, .027);
    along(steel, .252, .261, .019); along(rubber, .404, .412, .015);
    m.box(rubber, [s * .204, 0, 0], [.074, .082, .082], .018);
    m.box(slate, [s * .207, .018, .031], [.054, .06, .043], .016, [-.35, 0, 0]);
    m.rod(s === 1 ? 0x32fc93 : 0xff3131, [s * .207, .022, .047], [s * .207, .027, .056], .015);
    if (d === 2) {
      for (let i = 0; i < 16; i++) m.add(new T.TorusGeometry(.0168, .0011, 5, 12).rotateY(PI / 2).translate(s * (.267 + .0078 * i), 0, 0), 0x292f37);
      for (const a of [.071, .117]) {
        m.rod(steel, [s * a, .034, .041], [s * a, .044, .044], .0042, .0042, 8);
        m.rod(rubber, [s * a, .044, .044], [s * a, .0446, .0441], .002, .002, 6);
      }
      m.rod(ice, [s * .207, .027, .056], [s * .207, .0275, .057], .007, .007, 12);
      m.rod(s === 1 ? 0x32fc93 : 0xff3131, [s * .207, .0275, .057], [s * .207, .028, .058], .0055);
    }
  }
  // A red coiled kill-switch tether and its rubber boot.
  if (d === 2) {
    m.rod(ink, [-.131, -.021, .039], [-.131, -.031, .072], .016);
    m.rod(0xe7342b, [-.131, -.031, .072], [-.131, -.035, .081], .014);
    const cord: P[] = [];
    for (let j = 0; j <= 53; j++) {
      const t = j / 53, a = t * 14 * PI;
      cord.push([-.131 - .083 * t + .005 * Math.sin(a), -.035 - .107 * t, .081 + .08 * t + .005 * Math.cos(a)]);
    }
    cord.push([-.195, -.154, .139], [-.135, -.159, .021], [-.058, -.166, -.025]);
    m.tube(0xec3023, cord, .0029, 65);
  }
  return m.build();
}

/** Lacquer, matt decking and mirror glass share a draw. The clear coat
 * reflects the sun and a broad strip of sky along grazing edges. */
export function finish(i: number) {
  const mat = new T.MeshStandardNodeMaterial({ roughness: .38, side: T.DoubleSide });
  const f = attribute('finish', 'vec4'), gloss = f.z.min(1);
  const rgb = attribute('color', 'vec3').mul(mix(mix(vec3(1), new T.Color(liveries[i][0]), f.x), new T.Color(liveries[i][1]), f.y));
  const eye = cameraPosition.sub(positionWorld).normalize(), ray = eye.negate().reflect(normalWorld);
  const glass = f.z.greaterThan(1.5);
  mat.colorNode = rgb.mul(glass.select(0, 1));
  mat.roughnessNode = gloss.mul(-.48).add(.72);
  const reflection = mix(day.deepWater, day.fogColor, ray.y.smoothstep(-.05, .17));
  mat.emissiveNode = reflection.mul(day.light).mul(glass.select(1, normalWorld.dot(eye).abs().oneMinus().pow(3).mul(.54).add(.04).mul(gloss)))
    .add(rgb.mul(f.w).mul(day.lamps).mul(3)).add(rgb.mul(day.lamps).mul(.044));
  return mat;
}

export function models() {
  return ([0, 1, 2] as const).map(d => ({ body: body(d), bar: steering(d) }));
}

export class Craft {
  readonly root = new T.Group();
  readonly shell: T.Mesh;
  readonly bar: T.Mesh;
  readonly trigger = new T.Group();
  constructor(readonly shapes: ReturnType<typeof models>, id: number) {
    const mat = finish(id);
    this.shell = new T.Mesh(shapes[2].body, mat);
    this.bar = new T.Mesh(shapes[2].bar, mat); this.bar.position.set(...BAR);
    const m = new Shell(1);
    m.tube(steel, [[0, 0, 0], [.009, -.016, -.036], [.046, -.033, -.038], [.084, -.032, -.034]], .006);
    this.trigger.add(new T.Mesh(m.build(), mat)); this.trigger.position.set(.218, 0, -.02);
    this.bar.add(this.trigger);
    this.root.add(this.shell, this.bar);
    this.shell.receiveShadow = this.bar.receiveShadow = true;
  }
  pose(b: Hull, detail: Detail) {
    this.shell.geometry = this.shapes[detail].body; this.bar.geometry = this.shapes[detail].bar;
    this.root.rotation.set(b.pitch, b.yaw, b.roll, 'YXZ');
    this.root.position.set(0, -CG, 0).applyQuaternion(this.root.quaternion);
    this.root.position.x += b.x; this.root.position.y += b.y; this.root.position.z += b.z;
    this.bar.rotation.y = b.steer * .39; this.trigger.rotation.x = -Math.max(0, b.power) * .64;
    this.trigger.visible = detail === 2;
    this.root.updateMatrixWorld(true);
  }
}
