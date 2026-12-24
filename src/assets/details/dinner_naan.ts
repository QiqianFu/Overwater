import { SphereGeometry } from 'three/webgpu';
import type { AssetMeta } from '../kit';
import { Dish } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.244, 0.204], height: 0.12, overwater: false };
export function build() {
  const d = new Dish(458);
  d.turn(14, [0,0], [[88,0,0x88512b,'wood'], [113,37,0xad6b34,'wood'], [117,42,0x764022,'wood'],
    [120,50,0xd99649,'wood'], [111,51,0xeac18d,'fabric'], [85,13,0xb95031,'fabric'], [0,13,0xaf452b,'fabric']], 0,0,0.84);
  // Three overlapping garlic naans with toasted, blistered tops.
  for (let j = 0; j < 3; j++) {
    const h = 25 + j*21, a = 0.6 - 0.42*j, x = (j-1)*7;
    // Hand-stretched teardrop outline with a softly uneven, puffed edge.
    const naan = new SphereGeometry(1,10,4);
    const p = naan.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i), v = p.getZ(i);
      const bump = 1 + 0.071*Math.sin(6*u + j)*Math.cos(v*4);
      p.setXYZ(i, u*bump, p.getY(i)*bump, v*(1 - 0.38*u)*bump);
    }
    naan.scale(95,13,62);
    d.add(naan.rotateY(a).translate(x,h,0),'paint',d.tone(0xebb664));
    if (j < 2) continue;
    for (let i = 0; i < 11; i++) {
      const t = i*2.4, r = Math.sqrt((i+0.3)/12);
      const u = 82*r*Math.sin(t), v = 51*r*Math.cos(t)*(1 - 0.38*u/95);
      const px = x + u*Math.cos(a) + v*Math.sin(a), pz = v*Math.cos(a) - u*Math.sin(a);
      const y = h + 10*Math.sqrt(1-r*r*0.8);
      d.oval([px,y,pz],[7+d.random()*12,5,9],d.tone(i%3 ? 0xae5720 : 0x6e3118),5,2,t);
      if (i%2) d.leaf(px+8,y+1,pz+5,15,8,t);
    }
  }
  d.box([25,6,18],[13,81,-14],'paint',0xffe18b,0.42);
  return d.finish();
}
