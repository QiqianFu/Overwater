import { offline } from '../../world/offline';
import * as THREE from 'three/webgpu';
import { attribute, cameraViewMatrix, float, hash, instanceIndex, mix, positionGeometry, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { CAMERA_ONLY } from '../../world/chunks';
import { day } from '../../world/daylight';
import type { TimeOfDay } from '../../world/settings';
import type { CollisionWorld } from '../../world/physics';
import type { Buggy } from './vehicle';

type F = Node<'float'>; type V3 = Node<'vec3'>;
const MARKS = 640, PUFFS = 56, PIECE = 0.42, KEEP = 90;

/** Copies of a quad whose data the CPU writes once, when a copy is born; the shader does the rest. */
function ring(count: number, size: Record<string, number>) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv')); g.instanceCount = count;
  const a = Object.fromEntries(Object.entries(size).map(([k, n]) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(count * n).fill(n === 4 ? -1e4 : 0), n); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return [k, b]; }));
  let next = 0;
  return { g, put(values: Record<string, number[]>) { for (const [k, v] of Object.entries(values)) { a[k].set(v, next * v.length); a[k].addUpdateRange(next * v.length, v.length); a[k].needsUpdate = true; } next = (next + 1) % count; } };
}

/** Wheel tracks in the sand, and the sand that the rear wheels throw up. Two draw calls while anything of them is left. */
export class Trail {
  readonly group = new THREE.Group();
  private now = uniform(0); private clock = 0;
  private marks = ring(MARKS, { place: 4, turn: 4 }); private puffs = ring(PUFFS, { place: 4, flight: 4 });
  private last = [NaN, 0, 0, 0]; private owed = 0; private seed = 1; private markMesh: THREE.Mesh; private puffMesh: THREE.Mesh; private marked = -1e3; private puffed = -1e3;

  constructor(private physics: CollisionWorld, _t?: TimeOfDay) {
    const place = attribute<'vec4'>('place', 'vec4'), turn = attribute<'vec4'>('turn', 'vec4'), age = this.now.sub(place.w) as unknown as F;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide });
    // `turn`: direction along the track, half the length, and the slope
    const p = positionGeometry, along = p.y.mul(turn.z).mul(2), across = p.x.mul(0.15);
    m.positionNode = vec3(place.x.add(turn.x.mul(along)).add(turn.y.mul(across)), place.y.add(turn.w.mul(along)), place.z.add(turn.y.mul(along)).sub(turn.x.mul(across)));
    // dark grooves of the tread between two pushed-up edges
    const u = uv().x, groove = u.sub(0.5).abs(), tread = uv().y.mul(9).add(groove.mul(3)).fract().sub(0.5).abs().mul(2);
    m.colorNode = mix(vec3(0.24, 0.19, 0.13), vec3(0.8, 0.72, 0.6), smoothstep(0.3, 0.48, groove)) as unknown as V3;
    m.opacityNode = smoothstep(0.5, 0.2, groove).mul(tread.mul(0.6).add(0.4)).mul(0.24).mul(smoothstep(KEEP, KEEP * 0.4, age));
    this.markMesh = new THREE.Mesh(this.marks.g, m);

    const flight = attribute<'vec4'>('flight', 'vec4'), old = this.now.sub(place.w) as unknown as F, life = float(0.95), k = old.div(life).clamp(0, 1), d = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const at = vec3(place.x, place.y, place.z).add(vec3(flight.x, flight.y, flight.z).mul(old.mul(float(1).sub(k.mul(0.45))))).add(vec3(0, old.mul(old).mul(-0.55), 0)), size = k.sqrt().mul(0.8).add(0.1).mul(old.lessThan(life).select(float(1), float(0)));
    const column = (i: number) => (cameraViewMatrix as unknown as { element(i: number): Node<'vec4'> }).element(i), right = vec3(column(0).x, column(1).x, column(2).x), up = vec3(column(0).y, column(1).y, column(2).y);
    d.positionNode = at.add(right.mul(p.x.mul(size))).add(up.mul(p.y.mul(size)));
    const light = day.sunLight.add(day.skyLight).mul(0.16), r = uv().sub(0.5).length();
    d.colorNode = vec4(vec3(0.93, 0.85, 0.7).mul(light).mul(hash(instanceIndex).mul(0.2).add(0.9)), 1);
    d.opacityNode = smoothstep(0.5, 0.05, r).mul(float(1).sub(k).pow(1.4)).mul(flight.w).mul(offline.on ? 0.4 : 1); // at 4K the single puffs would be seen
    this.puffMesh = new THREE.Mesh(this.puffs.g, d);
    for (const o of [this.markMesh, this.puffMesh]) { o.frustumCulled = false; o.layers.set(CAMERA_ONLY); this.group.add(o); }
    this.markMesh.renderOrder = 1; this.puffMesh.renderOrder = 12;
  }

  private random() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  /** `v`: the vehicle that leaves a trail, or null. */
  update(dt: number, v: Buggy | null) {
    this.clock += dt; this.now.value = this.clock;
    if (v && (v.footing === 'path' || v.footing === 'soft')) {
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw), rx = v.position.x - s * 0.99, rz = v.position.z - c * 0.99, [lx, lz] = this.last, d = Math.hypot(rx - lx, rz - lz);
      if (!(d < 3)) { this.last[0] = rx; this.last[1] = rz; }
      else if (d > PIECE) {
        const ux = (rx - lx) / d, uz = (rz - lz) / d;
        for (const side of [-0.533, 0.533]) {
          const x0 = lx - uz * side, z0 = lz + ux * side, x1 = rx - uz * side, z1 = rz + ux * side, y0 = this.physics.ground.at(x0, z0), y1 = this.physics.ground.at(x1, z1);
          if (v.position.y - (y0 + y1) / 2 < 0.05) this.marks.put({ place: [(x0 + x1) / 2, (y0 + y1) / 2 + 0.012, (z0 + z1) / 2, this.clock], turn: [ux, uz, d * 0.51, (y1 - y0) / d] });
        }
        this.last[0] = rx; this.last[1] = rz; this.marked = this.clock;
      }
      // dust needs speed; loose sand flies earlier
      const a = Math.abs(v.speed), fast = v.footing === 'soft' ? Math.max(0, a - 0.9) * 9 : Math.max(0, a - 2.6) * 9; this.owed += fast * dt;
      for (; this.owed >= 1; this.owed--) {
        const side = this.random() < 0.5 ? -0.53 : 0.53, back = -Math.sign(v.speed), j = this.random() - 0.5;
        this.puffs.put({ place: [rx + c * side + s * back * 0.2, v.position.y + 0.06, rz - s * side + c * back * 0.2, this.clock - this.random() * dt], flight: [s * back * (0.2 + a * 0.1) + c * j * 0.8, 0.5 + 0.5 * this.random(), c * back * (0.2 + a * 0.1) - s * j * 0.8, 0.2 + Math.min(0.22, a * 0.045)] });
        this.puffed = this.clock;
      }
    } else this.last[0] = NaN;
    this.markMesh.visible = this.clock - this.marked < KEEP; this.puffMesh.visible = this.clock - this.puffed < 1.2;
  }

  /** Draws everything once while loading, so that no shader is compiled during the first drive. */
  warm(on: boolean) { this.marked = this.puffed = on ? this.clock : -1e3; this.markMesh.visible = this.puffMesh.visible = on; }
}
