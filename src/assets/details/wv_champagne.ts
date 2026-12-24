import type { AssetMeta } from '../kit';
import { Villa, brass } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[.097,.097],height:.336,overwater:false};
export function build() {
  const k=new Villa();
  k.turned(0,0,0,[[0,0],[.037,0],[.046,.009],[.046,.169],[.043,.192],[.034,.214],[.021,.235],[.018,.25],[0,.25]],'glass',0x1f302a,16);
  k.turned(0,.243,0,[[.02,0],[.015,.047],[.017,.071],[.019,.074],[.018,.087],[0,.093]],'metal',brass,12);
  k.cylinder(.047,.047,.084,[0,.043,0],'paint',0xe4dacc,16);
  k.cylinder(.047,.047,.005,[0,.127,0],'metal',brass,16);
  k.box([.024,.018,.002],[0,.101,.047],'paint',0x393235);
  return k.merge();
}
