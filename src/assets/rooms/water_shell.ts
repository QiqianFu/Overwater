import { rng } from '../../spike/geometry';
import type { Mat, V3 } from '../kit';
import { Villa, brass, cedar, ebony, floor, glow, half, ink, shell, steel, teak } from './water_kit';

const siding = 0x382f2a, dark = 0x241f1d, pile = 0x675949, shingle = 0x706e69;
function roof(k: Villa) {
  const near = k.near, random = rng(412);
  const tone = (color:number, spread:number) => k.tone(color,spread);
  // Opposing cross hips over the bedroom and the screened service court.
  const eaves: V3[] = [
    [-6.5, 4.82, 3.15], [0.35, 4.82, 3.15], [0.35, 4.82, 2.22], [6.5, 4.82, 2.22],
    [6.5, 4.82, -6.23], [-0.35, 4.82, -6.23], [-0.35, 4.82, -5.5], [-6.5, 4.82, -5.5],
  ];
  for (const p of eaves) p[0] = -p[0];
  // The ridge cap brings the peak to 7.26 m.
  const peakY = 7.2;
  const front: V3 = [3.075, peakY, -0.27], left: V3 = [3.075, peakY, -1.64];
  const right: V3 = [-3.075, peakY, -1.64], rear: V3 = [-3.075, peakY, -2.81];
  const peaks = [front, front, left, right, rear, rear, right, left];
  const valleys = [2, 6], soffit = 4.6;
  const ridges = [[front, left], [left, right], [right, rear]];
  const mix = (a: V3, b: V3, t: number): V3 =>
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const low = ([x, , z]: V3): V3 => [x, soffit, z];
  eaves.forEach((a, i) => {
    const j = (i + 1) % eaves.length, b = eaves[j], c = peaks[j], d = peaks[i];
    const rows = near ? 11 : 1;
    for (let row = 0; row < rows; row++) {
      const u = row / rows, v = (row + 1) / rows;
      const p = mix(a, d, u), q = mix(b, c, u), r = mix(b, c, v), s = mix(a, d, v);
      const n = near ? Math.ceil(Math.hypot(p[0] - q[0], p[2] - q[2]) / 0.62) : 1;
      const color = tone(shingle, near ? 6 : 2);
      // Thin dark butt line, then stagger the joints in the shingle course.
      const l = near ? mix(p, s, 0.054) : p, h = near ? mix(q, r, 0.054) : q;
      if (near) k.face([l,h,q,p], 'wood', 0x484542);
      let start = l, top = s;
      for (let t = 1; t <= n; t++) {
        const f = t === n ? 1 : (t - 0.27 + random() * 0.54) / n;
        const end = mix(l, h, f), next = mix(s, r, f);
        k.face(c === d && row === rows - 1 ? [next,end,start] : [top,next,end,start],
          'wood', near ? tone(color, 11) : color);
        start = end;
        top = next;
      }
    }
    k.face([a,b,low(b),low(a)], 'wood', 0x44352c);
    {
      const valley = valleys.includes(i);
      k.beam(a, d, valley ? 0.23 : 0.16, valley ? 0.043 : 0.091,
        valley ? 'metal' : 'wood', valley ? 0x4c4945 : 0x827e76);
    }
  });
  for (const [a,b] of ridges) k.beam(a,b,.22,a[0]===b[0]?.103:.12,'wood',0x78746e);
  // The soffit stops at the walls. Both woven ceilings rise into the roof.
  for (const [l,r,a,b] of [[-6.5,-5.65,-6.23,2.22],[5.65,6.5,-5.5,3.15],
    [-5.65,.35,-6.23,-4.78],[.35,5.65,-5.5,-4.78],
    [-5.65,-.35,1.22,2.22],[-.35,.56,1.22,3.15],[.56,5.65,2.08,3.15]]) {
    const n = near?Math.ceil((b-a)/.16):1;
    for(let i=0;i<n;i++) {
      const v=a+(b-a)*i/n, u=a+(b-a)*(i+1)/n;
      k.face([[l,soffit,v],[r,soffit,v],[r,soffit,u],[l,soffit,u]],'wood',tone(0x52332c,5));
    }
  }
}

export function post(k:Villa,x:number,z:number,y:number,r=.17) {
  if (k.near) k.cylinder(r+.02,r,y+3,[x,-3,z],'wood',k.tone(pile),7);
  else k.box([r*2,y+3,r*2],[x,(y-3)/2,z],'wood',pile);
}

function foundation(k:Villa) {
  const xs=[-6.45,-4.12,-1.69,1.5,3.72,6.45], zs=[-4.53,-1.51,1.29,3.88];
  for(const z of zs) {
    for(const x of xs) post(k,x,z,1.2);
    if(z===-1.51) {
      for(const s of [-1,1]) k.box([5.96,.23,.31],[s*3.795,1.315,z],'wood',dark);
    } else k.box([13.55,.23,.31],[0,1.315,z],'wood',dark);
    if (z===-4.53||z===3.88) for (const i of [0,4]) for(const s of [-1,1])
      k.beam([xs[i],.45-s*.78,z+s*.17],[xs[i+1],.45+s*.78,z+s*.17],.095,.165,'wood',pile);
  }
  for(const s of [-1,1]) {
    k.box([.17,.23,5.51],[s*.817,1.315,-1.62],'wood',ebony);
    for (const x of [-6.45,6.45]) for(let i=0;i<3;i++)
      k.beam([x+s*.17,.43-s*.78,zs[i]],[x+s*.17,.43+s*.78,zs[i+1]],.095,.17,'wood',pile);

  }
  for(const x of [-.91,-3.8,-6.45]) post(k,x,-6.17,1.43);
  post(k,-1.81,6.13,1.43);

  // Two short headers frame the view down through the glass. Corner
  // piers show in perspective, leaving the centre clear all the way down.
  for(const z of [-3.388,-.952]) {
    k.box([1.46,.23,.14],[0,1.315,z],'wood',0xd6b78c);
    for(const x of [-.59,.59]) {
      if(!k.near) { post(k,x,z,1.2,.081); continue; }
      const lean=z<-2?0:-.39;
      // Continuous log profile with irregular splash bands and two raking piles.
      const levels=[-3,-.18,.04,.169,.275,.44,1.2], colors=[0x484438,0x69582c,0x9c763b,0x915734,0x786140,0x594a40];
      const p=(i:number,j:number):V3=>{
        const a=i*Math.PI/5, y=levels[j]+(j&&j<6?.033*Math.cos(3*a+j):0);
        return [x*(1-(1.2-y)*lean*.29)+.084*Math.sin(a),y,z+.084*Math.cos(a)+(1.2-y)*lean];
      };
      const base=Array.from({length:10},(_,i)=>p(i,0));
      k.face(base.reverse(),'wood',pile);
      if(z> -2) {
        k.box([.37,.23,.296],[x*.86,1.315,z+.218],'wood',0xc4a784);
        post(k,x*.67,z+.236,1.2,.075);
      }
      for(let i=0;i<10;i++) for(let j=0;j<6;j++)
        k.face([p(i,j),p(i+1,j),p(i+1,j+1),p(i,j+1)],'wood',k.tone(colors[j],9));
    }
    if(k.near) for(const x of [-.56,0,.56]) {
      const d=z<-2?1:-1;
      k.box([.078,.095,.036],[x,1.468,z+d*.033],'metal',0x646a68);
      k.box([.042,.042,.019],[x,1.492,z+d*.061],'metal',steel);
    }
  }
  // Separate structural slabs around the two through-openings.
  function finish(l:number,r:number,a:number,b:number,m:Mat,c:number,strip=.64) {
    k.block(l,r,1.43,1.697,a,b,'wood',dark);
    const n=k.near?Math.round((r-l)/strip):1, w=(r-l)/n;
    for(let i=0;i<n;i++) {
      const start=l+w*i, length=m==='wood'?(strip<.13?1.45:6):.72;
      let z=a;
      for (let j=0;z<b-.001;j++) {
        const end=k.near?Math.min(b,z+length*(j===0&&m==='wood'?.5+.24*(i%3):1)):b;
        const x=start+w, g=k.near?(m==='wood'?.003:.0035):0;
        const tone=k.tone(c,m==='wood'?10:3);
        // Recessed shadow joints with solid wood underneath.
        k.face([[start,1.7,end-g],[x-g,1.7,end-g],[x-g,1.7,z],[start,1.7,z]],m,tone);
        if(k.near && b>=4.22 && (i===0||i===n-1)) {
          const e=i===0?start:x-g;
          const edge:V3[]=[[e,1.697,z],[e,1.697,end-g],[e,1.7,end-g],[e,1.7,z]];
          k.face(i===0?edge:edge.reverse(),m,tone);
        }
        z=end;
      }
    }
  }
  finish(-6.9,-5.49,-4.78,1.22,'wood',teak,.147);
  finish(-6.9,1.16,-6.5,-4.78,'wood',teak,.147);
  finish(1.16,6.9,-4.95,-4.78,'wood',teak,.147);
  finish(5.49,6.9,-4.78,2.08,'wood',teak,.147);
  finish(-6.9,.56,1.22,4.22,'wood',teak,.147);
  finish(.56,6.9,2.08,4.22,'wood',teak,.147);
  finish(-2.43,-1.14,4.22,6.5,'wood',teak,.147);
  k.block(.56,.84,1.43,1.7,1.22,2.08,'wood',dark);
  finish(.84,5.49,-4.78,2.08,'wood',0x50332e,.109);
  finish(-5.49,-2.91,-3.12,1.22,'marble',0xbeb6ae);
  finish(-2.91,-.84,-4.78,1.22,'marble',0xbeb6ae);
  for(const [a,b] of [[-4.78,-3.41],[-.93,1.22]]) finish(-.84,.84,a,b,'marble',0xd9cdb9);
  for(const s of [-1,1]) {
    k.box([.125,.27,2.48],[s*.7775,1.565,-2.17],'metal',ink);
    k.box([1.426,.266,.04],[0,1.565,-2.17+s*1.218],'metal',ink);
    k.box([.017,.036,2.394],[s*.7055,1.6205,-2.17],'metal',steel);
    if(k.near) for(const z of [-3.17,-2.47,-1.77,-1.15]) {
      k.box([.057,.067,.064],[s*.6865,1.6075,z],'metal',0x626963);
      k.box([.015,.028,.03],[s*.6505,1.6075,z],'metal',steel);
    }
  }
  for(let i=0;i<18;i++) k.box([.121,.09,1.65],[-5.49+(i+.5)*2.58/18,1.655,-3.95],'wood',k.tone(cedar));
  for (const x of [-5.415,-4.205,-2.98]) k.box([.105,.18,1.66],[x,1.52,-3.95],'wood',dark);
  for (const z of [-4.68,-3.18]) k.box([2.58,.18,.106],[-4.2,1.52,z],'wood',dark);
}

export function screen(k:Villa,x:number,z:number,length:number,alongZ:boolean,height:number) {
  const count=Math.round(length/.94), angle=alongZ?half:0;
  const base=alongZ?1.945:1.7;
  height-=base-1.7;
  k.slats(x,z,length-.09,base+.055,base+height-.055,Math.round(height/(alongZ?.063:.083)),0x423733,angle,.09);
  for(let i=0;i<=count;i++) {
    const u=(length-.08)*(i/count-.5);
    k.box([.08,height,.134],[x+(alongZ?0:u),base+height/2,z+(alongZ?u:0)],alongZ?'metal':'wood',alongZ?0x9b9893:dark,angle);
  }
  for(const y of [base+.03,base+height-.03]) k.box([length+.004,.066,.14],[x,y,z],'wood',siding,angle);
}

export function shell309(k:Villa) {
  foundation(k);
  roof(k);
  k.trim={plaster:.003,marble:.0015};
  const near=k.near;
  // Perimeter runs wind around the two projecting bays. The return at
  // x=.56 defines the shallow alcove in front of the study window.
  function wall(x:number,z:number,u:number,v:number,lo=1.7) {
    const w=Math.hypot(u-x,v-z), theta=Math.atan2(z-v,u-x), dx=(v-z)/w, dz=(x-u)/w;
    const cx=(x+u)/2, cz=(z+v)/2;
    const box=(h:number,y:number,d:number,offset:number,m:Mat,c:number,less=0)=>
      k.box([w-less,h,d],[cx+dx*offset,y,cz+dz*offset],m,c,theta);
    box(4.6-lo,(4.6+lo)/2,.13,-.095,'plaster',shell);
    const n=near?Math.round((4.6-lo)/.138):1;
    for(let i=0;i<n;i++) box((4.6-lo)/n-.004,lo+(4.6-lo)*(i+.5)/n,.03,-.015,'wood',k.tone(siding),.0024);
    if(lo===floor&&near) box(.082,1.7475,.017,-.1685,'wood',ink,.006);
  }
  wall(-5.65,1.22,-5.65,-4.78);
  wall(-5.65,-4.78,-5.49,-4.78);
  wall(-5.49,-4.78,-2.91,-4.78,4.17);
  wall(-2.91,-4.78,-.82,-4.78);
  wall(-.82,-4.78,.82,-4.78,4.18);
  wall(.82,-4.78,5.65,-4.78);
  wall(5.65,-4.78,5.65,2.08);
  wall(5.65,2.08,5.3,2.08);
  wall(5.3,2.08,1.1,2.08,4.18);
  wall(1.1,2.08,.56,2.08);
  k.block(.549,.558,1.706,4.598,1.922,2.078,'wood',dark);
  wall(.56,1.92,.56,1.22);
  wall(.56,1.22,-.73,1.22,4.18);
  for(const s of [-1,1]) k.box([.18,2.48,.158],[s*.625,2.94,1.14],'wood',ink);
  for(const y of [1.7565,4.1275]) k.box([1.07,.113,.158],[0,y,1.14],'wood',ink);
  k.block(.715,.84,1.7,4.6,1.06,1.22,'marble',shell);
  k.block(.56,.715,4.18,4.6,1.06,1.22,'wood',dark);
  k.block(-.73,-.715,1.7,4.18,1.06,1.22,'wood',ink);
  wall(-.73,1.22,-1.15,1.22);
  wall(-1.15,1.22,-5.31,1.22,4.18);
  wall(-5.31,1.22,-5.65,1.22);
  for(const [x,z] of [[-5.65,-4.78],[5.65,-4.78],[5.65,2.08],[.56,2.08],[-5.65,1.22]]) {
    k.box([.113,2.9,.113],[x,3.15,z],'wood',dark);
  }
  screen(k,-4.2,-4.71,2.58,false,2.47);
  screen(k,-4.12,-6.39,5.36,false,2.66);
  screen(k,-6.79,3.83,5.14,true,2.18);
  k.block(-6.857,-6.723,1.7,1.945,1.26,4.22,'wood',siding);
  k.block(-6.82,-6.723,1.94,1.945,4.225,6.217,'wood',siding);
  for(const s of [-1,1]) {
    for(const [a,b] of [[-4.62,-2.13],[-.94,s>0?1.92:1.06]]) {
      k.box([.16,2.9,b-a],[s*.92,3.15,(a+b)/2],'plaster',shell);
      if(!near) continue;
      const end=Math.min(1.06,b);
      for(let i=0;i<4;i++) for(let j=0;j<2;j++)
        k.box([.014,.646,(end-a)/2-.002],[s*.833,2.024+i*.648,a+(j+.5)*(end-a)/2],'marble',k.tone(0xded4c3,3));
      k.box([.024,.072,b-a-.006],[s*1.013,1.7405,(a+b)/2],'wood',ink);
      const v=a< -2.2?-2.61:-.61;
      k.box([.014,.103,.24],[s*.819,1.973,v],'metal',steel);
      k.box([.006,.05,.202],[s*.809,1.976,v],'lamp',glow);
      for(let i=-1;i<=1;i++) k.box([.007,.006,.204],[s*.8025,1.976+.013*i,v],'metal',0x656666);
    }
    k.box([.16,.42,1.19],[s*.92,4.39,-1.535],'marble',0xded4c3);
    k.box([.262,.095,2.49],[s*.9595,4.2255,-.95],'wood',ink);
    // proud of the wall ends, which close the reveal behind them
    for(const z of [-2.166,-.904]) k.box([.196,2.48,.084],[s*.917,2.94,z],'wood',ink);
    k.box([.15,.31,.11],[s*1.27,3.43,-4.835],'lamp',glow);
    for(const y of [3.25,3.61]) k.box([.19,.05,.17],[s*1.27,y,-4.865],'metal',ink);
  }
  // Black stone skirting and painted timber at the study recess.
  for(const x of [-.82,.82]) k.box([.017,.066,2.386],[x,1.738,-3.425],'wood',ink);
  k.block(-.838,.838,4.27,4.36,-4.625,1.065,'plaster',shell);
  for(const [l,r,z,c] of [[-.82,.82,-4.76,ink],[-5.31,-1.15,1.22,cedar],[1.1,5.3,2.08,cedar]]) {
    for(const x of [l-.036,r+.036]) k.box([.077,2.466,.203],[x,2.937,z],'wood',c);
    k.box([r-l+.15,.087,.213],[(l+r)/2,4.2135,z],'wood',c);
    k.box([r-l,.009,.074],[(l+r)/2,1.7045,z],'metal',steel);
  }
  k.trim={};
  if(!near) return;
  // Brass room number in seven-segment strokes.
  for(const [x,z,sign] of [[-1.27,-4.79,-1],[.845,2.09,1]]) {
    k.box([.277,.132,.02],[x,3.02,z],'metal',brass);
    ['abgcd','abcdef','abcdfg'].forEach((digit,i)=>{
      const u=x+sign*(i-1)*.066;
      for(const ch of digit) {
        const hor='agd'.includes(ch);
        k.box([hor?.044:.009,hor?.009:.043,.004],[u+sign*(hor?0:'bc'.includes(ch)?.021:-.021),
          3.02+({a:.046,b:.023,c:-.023,d:-.046,e:-.023,f:.023,g:0}[ch]!),z+sign*.012],'metal',ink);
      }
    });
  }
  for(const x of [2.02,4.91]) {
    k.box([1.086,.328,.034],[x,2.81,-4.797],'wood',ink);
    k.slats(x,-4.834,.98,2.69,2.93,5,siding,0,.04);
  }
  for(const x of [-3.17,3.2]) {
    const z=x<0?1.63:2.67;
    k.box([.165,.062,.165],[x,4.569,z],'metal',ink);
    k.box([.116,.012,.116],[x,4.532,z],'lamp',glow);
  }
}
