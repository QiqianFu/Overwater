import * as THREE from 'three/webgpu';
import { rng } from '../../../spike/geometry';
import type { Look } from '../types';
import { STYLES } from './hair';
import { LEGS, SLEEVES } from './mesh';
import { PART, bit } from './rig';

/** Everything about a figure that never changes: colours, clothes, build and habits of movement. */
export interface Appearance {
  female: boolean;
  /** Linear colours: skin, hair, top, bottom, shoes, trim, hat, extra (skirt or apron), pattern. */
  colours: Float32Array;
  /** Where the sleeves and the trouser legs end as a share of the limb, and 1 for closed shoes. */
  sleeve: number; leg: number; shoe: number;
  /** 0 plain, 1 flowers, 2 stripes, 3 small check. */
  pattern: number;
  /** Bits of PART that are always shown; hands and things held are added by the action. */
  parts: number;
  /** Height relative to the model, and girth of trunk and limbs. */
  scale: number; girth: number;
  /** Personal constants of movement in 0..1, and a start time so that no two people move in step. */
  habit: Float32Array; offset: number;
}

const SKINS = { maldivian: [0xc49468, 0xcb9c70, 0xba885c, 0xd2a67c, 0xb28056], south: [0xc6976a, 0xb8875a, 0xd0a276], east: [0xdcae8c, 0xd4a27c, 0xe3b999, 0xc99a74], europe: [0xe6b596, 0xd9a47f, 0xecc0a4, 0xcf956c, 0xdfa98a], africa: [0x9a6a48, 0xa67550, 0x8e6142], latin: [0xc08a62, 0xb07a52] };
const HAIRS = { dark: [0x16110f, 0x1d1512, 0x241a15], brown: [0x3a2618, 0x4d3220, 0x5e4028], fair: [0x9a7442, 0xb08a52, 0x8a6238], red: [0x7a3a1c] };
const TEAL = 0x167372, WHITE = 0xf7f5ed, NAVY = 0x303747;
const BRIGHT = [0xd9483b, 0x2f7fb8, 0xe3a72f, 0x3f9a6a, 0xe07a9a, 0x1f9fa3, 0xf0efe9, 0xf08a4b, 0x6a5fb0, 0xcfd8dc, 0x20344f, 0xf4d9c0];
const PALE = [0xf3efe4, 0xe6dccb, 0xcfe0e8, 0xf2d6cf, 0xdfe8d2, 0xfbf7ee];
const BOTTOMS = [0xc9b38e, 0x2c3b55, 0xeae6da, 0x6b7a62, 0x8a4b3a, 0x37474f, 0xd8c7a8, 0x1f2a36];

export function appearance(look: Look): Appearance {
  const r = rng((look.seed * 2654435761 + (look.female ? 97 : 0)) >>> 0), any = <T>(list: readonly T[]) => list[Math.floor(r() * list.length)], chance = (p: number) => r() < p;
  for (let i = 0; i < 3; i++) r();
  const { role, female } = look, guest = role === 'guest';
  const origin = role === 'shopkeeper' ? 'east' : guest ? any(['europe', 'europe', 'europe', 'east', 'east', 'south', 'africa', 'latin'] as const) : any(['maldivian', 'maldivian', 'maldivian', 'south'] as const);
  r(); // preserve seeded wardrobe choices
  const hair = origin === 'europe' ? any([...HAIRS.brown, ...HAIRS.fair, ...HAIRS.dark, ...HAIRS.red]) : origin === 'latin' ? any([...HAIRS.dark, ...HAIRS.brown]) : any(HAIRS.dark);
  let top = WHITE, bottom = NAVY, shoes = 0x2a221e, trim = TEAL, hat = 0x107572, extra = 0x1b1b1f, patternColour = 0xffffff;
  let sleeve = SLEEVES[1], leg = 2, shoe = 0, pattern = 0, parts = 0, hat_: 'cap' | 'toque' | 'straw' | '' = '';
  const style = (...names: (keyof typeof PART)[]) => { for (const n of names) parts |= bit(PART[n]); };
  const styles = STYLES[female ? 'female' : 'male'], worn = any(guest ? styles : styles.filter((q) => q.tidy));

  if (role === 'chef') { hat_ = 'toque'; style('apron'); sleeve = 2; bottom = chance(0.5) ? 0x26282d : 0x3a3f4a; extra = 0xefede6; shoe = 1; shoes = 0x17171a; trim = 0xdedbd2; }
  else if (role === 'bartender') { style('collar', 'apron'); top = chance(0.5) ? 0x1d2530 : WHITE; sleeve = SLEEVES[2]; bottom = 0x1c1e24; extra = 0x15161a; shoe = 1; shoes = 0x17171a; }
  else if (role === 'waiter') { style('collar'); sleeve = SLEEVES[1]; shoe = 1; shoes = 0x1b1a1c; if (female && chance(0.6)) { style('skirt'); extra = NAVY; leg = 0; } }
  else if (role === 'shopkeeper') { style('collar'); top = any([0x2f7f86, 0xd7c5a0, 0x7a2f3a]); bottom = any([0xc9b38e, 0x2c2f38]); shoe = 1; shoes = 0x4a3526; if (chance(0.3)) style('glasses'); }
  else if (role === 'staff') { style('collar'); if (chance(0.55) && !female) hat_ = 'cap'; if (chance(0.3)) { top = 0x9fb8a8; } }
  else {
    // guests: beach dresses, flowered shirts, shorts and T-shirts; swimwear is covered
    shoes = any([0x3a2a20, 0x1c1c1e, 0xd9c7a2, 0x8a5a3a, 0xf0ece4]); shoe = chance(0.2) ? 1 : 0;
    const kind = r();
    if (female) {
      if (kind < 0.42) { style('skirt'); top = extra = any([...BRIGHT, ...PALE]); sleeve = any([SLEEVES[0], SLEEVES[0], SLEEVES[1]]); leg = 0; if (chance(0.5)) { pattern = 1; patternColour = any(PALE); } }
      else if (kind < 0.62) { style('skirt'); top = any(PALE); extra = any(BRIGHT); sleeve = any([SLEEVES[0], SLEEVES[1], SLEEVES[2]]); leg = 0; if (chance(0.3)) style('collar'); }
      else if (kind < 0.85) { top = any([...BRIGHT, ...PALE]); bottom = any(BOTTOMS); leg = any([LEGS[0], LEGS[0], LEGS[1]]); sleeve = any([SLEEVES[0], SLEEVES[1]]); if (chance(0.25)) { pattern = 2; patternColour = any(PALE); } }
      else { style('collar'); top = any(PALE); sleeve = any([SLEEVES[2], 2]); bottom = any(BOTTOMS); leg = any([LEGS[1], 2]); }
    } else {
      if (kind < 0.3) { style('collar'); top = any(BRIGHT); pattern = 1; patternColour = any([...PALE, 0xf0c04a, 0x2f9a8a]); sleeve = SLEEVES[1]; }
      else if (kind < 0.62) { top = any([...BRIGHT, ...PALE]); sleeve = SLEEVES[1]; if (chance(0.2)) { pattern = 2; patternColour = any(PALE); } }
      else if (kind < 0.82) { style('collar'); top = any([...PALE, 0x2f7fb8, 0x20344f, 0x3f9a6a]); sleeve = SLEEVES[1]; }
      else { style('collar'); top = any(PALE); sleeve = any([SLEEVES[2], 2]); }
      bottom = any(BOTTOMS); leg = chance(0.78) ? LEGS[0] : 2; if (leg < 1 && chance(0.25)) bottom = any(BRIGHT);
    }
    hat = any([0x2a2a2e, 0x8a3a2a, 0x20344f, 0xf0ece4, 0x3f6a5a]);
    const cover = r();
    if (cover < 0.24) hat_ = 'straw'; else if (cover < 0.36 && !female) hat_ = 'cap';
    if (chance(0.36)) style('glasses');
  }
  // a cap brings its own rim of hair; the other hats sit on hair that lies flat
  if (hat_ === 'cap') style('cap'); else { for (const q of (hat_ && !worn.flat ? styles.find((k) => k.flat)! : worn).parts) parts |= bit(q); if (hat_) style(hat_); }
  const colours = new Float32Array(27), c = new THREE.Color();
  [any(SKINS[origin]), hair, top, bottom, shoes, trim, hat, extra, patternColour].forEach((hex, i) => c.set(hex).toArray(colours, i * 3));
  // nobody's skin or shirt is exactly the catalogue colour
  for (let i = 0; i < 3; i++) colours[i] *= 0.92 + 0.16 * r();
  const girth = guest ? 0.9 + 0.36 * r() ** 1.6 : 0.9 + 0.2 * r();
  const out = look.outfit;
  if (out) {
    [out.skin,out.hair,out.shirt,out.trousers].forEach((hex,i) => { if (hex !== undefined) c.set(hex).toArray(colours,i*3); });
    if (out.shirt) pattern = 0;
    if (out.plain) { for (const q of ['glasses', 'straw', 'cap', 'hairShort', 'hairLong', 'hairBob', 'hairBun', 'hairTail'] as const) if (parts & bit(PART[q])) parts -= bit(PART[q]); parts |= bit(female ? PART.hairBob : PART.hairShort); }
    if (out.longSleeves) { sleeve = leg = 2; parts = bit(PART.collar) | bit(PART.hairTail); }
  }
  const habit = new Float32Array(8); for (let i = 0; i < 8; i++) habit[i] = r();
  return { female, colours, sleeve, leg, shoe, pattern, parts, girth: out?.girth ?? girth, scale: (female ? 0.93 : 1) * (0.955 + 0.085 * r()), habit, offset: r() * 100 };
}
