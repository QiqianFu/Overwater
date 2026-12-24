import * as THREE from 'three/webgpu';
import { frameOf, grip, type Pose } from './pose';

// Ready-made ways to touch things. All in millimetres in the space of the eyes, like pose.ts.
const V = THREE.Vector3; type Vec = THREE.Vector3;

/** The tip of the index finger at a point, the finger along F, the other fingers folded. */
export function point(p: Pose, at: Vec, F: Vec, T: Vec) {
  const f = frameOf(p.side, new V(), F, T); f.wrist.copy(at).addScaledVector(f.T, -29).addScaledVector(f.N, -6).addScaledVector(f.F, -166); return p.frame(f).shape(0, 0.62, null).straighten(0, 1);
}
/** A flat hand on a surface: `at` lies under the middle of the palm, N points into the surface. */
export function press(p: Pose, at: Vec, F: Vec, N: Vec, open = 0.6) {
  F.normalize(); N.projectOnPlane(F).normalize(); return p.frame({ wrist: at.clone().addScaledVector(F, -55).addScaledVector(N, -17), F, N, T: F.clone().cross(N).multiplyScalar(p.side) }).shape(open, 0.05, null);
}
/** Finger tips and thumb hold something small at `at`; F runs along the hand towards it. */
export function pinch(p: Pose, at: Vec, F: Vec, T: Vec, size = 12, open = 0) {
  const f = frameOf(p.side, new V(), F, T), n = 34 + size * 0.5, l = 112; f.wrist.copy(at).addScaledVector(f.N, -n).addScaledVector(f.F, -l).addScaledVector(f.T, -16);
  return p.frame(f).shape(open * 0.6, 1 - open, { section: () => [], curls: [[42, 46, 24], [44, 50, 26], [52, 58, 34], [58, 64, 38]], thumb: new V(14, n + size * 0.5 + 5, l - 4) });
}
/** A palm turned up under a plate: `at` is the middle of its underside, `up` points away from the palm. */
export function under(p: Pose, at: Vec, F: Vec, up: Vec, radius: number) {
  F.normalize(); const N = up.clone().projectOnPlane(F).normalize(), rim = Math.min(66, radius); void rim;
  return p.frame({ wrist: at.clone().addScaledVector(F, -84).addScaledVector(N, -15), F, N, T: F.clone().cross(N).multiplyScalar(p.side) }).shape(0.8, 1, { section: () => [], curls: [[2, 6, 6], [0, 5, 5], [2, 6, 6], [6, 9, 8]], thumb: new V(66, 26, 66) });
}
export { grip };
