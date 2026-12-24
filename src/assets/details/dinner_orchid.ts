import type { AssetMeta, V3 } from '../kit';
import { Dish, gold } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.166,0.158], height: 0.359, overwater: false };
export function build() {
  const d = new Dish(149), glaze = 0x17615a;
  d.turn(10,[0,0],[[32,0,glaze],[44,35,glaze],[38,80,glaze],[20,106,glaze],
    [19,127,glaze],[23,134,gold,'metal'],[17,134,gold,'metal'],[0,128,0x1c3332]]);
  const stems: V3[] = [[0,129,0],[4,218,-4],[-18,276,1],[18,311,0]];
  for (let j=1;j<stems.length;j++) d.beam(stems[j-1],stems[j],4,4,'foliage',0x487337);
  for (const a of [0,1.8,3.5,5]) d.oval([29*Math.cos(a),156,-29*Math.sin(a)],[41,6,14],0x397339,6,3,a,0.59,'foliage');
  // Cupped petals face alternating sides of the stem.
  for (let j=0;j<3;j++) {
    const [x,y,z] = stems[j+1], side = j===1 ? -1 : 1;
    for (let p=0;p<5;p++) {
      const a = p*2*Math.PI/5 + 0.26;
      const at = (r: number, w: number, h: number): V3 =>
        [x+side*(r*Math.cos(a)-w*Math.sin(a)),y+r*Math.sin(a)+w*Math.cos(a),z+side*h];
      const petal = [at(0,0,0),at(22,-14,4),at(34,-9,11),at(37,5,12),at(24,13,6)];
      d.face(petal,'paint',p%2 ? 0xffcaed : 0xe3429b);
      d.face(petal.reverse().map(([x,y,z]): V3=>[x,y,z-side*1.3]),'paint',0xb73d84);
    }
    d.oval([x,y-4,z+side*8],[10,12,10],0x9f134e,6,3);
    d.oval([x,y,z+side*15],[6,6,7],0xffc834,5,3);
  }
  return d.finish();
}
