import * as T from 'three/webgpu';
import { cameraPosition, cameraFar, cameraNear, perspectiveDepthToViewZ, positionView, positionWorld, screenUV, uniform, smoothstep, time, uv, vec3, vec4 } from 'three/tsl';
import { frameDepth } from '../../world/water/frame';
import { CAMERA_ONLY } from '../../world/chunks';
import { Villa, brass, ink } from '../../assets/rooms/water_kit';
import type { Props } from './props';

// Water scatter is visible at grazing angles, where the sea reflects almost the entire sky.
export function flood(p:Props,deck:T.Group) {
  const {world}=p.ctx,root=p.group(deck,-8.2,-1.2,7.91);
  const light=world.torch();
  light.position.copy(root.position).applyMatrix4(deck.matrixWorld);
  light.direction.set(.61,-.19,1).transformDirection(deck.matrixWorld);
  light.shadow=light.beam=false;light.color.setRGB(.1,1,.62);
  light.angle=1.04; light.power=1.92; light.range=19; light.edge=.82;
  const k=new Villa();
  k.box([.32,.24,.25],[0,0,-.135],'metal',ink);
  k.add(new T.CylinderGeometry(.16,.135,.124,16).rotateX(Math.PI/2).translate(0,0,.04),'metal',brass);
  k.add(new T.CylinderGeometry(.135,.135,.01,16).rotateX(Math.PI/2).translate(0,0,.105),'lamp',0x9effcf);
  p.mesh(root,k);
  const additive=()=>new T.MeshBasicNodeMaterial({fog:false,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  const beam=additive(),water=additive(),tint=vec3(.052,1,.62);
  // Integrate soft sections of the cone up to the nearest solid surface (including a passing ray).
  const view=positionWorld.sub(cameraPosition).normalize();
  const depth=perspectiveDepthToViewZ(frameDepth(screenUV),cameraNear,cameraFar).div(positionView.normalize().z.min(-.001));
  const origin=uniform(light.position).sub(cameraPosition), axis=uniform(light.direction);
  const scatter=(at:number,radius:number)=>{
    const q=origin.add(axis.mul(at)), d=q.dot(view);
    const r=q.sub(view.mul(d)).length().div(radius);
    return r.mul(r).negate().exp().mul(smoothstep(-radius,radius,d)).mul(smoothstep(-radius,radius,depth.sub(d)));
  };
  beam.side=T.BackSide;beam.depthTest=false;
  beam.colorNode=vec4(tint.mul(scatter(0,.67).mul(.65).add(scatter(1.48,1.07).mul(.32))
    .add(scatter(3.4,1.88).mul(.21)).add(scatter(6,2.75).mul(.09))),1);
  const shaft=new T.Mesh(new T.BoxGeometry(15,10,18),beam);
  shaft.position.set(2,-.52,3.5);root.add(shaft);
  const spot=new T.Mesh(new T.PlaneGeometry(24,25).rotateX(-Math.PI/2),water);
  spot.position.set(3,1.242,4.8);spot.rotation.y=.547;root.add(spot);
  const u=uv().x.sub(.5),v=uv().y.sub(.5);
  const ripple=u.mul(44).add(time).sin().mul(.09).add(v.mul(177).sub(time.mul(2)).sin().mul(.085)).add(1);
  const pool=u.mul(u).mul(1.5).add(v.mul(v)).mul(-15).exp().mul(smoothstep(.5,.31,uv().sub(.5).length()));
  water.colorNode=vec4(tint.mul(pool).mul(ripple).mul(.43),1);
  const mist=new T.SpriteNodeMaterial({fog:false,depthWrite:false,transparent:true,blending:T.AdditiveBlending});
  const haze=uv().sub(.5).length().mul(2).oneMinus().max(0);
  mist.colorNode=vec4(tint.mul(haze.pow(2.3)).mul(.38),1);
  const bloom=new T.Sprite(mist);
  bloom.position.set(2.58,1.202,3.93);bloom.scale.set(15,1.66,1);
  bloom.layers.set(CAMERA_ONLY);bloom.renderOrder=11;root.add(bloom);
  const glow=additive();
  glow.colorNode=vec4(tint.mul(pool).mul(ripple).mul(.35).mul(smoothstep(7,26,origin.length())),1);
  const spill=new T.Mesh(spot.geometry,glow);
  spill.position.set(11,1.248,-4);spill.scale.set(1.36,1,1.18);root.add(spill);
  for(const m of [spot,spill,shaft]) {m.layers.set(CAMERA_ONLY);m.renderOrder=11}
  beam.transparent=false; shaft.renderOrder=9.5;
  // A softer halo around the lens remains above the refracted image of the seabed.
  const lens=new T.SpriteNodeMaterial({fog:false,depthWrite:false,transparent:true,blending:T.AdditiveBlending});
  const falloff=uv().sub(.5).length().mul(2).oneMinus().max(0);
  lens.colorNode=vec4(tint.mul(falloff.pow(2).mul(.47).add(falloff.pow(18).mul(2.1))),1);
  const halo=new T.Sprite(lens);halo.position.z=.164;halo.scale.setScalar(3.22);
  halo.layers.set(CAMERA_ONLY);halo.renderOrder=11;root.add(halo);
  let on=false;
  const update=(near:boolean)=>{
    light.on=root.visible=on&&near;
    if(root.visible) {
      shaft.visible=p.ctx.camera.position.y<0;
      halo.visible=shaft.visible; spot.visible=!shaft.visible;
      const far=p.ctx.camera.position.distanceToSquared(light.position);
      spill.visible=spot.visible && far>49;
      bloom.visible=spot.visible && far>100;
    }
  };
  return {root,light,update,set(value:boolean){on=value},get on(){return on}};
}
