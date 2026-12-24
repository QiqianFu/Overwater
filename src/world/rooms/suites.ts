import * as T from 'three/webgpu';
import { Kit, MAT } from '../../assets/kit';
import type { Placed } from '../assets';
import { CHUNK, lod } from '../chunks';
import { keepSurface } from '../materials';
import type { CollisionWorld } from '../physics';
import { classOf, join, split } from './parts';
import type { DoorGroup, Room } from './index';

// Keep the pool, veranda, lamps and the outer faces of the original box.
// The two centre panes slide independently. Only the right key has a land door.
function cut(g: T.BufferGeometry) {
  let p = g.attributes.position;
  const within = (t: number, x: number, w: number, a: number, b: number, top = 4) => {
    for (let i=t*3;i<t*3+3;i++)
      if (Math.abs(p.getX(i)-x)>w || p.getZ(i)<a || p.getZ(i)>b || p.getY(i)>top) return false;
    return true;
  };
  const [outer,entry] = split(g,t => within(t,2.15,.566,-7.18,-7.029,2.631));
  p=outer.attributes.position;
  const [fixed,leaves] = split(outer,t => {
    const z = p.getZ(t*3);
    if (classOf(outer,t) === MAT.glass && Math.abs(z+1.616)<.001) return true;
    return classOf(outer,t)===MAT.metal && within(t,0,.12,-1.64,-1.48,1.57);
  });
  const [left,right] = split(leaves,t => leaves.attributes.position.getX(t*3+1)+leaves.attributes.position.getX(t*3+2)+leaves.attributes.position.getX(t*3)>0);
  // Replace the solid front and back of the box with the real openings.
  p=fixed.attributes.position;
  const [walls] = split(fixed,t => {
    const i=t*3,z=p.getZ(i);
    return (Math.abs(z+7.04)<.001 || Math.abs(z+1.8)<.001 || Math.abs(z+1.74)<.001) &&
      Math.abs(fixed.attributes.normal.getZ(i))>.99 && within(t,0,4.011,z-.001,z+.001);
  });
  const k = new Kit();
  for (const [a,b,h,y] of [[-4.01,1.647,3.05,1.531],[2.653,4.01,3.05,1.531],[1.647,2.653,.51,2.801]])
    k.face([[a,y-h/2,-7.04],[a,y+h/2,-7.04],[b,y+h/2,-7.04],[b,y-h/2,-7.04]],'plaster',0xeee3ce);
  const shell=join([walls,k.merge()]);
  [shell,left,right,entry].forEach(keepSurface);
  return {shell,left,right,entry};
}

export function suiteFront(group:T.Group, all:Room[], plots:Placed[], physics:CollisionWorld, material:T.Material, scale:number) {
  const {levels,meta}=plots[0].asset, {shell,left,right,entry}=cut(levels[0]);
  const cells=new Map<string,Placed[]>(), write=new Map<DoorGroup,(m:T.Matrix4)=>void>();
  const size=Math.hypot(...meta.footprint,meta.height), range={near:(40+size*1.2)*scale,far:(120+size*3)*scale};
  const solids=[shell];
  for (const p of plots) {
    const key=[Math.floor(p.item.x/CHUNK),Math.floor(p.item.z/CHUNK)].join();
    const cell=cells.get(key)??[]; cell.push(p); cells.set(key,cell);
    if (!p.item.scale) physics.add(shell,p.matrix);
    else { const closed=levels[0].clone(); solids.push(closed); physics.add(closed,p.matrix); }
  }
  // Preserve the instance order: the glow of curtains at night depends on it.
  for (const cell of cells.values()) {
    const center=new T.Vector3();
    for (const p of cell) center.add(new T.Vector3().setFromMatrixPosition(p.matrix));
    center.divideScalar(cell.length);
    const local=cell.map(p=>new T.Matrix4().makeTranslation(-center.x,-center.y,-center.z).multiply(p.matrix));
    const batch=(g:T.BufferGeometry)=>{
      const m=new T.InstancedMesh(g,material,cell.length);
      local.forEach((a,i)=>m.setMatrixAt(i,a));return m;
    };
    const small=!!cell[0].item.scale;
    const block=lod([small?levels[0]:shell,...levels.slice(1)].map(batch),center,range);
    group.add(block);
    if (small) continue;
    const near=new T.Group(), first=block.levels[0];
    near.add(first.object);first.object=near;block.add(near);
    for (const geom of [entry,right,left]) {
      const mesh=batch(geom);
      mesh.receiveShadow=true;mesh.userData.door=true;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.computeBoundingSphere();mesh.boundingSphere!.radius+=1.3;
      near.add(mesh);
      cell.forEach((p,i)=>{
        const side=geom===left?-1:1;
        const room=all.find(r=>r.placed.item.id==='bs_'+p.item.id.split('_')[side===1?1:2])!;
        const door=room.doors.find(g=>g.id===(geom===entry?'entrance':'deck'))!;
        const base=local[i].clone().scale(new T.Vector3(side,1,1)), pose=new T.Matrix4();
        const back=door.leaves[0].home.clone().invert().scale(new T.Vector3(side,1,1));
        write.set(door,m=>{
          mesh.setMatrixAt(i,pose.multiplyMatrices(base,m).multiply(back));
          mesh.instanceMatrix.needsUpdate=true;
        });
      });
    }
  }
  return {solids,write};
}
