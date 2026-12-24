import type { AssetMeta } from '../kit';
import { Dish } from './dinner_shared/kitchen';

export const meta: AssetMeta = { footprint: [0.31, 0.28], height: 0.026, overwater: false };
export function build() {
  const d = new Dish(801);
  d.plate(154,0.9);
  // Cross-cut banana leaf with a pale spine and chevron veins.
  for (const s of [-1,1]) {
    const at = (j: number, edge: boolean): [number,number,number] => [
      (j-5)*(edge ? 16 : 24), edge ? 14.2 : 18, s*(edge ? 86 - (j-5)**2 : 0)];
    for (let j = 0; j < 10; j++) {
      const panel = [at(j,false),at(j,true),at(j+1,true),at(j+1,false)];
      d.face(s > 0 ? panel : panel.reverse(),'foliage',d.tone(s>0 ? 0x4f8838 : 0x397a36));
      const [x,y,z] = at(j,true);
      d.ribbon([[24*(j-5),18.5,0],[x,y+0.5,z]],1.8,0x91b849,'foliage');
    }
  }
  d.ribbon([[-120,18.6,0],[120,18.6,0]],4,0xb5cc69,'foliage');
  return d.finish();
}
