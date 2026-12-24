import * as THREE from 'three/webgpu';

/**
 * The view behind the start page: the little bay east of the arrival jetty, seen from its beach. The sea and the sky lie on
 * the left, where the menu stands; the palms on the right. The boats land over there, and there the player starts, so the
 * camera only has to glide across the bay. The pictures in public/menu show exactly this view at t = 0
 * and have to be taken anew after a change here.
 */
const EYE = new THREE.Vector3(248, 1.62, 31.6), LOOK = new THREE.Vector3(208, 3.7, 45.4);
export const LENS = 46;
const UP = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3();
const facing = (eye: THREE.Vector3, at: THREE.Vector3, out: THREE.Quaternion) => out.setFromRotationMatrix(m.lookAt(eye, at, UP));

/** Where the camera stands `t` seconds after the page has come up: it sways a little, like somebody who shifts his weight, and never stops. */
export function sway(t: number, eye: THREE.Vector3, turn: THREE.Quaternion) {
  const a = 1 - Math.cos(t * 0.085), b = Math.sin(t * 0.13), c = 1 - Math.cos(t * 0.21);
  eye.copy(EYE).add(v.set(-1.5 * a, 0.12 * c, 0.75 * a + 0.35 * b)); w.copy(LOOK).add(v.set(0, 0.35 * a, 1.1 * a + 0.8 * b)); facing(eye, w, turn);
}

const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
/** A glide from one place to another: up a little, over, and down; the eyes turn towards the goal on the way. */
export class Glide {
  readonly seconds: number; private a = new THREE.Vector3(); private b = new THREE.Vector3(); private p = new THREE.Vector3(); private q = new THREE.Vector3(); private from = new THREE.Quaternion(); private to = new THREE.Quaternion();
  constructor(eye: THREE.Vector3, turn: THREE.Quaternion, goal: THREE.Vector3, view: THREE.Quaternion, private lens: [number, number]) {
    this.a.copy(eye); this.b.copy(goal); this.from.copy(turn); this.to.copy(view); const d = eye.distanceTo(goal); this.seconds = Math.min(5.5, 2.2 + d * 0.042);
    // it leaves the way it looks and arrives from behind the player, so that the last metres are a step forward
    this.p.set(0, 0, -1).applyQuaternion(turn).multiplyScalar(d * 0.3).add(eye); this.p.y = Math.max(eye.y, goal.y) + Math.min(2.4, d * 0.05);
    this.q.set(0, 0, 1).applyQuaternion(view).setY(0).normalize().multiplyScalar(Math.min(9, d * 0.25)).add(goal); this.q.y = goal.y + Math.min(0.5, d * 0.02);
  }
  /** `t` 0..1. Returns the opening angle of the lens. */
  at(t: number, eye: THREE.Vector3, turn: THREE.Quaternion) {
    const s = ease(Math.min(1, Math.max(0, t))), r = 1 - s; eye.set(0, 0, 0).addScaledVector(this.a, r * r * r).addScaledVector(this.p, 3 * r * r * s).addScaledVector(this.q, 3 * r * s * s).addScaledVector(this.b, s * s * s);
    turn.slerpQuaternions(this.from, this.to, ease(Math.min(1, Math.max(0, t * 1.02 - 0.02)))); return this.lens[0] + (this.lens[1] - this.lens[0]) * s;
  }
}
