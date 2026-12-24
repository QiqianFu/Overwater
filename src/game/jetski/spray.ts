import * as T from 'three/webgpu';
import { attribute, mix, cameraViewMatrix, float, hash, instanceIndex, positionGeometry, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { CAMERA_ONLY } from '../../world/chunks';
import { day } from '../../world/daylight';
import { noiseAt } from '../../world/noise';
import { seaHeightN, seaStrength, seaTime, ss } from '../../world/water/surf';
import { swellN } from '../../world/water/swellNodes';
import type { Ride } from './circuit';
import { CG, limit } from './hull';

const { sin, cos } = Math;

/** A rolling buffer of births. Only the newly emitted streaks and droplets
 * cross the bus. Motion, expansion and fading are evaluated on the GPU. */
function pool(n: number, foam: boolean) {
  const geometry = new T.InstancedBufferGeometry(), quad = new T.PlaneGeometry(1, 1, foam ? 6 : 1, 1);
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.attributes.position); geometry.setAttribute('uv', quad.attributes.uv);
  const buffer = () => new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage);
  const at = buffer(), velocity = buffer(); at.array.fill(-1000);
  geometry.setAttribute('birth', at); geometry.setAttribute('motion', velocity); geometry.instanceCount = n;
  const mat = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true });
  const mesh = new T.Mesh(geometry, mat); mesh.layers.set(CAMERA_ONLY); mesh.frustumCulled = false; mesh.renderOrder = foam ? 12 : 13;
  let i = 0, dirty = 0;
  return {
    mesh, mat, put(x: number, y: number, z: number, t: number, a: number, b: number, c: number, d: number) {
      at.setXYZW(i, x, y, z, t); velocity.setXYZW(i, a, b, c, d);
      i = (i + 1) % n; dirty++;
    }, send() {
      if (!dirty) return;
      // At most two contiguous ranges even in a hard landing.
      const start = (i - dirty % n + n) % n;
      for (const b of [at, velocity]) {
        if (dirty >= n) b.addUpdateRange(0, n * 4);
        else {
          b.addUpdateRange(start * 4, Math.min(n - start, dirty) * 4);
          if (start + dirty > n) b.addUpdateRange(0, i * 4);
        }
        b.needsUpdate = true;
      }
      dirty = 0;
    }, clear() { at.array.fill(-1000); dirty = n; }
  };
}

function contact(height: typeof seaHeightN) {
  const geo = new T.InstancedBufferGeometry(), quad = new T.PlaneGeometry(1, 1, 6, 12);
  geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv);
  const frame = new T.InstancedBufferAttribute(new Float32Array(20), 4), drive = new T.InstancedBufferAttribute(new Float32Array(10), 2);
  geo.setAttribute('frame', frame); geo.setAttribute('drive', drive);
  const mat = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true });
  const q = attribute('frame', 'vec4'), v = attribute('drive', 'vec2'), p = positionGeometry;
  const x = q.x.add(q.z.mul(p.x).mul(2.3)).add(q.w.mul(p.y).mul(4.7));
  const z = q.y.sub(q.w.mul(p.x).mul(2.3)).add(q.z.mul(p.y).mul(4.7));
  mat.positionNode = vec3(x, height(vec3(x, 0, z).xz, float(.35)).add(.016), z);
  const f = uv().sub(.5), ripple = noiseAt(f, 1.4);
  const r = f.mul(vec3(3.85, 2.98, 0).xy).length(), edge = r.add(ripple.g.mul(.14));
  const white = ss(.19, .045, edge.sub(1.1).abs()).mul(ss(.28, .76, ripple.r)).mul(v.x.mul(.81).add(.11));
  mat.colorNode = mix(vec3(.001, .022, .031), day.light.mul(1.38), white);
  mat.opacityNode = ss(1.68, .92, r).mul(.53).add(white.mul(.56)).saturate().mul(v.y);
  const mesh = new T.Mesh(geo, mat); mesh.layers.set(CAMERA_ONLY); mesh.frustumCulled = false; mesh.renderOrder = 11;
  return {
    mesh, update(ride: Ride) {
      geo.instanceCount = ride.field.length;
      for (const { boat: b, id } of ride.field) {
        frame.setXYZW(id, b.x, b.z, cos(b.yaw), sin(b.yaw));
        drive.setXY(id, Math.min(1, b.speed / 17), Math.max(.18, 1 - b.airborne * 7));
      }
      frame.needsUpdate = drive.needsUpdate = true;
    }
  };
}

/** Continuous sheets close to the hull, before they break up into droplets.
 * Two curtains peel off the bow, a narrower arch rises from the nozzle. */
function fans(height: typeof seaHeightN) {
  const geo = new T.InstancedBufferGeometry(), points: number[] = [], indices: number[] = [];
  for (const side of [-1, 0, 1]) for (let i = 0; i <= 14; i++) for (let j = 0; j <= 5; j++) {
    const k = points.length / 3;
    points.push(i / 14, j / 5, side);
    if (i && j) indices.push(k - 7, k - 6, k, k - 7, k, k - 1);
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3)); geo.setIndex(indices);
  const frame = new T.InstancedBufferAttribute(new Float32Array(20), 4), drive = new T.InstancedBufferAttribute(new Float32Array(20), 4);
  geo.setAttribute('frame', frame); geo.setAttribute('drive', drive);
  const mat = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true });
  const q = attribute('frame', 'vec4'), v = attribute('drive', 'vec4');
  const u = positionGeometry.x, f = positionGeometry.y, s = positionGeometry.z, jet = s.equal(0);
  const arch = u.mul(u.oneMinus()).mul(4);
  const along = jet.select(u.mul(5.7).add(1.49), u.mul(4.2).sub(.87));
  const beam = s.mul(u.mul(.65).add(.48).add(f.mul(arch).mul(v.x.add(v.y).mul(.45))));
  const side = jet.select(f.sub(.5).mul(u.mul(1.1).add(.12)).add(u.mul(v.z)), beam);
  const x = q.x.add(q.z.mul(side)).add(q.w.mul(along)), z = q.y.sub(q.w.mul(side)).add(q.z.mul(along));
  const h = jet.select(f.sub(.5).abs().mul(-.8).add(.84), f.mul(v.y.mul(.78).add(.42)));
  const y = height(vec2(x, z), float(.4)).add(h.mul(arch).mul(v.x)).add(.011);
  mat.positionNode = vec3(x, y, z);
  const flow = vec2(u.mul(1.9).sub(seaTime.mul(3.6)), f.mul(.52).add(s.mul(.33)));
  const spray = noiseAt(flow, 1);
  const rim = f.sub(.5).abs().mul(2);
  const alpha = ss(1.12, .16, rim.add(spray.r.mul(.53)).sub(.23)).mul(ss(.08, .78, spray.g));
  mat.opacityNode = alpha.mul(ss(1, .46, rim)).mul(.79).mul(ss(.94, .41, u)).mul(ss(0, .16, u)).mul(v.x).mul(jet.select(v.w.max(0), v.w.abs()));
  mat.colorNode = vec4(day.light.mul(vec3(.84, 1, 1)).mul(1.35).add(.055), 1);
  const mesh = new T.Mesh(geo, mat); mesh.layers.set(CAMERA_ONLY); mesh.frustumCulled = false; mesh.renderOrder = 13;
  return {
    mesh, update(ride: Ride) {
      geo.instanceCount = ride.field.length;
      for (const { boat: b, id } of ride.field) {
        frame.setXYZW(id, b.x, b.z, cos(b.yaw), sin(b.yaw));
        drive.setXYZW(id, limit(b.speed / 20, 0, 1), b.slam, -b.steer * 1.12, (b.dry ? -1 : 1) * Math.max(0, 1 - b.airborne * 12));
      }
      frame.needsUpdate = drive.needsUpdate = true;
    },
  };
}

export function spray(level: number, race = false) {
  const height: typeof seaHeightN = race ? (p, spacing) => swellN(p, seaTime, spacing).y.mul(seaStrength) : seaHeightN;
  const waterline = contact(height), sprayFan = fans(height);
  const scale = [.52, 1, 1.45, 1.45][level], foam = pool(race || level > 2 ? 360 : 100, true), drops = pool(Math.floor(scale * (race || level > 2 ? 1550 : 750)), false);
  const clock = uniform(0), birth = attribute('birth', 'vec4'), vel = attribute('motion', 'vec4');
  const age = clock.sub(birth.w).max(0), p = positionGeometry, noise = hash(instanceIndex);
  {
    const k = age.div(2.55).saturate(), width = k.mul(9).add(1.16).mul(vel.z).mul(p.x);
    const length = p.y.mul(vel.w);
    const x = birth.x.add(vel.x.mul(width)).add(vel.y.mul(length)), z = birth.z.sub(vel.y.mul(width)).add(vel.x.mul(length));
    // The foam has no momentum feedback on the sea. Each vertex rides the same swells.
    const y = height(vec3(x, 0, z).xz, float(.5));
    foam.mat.positionNode = vec3(x, y.add(.052), z);
    const a = uv().x.sub(.5).abs().mul(2), pattern = noiseAt(uv().mul(.56).add(noise), 1);
    const stripe = ss(.99, .59, a).mul(a.sub(.72).abs().mul(-3).add(1).max(.18));
    foam.mat.opacityNode = ss(1, .08, k).mul(ss(1, .64, a)).mul(stripe.add(k.oneMinus().mul(.27))).mul(ss(0, .17, uv().y)).mul(ss(1, .83, uv().y))
      .mul(ss(.23, .78, pattern.r.add(pattern.g.mul(.15)))).mul(vel.z).mul(.62);
    foam.mat.colorNode = vec4(day.light.mul(vec3(.71, 1, 1)).add(.045), 1);
  }
  {
    const k = age.div(.72).saturate(), t = age.min(.72);
    const centre = birth.xyz.add(vel.xyz.mul(t.mul(k.mul(-.29).add(1)))).sub(vec3(0, t.mul(t).mul(5.2), 0));
    const size = vel.w.mul(k.mul(1.6).add(.65)).mul(k.lessThan(1).select(1, 0));
    const col = (i: number) => (cameraViewMatrix as unknown as { element(i: number): T.Node<'vec4'> }).element(i);
    const side = vec3(col(0).x, col(1).x, col(2).x), up = vec3(col(0).y, col(1).y, col(2).y);
    drops.mat.positionNode = centre.add(side.mul(p.x.mul(size).mul(.56))).add(up.mul(p.y.mul(size))).add(vel.xyz.mul(p.y.mul(size).mul(.026)));
    const f = uv().sub(.5).length(), a = noiseAt(uv().mul(.8).add(noise), 1);
    drops.mat.colorNode = vec4(day.light.mul(noise.mul(.46).add(1.08)).add(.056), 1);
    drops.mat.opacityNode = ss(.5, .04, f).mul(k.oneMinus()).mul(ss(.13, .78, a.g)).mul(.61);
  }
  let time = 0, seed = 19;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const streams = Array.from({ length: 5 }, () => ({ owed: 0, x: NaN, z: NaN }));
  return {
    meshes: [waterline.mesh, foam.mesh, sprayFan.mesh, drops.mesh],
    reset() { foam.clear(); drops.clear(); for (const s of streams) s.x = NaN; },
    update(ride: Ride, dt: number) {
      time += dt; clock.value = time; waterline.update(ride); sprayFan.update(ride);
      for (const { boat: b, id } of ride.field) {
        const s = sin(b.yaw), c = cos(b.yaw), v = limit(b.speed / 22, 0, 1), blast = b.slam;
        if (v < .06 && blast === 0) continue;
        const distance = Math.hypot(b.x - ride.me.boat.x, b.z - ride.me.boat.z);
        if (distance > 110) continue;
        const a = streams[id], x = b.x + s * 1.44, z = b.z + c * 1.44;
        if (!b.dry && !(Math.hypot(a.x - x, a.z - z) < 1.05)) {
          foam.put(x, 0, z, time, c, s, .4 + .6 * v, 2.28); a.x = x; a.z = z;
        }
        if (b.airborne > .023) continue;
        a.owed += Math.min(.05, dt) * (v * 685 + blast * 1450) * scale * (id ? distance > 36 ? .28 : .71 : 1);
        while (a.owed >= 1) {
          a.owed--;
          const direction = rand() < .5 ? -1 : 1, jet = !b.dry && rand() < .39, near = !id && rand() < .029;
          const along = jet ? 1.52 : -.95 + rand() * 1.12, lateral = direction * (jet ? .075 : .47);
          const side = direction * (jet ? rand() * 1.6 : near ? -1.5 * rand() : 1 + rand() * (4 + blast * 5)) * v;
          const up = near ? 6 + rand() * 3 : (jet ? 3.1 : 1.1) + rand() * (jet ? 3.9 : 2.65 + blast * 4.4);
          const drift = near ? .89 : jet ? -.08 : .52 + rand() * .32;
          const size = near ? .008 + rand() * .019 : rand() < .61 ? .012 + rand() * .026 : .05 + rand() * .093;
          drops.put(b.x + s * along + c * lateral, b.y - CG + .025 - along * b.pitch + lateral * b.roll, b.z + c * along - s * lateral, time - rand() * dt,
            b.vx * drift + c * side, up * v, b.vz * drift - s * side, size);
        }
      }
      foam.send(); drops.send();
    },
  };
}
