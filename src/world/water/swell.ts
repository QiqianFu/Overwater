/** Deep water only. Distances measured outwards from the reef crest (slope.out). */
export const START = 38, FULL = 90;
const tau = 2 * Math.PI;
function wave(length: number, angle: number, a: number) {
  const k = tau / length;
  return { x: Math.cos(angle) * k, z: Math.sin(angle) * k, w: Math.sqrt(9.81 * k), a, length };
}
export const MAIN = wave(32.7, -.49, .61);
export const CROSS = wave(22.4, -1.53, .186);
export const WIND = [wave(14.3, -.12, .094), wave(9.7, -.84, .061), wave(6.37, .24, .038), wave(4.65, -1.21, .023)];
// Sidebands move with the packet, about half as fast as the carrier. The first
// two change the height of successive waves, the others bend the fronts.
export const PACKET = [
  { x: .046, z: .023, w: .105, a: .158 },
  { x: -.012, z: -.078, w: .091, a: .112 },
  { x: .013, z: .038, w: -.032, a: .98 },
  { x: .045, z: -.011, w: .158, a: .62 },
  { x: .056, z: .094, w: .121, a: .34 },
  { x: -.078, z: .041, w: -.238, a: .275 },
];

// Stokes-like bound harmonics, evaluated at fixed world x,z. Unlike a
// parametric horizontal displacement this needs no inverse solve for buoyancy.
// cos(phi) + .21 cos(2 phi) + .047 cos(3 phi), zero mean.
export const profile = (c: number) => c * (.859 + c * (.42 + .188 * c)) - .21;
export function swellHeight(x: number, z: number, t: number) {
  const [a, b, u, v, l, r] = PACKET;
  const h = MAIN.a + a.a * Math.sin(x * a.x + z * a.z - t * a.w) + b.a * Math.sin(x * b.x + z * b.z - t * b.w);
  const phase = x * MAIN.x + z * MAIN.z - t * MAIN.w + u.a * Math.sin(x * u.x + z * u.z - t * u.w) + v.a * Math.sin(x * v.x + z * v.z - t * v.w)
    + l.a * Math.sin(x * l.x + z * l.z - t * l.w) + r.a * Math.sin(x * r.x + z * r.z - t * r.w);
  const cross = Math.cos(x * CROSS.x + z * CROSS.z - t * CROSS.w);
  let y = h * profile(Math.cos(phase)) + CROSS.a * (cross + .25 * (cross * cross - .5));
  for (const w of WIND) y += w.a * Math.cos(x * w.x + z * w.z - t * w.w);
  return y;
}
