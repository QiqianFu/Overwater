import type { AssetMeta } from '../kit';
import { Villa, brass } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.074,0.076],height:0.266,overwater:false};
export function build() {
  const k=new Villa();
  k.turned(0,0,0,[[0,0],[.033,0],[.036,.009],[.036,.15],[.032,.168],[.015,.194],[.014,.244],[0,.244]],'glass',0x355b52,12);
  k.cylinder(.0365,.0365,.084,[0,.043,0],'paint',0xd7c99e,12);
  k.cylinder(.016,.016,.022,[0,.244,0],'metal',brass,12);
  k.box([.024,.028,.003],[0,.089,.036],'paint',0x984f3a);
  return k.merge();
}
