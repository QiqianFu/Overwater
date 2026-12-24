import type { AssetMeta } from '../kit';
import { Villa, cedar, pi } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.35,0.35],height:0.196,overwater:false};
export function build() {
  const k=new Villa();
  k.turned(0,0,0,[[0,0],[.079,0],[.161,.055],[.172,.08],[.164,.08],[.09,.024],[0,.024]],'wood',cedar,12);
  for(let j=0;j<6;j++){
    const a=j*2*pi/6;
    k.turned(.089*Math.cos(a),.026,.089*Math.sin(a),[[0,0],[.039,.013],[.047,.048],[.032,.083],[0,.086]],'foliage',[0xd18828,0xa3a543,0xa33429][j%3],7);
  }
  k.turned(0,.046,0,[[0,0],[.042,.019],[.055,.077],[.042,.114],[0,.126]],'foliage',0xdab346,8);
  k.cylinder(.006,.004,.023,[0,.172,0],'wood',cedar,5);
  return k.merge();
}
