import * as T from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit, type Mat, type V3 } from '../kit';
import { rng } from '../../spike/geometry';

export const floor = 1.7, ink = 0x19191e, ebony = 0x242126, black = 0x141419, silk = 0xfaf8f4,
  shell = 0xe9e4d8, teak = 0x69463e, cedar = 0x5a3c32, brass = 0xba8950, steel = 0xbdc5c8,
  clear = 0xc2e1e2, mist = 0x8db3bf, glow = 0xffde9f, pi = Math.PI, half = pi / 2;

export class Villa extends Kit {
  near: boolean;
  /** Metres by which boxes of a material stay behind their nominal faces, so that where two kinds of parts end in one plane one of them lies in front and nothing flickers. */
  trim: Partial<Record<Mat, number>> = {};
  override box(size: V3, at: V3, mat: Mat, color: number, ry = 0) {
    const t = 2 * (this.trim[mat] ?? 0);
    return super.box(t ? size.map(v => Math.max(v * .5, v - t)) as V3 : size, at, mat, color, ry);
  }
  private rand = rng(309);
  constructor(near = true) { super(); this.near = near; }
  tone(base: number, range = 6) {
    return base + Math.round((this.rand() * 2 - 1) * range) * 0x010101;
  }
  block(l: number, r: number, bottom: number, top: number, a: number, b: number, m: Mat, c: number) {
    this.box([r-l, top-bottom, b-a], [(l+r)/2, (bottom+top)/2, (a+b)/2], m, c);
  }
  soft(size: V3, at: V3, m: Mat, c: number, radius = .018, yaw = 0, pitch = 0, roll = 0, segments = 1) {
    this.add(new RoundedBoxGeometry(...size, segments, radius).rotateZ(roll).rotateX(pitch).rotateY(yaw).translate(...at), m, c);
  }
  // Cross section from the foot, up the outside, then back down the inside.
  turned(x: number, y: number, z: number, profile: number[][], mat: Mat, color: number, sides = 16, aspect = 1) {
    const g = new T.LatheGeometry(profile.map(([r,h]) => new T.Vector2(r,h)), sides);
    const idx = g.index!;
    const triangles = [];
    for (let i=0; i<idx.count; i+=3) {
      const [a,b,c] = [0,1,2].map(j=>idx.getX(i+j));
      if ([a,b,c].filter(v=>!profile[v%profile.length][0]).length < 2) triangles.push(a,b,c);
    }
    g.setIndex(triangles);
    // Sharp changes in the profile (the rolled lip of a jar, for example)
    // need a separate normal on each side of the crease.
    const pos=g.attributes.position, normal=g.attributes.normal;
    const flat=g.toNonIndexed();
    for(let j=0;j<triangles.length;j+=3) {
      const [a,b,c]=triangles.slice(j,j+3).map(i=>new T.Vector3().fromBufferAttribute(pos,i));
      const n=b.sub(a).cross(c.sub(a)).normalize();
      for(let d=0;d<3;d++) if(n.dot(new T.Vector3().fromBufferAttribute(normal,triangles[j+d]))<.32)
        flat.attributes.normal.setXYZ(j+d,n.x,n.y,n.z);
    }
    this.add(flat.scale(1,1,aspect).translate(x,y,z), mat, color);
  }
  // Split the normal at tight creases where averaging across a bend
  // would light the inside of a fold as if it faced outwards.
  folded(g:T.BufferGeometry,m:Mat,color:number) {
    const flat=g.index?g.toNonIndexed():g;
    const {position:p,normal:n}=flat.attributes;
    const at=(i:number)=>new T.Vector3().fromBufferAttribute(p,i);
    for(let i=0;i<p.count;i+=3) {
      const a=at(i), f=at(i+1).sub(a).cross(at(i+2).sub(a)).normalize();
      for(let j=i;j<i+3;j++) if(f.dot(new T.Vector3().fromBufferAttribute(n,j))<.22) n.setXYZ(j,f.x,f.y,f.z);
    }
    this.add(flat,m,color);
  }
  pipe(points: V3[], radius: number, color = steel, steps = 12, sides = 6, m: Mat = 'metal') {
    const path = new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    this.folded(new T.TubeGeometry(path,steps,radius,sides),m,color);
  }
  // A bank of tilted blades along local x. Stiles cover the end grain.
  slats(x: number, z: number, w: number, lo: number, hi: number, count: number, color: number, angle = 0, depth = .055) {
    if (!this.near) {
      this.box([w,hi-lo,depth],[x,(lo+hi)/2,z],'wood',color,angle);
      return;
    }
    const h = (hi-lo)/count;
    for (let j=0;j<count;j++) {
      const y = lo+(j+.5)*h, shade = this.tone(color,4);
      const section = [[-1,.14],[1,-.43],[1,-.14],[-1,.43]];
      const p = (u:number, i:number): V3 => {
        const [d,t] = section[i%4], a = d*depth/2;
        return [x+u*Math.cos(angle)+a*Math.sin(angle),y+t*h,z-u*Math.sin(angle)+a*Math.cos(angle)];
      };
      for (let i=0;i<4;i++) this.face([p(-w/2,i),p(w/2,i),p(w/2,i+1),p(-w/2,i+1)],'wood',shade);
    }
  }
}
