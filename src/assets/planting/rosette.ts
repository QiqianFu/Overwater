import type { Kit, V3 } from '../kit';

// Upright young leaves in the middle, arching outer ones.
export function rosette(k: Kit, random: () => number, [x, y, z]: V3, count: number, size: number) {
  const start = 6.28 * random();
  for (let i = 0; i < count; i++) {
    const a = start + i * 2.4, dx = Math.cos(a), dz = Math.sin(a);
    const age = (i + random()) / count, bend = (random() - .5) * .28;
    const reach = .13 + age * .45, h = .86 - age * .54 + random() * .21;
    const width = .044 + random() * .045;
    const p = (t: number, height: number, w: number): V3 => {
      const r = reach * t, side = bend * t * t + w;
      return [x + size * (dx * r - dz * side), y + size * height, z + size * (dz * r + dx * side)];
    };
    const base = p(.08, 0, 0), tip = p(1, h - .24 * age, 0);
    const l = p(.32, .72 * h, width * .68), r = p(.32, .7 * h, -width * .68);
    const u = p(.67, h, width), v = p(.67, .96 * h, -width);
    const green = [0x86aa4d, 0x719442, 0x61833a, 0x567b40][i % 4];
    k.face([base, l, r], 'foliage', 0x4c7439).face([l, u, v, r], 'foliage', green).face([u, tip, v], 'foliage', green + 0x101007);
    k.face([base, r, l], 'foliage', 0x416032).face([l, r, v, u], 'foliage', 0x507136).face([u, v, tip], 'foliage', 0x658446);
  }
}
