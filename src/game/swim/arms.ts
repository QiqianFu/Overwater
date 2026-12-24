import * as THREE from 'three/webgpu';
import { frameOf, type Frame, type Pose, type Side } from '../hands/pose';
import { PRIORITY, type Hands } from '../hands/rig';

const { smoothstep: ease } = THREE.MathUtils, V = THREE.Vector3;
const SHOULDER = new V(185, -250, 40), AXES = { x: new V(1, 0, 0), y: new V(0, 1, 0), z: new V(0, 0, 1) };

/** The arms of a swimmer, seen from his eyes: breaststroke. Flat, stretched hands that turn about the shoulders. Lengths in mm as in hands/pose.ts. */
export class Arms {
  /** 0 = out of the view, 1 = swimming. */
  private shown = 0; private out = 0; private back = 0; private frames: Record<Side, Frame>;
  private q = new THREE.Quaternion(); private turn = new THREE.Quaternion(); private v = new V();

  constructor(private hands: Hands) {
    const f = (s: Side) => frameOf(s, new V(104 * s, -150, -440), new V(-0.1 * s, 0.1, -1), new V(-s, -0.12, 0)); this.frames = { [1]: f(1), [-1]: f(-1) } as Record<Side, Frame>;
  }

  /** `stroke` 0..1 through one stroke, which starts with the pull; `speed` metres per second. */
  update(dt: number, swims: boolean, stroke: number, speed: number) {
    const want = swims ? ease(speed, 0.15, 0.7) : 0; this.shown += (want - this.shown) * (1 - Math.exp(-dt * (want > this.shown ? 5 : 3)));
    if (!swims) { this.shown = 0; return; } if (this.shown < 0.05) return;
    // pull: out, down and back; then the hands come together below the chest and shoot forward again
    const pull = ease(stroke, 0, 0.5), home = ease(stroke, 0.46, 0.66), reach = ease(stroke, 0.52, 0.86); this.out = pull * (1 - home); this.back = pull * (1 - reach);
    for (const s of [1, -1] as Side[]) this.hands.claim(s, { key: 'swim', priority: PRIORITY.swim, ease: 0.45, still: true, write: (p) => this.place(s, p) });
  }

  private place(s: Side, p: Pose) {
    const { q, turn, v, out, back } = this; p.frame(this.frames[s]).shape(0.35, 0, null); p.aim = 1; p.real = 0;
    q.setFromAxisAngle(AXES.y, -s * 0.55 * out).multiply(turn.setFromAxisAngle(AXES.x, -0.06 * out - 0.1 * back)).multiply(turn.setFromAxisAngle(AXES.z, s * -0.7 * out));
    v.copy(SHOULDER); v.x *= s; const shift = v.clone().sub(v.applyQuaternion(q)); // turned about the shoulder
    shift.x += -s * 10 * back; shift.y += -70 * back - 330 * (1 - ease(this.shown, 0, 1)); shift.z += 120 * back; p.move(q, shift);
  }
}
