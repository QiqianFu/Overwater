import * as THREE from 'three/webgpu';
import { MAT } from '../../assets/kit';

/** Takes the triangles that `pick` names (by number) out of a model. */
export function split(g: THREE.BufferGeometry, pick: (triangle: number) => boolean) {
  const n = g.getAttribute('position').count / 3, lists: number[][] = [[], []];
  for (let t = 0; t < n; t++) lists[pick(t) ? 1 : 0].push(t);
  return lists.map((l) => {
    const out = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'tint', 'mat']) {
      const a = g.getAttribute(k), s = a.itemSize * 3, v = new Float32Array(l.length * s); l.forEach((t, i) => v.set((a.array as Float32Array).subarray(t * s, t * s + s), i * s));
      out.setAttribute(k, new THREE.BufferAttribute(v, a.itemSize));
    }
    return out;
  }) as [THREE.BufferGeometry, THREE.BufferGeometry];
}

/** Several models as one. */
export function join(list: THREE.BufferGeometry[]) {
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'tint', 'mat']) {
    const all = list.map((g) => g.getAttribute(k)), v = new Float32Array(all.reduce((n, a) => n + a.array.length, 0)); let at = 0;
    for (const a of all) { v.set(a.array as Float32Array, at); at += a.array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(v, all[0].itemSize));
  }
  return out;
}

/** The boxes of the separate pieces of a model, such as single panes: triangles whose boxes touch belong together. */
export function pieces(g: THREE.BufferGeometry, pick: (triangle: number) => boolean) {
  const out: THREE.Box3[] = [], p = new THREE.Vector3(), a = g.getAttribute('position');
  for (let t = 0; t < a.count / 3; t++) if (pick(t)) {
    let b = new THREE.Box3(); for (let k = 0; k < 3; k++) b.expandByPoint(p.fromBufferAttribute(a, t * 3 + k));
    for (let i = out.length - 1; i >= 0; i--) if (out[i].clone().expandByScalar(0.002).intersectsBox(b)) { b = b.union(out[i]); out.splice(i, 1); }
    out.push(b);
  }
  return out;
}

export const classOf = (g: THREE.BufferGeometry, triangle: number) => Math.floor(g.getAttribute('mat').getX(triangle * 3) + 0.5);

/** The horizontal sheets of water in a model: their box and level, joined when they touch. */
export function sheets(g: THREE.BufferGeometry) {
  const out: THREE.Box3[] = [], p = new THREE.Vector3();
  for (let t = 0; t < g.getAttribute('position').count / 3; t++) if (classOf(g, t) === MAT.poolWater) {
    let b = new THREE.Box3(); for (let k = 0; k < 3; k++) b.expandByPoint(p.fromBufferAttribute(g.getAttribute('position'), t * 3 + k));
    if (b.max.y - b.min.y > 0.05) continue;
    for (let i = out.length - 1; i >= 0; i--) if (out[i].clone().expandByScalar(0.03).intersectsBox(b)) { b = b.union(out[i]); out.splice(i, 1); }
    out.push(b);
  }
  return out;
}

/** The flat dark pane next to a point: the screen of a television. Null when the model has none there. */
export function screenAt(g: THREE.BufferGeometry, at: THREE.Vector3) {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], tri = new THREE.Triangle(), hit = new THREE.Vector3(), n = new THREE.Vector3();
  const read = (t: number) => { v.forEach((p, k) => p.fromBufferAttribute(pos, t * 3 + k)); n.fromBufferAttribute(nor, t * 3); };
  let best = 0.5, found: { n: THREE.Vector3; d: number } | null = null;
  for (let t = 0; t < pos.count / 3; t++) {
    if (classOf(g, t) !== MAT.glass) continue;
    read(t); tri.set(v[0], v[1], v[2]); if (tri.getArea() < 0.05 || Math.abs(n.y) > 0.3) continue;
    const d = tri.closestPointToPoint(at, hit).distanceTo(at); if (d < best) { best = d; found = { n: n.clone(), d: n.dot(v[0]) }; }
  }
  if (!found) return null;
  const right = new THREE.Vector3(0, 1, 0).cross(found.n).normalize(), up = found.n.clone().cross(right), box = new THREE.Box2(), q = new THREE.Vector2();
  for (let t = 0; t < pos.count / 3; t++) if (classOf(g, t) === MAT.glass) {
    read(t); if (n.dot(found.n) < 0.99 || v.some((p) => Math.abs(p.dot(found.n) - found.d) > 0.004 || p.distanceTo(at) > 1.4)) continue;
    for (const p of v) box.expandByPoint(q.set(p.dot(right), p.dot(up)));
  }
  const s = box.getSize(new THREE.Vector2()), m = box.getCenter(new THREE.Vector2());
  return { matrix: new THREE.Matrix4().makeBasis(right, up, found.n).setPosition(right.clone().multiplyScalar(m.x).addScaledVector(up, m.y).addScaledVector(found.n, found.d + 0.004)), size: s };
}
