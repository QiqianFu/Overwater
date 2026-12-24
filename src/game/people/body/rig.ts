// The skeleton shared by every figure. Model space: metres, y up, the figure faces +z, so +x is its left hand.
// In the rest pose all bones are axis-aligned: the figure stands with its arms hanging straight down.

export const BONE = {
  pelvis: 0, chest: 1, head: 2, irisR: 3, irisL: 4,
  armR: 5, foreR: 6, handR: 7, armL: 8, foreL: 9, handL: 10,
  thighR: 11, shinR: 12, footR: 13, thighL: 14, shinL: 15, footL: 16,
  /** Carries what is not fixed to a hand: the tray, the book. */
  prop: 17,
} as const;
export const BONES = 18;

/** Parts of the mesh that one figure shows and another hides; the number is a bit of the mask. 0 is always shown. */
export const PART = {
  hairShort: 1, hairLong: 2, hairBob: 3, hairBun: 4, hairTail: 5, cap: 6, toque: 7, straw: 8, glasses: 9,
  collar: 10, skirt: 11, apron: 12, shaker: 13, book: 14, cutlery: 15, cloth: 16, tray: 17, cookware: 18,
  fistR: 19, openR: 20, fistL: 21, openL: 22, beard: 23,
  // Selected by seat.w, beyond the 24 exact bits of the float mask.
  torch: 24, finger: 25, badge: 26, watch: 27,
} as const;
export const bit = (part: number) => 2 ** part;

/** Which colour of the figure a vertex takes: `paint.w`. The texel holds the colour and, in alpha, how far the garment reaches. */
export const INK = { none: 0, top: 1, bottom: 2, shoes: 3, trim: 4, hat: 5, extra: 6 } as const;

export interface Rest {
  /** Joint positions, metres. Sides are right (-x) then left (+x). */
  hip: number; hipX: number; knee: number; ankle: number;
  spine: [number, number]; shoulder: [number, number, number]; upper: number; fore: number;
  neck: [number, number]; /** Where the sculpted head has its origin: between the eyes. */ eyes: [number, number];
  origin: Float32Array;
}

function rest(female: boolean): Rest {
  const hip = 0.885, r: Rest = {
    hip, hipX: female ? 0.09 : 0.088, knee: 0.475, ankle: 0.083,
    spine: [hip + 0.13, -0.015], shoulder: [female ? 0.156 : 0.176, hip + 0.412, -0.045], upper: 0.3, fore: 0.262,
    neck: [hip + 0.575, -0.042], eyes: [hip + 0.655, -0.024],
    origin: new Float32Array(BONES * 3),
  };
  const o = r.origin, set = (b: number, x: number, y: number, z: number) => { o[b * 3] = x; o[b * 3 + 1] = y; o[b * 3 + 2] = z; };
  set(BONE.pelvis, 0, hip, 0); set(BONE.chest, 0, r.spine[0], r.spine[1]); set(BONE.head, 0, r.neck[0], r.neck[1]);
  set(BONE.irisR, 0, r.neck[0], r.neck[1]); set(BONE.irisL, 0, r.neck[0], r.neck[1]); set(BONE.prop, 0, 0, 0);
  for (const s of [-1, 1]) {
    const a = s < 0 ? BONE.armR : BONE.armL, l = s < 0 ? BONE.thighR : BONE.thighL, [x, y, z] = r.shoulder;
    set(a, s * x, y, z); set(a + 1, s * x, y - r.upper, z); set(a + 2, s * x, y - r.upper - r.fore, z);
    set(l, s * r.hipX, hip, 0); set(l + 1, s * r.hipX, r.knee, 0); set(l + 2, s * r.hipX, r.ankle, 0);
  }
  return r;
}
export const REST: [Rest, Rest] = [rest(false), rest(true)];

/** The driver's place in a buggy for `drive`: the point of the cushion under the hips, in the coordinates of the buggy model. */
export const DRIVER_SEAT: [number, number, number] = [-0.272, 0.76, 0.42];

/** Lens along the grip axis, mm. */
export const LENS = 125;
