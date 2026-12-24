import { buildingMaterial } from '../../world/materials';
import * as T from 'three/webgpu';
import { attribute, positionLocal, vec3 } from 'three/tsl';
import { day } from '../../world/daylight';
import { Villa, brass, cedar, ink, steel } from '../../assets/rooms/water_kit';
import type { Props } from './props';

const green=0x32615c, ivory=0xe5e0ca, wood=0x916444;
const jamb=-.991, plane=2.837;

function walls(k:Villa) {
  for(const s of [-1,1]) {
    k.box([.081,2.72,4.1],[1.59*s,1.54,.74],'plaster',ivory);
    k.box([.048,1.04,4],[1.534*s,.7,.74],'paint',0x71918a);
    k.box([.073,.057,4],[1.519*s,1.225,.74],'wood',green);
    k.box([.068,.103,4],[1.52*s,.23,.74],'wood',cedar);
  }
  k.box([3.14,2.73,.087],[0,1.54,-1.28],'plaster',ivory);
  k.box([3.02,1.06,.05],[0,.71,-1.22],'paint',0x71918a);
  k.box([3,.056,.083],[0,1.23,-1.198],'wood',green);
  k.box([3.15,.055,4.05],[0,2.91,.77],'plaster',ivory);
  for(let i=0;i<17;i++) k.box([.18,.019,4.04],[(i-8)*.182,.19,.78],'wood',k.tone(0x996f52,6));
  // Closed, slatted window over the desk.
  k.box([1.24,1.19,.084],[.403,1.881,-1.17],'glass',0x89b6b3);
  for(const s of [-1,1]){
    k.box([.075,1.23,.137],[.403+s*.629,1.876,-1.154],'wood',cedar);
    k.box([1.37,.074,.162],[.403,1.881+s*.593,-1.142],'wood',cedar);
  }
  for(let i=0;i<10;i++)k.soft([1.183,.081,.056],[.403,1.397+.106*i,-1.09],'wood',0xd0bea0,.004,0,-.43);
  for(const x of [-.035,.841])k.box([.019,1.11,.017],[x,1.881,-1.048],'fabric',0xb6a380);
}

function furniture(k:Villa) {
  k.soft([1.897,.075,.8],[.297,.96,-.683],'wood',wood,.018);
  k.box([1.82,.164,.71],[.297,.846,-.695],'wood',cedar);
  for(const s of [-1,1]) for(const t of [-1,1])
    k.box([.085,.687,.085],[.297+s*.842,.54,-.69+t*.291],'wood',cedar);
  for(let i=0;i<3;i++) {
    k.box([.474,.178,.684],[.856,.3+i*.182,-.691],'wood',wood);
    k.box([.173,.033,.041],[.856,.313+i*.182,-.334],'metal',brass);
  }
  // Pivoting reading lamp and a pencil crock.
  k.turned(.919,.998,-.86,[[.133,0],[.132,.024],[.084,.043],[0,.047]],'metal',green);
  k.pipe([[.919,1.032,-.86],[.919,1.493,-.86],[.803,1.561,-.86],[.717,1.51,-.86]],.014,brass);
  k.turned(.717,1.378,-.86,[[.146,0],[.139,.027],[.082,.103],[.054,.132],[0,.132]],'metal',green);
  k.cylinder(.129,.14,.02,[.717,1.369,-.86],'lamp',0xffdda3,20);
  k.cylinder(.044,.047,.106,[-.473,1,-.881],'ceramic',green,12);
  for(let i=0;i<3;i++) k.beam([-.498+i*.025,1.013,-.88],[-.51+i*.04,1.2+i*.013,-.884],.009,.009,'wood',i?0xf1b548:ink);
  for(const s of [-1,1])for(const t of [-1,1])
    k.beam([-.38+s*.219,.204,.501+t*.209],[-.38+s*.18,.679,.501+t*.18],.04,.04,'wood',cedar);
  k.soft([.465,.062,.445],[-.38,.677,.501],'wood',wood);
  for(const s of [-1,1])k.box([.04,.476,.048],[-.38+s*.189,.905,.709],'wood',cedar);
  k.soft([.48,.158,.055],[-.38,1.096,.71],'wood',wood);
}

function lost(p:Props,g:T.Group,k:Villa) {
  const z=1.137;
  for(const s of [-1,1])k.box([.398,1.972,.063],[1.283,1.192,z+s*.7],'wood',cedar);
  for(let i=0;i<4;i++)k.box([.437,.049,1.399],[1.282,.37+i*.538,z],'wood',wood);
  for(const [i,id] of (['fins','teeth','ring'] as const).entries()) {
    const y=.396+i*.538;
    k.soft([.362,.322,1.238],[1.274,y+.162,z],'paint',[0x53746e,0xa48356,0x587376][i]);
    k.box([.015,.186,.76],[1.087,y+.148,z],'metal',brass);
    p.paper.add(g,id,.73,.156,1.075,y+.148,z,'paper',-Math.PI/2);
    for(const s of [-1,1]) k.box([.028,.033,.127],[1.082,y+.253,z+s*.482],'metal',ink);
  }
  for(let i=0;i<3;i++) k.soft([.217,.045,.55],[1.258,.711+i*.048,z-.187],'fabric',i===2?ink:0x377284);
  // Key board by the entrance.
  k.box([.849,.85,.068],[-.903,1.791,-1.177],'wood',cedar);
  k.box([.772,.784,.021],[-.903,1.791,-1.134],'paint',0xcab28d);
  const keys=new Villa();
  for(let i=0;i<4;i++) for(let j=0;j<2;j++){
    const x=-1.157+i*.168,y=1.706+j*.35;
    k.box([.019,.019,.052],[x,y,-1.106],'metal',ink);
    if(i===j+1)continue;
    p.key(keys,x,-1.084,-y+.013);
    k.box([.053,.076,.014],[x-.037,y-.091,-1.106],'fabric',i===2?0xc95934:green);
  }
  const m=p.mesh(g,keys);m.rotation.x=Math.PI/2;
}

export function duty(p:Props) {
  const {world,walker,camera}=p.ctx, root=p.plot('staff_q4'), inside=p.group(root);
  const k=new Villa();walls(k);furniture(k);lost(p,inside,k);
  k.box([.057,.969,.828],[-1.509,1.791,.229],'wood',cedar);
  const roster=p.paper.add(inside,'roster',.704,.872,-1.472,1.791,.229,'paper',Math.PI/2);
  k.soft([.336,.023,.394],[-.323,1.012,-.576],'fabric',0xd4a566,.008,-.041);
  k.box([.082,.027,.368],[-.447,1.015,-.58],'fabric',0x986234,-.041);
  const file=p.paper.add(inside,'file',.202,.072,-.309,1.025,-.635,'paper',-.041,true);
  const book=p.book(inside,'orders',.086,.999,-.589,.072);
  const note=p.paper.add(inside,'note',.233,.274,.438,1.001,-.531,'seal',-.11,true);
  k.cylinder(.023,.023,.231,[0,2.657,.733],'metal',ink);
  k.cylinder(.129,.101,.142,[0,2.57,.733],'metal',green,16);
  const blades=new Villa();
  for(let i=0;i<3;i++){
    const a=i*2*Math.PI/3;
    blades.soft([.611,.026,.128],[.387*Math.cos(a),0,-.387*Math.sin(a)],'wood',wood,.012,a,.12);
  }
  const fan=p.mesh(inside,blades);fan.position.set(0,2.615,.733);
  // Local bounce from the shade and diffuse fill from the window.
  const mat=building(p);
  const body=p.mesh(inside,k,mat);world.physics.add(body.geometry,root.matrixWorld);
  const frame=new Villa();
  for(const x of [jamb-.032,jamb+1.132])frame.box([.074,2.31,.209],[x,1.322,plane-.035],'wood',green);
  frame.box([1.235,.078,.206],[jamb+.55,2.448,plane-.037],'wood',green);
  p.mesh(root,frame);
  const door=p.group(root,jamb,0,plane),leaf=new Villa();
  leaf.box([1.09,2.217,.068],[.551,1.3,0],'paint',green);
  for(const s of [-1,1]){
    for(const y of [.766,1.855]) leaf.box([.915,.94,.021],[.551,y,.041*s],'wood',0x467771);
    leaf.box([.076,.229,.038],[.974,1.256,.067*s],'metal',brass);
    leaf.box([.177,.031,.052],[.917,1.272,.103*s],'metal',steel);
  }
  const handle=p.group(door,.918,1.272,.115);
  p.plaque(door,'office',.545,1.86,.106,.716,.33);
  const panel=p.mesh(door,leaf);door.updateWorldMatrix(true,true);
  const reach=[.5,1,1.62].map(a=>door.matrixWorld.clone().multiply(new T.Matrix4().makeRotationY(a)));
  const solid=world.physics.add(panel.geometry,door.matrixWorld,reach);
  const inverse=root.matrixWorld.clone().invert(),local=new T.Vector3(),frustum=new T.Frustum(),proj=new T.Matrix4();
  const entrance=new T.Box3(new T.Vector3(jamb,.17,plane-.2),new T.Vector3(.14,2.42,plane+.1)).applyMatrix4(root.matrixWorld);
  let target=0,at=0;
  const open=(on:boolean)=>{target=on?1:0};
  const update=(dt:number,raid:boolean)=>{
    local.copy(camera.position).applyMatrix4(inverse);
    const here=Math.abs(local.x)<1.6 && local.z>=-1.3 && local.z<2.94 && local.y<2.95 && local.y>.08;
    if(raid&&!here) target=0;
    if(at!==target) {
      const next=at+T.MathUtils.clamp(target-at,-dt,dt);
      const swing=(u:number)=>{
        door.rotation.y=1.62*u*u*(3-2*u);door.updateWorldMatrix(true,false);
        world.physics.move(solid,door.matrixWorld);
      };
      swing(next);
      if(walker.mode!=='fly' && world.physics.push(local.copy(walker.feet),.31,1.78,.282,true)>.004) {
        swing(at);target=at<target?0:1;
      } else at=next;
    }
    inside.visible=here || at>0 && local.z>2.58 && frustum.setFromProjectionMatrix(
      proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem).intersectsBox(entrance);
    if(inside.visible)fan.rotation.y+=dt*3.1;
  };
  return {root,inside,handle,roster,book,note,file,door,open,update,get opened(){return !!target},get angle(){return at}};
}

function building(p:Props) {
  const m=buildingMaterial(p.ctx.world.light.sky,p.ctx.world.time,false,true,-1);
  const tint=attribute('tint','vec3');
  const d=positionLocal.sub(vec3(.717,1.378,-.86)).length();
  const light=vec3(1,.69,.37).mul(d.mul(d).add(.16).reciprocal().mul(.41).add(.17));
  m.emissiveNode=(m.emissiveNode as ReturnType<typeof vec3>).add(tint.mul(light.add(day.skyLight.mul(.065))));
  return m;
}
