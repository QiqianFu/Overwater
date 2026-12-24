import { CatmullRomCurve3, Vector3 as V, MathUtils } from 'three/webgpu';
import type { V3 } from '../../assets/kit';

export const OUT = 69, BACK = 46, SCENE = 12, BOARD = 2.4;
export const sites = [new V(228, -.75, 55), new V(-226, -.75, 144.35)];
export const chest = new V(0, -20.72, 226);
export const mooring = new V(0, -18.35, 234);
const { smoothstep } = MathUtils;
export const ease = (a: number, b: number, t: number) => smoothstep(t, a, b);

const tracks: V3[][] = [
  [[228, -1.18, 61], [225, -1.65, 74], [214, -1.9, 84], [202, -2.4, 91], [187, -4, 98],
  [167, -6, 114], [151, -9, 124], [128, -10, 131], [108, -8, 138], [78, -7, 153],
  [61, -10, 182], [48, -11, 211], [44, -12, 242], [26, -13, 264]],
  [[-218, -1.2, 144.35], [-210, -1.42, 146], [-198, -1.7, 155], [-185, -2, 166], [-182, -1.53, 181],
  [-177, -2.81, 191], [-161, -5, 194], [-143, -9, 192], [-121, -12, 200], [-92, -9, 212],
  [-71, -7, 232], [-62, -9, 255], [-46, -12, 270], [-24, -13, 265]],
];

function course(start: V, points: V3[]) {
  const curve = new CatmullRomCurve3([start, ...points.map(p => new V(...p)), new V(0, -16, 248), mooring]);
  curve.arcLengthDivisions = 900;
  curve.updateArcLengths();
  return curve;
}
export const courses = sites.map((s, i) => course(s, tracks[i]));

// Integrated trapezoidal speed. Brake gently, hover while turning to leave the wreck.
export function sample(site: number, seconds: number, back: boolean) {
  const track = courses[site], total = back ? BACK : OUT;
  // Ease into a glide at the encounter, rejoin the original schedule by the wreck.
  const glide = ease(37, 44, seconds) - 2 * ease(44, 54, seconds) + ease(54, 60, seconds);
  const t = MathUtils.clamp(seconds + (back ? 0 : 2.45 * glide), 0, total), a = back ? 6 : 5, b = back ? 5 : 8;
  const distance = total - (a + b) / 2;
  const u = (t < a ? t * t / (2 * a) : t > total - b ? distance - (total - t) ** 2 / (2 * b) : t - a / 2) / distance;
  const k = back ? 1 - u : u, length = track.getLength(), point = (offset: number) => track.getPointAt(MathUtils.clamp(k + offset / length, 0, 1));
  const p = point(0), f = point(4).sub(point(-4)).normalize();
  if (!back) p.y -= .43 * (1 - ease(0, .02, k));
  const turn = point(8).sub(p).normalize().cross(p.clone().sub(point(-8)).normalize()).y;
  const yaw = Math.atan2(-f.x, -f.z) + (back ? Math.PI * ease(0, 4.6, t) : 0);
  const pitch = Math.asin(f.y) * (back ? 1 - 2 * ease(0, 4.6, t) : 1);
  const roll = MathUtils.clamp(-turn * .5, -.23, .23) * ease(1, 5, -p.y) * (back ? -1 : 1);
  return { p, yaw, pitch, roll, k };
}
