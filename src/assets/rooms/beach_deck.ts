import * as T from 'three/webgpu';
import { build, single } from '../beach_villa';
import { MAT, type Detail } from '../kit';
import { Villa, ebony } from './beach_kit';
import { plant } from './beach_bath';

export const width = .848;
export const loungers = [-1.12*width, .14*width];

// Mirror the closed plan to put the entrance on the same side as the wardrobe.
export function mirror(g: T.BufferGeometry, scale = width) {
  g.scale(-scale,1,1);
  for (const a of Object.values(g.attributes)) {
    const n = a.itemSize, v = a.array;
    for (let i=0;i<v.length;i+=3*n) for (let j=i;j<i+n;j++) {
      const first = v[j]; v[j] = v[j+n]; v[j+n] = first;
    }
  }
  return g;
}

export function exterior(detail: Detail) {
  const cuts = {room:0, trim:0};
  const g = build(detail,k => {
    single(k,cuts);
    if (detail === 2) k.lamp(-2.637,-.656);
  });
  // Keep the same random sequence for every board, including the ones after the court.
  const out = new T.BufferGeometry();
  for (const [name,a] of Object.entries(g.attributes)) {
    const n = a.itemSize, v = a.array;
    v.copyWithin(cuts.room*n,cuts.trim*n);
    out.setAttribute(name,new T.BufferAttribute(v.slice(0,v.length-(cuts.trim-cuts.room)*n),n));
  }
  return mirror(out);
}

// The original guest villa has chestnut cushions and a planter by the foot bath.
export function guestDeck(shell: T.BufferGeometry) {
  const g = shell.clone(), { position, mat, tint } = g.attributes, chestnut = new T.Color(0x815941);
  for (let i=0;i<position.count;i++) {
    if (Math.round(mat.getX(i)) === MAT.fabric && position.getZ(i)>5 && Math.abs(position.getZ(i)-6.816)>.08)
      tint.setXYZ(i,chestnut.r,chestnut.g,chestnut.b);
  }
  const k = new Villa();
  // The guest plot keeps the unscaled light positions, with a pendant above the lane.
  k.box([.027,.71,.027],[2.53,2.69,6.66],'metal',ebony);
  k.turn([1.926,.35,7.211],[[0,0],[.108,0],[.169,.038],[.22,.171],[.213,.183],[.193,.169],[.143,.069],[0,.049]],'ceramic',ebony,24);
  k.cylinder(.17,.174,.007,[1.926,.474,7.211],'poolWater',0x699e9a,24);
  k.turn([-1.927,.35,7.286],[[0,0],[.139,0],[.197,.071],[.216,.297],[.176,.442],[.153,.458],[.148,.422],[0,.405]],'ceramic',ebony,20);
  k.cylinder(.147,.147,.02,[-1.927,.755,7.286],'stone',0x433227);
  plant(k,-1.927,.775,7.286,.931,.339);
  const lights = build(2,k => { k.lamp(-2.16,5.005); k.lamp(2.53,6.66); });
  return [g,mirror(k.merge(),1/width),mirror(lights,1/width)];
}
