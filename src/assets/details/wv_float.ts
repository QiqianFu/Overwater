import type { AssetMeta } from '../kit';
import { Villa } from '../rooms/water_kit';

export const meta:AssetMeta={footprint:[.343,.245],height:.164,overwater:false};
export function build() {
  const k=new Villa();
  k.soft([.341,.054,.235],[0,.027,0],'paint',0xd67483,.026);
  k.soft([.332,.042,.211],[0,.075,.008],'paint',0xf09da6,.02,.057);
  k.soft([.302,.061,.122],[0,.1265,.004],'paint',0xf08b9a,.03,-.062);
  k.cylinder(.017,.014,.014,[-.091,.147,.018],'paint',0xefbdc0,8);
  return k.merge();
}
