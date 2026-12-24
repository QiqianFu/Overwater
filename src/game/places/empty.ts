import { attribute } from 'three/tsl';
import * as T from 'three/webgpu';
import { Villa, brass, silk } from '../../assets/rooms/water_kit';
import type { V3 } from '../../assets/kit';
import type { Props } from './props';

function cover(k:Villa) {
  // From the wall over the cushions to the floor, with a doubled hem.
  const profile = [[1.087,1.78],[1.092,2.31],[1.31,2.806],[1.573,2.816],[1.806,2.334],
    [1.95,2.273],[2.294,2.271],[2.367,2.212],[2.401,1.823],[2.407,1.79]];
  const point = (i:number,j:number):V3 => {
    const [x,y]=profile[j], u=i/36, wave=.009*Math.sin(u*37+j*.3)+.005*Math.cos(u*22);
    return [x+wave,y+wave,1.137-u*1.961];
  };
  for(let j=0;j<profile.length-1;j++) {
    for(let i=0;i<36;i++) k.face([point(i,j),point(i,j+1),point(i+1,j+1),point(i+1,j)],'fabric',j===8?0xb4aa94:0xdcd6c9);
    for (const i of [0,36]) {
      const a=point(i,j),b=point(i,j+1),face:V3[]=[a,[a[0],1.79,a[2]], [b[0],1.79,b[2]],b];
      k.face(i?face.reverse():face,'fabric',0xd3caba);
    }
  }
}

export function empty(p:Props) {
  const root=p.plot('wv_316'),room=p.ctx.world.rooms.of('wv_316');
  p.plaque(root,'front',-1.27,3.02,-4.832,.283,.134,Math.PI);
  p.plaque(root,'back',.845,3.02,2.137,.282,.134);
  const sign=p.plaque(root,'empty',1.36,3.08,-4.835,.58,.16,Math.PI);
  const inside=p.group(root),k=new Villa();
  cover(k);
  k.box([.327,.006,.332],[.348,2.49,.775],'glass',0xb5c6b9);
  k.box([.168,.009,.01],[.072,2.493,.623],'wood',0xe2a347,.26);
  p.mesh(inside,k,room?.material);
  const guest=p.book(inside,'guest',-.16,2.487,.778,Math.PI-.065);
  const desk=p.paper.add(inside,'desk',.304,.306,.348,2.494,.775,'seal',Math.PI,true);
  const keys=p.group(inside,-.46,2.487,.77,Math.PI+.07),key=new Villa();
  key.box([.191,.003,.309],[0,.002,0],'fabric',0xfff0cc);
  p.key(key,0,.011,.061);
  key.pipe([[0,.012,.061],[-.049,.009,.041],[-.067,.012,.119],[-.031,.012,.168]],.005,silk,8,5,'fabric');
  p.mesh(keys,key,room?.material);p.paper.add(keys,'farewell',.187,.199,0,.004,-.05,'paper',0,true);
  keys.visible=false;

  const fabric=new Villa();
  const at=(i:number,j:number):V3=>[i/68*3.94,[1.742,1.785,4.23][j],.049*Math.cos(i*1.57+j*.12)+.009*Math.sin(i*.56)];
  for(let i=0;i<68;i++)for(let j=0;j<2;j++){
    const points=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)];
    const c=j?0xc3b7a4:0xb5a385;
    fabric.face(points,'fabric',c);fabric.face(points.reverse(),'fabric',c);
  }
  const drape=p.mesh(inside,fabric,room?.material); drape.position.set(-5.2,0,.825);
  room?.bindPart(inside);
  const curtain=p.group(inside,-3.26,2.95,.8);
  let pulled=0, goal=0;
  const pull=(open:boolean)=>{goal=Number(open)};

  const tube=p.group(root,-1.69,-1.48,4.097),metal=new Villa();
  metal.cylinder(.045,.045,.231,[0,-.115,0],'metal',0xe9b14b,20);
  for(const y of [-.114,.074,.105]) metal.cylinder(.049,.049,.016,[0,y,0],'metal',brass,20);
  metal.cylinder(.046,.046,.013,[0,.061,0],'fabric',silk,20);
  for(const y of [-.058,-.021,.016]){
    const a=new T.TorusGeometry(.191,.008,5,26,Math.PI*1.52).rotateZ(Math.PI*.74).rotateX(Math.PI/2).translate(0,y,-.217);
    metal.add(a,'fabric',silk);
    metal.pipe([[-.132,y,-.078],[-.05,y,.032],[0,y,.05],[.05,y,.032],[.132,y,-.078]],.008,silk,12,5,'fabric');
  }
  metal.pipe([[.059,.015,.027],[.087,.023,.042],[.082,-.034,.038],[.113,-.166,.049]],.009,silk,8,5,'fabric');
  const gold=new T.MeshStandardNodeMaterial({metalness:.32,roughness:.28});
  gold.colorNode=attribute('tint','vec3');gold.emissiveNode=attribute('tint','vec3').mul(.24);
  p.mesh(tube,metal,gold);tube.visible=false;
  const update=(dt:number)=>{
    sign.visible=!room?.open;
    inside.visible=!!room?.shown && !room.sealed;
    if(pulled!==goal){
      pulled+=T.MathUtils.clamp(goal-pulled,-dt,dt);
      drape.scale.x=1-.982*pulled*pulled*(3-2*pulled);
      curtain.position.x=-5.2+1.94*drape.scale.x;
    }
  };
  return {root,guest,desk,keys,tube,sign,curtain,pull,update,get pulled(){return goal===1}};
}
