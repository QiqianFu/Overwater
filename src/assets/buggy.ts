import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [1.3, 3.6], height: 2, overwater: false };
// Footwell y = 0.32, rear step y = 0.30, cushion tops y = 0.76.

const white = 0xf5f4ec, ivory = 0xe9d9b9, top = 0xeee3c9, vinyl = 0xc7b493;
const trim = 0x21272a, tyre = 0x242526, chrome = 0xb9c2bf;

/** Wheelbase: rear and front axle. */
export const axles = [-0.99, 1.31];
export const wheelRadius = 0.23;
/** Middle of the steering wheel; it turns about its own z axis after a tilt of `tilt` about x. */
export const steeringHub = { at: [-0.272, 1.058, 0.843] as V3, tilt: 0.85 };
/** A part that can move, or that is drawn in another way when one sits behind it: its corners in the geometry of `build`, and the point about which it turns. */
export interface MovingPart { name: 'wheel' | 'steering' | 'screen'; start: number; count: number; pivot: V3 }

/** Where the moving parts lie in `build(detail)`. Detail 0 has none. */
export function movingParts(detail: 1 | 2): MovingPart[] { const out: MovingPart[] = []; assemble(detail, out); return out; }

export const build = (detail: Detail): THREE.BufferGeometry => assemble(detail, []);

function assemble(detail: Detail, moving: MovingPart[]): THREE.BufferGeometry {
  const k = new Kit(), near = detail === 2, random = rng(641);

  if (!detail) {
    // Combined seat plinths and nose in profile. Wheel pairs share an axle silhouette.
    const profile = [[-1.8,0.23], [1.8,0.23], [1.72,0.73], [1.05,0.93],
      [0.19,1.11], [0.1,0.64], [-0.74,1.13], [-1.28,0.72], [-1.39,0.31]];
    const side = (x: number): V3[] => profile.map(([z,y]) => [x,y,z]);
    const a = side(-0.575), b = side(0.575);
    for (const tri of THREE.ShapeUtils.triangulateShape(profile.map(([z,y]) => new THREE.Vector2(z,y)), [])) {
      k.face(tri.map(i => a[i]), 'paint', white);
      k.face(tri.reverse().map(i => b[i]), 'paint', white);
    }
    for (let j = 0; j < a.length; j++) {
      const t = (j+1)%a.length;
      k.face([a[j],b[j],b[t],a[t]], 'paint', j >= 3 && j <= 6 ? ivory : white);
    }
    for (const z of axles) k.box([1.27, 0.46, 0.43], [0, 0.23, z], 'metal', tyre);
    for (const x of [-0.55, 0.55]) for (const z of [-1.19, 1.25]) {
      const base: V3[] = [[x-0.04,0.68,z+0.03], [x+0.04,0.68,z+0.03], [x,0.68,z-0.05]];
      const end: V3[] = base.map(([u,,v]) => [u,1.91,v-0.175]);
      k.face(base.slice().reverse(), 'metal', trim).face(end, 'metal', trim);
      for (let j = 0; j < 3; j++) {
        const t = (j+1)%3;
        k.face([base[j],base[t],end[t],end[j]], 'metal', trim);
      }
    }
    k.box([1.3, 0.1, 3.03], [0, 1.95, -0.1], 'paint', top);
    return k.merge();
  }

  // Bevelled rectangular sections, also used for the sloping bonnet and seat bolsters.
  type Section = [y: number, width: number, depth: number, z: number];
  function shell(sections: Section[], radius: number, color: number, fabric = false, x = 0) {
    const rings = sections.map(([y,w,d,z]): V3[] => {
      const a = x-w/2, b = x+w/2, f = z+d/2, l = z-d/2, r = radius;
      if (!near) return [[a,y,f], [b,y,f], [b,y,l], [a,y,l]];
      return [[a+r,y,f], [b-r,y,f], [b,y,f-r], [b,y,l+r],
        [b-r,y,l], [a+r,y,l], [a,y,l+r], [a,y,f-r]];
    });
    const mat = fabric ? 'fabric' : 'paint';
    k.face(rings[0].slice().reverse(), mat, color);
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i-1], b = rings[i];
      for (let j = 0; j < a.length; j++) {
        const t = (j+1)%a.length;
        k.face([a[j], a[t], b[t], b[j]], mat, color);
      }
    }
    k.face(rings[rings.length-1], mat, color);
  }
  const roof: Section[] = [[1.895,1.295,3.03,-0.1], [1.965,1.3,3.03,-0.1]];
  roof.push([2,1.19,2.92,-0.1]);
  shell(roof, 0.135, top);
  k.box([0.78, 0.145, 2.95], [0, 0.2225, 0.063], 'metal', trim);
  k.box([1.169, 0.083, 1.87], [0, 0.2785, 0.185], 'paint', white);
  k.box([1.16, 0.096, 0.64], [0, 0.252, -1.48], 'metal', trim);
  k.box([1.15, 0.115, 0.2], [0, 0.359, 1.7], 'metal', trim);
  shell([[0.29,0.81,0.69,1.371], [0.495,1.168,0.702,1.386],
    [0.7,1.155,0.644,1.397], [0.93,1.099,0.306,1.22]], 0.105, white);
  shell([[0.281,0.826,1.052,-0.769], [0.5,1.16,1.103,-0.774],
    [0.654,1.152,1.079,-0.777]], 0.075, white);
  shell([[0.312,1.06,0.392,0.464], [0.647,1.113,0.439,0.464]], 0.051, white);

  for (const s of [-1, 1]) {
    const x = 0.546*s;
    k.beam([x,0.846,1.295], [x,1.912,1.061], 0.043,0.046, 'metal', trim);
    k.beam([x,0.586,-1.18], [x,1.914,-1.36], 0.044,0.048, 'metal', trim);
    k.box([0.047,1.61,0.048], [x,1.111,0.2], 'metal', trim);
    for (const z of axles) {
      const start = k.corners;
      const wheel = (r: number, depth: number, offset: number, color: number, sides: number) =>
        k.add(new THREE.CylinderGeometry(r,r,depth,sides).rotateZ(Math.PI/2)
          .translate(s*offset,0.23,z), 'metal', color);
      if (near) {
        // Rounded shoulders on the tyres, dish and lugs on the outer wheel face.
        const tire = new THREE.CylinderGeometry(0.23,0.23,0.188,20,4);
        const pos = tire.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const t = Math.abs(pos.getY(i))/0.094;
          const scale = 1 - 0.13*t**5;
          pos.setXYZ(i, pos.getX(i)*scale, pos.getY(i), pos.getZ(i)*scale);
        }
        tire.computeVertexNormals();
        k.add(tire.rotateZ(Math.PI/2).translate(0.533*s,0.23,z), 'metal', tyre);
        wheel(0.146,0.018,0.627,0x37393a,16);
        wheel(0.125,0.016,0.631,chrome,16);
        wheel(0.072,0.011,0.64,trim,12);
        wheel(0.046,0.009,0.645,chrome,10);
        for (let i = 0; i < 5; i++) {
          const a = 2*Math.PI*i/5;
          k.add(new THREE.CylinderGeometry(0.014,0.014,0.01,5).rotateZ(Math.PI/2)
            .translate(s*0.64,0.23+0.093*Math.cos(a),z+0.093*Math.sin(a)), 'metal', trim);
        }
      } else {
        wheel(0.23,0.196,0.535,tyre,8);
        wheel(0.126,0.022,0.633,chrome,6);
      }
      moving.push({ name: 'wheel', start, count: k.corners - start, pivot: [0.535*s, wheelRadius, z] });
    }
    k.box([0.269,0.091,0.043], [s*0.37,0.617,1.72], 'metal', chrome);
    k.box([0.183,0.076,0.029], [s*0.407,0.576,-1.322], 'paint', 0xab3529);
    k.box([0.035,0.62,0.036], [x,0.58,-1.752], 'metal', trim);
    k.beam([x,0.885,-1.752], [x,0.89,-1.21], 0.036,0.034, 'metal', trim);
    if (!near) continue;
    k.box([0.215,0.065,0.025], [s*0.357,0.617,1.742], 'paint', 0xfff0cc);
    k.box([0.044,0.066,0.028], [s*0.49,0.617,1.739], 'paint', 0xea9a32);
    k.box([0.093,0.054,1.57], [s*0.574,0.237,0.106], 'metal', trim);
    k.beam([x,1.36,1.184], [0.605*s,1.397,1.133], 0.022,0.022, 'metal', trim);
    k.box([0.09,0.145,0.045], [s*0.603,1.431,1.104], 'metal', trim);
    k.box([0.077,0.124,0.012], [s*0.603,1.431,1.079], 'glass', 0x28515b);
  }
  for (const [z,dir] of [[0.47,1], [-0.435,1], [-1.077,-1]]) {
    const back = z-dir*0.221;
    if (!near) {
      k.box([1.093,0.123,0.458], [0,0.698,z], 'fabric', ivory);
      k.box([1.061,0.43,0.105], [0,0.958,back], 'fabric', ivory);
      continue;
    }
    k.box([1.09,0.041,0.434], [0,0.655,z], 'fabric', vinyl);
    for (const s of [-1, 1]) {
      const x = 0.273*s;
      const color = random() < 0.5 ? ivory : 0xedddc1;
      shell([[0.668,0.532,0.447,z], [0.733,0.536,0.451,z],
        [0.76,0.49,0.419,z]], 0.046, color, true, x);
      shell([[0.747,0.506,0.097,back], [1.12,0.522,0.112,back-0.031*dir],
        [1.164,0.461,0.089,back-0.034*dir]], 0.026, color, true, x);
      k.beam([s*0.477,0.631,back], [s*0.477,1.064,back-0.049*dir], 0.028,0.03, 'metal', trim);
      k.box([0.103,0.041,0.053], [s*0.533,0.664,z+0.101*dir], 'metal', trim);
      k.beam([s*0.565,0.671,z+0.101*dir], [s*0.565,0.909,z+0.101*dir], 0.026,0.025, 'metal', trim);
      k.box([0.054,0.042,0.362], [s*0.56,0.91,z-0.048*dir], 'metal', trim);
    }
  }

  k.box([1.12,0.036,0.04], [0,0.875,-1.755], 'metal', trim);

  // Dashboard, steering column and tilted wheel. The cart is open above the half screen.
  k.box([1.021,0.18,0.14], [0,0.821,1.056], 'metal', trim);
  k.beam([-0.272,0.802,1.062], [-0.272,1.058,0.843], 0.047,0.047, 'metal', trim);
  function steering(part: THREE.BufferGeometry) {
    k.add(part.rotateX(steeringHub.tilt).translate(...steeringHub.at), 'metal', trim);
  }
  const screen = k.corners;
  k.add(new THREE.BoxGeometry(1.067,0.426,0.019).rotateX(-0.216)
    .translate(0,1.112,1.237), 'glass', 0x244d54);
  moving.push({ name: 'screen', start: screen, count: k.corners - screen, pivot: [0,1.112,1.237] });
  const hub = k.corners;
  steering(new THREE.TorusGeometry(0.163,0.016,near ? 7 : 3,near ? 30 : 8));
  steering(new THREE.CylinderGeometry(0.045,0.044,0.053,near ? 10 : 5).rotateX(Math.PI/2));
  if (!near) steering(new THREE.BoxGeometry(0.315,0.026,0.021));
  if (near) {
    for (let i = 0; i < 3; i++) {
      steering(new THREE.BoxGeometry(0.026,0.134,0.019).translate(0,0.099,0).rotateZ(i*2*Math.PI/3));
    }
  }
  moving.push({ name: 'steering', start: hub, count: k.corners - hub, pivot: steeringHub.at });
  if (near) {
    k.box([1.12,0.029,0.032], [0,1.319,1.191], 'metal', trim);
    for (const z of [-1.36, 0.2, 1.061]) k.box([1.189,0.046,0.062], [0,1.88,z], 'metal', trim);
    for (const z of [-1.54,-1.644,-1.748]) k.box([1.015,0.013,0.043], [0,0.304,z], 'metal', 0x484846);
    for (const z of [-0.019,0.874]) k.box([1.093,0.014,0.349], [0,0.324,z], 'fabric', 0x3d4241);
    for (const x of [-0.329, -0.185]) {
      k.beam([x,0.326,0.967],[x,0.423,1.031],0.074,0.028,'metal',trim);
    }
    for (const z of axles) {
      k.add(new THREE.CylinderGeometry(0.061,0.061,1.018,8).rotateZ(Math.PI/2)
        .translate(0,0.23,z), 'metal', trim);
    }
  }
  return k.merge();
}
