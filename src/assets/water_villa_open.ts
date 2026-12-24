import type { Detail, RoomLight, Spot, V3 } from './kit';
import { build as closed, meta } from './water_villa';
import { Villa, clear, glow, mist } from './rooms/water_kit';
import { shell309 } from './rooms/water_shell';
import { deck } from './rooms/water_deck';
import { interior } from './rooms/water_interior';
import { bath, stool } from './rooms/water_bath';
import { t } from '../world/language';

export { meta };
export { sheer } from './rooms/water_interior';
export { doors } from './rooms/water_doors';

// Villa 309. All floors and the sun deck are at 1.70. The pool floor is
// at .678, the landing at .62 and the lowest sea stair at -.90.
export function build(detail:Detail) {
  if (!detail) {
    // Reflect the distant mesh explicitly, exchanging corners to keep winding.
    const g=closed(0);
    for(const [key,a] of Object.entries(g.attributes)) {
      for(let i=0;i<a.count;i+=3) {
        if(key==='position'||key==='normal') for(let j=0;j<3;j++) a.setX(i+j,-a.getX(i+j));
        for(let j=0;j<a.itemSize;j++) {
          const p=(i+1)*a.itemSize+j,q=p+a.itemSize;
          [a.array[p],a.array[q]]=[a.array[q],a.array[p]];
        }
      }
    }
    return g;
  }
  const k=new Villa(detail===2);
  shell309(k);
  interior(k);
  bath(k);
  deck(k);
  return k.merge();
}

export function glass() {
  const k=new Villa();
  k.block(-5.36,-4.39,3.924,4.1,-3.129,-3.111,'glass',clear);
  k.block(-3.995,-3.025,3.924,4.1,-3.129,-3.111,'glass',mist);
  k.box([1.43,.059,2.4],[0,1.6705,-2.17],'glass',0x8ed6d2);
  k.box([1.07,2.262,.023],[0,2.944,1.15],'glass',clear);
  k.box([.767,.016,.734],[-.64,2.341,3.49],'glass',0xabc7bf);
  k.block(-4.34,-4.222,1.7,4.1,-3.129,-3.111,'glass',clear);
  k.block(-4.158,-4.038,1.7,4.1,-3.129,-3.111,'glass',mist);
  k.block(-4.2,-4.18,1.7,4.25,-4.63,-3.166,'glass',mist);
  return k.merge();
}

// Locked up: the curtains are drawn behind every pane, as in the villas next door (water_villa.ts), and dark boards close
// the gaps round the entrance, the screened court and the floor of glass. The planes lie inside the frames of the shut doors.
const bays=[[1.1,5.3,2.08],[-5.31,-1.15,1.22]];
export function shut(detail:Detail) {
  const k=new Villa(detail===2), drape=[0xb8c5c4,0xd5d9d0,0xc9d1ca];
  const pane=(l:number,r:number,lo:number,hi:number,z:number,n:number)=>{
    for(let i=0;i<n;i++) {
      const a=l+(r-l)*i/n, b=l+(r-l)*(i+1)/n;
      k.face([[a,lo,z],[b,lo,z],[b,hi,z],[a,hi,z]],'glass',n>1?k.tone(drape[i%3],4):0xc8cfca);
    }
  };
  for(const [l,r,z] of bays) {
    // the two leaves in the middle run in a track of their own, 52 mm further in
    const w=(r-l)/4, n=detail===2?15:1;
    pane(l-.03,l+w,1.7,4.19,z+.009,n); pane(r-w,r+.03,1.7,4.19,z+.009,n); pane(l+w-.3,r-w+.3,1.7,4.19,z-.043,2*n);
    // from afar the leaves are left out: their stiles are drawn on the panes
    if(detail<2) for(let i=0;i<=4;i++) k.box([.1,2.49,.05],[l+(r-l)*i/4,2.945,z+.01],'wood',0x754832);
  }
  pane(-.55,.55,1.8,4.09,1.162,detail===2?15:1);
  k.block(-.86,.86,1.69,4.2,-4.765,-4.755,'wood',0x141419);
  k.block(-5.5,-2.9,1.6,4.2,-4.66,-4.65,'wood',0x141419);
  k.block(-5.5,-2.9,1.59,1.6,-4.9,-3,'wood',0x241f1d);
  k.block(-.77,.77,1.56,1.57,-3.42,-.92,'wood',0x382f2a);
  // The seams of the wall boards and the top of the walls let a hair of light through: a dark lining stands behind them.
  const line=(l:number,r:number,a:number,b:number)=>k.block(l,r,1.71,4.62,a,b,'wood',0x141419);
  for(const x of [-5.45,5.45]) line(x-.005,x+.005,-4.6,x<0?1.02:1.88);
  line(-5.45,5.45,-4.605,-4.595); line(-5.45,.76,1.015,1.025); line(.755,.765,1.02,1.88); line(.76,5.45,1.875,1.885);
  k.block(-5.75,5.75,4.612,4.622,-4.88,1.32,'wood',0x141419); k.block(.46,5.75,4.612,4.622,1.32,2.18,'wood',0x141419);
  return k.merge();
}
export const peeks=[
  {min:[-5.49,1.7,-4.76] as V3,max:[-2.91,4.17,-4.66] as V3,reach:20},
  {min:[-5.49,1.6,-4.78] as V3,max:[-2.91,1.7,-3.12] as V3,reach:20},
];

const spot=(kind:Spot['kind'],id:string,name:string,at:V3,look:V3):Spot=>({kind,id,name,at,look});
export const spots:Spot[]=[
  spot('bed','bed',t('四柱床', 'four-poster bed'),[3.18,2.41,-3.326],[3.18,2.79,6]),
  spot('sofa','daybed',t('日床', 'daybed'),[1.853,2.209,.163],[5.38,3,-2.3]),
  spot('chair','desk',t('书桌圆凳', 'desk stool'),[.105,2.155,.34],[0,2.71,1.24]),
  spot('tub','tub',t('按摩浴缸', 'whirlpool bath'),[-4.103,1.82,-1.075],[-5.37,3.01,-1.193]),
  spot('shower','shower',t('淋浴', 'shower'),[-4.834,1.7,-3.835],[-5.41,2.82,-3.715]),
  spot('toilet','wc',t('坐便器', 'toilet'),[-3.519,2.142,-4.084],[-3.52,2.93,-2.5]),
  spot('basin','basin',t('盥洗台', 'washstand'),[-1.702,1.714,-1.638],[-2.45,2.62,-1.638]),
  spot('tv','bed-tv',t('卧室电视', 'bedroom TV'),[5.385,3.014,-2.298],[3.18,2.5,-3]),
  spot('tv','bath-tv',t('浴室电视', 'bathroom TV'),[-5.385,3.014,-1.193],[-4.103,2.21,-1.075]),
  spot('minibar','bar',t('迷你吧', 'minibar'),[4.86,2.16,.68],[5.23,2.16,.68]),
  spot('coffee','coffee',t('咖啡机', 'coffee machine'),[5.05,2.84,.215],[5.18,2.74,.215]),
  spot('fan','fan',t('吊扇', 'ceiling fan'),[3.18,4.36,-1.776],[3.18,4.51,-1.776]),
  spot('chair','dressing',t('梳妆凳', 'dressing stool'),[stool[0],2.181,stool[2]],[stool[0],2.86,-4.6]),
  spot('pool','pool',t('无边泳池', 'infinity pool'),[-4.6,.678,5.34],[-4.6,1.88,9]),
  spot('sofa','bench',t('露台长椅', 'deck bench'),[6.46,2.1445,2.88],[-4,2.88,6]),
];
for(const [i,x] of [-6.049,-3.891].entries())
  spots.push(spot('lounger','sun-'+i,t('日光躺椅', 'sun lounger'),[x,2.1625,3.299],[x,2.37,7]));
for(const s of [-1,1]) spots.push(spot('chair','deck-'+(s+1)/2,t('露台座椅', 'deck chair'),[-.64+s*.793,2.142,3.312],[-.64,2.42,3.49]));

export const lights:RoomLight[]=[];
function light(kind:RoomLight['kind'],at:V3,range:number,color=glow) {
  lights.push({kind,at,color,range});
}
const lamps:V3[]=[[1.424,3.21,-4.081],[4.899,3.21,-4.081],[1.58,3.21,1.37],[-5.334,3.95,-2.64],[-5.334,3.95,.326]];
lamps.forEach((p,i)=>{
  light('lamp',p,3.4);
  spots.push(spot('lamp','lamp-'+i,i<3?t('落地灯', 'floor lamp'):t('浴室壁灯', 'bathroom wall light'),p,[p[0],p[1]-.35,p[2]]));
});
for(const [l,r,a,b] of [[1,5.49,-4.62,1.92],[-5.49,-1,-3.126,1.06]]) {
  for(const x of [l+1.085,r-1.085]) for(const z of [a+1.074,b-1.074]) light('spot',[x,5.069,z],3.2);
  for(const x of [l+.19,r-.19]) for(const f of [.25,.75]) light('cove',[x,4.374,a+(b-a)*f],2.45,0xffce82);
  for(const z of [a+.19,b-.19]) light('cove',[(l+r)/2,4.374,z],2.45,0xffce82);
}
for(const s of [-1,1]) {
  for(const z of [-2.61,-.61]) light('spot',[.74*s,1.98,z],1.22);
  light('lamp',[s*1.27,3.43,-4.94],2.7);
}
light('spot',[-1.945,4.19,-4.02],2.4);
for(const z of [-3.937,.58]) light('spot',[0,4.18,z],2.75);
for(const x of [-3.17,3.2]) light('spot',[x,4.46,x<0?1.63:2.67],3.34);
for(const x of [-6.1,-5.12,-4.14]) light('spot',[x,1.41,4.49],1.63,0x9eeaff);
