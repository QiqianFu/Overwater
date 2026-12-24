import type { V3 } from '../kit';
import { Villa, brass, ink, silk, teak } from './water_kit';

const sea = 0x226167;

// A woven throw over each foot, with contrasting selvedges and a small diamond repeat.
function runner(k: Villa, z: number) {
  const point = (u:number, i:number): V3 => {
    const v = [-.659,-.649,-.626,-.586,-.555,0,.555,.586,.626,.649,.659][i];
    const hem = Math.min(i,10-i), y = [.765,.803,.971,.995,.998,.999][hem];
    const wave = Math.sin(31*u+.42*i)+.35*Math.cos(69*u);
    return [-.416+.316*u,y+.002*wave,z+v+wave*.005*Math.max(0,1-hem*.3)];
  };
  for (let j=0;j<26;j++) for (let i=0;i<10;i++) {
    const a=j/26, b=(j+1)/26;
    k.face([point(a,i),point(a,i+1),point(b,i+1),point(b,i)],'fabric',
      k.tone(j===2||j===23 ? 0xd7ba82 : j===4||j===21 ? silk : j<2||j>23 ? 0x193f49 : sea,3));
  }
  for(let j=-5;j<=5;j++) {
    const v=z+j*.099;
    for (const [h,y,c] of [[.038,1.004,0xa6c7b9],[.024,1.006,sea]])
      k.face([[-.258-h,y,v],[-.258,y,v+h],[-.258+h,y,v],[-.258,y,v-h]],'fabric',c);
  }
}

// Three prints share one horizon. Relief strips keep the paper clear of the linen mat.
function print(k: Villa, j: number) {
  const z = 1.35+j*.89;
  k.box([.038,.77,.803],[-2.131,2.228,z],'wood',ink);
  k.box([.007,.718,.751],[-2.1085,2.228,z],'fabric',0xede3cd);
  const line = (u:number, h:number, d:number):V3 => [-2.103+.002*d,h,z+u];
  const edges = [1.936,2.005,2.064,2.12,2.195,2.248,2.52];
  const ripple = (i:number, a:number) => i===0||i===6 ? 0 : .021*Math.sin(4*a+i*.8)+.012*Math.sin(11*a+2*i);
  for(let i=0;i<6;i++) for(let m=0;m<12;m++) {
    const l = (m-6)*.05, r = l+.05;
    const at = (u:number,n:number) => line(u,edges[n]+ripple(n,z+u),0);
    k.face([at(l,i),at(l,i+1),at(r,i+1),at(r,i)],'paint',k.tone([0x143f48,0x227079,0x459598,0x94c6b5,0xdab17a,0xf3d8a7][i],3));
  }
  if (!j) for(let m=0;m<24;m++) {
    const at = (i:number) => line(.081*Math.sin(i*Math.PI/12),2.367+.081*Math.cos(i*Math.PI/12),1);
    k.face([line(0,2.367,1),at(m),at(m+1)],'paint',0xc95f36);
  }
  if (j) for (let m=0;m<7;m++) {
    const u=j*(.22-m*.064), h=2.025+.047*m;
    const a=line(u,h,1), b=line(u+.04*j,h+.11,1), c=line(u+.027*j,h+.021,1);
    k.face(j>0?[a,b,c]:[a,c,b],'paint',0x17414a);
  }
}

export function linen() {
  const k = new Villa();
  for(const z of [.34,2.36]) {
    runner(k,z);
    k.soft([.044,.51,1.383],[-2.012,1.308,z],'fabric',0x99704e,.019);
    k.soft([.034,.472,1.347],[-1.978,1.307,z],'fabric',0xdbc6a1,.015);
  }
  for(const j of [-1,0,1]) print(k,j);
  k.box([.077,.038,3.463],[-2.076,1.638,1.35],'wood',teak);
  k.box([.007,.009,3.436],[-2.034,1.635,1.35],'metal',brass);
  // Reed backing around the television and a narrow ledge for the tea service.
  for (let i=0;i<27;i++) k.box([.021,1.425,.067],[2.138,1.503,.54+i*.074],'wood',k.tone(0x996e4b,9));
  k.box([.295,.0325,1.042],[1.991,1.98175,3.109],'wood',teak);
  k.box([.009,.012,.996],[1.839,1.981,3.109],'metal',brass);
  for (const z of [2.708,3.49]) k.beam([2.121,1.798,z],[1.914,1.9655,z],.017,.022,'metal',brass);
  k.box([1.53,.065,.019],[-1.31,.466,-2.739],'wood',teak);
  // A floating shelf under the vanity.
  k.box([1.545,.044,.466],[-1.31,.502,-2.519],'wood',teak);
  return k.merge();
}
