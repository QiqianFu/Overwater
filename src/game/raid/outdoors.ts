/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CAMERA_ONLY, MIRRORED } from '../../world/chunks';
import type { Collider } from '../../world/physics';
import type { Game } from '../game';
import type { Spot } from './state';
import type { Chest } from './types';
import { BARRIERS, type Barrier } from './zone';

type N = any;
const { cameraPosition, float, fract, fwidth, instanceIndex, mix, positionLocal, positionWorld, sin, smoothstep, storage, time, uv, vec3, vec4 } = TSL as N;

/** Metres within which a chest is drawn at all. In the dark nobody would see it from further away. */
const SEEN = 32;
export interface GroundChest { spot: Spot; chest: Chest; /** Front edge of the lid. */ at: THREE.Vector3 }

/** A sheet of light across a bridge: a fine lattice that drifts upwards, brightest at the foot and along the rim, gone at the top. Close to it only what lies right before the eyes stays bright, so that one looks through. */
function screen({ width: w, height: h }: Barrier) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); m.fog = false;
  const x: N = positionLocal.x, y: N = positionLocal.y, away: N = positionWorld.sub(cameraPosition).length(), up: N = y.div(h).clamp(0, 1), side: N = float(w / 2).sub(x.abs());
  const line = (v: N): N => { const u: N = fract(v), d: N = u.min(u.oneMinus()), s: N = fwidth(v); return smoothstep(s.mul(1.3).add(0.03), s.mul(0.25), d).mul(smoothstep(0.42, 0.16, s)); };
  const drift: N = y.sub(time.mul(0.07)), net: N = line(x.add(drift).div(0.42)).max(line(x.sub(drift).div(0.42))), breath: N = sin(time.mul(1.1).sub(y.mul(1.7))).mul(0.12).add(0.88);
  const foot: N = up.mul(-5).exp(), rim: N = smoothstep(0.09, 0.015, side).max(smoothstep(0.06, 0.012, y)), top: N = smoothstep(1, 0.45, up), near: N = mix(float(1.15), float(0.55), smoothstep(5, 1.4, away));
  const glow: N = net.mul(0.085).add(foot.mul(0.13)).add(0.03).mul(near).add(rim.mul(0.26)).mul(top).mul(breath);
  m.colorNode = vec4(vec3(0.42, 0.86, 0.95).mul(glow), 1); return m;
}

/** Most chests on the ground at once. */
const MOST = 18;
/** A faint glint of the brass on the locks of closed chests, one draw call for all: it tells them from the dark within some ten metres and is gone further away. `w` of a place is its strength. */
function gleam(places: THREE.StorageBufferAttribute) {
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); m.fog = false; const at: N = storage(places, 'vec4', MOST).toReadOnly().element(instanceIndex), away: N = at.xyz.sub(cameraPosition).length();
  m.positionNode = at.xyz; m.scaleNode = float(0.62); const r: N = uv().sub(0.5).length().mul(2), soft: N = r.oneMinus().max(0), beat: N = sin(time.mul(1.7).add(at.x)).mul(0.22).add(0.78);
  m.colorNode = vec4(vec3(1, 0.6, 0.2).mul(soft.pow(2).mul(0.05).add(soft.pow(18).mul(0.3))).mul(beat).mul(smoothstep(13, 7, away)).mul(smoothstep(0.9, 2.6, away).mul(0.75).add(0.25)).mul(at.w), 1);
  const s = new THREE.Sprite(m); (s as unknown as { count: number }).count = MOST; s.frustumCulled = false; s.renderOrder = 11; s.layers.set(CAMERA_ONLY); return s;
}

/** What a raid puts on the island: chests on the ground, and the screens before the part that is shut. All of it is made behind the dark screen and taken away again. */
export class Outdoors {
  readonly chests: GroundChest[] = []; readonly group = new THREE.Group();
  private colliders: Collider[] = []; private crate = new THREE.BoxGeometry(0.66, 0.46, 0.44).translate(0, 0.23, 0); private screens: { mesh: THREE.Mesh; wall: THREE.BufferGeometry }[] = [];
  private places = new THREE.StorageBufferAttribute(new Float32Array(MOST * 4), 4);
  constructor(private game: Game, private make: () => Chest) { this.group.name = 'raid outdoors'; this.group.visible = false; game.ctx.scene.add(this.group); }

  /** Call it after the guards have worked out their ways, or these would lead around the chests of one raid for good. */
  start(spots: readonly Spot[]) {
    this.stop(); const { physics } = this.game.ctx.world;
    if (!this.screens.length) this.group.add(gleam(this.places)); if (!this.screens.length) for (const b of BARRIERS) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(b.width, b.height).translate(0, b.height / 2, 0), screen(b)); mesh.position.set(...b.at); mesh.rotation.y = b.yaw; mesh.layers.set(MIRRORED); mesh.renderOrder = 10; this.group.add(mesh);
      this.screens.push({ mesh, wall: new THREE.BoxGeometry(b.width + 0.5, b.height + 1, 0.24).translate(0, b.height / 2, 0) }); // a little wider than it looks: nobody squeezes past on the edge
    }
    this.group.visible = true; for (const { mesh, wall } of this.screens) { mesh.updateMatrixWorld(true); this.colliders.push(physics.add(wall, mesh.matrixWorld)); }
    for (const spot of spots) {
      const chest = this.make(), o = chest.object; o.position.set(spot.x, spot.y, spot.z); o.rotation.set(spot.tilt ?? 0, spot.yaw, 0, 'YXZ'); o.traverse((c) => { c.layers.set(CAMERA_ONLY); }); this.group.add(o); o.updateMatrixWorld(true);
      this.colliders.push(physics.add(this.crate, o.matrixWorld)); this.chests.push({ spot, chest, at: new THREE.Vector3(0, 0.36, 0.2).applyMatrix4(o.matrixWorld) });
    }
    const a = this.places.array as Float32Array, p = new THREE.Vector3(); a.fill(0); this.chests.forEach(({ chest }, i) => { p.set(0, 0.27, 0.25).applyMatrix4(chest.object.matrixWorld).toArray(a, i * 4); a[i * 4 + 3] = 1; }); this.places.needsUpdate = true;
  }
  /** The lock of an opened chest gleams no more. */
  opened(id: string) { const i = this.chests.findIndex((c) => c.spot.id === id); if (i >= 0) { this.places.array[i * 4 + 3] = 0; this.places.needsUpdate = true; } }
  stop() { const { physics } = this.game.ctx.world; for (const c of this.colliders.splice(0)) physics.remove(c); for (const c of this.chests.splice(0)) { this.group.remove(c.chest.object); c.chest.dispose(); } this.group.visible = false; }

  /** Everything is drawn wherever the camera looks, so that nothing has to be compiled later. Returns what ends that. */
  warm() { const all: THREE.Object3D[] = []; this.group.traverse((o) => { if (o.frustumCulled) { all.push(o); o.frustumCulled = false; } }); return () => { for (const o of all) o.frustumCulled = true; }; }

  /** Hides what is too far away to be seen. */
  update(eye: THREE.Vector3) { for (const { chest, at } of this.chests) chest.object.visible = at.distanceToSquared(eye) < SEEN * SEEN; }
  /** The chest one could use from here. */
  near(eye: THREE.Vector3) { let best = 2.1 ** 2, found: GroundChest | null = null; for (const c of this.chests) { const d = c.at.distanceToSquared(eye); if (d < best) { best = d; found = c; } } return found; }
  /** Metres to the nearest screen. */
  screen(p: THREE.Vector3) { let d = Infinity; for (const { mesh } of this.screens) d = Math.min(d, Math.hypot(p.x - mesh.position.x, p.z - mesh.position.z)); return d; }
}
