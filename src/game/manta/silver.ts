import * as T from 'three/webgpu';
import { attribute, cameraPosition, normalGeometry, positionGeometry, positionWorld, sin, smoothstep, uniform, varying, vec3 } from 'three/tsl';
import { Kit } from '../../assets/kit';
import { rng } from '../../spike/geometry';
import { day } from '../../world/daylight';
import { sample } from './route';

function scad(level: number) {
  const k = new Kit();
  k.add(new T.SphereGeometry(1, [5, 7, 10][level], [3, 4, 6][level]).scale(.23, .069, .042), 'paint', 0xbbd4db);
  for (const side of [-1, 1]) {
    k.face([[-.174, 0, 0], [-.35, .091 * side, 0], [-.255, 0, 0]], 'paint', 0x6c939b);
    if (level) {
      k.face([[-.16, .045 * side, 0], [.022, .091 * side, 0], [.085, .054 * side, 0]], 'paint', 0x548193);
      k.face([[.14, .016, .036 * side], [.163, .026, .036 * side], [.176, .01, .036 * side], [.156, 0, .036 * side]], 'paint', 0x001221);
    }
  }
  const mesh = k.merge(), school = new T.InstancedBufferGeometry();
  for (const name of ['position', 'normal', 'tint']) school.setAttribute(name, mesh.getAttribute(name));
  return school;
}

export function silver(low: boolean) {
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), clock = uniform(0);
  const count = low ? 245 : 390, data = new Float32Array(count * 4), r = rng(532);
  for (let i = 0; i < count; i++) {
    const h = r() * 16 - 9;
    const angle = h * .74 + r() * 3.6 + (i % 4 ? 0 : Math.PI);
    data.set([angle, h, 1.39 + 2.37 * r() + .68 * Math.sin(h * .95), 1.08 + .54 * r()], i * 4);
  }
  const ring = new T.InstancedBufferAttribute(data, 4), orbit = attribute('orbit', 'vec4');
  const a = orbit.x.add(clock.mul(.38)), c = a.cos(), s = a.sin();
  // The front of the spiral reacts first, leaving a lane above and below the wings.
  const x = c.mul(orbit.z), z = s.mul(orbit.z), wave = sin(orbit.x.mul(2.35).add(clock.mul(1.3)));
  const h = orbit.y.add(wave.mul(.35)), side = orbit.y.sign();
  const t = clock.sub(x.mul(.21)).sub(z.mul(.13)), part = smoothstep(-5.2, -1.1, t).mul(smoothstep(4, 1.4, t)).mul(smoothstep(6.7, 0, h.abs()));
  const lift = part.mul(side).mul(wave.mul(.42).add(3.96)), pitch = wave.mul(.18).add(lift.mul(.16).mul(t.negate().tanh()));
  const p = positionGeometry, tail = smoothstep(-.12, -.35, p.x).mul(sin(clock.mul(11).add(orbit.x.mul(7)))).mul(.043);
  const turn = (q: T.Node<'vec3'>) => {
    const u = q.x.mul(pitch.cos()).sub(q.y.mul(pitch.sin())), v = q.y.mul(pitch.cos()).add(q.x.mul(pitch.sin()));
    return vec3(q.z.mul(c).sub(u.mul(s)), v, q.z.mul(s).add(u.mul(c)));
  };
  m.positionNode = turn(vec3(p.x, p.y, p.z.add(tail))).mul(orbit.w).add(vec3(x.add(h.mul(.26)), h.add(lift).sub(part.oneMinus().mul(1.16)), z));
  const n = varying(turn(normalGeometry)).normalize(), view = cameraPosition.sub(positionWorld).normalize();
  const flash = n.dot(view.add(day.sun).normalize()).abs().pow(16).mul(.99);
  const blue = smoothstep(.001, .056, p.y).mul(-.9).add(1);
  const band = smoothstep(.014, 0, p.y.add(.004).abs()).mul(.67);
  const shine = n.dot(view).abs().mul(.55).add(.45).mul(n.y.mul(.29).add(.78));
  const gleam = varying(wave.mul(.5).add(.5).pow(3)).mul(1.05);
  m.colorNode = attribute('tint', 'vec3').mul(blue.add(band)).mul(shine).mul(vec3(.75, .94, 1))
    .mul(flash.add(gleam).add(.74).mul(day.level).add(.041));
  const group = new T.Group(), levels = [0, 1, 2].map(i => {
    const g = scad(i); g.setAttribute('orbit', ring); g.instanceCount = count;
    return new T.Mesh(g, m);
  });
  group.add(...levels);
  group.position.copy(sample(1, 52.9, false).p);
  function update(seconds: number, eye: T.Vector3) {
    clock.value = seconds - 52.9;
    const d = group.position.distanceTo(eye), level = d < (low ? 8 : 14) ? 2 : d < 26 ? 1 : 0;
    levels.forEach((o, i) => o.visible = i === level);
  }
  return { group, levels, update };
}
