import * as T from 'three/webgpu';
import { itemModel } from '../raid/weapons/models';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit, type Detail, type Mat, type V3 } from '../../assets/kit';
import { served } from '../hands/served';
import { items } from './items';
import { rodModel } from './tackle';

// Millimetres here and in the first-person grip. All display and world models return metres.
const gold = 0xe6b160, sand = 0xffedc8, teal = 0x187c78, ink = 0x183842, red = 0xc74d39, steel = 0xb5c8ca;
const half = Math.PI / 2;
class Parts extends Kit {
  soft(size: V3, at: V3, radius: number, color: number, mat: Mat = 'fabric') {
    this.add(new RoundedBoxGeometry(...size, 1, radius).translate(...at), mat, color);
  }
  disc(x: number, y: number, z: number, r: number, depth: number, color: number, n = 16, mat: Mat = 'metal') {
    this.add(new T.CylinderGeometry(r, r, depth, n).rotateX(half).translate(x, y, z), mat, color);
  }
  shell(x: number, y: number, z: number, r: number, color: number) {
    for(let i=-3; i<=3; i++) {
      const edge = (a: number): V3 => [x + Math.sin(a)*r, y+(Math.cos(a)-.48)*r, z];
      this.face([[x+ i*r*.044, y-.51*r,z],edge(i*.28+.115),edge(i*.28-.115)],'paint',color);
    }
  }
  metres() { return this.merge().scale(.001, .001, .001); }
}

function bag() {
  const k = new Parts();
  k.soft([310, 402, 167], [0, 201, 0], 57, teal);
  k.soft([312, 100, 169], [0, 52, 0], 35, ink);
  k.soft([282, 144, 86], [0, 113, 95], 31, 0x216568);
  k.soft([320, 142, 188], [0, 336, 14], 38, 0x319490);
  for (const s of [-1,1]) {
    const x = s * 92;
    k.box([29, 152, 9], [x, 304, 108], 'fabric', 0xba7643);
    k.box([40, 35, 14], [x, 257, 111], 'metal', gold);
    k.beam([x, 336, -68], [x, 207, -136], 48, 20, 'fabric', ink);
    k.beam([x, 207, -136], [x, 52, -64], 43, 20, 'fabric', ink);
    k.beam([s*55,390,0],[s*43,448,0],18,18,'fabric',ink);
  }
  k.box([92,18,18],[0,447,0],'fabric',ink);
  k.box([208, 8, 4], [0,143,139], 'metal', gold);
  k.box([70,42,5],[0,327,109],'fabric',sand);
  k.shell(0,328,112,30,ink);
  for (let j=-8;j<=8;j++) k.box([7,2,2],[j*13,95,138],'fabric',0xbbceaf);
  k.box([17,26,4],[82,129,148],'fabric',0x9d5d36);
  for(const s of [-1,1]){
    k.box([23,33,6],[s*92,223,107],'fabric',0xaa6137);
    k.disc(s*92,220,111,3,2,gold,6);
    k.box([63,12,81],[s*159,157,0],'fabric',ink);
  }
  k.box([12,32,7],[82,132,145],'metal',gold);
  for (const x of [-92,92]) {
    k.box([28,18,5],[x,257,119],'fabric',ink);
    k.box([6,20,3],[x,257,122],'metal',gold);
    k.soft([59,123,105],[x*1.72,115,0],21,0x286f70);
  }
  return k.metres();
}

function card(permanent: boolean) {
  const k = new Parts(), base = permanent ? ink : teal, accent = permanent ? gold : sand;
  k.soft([86,54,1.4], [0,27,0], .65, base,'paint');
  k.disc(-20,32,.78,9,.12,accent,32);
  for(let j=-4;j<=4;j++) {
    const a = j*.4;
    const at = (r:number):V3 => [-20+r*Math.sin(a),32+r*Math.cos(a),.91];
    k.beam(at(10.5),at(j%2?12:14),.64,.18,'metal',accent);
  }
  if(permanent) for (const y of [2,52]) k.box([81,.65,.12],[0,y,.79],'metal',gold);
  for (let j = 0; j < 3; j++) {
    const y = 18 - j * 4;
    for (let x = -40; x < 40; x += 4) {
      const f = (u:number) => y + Math.sin(u*.17+j*.8)*1.9;
      k.face([[x,f(x),1],[x+4,f(x+4),1],[x+4,f(x+4)+1,1],[x,f(x)+1,1]],'paint',accent);
    }
  }
  // Villa number on the front, cut into short foil strokes.
  for (const [i,mask] of ['1111001','1111110','1111011'].entries()) {
    const x = 4+i*9;
    for (const [n,[dx,dy,w,h]] of [[0,6,6,1],[3,3,1,6],[3,-3,1,6],[0,-6,6,1],[-3,-3,1,6],[-3,3,1,6],[0,0,6,1]].entries())
      if(mask[n]==='1') k.box([w,h,.1],[x+dx,33+dy,.85],'metal',accent);
  }
  k.box([8,7,.22], [33,40,.76], 'metal', gold);
  for(const x of [31.5,34.5]) k.box([.32,7,.1],[x,40,.91],'metal',ink);
  k.box([8,.34,.1],[33,40,.92],'metal',ink);
  return k.metres();
}

function bait() {
  const k = new Parts();
  k.cylinder(48,55,45,[0,0,0],'paint',sand,24);
  k.cylinder(52,54,20,[0,12,0],'paint',red,24);
  k.cylinder(56,56,6,[0,43,0],'metal',teal,24);
  k.cylinder(50,50,2,[0,48,0],'paint',ink,24);
  k.disc(0,22,53,11,2,teal,14);
  k.shell(0,22,54.5,10,sand);
  for (let i = 0; i < 3; i++) {
    const x = (i-1)*24;
    k.disc(x-6,60,25,1.8,2,ink,6);
    k.face([[x-3,55,-17],[x+5,55,-29],[x-12,55,-28]],'paint',red);
    for (let n=0; n<6; n++) {
      const a = n*.57;
      k.add(new T.SphereGeometry(9-n*.75,6,5).scale(1,.8,1.27).translate(x+12*Math.sin(a)-7,54,20*Math.cos(a)), 'paint', n%2 ? 0xffaf74 : 0xf06d4b);
    }
  }
  return k.metres();
}

function money() {
  const k = new Parts();
  for (let j=0;j<3;j++) {
    const x = -j*7, y = j*6;
    k.box([126,58,1],[x,y+29,j],'paint', [0x487f75,0x7eb7a0,0xb3dfc2][j]);
  }
  k.box([12,57,.3],[-55,41,2.6],'paint',teal);
  k.disc(-14,41,2.6,19,.2,teal,24);
  k.shell(-14,41,3,16,sand);
  for(const x of [-39,-34,-29,-24,-19,-14,-9,-4,1,6,11]) {
    const v=(u:number):V3=>[u,61+Math.cos(u*.3)*1.4,2.91];
    k.beam(v(x),v(x+5),.54,.3,'paint',teal);
  }
  for (let j=0;j<6;j++) k.box([1.1,42,.2],[-65+j*2,41,2.96],'paint',0x487f75);
  for(const y of [18,64]) k.box([112,.8,.25],[-14,y,2.7],'paint',teal);
  for (const [x,y,z] of [[38,20,6],[61,27,11],[47,42,16]]) {
    k.disc(x,y,z,19,4,gold,24);
    k.disc(x,y,z+2,15,.5,0xc38834,24); k.shell(x,y,z+2.5,13,sand);
  }
  return k.metres();
}

function pick() {
  const k = new Parts();
  k.soft([15,73,6],[0,36.5,0],3,ink,'metal');
  for (const y of [10,62]) k.disc(0,y,3,2.3,1,gold);
  for (let y=19;y<60;y+=5) k.box([13,2,6.6],[0,y,0],'metal',teal);
  k.soft([13,9,7],[0,70,0],2,gold,'metal');
  k.box([6,20,4],[0,82,0],'metal',steel);
  k.box([4,30,4],[-21,28,0],'metal',teal);
  for(const y of [13,43]) k.box([4.5,3,4.5],[-21,y,0],'metal',gold);
  k.box([3.2,61,1.8],[0,101,0],'metal',steel);
  k.beam([0,131,0],[7,137,0],2,2,'metal',steel);
  k.box([3,100,3],[-21,52,0],'metal',steel);
  k.box([15,3,3],[-15,3.5,0],'metal',steel);
  return k.metres();
}
function medical() {
  const k = new Parts();
  k.soft([235,154,95],[0,77,0],23,red);
  for (const s of [-1,1]) k.box([15,29,22],[s*44,161,0],'fabric',ink);
  k.box([102,14,22],[0,177,0],'fabric',ink);
  k.soft([238,157,15],[0,78.5,0],7,ink);
  for (const x of [-84,84]) k.soft([21,151,100],[x,76,0],9,0x953224);
  for (const x of [-84,84]) {
    k.soft([27,27,14],[x,139,43],3,ink,'metal');
    k.box([16,14,5],[x,137,51],'metal',steel);
    k.soft([27,34,15],[x,19,43],4,ink,'metal');
    k.disc(x,20,51,4,2,steel,10);
  }
  k.box([23,79,3],[0,77,48],'paint',sand);
  k.box([79,23,3],[0,77,48.2],'paint',sand);
  return k.metres();
}

/** Box and lid apart, in metres. The lid's origin is its hinge, 0.32 m up and 0.205 m behind the middle; it opens by a turn about -x. */
export function chestParts(detail: Detail) { const { base, lid } = chestKits(detail); return { base: base.metres(), lid: lid.metres() }; }
/** Hinge at the back edge. angle in radians, from closed to upright. */
export function chest(detail: Detail, angle = 0) {
  const { base, lid } = chestKits(detail), g = base.merge(), l = lid.merge().rotateX(-angle).translate(0,320,-205);
  return mergeGeometries([g, l]).scale(.001,.001,.001);
}
function chestKits(detail: Detail) {
  const base = new Parts(), lid = new Parts(), wood = 0x94522e;
  if (!detail) base.box([640,320,410],[0,160,0],'wood',wood);
  else {
    base.box([608,22,382],[0,11,0],'wood',0x523123);
    for (const s of [-1,1]) {
      base.box([640,320,24],[0,160,193*s],'wood',wood);
      base.box([24,320,362],[308*s,160,0],'wood',wood);
    }
  }
  lid.box([642,116,412],[0,58,205],'wood',0xb06b3c);
  if (detail) for (const x of [-212,212]) {
    for (const s of [-1,1]) {
      base.box([42,320,8],[x,160,205*s],'metal',ink);
      lid.box([42,116,8],[x,58,205+206*s],'metal',ink);
    }
    lid.box([42,7,414],[x,118,205],'metal',ink);
    if (detail === 2) for (const y of [35,282]) base.disc(x,y,209,11,6,gold,8);
  }
  base.box([72,96,14],[0,262,210],'metal',gold);
  if (detail) lid.box([54,72,12],[0,26,417],'metal',gold);
  if (detail === 2) {
    base.disc(0,268,218,10,4,ink);
    base.box([10,22,4],[0,255,218],'metal',ink);
    for (const s of [-1,1]) {
      for(const y of [74,151,228,301]) base.box([638,4,1],[0,y,205*s],'wood',0x542e20);
      base.box([1,300,386],[295*s,165,0],'wood',0x613625);

      base.box([12,68,138],[321*s,168,0],'metal',ink);
      base.box([24,17,116],[331*s,168,0],'metal',gold);
      for (const x of [-307,307]) {
        base.box([30,320,11],[x,160,205*s],'metal',0xa87332);
        lid.box([32,116,12],[x,58,205+205*s],'metal',0xd5984c);
      }
    }
    lid.box([580,7,345],[0,1,205],'wood',0x633621);
    for (let j=-2;j<=2;j++) {
      lid.box([567,3,64],[0,-3,j*67+205],'wood',j%2?0x714326:0x865031);
      lid.box([632,1.8,3],[0,116,j*72+205],'wood',0x78432b);
    }
    for (const x of [-204,204]) {
      lid.box([26,9,333],[x,-7,205],'metal',0x593329);
      for(const z of [38,372]) lid.cylinder(10,9,6,[x,121,z],'metal',gold);
    }
    for (const y of [74,151,228,301]) for(const s of [-1,1])
      base.box([1,4,394],[320*s,y,0],'wood',0x542e20);
    lid.shell(0,79,412,30,gold);
    for (const x of [-112,112]) {
      base.box([152,5,5],[x,265,206],'metal',gold);
      base.box([152,5,5],[x,245,206],'metal',gold);
    }
  }
  return { base, lid };
}

export function model(id: string) {
  const effect = items.get(id)?.effects;
  if (effect?.rod) return rodModel(effect.rod.level);
  if (effect?.pass) return card(effect.pass === 'forever');
  switch (id) {
    case 'pack': return bag();
    case 'bait': return bait();
    case 'money': return money();
    case 'torch': return itemModel('raidtorch');
    case 'lockpick': return pick();
    case 'medkit': return medical();
    case 'knife': case 'pistol': case 'rounds': case 'pliers': case 'raidtorch': return itemModel(id);
    case 'chest': return chest(2);
    case 'open': return chest(2,1.35);
    default: {
      const s = served(id); if (s) return mergeGeometries([s.body, ...s.parts]); // the same thing that one holds in the hand
      const k = new Parts();
      k.soft([80,66,62], [0,33,0], 4, 0xc8a57d);
      k.box([12,67,63], [0,33,0], 'fabric', teal);
      k.box([81,67,10], [0,33,0], 'fabric', teal);
      k.box([81,10,63], [0,39,0], 'fabric', sand);
      return k.metres();
    }
  }
}
