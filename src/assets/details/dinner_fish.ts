import type { AssetMeta, V3 } from '../kit';
import { Dish, ivory } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.366, 0.264], height: 0.092, overwater: false };
export function build() {
  const d = new Dish(509);
  d.plate(182,0.72);
  d.leaf(0,14.4,0,288,168,0,0x3a7738);
  // From snout through the scored flank to the narrow caudal peduncle.
  const sections = [[-133,40,4,9],[-111,44,20,30],[-76,47,28,48],[-32,48,31,55],
    [14,46,28,49],[62,43,20,33],[99,39,9,14]];
  const at = (i: number, j: number): V3 => {
    const [x,y,r,w] = sections[i], a = Math.PI*j/4;
    return [x,y+r*Math.cos(a),w*Math.sin(a)];
  };
  for (let i = 1; i < sections.length; i++) for (let j = 0; j < 8; j++) {
    d.face([at(i-1,j),at(i-1,j+1),at(i,j+1),at(i,j)],'paint',d.tone(j>4 ? 0xa84618 : 0xda7526,16));
    if (i === 1) d.face([at(0,j+1),at(0,j),[-136,40,0]],'paint',0x8b3918);
    if (i === 6) d.face([at(i,j),at(i,j+1),[104,39,0]],'paint',0xb34c13);
  }
  for (const s of [-1,1]) {
    const base: V3 = [94,40,0], point: V3 = [149,29,s*48], notch: V3 = [129,34,0];
    const edge: V3 = [99,38,s*13];
    for (const tri of [[base,edge,point],[base,point,notch]]) {
      if (s<0) tri.reverse();
      d.face(tri,'paint',0xc55a21);
      d.face(tri.reverse().map(([x,y,z]): V3=>[x,y-3,z]),'paint',0x973714);
    }
  }
  // A crisp dorsal fin, with separate ridges along the trailing edge.
  for (let i = 0; i < 6; i++) {
    const x = i*15 - 55, z = -49 + 0.006*x*x;
    const fin: V3[] = [[x,46,z],[x+14,45,z+2],[x+23,37,z-20],[x+14,39,z-16]];
    d.face(fin,'paint',d.tone(0x9f401c));
    d.face(fin.reverse().map(([x,y,z]): V3=>[x,y-2,z]),'paint',0x853513);
  }
  for (const i of [2,3,4,5]) {
    const [x,y,r,w] = sections[i];
    d.ribbon([[x-13,y+0.69*r,-0.76*w],[x,y+r+1,0],[x+15,y+0.65*r,0.68*w]],6,0x672711);
  }
  d.oval([-105,64,6],[10,5,10],ivory,8,3);
  d.oval([-107,68,6],[6,3,6],0x331b16,6,3);
  for (let j = 0; j < 3; j++) {
    const x = j*32 - 41;
    d.leaf(x,78-j,-4,54,20,1.1+j*0.89);
    d.oval([x+5,81-j,5],[24,4,4],0xf63b19,6,3,-0.89);
  }
  d.turn(10,[0,14],[[30,14,0x63962e],[30,23,0x659b28],[26,24,ivory],[0,24,0xd0dc62]],-51,74);
  return d.finish();
}
