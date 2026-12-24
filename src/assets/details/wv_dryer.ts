import type { AssetMeta } from '../kit';
import { Villa, black, ink, steel } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[0.255,0.078],height:0.189,overwater:false};
export function build() {
  const k=new Villa();
  k.soft([.178,.077,.077],[-.034,.0385,0],'paint',black,.034);
  k.soft([.043,.15,.056],[-.084,.103,-.004],'paint',ink);
  k.beam([.054,.04,0],[.121,.04,0],.039,.047,'metal',steel);
  k.pipe([[-.083,.175,-.004],[-.008,.123,-.004],[.013,.028,-.004]],.007,black,7);
  return k.merge();
}
