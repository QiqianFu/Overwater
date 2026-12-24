import * as T from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit, type Mat, type V3 } from '../kit';
import { rng } from '../../spike/geometry';

export const espresso = 0x332728, ebony = 0x241f23, teak = 0x905032, ivory = 0xf7f2e7;
export const chrome = 0xb9bbba, brass = 0xc38c49, glow = 0xffdfa4, red = 0xb10e2c;
export const half = Math.PI / 2;

export class Villa extends Kit {
  random = rng(130);
  stain(c: number, d = 8) { return c + Math.round((this.random() * 2 - 1) * d) * 0x010101; }

  round(size: V3, at: V3, mat: Mat, color: number, r = .012, rx = 0, rz = 0, ry = 0) {
    const g = new RoundedBoxGeometry(...size, 1, Math.min(r, Math.min(...size) * .47));
    this.add(g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(...at), mat, color);
  }

  oval(size: V3, at: V3, mat: Mat, color: number, n = 12, rx = 0, rz = 0) {
    this.add(new T.SphereGeometry(.5, n, Math.max(4, n / 2)).scale(...size)
      .rotateX(rx).rotateZ(rz).translate(...at), mat, color);
  }

  // Radius / elevation pairs, running up the outside and back down the inside.
  turn(at: V3, profile: number[][], mat: Mat, color: number, n = 16, sx = 1, sz = 1) {
    const g = new T.LatheGeometry(profile.map(([r,h]) => new T.Vector2(r,h)), n);
    // Average unit profile tangents so the normal at a thin lip doesn't
    // lean towards the much longer, near-vertical face beside it.
    const tangents = profile.slice(1).map(([r,y],i) =>
      new T.Vector2(y-profile[i][1],profile[i][0]-r).normalize());
    profile.forEach(([r],i)=>{
      const normal = new T.Vector2();
      if (i) normal.add(tangents[i-1]);
      if(i<tangents.length) normal.add(tangents[i]);
      if (!r) normal.x=0;
      normal.normalize();
      for(let j=0;j<=n;j++) {
        const a=2*Math.PI*j/n;
        g.attributes.normal.setXYZ(j*profile.length+i,Math.sin(a)*normal.x,normal.y,Math.cos(a)*normal.x);
      }
    });
    // Remove the collapsed triangle in each quad at the axis.
    const ids = g.index!.array, p = g.attributes.position, out: number[] = [];
    for (let i = 0; i < ids.length; i += 3) {
      const a = ids[i], b = ids[i+1], c = ids[i+2];
      if ([a,b,c].filter(j => p.getX(j) === 0 && p.getZ(j) === 0).length < 2) out.push(a,b,c);
    }
    this.add(g.setIndex(out).scale(sx,1,sz).translate(...at), mat, color);
  }

  pipe(points: V3[], r: number, color = chrome, mat: Mat = 'metal', segments = 12, sides = 8) {
    const path = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    this.add(new T.TubeGeometry(path, segments, r, sides), mat, color);
  }

  rod(a: V3, b: V3, r: number, color = chrome, mat: Mat = 'metal', n = 10) {
    const p = new T.Vector3(...a), q = new T.Vector3(...b);
    const g = new T.CylinderGeometry(r,r,p.distanceTo(q),n);
    const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0), q.clone().sub(p).normalize());
    this.add(g.applyQuaternion(turn).translate(...p.lerp(q,.5).toArray()), mat, color);
  }

  // Pillow with pinched seams, fuller centre and soft irregular edges.
  cushion(at: V3, h: number, w: number, d: number, color: number, tilt: number, roll: number) {
    const g = new T.SphereGeometry(1, 18, 10);
    const p = g.attributes.position;
    const pow = (v: number, n: number) => Math.abs(v) < 1e-7 ? 0 : Math.sign(v)*Math.pow(Math.abs(v), n);
    for (let i=0; i<p.count; i++) {
      const x = pow(p.getX(i), .71), y = pow(p.getY(i), .39), z = pow(p.getZ(i), .38);
      const folds = .03*Math.sin(17*z+4*y)*y*y + .016*Math.cos(y*13)*z*z;
      p.setXYZ(i, d*.5*(x*(1-.17*(z*z+y*y))+folds), h*.5*y*(1+.04*z*z+folds*.52), w*.5*z*(1+.035*y*y));
    }
    g.computeVertexNormals();
    g.rotateX(roll).rotateZ(tilt);
    g.computeBoundingBox();
    this.add(g.translate(at[0], at[1]-g.boundingBox!.min.y, at[2]), 'fabric', color);
  }
}
