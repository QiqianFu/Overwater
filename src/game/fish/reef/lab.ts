import * as THREE from 'three/webgpu';
import { KINDS, PALETTE, forms } from './forms';
import { reefMaterial } from './material';

/** Inspect at metre scale, inside the material's close range. For example,
 * reef&only=fan,soft,plates&v=2&lod shows matching pigments across levels.
 * Soft variants 0–2 are carnations and 3–5 are leathers. */
export function reefLab(scene: THREE.Scene, camera: THREE.OrthographicCamera, aspect: number, q: URLSearchParams) {
  const material = reefMaterial({ value: 900 }), all = forms(), triangles: Record<string, number[]> = {};
  const only = q.get('only')?.split(','), kinds = KINDS.filter(k => !only || only.includes(k));
  const levels = q.has('lod');
  const showBoth = !only && !q.has('v') && !levels;
  if (showBoth) kinds.splice(kinds.indexOf('soft') + 1, 0, 'soft');
  const cols = levels ? 3 : Math.min(kinds.length, Math.round(Math.sqrt(kinds.length * aspect)));
  const rows = Math.ceil(kinds.length / cols) * (levels ? cols : 1), width = Math.max(cols, rows * aspect) * 1.24;
  const cw = width / cols, ch = width / (aspect * rows);
  kinds.forEach((kind, k) => {
    const variants = [...new Set(all[KINDS.indexOf(kind)])];
    triangles[kind] = [0, 1, 2, 3].map(l => Math.max(...variants.map(p => (l === 3 ? p[0].small ?? p[0] : p[l]).idx.length / 3)));
    for (let col = 0; col < (levels ? 3 : 1); col++) {
      const leather = showBoth && kind === 'soft' && kinds[k - 1] === 'soft';
      const variant = leather ? 3 : Math.abs(Math.trunc(Number(q.get('v') ?? k % 3) || 0)) % variants.length;
      const [big, mid, far] = variants[variant];
      const p = [q.has('small') ? big.small ?? big : big, mid, far][col], n = p.shade.length;
      const pal = PALETTE[kind][variant % PALETTE[kind].length], body = new THREE.Color(pal[0]).convertLinearToSRGB(), tip = new THREE.Color(pal[1]).convertLinearToSRGB();
      const tint = new Uint8Array(n * 4), aux = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) {
        const s = p.shade[i] * (1 - p.tip[i]), t = p.tip[i];
        tint.set([body.r * s + tip.r * t, body.g * s + tip.g * t, body.b * s + tip.b * t, p.sway[i]].map(a => Math.min(255, a * 255)), i * 4);
        aux.set([p.rock ? 255 : 0, p.rock ? 128 : Math.round(255 * (p.skin ?? 0)), (p.lit ?? 0) * 255, 255], i * 4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 3));
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 4, true)); g.setIndex(new THREE.BufferAttribute(p.idx, 1));
      const mesh = new THREE.Mesh(g, material);
      mesh.rotation.x = Number(q.get('tilt') ?? 0.39); mesh.rotation.y = kind === 'fan' ? 0.17 : 0.5;
      mesh.position.set(-width / 2 + cw * ((levels ? col : k % cols) + 0.5), width / aspect / 2 - ch * ((levels ? k : Math.floor(k / cols)) + 0.5) - big.height * 0.38, 0);
      scene.add(mesh);
    }
  });
  camera.position.set(0, 0, 2); camera.lookAt(0, 0, 0);
  camera.zoom = 2 * aspect / width; camera.updateProjectionMatrix();
  return { triangles };
}
