import { rng } from '../../spike/geometry';
import type { Detail, V3 } from '../kit';
import { Villa, ebony, espresso, chrome, brass, glow } from './beach_kit';

const cream = 0xeee3ce;
const panes = [-1.86,-1.02,-.18,.66];

export function glass() {
  const k = new Villa();
  for (let i=0;i<3;i++) k.box([.784,2.304,.012],[(panes[i]+panes[i+1])/2,1.55,4.802],'glass',0xb7dbda);
  k.box([1.704,1.414,.01],[-1.24,2.008,-2.16],'glass',0xbad6d4);
  return k.merge();
}

export function shell(k: Villa, detail: Detail) {
  const near = detail===2;
  // Finished clear width 4.30. The entrance has its own recessed stone step.
  k.box([4.6,.32,5.56],[0,.16,-5.22],'stone',0xaba193);
  for(const [a,b,right] of [[-2.44,-.83,2.3],[-.83,.52,2.04],[.52,4.74,2.3]]) {
    k.box([right+2.3,.32,b-a],[(right-2.3)/2,.16,(a+b)/2],'stone',0x978372);
  }
  k.box([.33,.175,1.35],[2.205,.0875,-.155],'stone',0xc6b5a0);
  k.box([.15,2.72,9.59],[-2.225,1.68,.105],'plaster',cream);
  for (const [a,b] of [[-4.69,-.83],[.52,4.9]])
    k.box([.15,2.72,b-a],[2.225,1.68,(a+b)/2],'plaster',cream);
  for (const [a,b] of [[-.83,-.74],[.43,.52]])
    k.box([.45,2.72,b-a],[2.075,1.68,(a+b)/2],'plaster',cream);
  k.box([.45,.31,1.17],[2.075,2.885,-.155],'plaster',cream);
  for(const z of [-.715,.405]) k.box([.15,2.38,.05],[1.925,1.54,z],'wood',espresso);
  k.box([.15,.05,1.07],[1.925,2.705,-.155],'wood',espresso);
  // Front glazing with a hinged leaf on the entrance side.
  for (const [a,b] of [[-2.15,-1.888],[1.782,2.15]])
    k.box([b-a,2.72,.1915],[(a+b)/2,1.68,4.83575],'plaster',cream);
  k.box([3.67,.234,.16],[-.053,2.923,4.82],'plaster',cream);
  for(const x of [...panes,1.754]) k.box([.056,2.456,.09],[x,1.578,4.802],'metal',ebony);
  for(const y of [.374,2.73]) for(const x of [-1.44,-.6,.24]) k.box([.784,.048,.082],[x,y,4.802],'metal',ebony);
  for(const x of [-1.44,-.6,.24]) k.box([.784,.052,.086],[x,2.78,4.802],'metal',ebony);
  k.box([1.038,.052,.086],[1.207,2.78,4.802],'metal',ebony);
  // Wet-room partition and glazed light over the half wall.
  k.box([1.83,.924,.18],[-1.235,.782,-2.19],'tile',0xbeb8af);
  k.box([1.342,2.72,.18],[1.479,1.68,-2.19],'tile',0xaca9a4);
  k.box([2.958,.272,.18],[-.671,2.904,-2.19],'plaster',cream);
  for(const x of [-2.121,-.354]) k.box([.058,1.524,.117],[x,2.006,-2.17],'wood',ebony);
  for(const y of [1.2725,2.7415]) k.box([1.709,.053,.117],[-1.2375,y,-2.17],'wood',ebony);
  k.box([.048,2.418,.19],[.784,1.559,-2.19],'wood',ebony);
  k.box([1.085,.076,.168],[.2175,2.73,-2.19],'wood',ebony);
  k.box([.048,.894,.008],[-.344,.797,-2.096],'wood',ebony);
  // Flush threshold between the parquet and stone. The hinge leaves
  // extend the bath jamb just past the outer face of the shower tiles.
  k.box([1.08,.03,.18],[.22,.335,-2.19],'tile',0x96918c);
  for(const y of [.49,1.515,2.53])
    k.box([.043,.096,.025],[.7795,y,-2.2975],'metal',brass);
  const slab = (a:number,b:number,c:number,d:number,color:number) =>
    k.box([b-a,.03,d-c],[(a+b)/2,.335,(c+d)/2],'wood',color);
  if (!near) {
    slab(-2.15,2.15,-2.1,4.74,0x935433);
  } else {
    // Strip parquet. Cut the last board in each run at the entrance recess.
    // The mix varies in hue as well as value, from heartwood to amber sapwood.
    const boards=rng(527), timbers=[0x83472b,0x93512e,0x995f39,0x995732,0xa2653e,0x885034,0x7f482a,0xa25b32];
    const pitch=6.84/66;
    for(let i=0;i<66;i++) {
      const a=-2.1+i*pitch, b=a+pitch;
      const right=a<.52 && b>-.83 ? 1.85 : 2.15;
      if(a<-.83 && b>-.83) slab(1.85,2.15,a,-.83,0x945431);
      if(a<.52 && b>.52) slab(1.85,2.15,.52,b,0x875330);
      let left=-2.15;
      while(left<right) {
        let end=left+(left===-2.15 ? .29+boards()*.93 : .86+boards()*.76);
        if(end>right-.31) end=right;
        const tone=timbers[Math.floor(boards()*timbers.length)]+Math.round(boards()*12-6)*0x010101;
        slab(left+.0006,end-.0006,a+.0008,b-.0008,tone);
        left=end;
      }
    }
    slab(1.85,2.04,-.74,.43,0x80452a);
    for (const s of [-1,1]) {
      for(const [a,b] of (s<0 ? [[-2.1,4.74]] : [[-2.1,-.83],[.52,4.74]]))
        k.box([.022,.091,b-a],[s*2.139,.3955,(a+b)/2],'wood',0x672e1d);
    }
    for (const z of [.64,4.21]) {
      k.box([.013,.138,.089],[2.1435,1.59,z],'metal',chrome);
      for(const y of [1.56,1.62]) k.box([.008,.049,.068],[2.133,y,z],'paint',0x575555);
    }
  }
  // Timber underside outside the vault.
  const soffit = (x:number,w:number,a:number,b:number) =>
    k.face([[x,3.04,a],[x+w,3.04,a],[x+w,3.04,b],[x,3.04,b]],'wood',0xb17954);
  for(const x of [-2.56,2.3]) soffit(x,.26,-4.69,4.9);
  soffit(-2.56,5.12,4.9,7.92);
  soffit(-2.56,5.12,-5.24,-4.69);
  k.box([4.3,.025,2.41],[0,2.9825,-3.485],'plaster',cream);
  ceiling(k,near);
  if(!near) return;

  for(let i=0;i<44;i++) {
    const y=1.31+.035*i;
    k.beam([-1.236,y-.007,-2.287],[-1.236,y+.007,-2.244],1.754,.005,'wood',k.stain(0x704328));
  }
  for(let i=0;i<5;i++) k.box([.018,1.564,.006],[-2.04+i*.402,2.058,-2.288],'fabric',0x432d24);
  k.box([1.78,.035,.09],[-1.236,2.8575,-2.27],'wood',espresso);
  // Light switch on the narrow return between wardrobe and bath jamb.
  k.box([.068,.103,.008],[.854,1.503,-2.096],'metal',chrome);
  k.box([.049,.062,.005],[.854,1.503,-2.0895],'paint',0x5c5b5e);
}

function ceiling(k: Villa, near: boolean) {
  // Rings run clockwise seen from inside. The inner skin faces down.
  const ring = (t:number): V3[] => {
    const x=2.15-.77*t, a=-2.1+.77*t, b=4.74-.77*t, y=3.04+.74*t;
    return [[-x,y,b],[x,y,b],[x,y,a],[-x,y,a]];
  };
  const outer=ring(0), inner=ring(1);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    k.face([outer[j],outer[i],inner[i],inner[j]],'weave',k.stain(0xc4bcbb));
    const end=(p:V3):V3=>[i%2?p[0]:p[0]*.973,p[1],p[2]];
    k.beam(end(outer[i]),end(outer[j]),.116,i%2?.128:.124,'wood',espresso);
    if(!near) continue;
    k.beam(outer[i],inner[i],.037,.042,'wood',ebony);
    k.beam(inner[i],inner[j],.028,i%2?.034:.032,'wood',ebony);
    const [x,,z]=outer[i];
    k.box([.129,.174,.129],[x*.962,2.926,z+(i<2?-.084:.084)],'paint',ebony);
    k.beam([x*.967,3.071,z+(i<2?-.071:.071)],
      [outer[j][0]*.967,3.071,outer[j][2]+(j<2?-.071:.071)],.028,i%2?.017:.016,'lamp',glow);
    const count=i%2?7:4;
    for(let m=1;m<count;m++) {
      const mix=(r:V3[]):V3 => r[i].map((v,l)=>v+(r[j][l]-v)*m/count) as V3;
      const p=mix(inner);
      k.beam(mix(outer),p,.023,.025,'wood',espresso);
      if(i<2) k.beam(p,i ? [-p[0],p[1],p[2]] : [p[0],p[1],2.64-p[2]],.021,i?.022:.02,'wood',espresso);
    }
  }
  if(!near) {
    k.face(inner.reverse(),'weave',0xcdc6c0);
    return;
  }
  // Each mat ends under the battens, with small differences in straw tone.
  const panel=(i:number,j:number):V3=>[-1.38+2.76*i/4,3.78,-1.33+5.3*j/7];
  for(let i=0;i<4;i++) for(let j=0;j<7;j++)
    k.face([panel(i,j),panel(i+1,j),panel(i+1,j+1),panel(i,j+1)],'weave',k.stain(0xcdc6c0,5));
  for(const s of [-1,1]) for(const z of [-.98,3.58]) {
    k.round([.132,.035,.155],[s*1.75,3.40,z],'metal',chrome,.006,0,-s*.766);
    k.round([.085,.021,.106],[s*1.731,3.38,z],'lamp',glow,.005,0,-s*.766);
  }
  k.cylinder(.063,.081,.044,[.38,3.736,-.55],'paint',0xe5dfd0,16);
  k.cylinder(.043,.054,.024,[.38,3.712,-.55],'paint',0xbeb9ae);
  // Five paddle fan, canopy, downrod and brass motor bell.
  k.cylinder(.081,.108,.084,[0,3.696,1.32],'metal',ebony,16);
  k.cylinder(.019,.019,.49,[0,3.206,1.32],'metal',espresso);
  k.turn([0,3.066,1.32],[[0,0],[.073,.004],[.103,.025],[.126,.071],[.126,.131],[.091,.16],[0,.16]],'metal',brass,24);
  k.cylinder(.138,.138,.034,[0,3.147,1.32],'metal',ebony,24);
  for(let i=0;i<5;i++) {
    const a=i*2*Math.PI/5+.21;
    const p=(r:number,y:number): V3 => [Math.cos(a)*r,y,1.32-Math.sin(a)*r];
    k.box([.13,.012,.065],p(.191,3.165),'metal',brass,a);
    k.round([.534,.022,.107],p(.523,3.165),'wood',0x30262a,.01,.12,0,a);
    for(const r of [.273,.304]) k.cylinder(.006,.006,.004,p(r,3.15),'metal',brass);
  }
}
