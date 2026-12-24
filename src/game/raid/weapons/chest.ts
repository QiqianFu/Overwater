import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, type Detail } from '../../../assets/kit';
import { chestParts } from '../../economy/models';
import type { Chest } from '../types';
import { finish } from './models';

function tray() {
  const k = new Kit();
  // A shallow felt-lined tray inside the rim, so the contents can be seen from the door.
  k.box([586,18,353],[0,239,0],'wood',0x492d22);
  k.box([571,3,339],[0,249,0],'fabric',0x1d3939);
  return k.merge().scale(.001,.001,.001);
}

// The money is a mesh of its own, so that it can be taken out.
function money(detail: Detail) {
  const k = new Kit();
  for (const [x,z,a,h] of [[-151,-70,.16,28],[-120,41,-.26,33],[33,-81,-.21,17],[127,44,.14,20]]) {
    const y = 251+h;
    k.box([145,h,68],[x,y-h/2,z],'paint',0x97b8a2,a);
    k.box([134,1,59],[x,y,z],'paint',0x41776c,a);
    k.box([124,1,52],[x,y+1,z],'paint',0xb3d6bc,a);
    k.cylinder(21,21,1,[x,y+1,z],'paint',0x558b79,14);
    k.box([20,2,69],[x+32*Math.cos(a),y+2,z-32*Math.sin(a)],'paint',0xf4ddab,a);
    if (detail===2) for(let i=0;i<h-2;i+=4) k.box([145.5,1,68.4],[x,y-h+i,z],'paint',0xd1ddba,a);
  }
  for(let i=0;i<(detail===2?14:6);i++) {
    const x = i<7 ? -25+40*Math.sin(i*2.4) : 182+47*Math.sin(i*2.4), z = i<7 ? 47+9*i : -116+13*(i-7);
    const h = 1+i%4, y = 251;
    k.cylinder(15,15,4*h,[x,y,z],'metal',0xd59946,12);
    if(detail===2) {
      k.cylinder(13,13,1,[x,y+4*h,z],'metal',0xffda87,12);
      k.cylinder(9,9,1,[x,y+4*h+1,z],'metal',0xd69b44,12);
    }
  }
  return k.merge().scale(.001,.001,.001);
}

// Keep a recessed tray and the dark straps in the distant silhouette too.
// The economy thumbnail's lowest setting has a solid block below its lid.
function distant() {
  const base = new Kit(), lid = new Kit(), goods = new Kit(), strap = 0x183842, brass = 0xe6b160;
  for (const s of [-1,1]) {
    base.box([640,320,24],[0,160,193*s],'wood',0x94522e);
    base.box([24,320,362],[308*s,160,0],'wood',0x94522e);
    base.box([42,320,8],[212*s,160,205],'metal',strap);
    lid.box([42,116,8],[212*s,58,411],'metal',strap);
    lid.box([42,7,414],[212*s,118,205],'metal',strap);
    goods.box([140,24,72],[120*s,261,45*s],'paint',0x9cb899,.18*s);
  }
  base.box([592,20,361],[0,240,0],'fabric',0x28413e);
  base.box([72,96,14],[0,262,210],'metal',brass);
  lid.box([642,116,412],[0,58,205],'wood',0xb06b3c);
  lid.box([54,72,12],[0,26,417],'metal',brass);
  return {base:base.merge().scale(.001,.001,.001),lid:lid.merge().scale(.001,.001,.001),goods:goods.merge().scale(.001,.001,.001)};
}

// All rooms share the same mesh buffers. Each lid still has its own transform.
function build() {
  const { material } = finish(undefined,1000);
  const levels = ([2,1,0] as const).map(detail => {
    if (!detail) return { ...distant(), distance:12 };
    const {base,lid} = chestParts(detail);
    return { base:mergeGeometries([base,tray()]), lid, goods:money(detail), distance:detail===1 ? 5 : 0 };
  });
  return {material,levels,users:0};
}
let stock: ReturnType<typeof build> | null = null;

export function createChest(): Chest {
  const shared = stock ??= build();
  shared.users++;
  const object = new T.LOD(), lids: T.Mesh[] = [], goods: T.Mesh[] = [];
  let angle = 0, disposed = false;
  for(const level of shared.levels) {
    const pair = new T.Group();
    const box = new T.Mesh(level.base,shared.material), lid = new T.Mesh(level.lid,shared.material), inside = new T.Mesh(level.goods,shared.material);
    box.receiveShadow = lid.receiveShadow = inside.receiveShadow = true; goods.push(inside);
    lid.position.set(0,.32,-.205); lids.push(lid); pair.add(box,lid,inside);
    object.addLevel(pair,level.distance,.08);
  }
  return {
    object,
    set open(v) {
      angle = T.MathUtils.clamp(v,0,1);
      for (const lid of lids) lid.rotation.x = -1.55*angle;
    },
    get open() { return angle; },
    set empty(v) { for (const g of goods) g.visible = !v; },
    get empty() { return !goods[0].visible; },
    dispose() {
      if (disposed) return;
      disposed = true;
      object.removeFromParent();
      if (--shared.users) return;
      for (const level of shared.levels) { level.base.dispose(); level.lid.dispose(); level.goods.dispose(); }
      shared.material.dispose();
      stock = null;
    },
  };
}
