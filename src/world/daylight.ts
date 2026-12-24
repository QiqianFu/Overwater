import * as THREE from 'three/webgpu';
import { renderGroup, uniform } from 'three/tsl';
import { TIMES, type TimeOfDay } from './settings';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** A number is wrapped so that it can be written like the vectors and colours. */
const r = <T>(v: T): T extends number ? { value: number } : T => (typeof v === 'number' ? { value: v } : v) as any;
const raw = {
  /** Unit vector towards the sun. */
  sun: r(new THREE.Vector3(0, 1, 0)),
  /** Horizontal offset of a sunbeam per metre of depth, for the nets of light under water: in the sea and in pools. */
  lean: r(new THREE.Vector2()), leanPool: r(new THREE.Vector2()),
  sunColor: r(new THREE.Color()), sunIntensity: r(1),
  /** Colour times intensity. */
  sunLight: r(new THREE.Color()),
  /** The same for the two halves of the sky light. */
  skyLight: r(new THREE.Color()), groundLight: r(new THREE.Color()),
  /** What a level surface receives from sun and sky, over pi: the light that water scatters back. */
  light: r(new THREE.Color()),
  /** 0..1: how strong the direct sun is, and how bright the day is as a whole. */
  daylight: r(1), level: r(1),
  fogColor: r(new THREE.Color()), fogDensity: r(0),
  deepWater: r(new THREE.Color()), shallowWater: r(new THREE.Color()), diveWater: r(new THREE.Color()),
  /** Brightness of the glowing parts of lamps, and their colour times that brightness. */
  lamps: r(0), lampGlow: r(new THREE.Color()),
  /** Strength of the light that the lamps throw on their surroundings, as a grey; 0 by day. */
  lampLight: r(new THREE.Color()),
  /** Glow of curtained windows, of the lights in pools, and how visible stars are; all 0 by day. */
  windows: r(new THREE.Color()), poolLamps: r(new THREE.Color()), stars: r(0),
  /** Gains that balance the white, the share of the hue-keeping tone curve, and the strength of the dither. See grade.ts. */
  white: r(new THREE.Vector3(1, 1, 1)), hueKeep: r(0), dither: r(0),
  /** Tint of the sun's glitter on the sea; white at noon. */
  glint: r(new THREE.Vector3(1, 1, 1)), sheen: r(new THREE.Vector3(0, 0, 0)),
};
/**
 * The time of day as the shaders see it. Every material reads these and holds no value of its own, so the time changes
 * by writing numbers: nothing is compiled again. All of them are in the shared render group, which still objects read too
 * (see freeze() in chunks.ts). "Sun" is whatever lights the island from the sky: by night it is the moon.
 */
export const day = Object.fromEntries(Object.entries(raw).map(([k, v]) => {
  const number = !(v as any).isVector2 && !(v as any).isVector3 && !(v as any).isColor, node: any = (uniform as any)(number ? (v as { value: number }).value : v).setGroup(renderGroup);
  if (number) Object.defineProperty(v, 'value', { get: () => node.value, set: (x: number) => { node.value = x; } });
  return [k, node];
})) as { [K in keyof typeof raw]: any };

/** The values that were last applied, for code that is not a shader. */
export const now: { time: TimeOfDay; name: string; sun: THREE.Vector3; /** 0..1, see `daylight` and `level` above. */ daylight: number; level: number } =
  { time: TIMES.noon, name: 'noon', sun: new THREE.Vector3(0, 1, 0), daylight: 1, level: 1 };

/** Colour of a black body of `kelvin`, linear sRGB with the largest channel at 1 (Krystek's fit of the Planckian locus, 1985). */
export function kelvin(k: number, out = new THREE.Color()) {
  const t = k, u_ = (0.860117757 + 1.54118254e-4 * t + 1.28641212e-7 * t * t) / (1 + 8.42420235e-4 * t + 7.08145163e-7 * t * t), v = (0.317398726 + 4.22806245e-5 * t + 4.20481691e-8 * t * t) / (1 - 2.89741816e-5 * t + 1.61456053e-7 * t * t);
  const x = (3 * u_) / (2 * u_ - 8 * v + 4), y = (2 * v) / (2 * u_ - 8 * v + 4), X = x / y, Z = (1 - x - y) / y;
  const r = 3.2404542 * X - 1.5371385 - 0.4985314 * Z, g = -0.969266 * X + 1.8760108 + 0.041556 * Z, b = 0.0556434 * X - 0.2040259 + 1.0572252 * Z, m = Math.max(r, g, b);
  return out.setRGB(Math.max(0, r / m), Math.max(0, g / m), Math.max(0, b / m), THREE.LinearSRGBColorSpace);
}

/** Colour of the lamps of a time of day: their colour temperature, a little towards white as lampshades are. */
export function lampColor(t: TimeOfDay, out = new THREE.Color()) { return kelvin(t.lampKelvin ?? 2900, out).lerp(WHITE, 0.12); }
const WHITE = new THREE.Color(1, 1, 1);

export function setDay(t: TimeOfDay, name: string) {
  const sun = now.sun.set(...t.sun).normalize(), c = new THREE.Color();
  now.time = t; now.name = name;
  raw.sun.copy(sun);
  // the same expressions that the materials used to work out for themselves, so that noon stays what it was
  const L = Math.hypot(...t.sun);
  raw.lean.set(t.sun[0] / L / Math.max(0.25, t.sun[1] / L), t.sun[2] / L / Math.max(0.25, t.sun[1] / L));
  raw.leanPool.set(t.sun[0] / L / Math.max(0.3, t.sun[1] / L), t.sun[2] / L / Math.max(0.3, t.sun[1] / L));
  raw.sunColor.set(t.sunColor); raw.sunIntensity.value = t.sunIntensity;
  raw.sunLight.set(t.sunColor).multiplyScalar(t.sunIntensity);
  raw.skyLight.set(t.ambientSky).multiplyScalar(t.ambientIntensity); raw.groundLight.set(t.ambientGround).multiplyScalar(t.ambientIntensity);
  raw.light.set(t.sunColor).multiplyScalar(t.sunIntensity * sun.y).add(c.set(t.ambientSky).multiplyScalar(t.ambientIntensity)).multiplyScalar(1 / Math.PI);
  now.daylight = raw.daylight.value = Math.max(0, Math.min(1, (t.sunIntensity * sun.y) / 3.1));
  now.level = raw.level.value = Math.min(1, (t.sunIntensity * 0.6 + t.ambientIntensity * 0.4) / 2.78);
  raw.fogColor.set(t.fogColor); raw.fogDensity.value = t.fogDensity;
  raw.deepWater.set(t.deepWater); raw.shallowWater.set(t.shallowWater); raw.diveWater.set(t.diveWater);
  raw.lamps.value = t.lamps; raw.lampGlow.set(t.lampColor).multiplyScalar(t.lamps);
  raw.lampLight.setScalar(t.lampLight ?? 0); // the lamps carry their colour themselves, see lamps.ts
  kelvin(t.lampKelvin ?? 2900, raw.windows).lerp(WHITE, 0.2).multiplyScalar(t.windows ?? 0);
  raw.poolLamps.set(0x9fe6ff).multiplyScalar(t.poolLamps ?? 0);
  raw.stars.value = t.stars ?? 0; raw.glint.set(...(t.glint ?? [1, 1, 1])); raw.sheen.set(...(t.sheen ?? [0, 0, 0]));
  if (t.white) raw.white.set(...t.white);
  else {
    // von Kries: divide by the colour the eye has got used to; scaled so that a grey keeps its brightness
    const l = lampColor(t, c), k = t.adapt ?? 0, g = [1 / (1 + (l.r - 1) * k), 1 / (1 + (l.g - 1) * k), 1 / (1 + (l.b - 1) * k)], s = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
    raw.white.set(g[0] / s, g[1] / s, g[2] / s);
  } raw.hueKeep.value = t.hueKeep ?? 0; raw.dither.value = t.dither ?? 0;
}
