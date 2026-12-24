import type { AssetMeta } from '../kit';
import { Villa, shell, silk } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.153,0.153],height:0.097,overwater:false};
export function build() {
  const k=new Villa();
  k.turned(0,0,0,[[0,0],[.048,0],[.076,.011],[.073,.016],[.039,.009],[0,.009]],'ceramic',shell,12);
  k.turned(0,.009,0,[[0,0],[.026,0],[.04,.057],[.039,.073],[.034,.073],[.032,.042],[.023,.009],[0,.009]],'ceramic',silk,14);
  k.pipe([[.036,.068,0],[.059,.071,0],[.063,.05,0],[.035,.03,0]],.005,silk,8,6,'ceramic');
  return k.merge();
}
