/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, float, renderGroup, uniform, uniformArray, vec2 } from 'three/tsl';
import { day } from '../daylight';
import { seaTime } from './surf';

// Rings that spread from whatever touches the water, on the sea and on pools alike. Each is a closed form of place and time:
// a short train of crests that travels outwards, widens and dies. Nothing is simulated and nothing is stored but the place,
// the moment and the strength of each ring; a surface with no ring near it runs an empty loop.
type N = any;

export const MAX_RINGS = 12;
/** Seconds a ring lives, metres per second its front travels, and how far a surface may lie above or below it and still carry it. */
export const RING_LIFE = 5, RING_SPEED = 0.62, RING_BAND = 0.6;

// x, z, height of the surface, time of birth | strength, radius of what made it, wave number, unused
const place: N = uniformArray(Array.from({ length: MAX_RINGS }, () => new THREE.Vector4(0, 0, -999, -999)), 'vec4');
const shape: N = uniformArray(Array.from({ length: MAX_RINGS }, () => new THREE.Vector4()), 'vec4');
const count: N = uniform(0, 'int').setGroup(renderGroup);

interface Ring { x: number; z: number; level: number; born: number; strength: number; radius: number }
const live: Ring[] = [];

const waveNumber = (radius: number) => (2 * Math.PI) / (0.16 + 0.5 * radius);

function write() {
  live.forEach((r, i) => { place.array[i].set(r.x, r.z, r.level, r.born); shape.array[i].set(r.strength, r.radius, waveNumber(r.radius), 0); });
  count.value = live.length;
}

/** A new ring on the surface that lies at `level`, at the time `now` of the clock of the sea. */
export function addRing(x: number, z: number, level: number, strength: number, radius: number, now: number) {
  const s = Math.max(0, Math.min(1, strength)); if (s < 0.01) return;
  // somebody who stands and splashes renews the ring under him instead of stacking rings
  const last = live.find((r) => now - r.born < 0.1 && Math.abs(r.level - level) < RING_BAND && Math.hypot(r.x - x, r.z - z) < 0.12);
  if (last) { last.strength = Math.max(last.strength, s); write(); return; }
  if (live.length >= MAX_RINGS) { let weakest = 0; live.forEach((r, i) => { if (left(r, now) < left(live[weakest], now)) weakest = i; }); live.splice(weakest, 1); }
  live.push({ x, z, level, born: now, strength: s, radius: Math.max(0.05, Math.min(1.5, radius)) });
  write();
}
const left = (r: Ring, now: number) => r.strength * Math.exp(-(now - r.born) / 3);

/** Once per frame: forgets the rings that have died. A clock that was set back (pictures) ends them all. */
export function updateRings(now: number) {
  if (!live.length) return;
  const n = live.length;
  for (let i = n - 1; i >= 0; i--) if (now - live[i].born > RING_LIFE || now < live[i].born - 0.001) live.splice(i, 1);
  if (live.length !== n) write();
}
export const ringCount = () => live.length;
/**
 * Factor on the brightness of a surface that carries rings: the side of each crest that faces the sun is lighter, the other
 * darker, which is what makes a ring readable from above, where water mirrors almost nothing.
 */
export const ringShadeN = (slope: N, gain = 1.8): N => float(1).sub(slope.dot((day.sun as N).xz).mul(gain)).clamp(0.55, 1.5);
/** For tests: the rings that are alive. */
export const rings = (): readonly Ring[] => live;

/**
 * Slope [dy/dx, dy/dz] that the living rings give a surface at the world x, z `p` and the height `y`. Costs nothing while
 * there are none.
 */
export function ringSlopeN(p: N, y: N): N {
  return Fn(() => {
    const slope: N = vec2(0, 0).toVar();
    If(count.greaterThan(0), () => {
      (Loop as N)({ start: 0, end: count, type: 'int', name: 'ring' }, ({ ring }: N) => {
        const a: N = place.element(ring), b: N = shape.element(ring), d: N = p.sub(a.xy), far: N = d.length(), age: N = seaTime.sub(a.w);
        const front: N = b.y.add(age.mul(RING_SPEED));
        If(a.z.sub(y).abs().lessThan(RING_BAND).and(far.lessThan(front.add(1.2))).and(age.greaterThan(0)), () => {
          // a packet of crests around the front: it widens as it runs, so that one ring becomes three or four
          const width: N = b.y.mul(0.5).add(0.09).add(age.mul(0.2)), x: N = far.sub(front), u: N = x.div(width), envelope: N = u.mul(u).negate().exp();
          const phase: N = x.mul(b.z);
          // derivative of envelope * cos(phase) along the radius
          const steep: N = phase.sin().mul(b.z).negate().sub(phase.cos().mul(u).mul(2).div(width)).mul(envelope);
          // the energy spreads over a growing circle, and the water damps it
          const late: N = age.div(RING_LIFE), fade: N = age.div(-3).exp().mul(float(1).sub(late.mul(late)).max(0)).div(far.add(1).sqrt()).mul(age.mul(8).min(1));
          slope.addAssign(d.div(far.max(0.02)).mul(steep).mul(fade).mul(b.x).mul(0.035));
        });
      });
    });
    return slope;
  })();
}
