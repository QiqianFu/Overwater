
/** Everything that changes with the time of day. Materials, sky, fog and lamps read these values and hold none of their own. */
export interface TimeOfDay {
  /** Direction towards the sun. */
  sun: [number, number, number]; sunColor: number; sunIntensity: number;
  zenith: number; horizon: number; skyIntensity: number;
  /** Light from the sky and light thrown back by sand and sea. */
  ambientSky: number; ambientGround: number; ambientIntensity: number;
  cloudCover: number; cloudColor: number;
  fogColor: number; /** Per metre; the haze covers 63 % at 1 / density metres. */ fogDensity: number;
  /** Scattered light in deep water and over shallow sand. */
  deepWater: number; shallowWater: number;
  /** What a diver sees in the distance, level with the eye: brighter towards the surface, darker downwards. */
  diveWater: number;
  /** Brightness of lamps; near 0 by day. */
  lamps: number; lampColor: number;
  exposure: number;
  // ---- what only dusk and night set; left out, each of them is off
  /** The low sun: colour of the horizon below it, and of the underside of clouds on that side. */
  glow?: number; cloudGlow?: number;
  /** Where the sun stands in the picture of the sky, if it is not where the light comes from: below the horizon after sunset. */
  skySun?: [number, number, number];
  /** Strength of the bright haze around the sun; 1 when left out. */
  halo?: number;
  /** The disc in the sky is the moon: drawn apart with its face, see nightsky.ts. */
  moon?: boolean;
  /** Visibility of the stars, 0..1. */
  stars?: number;
  /** Colour temperature of the lamps in kelvin, and the strength of the light they throw (0 = they only glow). */
  lampKelvin?: number; lampLight?: number;
  /** Glow of curtained windows and of the lights in pools. */
  windows?: number; poolLamps?: number;
  /** Gains on red, green and blue that balance the white: eyes adapt to the colour of the light, a fixed camera does not. */
  white?: [number, number, number];
  /** Instead of `white`: 0..1, how far the eye has adapted to the colour of the lamps. */
  adapt?: number;
  /** 0..1: share of the tone curve that is applied to brightness alone, which keeps hues where bright lamps would bend them. */
  hueKeep?: number;
  /** Noise of this many 8-bit steps hides the bands of dark gradients. */
  dither?: number;
  /** Tint of the sun's glitter on the sea: the sea is lit by the sky as well, which at dusk would turn the gold of the low sun pale. */
  glint?: [number, number, number];
  /** A broad band of the low sun's colour on the sea below it, which the mirror image alone is too pale for. */
  sheen?: [number, number, number];
  /** 0..1 for the sound: crickets instead of birds. */
  night?: number;
}

export const TIMES = {
  noon: {
    sun: [-0.3, 0.86, 0.42], sunColor: 0xfff3df, sunIntensity: 3.6,
    zenith: 0x2f74c8, horizon: 0xbfdcee, skyIntensity: 1,
    ambientSky: 0xd3e3f2, ambientGround: 0xd8c79e, ambientIntensity: 1.55,
    cloudCover: 0.42, cloudColor: 0xffffff,
    fogColor: 0xa9cfe6, fogDensity: 0.00005,
    deepWater: 0x04477f, shallowWater: 0x08bcb4, diveWater: 0x3ab2d6,
    lamps: 0.05, lampColor: 0xffb765,
    exposure: 0.95,
  },
  // The sun stands 9 degrees above the western horizon, beyond the water villas. Lamps have just come on.
  sunset: {
    sun: [-0.925, 0.158, 0.345], sunColor: 0xffb271, sunIntensity: 2.5,
    zenith: 0x35589b, horizon: 0xcfb4ab, skyIntensity: 0.9, glow: 0xff9440, cloudGlow: 0xffb56e, halo: 1.6,
    ambientSky: 0x9fb1dc, ambientGround: 0xc79f7f, ambientIntensity: 0.8,
    cloudCover: 0.46, cloudColor: 0xd6b7b0,
    fogColor: 0xdcae8e, fogDensity: 0.00009,
    deepWater: 0x082c55, shallowWater: 0x136a72, diveWater: 0x2f8aae, glint: [2.4, 1.0, 0.3], sheen: [1.25, 0.56, 0.17],
    lamps: 1.5, lampColor: 0xffc27a, lampKelvin: 2900, lampLight: 0.32, windows: 0.55, poolLamps: 0.45,
    exposure: 1, hueKeep: 0.55, dither: 0.6, adapt: 0.15, night: 0.35,
  },
  // The blue hour: the sun set a quarter of an hour ago beyond the water villas. The west is orange and pink at the horizon,
  // overhead the sky is deep blue, and every lamp is on. What is called the sun here is the glow of the western sky.
  dusk: {
    sun: [-0.9, 0.26, 0.34], sunColor: 0xffb89a, sunIntensity: 0.3, skySun: [-0.93, -0.07, 0.35],
    zenith: 0x0c2468, horizon: 0x5f7fc4, skyIntensity: 0.62, glow: 0xff8f52, cloudGlow: 0xf08a8a, halo: 0.5, glint: [0, 0, 0],
    ambientSky: 0x6e8fe6, ambientGround: 0x54628c, ambientIntensity: 0.62,
    cloudCover: 0.44, cloudColor: 0x32447c,
    fogColor: 0x3d5390, fogDensity: 0.00009,
    deepWater: 0x06265a, shallowWater: 0x0e6c8c, diveWater: 0x1c5c8c,
    lamps: 1.5, lampColor: 0xffb45e, lampKelvin: 2500, lampLight: 1, windows: 0.9, poolLamps: 0.85,
    exposure: 1, hueKeep: 0.7, dither: 1, adapt: 0.45, night: 0.7,
  },
  // A moon three quarters full, 38 degrees up in the south-west. Light levels are set for the screen, not measured: sand in
  // moonlight is about a twelfth as bright as at noon, sand under a lamp about a third.
  night: {
    sun: [-0.52, 0.62, 0.59], sunColor: 0xc9d6f2, sunIntensity: 0.34, moon: true, halo: 0.25,
    zenith: 0x060a18, horizon: 0x18243c, skyIntensity: 1, stars: 1,
    ambientSky: 0x6f84b4, ambientGround: 0x4e5560, ambientIntensity: 0.26,
    cloudCover: 0.34, cloudColor: 0x27304a,
    fogColor: 0x0d1524, fogDensity: 0.00012,
    deepWater: 0x04203c, shallowWater: 0x0c4c58, diveWater: 0x14485f,
    lamps: 1.3, lampColor: 0xffb45e, lampKelvin: 2500, lampLight: 1, windows: 1, poolLamps: 1,
    exposure: 1, hueKeep: 0.7, dither: 1, adapt: 0.5, night: 1,
  },
} satisfies Record<string, TimeOfDay>;

export interface Tier {
  /** Rendered pixels per CSS pixel; the browser enlarges the result. */
  pixelRatio: number;
  msaa: boolean;
  /** Size of the mirror image relative to the screen; 0 = no mirror. */
  reflect: number;
  /** Multiplies every detail distance; the mirror multiplies it once more. */
  lod: number; mirrorLod: number; mirrorTreeLod?: number;
  /** Share of the planned trees and bushes that is planted. Palms always stand. */
  plants: number;
  /** Shadow map sizes: around the player, and over the whole resort. */
  nearShadow: number; farShadow: number; nearRange: number;
  /** Triangles drawn per frame while the shadow map around the player is renewed. */
  shadowSlice: number;
  /** Distance at which small objects such as tableware appear. */
  details: number;
  /** Layers of the ground and wall surfaces: 0 leaves out grain, sparkle, debris and the finest stains. */
  surface: 0 | 1 | 2;
  /** The sea: 0 = coarse mesh without caustics and light shafts, 1 = everything, 2 = finer and further. See QUALITY in water.ts. */
  water: 0 | 1 | 2 | 3;
  /** Lamps that one pixel may add up, see lamps.ts; 0 reads the flat light map instead. */
  lampLoop: number;
}

export const TIERS = {
  low: { pixelRatio: 0.6, msaa: false, reflect: 0.25, lod: 0.5, mirrorLod: 0.3, plants: 0.65, nearShadow: 2048, farShadow: 2048, nearRange: 40, shadowSlice: 60000, details: 10, surface: 0, water: 0, lampLoop: 0 },
  medium: { pixelRatio: 1, msaa: false, reflect: 0.5, lod: 1, mirrorLod: 0.6, mirrorTreeLod: 0.33, plants: 1, nearShadow: 4096, farShadow: 4096, nearRange: 70, shadowSlice: 120000, details: 16, surface: 1, water: 1, lampLoop: 12 },
  high: { pixelRatio: 1, msaa: true, reflect: 1, lod: 1.6, mirrorLod: 0.8, plants: 1, nearShadow: 8192, farShadow: 8192, nearRange: 90, shadowSlice: 240000, details: 24, surface: 2, water: 2, lampLoop: 16 },
  // Only for recording the film, frame by frame, however long a frame takes: see offline.ts. No menu offers it.
  film: { pixelRatio: 1, msaa: true, reflect: 1, lod: 100, mirrorLod: 1, plants: 1, nearShadow: 16384, farShadow: 16384, nearRange: 140, shadowSlice: 1e9, details: 260, surface: 2, water: 3, lampLoop: 24 },
} satisfies Record<string, Tier>;

const asked = (key: string) => (typeof location === 'undefined' ? null : new URLSearchParams(location.search).get(key));
/** The tier and the time of day with which this page was loaded: from the page address, or put here by main.ts from the player's settings. Whatever needs their names reads them here. */
export const chosen = { tier: asked('tier') ?? 'medium', time: asked('time') ?? 'noon' };

/**
 * Surface detail of the tier in use. Materials read it until the world passes its tier to them.
 * `?surface=off` gives -1: bare sand and unweathered walls, for measuring what the surface layers cost.
 */
export const surfaceDetail = (): Tier['surface'] | -1 => {
  const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
  if (q?.get('surface') === 'off') return -1;
  return (TIERS as Record<string, Tier>)[chosen.tier]?.surface ?? 1;
};
