import { Kit, type Detail, type Mat } from '../kit';

export const render = 0xe2dfce, concrete = 0xb9b8a8, teal = 0x315e5f, rail = 0x516465, enamel = 0xeeeadd;

// Coordinates on an elevation, positive depth out of the wall.
export function facade(k: Kit, detail: Detail, z: number, side = 1) {
  const near = detail === 2;
  function panel(x: number, y: number, w: number, h: number, d: number, mat: Mat, color: number) {
    const l = x - side * w / 2, r = x + side * w / 2, a = y - h / 2, b = y + h / 2, p = z + side * d;
    k.face([[l, a, p], [r, a, p], [r, b, p], [l, b, p]], mat, color);
  }
  function lamp(x: number, y: number) {
    if (near) {
      k.box([.36, .11, .21], [x, y + .065, z + side * .092], 'metal', rail);
      k.box([.29, .073, .15], [x, y, z + side * .104], 'lamp', 0xffdbab);
    } else if (detail) panel(x, y, .29, .08, .09, 'lamp', 0xffdbab);
  }
  function door(x: number, floor = .18, hand = 1) {
    const y = floor + 1.05;
    if (near) {
      for (const s of [-1, 1]) k.box([.075, 2.17, .094], [x + s * .512, y + .035, z + .045], 'metal', teal);
      k.box([.958, .075, .096], [x, y + 1.087, z + .044], 'metal', teal);
      k.box([.142, .035, .094], [x + hand * .315, y, z + .081], 'metal', 0xd2c7aa);
      panel(x + hand * .354, y, .079, .22, .04, 'metal', rail);
      panel(x, y + .53, .58, .34, .04, 'metal', 0x334c4a);
      for (let j = 0; j < 4; j++) panel(x, y + .41 + j * .08, .55, .05, .053, 'metal', 0x89a49c);
      panel(x, y - .925, .86, .14, .04, 'metal', rail);
    } else if (detail) panel(x, y + .035, 1.1, 2.17, .015, 'metal', teal);
    panel(x, y, .95, 2.1, .032, 'paint', 0x467471);
    lamp(x, floor + 2.45);
  }
  function window(x: number, y: number, w = 1.48, h = 1.22) {
    if (detail) {
      if (near) {
        k.box([w, h, .085], [x, y, z + side * .04], 'metal', rail);
        k.box([w + .12, .068, .2], [x, y - h / 2, z + side * .078], 'stone', concrete);
        panel(x, y, .044, h - .09, .103, 'metal', enamel);
        panel(x, y + h * .245, w - .09, .044, .104, 'metal', enamel);
      } else panel(x, y, w, h, .012, 'metal', rail);
    }
    panel(x, y, w - .105, h - .105, near ? .09 : .025, 'glass', 0x284c50);
  }
  function ac(x: number, y: number, drain = true) {
    if (!detail) return;
    if (!near) return panel(x, y, .91, .62, .35, 'metal', 0xd0cfc1);
    k.box([.91, .62, .36], [x, y, z + side * .175], 'metal', enamel);
    panel(x - .1, y, .57, .48, .358, 'metal', 0x405351);
    for (let i = -2; i <= 2; i++) panel(x - .1, y + i * .092, .57, .048, .369, 'metal', 0xb5b9ae);
    panel(x + .3, y + .16, .146, .062, .359, 'paint', 0x508d87);
    for (const dx of [-.34, .34]) k.box([.07, .068, .4], [x + dx, y - .34, z + side * .19], 'metal', rail);
    if (drain) k.box([.057, y - .2, .064], [x + .435, (y - .2) / 2, z + side * .045], 'metal', concrete);
  }
  function shutter(x: number, w: number, h: number, color: number) {
    const y = .18 + h / 2;
    panel(x, y, w, h, .045, 'metal', color);
    if (detail) {
      k.box([w + .33, .28, .35], [x, .29 + h, z + .17], 'metal', teal);
      for (const s of [-1, 1]) k.box([.1, h, .145], [x + s * (w / 2 + .042), y, z + .07], 'metal', rail);
      if (near) {
        for (let i = 1; i < h / .155; i++) panel(x, .18 + i * .155, w, .019, .057, 'metal', rail);
        k.box([w, .088, .094], [x, .228, z + .066], 'metal', rail);
        k.box([.48, .045, .095], [x, .91, z + .096], 'metal', enamel);
      }
      lamp(x, h + .62);
    }
  }
  return { lamp, door, window, ac, shutter, panel };
}
