import * as T from 'three/webgpu';
import { attribute, positionGeometry, vec2 } from 'three/tsl';

// Nested square rings. Snap each level to its own world lattice. Over
// the last quarter of a ring, odd vertices merge into the next lattice.
// floor(floor(x/s)/2) == floor(x/(2*s)), including west of the origin.
// Thus both sides of a seam evaluate exactly the same x,z and spacing.
export function oceanGrid(level: number) {
  const n = [32, 48, 64, 128][level], cell = [.5, .375, .25, .125][level], reach = level > 2 ? 1800 : 440;
  const xyz: number[] = [], steps: number[] = [], index: number[] = [];
  for (let s = cell; ; s *= 2) {
    const last = n * s >= reach, row = n * 2 + 1;
    for (let z = -n; z <= n; z++) for (let x = -n; x <= n; x++) {
      const k = steps.length, edge = last && Math.max(Math.abs(x), Math.abs(z)) === n;
      xyz.push(x * s, edge ? 8192 / (n * s) : 1, z * s); steps.push(s);
      if (x === -n || z === -n || (s > cell && Math.max(Math.abs(x - .5), Math.abs(z - .5)) < n / 2)) continue;
      index.push(k - row - 1, k - 1, k, k - row - 1, k, k - row);
    }
    if (last) break;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('spacing', new T.Float32BufferAttribute(steps, 1)); g.setIndex(index);
  const up = new Float32Array(xyz.length); for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('normal', new T.BufferAttribute(up, 3));
  return { g, n };
}

export function gridNodes(origin: T.Node<'vec2'>, n: number) {
  const s = attribute('spacing', 'float'), local = positionGeometry.xz.mul(positionGeometry.y);
  const base = origin.div(s).floor().mul(s).add(local);
  const r = base.sub(origin).abs().div(s), morph = r.x.max(r.y).smoothstep(n * .72, n - 2);
  const even = base.div(s.mul(2)).floor().mul(s.mul(2));
  return { at: vec2(base.add(even.sub(base).mul(morph))), spacing: s.mul(morph.add(1)) };
}
