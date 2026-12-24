import type { AssetMeta } from '../kit';
import { Villa } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.094,0.094],height:0.164,overwater:false};
export function build() {
  const k=new Villa();
  k.turned(0,0,0,[[0,0],[.036,0],[.037,.006],[.006,.012],[.005,.068],[.031,.081],[.046,.113],[.036,.161],[.033,.161],[.041,.113],[.026,.086],[0,.075]],'glass',0xb6cbce,16);
  return k.merge();
}
