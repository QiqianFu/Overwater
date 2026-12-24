import type { AssetMeta } from '../kit';
import { Villa, ivory, brass } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.176, 0.235], height: 0.021, overwater: false };

export function build() {
  const k = new Villa();
  k.round([.176,.003,.235],[0,.0015,0],'paint',0x31545c);
  k.box([.17,.014,.231],[0,.01,0],'paint',ivory);
  k.box([.176,.002,.235],[0,.018,0],'paint',0x307380);
  k.box([.003,.014,.23],[-.0865,.01,0],'paint',0x25454f);
  k.box([.112,.001,.019],[0,.0195,-.065],'paint',ivory);
  for(let j=0;j<3;j++) k.box([.076-.015*j,.001,.005],[0,.0195,.065+.009*j],'paint',brass);
  return k.merge();
}
