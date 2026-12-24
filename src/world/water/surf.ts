/* eslint-disable @typescript-eslint/no-explicit-any */
import { Fn, If, float, mix, renderGroup, uniform, vec2, vec4 } from 'three/tsl';
import { swellN } from './swellNodes';
import * as M from './model';

// The formulas of model.ts as shader nodes. The water, the sand and the walls of things that stand in the sea all call
// these, with the same clock, so that they agree to the frame.
type N = any;

/** The clock of the sea in seconds, and its strength (0 = flat). Shared by frozen scenery, hence the render group. */
export const seaTime: N = uniform(0).setGroup(renderGroup), seaStrength: N = uniform(1).setGroup(renderGroup);
/** Strength of the caustics, 0 at night. */
export const causticGain: N = uniform(1).setGroup(renderGroup);
/** Set when the ground and the sky exist; read only while a shader is being built. */
export const sea: {
  /** Height, reef cover, metres from the shoreline and berm at a world x, z. */
  bed?: (p: N) => N;
  /** Squared travel time to the shore and metres from the deep water at a world x, z. */
  field?: (p: N) => N;
  sky?: (direction: N) => N;
  /** Factor on the colour of a surface under water. */
  caustics?: (position: N, away: N) => N;
  /** Light that the water scatters onto a surface below it from all sides, vec3; 0 above the surface. Multiply by the albedo and add as glow. */
  ambient?: (position: N) => N;
} = {};

/** smoothstep that also takes its edges in falling order, which WGSL leaves undefined. */
export const ss = (a: number | N, b: number | N, x: N): N => { const t: N = x.sub(a).div(float(b).sub(a)).clamp(0, 1); return t.mul(t).mul(t.mul(-2).add(3)); };
const TAU = 2 * Math.PI;

export const hashN = (n: N): N => n.mul(0.61803).fract().mul(7.31).add(0.137).fract();
export const alongN = (p: N): N => M.ALONG.reduce((s: N, a) => s.add(p.x.mul(a.kx).add(p.y.mul(a.kz)).add(a.p).sin().mul(a.a)), float(0));
export const waveHeightN = (n: N): N => n.mul(TAU / 5.5).sin().mul(0.3).add(n.mul(TAU / 13.7).add(1).sin().mul(0.2)).add(hashN(n).sub(0.5).mul(0.16)).add(0.5).clamp(0, 1).mul(0.25).add(0.1);
export const lobesN = (n: N, p: N): N => {
  const h: N = hashN(n.add(0.5)).mul(6.283);
  return p.x.mul(0.31).add(p.y.mul(0.19)).add(h).sin().mul(0.2).add(p.x.mul(-0.83).add(p.y.mul(1.07)).add(h.mul(3)).sin().mul(0.13)).add(p.x.mul(2.3).add(p.y.mul(1.9)).add(h.mul(5)).sin().mul(0.07)).add(1);
};
export const runupN = (n: N, p: N): N => waveHeightN(n).sqrt().mul(0.52).mul(lobesN(n, p)).sub(0.04);
export const swashFrontN = (u: N, reach: N): N => reach.mul(u.div(M.SWASH_SPAN).clamp(0, 1).pow(M.SWASH_SKEW).mul(Math.PI).sin()).mul(u.lessThan(M.SWASH_SPAN).select(1, 0));
/** Phase of the waves at the shoreline beside p: floor = number of the wave, fract = its age in periods. */
export const shorePhaseN = (p: N): N => seaTime.div(M.PERIOD).add(alongN(p));

export function shoreWaveN(phase: N, tau: N, depth: N, soft: N) {
  const n: N = phase.add(0.5).floor(), s: N = phase.sub(n), tall: N = waveHeightN(n).mul(ss(M.TAU_MAX, M.TAU_MAX * 0.4, tau)).mul(0.62);
  const limit: N = depth.mul(0.6).add(0.015), a: N = tall.min(limit).mul(ss(0, 0.45, tau)), broken: N = ss(1.15, 0.8, limit.div(tall.max(0.01)));
  const shoal: N = ss(1.3, 0.25, depth), w: N = shoal.mul(-0.1).add(0.2).mul(s.lessThan(0).select(shoal.mul(-0.45).add(1), 1)).max(soft), bump: N = s.div(w).mul(s.div(w)).negate().exp();
  return { y: a.mul(bump.sub(0.2)), crest: bump, broken, n, s, a };
}

export function rimBoreN(phase: N, rim: N, soft: N) {
  const n: N = phase.add(0.5).floor(), s: N = phase.sub(n), set: N = hashN(n.add(0.25)).mul(0.45).add(0.55);
  const a: N = set.mul(M.RIM_HEIGHT).mul(ss(0, 4, rim)).mul(rim.div(-M.RIM_REACH).exp()), w: N = s.lessThan(0).select(0.075, 0.16).max(soft), bump: N = s.div(w).mul(s.div(w)).negate().exp();
  return { y: a.mul(bump.sub(0.15)), crest: bump, a, s, set };
}
export const rimPhaseN = (p: N, rim: N): N => seaTime.div(M.RIM_PERIOD).sub(rim.div(M.RIM_LENGTH)).add(alongN(p.yx).mul(0.6));

/** Sum of a set of sines, or of their slopes. `weight(length)` scales each one. */
export const sinesN = (set: M.Sine[], p: N, weight: (length: number) => N): N =>
  set.reduce((s: N, w) => s.add(p.x.mul(w.kx).add(p.y.mul(w.kz)).sub(seaTime.mul(w.w)).sin().mul(weight(w.length).mul(w.a))), float(0));
export const sineSlopesN = (set: M.Sine[], p: N, weight: (length: number) => N): N =>
  set.reduce((s: N, w) => s.add(vec2(w.kx, w.kz).mul(p.x.mul(w.kx).add(p.y.mul(w.kz)).sub(seaTime.mul(w.w)).cos().mul(weight(w.length).mul(w.a)))), vec2(0, 0));

/**
 * Height of the sea above its mean level at a world x, z; the copy of SeaModel.height. `spacing` is the distance between
 * the vertices that will carry it: waves too short for them are left to the normals.
 */
export function seaHeightN(p: N, spacing: N): N {
  const deep = sea.field!(p).y.negate().max(0);
  return mix(lagoonHeightN(p, spacing), swellN(p, seaTime, spacing).y.mul(seaStrength), deep);
}

export function lagoonHeightN(p: N, spacing: N): N {
  const bed: N = sea.bed!(p).x, depth: N = bed.negate().max(0), field: N = sea.field!(p);
  const out: N = ss(M.DEEP[0], M.DEEP[1], depth), calm: N = ss(0, 0.9, depth).mul(out.oneMinus()), held = (length: number) => ss(2.2, 4.5, float(length).div(spacing));
  let y: N = sinesN(M.LAGOON, p, (l) => held(l).mul(calm)).add(sinesN(M.OCEAN, p, (l) => held(l).mul(out)));
  const tau: N = field.x.max(0).sqrt(), base: N = shorePhaseN(p);
  const wave = shoreWaveN(base.add(tau.div(M.PERIOD)), tau, depth, spacing.mul(2).div(depth.max(0.1).mul(M.GRAVITY).sqrt().mul(M.PERIOD)));
  y = y.add(wave.y.mul(tau.lessThan(M.TAU_MAX).and(depth.greaterThan(0)).select(1, 0)));
  const rim: N = field.y, bore = rimBoreN(rimPhaseN(p, rim), rim, spacing.mul(2 / M.RIM_LENGTH));
  y = y.add(bore.y.mul(rim.greaterThan(0).and(rim.lessThan(60)).and(depth.lessThan(8)).select(1, 0)));
  const front: N = swashFrontN(base.fract(), runupN(base.floor(), p)), sheet: N = front.sub(front.sub(bed).max(0).mul(M.SHEET_LEAN));
  y = front.greaterThan(0.004).and(bed.greaterThan(-0.8)).select(y.max(sheet), y);
  return y.mul(seaStrength);
}

/**
 * What the swash has done to sand at height `h` above the mean sea level: vec4(damp 0..1, film of draining water 0..1,
 * line of foam stranded at the highest reach 0..1, covered by the sheet right now 0..1). `seep` is a few centimetres of
 * noise, so that the edge of what a wave reached is fingered and not a contour line of the height grid.
 * After swashOnSand of web-ocean-3d (MIT).
 */
export const swashOnSandN = (h: N, p: N, seep: N): N => Fn(() => {
  const result: N = vec4(0, 0, 0, 0).toVar();
  If(h.lessThan(0.62).and(h.greaterThan(-0.5)), () => {
    const base: N = shorePhaseN(p).toVar(), n0: N = base.floor().toVar(), u0: N = base.fract().toVar();
    const damp: N = float(0).toVar(), film: N = float(0).toVar(), mark: N = float(0).toVar(), hs: N = h.add(seep).toVar();
    const r0: N = runupN(n0, p).toVar(), front: N = swashFrontN(u0, r0).mul(seaStrength);
    for (let k = 0; k < 3; k++) {
      const reach: N = (k === 0 ? r0 : runupN(n0.sub(k), p)).mul(seaStrength).toVar();
      // when, in periods after its wave, the front passed this height going up and coming down
      const a: N = hs.div(reach.max(0.001)).clamp(0, 1).asin().div(Math.PI);
      const up: N = a.pow(1 / M.SWASH_SKEW).mul(M.SWASH_SPAN), down: N = a.oneMinus().pow(1 / M.SWASH_SKEW).mul(M.SWASH_SPAN);
      const reached: N = ss(reach.add(0.008), reach.sub(0.03), hs), arrived: N = k === 0 ? u0.greaterThan(up).select(1, 0) : float(1);
      // the oldest of the three fades out before it is forgotten, or sand only it had reached would dry in one frame
      const keep: N = k === 2 ? ss(1, 0.5, u0) : float(1), weight: N = reached.mul(arrived).mul(keep);
      const age: N = u0.add(k).sub(down).mul(M.PERIOD).max(0);
      damp.assign(damp.max(age.div(-M.DAMP_SECONDS).exp().mul(weight)));
      film.assign(film.max(age.div(-M.FILM_SECONDS).exp().mul(weight)));
      const sincePeak: N = u0.add(k).sub(M.SWASH_SPAN * 0.3715).mul(M.PERIOD), line: N = hs.sub(reach.mul(0.96)).div(reach.mul(0.03).add(0.008));
      mark.assign(mark.max(line.mul(line).negate().exp().mul(sincePeak.max(0).div(-5).exp()).mul(sincePeak.greaterThan(0).select(1, 0)).mul(keep)));
    }
    const under: N = ss(0.01, -0.004, h.sub(front));
    result.assign(vec4(damp.max(under), film.mul(under.oneMinus()), mark, under));
  });
  return result;
})();
