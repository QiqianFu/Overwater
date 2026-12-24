import * as THREE from 'three/webgpu';
import { float, normalWorld, cameraPosition, positionWorld, vec3, vec4 } from 'three/tsl';
import { movingParts, steeringHub, wheelRadius } from '../../assets/buggy';
import { day } from '../../world/daylight';
import { CAMERA_ONLY, MIRRORED } from '../../world/chunks';
import type { SkyColor } from '../../world/materials';
import { bakeSurface, keepSurface } from '../../world/materials';
import { buildDriver } from './driver';
import type { Buggy } from './vehicle';

/** A run of corners of a finished model as a geometry of its own, moved so that `pivot` is its origin. */
function slice(g: THREE.BufferGeometry, runs: [number, number][], pivot = [0, 0, 0]) {
  const out = new THREE.BufferGeometry(), count = runs.reduce((n, [, c]) => n + c, 0);
  for (const name of ['position', 'normal', 'tint', 'mat']) {
    const a = g.getAttribute(name), v = new Float32Array(count * a.itemSize); let at = 0;
    for (const [start, n] of runs) { v.set((a.array as Float32Array).subarray(start * a.itemSize, (start + n) * a.itemSize), at); at += n * a.itemSize; }
    out.setAttribute(name, new THREE.BufferAttribute(v, a.itemSize));
  }
  keepSurface(out); return out.translate(-pivot[0], -pivot[1], -pivot[2]);
}

/** The finest model of a buggy, taken apart so that it can move. It replaces the parked model near the camera. */
export class Rig {
  readonly group = new THREE.Group();
  readonly casters: THREE.Mesh[];
  private body = new THREE.Group(); private frame = new THREE.Group(); private wheels: THREE.Mesh[] = []; private steering = new THREE.Mesh(); private driver: THREE.Mesh; private shade: THREE.Mesh; private figure: THREE.Mesh;
  private tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), steeringHub.tilt); private q = new THREE.Quaternion(); private z = new THREE.Vector3(0, 0, 1); private y = new THREE.Vector3(0, 1, 0); private x = new THREE.Vector3(1, 0, 0);

  constructor(parked: THREE.LOD, sky: SkyColor, lamps: number) {
    const mesh = parked.levels[0].object as THREE.Mesh, g = mesh.geometry, material = mesh.material as THREE.Material, parts = movingParts(2), all = g.getAttribute('position').count;
    const still: [number, number][] = []; let from = 0; for (const p of parts) { if (p.start > from) still.push([from, p.start - from]); from = p.start + p.count; } still.push([from, all - from]);
    // the pane of the half screen is opaque in the shared material; from the seats one looks through it
    const add = (geometry: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, layer = MIRRORED) => { const o = new THREE.Mesh(geometry, m); o.layers.set(layer); o.receiveShadow = true; parent.add(o); bakeSurface(geometry); return o; };
    add(slice(g, still), material, this.body);
    for (const p of parts) {
      if (p.name === 'wheel') { const w = add(slice(g, [[p.start, p.count]], p.pivot), material, this.frame); w.position.set(...p.pivot); this.wheels.push(w); }
      else if (p.name === 'steering') { const s = slice(g, [[p.start, p.count]], p.pivot).applyQuaternion(this.tilt.clone().invert()); this.steering = add(s, material, this.body, CAMERA_ONLY); this.steering.position.set(...p.pivot); }
      else {
        const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), view = positionWorld.sub(cameraPosition).normalize(), n = normalWorld, r = view.reflect(n), f = float(1).sub(view.dot(n).abs().clamp(0, 1)).pow(5).mul(0.9).add(0.05);
        m.colorNode = sky(vec3(r.x, r.y.abs(), r.z).normalize() as unknown as Parameters<SkyColor>[0]); m.opacityNode = f; m.fog = false;
        add(slice(g, [[p.start, p.count]]), m, this.body, CAMERA_ONLY).renderOrder = 11;
      }
    }
    this.driver = add(buildDriver(), material, this.body);
    if (lamps > 0) { // the lenses glow as strongly as the lamps of the resort
      const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec4(vec3(1, 0.93, 0.78).mul(day.lamps.mul(3)), 1);
      for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.205, 0.056, 0.02).translate(s * 0.357, 0.617, 1.748), m, this.body);
    }
    this.group.add(this.body, this.frame);
    // whole and unlit by itself: the shadow does not show whether the wheels turn
    this.shade = new THREE.Mesh(g, material); this.figure = new THREE.Mesh(this.driver.geometry, material); this.casters = [this.shade, this.figure];
    for (const m of this.casters) { m.castShadow = true; m.matrixAutoUpdate = false; m.layers.enableAll(); }
  }

  /** Puts everything where the vehicle is. */
  follow(v: Buggy, driver: boolean) {
    const { body, frame } = this; this.driver.visible = driver;
    body.position.copy(v.bodyAt); body.quaternion.copy(v.body); v.shown(frame.position); frame.quaternion.copy(v.ground);
    this.wheels.forEach((w, i) => {
      // the model lists the left side last: x < 0, rear then front; x > 0, rear then front
      const k = [0, 2, 1, 3][i]; w.position.y = wheelRadius; w.quaternion.identity();
      if (k > 1) w.quaternion.setFromAxisAngle(this.y, v.steer);
      w.quaternion.multiply(this.q.setFromAxisAngle(this.x, v.spin));
    });
    this.steering.quaternion.copy(this.tilt).multiply(this.q.setFromAxisAngle(this.z, -v.steer * 5.5));
    body.updateMatrixWorld(true); this.shade.matrixWorld.copy(body.matrixWorld); this.figure.matrixWorld.copy(body.matrixWorld); this.casters.length = driver ? 2 : 1; if (driver) this.casters[1] = this.figure;
  }
}
