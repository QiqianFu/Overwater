import * as T from 'three/webgpu';
import type { DoorSpec, V3 } from '../kit';
import { Villa, half, floor, ebony, ink, black, steel, clear, mist } from './water_kit';
import { t } from '../../world/language';

type Style = 'entry' | 'slider' | 'teak' | 'shower' | 'wc' | 'bar';

function leaf(id: string, name: string, style: Style, x: number, z: number, width: number, dir: number,
              turn: number, angle = 0, group?: string, offset: V3 = [0,0,0], pull = true): DoorSpec {
  const wet = style==='shower'||style==='wc', bar = style==='bar', slider = style==='slider';
  // A hinge axis has to clear the reveal even at 90 degrees.
  if(turn && !offset[0]) {
    const margin=wet?.014:bar?.019:.027;
    x+=dir*margin*Math.cos(angle);
    z-=dir*margin*Math.sin(angle);
    width-=margin;
  }
  const lo = bar ? .091 : .012, hi = bar ? .875 : wet ? 2.214 : 2.46;
  const h = hi-lo, y = (hi+lo)/2, w = width-.012, u = dir*width/2;
  const edge = wet ? .018 : bar ? .042 : .063, depth = wet ? .02 : bar ? .031 : .047;
  const color = wet ? steel : style==='teak' ? 0x754832 : ink;
  const glazed = wet || style==='teak';
  const local = (k:Villa) => k.merge(...offset);
  const door: DoorSpec = {
    id, name, group, at:[x,floor,z], angle,
    open:slider ? {slide:[1.235,0,0]} : {turn},
    build() {
      const k = new Villa();
      for (const sign of [-1,1]) {
        k.box([edge,h,depth],[u+sign*(w-edge)/2,y,0],wet?'metal':'wood',color);
        k.box([w-2*edge,edge,depth],[u,y+sign*(h-edge)/2,0],wet?'metal':'wood',color);
      }
      if (!glazed) {
        const solid = slider || style==='entry';
        if (solid) k.box([w-2*edge,h-2*edge,.009],[u,y,0],'wood',black);
        for (const s of solid ? [-1,1] : [0])
          k.slats(u,s*.014,w-2*edge,lo+edge,hi-edge,bar?14:slider?22:30,ebony,0,solid?.017:depth);
      }
      if(style==='teak') {
        k.add(new T.CylinderGeometry(.024,.024,.002,12).rotateX(half).translate(u,1.055,-.009),'paint',black);
      }
      // Keep the hinge barrels on the face that turns away from the jamb.
      const hingeFace=turn*dir<0?-1:1;
      if (!slider) for (const v of bar ? [.19,.79] : [.2,1.19,2.098])
        k.cylinder(.009,.009,.087,[dir*.012,v,hingeFace*depth/2], 'metal',steel,6);
      if (pull) {
        const handle = dir*(width-edge/2-.006);
        if (bar) {
          const t = .78;
          k.box([.014,.014,.04],[handle,t,.03],'metal',steel);
          k.cylinder(.019,.019,.034,[handle,t-.017,.058],'metal',steel,8);
        } else for (const s of [-1,1]) {
          if (slider) {
            k.box([.036,.144,.006],[dir*.038,1.04,s*.026],'metal',steel);
            k.box([.023,.124,.002],[dir*.038,1.04,s*.03],'metal',black);
          } else if (wet) {
            const a = handle-dir*.064;
            for (const v of [.9,1.28]) k.box([.018,.018,.06],[a,v,s*.033],'metal',steel);
            k.box([.021,.4,.023],[a,1.09,s*.07],'metal',steel);
          } else {
            k.add(new T.CylinderGeometry(.034,.034,.01,10).rotateX(half).translate(handle,1.05,s*.0285),'metal',steel);
            k.pipe([[handle,1.05,s*.0335],[handle,1.05,s*.075],[handle-dir*.024,1.05,s*.089],
              [handle-dir*.129,1.05,s*.09]],.012,steel,7,6);
            k.box([.005,.018,.017],[handle-dir*.13,1.05,s*.09],'metal',steel);
            k.box([.023,.027,.01],[handle,.979,s*.0285],'metal',steel);
          }
        }
      }
      return local(k);
    }
  };
  // the same places as the handles above
  if (pull) {
    const handle=dir*(width-edge/2-.006), at=(a:V3):V3=>[a[0]+offset[0],a[1]+offset[1],a[2]+offset[2]];
    if (bar) door.grips=[{how:'knob',at:at([handle,.78,.062]),out:[0,0,1],axis:[1,0,0],radius:.019}];
    else door.grips=[-1,1].map(s=>slider ? {how:'slot',at:at([dir*.038,1.04,s*.03]),out:[0,0,s],axis:[0,1,0],radius:.01}
      : wet ? {how:'bar',at:at([handle-dir*.064,1.09,s*.07]),out:[0,0,s],axis:[0,1,0],radius:.012}
      : {how:'lever',at:at([handle-dir*.076,1.05,s*.09]),out:[0,0,s],axis:[1,0,0],radius:.012});
  }
  if (glazed) door.glass = () => {
    const k = new Villa();
    k.box([w-2*edge,h-2*edge,wet?.012:.016],[u,y,0],'glass',style==='wc'?mist:clear);
    return local(k);
  };
  return door;
}

// The two sliding leaves hang from a rail in front of the wall: 48 mm of air behind them, 20 mm to the skirting, and shut they
// cover the jambs by 30 mm on either side.
export const doors: DoorSpec[] = [
  leaf('shower',t('淋浴间', 'shower'),'shower',-4.39,-3.12,.97,-1,-half),
  leaf('wc',t('卫生间', 'toilet door'),'wc',-3.995,-3.12,.97,1,-half),
];
for (const s of [-1,1]) {
  const side = s===1?'right':'left';
  doors.push(
    leaf('entry-'+side,t('309 入口', '309 entrance'),'entry',-.82*s,-4.76,.82,s,s*half,0,'entry'),
    leaf(s>0?'bedroom':'bathroom',s>0?t('卧室推门', 'bedroom sliding door'):t('浴室推门', 'bathroom sliding door'),'slider',1.072*s,-2.162,1.262,1,0,-half),
    leaf('bar-'+side,t('迷你吧', 'minibar'),'bar',4.849,.68-s*.61,.61,s,-s*half,-half,'bar')
  );
  for (const [id,l,r,z] of [['bed',1.1,5.3,2.08],['bath',-5.31,-1.15,1.22]] as const) {
    const group = id+'-fold', name = id==='bed'?t('卧室折叠门', 'bedroom folding doors'):t('浴室折叠门', 'bathroom folding doors');
    const jamb = s>0?l:r, w = (r-l)/4;
    // DoorSpec provides a single rotation. The second pivot is the perpendicular
    // bisector solution for a parallel stack with room for the lever between leaves.
    // Offset the running track in depth so the two thick stiles pass
    // each other while the pair starts moving.
    const track=.052, gap=.164, dx=s*(w+gap-track)/2, dz=(gap-track-w)/2;
    doors.push(
      leaf(group+'-'+side+'-1',name,'teak',jamb,z,w,s,-s*half,0,group,[0,0,0],false),
      leaf(group+'-'+side+'-2',name,'teak',jamb+dx,z+dz,w,s,-s*half,0,group,[s*w-dx,0,-dz-track])
    );
  }
}
