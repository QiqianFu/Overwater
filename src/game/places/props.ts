import * as T from 'three/webgpu';
import { attribute, cameraPosition, normalWorld, positionWorld, reflect, smoothstep, vec3 } from 'three/tsl';
import { day } from '../../world/daylight';
import { CAMERA_ONLY } from '../../world/chunks';
import { buildingMaterial, keepSurface } from '../../world/materials';
import { MAT } from '../../assets/kit';
import { Villa, brass, ink, steel, teak } from '../../assets/rooms/water_kit';
import type { GameContext } from '../game';
import { Papers, type Face } from './paper';

export class Props {
  readonly paper = new Papers();
  readonly material;
  constructor(readonly ctx:GameContext) {
    this.material=buildingMaterial(ctx.world.light.sky,ctx.world.time,false,true,-1);
    // A strip of sky reflected in the curved metal of the box and serving dome.
    const tint=attribute('tint','vec3'),metal=attribute('mat','float').equal(MAT.metal);
    const reflected=reflect(positionWorld.sub(cameraPosition).normalize(),normalWorld);
    const band=smoothstep(.3,.02,reflected.y.sub(.29).abs()).mul(.38).add(.05);
    const gleam=tint.mul(day.skyLight.mul(.4).add(day.windows.mul(.37))).mul(band);
    this.material.emissiveNode=(this.material.emissiveNode as ReturnType<typeof vec3>).add(metal.select(gleam,vec3(0)));
  }

  group(parent:T.Object3D,x=0,y=0,z=0,angle=0) {
    const g=new T.Group(); parent.add(g);g.position.set(x,y,z);g.rotation.y=angle;return g;
  }
  plot(id:string) {
    const p=this.ctx.world.placed.find(p=>p.item.id===id)!;
    const g=this.group(this.ctx.scene,p.item.x,p.matrix.elements[13],p.item.z,p.item.angle);
    g.updateMatrixWorld();return g;
  }
  mesh(parent:T.Object3D,k:Villa,material:T.Material=this.material) {
    const g=k.merge(); keepSurface(g);
    const m=new T.Mesh(g,material);m.layers.set(CAMERA_ONLY);m.receiveShadow=true;parent.add(m);return m;
  }
  book(parent:T.Group, id:'guest'|'orders',x:number,y:number,z:number,yaw:number) {
    const group=this.group(parent,x,y,z,yaw), k=new Villa();
    const red=0x692f2c;
    for(const a of [.005,.054]) k.soft([.244,.009,.333],[0,a,0],'fabric',red,.003);
    k.box([.226,.041,.318],[0,.029,0],'fabric',0xd8c594);
    k.soft([.023,.058,.334],[-.116,.029,0],'fabric',red,.009);
    for(const v of [-.137,-.122,.122,.137]) k.box([.026,.06,.005],[-.116,.029,v],'metal',brass);
    k.box([.013,.002,.075],[.066,.024,.177],'fabric',0xbc573b);
    this.mesh(group,k); this.paper.add(group,id,.196,.255,.006,.059,0,'linen',0,true);
    return group;
  }
  key(k:Villa,x:number,y:number,z:number) {
    const gold=0xe5b465;
    k.add(new T.TorusGeometry(.019,.004,6,18).rotateX(Math.PI/2).translate(x,y,z),'metal',gold);
    k.box([.008,.009,.069],[x,y,z+.053],'metal',gold);
    for(const i of [0,1,2]) k.box([.014+i*.003,.008,.006],[x+.005,y,z+.063+i*.009],'metal',gold);
  }
  plaque(parent:T.Group,id:Face,x:number,y:number,z:number,w:number,h:number,yaw=0) {
    const g=this.group(parent,x,y,z,yaw),k=new Villa();
    k.soft([w+.04,h+.04,.048],[0,0,-.025],'wood',ink,.016);
    this.mesh(g,k);this.paper.add(g,id,w,h,0,0,0,'plate');return g;
  }
}

export function hut(p:Props) {
  const root=p.plot('watersports'),k=new Villa();
  k.box([1.62,1.01,.071],[.25,1.6,-2.452],'wood',teak);
  for(const s of [-1,1]) {
    k.box([1.69,.06,.1],[.25,1.6+s*.53,-2.466],'wood',0x92603c);
    k.box([.053,1,.09],[.25+s*.833,1.6,-2.462],'wood',0x89593a);
    k.box([.061,.017,.023],[.75+s*.04,1.115,-2.51],'ceramic',s>0?0xced7d7:0xf4dd88);
  }
  // Beside the name of the hut (assets/watersports_hut.ts) there is room for a smaller board, with the sheet pinned below it.
  const wall=-2.4, size=.76, board=p.group(root,-2.42-.25*size,1.9-1.6*size,wall*(1-size)), sheet=p.group(root,-2.42+.956,1.1-1.57,0), page=new Villa();
  board.scale.setScalar(size);
  page.box([.48,.614,.021],[-.956,1.57,-2.428],'wood',0xd7c49f);
  page.box([.018,.018,.011],[-.956,1.85,-2.446],'metal',steel);
  p.mesh(board,k);p.mesh(sheet,page);
  const safety=p.paper.add(board,'safety',1.61,1,.25,1.6,-2.49,'board',Math.PI);
  const tide=p.paper.add(sheet,'tide',.477,.61,-.956,1.57,-2.441,'paper',Math.PI);
  return {root,safety,tide};
}
