import * as T from 'three/webgpu';
import { AT, Pose, frameOf, grip, type Side } from '../../hands/pose';
import { pinch } from '../../hands/shapes';
import { rake } from './models';

const V = T.Vector3, Q = T.Quaternion, X = new V(1,0,0);
const axis = new V(0,1,0).applyAxisAngle(X,rake), ahead = new V(0,0,-1).applyAxisAngle(X,rake);
const palm = (s: Side) => ahead.clone().multiplyScalar(.935).setX(-s*.355).normalize();
const radians = Math.PI/180;
const empty = new V();

// Poses in the frame of the object. The wrist follows its rigid motion even during recoil.
export function shooting(p: Pose, pull: number, safe: number) {
  grip(p,new V(0,-3,0),axis,ahead.clone().setX(.27).normalize(),19.6,0,new V(34,58,59));
  const v = p.v;
  // Thumb wraps behind the backstrap, above the base of the supporting thumb.
  v.set([34,33,31, 38,56,46, 37,71,69], AT.thumb);
  v[AT.shift] = 12;
  v[AT.spread] = radians*(2+safe*8);
  v[AT.curl] = radians*T.MathUtils.lerp(47+pull*4,18,safe);
  v[AT.curl+1] = radians*T.MathUtils.lerp(56+pull*6,11,safe);
  v[AT.curl+2] = radians*T.MathUtils.lerp(14,7,safe);
}
export function support(p: Pose) {
  grip(p,new V(-6,-24,-5.9),axis,ahead.clone().setX(-.28).normalize(),30,0,new V(42,31,102));
  p.v.set([37,5,44, 41,6,72, 45,15,106],AT.thumb);
  p.v[AT.curl+6] += .085;
  // The little finger curls under the heel instead of hanging in the air.
  p.v[AT.curl+9] += .28;
  p.v[AT.curl+10] += .34;
  p.v[AT.curl+11] += .22;
}
export function blade(p: Pose) {
  grip(p,new V(0,-2,1),new V(0,1,0),new V(-.43,0,-.903).normalize(),14.1,0,new V(26,56,61));
}
export function magazine(p: Pose, at: T.Vector3) {
  grip(p,at.clone().addScaledVector(axis,-43),axis,palm(-1),14.2,0,new V(14,55,55));
}
export function rack(p: Pose) {
  grip(p,new V(0,71,-50),new V(0,0,1),new V(1,0,0),15,0,new V(17,42,40));
  p.v.set([29,12,30, 31,32,40, 28,49,42],AT.thumb);
  // Pinch the flats without hooking the fingers under the frame.
  for (let i=0;i<4;i++) {
    p.v.set([1.48, .18, .3],AT.curl+i*3);
    p.v[AT.shift+i*3+2] = [1,-3,1,6][i];
  }
}
export function bound(p: Pose, u: number) {
  const s = p.side;
  p.frame(frameOf(s,new V(s*64,0,0),new V(s*.11,.13,-1),new V(-s*.4,.95,0))).shape(.15,.24+.07*u,null);
}
export function cutting(p: Pose) {
  const s = p.side;
  grip(p,new V(s*56,-175,0),new V(0,1,0),new V(-s*.65,0,-.76).normalize(),13);
}
export function picking(p: Pose) {
  pinch(p,empty,new V(0,1,0),new V(-p.side,0,0),6);
  p.v[AT.thumb+7] += 2.4;
}

const qa = new Q(), qb = new Q();
export function blend(p: Pose, b: Pose, t: number) {
  const a = p.v;
  p.turn(qa).slerp(b.turn(qb),t).toArray(a,AT.turn);
  for(let i=0;i<AT.size;i++) if (i<AT.turn || i>=AT.scale) a[i] += (b.v[i]-a[i])*t;
}
