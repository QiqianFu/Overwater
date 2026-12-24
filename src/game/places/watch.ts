import * as T from 'three/webgpu';
import { Fan, BEAM, RANGE, STEP, WINDOW } from '../raid/guards/fan';
import { FanLight } from '../raid/guards/light';
import type { Game } from '../game';
import type { Crowd, Figure } from '../people/types';
import { looks } from './cast';

export type Post = 'bridge'|'office';

export function watchmen(game:Game,crowd?:Crowd) {
  const {ctx}=game,{world,camera}=ctx, lights=new FanLight(2);
  // Copy depth before the sea starts its occlusion query, including during room reflections.
  for(const m of lights.group.children) if(m instanceof T.Mesh) m.material.transparent=false;
  ctx.scene.add(lights.group);
  function post(id:Post,x:number,z:number,angle:number) {
    const y=world.physics.floor(x,z,2.3),position=new T.Vector3(x,y,z),fan=new Fan();
    fan.place(x,y,z,angle);
    const a=new T.Vector3(x,y+BEAM,z),b=a.clone();
    for(let i=fan.first;i<fan.first+WINDOW;i++){
      b.set(x+Math.sin(i*STEP)*RANGE,a.y,z+Math.cos(i*STEP)*RANGE);
      fan.set(i&255,world.physics.reach(a,b),0);
    }
    const torch=world.torch();torch.shadow=false;torch.power=.28;torch.range=RANGE;torch.angle=.44;
    torch.direction.set(Math.sin(angle),-.19,Math.cos(angle));
    let who:Figure|undefined,lit=false;
    const update=(on:boolean)=>{
      const close=on&&camera.position.distanceToSquared(position)<55*55;
      if(!close) {
        if(who) crowd!.remove(who);
        who=undefined;lit=torch.on=false;return;
      }
      if(!who && crowd) {
        who=crowd.add(id==='bridge'?{...looks.巡夜员,seed:531}:looks.巡夜员);
        who.position.copy(position);who.angle=angle;who.action='patrol';
        who.torch={position:a.clone(),direction:new T.Vector3()};
      }
      torch.on=true;torch.position.copy(who?.torch?.position??a);
      lights.add(fan,1,0);
      const walker=game.controller,q=walker.feet??ctx.walker.feet;
      const hit=walker.mode!=='swim'&&walker.mode!=='fly'&&Math.abs(q.y-y)<1.3&&fan.holds(q.x,q.y,q.z);
      const entering=hit&&!lit;lit=hit;return entering;
    };
    return {id,position,fan,torch,update};
  }
  const posts=[post('bridge',-499.7,145.22,2.15),post('office',305.98,-33.14,.216)];
  let active=false;
  return {posts,update(on:boolean,callback?:(id:Post)=>void) {
    if(!active&&!on)return;
    active=on;lights.begin();
    for(const g of posts) if(g.update(on))callback?.(g.id);
    lights.end();
  }};
}
