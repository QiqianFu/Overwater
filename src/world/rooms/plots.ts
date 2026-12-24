import { CELL, type Heightfield } from '../heightfield';
import { smooth } from '../geo';
import type { Asset } from '../assets';
import { keepSurface } from '../materials';
import { split } from './parts';

// Leave the original sea steps and pool, clear the central sunbeds and dining set.
export function privateDeck(asset: Asset) {
  const levels = asset.levels.map(g => {
    const p = g.attributes.position;
    const out = split(g,t => [0,1,2].every(j=>{
      const i = t*3+j, x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      return y>1.61 && y<4.45 && ((x>-2.1 && x<1.34 && z>3.48) || (x>3.9 && x<6.25 && z>2.8 && z<4.1));
    }))[0];
    keepSurface(out); return out;
  });
  return { ...asset, levels };
}

// Lower the sandy bottom around the two stairways. Piles end at -3 m.
export function swimmingHoles(field:Heightfield) {
  const {x0,z0,nx,nz,height}=field;
  for(const [x,z,r] of [[-476,168,11],[-536,183,18]]) {
    for(let j=Math.max(0,Math.floor((z-r-z0)/CELL));j<nz && z0+j*CELL<=z+r;j++)
      for(let i=Math.max(0,Math.floor((x-r-x0)/CELL));i<nx && x0+i*CELL<=x+r;i++) {
        const d=Math.hypot(x0+i*CELL-x,z0+j*CELL-z),k=j*nx+i;
        height[k]=Math.min(height[k],-2.75*smooth(r,r*.54,d));
      }
  }
}
