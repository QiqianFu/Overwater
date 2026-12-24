import * as T from 'three/webgpu';
import { attribute, cameraPosition, mix, normalWorld, positionGeometry, positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { noiseAt } from '../../world/noise';
import { Kit, type V3 } from '../../assets/kit';
import { paper } from '../story/paper';

const { sin: s, cos, PI } = Math;

export function bottle(id: string, low: boolean) {
  const group = new T.Group(), kit = new Kit(), n = low ? 24 : 44;
  const lathe = (profile: number[][]) => new T.LatheGeometry(profile.map(([y, r]) => new T.Vector2(r, y)), n);
  const shell = lathe([
    [-.181, 0], [-.188, .026], [-.199, .046], [-.2, .053], [-.198, .059], [-.191, .063],
    [-.18, .064], [-.176, .062], [-.17, .062], [-.141, .063], [-.103, .062], [-.066, .063],
    [-.021, .062], [.013, .063], [.031, .061], [.044, .055], [.055, .043], [.062, .031],
    [.071, .024], [.089, .022], [.143, .021], [.149, .024], [.153, .024], [.156, .021],
    [.16, .026], [.17, .027], [.176, .023], [.176, .015], [.15, .015]
  ]);
  const p = shell.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), a = Math.atan2(p.getX(i), p.getZ(i));
    const r = 1 + .012 * s(a * 3 + y * 24) + .006 * cos(a * 7 - y * 51);
    p.setXYZ(i, p.getX(i) * r + .0009 * s(31 * y), y, p.getZ(i) * r);
  }
  shell.computeVertexNormals();
  const gain = uniform(1), eye = cameraPosition.sub(positionWorld).normalize(), q = positionGeometry;
  const diffuse = normalWorld.y.mul(.29).add(.65).mul(gain);
  const glass = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide });
  // Thick edges absorb more light. Break up the reflected skylight with long blown ripples.
  const ripple = sin(q.y.mul(83).add(q.x.mul(119))).mul(.033).add(sin(q.z.mul(239).sub(q.y.mul(32))).mul(.023));
  const rim = normalWorld.dot(eye).abs().oneMinus().clamp(0, 1);
  const sky = eye.negate().reflect(normalWorld).y.add(ripple);
  const streak = smoothstep(.895, .99, sky).add(smoothstep(.062, 0, sky.sub(.52).abs()).mul(.48));
  const foot = smoothstep(-.167, -.192, q.y).add(smoothstep(.039, .071, q.y).mul(.42));
  const edge = rim.mul(1.7).add(foot).clamp(0, 1);
  glass.colorNode = mix(vec3(.09, .47, .26), vec3(.004, .061, .042), edge).mul(diffuse)
    .add(vec3(.57, .98, .83).mul(streak.add(rim.pow(5).mul(.74))).mul(gain));
  glass.opacityNode = edge.mul(.65).add(.13).add(streak.mul(.52)).min(.94);
  const skin = new T.Mesh(shell, glass);
  skin.renderOrder = 12;
  group.add(skin);

  // The outward curl is slightly magnified by the glass. Warp the ink with the same ripples.
  const map = new T.CanvasTexture(paper(id)!);
  map.colorSpace = T.SRGBColorSpace;
  const letter = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
  const bend = ripple.mul(.071).mul(rim.add(.4));
  const ink = texture(map, vec2(uv().y.add(bend), uv().x.oneMinus().add(bend)));
  letter.colorNode = ink.rgb.mul(diffuse).mul(rim.mul(-.57).add(1.42));
  const roll = new T.CylinderGeometry(.032, .033, .203, n, 1, true, -PI, PI * 2).translate(0, -.067, 0);
  group.add(new T.Mesh(roll, letter));
  kit.cylinder(.031, .03, .201, [0, -.167, 0], 'fabric', 0xd2ac70, n);
  const thread = (path: V3[], r: number, tint: number) => kit.add(new T.TubeGeometry(
    new T.CatmullRomCurve3(path.map(p => new T.Vector3(...p))), low ? 14 : 26, r, 6), 'weave', tint);
  for (const h of [-.169, .035]) {
    for (const r of [.019, .026, .031]) kit.add(new T.TorusGeometry(r, .0014, 5, n).rotateX(PI / 2).translate(0, h, 0), 'fabric', 0xf7dfa1);
  }
  for (let j = -1; j <= 1; j++) {
    kit.add(new T.TorusGeometry(.033, .0022, 7, n).rotateX(PI / 2).rotateZ(.075 * j).translate(0, -.078 + j * .004, 0), 'weave', j ? 0x89341f : 0xb55127);
  }
  for (const d of [-1, 1]) {
    thread([[0,-.078,.034],[.016*d,-.063,.037],[.02*d,-.069,.034],[.006*d,-.079,.036],[.011*d,-.093,.036],[.008*d,-.112,.04]], .0022, 0xaa4527);
  }
  kit.add(new T.SphereGeometry(.006, 10, 7).translate(0, -.078, .035), 'weave', 0x752311);
  kit.cylinder(.015, .018, .054, [0, .15, 0], 'wood', 0xd49250, n);
  kit.add(lathe([[.166,.027],[.171,.029],[.177,.028],[.181,.022],[.182,.017]]), 'paint', 0xb52d18);
  for (const [a, l] of [[-.6,.019],[.25,.009],[1.84,.014]]) {
    kit.add(new T.SphereGeometry(1, 9, 7).scale(.004, l, .004).translate(0, .171, .025).rotateY(a), 'paint', 0x9d2316);
  }
  for (const [a, y, r] of [[-.76,-.124,.0029],[.66,-.023,.002],[.93,-.135,.0015],[-.27,.041,.0018]]) {
    kit.add(new T.SphereGeometry(r, 8, 6).scale(1,1.44,1).translate(.056*s(a),y,.056*cos(a)), 'glass', 0xb1f5c7);
  }
  const solid = new T.MeshBasicNodeMaterial();
  const grain = noiseAt(vec2(q.x.add(q.z.mul(.77)), q.y.mul(2)), 14).g.mul(.73).add(.6);
  solid.colorNode = attribute('tint', 'vec3').mul(diffuse).mul(grain);
  group.add(new T.Mesh(kit.merge(), solid));
  return { group, gain };
}
