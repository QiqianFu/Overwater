import type { AssetMeta } from '../kit';
import { Villa, ivory, red, brass } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.124, 0.063], height: 0.186, overwater: false };

export function build() {
  const k = new Villa();
  k.round([.12,.16,.061],[0,.091,0],'paint',0xde7734,.027);
  for(const y of [.0055,.1765])k.box([.124,.011,.021],[0,y,0],'paint',brass);
  k.round([.075,.063,.006],[0,.1,.0335],'paint',red);
  k.box([.058,.009,.002],[0,.101,.0375],'paint',ivory);
  return k.merge();
}
