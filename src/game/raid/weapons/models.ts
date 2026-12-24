import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, hash, mix, normalView, normalWorld, positionLocal, uniform, vec3 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit, MAT, type Mat, type V3 } from '../../../assets/kit';
import { day } from '../../../world/daylight';
import type { RoomLight } from '../../hands/light';
import { RULES } from '../types';

const half = Math.PI / 2, charcoal = 0x24272b, dark = 0x16191c, blued = 0x4a525b, edge = 0x8e979c;
const brass = 0xd3a159, bright = 0xc3c9c9, steel = 0x949fa5, wood = 0x824026;
export const rake = -.16;
export const muzzle = new T.Vector3(0, 73, -148);

// Eye-space pieces are in mm. The only moving seams are between separate meshes.
class Parts extends Kit {
  round(size: V3, at: V3, r: number, color: number, mat: Mat = 'metal', tilt = 0) {
    this.add(new RoundedBoxGeometry(...size, 1, r).rotateX(tilt).translate(...at), mat, color);
  }
  disk(at: V3, r: number, depth: number, color: number, side = false, mat: Mat = 'metal') {
    const g = new T.CylinderGeometry(r, r, depth, 20);
    if (side) g.rotateZ(half); else g.rotateX(half);
    this.add(g.translate(...at), mat, color);
  }
  // Sweep a succession of cross sections, retaining crisp facet boundaries.
  loft(rows: V3[][], colors: number[], mat: Mat = 'metal') {
    for (let j = 1; j < rows.length; j++) {
      const a = rows[j-1], b = rows[j];
      a.forEach((p, i) => {
        const n = (i+1) % a.length;
        this.face([p, a[n], b[n], b[i]], mat, colors[i % colors.length]);
      });
    }
  }
}

export function finish(light?: RoomLight, mm = 1) {
  const material = new T.MeshStandardNodeMaterial({ side: T.DoubleSide });
  const p = positionLocal.mul(mm), kind = attribute('mat', 'float'), tint = attribute('tint', 'vec3');
  const metal = kind.equal(MAT.metal), timber = kind.equal(MAT.wood);
  const cell = p.mul(vec3(1, 2, .45)).floor();
  const speck = hash(cell.x.mul(7).add(cell.y.mul(23)).add(cell.z.mul(151)).add(1e5));
  const band = p.z.add(p.x.mul(.15)).mul(.051).sin().mul(1.7).add(p.y.mul(.68)).add(p.x.mul(.06));
  const grain = band.sin().mul(.064).add(band.mul(3.4).sin().mul(.027));
  const dimple = p.y.add(p.z).mul(1.75).sin().mul(p.y.sub(p.z).mul(1.75).sin()).mul(.26);
  const patina = metal.select(speck.mul(.15).sub(.075), timber.select(grain, kind.equal(MAT.weave).select(dimple, 0)));
  const glow = uniform(0);
  material.colorNode = tint.mul(patina.add(1));
  material.roughnessNode = mix(.68, speck.mul(.12).add(.27), metal.select(1, 0));
  material.metalnessNode = metal.select(.38, 0);
  // The island sky is a background, not an environment map. Approximate the
  // broad reflection of it on the burnished edges, using the active sky light.
  const rim = normalView.z.abs().oneMinus().pow(3);
  const shine = normalWorld.y.mul(.45).add(.55).mul(rim.mul(.32).add(.08));
  const sky = day.skyLight.mul(shine).mul(day.daylight.oneMinus().add(.045));
  const reflection = metal.select(sky,day.skyLight.mul(tint).mul(day.daylight.oneMinus()).mul(.4));
  const flash = tint.mul(vec3(1,.48,.16)).mul(glow).mul(normalView.y.mul(.42).add(.58));
  const sheen = flash.add(reflection).add(kind.equal(MAT.lamp).select(tint.mul(.48), vec3(0)));
  // In deep shade the brass clasp still catches a little sky.
  material.emissiveNode = light ? sheen : sheen.add(tint.mul(day.level.oneMinus().pow(3)).mul(metal.select(.09,.022)));
  light?.apply(material);
  return { material, glow };
}

export function pistol(m: T.Material) {
  const frame = new Parts(), slide = new Parts(), mag = new Parts(), hammer = new Parts(), trigger = new Parts();
  // The backstrap and a pair of stippled panels, inset into a flared heel.
  const handle = new Parts();
  handle.round([26, 98, 41], [0, -1, 0], 10, charcoal, 'paint');
  handle.round([28, 77, 32], [0, -8, 1], 7, 0x383b3c, 'weave');
  handle.round([29, 6, 43], [0, -46, 0], 2, charcoal, 'paint');
  for (const s of [-1, 1]) {
    for (const y of [-35, 20]) {
      handle.disk([14*s, y, 4], 3.4, 1, dark, true);
      handle.disk([14.5*s, y, 4], 2.35, .6, blued, true);
      handle.round([.4, .72, 3.7], [14.81*s, y, 4], .17, dark, 'metal', .48);
    }
    for (let i=0;i<13;i++) handle.box([14, 1.3, 1.3], [0, -38+5*i, 20.2*s], 'paint', 0x303336);
  }
  const body = new T.Mesh(handle.merge().rotateX(rake), m);
  frame.round([26, 14, 155], [0, 51, -55], 4.5, 0x333941, 'paint');
  frame.round([26, 10, 66], [0, 43, -7], 4, charcoal, 'paint');
  frame.round([23, 7, 47], [0, 46, 6], 3, 0x303339, 'paint', -.12);
  // Radiused bow of the trigger guard, and a concave trigger pivoting at its top.
  for (const [k, path, w, d, c] of [
    [frame, [[-20,16],[-45,15],[-53,16],[-60,20],[-62,26],[-63,46]], 11, 4.4, charcoal],
    [trigger, [[0,0],[3,-7],[3,-12],[1,-18],[-3,-22]], 7, 3.7, 0x666c72],
  ] as const) {
    for (let j=1;j<path.length;j++) {
      const [z,y] = path[j-1], [zz,yy] = path[j];
      k.round([w,d,Math.hypot(zz-z,yy-y)+1.4],[0,(y+yy)/2,(z+zz)/2],1,c,'metal',-Math.atan2(yy-y,zz-z));
    }
  }
  frame.round([24, 9, 80], [0, 45, -94], 3, charcoal, 'paint');
  for (const s of [-1,1]) {
    frame.disk([13*s,51,-32], 3.8, 1.4, dark, true);
    frame.disk([13.5*s,51,-32], 2.8, 1, blued, true);
    frame.disk([13*s,33,-16], 4.4, 2, blued, true);
    frame.round([3,5,21], [s*13,50,-16], 1.2, 0x555b60);
    for(let j=0;j<3;j++) frame.box([.75,.46,13],[s*14.3,48.5+j*1.4,-13],'metal',dark);
  }
  // Planed slide shoulders. Broken polished lines just on the high edges.
  const profile = [[-13,58],[13,58],[14,60],[14,77],[10,82],[9,83],[-9,83],[-10,82],[-14,77],[-14,60]];
  const rows = [[-145,.87],[-142,1],[18,1],[21,.88]].map(([z,k]) => profile.map(([x,y]): V3=>[x*k,70+(y-70)*k,z]));
  slide.loft(rows, [dark, edge, blued, 0x5b626a, edge, 0x414850, edge, 0x5b626a, blued, edge]);
  slide.face(rows[0].reverse(),'metal',blued); slide.face(rows[3],'metal',0x393f45);
  slide.round([23,1.6,156],[0,57.7,-58],.7,dark);
  for(const s of [-1,1]) {
    for(const z of [-131,-127,-123,-119,-115,-18,-14,-10,-6,-2,2,6,10,14]) {
      slide.round([1.1,16,2],[14*s,68.8,z],.45,0x262c34,'metal',-.17);
      slide.round([.56,15,.4],[14.45*s,69,z+1],.18,0x72797f,'metal',-.17);
    }
    for (let j=0;j<11;j++) {
      const len = 2+11*Math.sin(j*9.32+s)**2;
      slide.box([.22,.34,len],[14*s,76.9,-133+13*j],'metal',j%3 ? edge : 0x697478);
    }
  }
  // Breech, extractor, recessed muzzle and spring plug.
  slide.round([19, 14, 34], [5.1,76.2,-50], 2,dark);
  slide.round([17.5, 12, 29], [5.9,77.6,-49], 2,0x82898d);
  slide.round([1.9, 5, 24], [14.2,72,-24], .8,0x35383a);
  frame.disk([0,73,-122],7.55,46,0x636b72);
  frame.disk([0,62,-119],3.1,28,blued);
  frame.disk([0,73,-145],8.4,5,dark);
  frame.disk([0,73,-147],7.6,2,edge);
  frame.disk([0,73,-148],5.5,.3,0x090909);
  slide.disk([0,62,-145],3.6,2,charcoal);
  slide.disk([0,62,-146],2.7,.5,edge);
  slide.round([15,18,2.2],[0,70,21],1,0x25292e);
  for(let j=0;j<6;j++) slide.box([13,.45,.65],[0,65+j*2.1,22.1],'metal',blued);
  // Rear notch, two pale inserts and a single larger foresight.
  slide.round([23,3,13],[0,83,10],1,dark);
  for(const s of [-1,1]) {
    slide.round([7.7,6.5,10],[6.7*s,86,11],1,charcoal,'metal',-.23);
    slide.disk([6.4*s,86.7,16.5],1.35,1,0xe9e4d1,false,'lamp');
  }
  slide.round([4.2,7,10],[0,85.4,-132],1,dark,'metal',-.2);
  slide.disk([0,86.7,-126.7],1.68,1,0xe6f7b4,false,'lamp');
  hammer.round([8,19,7],[0,7,4],2,0x545960,'metal',.32);
  hammer.round([9,6,11],[0,15,9],2,0x72787b,'metal',.22);
  hammer.disk([0,8,5],2.45,8.2,dark,true);
  for(let j=0;j<5;j++) hammer.box([8,1,.75],[0,18.8-j*.42,5+j*2],'metal',charcoal);
  mag.round([18,88,30],[0,-6,0],3,0x656d73);
  mag.round([29,7,43],[0,-53,0],2,0x202226,'paint');
  mag.round([23,1,32],[0,-56.6,0],.5,0x494c50,'paint');
  for(let i=0;i<RULES.pistol.magazine;i++) mag.disk([0,-36+i*12,15],2.5,.6,dark);
  // Brass visible between the feed lips of the replacement magazine.
  mag.disk([0,39,0],4.7,21,brass);
  mag.disk([0,39,11],5,.9,0xeec885);
  mag.add(new T.SphereGeometry(4.6,10,6).scale(1,1,1.45).translate(0,39,-10),'metal',0xb87345);
  const piece = (k: Parts, name: string, at: V3 = [0,0,0]) => {
    const mesh = new T.Mesh(k.merge(), m); mesh.name = name; mesh.position.set(...at); body.add(mesh); return mesh;
  };
  piece(frame,'frame');
  const magazine = piece(mag,'magazine'); magazine.rotation.x = rake;
  return { body, magazine, slide: piece(slide,'slide'), hammer: piece(hammer,'hammer',[0,54,21]), trigger: piece(trigger,'trigger',[0,44,-42]) };
}

export function knife() {
  const k = new Parts();
  // Heel to tip. The spine tapers in both planes. Two distinct bevels catch light on the cutting edge.
  const blade = [[48,14,-10,1.7],[57,16,-22,1.7],[65,16,-23,1.65],[108,15,-22,1.45],[149,14,-18,1.1],
    [175,12,-12,.85],[195,9,-4,.59],[208,6,2,.36],[214,4,3.95,.02]];
  k.loft(blade.map(([y,spine,bottom,w]) => {
    const bevel = Math.min(9,(spine-bottom)*.54);
    return [[-w,y,spine],[w,y,spine],[w*.86,y,bottom+bevel],[w*.21,y,bottom+bevel*.21],[0,y,bottom],
      [-w*.21,y,bottom+bevel*.21],[-w*.86,y,bottom+bevel]];
  }),[bright,0xb2bcc3,0xd0d7da,0xfafafa,0xfafafa,0xd0d7da,0xb2bcc3]);
  k.round([4,111,26],[0,-3,1],1,steel);
  for (const s of [-1,1]) {
    k.round([11,108,27],[s*6,-4,1],5,wood,'wood');
    for(const y of [-43,-7,31]) {
      k.disk([s*11.5,y,1],3.4,.8,brass,true); k.disk([s*12,y,1],2.2,.4,bright,true);
    }
  }
  k.round([22,12,30],[0,48,1],4,steel);
  k.round([16,6,36],[0,53,-2],2,bright);
  return k.merge();
}

export function pick(side: number) {
  const p = new Parts();
  p.round([12,81,6],[0,-4,0],3,side>0 ? 0x1f535b : 0x783f28,'paint');
  p.round([11,10,6.2],[0,34,0],2,brass);
  for (const y of [-35,23]) p.disk([0,y,0],2.2,6.5,bright);
  for(let i=0;i<8;i++) p.box([11.7,1,6.2],[0,-20+4*i,0],'paint',charcoal);
  p.box([3.4,62,2],[0,69,0],'metal',bright);
  p.beam([0,99,0],[side*5,side>0?106:100,0],2.5,2,'metal',bright);
  return p.merge();
}

export function cuffs(m: T.Material) {
  const pair = new T.Group(), bows = [];
  for(const s of [-1,1]) {
    const fixed = new Parts(), bow = new Parts();
    for (const z of [-4,4]) fixed.add(new T.TorusGeometry(34,3.2,8,32,Math.PI).scale(1,.96,.62).rotateZ(Math.PI).translate(0,0,z),'metal',steel);
    fixed.round([19,36,16],[-s*36,0,0],4,edge);
    fixed.disk([-36*s,3,8],5,.8,bright);
    fixed.disk([-36*s,3,8.5],2.6,.5,dark);
    fixed.box([2,6,1],[-36*s,0,8.4],'metal',dark);
    fixed.disk([s*34,0,0],6,15,steel);
    for(const y of [-12,12]) fixed.disk([-35*s,y,8],2.3,1,bright);
    fixed.disk([s*34,0,7.5],3.5,1,bright);
    bow.add(new T.TorusGeometry(34,3.7,8,32,Math.PI).scale(1,.96,.72).translate(-s*34,0,0),'metal',bright);
    const base = new T.Mesh(fixed.merge(),m), arm = new T.Mesh(bow.merge(),m);
    base.position.x = s*64; arm.position.x = s*34; base.add(arm); pair.add(base); bows.push(arm);
  }
  const chain = new Parts();
  for(let i=-2;i<=2;i++) chain.add(new T.TorusGeometry(5.1,1.65,6,12).scale(1.36,1,1).rotateX(i%2 ? 1.18 : 0).translate(i*8.4,i*i-5,0),'metal',steel);
  pair.add(new T.Mesh(chain.merge(),m));
  return { pair, bows };
}

export function casing() {
  const k = new Parts();
  k.cylinder(4.8,4.8,18,[0,0,0],'metal',brass,14);
  k.cylinder(5,5,1.4,[0,-1.6,0],'metal',brass,14);
  k.cylinder(4.1,4.1,.4,[0,18,0],'metal',0x4f371f,14);
  return k.merge();
}

export function rounds() {
  const k = new Parts();
  k.round([84,25,46],[0,0,0],1.6,0xbb7742,'paint');
  k.round([57,26,47],[-14,0,0],1,0x293e4d,'paint');
  k.box([5,26.2,47.2],[6,0,0],'paint',brass);
  k.box([27,1,43],[28,12.7,0],'paint',charcoal);
  for(let i=0;i<RULES.pistol.magazine;i++) {
    const x = 21 + (i%2)*13, z = (Math.floor(i/2)-1)*13;
    k.cylinder(5,5,2,[x,13,z],'metal',brass,16);
    k.cylinder(2,2,.5,[x,15,z],'metal',bright,12);
    k.cylinder(2,2,.4,[-30+(i%3)*7,13,Math.floor(i/3)*7-4],'paint',0xffecbb,10);
  }
  return k.merge();
}

function torch() {
  const k = new Parts(), ink = 0x183842, teal = 0x187c78, sand = 0xffedc8, gold = 0xe6b160;
  k.cylinder(15,15,108,[0,0,0],'metal',ink,16);
  k.cylinder(16,27,26,[0,107,0],'metal',teal,16);
  k.cylinder(27,27,23,[0,133,0],'metal',ink,16);
  k.cylinder(24,24,1,[0,156,0],'lamp',sand,16);
  for (const y of [6,13,92,99,146]) k.cylinder(y>120?28:16,y>120?28:16,3,[0,y,0],'metal',gold,16);
  for (let i=0; i<9; i++) k.cylinder(15.8,15.8,3,[0,22+i*6,0],'metal',0x315660,12);
  for(let j=0;j<10;j++) {
    const a = j*Math.PI/5;
    k.box([6,13,2],[27*Math.sin(a),139,27*Math.cos(a)],'metal',0x32515c,a);
  }
  k.cylinder(20,12,3,[0,157,0],'metal',steel,16);
  k.cylinder(11,9,2,[0,160,0],'lamp',sand,16);
  k.disk([0,83,15],7.5,3,steel); k.disk([0,83,16],6,4,0xc74d39);
  k.cylinder(12,12,2,[0,-2,0],'paint',charcoal,20);
  k.cylinder(9,9,1,[0,-3,0],'metal',teal,20);
  for (const y of [110,116,122]) {
    const r = 18+(y-110)*.44;
    k.cylinder(r,r+.8,2,[0,y,0],'metal',ink,20);
  }
  k.add(new T.TorusGeometry(25.6,1.5,6,24).rotateX(half).translate(0,156,0),'metal',bright);
  return k.merge().scale(.001,.001,.001);
}
// Each forged half pivots about Z. The jaw across the pin belongs to the opposite grip.
export function plierHalf(s: number) {
  const k = new Parts(), enamel = 0xce492c, rubber = 0x293338;
  const section = (x:number, y:number, radius:number, depth:number, z:number): V3[] => [
    [x-radius,y,z-depth],[x+radius,y,z-depth],[x+radius,y,z+depth],[x-radius,y,z+depth],
  ];
  k.loft([section(s*56,-131,9,9,0),section(s*52,-83,10,9,0),section(s*38,-51,11,9,0),
    section(s*19,-32,11,7,s*4),section(s*6,-12,12,6,s*6),section(0,1,13,6,s*6)],
    [blued,steel,edge,steel]);
  k.disk([0,0,s*6],19,11.9,blued);
  // Hollow-ground cutting edges with a narrow polished land.
  k.loft([[7,0,14,6],[18,2,23,10],[37,3,22,10],[54,0,13,7],[58,0,10,5]].map(([y,a,b,d])=>{
    const z = y===7?s*6:0;
    const row: V3[] = [[-s*a,y,z-1],[-s*(a+5),y,z-d],[-s*b,y,z-d],[-s*b,y,z+d],[-s*(a+5),y,z+d],[-s*a,y,z+1]];
    if (s<0) row.reverse();
    return row;
  }),[bright,edge,blued,edge,bright,0xf5efde]);
  k.round([10,3,10],[-5*s,57,0],1,steel);
  k.disk([0,0,12.5*s],13,2.5,steel);
  k.disk([0,0,14*s],10,2,dark);
  k.add(new T.CylinderGeometry(8.5,8.5,4,6).rotateX(half).translate(0,0,16*s),'metal',bright);
  k.disk([0,0,18*s],4.5,1,blued);
  k.round([23,48,22],[56*s,-103,0],6,enamel,'paint');
  k.round([29,12,27],[56*s,-117,0],5,enamel,'paint');
  k.round([25,119,24],[56*s,-176,0],9,rubber,'weave');
  for (const y of [-126,-222]) k.round([26,6,25],[56*s,y,0],3,enamel,'paint');
  for (let i=0;i<13;i++) k.box([15,2,24.5],[56*s,-138-6*i,0],'paint',0x485155);
  k.round([28,14,26],[56*s,-232,0],6,enamel,'paint');
  k.disk([s*56,-97,11],5.1,1.8,dark);
  k.disk([s*56,-97,12],3.5,1.3,brass);
  return k.merge();
}

/** Static inventory geometry in metres, as in economy/models.ts. */
export function itemModel(id: 'rounds' | 'knife' | 'pistol' | 'pliers' | 'raidtorch') {
  if (id==='raidtorch') return torch();
  if (id==='pliers') return mergeGeometries([1,-1].map(s=>plierHalf(s).rotateZ(s*.16))).scale(.001,.001,.001);
  if (id !== 'pistol') return (id === 'knife' ? knife() : rounds()).scale(.001,.001,.001);
  const material = new T.MeshBasicMaterial(), { body } = pistol(material);
  const parts: T.BufferGeometry[] = [];
  body.updateMatrixWorld();
  body.traverse(o => {
    if (o instanceof T.Mesh) parts.push(o.geometry.applyMatrix4(o.matrixWorld));
  });
  material.dispose();
  return mergeGeometries(parts).scale(.001,.001,.001);
}
