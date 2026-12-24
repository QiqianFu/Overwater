import * as T from 'three/webgpu';
import { attribute, cameraPosition, float, instanceIndex, normalWorld, positionGeometry, positionLocal, positionWorld, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { Kit } from '../../assets/kit';
import { rng } from '../../spike/geometry';
import { day } from '../../world/daylight';
import type { Heightfield } from '../../world/heightfield';
import { chest, courses, ease } from './route';
import { whale } from './whale';
import { silver } from './silver';
import { anatomy } from './ray';

const V = T.Vector3, { sin: s, cos, PI } = Math;
function fish() {
  const k = new Kit();
  k.add(new T.SphereGeometry(1, 9, 5).scale(.21, .069, .037), 'paint', 0x83bac5);
  k.add(new T.SphereGeometry(1, 8, 3).scale(.176, .016, .045).translate(-.02, .008, 0), 'paint', 0xffc243);
  for (const side of [-1, 1]) {
    k.face([[-.15, 0, 0], [-.31, .082 * side, 0], [-.255, 0, 0]], 'paint', 0xffc644);
    k.add(new T.IcosahedronGeometry(.014).translate(.149, .021, .026 * side), 'paint', 0x132329);
  }
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
  m.colorNode = attribute('tint', 'vec3').mul(day.level.mul(.64).add(.084)).mul(normalWorld.y.mul(.46).add(.68));
  return new T.InstancedMesh(k.merge(), m, 168);
}

function batfish() {
  const k = new Kit();
  k.add(new T.SphereGeometry(1, 18, 12).scale(.32, .346, .082), 'wood', 0xc8d5da);
  for (const side of [-1, 1]) {
    k.face([[-.21, 0, 0], [-.46, side * .136, 0], [-.485, 0, 0]], 'paint', 0xd5ad46);
    k.face([[.22, side * .19, 0], [-.09, side * .53, 0], [-.22, side * .58, 0], [-.24, side * .15, 0]], 'wood', 0x94b2bc);
    k.add(new T.SphereGeometry(.037, 9, 5).translate(.214, .061, side * .055), 'paint', 0xe2c576);
    k.add(new T.SphereGeometry(.026, 8, 5).translate(.216, .061, side * .073), 'paint', 0x04111d);
    k.face([[.17, -.03, side * .072], [-.11, -.13, side * .16], [-.04, -.05, side * .17]], 'paint', 0xffcb48);
  }
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), p = positionGeometry;
  const stripe = p.x.add(p.y.mul(.19)).add(p.y.mul(p.y).mul(.51));
  const ink = smoothstep(.049, .067, stripe.sub(.222).abs()).mul(smoothstep(.065, .09, stripe.add(.016).abs()));
  const pigment = attribute('tint', 'vec3').mul(attribute('mat', 'float').lessThan(.5).select(ink.mul(.95).add(.05), 1));
  m.colorNode = pigment.mul(day.level.mul(.72).add(.14)).mul(normalWorld.y.mul(.31).add(.82));
  return new T.InstancedMesh(k.merge(), m, 4);
}

function grass(field: Heightfield) {
  const k = new Kit(), r = rng(781);
  for (let i = 0; i < 22; i++) {
    const x = r() - .5, z = r() - .5, y = .12 + r() * .27;
    k.face([[x - .014, 0, z], [x + .023, 0, z], [x + .12, y, z + .032]], 'foliage', i % 2 ? 0x647735 : 0x427554);
  }
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
  m.colorNode = attribute('tint', 'vec3').mul(day.level).mul(positionGeometry.y.mul(3.1).add(.27));
  const beds = new T.InstancedMesh(k.merge(), m, 400), o = new T.Object3D();
  for (let j = 0; j < 400; j++) {
    const p = courses[j % 2].getPointAt(.014 + .089 * r()), x = p.x + (r() - .5) * 14, z = p.z + (r() - .5) * 12;
    o.position.set(x, field.at(x, z) - .075, z); o.rotation.y = r() * PI;
    o.scale.setScalar(.73 + r() * .75); o.updateMatrix(); beds.setMatrixAt(j, o.matrix);
  }
  return beds;
}

/** Sunlit dust and suspended sand. Sprites are expanded by the GPU. */
function particles() {
  const clock = uniform(0), elapsed = uniform(0);
  const i = float(instanceIndex), a = i.mul(32.415), f = i.mul(.7548).fract(), b = i.mul(.5698).fract();
  const home = vec3(f, b, i.mul(.3893).fract());
  const place = home.add(vec3(.007, .01, .019).mul(clock)).sub(cameraPosition.div(13)).fract().sub(.5).mul(13).add(cameraPosition);
  const alpha = smoothstep(.5, .05, uv().sub(.5).length());
  const m = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false });
  m.positionNode = place; m.scaleNode = b.mul(.043).add(.009);
  const distance = place.sub(cameraPosition).length();
  m.colorNode = vec3(.27, .95, 1); m.opacityNode = alpha.mul(smoothstep(.45, 1, distance)).mul(smoothstep(6, 3, distance))
    .mul(day.level.mul(-.58).add(.72)).mul(sin(clock.add(a)).mul(.4).add(.6));
  const dust = new T.Sprite(m); dust.count = 540; dust.renderOrder = 12;
  const burst = (bubble: boolean) => {
    const material = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const t = elapsed.sub(f.mul(.94)).max(0), theta = a.add(t.mul(1.6)), r = b.mul(.3).add(t.mul(.083));
    material.positionNode = vec3(theta.cos().mul(r), t.mul(bubble ? .91 : .19).mul(f.add(.53)), sin(theta).mul(r)).add(vec3(0, .45, 0));
    material.scaleNode = b.mul(bubble ? .019 : .14).add(.008);
    const rim = uv().sub(.5).length().sub(.34).abs();
    const opacity = bubble ? smoothstep(.103, .017, rim).mul(.83) : alpha.mul(day.level.mul(.14).add(.068));
    material.colorNode = bubble ? vec3(.6, .91, 1) : vec3(.66, .53, .34); material.opacityNode = opacity.mul(smoothstep(0, .14, t)).mul(smoothstep(2.4, .4, t));
    const sprite = new T.Sprite(material); sprite.count = bubble ? 3 : 9; sprite.position.copy(chest); sprite.renderOrder = 14;
    return sprite;
  };
  return { dust, sand: burst(false), bubbles: burst(true), clock, elapsed };
}

function rays() {
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), clock = uniform(0), p = positionGeometry;
  m.positionNode = positionLocal.add(vec3(0, p.x.mul(p.x).mul(.068).mul(sin(clock.sub(p.x.abs().mul(.33)))), 0));
  m.colorNode = vec3(.021, .053, .075).mul(day.level);
  const school = new T.InstancedMesh(anatomy(0), m, 3);
  return { school, clock };
}

function shafts() {
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending });
  const w = positionWorld;
  const line = uv().x.sub(.5).abs().mul(2);
  m.colorNode = vec3(.47, .91, .99); m.opacityNode = line.oneMinus().pow(3).mul(day.daylight).mul(.042).mul(smoothstep(-21, -11, w.y)).mul(smoothstep(2, 7, w.distance(cameraPosition)));
  const beams = new T.InstancedMesh(new T.PlaneGeometry(1, 24), m, 12), o = new T.Object3D(), r = rng(14);
  for (let i = 0; i < 12; i++) {
    o.position.copy(chest).add(new V(r() * 20 - 10, 10, -6 + r() * 9)); o.rotation.z = -.34;
    o.scale.x = r() * 4 + .45; o.updateMatrix(); beams.setMatrixAt(i, o.matrix);
  }
  beams.renderOrder = 11; return beams;
}

export function life(field: Heightfield, low: boolean) {
  const all = new T.Group(), shoal = fish(), bats = batfish(), others = rays(), grassBed = grass(field), raysOfLight = shafts();
  const { dust, bubbles, sand, clock, elapsed } = particles();
  const visitors = [whale(low), silver(low)];
  all.add(...visitors.map(v => v.group), shoal, bats, others.school, grassBed, dust, bubbles, sand, raysOfLight);
  const r = rng(496), data = Array.from({ length: 168 }, () => [r() - .5, r() - .5, r() - .5, .6 + r() * .84]);
  const o = new T.Object3D();
  const update = (site: number, k: number, t: number, eye: T.Vector3, scene: number, repeat: boolean, out: number) => {
    visitors.forEach((v, i) => {
      v.group.visible = site === i && out > 37 && out < 64;
      if (v.group.visible) v.update(out, eye);
    });
    const course = courses[site], d = eye.distanceTo(chest);
    const station = k < .43 ? .29 : .59, school = course.getPointAt(station);
    const scatter = 1 - ease(3, 17, eye.distanceTo(school));
    const near = d < 32;
    bats.visible = near;
    if (near) {
      for (let j = 0; j < bats.count; j++) {
        const a = t * .27 + j * 1.54, side = j < 2 ? -1 : 1;
        o.position.set(side * (2.36 + (j % 2) * .98 + .81 * cos(a)), 1.56 + .43 * s(a) + (j % 2) * .69, 1.72 + .58 * s(a)).add(chest);
        o.rotation.set(0, Math.atan2(-.58 * cos(a), -side * .81 * s(a)), .19 * cos(a), 'YXZ');
        o.scale.setScalar(.68 + .067 * j); o.updateMatrix(); bats.setMatrixAt(j, o.matrix);
      }
      bats.instanceMatrix.needsUpdate = true;
    }
    grassBed.visible = k < .17; raysOfLight.visible = d < 48;
    elapsed.value = scene - 3.73; clock.value = t;
    bubbles.visible = sand.visible = !repeat && scene > 3.73 && scene < 7.35;
    dust.visible = eye.y < -2; dust.count = low ? 65 : 115;
    shoal.visible = near || eye.distanceTo(school) < 42;
    if (shoal.visible) {
      shoal.count = near ? 14 : low ? 48 : 78;
      const f = course.getTangentAt(station), yaw = Math.atan2(-f.x, -f.z);
      for (let j = 0; j < shoal.count; j++) {
        const [x, y, z, size] = data[j];
        if (near) {
          const a = t * (.25 + .06 * y) + j;
          o.position.copy(chest).add(new V(x * 14 + 1.55 * cos(a), 2.4 + y * 2.13 + .23 * s(a * 2), 1.84 + 1.27 * s(a) + z));
          o.rotation.set(0, -a - PI / 2, .1 * cos(a), 'YXZ');
        } else {
          const side = x > 0 ? 1 : -1;
          o.position.set(x * 11 + side * scatter * 4.3 + s(t * .8 + z), y * 4.7 - .24 + s(t + y * 8) * .4, z * 5 + s(x * 4)).applyAxisAngle(new V(0, 1, 0), yaw).add(school);
          o.rotation.set(0, yaw + .23 * s(t + j) + .44 + (side < 0 ? PI : 0) + scatter * .48, y * .4, 'YXZ');
        }
        o.scale.setScalar(size * (near ? .94 : 1.12)); o.updateMatrix(); shoal.setMatrixAt(j, o.matrix);
      }
      shoal.instanceMatrix.needsUpdate = true;
    }
    const crossing = k < .57 ? .465 : .77, pos = course.getPointAt(crossing);
    others.school.visible = (out < 0 || crossing < .57) && eye.distanceTo(pos) < 48;
    if (others.school.visible) {
      others.clock.value = t * 1.3;
      const f = course.getTangentAt(crossing), yaw = Math.atan2(-f.x, -f.z);
      const drift = 5 * Math.tanh((crossing - k) * course.getLength() / 13);
      for (let j = 0; j < 3; j++) {
        o.position.set(-10 + 5 * j + drift, 2.9 + j * .74, -4 + j * 5.6).applyAxisAngle(new V(0, 1, 0), yaw).add(pos);
        o.rotation.set(.12, yaw + 1.17, .38 * s(t + j), 'YXZ'); o.scale.setScalar(.7 + .091 * j);
        o.updateMatrix(); others.school.setMatrixAt(j, o.matrix);
      }
      others.school.instanceMatrix.needsUpdate = true;
    }
  };
  return { all, update, shoal, others, dust, visitors };
}
