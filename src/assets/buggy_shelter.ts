import * as THREE from 'three/webgpu';
import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { rng } from '../spike/geometry';

export const meta: AssetMeta = { footprint: [8, 5], height: 4.04, overwater: false };
// Parking pad y = 0.08, sloping down to grade on +z. Clear height under headers 2.35 m.

const dark = 0x593529, wood = 0x7d4831, stone = 0xb4a691, iron = 0x3e403b;
const shingle = 0x88715b, ridge = 0x695443;

export function build(detail: Detail): THREE.BufferGeometry {
  const k = new Kit(), near = detail === 2, random = rng(4580);
  const timber = () => near ? [wood, 0x74432f, 0x804b35, 0x76412b][Math.floor(random()*4)] : wood;

  if (!detail) {
    k.box([7.7, 0.08, 4.64], [0, 0.04, 0], 'stone', stone);
    k.hipRoof(8, 5, 1.1, 3, [0, 2.92, 0], 'wood', shingle, 0.27);
    for (const x of [-3.58, 0, 3.58]) for (const z of [-2.05, 2.05]) {
      k.box([0.195, 2.61, 0.195], [x, 1.38, z], 'wood', wood);
    }
    k.box([7.34, 0.36, 0.11], [0, 0.8, -2.05], 'wood', wood);
    return k.merge();
  }

  // Continuous slab and integral ramp. The pad doesn't meet the grass at a vertical lip.
  const pad = (x: number): V3[] => [[x,0,-2.32], [x,0,2.42], [x,0.08,2.04], [x,0.08,-2.32]];
  const left = pad(-3.85), right = pad(3.85);
  k.face(left, 'stone', stone).face(right.slice().reverse(), 'stone', stone);
  for (let i = 0; i < 4; i++) {
    const j = (i+1)%4;
    k.face([left[i],right[i],right[j],left[j]], 'stone', stone);
  }

  // Two clear openings, each serving a pair of carts. Stops are set for backing in.
  for (const x of [-2.64, -0.94, 0.94, 2.64]) {
    k.box([1.32, 0.114, 0.147], [x, 0.133, -1.27], 'stone', 0x938674);
    if (near) for (const side of [-1, 1]) {
      k.box([0.182, 0.015, 0.122], [x+0.443*side, 0.19, -1.27], 'paint', 0xe4d9b8);
    }
  }
  for (const s of [-1, 1]) {
    const z = 2.05*s;
    k.box([7.64, 0.234, 0.183], [0, 2.547, z], 'wood', dark);
    k.box([0.149, 0.215, 4.003], [3.58*s, 2.554, 0], 'wood', wood);
    k.box([7.28, 0.164, 0.144], [0, 2.731, z], 'wood', timber());
    k.box([0.14, 0.162, 4.02], [3.58*s, 2.728, 0], 'wood', timber());
    for (const x of [-3.58, 0, 3.58]) {
      k.box([0.328, 0.273, 0.328], [x, 0.2115, z], 'stone', 0x94846d);
      k.box([0.188, 2.11, 0.188], [x, 1.394, z], 'wood', timber());
      k.box([0.29, 0.112, 0.234], [x, 2.395, z], 'wood', dark);
      for (const dir of [-1, 1]) {
        if (x*dir <= 0) k.beam([x+dir*0.057,2.021,z], [x+dir*0.606,2.47,z], 0.118,0.131, 'wood', timber());
      }
      if (x) k.beam([x,1.957,z], [x,2.493,z-s*0.621], 0.115,0.137, 'wood', timber());
      if (near) {
        k.box([0.221, 0.168, 0.221], [x, 0.425, z], 'metal', iron);
        k.box([0.358, 0.058, 0.358], [x, 0.323, z], 'stone', stone);
        for (const y of [0.454, 2.095, 2.553]) {
          k.add(new THREE.CylinderGeometry(0.024,0.026,0.036,6).rotateX(Math.PI/2)
            .translate(x,y,z+s*(y < 1 ? 0.113 : 0.096)), 'metal', iron);
        }
      }
    }
    // Low slatted back and sides leave the full road-facing elevation open.
    for (const y of near ? [0.55,0.73,0.91,1.09] : [0.652,1.01]) {
      const h = near ? 0.124 : 0.204;
      k.box([0.069, h, 3.94], [3.58*s, y, 0], 'wood', timber());
      k.box([3.43, h, 0.069], [s*1.79, y, -2.05], 'wood', timber());
    }
    k.box([0.133, 0.074, 3.935], [3.58*s, 1.185, 0], 'wood', dark);
    k.box([3.45, 0.074, 0.133], [s*1.79, 1.185, -2.05], 'wood', dark);
  }

  // Hip planes. u runs around an eave, t measures horizontal distance up the pitch.
  const pitch = 0.44;
  function point(side: number, u: number, t: number, offset: number): V3 {
    const y = 2.87 + pitch*t + offset;
    switch (side) {
      case 0: return [u, y, 2.5-t];
      case 1: return [4-t, y, -u];
      case 2: return [-u, y, -2.5+t];
      default: return [t-4, y, u];
    }
  }
  const eave = near ? 0.038 : 0;
  const surface = near ? 0 : 0.042;
  for (let side = 0; side < 4; side++) {
    const half = side%2 ? 2.5 : 4;
    function slope(offset: number) {
      const p = (u: number, t: number) => point(side,u,t,offset);
      const ring = [p(eave-half,eave), p(half-eave,eave), p(half-2.5,2.5)];
      if (half === 4) ring.push(p(2.5-half,2.5));
      return ring;
    }
    const upper = slope(surface), lower = slope(-0.132);
    k.face(upper, 'wood', shingle).face(lower.slice().reverse(), 'wood', wood);
    k.face([lower[0],lower[1],upper[1],upper[0]], 'wood', dark);
  }
  k.box([3.12,0.164,0.13], [0,3.761,0], 'wood', dark);
  for (const s of [-1, 1]) for (const end of [-1, 1]) {
    k.beam([1.5*s,3.765,0], [3.917*s,2.698,2.417*end], 0.143,0.158, 'wood', dark);
  }
  for (const s of [-1,1]) {
    for (let j = near ? -5 : -4; j <= 5; j += near ? 1 : 2) {
      const x = j*0.68, t = Math.min(2.46, 4-Math.abs(x));
      k.beam([x,2.704,s*2.418], [x,2.67+pitch*t,s*(2.5-t)], 0.081,0.145, 'wood', timber());
    }
    for (const z of near ? [-1.64,-0.82,0,0.82,1.64] : [-1.64,0,1.64]) {
      const t = 2.5-Math.abs(z);
      k.beam([s*3.918,2.704,z], [s*(4-t),2.67+pitch*t,z], 0.079,0.144, 'wood', timber());
    }
  }

  if (near) {
    // One closed tapered strip per course. Each tile gets its own top and exposed butt.
    const tones = [0x89735c, 0x7d6854, 0x90785f, 0x856e5a, 0x907861, 0x816d59];
    for (let side = 0; side < 4; side++) {
      const half = side%2 ? 2.5 : 4;
      for (let row = 0; row < 10; row++) {
        const a = 0.25*row, b = Math.min(2.485, a+0.247);
        const count = Math.ceil((half-a)*2/0.418);
        function section(i: number): V3[] {
          const f = i/count*2-1;
          const p = (t: number, offset: number) => point(side,(half-t-0.009)*f,t,offset);
          return [p(a,-0.009),p(a,0.057),p(b,0.021),p(b,-0.009)];
        }
        let prev = section(0);
        k.face(prev, 'wood', ridge);
        for (let i = 1; i <= count; i++) {
          const next = section(i), tile = tones[Math.floor(random()*tones.length)];
          for (let j = 0; j < 4; j++) {
            const t = (j+1)%4;
            k.face([prev[j],next[j],next[t],prev[t]], 'wood', j === 1 ? tile : ridge);
          }
          prev = next;
        }
        k.face(prev.slice().reverse(), 'wood', ridge);
      }
    }
    k.box([3.115,0.084,0.148], [0,3.998,0], 'wood', ridge);
    for (const s of [-1,1]) for (const end of [-1,1]) {
      k.beam([1.502*s,3.992,0.002*end], [3.928*s,2.925,2.428*end], 0.15,0.081, 'wood', ridge);
    }
  }
  return k.merge();
}
