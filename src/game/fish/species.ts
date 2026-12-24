import type { Fin, P, Paint, Painter, SideShape, TopShape } from './species/build';
import { band, hex, mix, noise, out, scales, spots, ss, type RGB } from './species/paint';
import { t } from '../../world/language';

/** How a hooked fish fights: pull as a share of what the line bears, seconds of strength, and its manner. */
export interface Fight { power: number; stamina: number; style: 'runs' | 'heavy' | 'jerks' | 'dives' }
export interface Species {
  id: string; name: string; formal: string; latin: string; note: string;
  /** Body length in metres, smallest and largest. */
  size: [number, number];
  shape: SideShape | TopShape; paint: Painter;
  /** 2 = a tile of 2 x 2 cells for animals that are seen large. */
  tile: 1 | 2;
  /** Animals per group and the radius the group keeps. */
  school: [number, number]; spread: number;
  cruise: number; burst: number; /** radians per second */ turn: number;
  /** Water depth it lives in, and the part of the water column it keeps to: 0 = on the bed, 1 = at the surface. */
  depth: [number, number]; level: [number, number];
  /** Where groups settle, as weights: coral, bare sand, shade of piles, the shallows by the beach, the outer rim. */
  likes: { reef: number; sand: number; shade: number; beach: number; rim: number };
  /** Groups per hectare of perfectly suitable water. */
  density: number;
  /** Radius of the path a group follows while nobody watches. */
  roam: number;
  /** Distance at which a swimmer who moves at walking pace makes it flee; 0 = never. */
  shy: number;
  /** 0..1: how much it comes to look at a swimmer who keeps still. */
  curious: number;
  habit: 'cruise' | 'graze' | 'rest' | 'hover' | 'bed' | 'home';
  /** Strength of the body wave and beats per metre swum. */
  wave: number; beat: number;
  hand: boolean; /** 0..1: interest in a bait. */ rod: number; fight: Fight;
  /** A friendly sentence, shown instead of catching it. */
  guarded?: string;
  /** Weight in kg of a fish of one metre; the weight goes with the cube of the length. */
  heft: number;
}

const fin = (from: number, to: number, height: P[] | number, lean = 0.25): Fin => ({ from, to, lean, height: typeof height === 'number' ? [[0, height * 0.7], [0.3, height], [0.8, height * 0.9], [1, height * 0.25]] : height });
const white = hex(0xf3f3ec), black = hex(0x111216);
const counter = (c: RGB, v: number, back = 0.72, belly = 1.12): RGB => { const k = belly + (back - belly) * ss(0.25, 0.9, v); return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)]; };
const easy: Fight = { power: 0.3, stamina: 5, style: 'jerks' };

const defaults = { tile: 1 as const, spread: 1.4, turn: 2.6, level: [0.25, 0.7] as [number, number], roam: 8, shy: 2.4, curious: 0, wave: 1, beat: 1, hand: false, rod: 0, fight: easy, heft: 16 };

export const SPECIES: Species[] = [
  {
    ...defaults, id: 'powder_blue_tang', name: t('粉蓝吊', 'Powder blue tang'), formal: t('白胸刺尾鱼', 'Powder blue surgeonfish'), latin: 'Acanthurus leucosternon', note: t('成群啃食礁石上的藻类，尾柄上有一根锋利的“手术刀”。', 'Grazes algae off the reef in shoals. It carries a sharp ‘scalpel’ at the base of its tail.'),
    size: [0.15, 0.23], school: [4, 10], spread: 1.6, cruise: 0.55, burst: 2.6, depth: [0.8, 9], level: [0.15, 0.55], likes: { reef: 1, sand: 0.02, shade: 0.2, beach: 0, rim: 0.7 }, density: 6, roam: 9, habit: 'graze', wave: 0.6, hand: true, rod: 0.15,
    fight: { power: 0.3, stamina: 5, style: 'jerks' }, heft: 26,
    shape: {
      kind: 'side', body: 0.8, top: [[0, 0.005], [0.04, 0.085], [0.14, 0.2], [0.34, 0.255], [0.55, 0.22], [0.72, 0.09], [0.8, 0.038]], bottom: [[0, -0.02], [0.05, -0.09], [0.17, -0.2], [0.37, -0.25], [0.56, -0.21], [0.72, -0.085], [0.8, -0.038]],
      width: [[0, 0.012], [0.15, 0.058], [0.4, 0.072], [0.7, 0.028], [0.8, 0.012]], tail: { upper: [1, 0.16], lower: [1, -0.16], notch: 0.915 },
      dorsal: [fin(0.17, 0.77, [[0, 0.03], [0.2, 0.065], [0.8, 0.07], [1, 0.02]], 0.2)], anal: [fin(0.42, 0.77, [[0, 0.03], [0.3, 0.06], [0.8, 0.06], [1, 0.02]], 0.2)],
      pectoral: { s: 0.27, h: 0.42, length: 0.17, chord: 0.07, splay: 0.6, droop: 0.25 }, pelvic: { s: 0.3, length: 0.1 }, eye: { s: 0.115, h: 0.7, r: 0.022, iris: 0x2a2a30 },
    },
    paint: (part, u, v) => {
      const blue = hex(0x3d8fe6), yellow = hex(0xf9d616);
      if (part === 'dorsal') return out(mix(yellow, white, ss(0.82, 0.95, v)), 0.1);
      if (part === 'anal' || part === 'pelvic') return out(mix(white, black, ss(0.86, 0.97, v) * 0.8), 0.1);
      if (part === 'pectoral') return out(mix(yellow, hex(0xfff3a0), u), 0.1);
      if (part === 'tail') return out(mix(mix(white, black, Math.max(band(u, 0.12, 0.09), ss(0.86, 0.95, u), ss(0.84, 0.97, Math.abs(v - 0.5) * 2))), yellow, 0), 0.1);
      let c = counter(blue, v, 0.82, 1.1);
      const face = 1 - ss(0.2, 0.25, u + 0.07 * (v - 0.5));
      const chest = ss(0.3, 0.2, v + (u - 0.12) * 1.5) * ss(0.02, 0.07, u) * ss(0.42, 0.32, u);
      c = mix(c, black, face); c = mix(c, white, Math.max(chest, ss(0.1, 0.02, v) * ss(0.1, 0.2, u)));
      c = mix(c, yellow, ss(0.9, 0.95, u));
      return out(c, 0.25 * (1 - face));
    },
  },
  {
    ...defaults, id: 'moorish_idol', name: t('镰鱼', 'Moorish idol'), formal: t('角镰鱼', 'Moorish idol'), latin: 'Zanclus cornutus', note: t('背鳍拖着一条长长的白丝，常常成对出现。', 'Trails a long white streamer from its back fin. Often seen in pairs.'),
    size: [0.13, 0.2], school: [2, 4], spread: 0.9, cruise: 0.45, burst: 2.3, depth: [0.9, 9], level: [0.15, 0.5], likes: { reef: 1, sand: 0.02, shade: 0.15, beach: 0, rim: 0.6 }, density: 3, roam: 10, habit: 'graze', wave: 0.5, hand: true, rod: 0.08, heft: 30,
    shape: {
      kind: 'side', body: 0.78, top: [[0, 0.02], [0.1, 0.055], [0.2, 0.2], [0.32, 0.36], [0.5, 0.38], [0.68, 0.2], [0.78, 0.042]], bottom: [[0, -0.02], [0.1, -0.05], [0.2, -0.18], [0.34, -0.34], [0.52, -0.36], [0.68, -0.18], [0.78, -0.042]],
      width: [[0, 0.012], [0.1, 0.02], [0.3, 0.05], [0.5, 0.05], [0.78, 0.01]], tail: { upper: [1, 0.14], lower: [1, -0.14], notch: 0.955 },
      dorsal: [{ from: 0.29, to: 0.72, lean: 0.95, height: [[0, 0.04], [0.14, 0.62], [0.3, 0.2], [0.6, 0.1], [1, 0.03]] }], anal: [{ from: 0.44, to: 0.73, lean: 0.5, height: [[0, 0.03], [0.3, 0.2], [0.7, 0.1], [1, 0.03]] }],
      pectoral: { s: 0.3, h: 0.4, length: 0.12, chord: 0.05, splay: 0.6, droop: 0.3 }, pelvic: { s: 0.33, length: 0.12 }, eye: { s: 0.2, h: 0.72, r: 0.02, iris: 0x3a3020 },
    },
    paint: (part, u, v) => {
      const yellow = hex(0xf6d32a), w = hex(0xf5f4ea);
      if (part === 'tail') return out(mix(black, w, Math.max(ss(0.88, 0.96, u), ss(0.14, 0.04, u))), 0);
      if (part === 'pectoral') return out(hex(0xd8d8cc), 0);
      if (part === 'pelvic') return out(black, 0);
      const bands = (x: number) => { let c = mix(w, yellow, ss(0.5, 0.82, x) * 0.75); c = mix(c, black, Math.max(band(x, 0.3, 0.115, 0.01), band(x, 0.765, 0.075, 0.01))); return mix(c, yellow, ss(0.86, 0.9, x) * 0.9); };
      if (part === 'dorsal') return out(mix(bands(0.29 + u * 0.55), w, ss(0.12, 0.3, v)), 0);
      if (part === 'anal') return out(mix(bands(0.56 + u * 0.37), w, ss(0.75, 0.95, v) * 0.6), 0);
      let c = bands(u);
      // snout: white with an orange saddle and a dark mouth
      c = mix(c, hex(0xf08a1e), ss(0.16, 0.12, u) * ss(0.5, 0.62, v) * ss(0.02, 0.06, u)); c = mix(c, black, ss(0.035, 0.015, u));
      return out(c, 0.08);
    },
  },
  {
    ...defaults, id: 'bluestripe_snapper', name: t('四线笛鲷', 'Blue-lined snapper'), formal: t('四线笛鲷', 'Blue-lined snapper'), latin: 'Lutjanus kasmira', note: t('白天挤成一大群躲在阴影里，黄色身体上有四条亮蓝色的线。', 'Crowds into the shade by day. Four bright blue lines on a yellow body.'),
    size: [0.16, 0.3], school: [9, 20], spread: 1.9, cruise: 0.35, burst: 3, depth: [0.9, 12], level: [0.15, 0.5], likes: { reef: 0.5, sand: 0, shade: 1, beach: 0, rim: 0.8 }, density: 8, roam: 7, shy: 2.2, habit: 'rest', hand: true, rod: 0.9,
    fight: { power: 0.42, stamina: 8, style: 'jerks' }, heft: 19,
    shape: {
      kind: 'side', body: 0.82, top: [[0, 0], [0.08, 0.08], [0.22, 0.15], [0.38, 0.175], [0.6, 0.13], [0.78, 0.05], [0.82, 0.043]], bottom: [[0, -0.01], [0.1, -0.08], [0.3, -0.15], [0.5, -0.15], [0.68, -0.09], [0.82, -0.043]],
      width: [[0, 0.012], [0.2, 0.065], [0.45, 0.07], [0.82, 0.012]], tail: { upper: [1, 0.15], lower: [1, -0.15], notch: 0.925 },
      dorsal: [fin(0.3, 0.77, [[0, 0.07], [0.45, 0.058], [0.72, 0.078], [1, 0.03]])], anal: [fin(0.58, 0.75, 0.075)],
      pectoral: { s: 0.28, h: 0.36, length: 0.2, chord: 0.06, splay: 0.5, droop: 0.35 }, pelvic: { s: 0.32, length: 0.11 }, eye: { s: 0.12, h: 0.68, r: 0.024, iris: 0xd8a020 },
    },
    paint: (part, u, v) => {
      const yellow = hex(0xf6cf14), blue = hex(0x3fa4ee);
      if (part !== 'body') return out(part === 'pelvic' || part === 'anal' ? hex(0xf7e36a) : yellow, 0.15);
      let c = mix(hex(0xf4f0e2), yellow, ss(0.2, 0.36, v)); c = mix(c, hex(0xd9a40c), ss(0.85, 1, v) * 0.5);
      const fade = ss(0.03, 0.08, u) * ss(0.95, 0.88, u);
      for (const y of [0.4, 0.54, 0.68, 0.82]) { const line = y + 0.07 * (0.4 - u) * (y > 0.5 ? 1 : 0.4); c = mix(c, hex(0x1c3f7a), band(v, line, 0.034, 0.008) * fade * 0.6); c = mix(c, blue, band(v, line, 0.02, 0.008) * fade); }
      return out(c, 0.3);
    },
  },
  {
    ...defaults, id: 'yellowback_fusilier', name: t('黄背梅鲷', 'Yellowback fusilier'), formal: t('黄背梅鲷', 'Yellowback fusilier'), latin: 'Caesio xanthonota', note: t('礁石外缘的大鱼群，蓝色身体、黄色的背和尾，游得很快。', 'Fast, big shoals off the reef edge: blue bodies with yellow backs and tails.'),
    size: [0.18, 0.3], school: [16, 30], spread: 3.2, cruise: 0.95, burst: 4, turn: 3, depth: [2.6, 30], level: [0.35, 0.8], likes: { reef: 0.3, sand: 0, shade: 0, beach: 0, rim: 1 }, density: 1.6, roam: 38, shy: 3, habit: 'cruise', beat: 1.1, rod: 0.75,
    fight: { power: 0.4, stamina: 7, style: 'runs' }, heft: 14,
    shape: {
      kind: 'side', body: 0.84, top: [[0, 0], [0.1, 0.07], [0.3, 0.125], [0.5, 0.125], [0.75, 0.05], [0.84, 0.033]], bottom: [[0, -0.005], [0.1, -0.07], [0.3, -0.13], [0.5, -0.125], [0.75, -0.05], [0.84, -0.033]],
      width: [[0, 0.012], [0.25, 0.068], [0.5, 0.068], [0.84, 0.012]], tail: { upper: [1, 0.18], lower: [1, -0.18], notch: 0.885 },
      dorsal: [fin(0.3, 0.79, [[0, 0.05], [0.25, 0.045], [1, 0.015]])], anal: [fin(0.58, 0.79, 0.035)],
      pectoral: { s: 0.27, h: 0.4, length: 0.16, chord: 0.05, splay: 0.45, droop: 0.3 }, pelvic: { s: 0.33, length: 0.08 }, eye: { s: 0.09, h: 0.6, r: 0.025, iris: 0xc8ced2 },
    },
    paint: (part, u, v) => {
      const yellow = hex(0xf5d21c), blue = hex(0x3f9fe2);
      if (part === 'tail' || part === 'dorsal') return out(yellow, 0.2);
      if (part !== 'body') return out(hex(0xe8ecf0), 0.3);
      // the yellow starts on the nape and widens towards the tail
      const edge = 0.92 - 0.42 * ss(0.05, 0.95, u), c = mix(mix(hex(0xf2f5f7), blue, ss(0.18, 0.45, v)), yellow, ss(edge - 0.04, edge + 0.03, v) * ss(0.1, 0.18, u));
      return out(c, 0.55);
    },
  },
  {
    ...defaults, id: 'parrotfish', name: t('鹦嘴鱼', 'Parrotfish'), formal: t('蓝头绿鹦嘴鱼', 'Daisy parrotfish'), latin: 'Chlorurus sordidus', note: t('用像鸟喙一样的牙齿啃珊瑚，白沙滩有一部分就是它们排出来的。', 'Crunches coral with a beak of teeth. Some of the white sand has passed right through it.'), tile: 2,
    size: [0.24, 0.4], school: [2, 5], spread: 1.5, cruise: 0.5, burst: 2.8, depth: [1, 10], level: [0.12, 0.45], likes: { reef: 1, sand: 0.03, shade: 0.1, beach: 0, rim: 0.6 }, density: 3.4, roam: 14, shy: 2.8, habit: 'graze', wave: 0.45, hand: false, rod: 0.4,
    fight: { power: 0.55, stamina: 10, style: 'dives' }, heft: 24,
    shape: {
      kind: 'side', body: 0.84, top: [[0, 0.015], [0.04, 0.095], [0.14, 0.16], [0.4, 0.18], [0.65, 0.13], [0.8, 0.07], [0.84, 0.065]], bottom: [[0, -0.04], [0.05, -0.105], [0.2, -0.165], [0.45, -0.17], [0.68, -0.11], [0.84, -0.065]],
      width: [[0, 0.02], [0.15, 0.075], [0.45, 0.085], [0.84, 0.02]], tail: { upper: [1, 0.135], lower: [1, -0.135], notch: 0.975 },
      dorsal: [fin(0.2, 0.8, [[0, 0.04], [0.2, 0.05], [0.9, 0.05], [1, 0.02]], 0.15)], anal: [fin(0.55, 0.8, 0.045, 0.15)],
      pectoral: { s: 0.25, h: 0.5, length: 0.2, chord: 0.07, splay: 0.75, droop: 0.2 }, pelvic: { s: 0.3, length: 0.1 }, eye: { s: 0.13, h: 0.72, r: 0.018, iris: 0xe0a040 },
    },
    paint: (part, u, v) => {
      const teal = hex(0x18a79a), pink = hex(0xe8799c), blue = hex(0x2c7fd8);
      if (part === 'dorsal' || part === 'anal') return out(mix(mix(pink, hex(0xf0a050), 0.4), blue, Math.max(ss(0.6, 0.8, v), ss(0.25, 0.1, v))), 0.1);
      if (part === 'tail') return out(mix(mix(teal, blue, ss(0.6, 0.95, u)), pink, band(u, 0.45, 0.1, 0.05) * 0.5), 0.1);
      if (part === 'pectoral') return out(mix(blue, hex(0x8a5fb0), u), 0.05);
      if (part === 'pelvic') return out(mix(pink, blue, 0.5), 0.05);
      let c = counter(mix(teal, hex(0x2f9fc0), ss(0.3, 0.9, u) * 0.5 + 0.5 * noise(u * 9, v * 5) * 0.4), v, 0.8, 1.05);
      c = mix(c, pink, scales(u, v, 17, 8) * ss(0.2, 0.3, u) * 0.75);
      // cheek: orange and pink bands below the eye, a pale beak
      const cheek = ss(0.27, 0.2, u) * ss(0.62, 0.5, v);
      c = mix(c, hex(0xf2a04a), cheek * 0.85); c = mix(c, pink, cheek * band(v, 0.34, 0.06, 0.03) * 0.8); c = mix(c, blue, band(v, 0.63, 0.035, 0.02) * ss(0.24, 0.1, u));
      c = mix(c, hex(0xd9efe6), ss(0.045, 0.02, u) * band(v, 0.42, 0.25, 0.1));
      c = mix(c, hex(0xf4d060), band(u, 0.86, 0.06, 0.05) * band(v, 0.5, 0.3, 0.2) * 0.5);
      return out(c, 0.12);
    },
  },
  {
    ...defaults, id: 'butterflyfish', name: t('丝蝴蝶鱼', 'Threadfin butterflyfish'), formal: t('丝蝴蝶鱼', 'Threadfin butterflyfish'), latin: 'Chaetodon auriga', note: t('一对一对地在珊瑚间穿梭，用尖嘴啄食珊瑚虫。', 'Threads through the coral in pairs, pecking polyps with a pointed snout.'),
    size: [0.12, 0.2], school: [2, 2], spread: 0.7, cruise: 0.4, burst: 2.4, depth: [0.8, 9], level: [0.12, 0.45], likes: { reef: 1, sand: 0.02, shade: 0.2, beach: 0, rim: 0.5 }, density: 5, roam: 8, shy: 2.2, habit: 'graze', wave: 0.5, hand: true, rod: 0.06, heft: 30,
    shape: {
      kind: 'side', body: 0.8, top: [[0, 0.012], [0.08, 0.045], [0.2, 0.2], [0.38, 0.3], [0.58, 0.3], [0.74, 0.14], [0.8, 0.045]], bottom: [[0, -0.012], [0.08, -0.045], [0.2, -0.19], [0.38, -0.29], [0.58, -0.29], [0.74, -0.13], [0.8, -0.045]],
      width: [[0, 0.01], [0.1, 0.02], [0.3, 0.052], [0.55, 0.05], [0.8, 0.01]], tail: { upper: [1, 0.115], lower: [1, -0.115], notch: 0.975 },
      dorsal: [{ from: 0.25, to: 0.79, lean: 0.55, height: [[0, 0.03], [0.5, 0.07], [0.82, 0.1], [0.9, 0.17], [1, 0.02]] }], anal: [fin(0.5, 0.79, [[0, 0.03], [0.6, 0.09], [1, 0.02]], 0.3)],
      pectoral: { s: 0.28, h: 0.42, length: 0.13, chord: 0.05, splay: 0.6, droop: 0.3 }, pelvic: { s: 0.32, length: 0.11 }, eye: { s: 0.16, h: 0.66, r: 0.02, iris: 0x20201c },
    },
    paint: (part, u, v) => {
      const yellow = hex(0xf8c81c), w = hex(0xf2f2ea);
      if (part === 'dorsal') return out(mix(mix(w, yellow, ss(0.3, 0.55, u)), black, Math.max(1 - ss(0.07, 0.1, Math.hypot((u - 0.78) * 1.3, v - 0.45)), ss(0.9, 0.97, v) * 0.6 * ss(0.4, 0.6, u))), 0);
      if (part === 'anal') return out(mix(yellow, black, band(v, 0.9, 0.04, 0.02) * 0.8), 0);
      if (part === 'tail') return out(mix(mix(yellow, hex(0xd8d8cc), ss(0.7, 0.8, u)), black, band(u, 0.68, 0.03, 0.015) * 0.7), 0);
      if (part === 'pelvic') return out(w, 0);
      if (part === 'pectoral') return out(hex(0xe8e6d8), 0);
      const rear = ss(0.6, 0.76, u * 0.8 + v * 0.3);
      let c = mix(w, yellow, rear);
      // two sets of fine dark lines at right angles
      const upper = ss(0.55, 0.45, u * 0.7 - v * 0.6 + 0.35), l1 = band((u * 1.1 + v * 0.9) * 11 % 1, 0.5, 0.13, 0.08), l2 = band(((u * 1.1 - v * 0.9) * 11 + 20) % 1, 0.5, 0.13, 0.08);
      c = mix(c, hex(0x55524c), (upper * l1 + (1 - upper) * l2) * 0.62 * ss(0.22, 0.28, u) * (1 - rear * 0.5));
      c = mix(c, black, band(u, 0.17 + 0.03 * (0.5 - v), 0.03 + 0.03 * ss(0.6, 0.2, v), 0.01));
      return out(c, 0.08);
    },
  },
  {
    ...defaults, id: 'sweetlips', name: t('东方胡椒鲷', 'Oriental sweetlips'), formal: t('东方胡椒鲷', 'Oriental sweetlips'), latin: 'Plectorhinchus vittatus', note: t('厚嘴唇，黑白条纹，黄色的鳍上撒着黑点。白天几乎不动，躲在栈桥和礁石下面。', 'Thick lips, black and white stripes, black-dotted yellow fins. Barely moves by day, under jetties and rocks.'), tile: 2,
    size: [0.32, 0.58], school: [1, 4], spread: 1.2, cruise: 0.25, burst: 2.6, turn: 1.8, depth: [0.9, 12], level: [0.12, 0.4], likes: { reef: 0.5, sand: 0, shade: 1, beach: 0, rim: 0.5 }, density: 5, roam: 4, shy: 2.2, curious: 0.15, habit: 'rest', wave: 0.8, rod: 0.7,
    fight: { power: 0.62, stamina: 13, style: 'heavy' }, heft: 17,
    shape: {
      kind: 'side', body: 0.82, top: [[0, 0], [0.05, 0.085], [0.2, 0.16], [0.4, 0.175], [0.65, 0.12], [0.82, 0.05]], bottom: [[0, -0.03], [0.07, -0.09], [0.3, -0.14], [0.5, -0.14], [0.7, -0.09], [0.82, -0.05]],
      width: [[0, 0.02], [0.2, 0.07], [0.45, 0.075], [0.82, 0.015]], tail: { upper: [1, 0.14], lower: [1, -0.14], notch: 0.96 },
      dorsal: [fin(0.24, 0.79, [[0, 0.06], [0.4, 0.055], [0.72, 0.08], [1, 0.03]])], anal: [fin(0.6, 0.77, 0.075)],
      pectoral: { s: 0.27, h: 0.35, length: 0.15, chord: 0.06, splay: 0.6, droop: 0.4 }, pelvic: { s: 0.31, length: 0.12 }, eye: { s: 0.12, h: 0.7, r: 0.02, iris: 0xd0b020 },
    },
    paint: (part, u, v) => {
      const yellow = hex(0xf3d21c), dark = hex(0x1a1a20);
      if (part !== 'body') return out(mix(yellow, dark, spots(u * (part === 'tail' ? 5 : 9), v * (part === 'tail' ? 6 : 3), 0.3, part === 'pectoral' ? 0 : 0.85)), 0.05);
      const stripe = band(((v + 0.04 * (u - 0.4)) * 5.6 + 0.2) % 1, 0.5, 0.26, 0.05) * ss(0.1, 0.16, v);
      let c = mix(hex(0xf1efe6), dark, stripe);
      c = mix(c, yellow, ss(0.2, 0.06, u) * (1 - stripe) * 0.8); c = mix(c, hex(0xf0e060), ss(0.035, 0.015, u));
      return out(c, 0.1);
    },
  },
  {
    ...defaults, id: 'clownfish', name: t('小丑鱼', 'Clownfish'), formal: t('黑鳍双锯鱼', 'Maldive anemonefish'), latin: 'Amphiprion nigripes', note: t('只在马尔代夫和斯里兰卡一带才有的小丑鱼，一辈子不离开自己的海葵。', 'Found only around the Maldives and Sri Lanka. Never leaves its anemone all its life.'),
    size: [0.06, 0.11], school: [2, 4], spread: 0.35, cruise: 0.25, burst: 1.4, turn: 4, depth: [0.9, 10], level: [0.05, 0.3], likes: { reef: 1, sand: 0, shade: 0, beach: 0, rim: 0.5 }, density: 1.6, roam: 0, shy: 1.2, curious: 0.5, habit: 'home', wave: 1.2, beat: 1.4,
    guarded: t('小丑鱼离不开它的海葵，海葵也离不开它。看看就好，别带走。', 'The clownfish needs its anemone, and the anemone needs it. Look, but don’t take it.'), heft: 30,
    shape: {
      kind: 'side', body: 0.8, top: [[0, 0], [0.07, 0.09], [0.2, 0.17], [0.4, 0.2], [0.62, 0.15], [0.8, 0.06]], bottom: [[0, -0.02], [0.08, -0.1], [0.25, -0.19], [0.45, -0.2], [0.65, -0.13], [0.8, -0.06]],
      width: [[0, 0.02], [0.2, 0.08], [0.45, 0.085], [0.8, 0.02]], tail: { upper: [0.99, 0.125], lower: [0.99, -0.125], notch: 0.985 },
      dorsal: [fin(0.24, 0.77, [[0, 0.06], [0.4, 0.05], [0.75, 0.085], [1, 0.02]])], anal: [fin(0.56, 0.77, 0.075)],
      pectoral: { s: 0.3, h: 0.4, length: 0.15, chord: 0.07, splay: 0.8, droop: 0.2 }, pelvic: { s: 0.33, length: 0.12 }, eye: { s: 0.1, h: 0.68, r: 0.024, iris: 0x4a2a10 },
    },
    paint: (part, u, v) => {
      const orange = hex(0xf0861a);
      if (part === 'anal' || part === 'pelvic') return out(black, 0);
      if (part !== 'body') return out(mix(orange, hex(0xf6b83a), part === 'tail' ? u : 0.3), 0);
      let c = counter(mix(orange, hex(0xc86a18), ss(0.6, 1, v) * 0.5), v, 0.9, 1.08);
      const bar = 0.235 + 0.05 * (v - 0.5) ** 2 * 4;
      c = mix(c, black, band(u, bar, 0.052, 0.008)); c = mix(c, hex(0xf8f8f4), band(u, bar, 0.036, 0.008));
      return out(c, 0);
    },
  },
  {
    ...defaults, id: 'triggerfish', name: t('毕加索扳机鱼', 'Picasso triggerfish'), formal: t('叉斑锉鳞鲀', 'Lagoon triggerfish'), latin: 'Rhinecanthus aculeatus', note: t('身上像是画家随手涂的线条。守着浅水里的一小块地盘，胆子很大。', 'Marked as if a painter had doodled on it. Boldly guards its patch of the shallows.'),
    size: [0.15, 0.25], school: [1, 1], spread: 0.5, cruise: 0.4, burst: 2.5, depth: [0.5, 3.5], level: [0.1, 0.4], likes: { reef: 0.5, sand: 0.5, shade: 0.2, beach: 0.5, rim: 0 }, density: 2.6, roam: 6, shy: 1.6, curious: 0.6, habit: 'hover', wave: 0.25, hand: true, rod: 0.55,
    fight: { power: 0.45, stamina: 8, style: 'jerks' }, heft: 28,
    shape: {
      kind: 'side', body: 0.8, top: [[0, 0], [0.1, 0.07], [0.25, 0.17], [0.38, 0.225], [0.55, 0.19], [0.72, 0.08], [0.8, 0.04]], bottom: [[0, -0.02], [0.12, -0.09], [0.3, -0.2], [0.42, -0.23], [0.58, -0.16], [0.72, -0.07], [0.8, -0.04]],
      width: [[0, 0.015], [0.3, 0.078], [0.5, 0.072], [0.8, 0.015]], tail: { upper: [1, 0.105], lower: [1, -0.105], notch: 0.97 },
      dorsal: [{ from: 0.35, to: 0.43, lean: 0.5, height: [[0, 0.09], [0.4, 0.06], [1, 0.005]] }, fin(0.52, 0.77, [[0, 0.07], [0.3, 0.095], [1, 0.03]], 0.2)], anal: [fin(0.55, 0.77, [[0, 0.06], [0.3, 0.09], [1, 0.03]], 0.2)],
      pectoral: { s: 0.36, h: 0.5, length: 0.1, chord: 0.06, splay: 0.8, droop: 0.1 }, eye: { s: 0.3, h: 0.86, r: 0.02, iris: 0xd8b040 },
    },
    paint: (part, u, v) => {
      const tan = hex(0xcdb894), brown = hex(0x3a2c22), blue = hex(0x3f8fd8), yellow = hex(0xf0c02a);
      if (part === 'dorsal') return out(hex(0x2a2a2e), 0);
      if (part === 'dorsal2' || part === 'anal' || part === 'pectoral') return out(hex(0xe9e4d2), 0);
      if (part === 'tail') return out(mix(hex(0xd8d2be), brown, ss(0.2, 0.05, u) * 0.6), 0);
      let c = mix(hex(0xf2f0e6), tan, ss(0.3, 0.6, v));
      // dark blotch on the flank with pale stripes that run down and back from it
      const blotch = ss(0.36, 0.44, u) * ss(0.82, 0.7, u) * ss(0.2, 0.34, v + (u - 0.5) * 0.5) * ss(0.82, 0.66, v + (u - 0.5) * 0.5);
      c = mix(c, brown, blotch);
      const d = (u * 1.25 + v * 0.85) * 9;
      c = mix(c, hex(0xf2f0e6), band(d % 1, 0.5, 0.2, 0.08) * ss(0.5, 0.6, u) * ss(0.5, 0.36, v) * ss(0.9, 0.8, u));
      // band from the eye down to the pectoral fin, a yellow line back from the mouth
      const eyeBand = band(u, 0.375 - (0.86 - v) * 0.12, 0.035, 0.01) * ss(0.4, 0.5, v);
      c = mix(c, hex(0x25364a), eyeBand); c = mix(c, blue, eyeBand * band(u, 0.375 - (0.86 - v) * 0.12, 0.012, 0.006));
      c = mix(c, yellow, band(v, 0.4 + 0.1 * u, 0.03, 0.012) * ss(0.02, 0.05, u) * ss(0.36, 0.3, u)); c = mix(c, hex(0xf0a030), ss(0.03, 0.012, u));
      c = mix(c, black, ss(0.86, 0.9, u) * band(v * 4 % 1, 0.5, 0.2, 0.08));
      return out(c, 0);
    },
  },
  {
    ...defaults, id: 'trevally', name: t('蓝鳍鲹', 'Bluefin trevally'), formal: t('蓝鳍鲹', 'Bluefin trevally'), latin: 'Caranx melampygus', note: t('礁区的猎手，三五成群高速巡游，突然冲进小鱼群。上钩后力气很大。', 'A reef hunter that cruises fast in small packs and charges the fry. Fights hard on a line.'), tile: 2,
    size: [0.38, 0.72], school: [2, 5], spread: 2.2, cruise: 1.3, burst: 5.5, turn: 2.8, depth: [1, 30], level: [0.3, 0.8], likes: { reef: 0.5, sand: 0.3, shade: 0.7, beach: 0.1, rim: 1 }, density: 1.6, roam: 55, shy: 3.2, curious: 0.25, habit: 'cruise', wave: 0.7, rod: 0.8,
    fight: { power: 0.8, stamina: 18, style: 'runs' }, heft: 15,
    shape: {
      kind: 'side', body: 0.83, top: [[0, 0], [0.07, 0.07], [0.2, 0.14], [0.36, 0.165], [0.6, 0.1], [0.78, 0.03], [0.83, 0.022]], bottom: [[0, -0.01], [0.08, -0.06], [0.25, -0.13], [0.42, -0.14], [0.62, -0.08], [0.78, -0.03], [0.83, -0.022]],
      width: [[0, 0.012], [0.22, 0.06], [0.45, 0.06], [0.83, 0.01]], tail: { upper: [1, 0.21], lower: [1, -0.21], notch: 0.87 },
      dorsal: [fin(0.29, 0.4, 0.05), { from: 0.42, to: 0.8, lean: 0.5, height: [[0, 0.14], [0.12, 0.13], [0.3, 0.04], [1, 0.015]] }], anal: [{ from: 0.48, to: 0.8, lean: 0.5, height: [[0, 0.12], [0.14, 0.1], [0.32, 0.035], [1, 0.015]] }],
      pectoral: { s: 0.27, h: 0.42, length: 0.24, chord: 0.05, splay: 0.4, droop: 0.45 }, pelvic: { s: 0.31, length: 0.08 }, eye: { s: 0.1, h: 0.62, r: 0.02, iris: 0xc8c8b0 },
    },
    paint: (part, u, v) => {
      const blue = hex(0x1f6ee0);
      if (part === 'dorsal') return out(hex(0x6a7c88), 0.2);
      if (part === 'pectoral' || part === 'pelvic') return out(hex(0xd8dcd6), 0.3);
      if (part !== 'body') return out(mix(blue, hex(0x143c8c), ss(0.5, 1, part === 'tail' ? u : v)), 0.2);
      let c = mix(hex(0xf0f2f2), mix(hex(0xb8c6cc), hex(0x4f8fa6), ss(0.55, 0.95, v)), ss(0.15, 0.5, v));
      c = mix(c, hex(0x1c3c66), spots(u * 34, v * 15, 0.3, 0.55) * ss(0.35, 0.6, v) * 0.75);
      c = mix(c, blue, band(v, 0.52 - 0.1 * ss(0.3, 0.9, u), 0.012, 0.01) * ss(0.5, 0.7, u) * 0.6);
      return out(c, 0.7);
    },
  },
  {
    ...defaults, id: 'batfish', name: t('蝙蝠鱼', 'Batfish'), formal: t('尖翅燕鱼', 'Longfin batfish'), latin: 'Platax teira', note: t('又高又扁，像一只盘子。喜欢待在栈桥和船的影子里，会好奇地跟着潜水的人。', 'Tall and flat as a plate. Likes the shade of jetties and boats, and follows divers out of curiosity.'),
    size: [0.3, 0.5], school: [2, 5], spread: 1.6, cruise: 0.35, burst: 2.2, turn: 1.8, depth: [1, 14], level: [0.35, 0.75], likes: { reef: 0.2, sand: 0, shade: 1, beach: 0, rim: 0.5 }, density: 4, roam: 7, shy: 1.5, curious: 1, habit: 'hover', wave: 0.6, rod: 0.35,
    fight: { power: 0.5, stamina: 11, style: 'heavy' }, heft: 40,
    shape: {
      kind: 'side', body: 0.8, top: [[0, 0.02], [0.06, 0.12], [0.16, 0.28], [0.32, 0.36], [0.5, 0.33], [0.68, 0.18], [0.8, 0.05]], bottom: [[0, -0.03], [0.07, -0.13], [0.18, -0.27], [0.34, -0.33], [0.52, -0.3], [0.68, -0.16], [0.8, -0.05]],
      width: [[0, 0.015], [0.2, 0.055], [0.45, 0.06], [0.8, 0.012]], tail: { upper: [1, 0.15], lower: [1, -0.15], notch: 0.97 },
      dorsal: [{ from: 0.22, to: 0.79, lean: 0.4, height: [[0, 0.04], [0.45, 0.2], [0.75, 0.27], [1, 0.03]] }], anal: [{ from: 0.36, to: 0.79, lean: 0.4, height: [[0, 0.04], [0.4, 0.2], [0.7, 0.25], [1, 0.03]] }],
      pectoral: { s: 0.27, h: 0.45, length: 0.12, chord: 0.05, splay: 0.6, droop: 0.2 }, pelvic: { s: 0.3, length: 0.24 }, eye: { s: 0.11, h: 0.62, r: 0.022, iris: 0x70685a },
    },
    paint: (part, u, v) => {
      const silver = hex(0xbfc0b6), dusk = hex(0x3a3833);
      if (part === 'pelvic') return out(mix(hex(0xd8c040), dusk, 0.5), 0);
      if (part === 'pectoral') return out(hex(0xc8b860), 0);
      if (part === 'tail') return out(mix(hex(0xa8a89c), dusk, Math.max(ss(0.8, 0.95, u), ss(0.2, 0.05, u))), 0.1);
      if (part === 'dorsal' || part === 'anal') return out(mix(mix(silver, hex(0x8a8678), 0.5), dusk, Math.max(ss(0.5, 0.95, v), ss(0.55, 1, u) * 0.7)), 0.1);
      let c = mix(silver, hex(0xa89e88), noise(u * 6, v * 6) * 0.5);
      c = mix(c, dusk, Math.max(band(u, 0.15, 0.038, 0.02), band(u, 0.36 + 0.04 * (v - 0.5), 0.055, 0.03)) * 0.85);
      c = mix(c, dusk, ss(0.84, 1, u) * 0.7);
      c = mix(c, black, (1 - ss(0.03, 0.06, Math.hypot(u - 0.42, (v - 0.2) * 0.8))) * 0.8);
      return out(c, 0.35);
    },
  },
  {
    ...defaults, id: 'fry', name: t('小银鱼', 'Silversides'), formal: t('南洋银汉鱼', 'Hardyhead silverside'), latin: 'Atherinomorus lacunosus', note: t('浅滩上闪闪发亮的大群小鱼，鲨鱼宝宝和鲹追着它们跑。', 'Glittering clouds of tiny fish in the shallows, chased by shark pups and trevally.'),
    size: [0.05, 0.085], school: [20, 40], spread: 1.5, cruise: 0.45, burst: 2.6, turn: 5, depth: [0.3, 2.4], level: [0.5, 0.9], likes: { reef: 0.05, sand: 0.6, shade: 0.8, beach: 1, rim: 0 }, density: 8, roam: 14, shy: 1.9, habit: 'cruise', wave: 1.1, beat: 1.5, hand: true, heft: 9,
    shape: {
      kind: 'side', body: 0.84, top: [[0, 0], [0.1, 0.045], [0.3, 0.075], [0.55, 0.07], [0.84, 0.022]], bottom: [[0, -0.005], [0.1, -0.05], [0.3, -0.09], [0.55, -0.08], [0.84, -0.022]],
      width: [[0, 0.01], [0.25, 0.05], [0.5, 0.045], [0.84, 0.008]], tail: { upper: [1, 0.11], lower: [1, -0.11], notch: 0.9 },
      dorsal: [fin(0.5, 0.62, 0.045)], anal: [fin(0.6, 0.76, 0.04)], eye: { s: 0.1, h: 0.6, r: 0.026, iris: 0xd8dcdc },
    },
    paint: (part, u, v) => {
      if (part !== 'body') return out(hex(0xc4ccc4), 0.2);
      const c = mix(mix(hex(0xf4f6f4), hex(0x66786a), ss(0.55, 0.85, v)), hex(0xe8f2f6), band(v, 0.5, 0.07, 0.03) * ss(0.12, 0.2, u));
      return out(c, 0.55 + 0.45 * band(v, 0.5, 0.1, 0.05));
    },
  },
  {
    ...defaults, id: 'blacktip_shark', name: t('黑鳍礁鲨', 'Blacktip reef shark'), formal: t('乌翅真鲨（幼鲨）', 'Blacktip reef shark (pup)'), latin: 'Carcharhinus melanopterus', note: t('不到一米长的鲨鱼宝宝，贴着沙滩在刚没脚踝的水里巡游，对人没有危险。', 'A shark pup under a metre long, patrolling ankle-deep water. Harmless to people.'), tile: 2,
    size: [0.55, 0.95], school: [1, 3], spread: 3, cruise: 0.8, burst: 4.5, turn: 1.9, depth: [0.55, 3.5], level: [0.3, 0.6], likes: { reef: 0.1, sand: 0.5, shade: 1, beach: 1, rim: 0 }, density: 1, roam: 34, shy: 2.6, curious: 0.2, habit: 'cruise', wave: 0.9, beat: 0.8,
    guarded: t('黑鳍礁鲨宝宝是这片浅滩的小主人，受到保护。让它安静地游过去吧。', 'The shark pups are the little owners of these shallows, and protected. Let it swim by in peace.'), heft: 9,
    shape: {
      kind: 'side', body: 0.78, top: [[0, 0], [0.05, 0.035], [0.15, 0.07], [0.3, 0.085], [0.5, 0.07], [0.7, 0.035], [0.78, 0.022]], bottom: [[0, -0.005], [0.06, -0.035], [0.2, -0.07], [0.35, -0.08], [0.55, -0.06], [0.72, -0.03], [0.78, -0.02]],
      width: [[0, 0.02], [0.1, 0.06], [0.3, 0.072], [0.5, 0.058], [0.78, 0.012]], tail: { upper: [1, 0.2], lower: [0.875, -0.1], notch: 0.865 },
      dorsal: [{ from: 0.33, to: 0.48, lean: 0.5, height: [[0, 0.005], [0.5, 0.125], [0.72, 0.13], [1, 0.012]] }, { from: 0.64, to: 0.71, lean: 0.6, height: [[0, 0.005], [0.6, 0.04], [1, 0.006]] }], anal: [{ from: 0.64, to: 0.71, lean: 0.6, height: [[0, 0.005], [0.6, 0.035], [1, 0.006]] }],
      pectoral: { s: 0.25, h: 0.25, length: 0.2, chord: 0.085, splay: 1.0, droop: 0.4 }, pelvic: { s: 0.55, length: 0.07 }, eye: { s: 0.065, h: 0.55, r: 0.012, iris: 0xb8b090 },
    },
    paint: (part, u, v) => {
      const grey = hex(0x9a8b74), tip = hex(0x16161a);
      if (part === 'dorsal') return out(mix(mix(grey, hex(0xe8e4d8), band(v, 0.5, 0.12, 0.08)), tip, ss(0.6, 0.72, v)), 0.05);
      if (part === 'dorsal2' || part === 'anal') return out(mix(grey, tip, ss(0.5, 0.8, v)), 0.05);
      if (part === 'pectoral') return out(mix(grey, tip, ss(0.62, 0.8, u)), 0.05);
      if (part === 'pelvic') return out(mix(hex(0xe8e4d8), tip, 0.3), 0.05);
      if (part === 'tail') return out(mix(grey, tip, Math.max(ss(0.72, 0.84, u) * ss(0.45, 0.25, v), ss(0.9, 0.97, v + u * 0.1), ss(0.86, 0.96, u))), 0.05);
      // pale belly, with a pale wedge that runs forward along the flank
      const edge = 0.42 + 0.12 * band(u, 0.62, 0.2, 0.2);
      return out(mix(hex(0xefece2), counter(grey, v, 0.85, 1.05), ss(edge - 0.05, edge + 0.05, v)), 0.1);
    },
  },
  {
    ...defaults, id: 'stingray', name: t('牛尾魟', 'Cowtail stingray'), formal: t('褶尾萝卜魟', 'Cowtail stingray'), latin: 'Pastinachus ater', note: t('把自己半埋在沙里休息，游动时像一张贴着海底飘的毯子。', 'Rests half buried in the sand; swims like a blanket drifting over the seabed.'),
    size: [0.6, 1.0], school: [1, 2], spread: 2.5, cruise: 0.45, burst: 3, turn: 1.6, depth: [0.6, 6], level: [0.02, 0.1], likes: { reef: 0.05, sand: 0.8, shade: 0.9, beach: 0.5, rim: 0 }, density: 0.7, roam: 22, shy: 2, habit: 'bed', wave: 0.4, beat: 0.9,
    guarded: t('魟鱼尾巴上有毒刺，它也是保护动物。保持一点距离，看它贴着沙子滑过去。', 'A stingray has a venomous barb, and it is protected. Keep your distance and watch it glide over the sand.'), heft: 30,
    shape: {
      kind: 'top', iris: 0x8a8068, eyes: [{ s: 0.2, z: 0.085, r: 0.016 }], tail: { from: 0.9, to: 2.0, r: 0.035 },
      plates: [{ part: 'body', from: 0, to: 1, keel: 0.3, flap: [0.11, 1.4, 5.5], half: [[0, 0.015], [0.08, 0.17], [0.25, 0.41], [0.42, 0.52], [0.6, 0.46], [0.8, 0.28], [0.94, 0.1], [1, 0.02]], top: [[0, 0.004], [0.15, 0.05], [0.4, 0.085], [0.7, 0.065], [1, 0.012]] }],
    },
    paint: (part, u, v) => {
      if (part === 'under') return out(hex(0xeeeade), 0);
      if (part === 'tail') return out(mix(hex(0x6a5f4e), hex(0x24201c), ss(0.3, 0.5, u)), 0);
      const r = Math.abs(v - 0.5) * 2;
      return out(mix(mix(hex(0x6e6352), hex(0x8a7d66), noise(u * 14, v * 14) * 0.6), hex(0x9a8e78), ss(0.7, 1, r) * 0.5), 0);
    },
  },
  {
    ...defaults, id: 'eagle_ray', name: t('鹰魟', 'Eagle ray'), formal: t('眼斑鹞鲼', 'Spotted eagle ray'), latin: 'Aetobatus ocellatus', note: t('像鸟一样扇动“翅膀”在水中飞行，深色的背上布满白点。偶尔成队经过礁盘。', 'Flies through the water on beating ‘wings’, its dark back scattered with white. Now and then a squadron passes over the reef.'), tile: 2,
    size: [0.55, 0.85], school: [1, 3], spread: 3.5, cruise: 1.0, burst: 4.5, turn: 1.5, depth: [1.8, 30], level: [0.35, 0.7], likes: { reef: 0.3, sand: 0.3, shade: 0, beach: 0, rim: 1 }, density: 0.3, roam: 60, shy: 3.5, habit: 'cruise', wave: 0.3, beat: 0.45,
    guarded: t('鹰魟是难得一见的过客，受到保护。能看见它飞过去就很幸运了。', 'The eagle ray is a rare visitor, and protected. You’re lucky just to see one fly past.'), heft: 20,
    shape: {
      kind: 'top', iris: 0x30302c, eyes: [{ s: 0.13, z: 0.082, r: 0.012 }], tail: { from: 0.95, to: 2.3, r: 0.016 },
      plates: [
        { part: 'head', from: 0, to: 0.34, keel: 0.7, half: [[0, 0.03], [0.07, 0.075], [0.2, 0.085], [0.34, 0.05]], top: [[0, 0.01], [0.1, 0.06], [0.25, 0.085], [0.34, 0.06]] },
        { part: 'body', from: 0.12, to: 1, keel: 0.4, flap: [0.34, 1.7, 0.5], half: [[0.12, 0.02], [0.2, 0.14], [0.3, 0.5], [0.38, 0.9], [0.42, 0.98], [0.5, 0.62], [0.62, 0.36], [0.8, 0.18], [1, 0.02]], top: [[0.12, 0.005], [0.3, 0.1], [0.5, 0.1], [0.8, 0.05], [1, 0.008]] },
      ],
    },
    paint: (part, u, v) => {
      const back = hex(0x34404c);
      if (part === 'under') return out(hex(0xf2f0ea), 0);
      if (part === 'tail') return out(hex(0x1c1e22), 0);
      if (part === 'head') return out(mix(back, hex(0x4a5560), ss(0.3, 0, u)), 0.05);
      const c = mix(back, hex(0x232a32), noise(u * 5, v * 9) * 0.4);
      return out(mix(c, hex(0xdfe6e8), spots(u * 12, v * 22, 0.24, 0.8) * ss(0.25, 0.42, u)), 0.05);
    },
  },
  {
    ...defaults, id: 'green_turtle', name: t('绿海龟', 'Green turtle'), formal: t('绿海龟', 'Green turtle'), latin: 'Chelonia mydas', note: t('慢悠悠地划水，隔几分钟浮上水面换一口气。在礁盘上啃海藻和海草。', 'Paddles along at leisure, surfacing every few minutes to breathe. Browses on weed and seagrass.'), tile: 2,
    size: [0.75, 1.1], school: [1, 1], spread: 1, cruise: 0.4, burst: 1.8, turn: 1.0, depth: [1, 20], level: [0.2, 0.75], likes: { reef: 0.8, sand: 0.2, shade: 0, beach: 0, rim: 0.8 }, density: 0.3, roam: 30, shy: 1.2, curious: 0.3, habit: 'cruise', wave: 0, beat: 0.5,
    guarded: t('绿海龟是濒危动物，不能触碰。安静地陪它游一会儿吧。', 'Green turtles are endangered and must not be touched. Swim quietly alongside for a while.'), heft: 120,
    shape: {
      kind: 'top', iris: 0x2a2418, eyes: [{ s: 0.085, z: 0.06, r: 0.012 }], tail: { from: 0.86, to: 0.99, r: 0.02 },
      plates: [
        { part: 'body', from: 0.2, to: 0.9, keel: 0.4, half: [[0.2, 0.1], [0.3, 0.25], [0.45, 0.31], [0.6, 0.3], [0.75, 0.23], [0.86, 0.12], [0.9, 0.02]], top: [[0.2, 0.03], [0.35, 0.105], [0.55, 0.125], [0.75, 0.085], [0.9, 0.008]] },
        { part: 'head', from: 0, to: 0.27, keel: 0.8, y: 0.01, half: [[0, 0.025], [0.06, 0.065], [0.14, 0.075], [0.27, 0.05]], top: [[0, 0.012], [0.08, 0.055], [0.2, 0.06], [0.27, 0.035]] },
      ],
      limbs: [{ root: [0.31, 0.2], tip: [0.7, 0.6], chord: [0.15, 0.06], y: 0.005, flap: 0.55 }, { root: [0.82, 0.12], tip: [1.0, 0.27], chord: [0.11, 0.07], y: 0, flap: 0.04 }],
    },
    paint: (part, u, v) => {
      const olive = hex(0x5c5a38), dark = hex(0x2c2a1c), tan = hex(0xb09a62), seam = hex(0xd8cc98);
      if (part === 'under') return out(hex(0xe6dcae), 0);
      if (part === 'tail') return out(dark, 0);
      if (part === 'body') {
        // five scutes down the middle and four on each side, each with rays that spread from its rear corner
        const side = Math.abs(v - 0.5) * 2, mid = side < 0.36, row = mid ? u * 5 : u * 4 + 0.15, cell = Math.floor(row), fu = row - cell, fv = mid ? side / 0.36 : (side - 0.36) / 0.5;
        const ray = noise(Math.atan2(fv - (mid ? 0 : 0.1), 1.05 - fu) * 9 + cell * 7, cell + (mid ? 0 : 9)) * 0.7 + noise(u * 40, v * 40) * 0.3;
        let c = mix(mix(olive, dark, ss(0.35, 0.75, ray)), tan, ss(0.6, 0.9, ray) * 0.45);
        const gap = Math.max(ss(0.07, 0.02, Math.min(fu, 1 - fu)), band(side, 0.36, 0.02, 0.015), ss(0.88, 0.97, side));
        c = mix(c, mix(seam, olive, 0.45), gap * 0.75);
        return out(c, 0.15);
      }
      // head and flippers: dark scales with pale seams
      const k = part === 'head' ? 1 - scales(u * 1.2, v, 5, 5) : 1 - scales(u, v, 9, 3.5);
      return out(mix(mix(seam, hex(0xc8b878), 0.5), mix(olive, dark, 0.55), ss(0.15, 0.4, k)), 0.05);
    },
  },
];
export const byId = new Map(SPECIES.map((s) => [s.id, s]));
export type { Paint };
