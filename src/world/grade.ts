/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { day } from './daylight';

type N = any;
const { Fn, If, acesFilmicToneMapping, agxToneMapping, neutralToneMapping, interleavedGradientNoise, mix, screenCoordinate, smoothstep, uniform, vec3 } = TSL as N;

/** For the colour chart only: 0 = the curve of the game, 1 = AgX, 2 = Khronos Neutral, each with the same white balance. */
export const curve = uniform(0);

/**
 * From scene light to the screen. It is the ACES curve that noon has always had, with three things in front of and around it
 * that are all off at noon (see TimeOfDay in settings.ts):
 * - white balance: a gain per channel, as eyes adapt to the colour of lamplight;
 * - hue keeping: ACES squeezes red, green and blue each by itself, so a bright warm lamp loses red first and turns from
 *   orange to yellow, and what it lights changes hue with its brightness. Here the curve is applied to the largest channel
 *   and the colour is scaled as a whole, which keeps the ratios; near white it still fades towards white. `hueKeep` mixes
 *   the two;
 * - dither: noise of less than one 8-bit step, which hides the bands of dark gradients.
 */
export const grade = Fn(([color, exposure]: N[]) => {
  const c: N = color.mul(day.white).toVar(), out: N = acesFilmicToneMapping(c, exposure).toVar();
  If(day.hueKeep.greaterThan(0), () => {
    const peak: N = c.r.max(c.g).max(c.b).max(1e-6), mapped: N = acesFilmicToneMapping(vec3(peak), exposure).g;
    // towards white as the peak nears the top of the curve, like the film it imitates, but along a straight line in colour
    const kept: N = mix(c.div(peak).mul(mapped), vec3(mapped), smoothstep(0.82, 1.0, mapped).mul(0.85));
    out.assign(mix(out, kept, day.hueKeep));
  });
  If(curve.greaterThan(0.5), () => { out.assign(curve.greaterThan(1.5).select(neutralToneMapping(c, exposure), agxToneMapping(c, exposure))); });
  If(day.dither.greaterThan(0), () => {
    // one step of the 8-bit output is worth more linear light the brighter the pixel is
    const step: N = out.max(0.002).pow(0.5833).mul(2.4 / 255);
    out.addAssign(step.mul(interleavedGradientNoise(screenCoordinate.xy).sub(0.5)).mul(day.dither));
  });
  return out.clamp();
});

/** Makes `grade` the tone mapping of a renderer. */
export function useGrade(renderer: THREE.WebGPURenderer) {
  (renderer.library as unknown as { addToneMapping(f: unknown, id: number): void }).addToneMapping(grade, THREE.CustomToneMapping);
  renderer.toneMapping = THREE.CustomToneMapping;
}
