import * as T from 'three/webgpu';
import type { Game } from '../game';
import type { People } from '../people/system';
import type { Figure } from '../people/types';
import { Props, hut } from './props';
import { empty } from './empty';
import { suite } from './suite';
import { duty } from './office';
import { watchmen, type Post } from './watch';
import { looks } from './cast';

export { looks };
export type Places=ReturnType<typeof create>;
const systems=new WeakMap<Game,Places>();
export function places(game:Game) { return systems.get(game); }

export function create(game:Game) {
  const {ctx}=game,{world,camera,renderer}=ctx,p=new Props(ctx);
  const crowd=(game.systems.find(s=>'crowd' in s) as People|undefined)?.crowd;
  const villa=empty(p),deck=suite(p),office=duty(p),wall=hut(p),guards=watchmen(game,crowd);
  let watching=false, sitting=false, owner:Figure|undefined;
  const radius=world.tier.lod<1?19:31;
  const plots=[villa.root,deck.root,office.root,wall.root];
  for(const root of plots) {
    root.updateMatrixWorld(true);
    const update=root.updateMatrixWorld.bind(root);
    root.updateMatrixWorld=force=>{if(root.visible)update(force)};
  }
  // Upload even the hidden letters, cloth and light in the loading frame.
  const restore:(()=>void)[]=[];
  const beam=world.torches.list.find(t=>t===guards.posts[0].torch);
  const warm:T.Object3D[]=beam?[...plots,beam.cone,beam.lens]:plots;
  for(const root of warm) root.traverse(m=>{
    const {visible,frustumCulled}=m;
    restore.push(()=>{m.visible=visible;m.frustumCulled=frustumCulled});
    m.visible=true;m.frustumCulled=false;
  });
  try { renderer.render(ctx.scene,camera); } finally { for(const f of restore)f(); }

  const eye=camera.position;
  const close=(g:T.Group,r=radius)=>eye.distanceToSquared(g.position)<r*r;
  const api={
    villa,deck,office,wall,posts:guards.posts,paper:p.paper,
    tube:villa.tube,tray:deck.tray,curtain:villa.curtain,pull:villa.pull,
    watch(on:boolean,callback?: (post:Post)=>void){watching=on;if(callback)api.onLit=callback},
    onLit:undefined as ((post:Post)=>void)|undefined,
    owner(on:boolean){sitting=on},
    get figure(){return owner},
    lamp:deck.light.set,lampPosition:deck.light.light.position,
    update(dt:number) {
      const raid=!!game.raid?.active;
      wall.root.visible=close(wall.root);
      villa.root.visible=close(villa.root);
      if(villa.root.visible) villa.update(dt);
      office.root.visible=close(office.root,Math.max(35,world.tier.lod*42));
      if(office.root.visible||office.angle!==Number(office.opened)||raid&&office.opened) office.update(dt,raid);
      deck.near.visible=close(deck.root);
      deck.root.visible=deck.near.visible||deck.light.on&&close(deck.root,90);
      deck.porchLight.on=deck.near.visible&&world.time.lamps>0;
      deck.porchLight.power=.13*(world.time.night??0);
      deck.light.update(!raid&&deck.root.visible);
      if(!raid && sitting && deck.near.visible && crowd) {
        if(!owner){
          owner=crowd.add(looks.梁柏年);owner.action='sit';
          deck.owner.getWorldPosition(owner.position);owner.angle=deck.root.rotation.y+deck.owner.parent!.rotation.y;
        }
      } else if(owner) {crowd!.remove(owner);owner=undefined}
      guards.update(!raid&&watching,api.onLit);
    }
  };
  systems.set(game,api);
  return api;
}
