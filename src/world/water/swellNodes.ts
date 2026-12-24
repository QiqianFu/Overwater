/* eslint-disable @typescript-eslint/no-explicit-any */
import { offline } from '../offline';
import { float, vec2, vec4 } from 'three/tsl';
import { noiseAt } from '../noise';
import { MAIN, CROSS, PACKET, WIND } from './swell';

type N = any;
const tau = Math.PI * 2;
const smooth = (a: number, b: number, x: N) => x.sub(a).div(b - a).saturate().smoothstep(0, 1);

/** GPU counterpart of swellHeight. Also differentiate the *bent* fronts
 * and their envelope. Keep phase unwrapped across triangle edges. */
export function swellN(p: N, t: N, spacing: N) {
  const dir = (w: typeof PACKET[number]): N => vec2(w.x, w.z);
  const phase = (w: typeof PACKET[number]): N => p.dot(dir(w)).sub(t.mul(w.w));
  const [a, b, u, v, l, r] = PACKET;
  const term = (w: typeof a) => phase(w).sin().mul(w.a);
  const grad = (w: typeof a) => dir(w).mul(phase(w).cos().mul(w.a));
  const h = term(a).add(term(b)).add(MAIN.a), dh = grad(a).add(grad(b));
  const phi = phase(MAIN).add(term(u)).add(term(v)).add(term(l)).add(term(r));
  const dp = dir(MAIN).add(grad(u)).add(grad(v)).add(grad(l)).add(grad(r));
  const c = phi.cos(), shape = c.mul(c.mul(c.mul(.188).add(.42)).add(.859)).sub(.21);
  const derivative = c.mul(c.mul(.564).add(.84)).add(.859).mul(phi.sin()).negate();
  const held = (length: number) => smooth(2.6, 5.2, float(length).div(spacing));
  let y = h.mul(shape).mul(held(MAIN.length)), slope = dp.mul(h.mul(derivative)).add(dh.mul(shape));
  const across = phase(CROSS), q = across.cos();
  y = y.add(q.add(q.mul(q).sub(.5).mul(.25)).mul(CROSS.a).mul(held(CROSS.length)));
  slope = slope.sub(dir(CROSS).mul(across.sin().mul(CROSS.a).mul(q.mul(.5).add(1))));
  let chop: N = float(0);
  for (const w of WIND) {
    const angle = phase(w), keep = held(w.length);
    y = y.add(angle.cos().mul(w.a).mul(keep));
    slope = slope.sub(dir(w).mul(angle.sin().mul(w.a).mul(keep)));
    chop = chop.add(angle.cos().mul(w.a * tau / w.length).mul(keep));
  }
  // Compression of the front scales with k*A. Cross swell and short
  // waves pinch isolated stretches even along a long continuous ridge.
  const pinch = h.mul(dp.length()).mul(6.1).add(q.mul(.12)).add(chop.mul(1.6));
  return { y, slope, front: vec4(phi, pinch, h, across) };
}

/** Analytic history: time since this crest passed this patch of water.
 * Rewind the crossing wave to that instant. Foam left behind drifts
 * slowly downwind as the next crest runs through it. */
export function whitecapsN(p: N, t: N, front: N, d: N, a: N, b: N, gust: N) {
  const along: N = vec2(MAIN.x, MAIN.z).mul(MAIN.length / tau);
  const axis: N = vec2(p.dot(along), p.dot(vec2(along.y.negate(), along.x)));
  const drift = axis.sub(vec2(.38, .075).mul(t));
  const patch: N = noiseAt(drift.mul(vec2(1, .61)), 1 / 19.7);
  const gaps = gust.r.sub(.5).mul(.75).add(patch.r.sub(.5).mul(.67));
  const age = front.x.negate().div(tau).add(.09).fract().sub(.09).mul(tau / MAIN.w);
  const age0 = age.max(0), near = smooth(175, 22, d);
  // Wind tears the active lip forward. Gaps travel with the gust, fine
  // bubbles shear in the opposite direction as the leading edge rolls over.
  const spill = age0.mul(11).sin().mul(near).mul(.032);
  const torn = a.r.sub(.5).mul(.14).add(b.g.sub(.5).mul(.069)).add(patch.r.sub(.5).mul(.23));
  const edge = age.add(torn).sub(spill);
  const breaking = smooth(.84, 1.19, front.y.add(gaps).add(near.mul(.105)).add(patch.g.sub(.5).mul(.43)));
  const lip = smooth(-.168, -.052, edge).mul(smooth(.161, .018, edge)).mul(breaking);
  const past = front.w.add(age0.mul(CROSS.w)).cos().mul(.086).add(front.z.mul(1.16));
  const seed = smooth(.85, 1.21, past.add(gaps));
  const streak: N = noiseAt(drift.add(a.rg.mul(.28)).add(patch.rg.sub(.5).mul(age0.mul(.62))).mul(vec2(.56, 1)), 1 / 5.3);
  const froth = streak.r.mul(.48).add(a.g.mul(.26)).add(b.r.mul(.26));
  const trail = smooth(-.05, .12, edge).mul(age0.mul(-.91).exp()).mul(seed);
  const cap = front.w.cos().add(gaps).add(front.y.mul(.41));
  const cross = smooth(1.66, 2.06, cap).mul(smooth(.91, 1, front.w.cos()));
  const coverage = lip.mul(1.12).add(trail.mul(.54)).max(cross.mul(.68));
  const holes = streak.g.sub(.5).abs().mul(-1.85).add(.84);
  const bubbles = smooth(.55, .81, froth.mul(.65).add(holes.mul(.35)).add(coverage.mul(.29)));
  return coverage.mul(bubbles.mul(.91).add(.09)).saturate().mul(smooth(offline.on ? 1500 : 480, offline.on ? 500 : 148, d));
}
