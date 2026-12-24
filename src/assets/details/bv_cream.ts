import type { AssetMeta } from '../kit';
import { Villa, ivory } from '../rooms/beach_kit';

export const meta: AssetMeta = { footprint: [0.063, 0.063], height: 0.169, overwater: false };

export function build() {
  const k = new Villa();
  k.cylinder(.024,.025,.021,[0,0,0],'paint',0xe69036,12);
  k.turn([0,.021,0],[[0,0],[.023,0],[.031,.13],[.029,.146],[0,.146]],'paint',ivory,12);
  k.cylinder(.029,.029,.031,[0,.084,0],'paint',0xeeb13e,12);
  k.cylinder(.03,.03,.011,[0,.121,0],'paint',0x258993,12);
  return k.merge();
}
