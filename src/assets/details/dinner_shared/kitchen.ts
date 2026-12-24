import * as THREE from 'three/webgpu';
import { Kit, type Mat, type V3 } from '../../kit';
import { rng } from '../../../spike/geometry';

export const copper = 0xc26940, gold = 0xf9ba68, ivory = 0xfff3d6;

// Model in millimetres. A band describes the next point on a turned profile
// and the finish of the intervening strip, from the underside to the inside.
type Band = [radius: number, height: number, tint: number, material?: Mat];
export class Dish extends Kit {
  random: () => number;
  constructor(seed: number) {
    super();
    this.random = rng(seed);
  }

  finish() { return this.merge().scale(0.001, 0.001, 0.001); }

  tone(c: number, range = 10) {
    return c + Math.round((this.random() * 2 - 1) * range) * 0x010101;
  }

  turn(n: number, start: [number, number], bands: Band[], x = 0, z = 0, depth = 1) {
    let [r, h] = start;
    for (const [s, y, tint, mat = 'paint'] of bands) {
      const positions: number[] = [], normals: number[] = [];
      const vertex = (i: number, radius: number, height: number) => {
        const a = i * Math.PI * 2 / n;
        positions.push(x + radius * Math.sin(a), height, z + radius * depth * Math.cos(a));
        const normal = new THREE.Vector3((y-h) * Math.sin(a), r-s, (y-h) * Math.cos(a) / depth);
        normals.push(...normal.normalize().toArray());
      };
      for (let i = 0; i < n; i++) {
        if (r) { vertex(i,r,h); vertex(i+1,r,h); vertex(i+1,s,y); }
        if (s) { vertex(i,r,h); vertex(i+1,s,y); vertex(i,s,y); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      this.add(g, mat, tint);
      r = s;
      h = y;
    }
  }

  oval(at: V3, radii: V3, tint: number, n = 7, rings = 4, yaw = 0, roll = 0, mat: Mat = 'paint') {
    this.add(new THREE.SphereGeometry(1, n, rings).scale(...radii).rotateZ(roll).rotateY(yaw).translate(...at), mat, tint);
  }

  // Copper edge and a shallow ivory well. Food rests at y=14.
  plate(radius = 173, depth = 0.78) {
    this.turn(16, [0,0], [
      [radius * 0.66,0,0x914832,'metal'], [radius,21,copper,'metal'],
      [radius * 0.974,25,gold,'metal'], [radius * 0.8,14,ivory], [0,14,0xf3e5c6],
    ], 0, 0, depth);
  }

  // Folded halves meet on the raised midrib. The underside faces the serving dish.
  leaf(x: number, y: number, z: number, length: number, width: number, angle: number, color = 0x579339) {
    const p = (u: number, v: number, rise: number): V3 =>
      [x + u*length*Math.cos(angle) + v*width*Math.sin(angle), y+rise, z - u*length*Math.sin(angle) + v*width*Math.cos(angle)];
    for (const side of [-1,1]) {
      const edge = [p(-0.5,0,0), p(-0.19,side*0.47,1), p(0.2,side*0.4,1), p(0.5,0,0)];
      if (side < 0) edge.reverse();
      this.face([p(0,0,Math.min(4, width*0.2)), ...edge], 'foliage', this.tone(color, 13));
    }
  }

  // Thin curved strip, for chilli, coconut milk or a noodle on a mound.
  ribbon(path: V3[], width: number, color: number, mat: Mat = 'paint') {
    const edges = path.map(([x,y,z],i) => {
      const p = path[Math.max(0,i-1)], q = path[Math.min(path.length-1,i+1)];
      const a = Math.atan2(q[2]-p[2],q[0]-p[0]);
      return [-1,1].map((s): V3 => [x - s*width*0.5*Math.sin(a), y, z + s*width*0.5*Math.cos(a)]);
    });
    for (let j = 1; j < edges.length; j++)
      this.face([edges[j-1][0], edges[j-1][1], edges[j][1], edges[j][0]], mat, color);
  }
}

export function curry(green: boolean) {
  const d = new Dish(green ? 661 : 225);
  const sauce = green ? 0x969f47 : 0xce4921;
  d.turn(16, [0,0], [
    [44,0,0x943e26,'metal'], [73,26,copper,'metal'], [82,61,0xd87949,'metal'],
    [86,65,gold,'metal'], [78,67,0xffcf87,'metal'], [75,57,0xb35b35,'metal'],
    [0,57,sauce,'glass'],
  ]);
  for (const sign of [-1,1]) {
    const path: V3[] = [[sign*78,49,-21], [sign*105,63,-14], [sign*105,63,14], [sign*78,49,21]];
    for (let i = 1; i < path.length; i++) d.beam(path[i-1],path[i],8,8,'metal',gold);
  }
  for (let j = 0; j < 5; j++) {
    const a = j * 1.257;
    d.oval([43*Math.sin(a),55 + d.random()*5,43*Math.cos(a)], [20,13,15],
      d.tone(green ? 0xe3c67f : 0xe77c31, 14), 6, 3, a + d.random());
  }
  const spiral: V3[] = [];
  for (let j = 0; j < 18; j++) {
    const a = j * 0.51, r = 8 + j * 2.6;
    spiral.push([r*Math.cos(a),57.8,r*Math.sin(a)]);
  }
  d.ribbon(spiral,4,0xffebc0);
  for (const a of [0.2,2.5,4.5]) d.leaf(10*Math.cos(a),58,-10*Math.sin(a),32,17,a,0x43802b);
  d.oval([5,63,3],[21,4,4],0xe83916,6,3,0.7);
  return d.finish();
}
