import * as THREE from 'three/webgpu';
import { Kit, type V3 } from '../../kit';
import { china, leaf, oval, tau, turn } from './ware';

// A wheel of citrus with radial membranes, pale pith and coloured skin.
export function citrus(k: Kit, at: V3, lime: boolean, angle: number) {
  const move = (g: THREE.BufferGeometry) => g.rotateX(angle).translate(...at);
  const r = lime ? 25 : 32;
  turn(k, 0, 0, 12, 'paint', lime ? 0xb9de56 : 0xffb935, [[0, -4], [r, -4],
    [r, 4, lime ? 0x5f921e : 0xee6a0a], [r - 3, 4, 0xffefab], [0, 4]], move);
  for (let i = 0; i < 6; i++) {
    const p = (u: number, v: number): V3 => {
      const a = tau * i / 6, z = u * Math.cos(a) - v * Math.sin(a);
      return [at[0] + u * Math.sin(a) + v * Math.cos(a), at[1] + 4.3 * Math.cos(angle) - z * Math.sin(angle),
        at[2] + 4.3 * Math.sin(angle) + z * Math.cos(angle)];
    };
    k.face([p(0, 0), p(r - 3, -1.1), p(r - 3, 1.1)], 'paint', china);
  }
}

export function garnish(k: Kit, height: number, lime: boolean) {
  const h = height;
  k.beam([-5, h - 40, -10], [-54, h + 76, -32], 6, 6, 'paint', lime ? 0x214849 : 0xc74441);
  citrus(k, [27, h + 5, 23], lime, 1.38);
  oval(k, [-20, h + 7, 14], [11, 11, 11], 0xbf2026, 8, 5, 'glass');
  for (let i = 0; i < 3; i++) leaf(k, [-13, h - 7, 3], i * 2.22, 33, 26 + 7 * i, i === 1 ? 0x52993a : 0x85b84a);
}
