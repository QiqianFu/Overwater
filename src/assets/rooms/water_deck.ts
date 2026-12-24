import { rng } from '../../spike/geometry';
import * as T from 'three/webgpu';
import type { V3 } from '../kit';
import { Villa, brass, cedar, ebony, half, ink, pi, shell, steel, teak } from './water_kit';
import { post } from './water_shell';

const wicker=0x947a65, cane=0xb69e86;

function pool(k:Villa) {
  const l=-6.64, r=-2.625, back=4.405, front=6.40, y=.668, water=1.878;
  for (const x of [-6.48,-2.785]) {
    for(const z of [4.545,6.144]) post(k,x,z,.365);
    k.box([.23,.193,2.12],[x,.4615,5.345],'wood',cedar);
  }
  k.block(-6.82,-2.445,.558,y,4.225,6.464,'plaster',shell);
  for (const [a,b] of [[-6.82,l],[r,-2.445]]) {
    k.block(a,b,y,1.89,4.225,6.464,'plaster',shell);
    k.block(a,b,1.89,1.94,4.225,6.464,'mosaic',0x517ba8);
  }
  k.block(l,r,y,1.89,4.225,back,'plaster',shell);
  k.block(l,r,1.89,1.94,4.225,back,'mosaic',0x517ba8);
  k.block(l,r,y,1.868,front,6.464,'mosaic',0x225793);
  k.block(l,r,y,y+.01,back,front,'mosaic',0x134575);
  k.block(l,r,y+.01,1.89,back,back+.01,'mosaic',0x7dbbd3);
  for(const x of [l+.005,r-.005]) k.box([.01,1.202,front-back-.01],[x,1.289,5.4075],'mosaic',0x5fa7c5);
  k.face([[l+.01,water,6.404],[r-.01,water,6.404],[r-.01,water,back+.01],[l+.01,water,back+.01]],'poolWater',0x103e71);
  // Submerged shelf and two steps at the stair end.
  for(let i=0;i<3;i++) k.block(r-.41-.38*i,r-.03-.38*i,.688,1.64-i*.314,4.425,5.08,'mosaic',0x84c3d6);
  if(!k.near) return;
  // Individual glazed squares around the waterline with narrow grout joints.
  const glaze=rng(183);
  const colors=[0x18467b,0x366698,0x6c94bb,0x214e89,0xc3d6e4,0x5784aa,0x93b7d0];
  function tessera(x:number,z:number) {
    const c=colors[Math.floor(glaze()*colors.length)];
    k.face([[x,1.941,z+.054],[x+.054,1.941,z+.054],[x+.054,1.941,z],[x,1.941,z]],'mosaic',c);
  }
  for(let i=0;i<71;i++) for(let j=0;j<3;j++) tessera(l+.005+i*.0564,4.23+j*.057);
  for(const x of [-6.82,r]) {
    for(let i=0;i<35;i++) for(let j=x< -6?2:0;j<3;j++) tessera(x+.005+j*.057,4.23+i*.057);
    k.box([.178,.019,.231],[x+.09,1.9495,6.348],'stone',0xe3d9cc);
  }
  k.block(l,r,1.868,1.94,6.404,6.464,'mosaic',0x47719d);
  for(let i=0;i<70;i++) tessera(l+.009+i*.057,6.406);
  for(const x of [-6.1,-5.12,-4.14]) {
    k.box([.11,.11,.014],[x,1.41,4.422],'metal',steel);
    k.box([.08,.08,.005],[x,1.41,4.431],'lamp',0xc3eaff);
  }
}

function stairs(k:Villa) {
  const cx=1.39, z=5.86;
  k.box([1.58,.164,1.24],[cx,.524,z],'wood',teak);
  for(let i=0;i<10;i++) k.box([.155,.014,1.24],[.679+i*.158,.613,z],'wood',k.tone(teak));
  for(const x of [.76,2.02]) post(k,x,z,.442,.125);
  const rail=[[-2.17,1.7],[-1.14,1.7],[.6,.62],[2.18,.62],[4.5,-.9]];
  for(const [x,y,n,rise] of [[-1.14,1.7,6,.18],[2.18,.62,8,.19]]) {
    for(let i=0;i<n;i++) k.box([.282,.09,1.18],[x+(i+.5)*.29,y-(i+1)*rise-.045,z],'wood',k.tone(0xc7a779,9));
    for(const v of [5.31,6.41]) k.beam([x,y-.215,v],[x+n*.29,y-n*rise-.215,v],.106,.194,'wood',cedar);
  }
  rail.forEach(([x,y],i)=>{
      const v=6.41;
      k.box([.076,1.164,.076],[x,y+.284,v],'wood',cedar);
      if(i) k.beam([rail[i-1][0],rail[i-1][1]+.89,v],[x,y+.89,v],.098,.048,'wood',0x765548);
  });
  if (k.near) {
    k.box([.066,1.162,.066],[-.27,1.445,6.41],'wood',cedar);
    k.box([.076,1.17,.076],[2.18,.908,5.31],'wood',cedar);
    k.box([.12,.18,.043],[2.18,1.22,5.369],'metal',steel);
    k.pipe([[2.18,1.24,5.39],[1.99,.79,5.41],[1.78,.83,5.42],[2.13,1.39,5.42]],.016,0xaea99b,16);
    k.beam([2.13,1.39,5.42],[2.19,1.49,5.46],.042,.067,'metal',steel);

  }
}

function parasol(k:Villa) {
  const x=-5.279,z=3.36;
  // Square timber locker tapers up to the socket. Door faces the house.
  k.add(new T.CylinderGeometry(.222,.338,.41,4).rotateY(pi/4).translate(x,1.905,z),'wood',cedar);
  k.box([.338,.03,.338],[x,2.125,z],'wood',teak);
  k.cylinder(.033,.027,2.237,[x,2.14,z],'wood',0x836453,12);
  k.cylinder(.052,.031,.098,[x,4.377,z],'metal',brass);
  if(k.near) {
    k.add(new T.BoxGeometry(.257,.315,.009).rotateX(.1974).translate(x,1.91,z-.201),'wood',0x422c29);
    for(const s of [-1,1]) k.beam([x+s*.176,1.738,z-.235],[x+s*.126,2.075,z-.168],.023,.018,'wood',teak);
    k.box([.017,.019,.038],[x,2.013,z-.192],'metal',steel);
    k.pipe([[x,3.16,z-.029],[x,2.96,z-.082],[x+.018,2.85,z-.074],[x+.053,2.92,z-.076],[x+.029,2.966,z-.079],[x+.01,2.781,z-.081]],.005,ink,12,4);
  }
  const n=k.near?40:10;
  const point=(i:number,j:number):V3=>{
    const a=i*pi*2/n, r=[.223,.218,.105,.116,.037][j]*(1+.18*Math.sin(8*a+.23*j));
    return [x+r*Math.sin(a),[3.016,3.052,3.693,3.79,4.377][j]+(j<2?.037*Math.sin(5*a):0),z+r*Math.cos(a)];
  };
  for(let i=0;i<n;i++) for(let j=0;j<4;j++)
    k.face([point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1)],'fabric',k.tone(j?0xf8f6f1:0xe7e2da,4));
  k.cylinder(.143,.129,.047,[x,3.698,z],'fabric',shell,16);
  for(const u of [-6.049,-3.891]) {
    // Hollow rattan box, hinged at the break between the seat and back.
    for(const s of [-1,1]) {
      k.box([.038,.394,1.807],[u+s*.352,1.922,3.2345],'weave',wicker);
      k.box([.666,.394,.037],[u,1.922,3.2345+s*.885],'weave',wicker);
      k.box([.728,.025,.047],[u,1.7125,3.2345+s*.82],'metal',0x645245);
    }
    k.box([.742,.0435,1.114],[u,2.14075,3.581],'weave',cane);
    k.beam([u,2.527,2.36],[u,2.141,3.003],.738,.037,'weave',cane);
    if(!k.near) continue;
    for(const s of [-1,1]) {
      const v=u+s*.252;
      k.box([.036,.032,.723],[v,1.806,2.73],'metal',steel);
      for(let j=0;j<5;j++) k.box([.033,.029,.03],[v,1.836,2.455+.069*j],'metal',steel);
      k.beam([v,1.85,2.524],[v,2.36,2.613],.025,.029,'metal',cedar);
      k.beam([v,1.803,2.397],[u+s*.336,1.803,2.397],.026,.027,'metal',steel);
      k.beam([v,1.803,3.066],[u+s*.336,1.803,3.066],.026,.027,'metal',steel);
      k.beam([u+s*.37,2.5295,2.3558],[u+s*.37,2.1385,3.0072],.017,.044,'weave',wicker);
      k.box([.016,.04,1.108],[u+s*.373,2.141,3.581],'weave',wicker);
      for(let j=0;j<6;j++) k.box([.005,.009,1.798],[u+s*.373,1.769+j*.06,3.2345],'weave',k.tone(cane,8));
    }
    // Raised binding on the perimeter and across the foot, with the
    // interlaced 12 mm strands provided by the game's weave surface.
    for(let j=0;j<8;j++) k.box([.732,.009,.005],[u,1.755+j*.048,4.14],'weave',k.tone(cane));
    for(let j=0;j<19;j++) {
      const x=u+(j-9)*.037;
      k.box([.009,.003,1.105],[x,2.162,3.581],'weave',k.tone(0xbca18b));
      k.beam([x,2.5454,2.366],[x,2.1546,3.017],.009,.004,'weave',k.tone(0xbca18b));
    }
    k.box([.699,.035,.026],[u,2.118,3.014],'metal',cedar);
  }
}

function plant(k:Villa,x:number,z:number) {
  k.turned(x,1.7,z,[[0,0],[.155,0],[.233,.21],[.236,.32],[.197,.43],[.177,.43],[.18,.37],[0,.37]],'ceramic',0x30292a);
  for(let i=0;i<12;i++) {
    const a=i*2.4, len=.23+.052*(i%4), h=.18+.12*(i%3);
    const p=(r:number,b:number,y:number):V3=>[x+Math.cos(a)*r+Math.sin(a)*b,2.07+y,z+Math.sin(a)*r-Math.cos(a)*b];
    const stem=p(.025,0,0), base=p(.12,0,h*.78),mid=p(len*.76,0,h),tip=p(len,0,h*.73);
    k.beam(stem,base,.012,.012,'foliage',0x58672a);
    for(const s of [-1,1]) {
      const edge=p(len*.71,s*.059,h-.05);
      for(const tri of [[base,mid,edge],[edge,mid,tip]]) {
        k.face(tri,'foliage',k.tone(0x819539,20)).face(tri.reverse(),'foliage',0x637434);
      }
    }
  }
}

export function urn(k:Villa,x:number,z:number) {
  k.turned(x,1.7,z,[[0,0],[.142,0],[.218,.54],[.214,.59],[.15,.65],[.184,.785],[.165,.786],[.132,.64],[.19,.54],[0,.085]],'ceramic',0xb66c50,16);
}

export function deck(k:Villa) {
  pool(k);
  stairs(k);
  parasol(k);
  for(const [x,z,length,yaw] of [[6.77,3.1,2.1,half],[6.266,4.102,.924,0]]) {
    if(k.near) for(let i=0;i<9;i++) k.box([length,.112,.084],[x,1.77+i*.127,z],'wood',k.tone(0x322825),yaw);
    else k.box([length,1.146,.09],[x,2.273,z],'wood',ebony,yaw);
    k.box([length+.006,.065,.143],[x,2.872,z],'wood',cedar,yaw);
  }
  if(!k.near) return;
  for(const [x,z] of [[6.77,4.1],[6.77,2.12],[5.835,4.1]]) k.box([.093,1.144,.094],[x,2.272,z],'wood',ink);
  for(let i=0;i<5;i++) {
    k.box([.104,.061,1.87],[6.13+.119*i,2.114,3.062],'wood',k.tone(cedar));
    k.box([.264,.061,.104],[5.933,2.114,3.96-.119*i],'wood',k.tone(cedar));
  }
  for(const z of [2.25,3.87]) k.box([.56,.384,.059],[6.41,1.892,z],'wood',ebony);
  k.box([.069,.384,.52],[5.85,1.892,3.733],'wood',ebony);
  plant(k,6.29,1.65);

  urn(k,.729,2.425);
  urn(k,-1.31,-5.16);
  // Woven armchairs flanking the glass table.
  const tx=-.64, tz=3.49;
  k.box([.775,.05,.74],[tx,2.308,tz],'weave',0x4a3834);
  for(const s of [-1,1]) {
    for (const t of [-1,1]) k.box([.048,.583,.048],[tx+.342*s,1.9915,tz+.328*t],'weave',0x4a3834);
    const x=tx+.793*s, z=3.312;
    for(const t of [-1,1]) {
      for(const a of [-1,1]) k.box([.043,.424,.046],[x+.218*a,1.912,z+.244*t],'weave',0x4a3834);
      k.beam([x+.218*s,2.105,z+.244*t],[x+.305*s,2.647,z+.244*t],.043,.05,'weave',0x4a3834);
      k.box([.04,.22,.043],[x-.218*s,2.234,z+.244*t],'weave',0x4a3834);
      k.soft([.538,.043,.057],[x,2.36,z+.244*t],'weave',0x4a3834);
    }
    k.soft([.484,.038,.458],[x,2.123,z],'weave',0x554039,.017);
    k.beam([x+.218*s,2.132,z],[x+.305*s,2.647,z],.461,.033,'weave',0x594740);
    for(let i=0;i<11;i++) {
      const y=2.163+i*.045;
      k.box([.005,.006,.451],[x+s*(.205+(y-2.132)*.169),y,z],'weave',k.tone(0x937963));
    }
  }
}
