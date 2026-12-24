import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit, MAT, type Mat, type V3 } from '../../assets/kit';

export interface Served {
  kind: 'drink' | 'food';
  body: THREE.BufferGeometry;
  /** Liquid, or individual portions in eating order. */
  parts: THREE.BufferGeometry[];
  /** A single centred mouthful between the fingers, at most 45 mm across. */
  bite?: THREE.BufferGeometry;
  /** Hand contact, or rim height and foot radius for a dish. */
  grip: { y: number; r: number };
  rim: { y: number; r: number };
  /** Liquid surface height, in metres. */
  level?: number;
}

// Work in mm until assembly. Angles start at +z, the side facing the guest.
const {PI, sin, cos, pow, abs} = Math, tau = 2*PI;
const china = 0xfff6e4, jade = 0x176865, gold = 0xe7b360, steel = 0xc1cbd0;
const glass = 0xc2e6ed, gleam = 0xedfffc, shadow = 0x628e99;
type Geo = THREE.BufferGeometry;
type Ring = [radius: number, height: number, tint: number, crease?: boolean];
const contact = (y: number, r: number) => ({ y: y/1000, r: r/1000 });
const metres = (g: Geo) => g.scale(.001,.001,.001);
const mix = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b),t).getHex();
const polar = (a: number, r: number, y: number): V3 => [r*sin(a), y, r*cos(a)];
const seq = <T>(n: number, fn: (i: number) => T) => Array.from({length:n}, (_,i) => fn(i));

// A stack of closed contours. Shared vertices give smooth normals, except at
// deliberate creases. Zero-radius stations are fans, with a single pole.
function loft(path: Ring[], mat: Mat, n = 32,
  point: (angle: number, r: number, y: number, row: number) => V3 = polar,
  dye?: (angle: number, tint: number, row: number) => number) {
  const p: number[] = [], tint: number[] = [], index: number[] = [];
  function ring(j: number) {
    const [r,y,c] = path[j], start = p.length/3;
    for (let i=0; i<(r?n:1); i++) {
      const a = tau*i/n;
      p.push(...point(a,r,y,j));
      tint.push(...new THREE.Color(dye ? dye(a,c,j) : c).toArray());
    }
    return (i: number) => start + (r ? i%n : 0);
  }
  let low = ring(0);
  for (let j=1; j<path.length; j++) {
    const high = ring(j);
    for (let i=0; i<n; i++) {
      if (path[j-1][0]) index.push(low(i), low(i+1), high(i));
      if (path[j][0]) index.push(high(i), low(i+1), high(i+1));
    }
    low = path[j][3] && j+1<path.length ? ring(j) : high;
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint,3));
  g.setAttribute('mat', new THREE.BufferAttribute(new Float32Array(p.length/3).fill(MAT[mat]),1));
  g.computeVertexNormals();
  return g.toNonIndexed();
}

class Model extends Kit {
  layers: Geo[] = [];
  put(...g: Geo[]) { this.layers.push(...g); }
  build() { return mergeGeometries(this.corners ? [...this.layers,this.merge()] : this.layers); }
  oval(at: V3, size: V3, c: number, yaw=0, n=8, rows=4, mat: Mat='paint') {
    this.add(new THREE.SphereGeometry(1,n,rows).scale(...size).rotateY(yaw).translate(...at),mat,c);
  }
  tube(points: V3[], r: number, c: number, segments: number, sides=6, mat: Mat='paint') {
    const curve = new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    this.add(new THREE.TubeGeometry(curve,segments,r,sides),mat,c);
  }
  soft(at: V3, size: V3, r: number, color: number, yaw=0, roll=0, mat: Mat='paint') {
    this.add(new RoundedBoxGeometry(...size,1,r).rotateZ(roll).rotateY(yaw).translate(...at),mat,color);
  }
}

// Cool sky reflections with a narrow, brighter edge and a broad secondary light.
function reflection(a: number, c: number) {
  const stripe = (at: number, width: number) => pow(.5+.5*cos(a-at),width);
  return mix(c,0xf1ffff,.64*stripe(-.51,275)+.51*stripe(1.37,135)+.18*stripe(.91,100)+.19*stripe(3.7,42));
}

function drink(k: Model, liquid: Model, grip: Served['grip'], rim: Served['rim'], level: number): Served {
  return {kind:'drink',body:metres(k.build()),parts:[metres(liquid.build())],grip,rim,level:level/1000};
}

function coffee(fill: number) {
  const k = new Model(), l = new Model(), level = 9+57*fill;
  k.put(loft([[0,0,china],[25,0,0xd6c8ac,true],[26,4,china],[31,8,china],[37,22,china],
    [41,54,china],[42,73,china],[41,75,china],[39,75,china],[38,73,china],
    [37,54,0xe9deca],[33,22,0xd0bda4],[25,9,0xbb9a79],[0,8,0x997253]],'ceramic',40));
  k.tube([[-39,58,0],[-58,59,0],[-65,46,0],[-56,29,0],[-35,20,0]],5.1,china,24,12,'ceramic');
  k.put(loft([[41.68,66,jade],[41.86,69,jade]],'ceramic',40),
    loft([[41.51,63,gold],[41.56,64,gold]],'metal',40));
  const r = level<22 ? 26+(level-9)*8/13 : 34+(level-22)*.102;
  l.put(loft([[r,level+.6,0x6d3114],[r-2,level,0xe19945],[r-5,level,0xba652b],
    [r-8,level,0x672808],[r*.51,level,0x3f1608],[0,level,0x2e1008]],'glass',40,
    (a,s,y,i)=>polar(a,s+(i===2||i===3?1.25*sin(5*a)+.8*sin(9*a):0),y)));
  for (let i=0;i<33;i++) {
    const a = sin(i*66)*.72+i%3*2.2;
    l.oval(polar(a,r-2.6-(i%6),level+.1),[.5+i%4*.26,.32,.64],i%3?0xe5a65e:0x8c4016,a,5,2);
  }
  return drink(k,l,contact(41,39.4),contact(75,42),level);
}

// Printed waves follow the cylinder instead of floating in front of the label.
function waves(k: Model, r: number, y: number, c: number) {
  for (let j=0;j<3;j++) k.put(loft([[r,y+j*3,c],[r,y+j*3+1.3,c]],'paint',44,
    (a,s,h)=>polar(a,s,h+2.6*sin(5*a+j*.24))));
}

function bottle(fill: number) {
  const k = new Model(), l = new Model(), level = 6+156*fill;
  const wall: Ring[] = [[0,4,shadow],[22,3,glass],[27,0,gleam],[30,1,glass],[32,7,shadow]];
  for (const y of [19,38,119]) wall.push([32,y,glass],[30,y+3,shadow],[32,y+6,gleam]);
  wall.push([32,145,glass],[30,154,gleam],[19,169,glass],[13,174,shadow]);
  k.put(loft([...wall,[13,191,glass],[11,191,gleam,true],[11,175,shadow],
      [28,151,shadow],[29,7,shadow],[0,6,shadow]],'glass',24,polar,reflection),
    loft([[13,174,0x255e92],[15,175,0x3187bc],[15,178,0x154672],[13,179,0x155179]],'paint',24));
  for (const y of [181,185]) k.put(loft([[13,y,shadow],[14.2,y+1,gleam],[13,y+2,glass]],'glass',24));
  k.put(loft([[32.72,55,0x145980],[32.72,81,0x209da8],[32.72,107,0x114973]],'paint',32));
  waves(k,33.04,60,0x89e2db);
  for (const y of [56,104]) k.put(loft([[32.94,y,china],[32.94,y+1,china]],'paint'));
  // A mountain reflected in a lagoon.
  for (let i=0;i<3;i++) {
    const p = (x:number,y:number)=>polar(i*tau/3+x*.03,33.17,y);
    for (let j=-6;j<6;j++) {
      const edge = (u:number)=>95-abs(u)*3+2*sin(u*1.75);
      k.face([p(j*3,75),p(j*3+3,75),p(j*3+3,edge(j+1)),p(j*3,edge(j))],'paint',j<0?china:0xa7fff7);
    }
  }
  const water: Ring[] = [[31.45,5,0x4082aa]];
  for (let i=4;i<wall.length;i++) {
    const [r,y]=wall[i], [a,b]=wall[i-1];
    if (y>=level) {
      water.push([a+.32+(r-a)*(level-b)/(y-b),level,0xbaf1ff,true],[0,level,0x68bad9]);
      break;
    }
    water.push([r+.32,y,r===30?0x2387aa:0x81d4ef]);
  }
  l.put(loft(water,'glass',24,polar,reflection));
  return drink(k,l,contact(83,32.72),contact(191,13),level);
}

function cola(fill: number) {
  const k = new Model(), l = new Model(), level = 10+101*fill;
  k.put(loft([[0,5,steel],[22,3,steel],[24,0,0x7d8889],[26,0,steel],[27,4,steel],
    [32,9,0xb3bfbe],[33,12,steel]],'metal',40,polar,reflection),
    loft([[33,12,0x791220],[33,32,0xbb1322],[33,86,0xd41a22],[33,106,0x951120],
      [30,111,0xb42321],[27,115,0x8b0c18]],'paint',40),
    loft([[27,115,steel],[27.5,119,steel],[26,120,0xf7ffff],[25,119,steel],
      [24.5,116,0x626669],[22,117,steel,true],[10,117,steel],[9,116,0x7c7770],
      [9,113,0x2a2322],[25,110,0x271d1b],[32,104,0x311d14],[30,9,0x180f0c],[0,7,0x201410]],
      'metal',40,(a,r,y,j)=>j>=6 && j<=8?[r*sin(a),y,10+.82*r*cos(a)]:polar(a,r,y)));
  waves(k,33.3,23,0xffad4a);
  // A sunburst with slanted, hand-lettered LUMA type.
  const p = (x:number,y:number) => polar(.31+x/33,33.55,y+4*x/33);
  for (let j=0;j<24;j++) {
    const a=j*tau/24;
    k.face([p(6*sin(a),85+6*cos(a)),p(6*sin(a+.19),85+6*cos(a+.19)),p((j%2?10:14)*sin(a),85+(j%2?10:14)*cos(a))],'paint',gold);
  }
  for (let j=-5;j<5;j++) {
    const edge=(u:number,s:number)=>p(u,85+s*Math.sqrt(25-u*u));
    const points=[edge(j,-1),edge(j+1,-1),edge(j+1,1),edge(j,1)];
    if(j===-5) points.pop();
    if(j===4) points.splice(2,1);
    k.face(points,'paint',gold);
  }
  // Subdivide horizontal strokes so the print stays on the curved wall.
  const stroke=(x:number,y:number,u:number,v:number,w=4)=>{
    const angle=Math.atan2(v-y,u-x), n=1+Math.floor(abs(u-x)/4);
    const at=(j:number,sign:number)=>{
      const h=y+(v-y)*j/n+sign*w*.5*cos(angle);
      return p(x+(u-x)*j/n-sign*w*.5*sin(angle)+.14*h,48+h);
    };
    for(let j=0;j<n;j++) k.face([at(j,-1),at(j+1,-1),at(j+1,1),at(j,1)],'paint',china);
  };
  stroke(-34,4,-34,23); stroke(-36,2,-24,2);
  for (const x of [-19,-8]) stroke(x,7,x,23);
  for(let i=0;i<8;i++){
    const arc=(j:number,r:number)=>p(-13.5+r*sin((j-4)*PI/8)+1,55-r*cos((j-4)*PI/8));
    k.face([arc(i,7.5),arc(i+1,7.5),arc(i+1,3.5),arc(i,3.5)],'paint',china);
  }
  stroke(-2,0,-2,23); stroke(12,0,12,23);
  stroke(-2,22,5,10,3); stroke(5,10,12,22,3);
  stroke(16,0,23,23); stroke(25,23,32,0); stroke(19,7,29,7,3);
  for(const y of [13,103]) k.put(loft([[33.2,y,gold],[33.2,y+1,gold]],'metal',40));
  // Recessed opening and raised stay-on tab.
  k.add(new THREE.TorusGeometry(6.1,1.75,8,24).scale(1,1.32,.54).rotateX(PI/2).translate(0,118.2,-7),'metal',0xe3ece9);
  k.cylinder(2.8,2.6,2,[0,117,0],'metal',steel,24);
  l.put(loft([[level>104?32.15-(level-104)*7/6:32.1,level,0x713215],[0,level,0x240f09]],'glass'));
  return drink(k,l,contact(61,33),contact(120,27.5),level);
}

function straw(k: Model, h: number, x: number, z: number, tilt: number, c: number, base=24) {
  k.put(loft([[3.4,(base-h)/cos(tilt),c],[3.4,0,c,true],[2.7,0,china,true],[2.7,-16,0x542e24],[0,-16,0x28151a]],
    'paint',24).rotateZ(tilt).translate(x,h,z));
}

function coconut(fill: number) {
  const k = new Model(), l = new Model(), level = 24+89*fill;
  const skin: Ring[] = [[0,0,0x72581d],[31,0,0x686521],[42,6,0x68711d],[51,25,0x68871e],
    [54,52,0x81a121],[53,76,0x90ae27],[49,94,0xa7bc36],[46,100,0xd0cc52,true],
    [32,113,0xf2dcab],[23,120,0xffefd1,true],[14,120,china,true],[14,90,0xc88f50],
    [14,23,0x725020],[0,23,0x563122]];
  k.put(loft(skin,'paint',56,(a,r,y,j)=>{
    const d = j>0 && j<10 ? sin(3*a)*1.4+sin(7*a)*.52+sin(11*a)*.46 : 0;
    return polar(a,r+d,y+(j>=7 && j<10 ? d : 0));
  },(a,c,j)=>j>0 && j<8 ? mix(c,0x572d0e,.03+.06*(1+sin(3*a))+.29*pow(abs(sin(11*a+.24*sin(5*a+j))),12)) : c));
  straw(k,184,16,2,-.21,0xfaf4cd);
  // Short healed scratches in the green husk.
  for (let i=0;i<42;i++) {
    const a=i*2.4, h=29+i*19%46;
    const r=(h<52?54+(h-52)/9:54-(h-52)/24)+sin(3*a)*1.4+sin(7*a)*.52+sin(11*a)*.46;
    k.oval(polar(a,r-.07,h),[.45,1+i%5*.46,.47],i%3?0x666322:0xb2b344,a,5,2);
  }
  l.put(loft([[14.5,level,0xceaa65],[0,level,0xf2da99]],'glass'));
  return drink(k,l,contact(52,54),contact(120,14),level);
}

// Two-sided, folded mint leaves with a raised vein.
function mint(k: Model, at: V3, a: number, length: number, rise: number, c: number) {
  const p=(u:number,v:number,h:number): V3=>[at[0]+length*u*sin(a)+v*cos(a),
    at[1]+rise*u+h,at[2]+length*u*cos(a)-v*sin(a)];
  const mid=(t:number)=>p(t,0,sin(PI*t)*4);
  for (let i=0;i<6;i++) for(const sign of [-1,1]) {
    const edge=(j:number)=>p(j/6,sign*(j===6?0:sin(PI*j/6)*8),sin(PI*j/6)*1.6);
    const face=[mid(i/6),edge(i),edge(i+1),mid((i+1)/6)];
    if(i===0) face.splice(1,1);
    if(i===5) face.splice(2,1);
    if(sign<0) face.reverse();
    k.face(face,'paint',sign<0?mix(c,0xffff95,.09):c);
    k.face(face.reverse(),'paint',c);
  }
  k.tube([mid(0),mid(.5),mid(1)],.34,0xb4d270,6,3);
}

function citrus(k: Model, r: number, h: number, fruit: 'lime'|'lemon'|'orange') {
  const [skin,flesh] = fruit==='lime' ? [0x559012,0xbedc48] :
    fruit==='orange' ? [0xfa6810,0xff9b1a] : [0xf2c517,0xffde5a];
  const wheel = new Model(), size = fruit==='lime'?21:24;
  wheel.put(loft([[0,-3,flesh],[size-2,-3,0xffedc5],[size,-3,skin,true],[size,3,skin,true],[size-1,3,china],
    [size-3,3,0xffedb4],[size-4,3,flesh],[0,3,0xfff3bf]],'paint',32));
  for (let i=0;i<9;i++) {
    const a=i*tau/9;
    wheel.face([polar(a-.045,size-3,3.13),polar(a+.045,size-3,3.13),[0,3.22,0]],'paint',china);
  }
  k.put(wheel.build().rotateX(1.34).rotateY(-.25).translate(-r+.8,h+6,3));
}

type Cocktail = '芒果冰沙'|'莫吉托'|'椰林飘香'|'日出鸡尾酒'|'柠檬气泡水';
function cocktail(id: Cocktail, fill: number, moving: boolean) {
  const k=new Model(), l=new Model(), hurricane=id==='椰林飘香', mango=id==='芒果冰沙';
  const lime=id==='莫吉托', fizz=id==='柠檬气泡水', dawn=id==='日出鸡尾酒';
  const h=hurricane?201:mango?124:fizz?116:157, r=hurricane?39:mango?42:fizz?39:34;
  const base=hurricane?48:10, level=base+(h-base-(mango?5:11))*fill;
  const n=hurricane?28:36;
  const palette = hurricane ? [0xd89946,0xffdc86,0xffefbf,0xfff5d3] :
    mango ? [0xe56908,0xff9a03,0xffc12b,0xffce47] :
    lime ? [0x559d49,0xaedc78,0xd1efb1,0xe4f7b4] :
    dawn ? [0x9f071f,0xf02810,0xff8312,0xffc23a] :
    [0x6bbdb4,0xb4e3cf,0xf1f5bf,0xffffd9];
  // Match the empty shell, the coloured exterior and the meniscus at each
  // station. The liquid stops inside the lip, leaving the thick heel exposed.
  const foot: Ring[] = hurricane ?
    [[0,3,shadow],[33,0,glass],[35,3,gleam],[33,6,glass],[12,10,glass],[8,15,shadow],
      [8,32,glass],[12,39,gleam]] :
    [[0,2,shadow],[r-(mango?12:5),0,glass],[r-(mango?9:1),1,gleam],[r-(mango?8:0),5,shadow]];
  const wall: Ring[] = hurricane ?
    [[24,base,glass],[36,61,glass],[41,79,glass],[41,97,glass],[36,121,glass],[30,151,glass],[31,173,glass],[36,192,glass],[39,h-1,glass]] :
    [[mango?34:r,base,glass],[r,h-1,glass]];
  const inner: Ring[] = wall.slice().reverse().map(([s,y])=>[s-2.3,y, y===base?shadow:glass]);
  k.put(loft([...foot,...wall,[r-.5,h,gleam],[r-2,h,gleam],...inner,[0,base-1,shadow]],'glass',n,polar,reflection));
  // Catch the lip and heel in bright narrow bands.
  k.put(loft([[r+.16,h-1,0xffffff],[r-.28,h,gleam]],'glass',n));
  function radius(y: number) {
    for (let i=1;i<wall.length;i++) {
      const [a,b]=wall[i-1], [c,d]=wall[i];
      if (y<=d) return a+(c-a)*(y-b)/(d-b);
    }
    return r;
  }
  const top=radius(level), heights=[base,...wall.slice(1).map(v=>v[1]).filter(y=>y<level),level];
  // Keep the same ring count as the surface descends through a curved glass.
  if (hurricane && moving) while (heights.length < wall.length) heights.splice(-1,0,level);
  if (!hurricane) heights.splice(1,0,base+.24*(level-base),base+.73*(level-base));
  const skin: Ring[] = heights.map((y,i)=>[radius(y)+.28,y,palette[Math.round(3*i/(heights.length-1))]]);
  l.put(loft([...skin.slice(0,-1),[top+.28,level,palette[3],true],[top-.5,level,gleam],
    [top-3,level,palette[3]],[0,level,palette[2]]],'glass',n,polar,(a,c,j)=>{
      // Muddled mint, seen as broken patches of green through the wall.
      const tint=lime && j<3 ? mix(c,0x3c8b26,.66*pow(.5+.5*sin(6*a+3*j),6)) : c;
      return reflection(a,tint);
    }));
  if (!hurricane) {
    const start = radius(base);
    k.put(loft([[start-.16,base-2,gleam],[start+.17,base,0xffffff]],'glass',n));
  }
  // Narrow glints on the outside, extending above the fill line.
  for (const a of [-.46,1.22]) {
    const segments=hurricane ? wall : [[radius(base),base],[radius(h-2),h-2]];
    for (let j=1;j<segments.length;j++) {
      const [s,y]=segments[j-1], [t,z]=segments[j];
      k.face([polar(a-.009,s+.5,y),polar(a+.009,s+.5,y),
        polar(a+.023,t+.5,z),polar(a-.023,t+.5,z)],'glass',gleam);
    }
  }
  if (mango) {
    l.put(loft([[top-2,level-.5,palette[1]],[top-5,level+3,palette[3]],
      [19,level+9,palette[2]],[0,level+12,palette[3]]],'paint',32,
      (a,s,y)=>polar(a,s,y+(s && s<top-3?1.6*sin(8*a):0))));
    for (let i=0;i<3;i++) l.soft([-13+i*8,level+10,10-i*8],[13,11,13],2,i===1?0xffb416:0xff9b00,i,.24);
    mint(l,[-9,level+11,2],-1.35,25,11,0x5c9624);
  } else if (hurricane) {
    const y=h+8;
    const wedge=(z:number):V3[]=>[[-54,y,z],[-22,y-16,z],[-19,y+28,z]];
    const front=wedge(1), back=wedge(-9);
    k.face(front,'paint',0xffca31);
    k.face([...back].reverse(),'paint',0xffb421);
    for(let j=0;j<3;j++) {
      const next=(j+1)%3;
      k.face([front[j],back[j],back[next],front[next]],'paint',j===2?0xb5a02d:0xffbc21);
    }
    for(let j=0;j<8;j++) {
      const x=-53+j*4, v=y+j*3.22;
      k.face([[x,v,1.1],[x+3,v+1,1.1],[x+4,v+4,1.1],[x,v+4,1.1]],'paint',j%2?0x81912d:0xb0a638);
    }
    k.oval([-25,y,8],[10,10,10],0xb9081b,0,24,8,'glass');
    k.tube([[-24,y+7,8],[-19,y+20,8],[-8,y+26,7]],.88,0x65432b,8);
  } else {
    citrus(k,r,h,lime?'lime':dawn?'orange':'lemon');
    for (let i=0;i<3;i++) {
      const a=i*2.1+.26;
      l.soft(polar(a,15,Math.max(base+11,level-2)),[18,17,19],4,mix(palette[3],gleam,.43+i*.18),a,.32+i*.17,'glass');
    }
    if(lime) for(let i=0;i<6;i++) mint(l,[-3,Math.max(base,level-2),-4],i*2.4,19+i,10+i*4,i%2?0x548923:0x80ac30);
    if(fizz || lime) for (let i=0;i<38;i++) {
      const a=sin(i*43.73)*2.3, y=base+(.08+(i*17%41)/47)*(level-base), size=.62+i%5*.26;
      l.oval(polar(a,r+.24,y),[size,size,.51],0xf7ffeb,a,5,2,'glass');
    }
  }
  if(!dawn && !fizz) straw(k,h+52,hurricane?29:35,-9,-.21,mango?0xfaf4dd:0x264543,base+6);
  return drink(k,l,hurricane?contact(91,41):contact(h*.44,radius(h*.44)),contact(h,r),level);
}

// All food sits on the flat well of its dish. Build each portion locally so
// removing it takes its crumbs, sauce and garnish with it.
function food(body: Geo, parts: Geo[], foot: number, y: number, r: number, piece=parts[0]): Served {
  const bite = piece.clone().center();
  bite.computeBoundingSphere();
  const s = Math.min(1,22.45/bite.boundingSphere!.radius);
  bite.scale(s,s,s);
  return {kind:'food',body:metres(body),parts:parts.map(metres),bite:metres(bite),
    grip:contact(y,foot),rim:contact(y,r)};
}

function porcelain(parts: Geo[], dark=false, deep=false, r=77, piece?: Geo) {
  const h=deep?(r<60?28:36):16, foot=r*.58, glaze=dark?0x21464c:china, line=dark?0x779687:jade;
  const bowl=loft([[0,0,glaze],[foot,0,glaze,true],[foot+2,3,glaze],
    [r-12,deep?12:6,glaze],[r,h-3,glaze],[r,h-1,line],[r-1,h,gold],
    [r-3,h,line],[r-5,h-2,glaze],[r-(deep?17:14),8,mix(glaze,0x715039,.09),true],[0,8,mix(glaze,0x281607,.16)]],'ceramic',32);
  parts.forEach((part,i)=>part.translate(0,-.12-.03*i,0));
  return food(bowl,parts,foot,h,r,piece);
}

const square = (v: number, exponent=.46) => Math.sign(v)*pow(abs(v),exponent);
function four(portion: (i:number)=>Geo, x: number, z: number, turn=0, y=8) {
  return seq(4,i=>portion(i).rotateY(turn+sin(i*7)*.09)
    .translate(i%2?-x:x,y,i<2?z:-z));
}

function sushi() {
  return porcelain(four(i=>{
    const k = new Model();
    const rice: Ring[] = [[0,0,0xa89772],[.8,0,0xc7bba0],[1,6,china],[.96,15,0xf8f1d9],[.77,20,china],[0,21,china]];
    k.put(loft(rice,'paint',24,(a,s,y)=>[s*14.4*square(sin(a)),y,s*23*square(cos(a))],
      (a,c,j)=>mix(c,0xb7a172,.19*(1+sin(a*13+j+i)))));
    for(let j=0;j<10;j++) {
      const a=j*2.4;
      k.oval([13.7*square(sin(a)),4+j%4*3.3,21*square(cos(a))],[2.8,1.38,1.25],j%3?china:0xe8d9b7,a,5,2);
    }
    // Drape the loin over both ends. Pale seams follow the diagonal muscle grain.
    const fish: Ring[] = [[0,16,0x9e2130],[.96,16,0xb72b36],[1,21,0xea4950],
      [.94,25,0xdf3745],[0,26,0xef5359]];
    const drop=(z:number)=>7*pow(abs(z/27),4);
    k.put(loft(fish,'paint',24,(a,s,y)=>{
      const z=26*s*square(cos(a),.36);
      return [14.5*s*square(sin(a),.39)+.05*z,y-drop(z),z];
    }));
    for(let j=-2;j<=2;j++) {
      const p=(x:number,d:number):V3=>{
        const z=6.9*j+.48*x+d;
        return [x,26.15-drop(z)-.005*x*x,z];
      };
      for(let u=-12;u<12;u+=6) k.face([p(u,0),p(u,.85),p(u+6,.85),p(u+6,0)],'paint',0xff9685);
    }
    return k.build();
  },18,28,-.32),true,false,80);
}

function beef() {
  const parts=seq(4,i=>{
    const k = new Model(), crust=0x582516;
    const slice: Ring[] = [[0,0,crust],[.9,0,crust],[1,3,0x733015],[.98,10,crust,true],
      [.9,12,0x984928],[.77,12.6,0xc4714c],[.56,13,0xd06359],[0,13.3,0xae3039]];
    k.put(loft(slice,'paint',24,(a,s,y)=>{
      const t = s*(1+.038*sin(5*a+i)+.046*cos(3*a));
      return [t*14*square(sin(a)),y+(y?sin(5*a+i)*s*.35:0),t*37*square(cos(a))];
    },(a,c,j)=>j<=3 ? mix(c,0x291208,.44*(1+sin(11*a+i))) :
      mix(c,0xffbb84,.13*(1+cos(7*a+i)))));
    for (let j=-3;j<=3;j++) {
      const z=7*j+sin(j+i);
      const x=4*sin(j*8+i);
      k.oval([x,13,z],[.65,.45,3.8],j%3?0xffbe93:0x412117,.83+j*.22,5,2);
      k.oval([sin(i+j)*6,13,z+3],[.82,.86,.76],0x39251d,0,5,2);
    }
    for (let j=0;j<3;j++) k.oval([0,13.5,15*sin(i*4)-j*3],[6,.83,1.12],0x679345,i+j*1.9,5,2);
    for (let j=-2;j<=2;j++) {
      const z=j*13;
      k.face([[-10,12.9,z-2],[-9,13.1,z],[6,13.48,z+5],[9,13,z+5]],'paint',0x78361d);
    }
    return k.build().rotateY(.34-.085*i).translate(34-i*23,8,9*sin(i*1.57));
  });
  return porcelain(parts,true,false,82);
}

function dumplings() {
  const k=new Model(), bamboo=0xe9b46d, split=0x925122;
  k.put(loft([[0,0,split],[66,0,bamboo,true],[67,4,split],[68,6,bamboo],[68,12,bamboo],
    [67,13,split],[68,14,bamboo],[68,30,bamboo],[67,31,split],[69,32,bamboo],
    [69,36,0xd49242,true],[64,36,0xffda92,true],[64,8,bamboo,true],[0,8,0x75441e]],'wood',36,
    polar,(a,c)=>mix(c,0x89401d,.09*(1+sin(11*a)))));
  for(let i=-5;i<=5;i++) k.box([10,2,2*Math.sqrt(64**2-(11*abs(i)+3)**2)],[11*i,9,0],'wood',i%2?0xedc087:0xe8b77d);
  k.put(loft([[61,10.2,0x91a348],[0,10.2,0x62712a]],'paint',32,polar,
    (a,c)=>mix(c,0x354f25,.18*(1+sin(11*a)))));
  k.box([1.8,.45,121],[0,10.3,0],'paint',0xb8be59);
  for(let j=-3;j<=3;j++) for(const s of [-1,1]) {
    const x=s*(42-abs(j)*4), z=j*13;
    k.face([[0,10.35,z],[0,10.35,z+s*1.3],[x,10.35,z+12]],'paint',0xb3bc59);
  }
  const parts=four(i=>{
    // Har gow pleats gather into a thin, curved seam along the top.
    const skin: Ring[]=[[0,0,0xc08961],[.79,0,0xe0ad79],[1,8,0xf8bf88],[.98,16,0xffdec0],
      [.91,23,0xffebcb],[.83,28,china,true],[.72,31,china,true],[0,31,china]];
    return loft(skin,'paint',32,(a,s,h,j)=>{
      const x=23*s*sin(a), pinch=j>=5 ? .22:1;
      const pleat=cos(a)>0 && j>2 ? (j>=5 ? .55:1.85)*cos(a)*cos(14*a+j*.71+i) : 0;
      return [x,h*(1-.32*pow(x/23,4)),s*(16*pinch*cos(a)+pleat)+5*(x/23)**2-h*.13];
    },(a,c,j)=>mix(c,0xf48c59,(j===2 ? .4:.24)*(1+cos(14*a+j*.71))));
  },24,20,.13,10.08);
  return food(k.build(),parts,66,36,69);
}

function noodles() {
  const parts=four(i=>{
    const k=new Model();
    k.put(loft([[0,0,0x763215],[20,0,0x8c431e],[22,15,0xb96119],[0,30,0xaf5711]],
      'paint',24,polar,(a,c)=>mix(c,0x642a0b,.21*(1+cos(9*a+i)))));
    // Loose ribbons of flat egg noodles. The middle of each strip catches
    // the light. Both ends tuck into the darker, soy-glazed mound.
    for(let j=0;j<5;j++) {
      const path=seq(17,t=>{
        const a=t*.38+i*2.73+j*1.31, u=t/16;
        const tuck=pow(cos(u*PI),8);
        const r=24-j*2.8+3*sin(2*a+j)+2*sin(3*a+i)-7*tuck;
        const y=7+j*5.3+4*sin(2*a+i)+3.3*sin(a+j)-10*tuck;
        return new THREE.Vector3(r*sin(a)+3*sin(j),Math.max(4,Math.min(y,37-.51*r)),r*cos(a)+3*sin(5*j));
      });
      const p: number[]=[], indices: number[]=[];
      path.forEach((v,t)=>{
        const dir=path[Math.min(16,t+1)].clone().sub(path[Math.max(0,t-1)]).normalize();
        const up=new THREE.Vector3(v.x,v.y-12,v.z).normalize();
        const side=dir.clone().cross(up).normalize();
        for(const sign of [-1,0,1]) p.push(...v.clone().addScaledVector(side,sign*2.8)
          .addScaledVector(up,sign?0:1.2).toArray());
        if(t) for(const u of [3*t-3,3*t-2]) indices.push(u,u+1,u+3,u+1,u+4,u+3);
      });
      const g=new THREE.BufferGeometry().setIndex(indices);
      g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
      g.computeVertexNormals();
      k.add(g,'paint',[0xd37826,0xffb44f,0xe18e29,0xffc567,0xf3a532][j]);
    }
    for(let j=0;j<6;j++) {
      const a=j*2.39+i, p=polar(a,4+j*2,28-j*.95);
      k.oval(p,[9,2.4,2.5],[0xf07518,0x539427,0xbb2911][j%3],a+.3+i,5,2);
    }
    return k.build();
  },18,18,.2);
  return porcelain(parts,false,true,81);
}

function curry() {
  const parts=four(i=>{
    const k=new Model();
    k.put(loft([[0,0,0xc8a95e],[21,0,0xe4c880],[26,12,0xfff8e1],[19,24,china],[0,26,china]],
      'paint',24,(a,r,y)=>polar(a,r*(1+.065*sin(7*a+i)),y)));
    // Spoon the sauce towards one side. The other side shows the rice,
    // with individual grains set into the top and the outer edge.
    if (i%2) {
      for (let j=0;j<33;j++) {
        const a=j*2.4, r=25*Math.sqrt((j+.5)/33);
        k.oval(polar(a,r,r<18?26-r*.1:24-(r-18)*1.6),[3.3,1.54,1.6],
          j%7?0xfff8e4:0xf4b841,a+j*.27,5,2);
      }
    } else {
      k.put(loft([[27,6,0x883908],[28,19,0xb14708],[20,28,0xdd7414],[0,29+i,0xf7a321]],
        'glass',24,(a,r,y,j)=>polar(a,r*(1+.08*sin(6*a+i)),j?y+sin(i+a*5)*r*.07:y+4*sin(5*a+i))));
      for(let j=0;j<5;j++) k.oval(polar(j*2+i,5+j*3,27+sin(j)),[10,6+i%3,8],
        [0xbe6022,0xf49822,0xa84413][j%3],j,6,3);
      for(let j=0;j<4;j++) k.oval(polar(j*2+i,5+i,31.5),[3,1,6],j?0x518728:0x75a72a,j*2+i,5,2);
    }
    return k.build().rotateY(.97*i).scale(1.12,1,1.12);
  },20,19);
  return porcelain(parts,false,true,83);
}

function cashews() {
  // The cross-section tapers at both ends of each curled kernel.
  function nut(i:number) {
    const path: Ring[]=seq(9,j=>[j===0||j===8?0:4.05+.4*sin(j-.7),j,
      j<2 || j>6 ? 0xd3883c : i%3?0xffd890:0xe8ae5f]);
    return loft(path,'paint',7,(a,r,j)=>{
      const u=(j-4)*.52, s=6.4+r*cos(a);
      return [s*sin(u),4.32-r*sin(a),s*cos(u)-2];
    },(a,c)=>mix(c,0x9c5626,.35*pow(.5-.5*cos(a),3)));
  }
  const parts=seq(4,i=>{
    const k=new Model();
    for (let j=0;j<4;j++) {
      const p=polar(i*PI/2+j*.51,j===3?13:27,7.9);
      k.put(nut(i+j).rotateY(.4+j*1.7+i).translate(...p));
    }
    k.put(nut(i).rotateY(i+1).rotateZ(.32).translate(...polar(i*PI/2+.56,21,14)));
    return k.build();
  });
  return porcelain(parts,true,true,52,nut(2));
}

function chocolate() {
  const k=new Model(), foil=0xffda8b, paper=0x393042;
  k.box([45,1,106],[0,.5,0],'metal',foil);
  // The open end is peeled back. Alternate ridges pick up the foil highlights.
  for(const s of [-1,1]) {
    k.box([1,11,46],[s*22,6,-30],'paint',paper);
    for(let i=0;i<15;i++){
      const p=(j:number,row:number): V3=>[s*[21.5,23,29+(j%3)][row],
        [1,9+sin(j*2.3)*3,6+sin(j*4.3)*4][row],-7+j*4];
      for(let u=0;u<2;u++) {
        const points=[p(i,u),p(i+1,u),p(i+1,u+1),p(i,u+1)];
        if(s<0) points.reverse();
        k.face(points,'metal',i%2?foil:0xffefbc);
        k.face(points.reverse(),'metal',0xd19c56);
      }
    }
  }
  k.box([43,10.5,1],[0,6.25,-52.5],'paint',paper);
  k.box([45,1,46],[0,12,-30],'paint',paper);
  for(const z of [-49,-46,-12,-10]) k.box([45,.18,.72],[0,12.55,z],'metal',gold);
  for(let i=0;i<13;i++){
    const a=(i-6)*.39;
    k.face([[0,12.7,-26],[10*sin(a-.12),12.7,-26+12*cos(a-.12)],
      [10*sin(a+.12),12.7,-26+12*cos(a+.12)]],'metal',foil);
  }
  for(let i=0;i<9;i++) k.box([3.6,.2,2],[i*4.4-17.6,12.6,-42],'paint',0xeed5ab);
  function squareOfBar() {
    const c=0x522519;
    return loft([[0,0,0x30150c],[1,0,0x33150e,true],[1,3,c,true],[.91,4,c],[.79,9,0x6a3521,true],
      [.66,9,c,true],[.57,8,0x451c0f,true],[0,8,0x59281a]],'paint',16,
      (a,r,y)=>[10.35*r*square(sin(a),.15),y,12*r*square(cos(a),.15)]);
  }
  const parts=seq(4,i=>mergeGeometries([-1,1].map(s=>squareOfBar().translate(10.4*s,.91,39-i*24.15))));
  return food(k.build(),parts,22,12.5,22.5,squareOfBar());
}

function fruit() {
  const parts=seq(4,i=>{
    const k=new Model(), melon=i===0||i===3;
    if(melon) {
      // Cut wedges, from cool rind to the pink heart.
      const red=i===0;
      const path: Ring[]=[[0,0,0x527831],[1,0,0x346c25,true],[1,3,0x96bd46],[.99,6,0xf8f1b4],
        [.97,8,red?0xff9370:0xdde780],[.73,21,red?0xf63b31:0xb9d957],
        [.65,29,red?0xe9252e:0xd0e56b,true],[0,29,red?0xff5139:0xc0dd5d]];
      k.put(loft(path,'paint',28,(a,r,y)=>[24*r*square(sin(a),.34),y,19*r*square(cos(a),.32)]));
      if(red) for(let j=0;j<6;j++) k.oval([sin(2.5*j)*10,29,4*j-10],[1.15,.62,2.1],0x562724,j,6,3);
    } else {
      for(let j=0;j<2;j++) {
        const path: Ring[]=[[0,0,0xdd8b1b],[.93,0,0xf59621],[1,6,i===1?0xffdb37:0xff9535],
          [.94,21,i===1?0xffdf32:0xfe601a],[.79,23,i===1?0xffdf44:0xff8128],[0,23,i===1?0xfff080:0xff8e39]];
        k.put(loft(path,'paint',24,(a,r,y)=>[10.6*r*square(sin(a),.19),y,19*r*square(cos(a),.26)])
          .rotateY(j*.14).translate(j?10:-10,0,0));
      }
      if(i===2) {
        for (let j=0;j<3;j++) mint(k,[0,22,0],j*1.9-1.3,17+j*2,5+j*2,j?0x539423:0x81b634);
      } else for(let j=0;j<12;j++) {
        k.oval([sin(4*j)*15,23,12*cos(5*j)],[.9,.55,2],j%3?0xffd13d:0xf3a52d,.18,5,2);
      }
    }
    return k.build().rotateY(i*.19-.29).translate(i%2?-24:24,8,i<2?22:-22);
  });
  return porcelain(parts,false,false,82);
}

/** Optional remaining fraction for a drink. Rebuild after a sip so the liquid
 * follows the glass profile and the ice keeps its shape. Empty by hiding parts. */
export function served(id: string, fill=1, moving=false): Served | null {
  fill = Math.min(1,Math.max(.01,fill));
  switch(id) {
    case 'coffee': return coffee(fill);
    case '冰水': return bottle(fill);
    case '可乐': return cola(fill);
    case '鲜椰子': return coconut(fill);
    case '芒果冰沙': case '莫吉托': case '椰林飘香': case '日出鸡尾酒': case '柠檬气泡水':
      return cocktail(id,fill,moving);
    case '腰果': return cashews();
    case '巧克力': return chocolate();
    case '现炒面条': return noodles();
    case '烤牛肉': return beef();
    case '虾饺': return dumplings();
    case '咖喱饭': return curry();
    case '金枪鱼寿司': return sushi();
    case '水果拼盘': return fruit();
    default: return null;
  }
}
