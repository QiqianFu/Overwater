import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AssetMeta, Detail, Spot, RoomLight, V3 } from './kit';
import { build as closed } from './beach_villa';
import { Villa } from './rooms/beach_kit';
import { shell } from './rooms/beach_shell';
import { bedroom, beds, lamps, curtains } from './rooms/beach_bedroom';
import { linen } from './rooms/beach_linen';
import { bath } from './rooms/beach_bath';
import { exterior, loungers, mirror } from './rooms/beach_deck';
import { t } from '../world/language';
export { glass } from './rooms/beach_shell';
export { doors } from './rooms/beach_doors';

export const meta: AssetMeta = { footprint:[4.75,16], height:5.15, overwater:false };
// Sand 0, approach steps .175, continuous floor .35, garden slabs .395.
// In bv_130 space 129 is at (-4.746,.010), 131 at (5.943,-1.512)
// turned +.2455. At the entrance centre the +x gap is 1.46 m.
export function build(detail: Detail) {
  if (!detail) return mirror(closed(0));
  const k = new Villa(), near = detail===2;
  shell(k,detail);
  bedroom(k,near);
  bath(k,near);
  const parts=[exterior(detail),k.merge()];
  if(near) parts.push(curtains(false),linen());
  return mergeGeometries(parts);
}

// The bathroom door and the window beside it have open blades.
export const peeks=[{min:[-2.1,.35,-2.3] as V3,max:[.76,2.75,-2.1] as V3,reach:40}];

export function sheer() {
  return curtains(true);
}

export const spots: Spot[] = [];
function spot(id:string,kind:Spot['kind'],name:string,at:V3,look:V3) {
  spots.push({id,kind,name,at,look});
}
for (const [i,z] of beds.entries()) {
  spot('bed'+(i+1),'bed',i?t('靠海的床', 'bed by the sea'):t('靠浴室的床', 'bed by the bathroom'),[-.91,.99,z],[1.98,1.61,1.52]);
  spot('lamp'+(i+1),'lamp',t('床头灯', 'bedside lamp'),[-1.91,1.12,lamps[i]],[-.16,1.04,z]);
  const x=loungers[i];
  spot('lounger'+(i+1),'lounger',t('露台躺椅', 'deck lounger'),[x,.772,6.256],[x,1.37,12]);
}
spot('daybed','sofa',t('窗边榻', 'window daybed'),[-.72,.835,4.065],[1.22,1.4,5.91]);
spot('floor-lamp','lamp',t('落地灯', 'floor lamp'),[-1.952,1.71,4.029],[-.22,1.27,3.64]);
spot('stool','chair',t('梳妆凳', 'dressing stool'),[-1.186,.803,-1.28],[-2,1.64,-1.527]);
spot('tv','tv',t('电视', 'TV'),[2.012,1.53,1.525],[2.15,1.53,1.525]);
spot('minibar','minibar',t('迷你吧', 'minibar'),[1.648,.943,3.105],[2,.85,3.105]);
spot('coffee','coffee',t('咖啡机', 'coffee machine'),[1.78,1.465,2.708],[2,1.465,2.708]);
spot('wardrobe','wardrobe',t('衣柜', 'wardrobe'),[1.496,1.45,-1.566],[1.496,1.45,-2]);
spot('fan','fan',t('吊扇', 'ceiling fan'),[0,3.155,1.32],[0,3.78,1.32]);
spot('shower','shower',t('淋浴', 'shower'),[1.612,.35,-3.334],[2.13,1.52,-3.30]);
spot('basin','basin',t('洗手台', 'washbasin'),[-.886,1.21,-2.599],[-.886,1.15,-2.36]);
spot('toilet','toilet',t('马桶', 'toilet'),[-1.68,.753,-3.639],[1,1.39,-3.639]);
spot('tub','tub',t('按摩浴缸', 'whirlpool bath'),[0,.714,-7.013],[0,1.92,-4.69]);

export const lights: RoomLight[] = [
  {kind:'lamp',at:[-1.952,1.71,4.029],color:0xffda99,range:2.65},
  {kind:'spot',at:[1.45,2.77,1.25],color:0xffe6c6,range:2.85},
  {kind:'spot',at:[1.58,2.88,2.81],color:0xffe6c6,range:3.15},
  {kind:'spot',at:[-1.58,2.88,-.96],color:0xffe6c6,range:2.7},
  {kind:'cove',at:[0,3.48,1.32],color:0xffdcad,range:4.8},
  {kind:'spot',at:[-1.32,2.71,-2.94],color:0xffe6c6,range:3.1},
  {kind:'spot',at:[1.39,2.71,-3.024],color:0xffedcf,range:2.93},
  {kind:'lamp',at:[-2.145,2.075,6.66],color:0xffd092,range:3.1}
];
for(const z of lamps) lights.push({kind:'lamp',at:[-1.91,1.12,z],color:0xffd08a,range:2.54});
for(const s of [-1,1]) lights.push({kind:'lamp',at:[1.88*s,2.11,-5.004],color:0xffdfb7,range:2.81});
