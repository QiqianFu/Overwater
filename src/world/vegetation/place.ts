import { offline } from '../offline';
import * as THREE from 'three/webgpu';
import { CAMERA_ONLY, CHUNK, MIRRORED, type ChunkOptions } from '../chunks';

const weldedOnce = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** The same triangles with equal corners stored once: a card needs four vertices, not six. Merged meshes are built from these. */
function welded(g: THREE.BufferGeometry) {
  const known = weldedOnce.get(g); if (known) return known;
  const names = Object.keys(g.attributes), sources = names.map((n) => g.getAttribute(n)), count = g.getAttribute('position').count;
  const seen = new Map<string, number>(), index = new Uint32Array(count), keep: number[] = [];
  for (let v = 0; v < count; v++) {
    let key = '';
    for (const a of sources) for (let c = 0; c < a.itemSize; c++) key += Math.round((a.array[v * a.itemSize + c] as number) * 4096) + ',';
    let i = seen.get(key); if (i === undefined) { i = keep.length; seen.set(key, i); keep.push(v); }
    index[v] = i;
  }
  const out = new THREE.BufferGeometry();
  names.forEach((n, k) => { const a = sources[k], data = new Float32Array(keep.length * a.itemSize); keep.forEach((v, i) => { for (let c = 0; c < a.itemSize; c++) data[i * a.itemSize + c] = a.array[v * a.itemSize + c] as number; }); out.setAttribute(n, new THREE.BufferAttribute(data, a.itemSize)); });
  out.setIndex(new THREE.BufferAttribute(index, 1));
  weldedOnce.set(g, out); return out;
}

export interface PlantKind {
  /** Fine, middle and far geometry. */ levels: THREE.BufferGeometry[]; matrices: THREE.Matrix4[]; layer: number;
  /** Undergrowth: at the middle distance all such plants of a square are drawn as one mesh. */ merge?: boolean;
  /** Too small for its shadow to be worth drawing into the shadow map, as grass is, while it is drawn as instances; still shaded by others. */ shadowless?: boolean;
}

/**
 * Like placeChunked, for many kinds of plants that share one material. Per 40 m square:
 * - near: one InstancedMesh per kind;
 * - middle: one InstancedMesh per kind of palm and tree, and a single mesh for all the undergrowth, because a draw call per
 *   kind of shrub and square is what costs CPU time, in the main picture and again in the shadow map;
 * - far: a single untextured mesh, so that the whole forest costs about one draw call per square when seen from the air.
 * `vary(i)` is the shade that the material gives to instance i; merged meshes carry it in their vertices.
 */
export function placeMixed(parent: THREE.Object3D, kinds: PlantKind[], material: THREE.Material, far: THREE.Material, vary: (index: number) => [number, number, number], o: ChunkOptions) {
  const made: THREE.LOD[] = [], cells = new Map<string, THREE.Matrix4[][]>(), p = new THREE.Vector3();
  kinds.forEach((k, i) => k.matrices.forEach((m) => {
    const key = `${Math.floor(m.elements[12] / CHUNK)},${Math.floor(m.elements[14] / CHUNK)}`;
    let c = cells.get(key); if (!c) cells.set(key, (c = kinds.map(() => []))); c[i].push(m);
  }));
  const base = vary(0);
  for (const lists of cells.values()) {
    const all = lists.flat(), c = new THREE.Vector3();
    for (const m of all) c.add(p.setFromMatrixPosition(m)); c.divideScalar(all.length);
    const back = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z), local = lists.map((l) => l.map((m) => back.clone().multiply(m)));
    const l = new THREE.LOD(); l.position.copy(c); l.layers.enable(CAMERA_ONLY);
    const dress = (m: THREE.Mesh, layer: number) => { m.layers.set(layer); m.castShadow = m.receiveShadow = true; return m; };
    /** All plants of the chosen kinds as one indexed geometry in the square's own coordinates. `write` fills what is not position or normal. */
    const merged = (level: number, pick: (k: PlantKind) => boolean, extra: Record<string, number>, write: (out: Record<string, Float32Array>, at: number, g: THREE.BufferGeometry, count: number, plant: number) => void) => {
      const shared = kinds.map((k) => welded(k.levels[level]));
      const total = kinds.reduce((s, k, i) => s + (pick(k) ? shared[i].getAttribute('position').count * local[i].length : 0), 0); if (!total) return null;
      const corners = kinds.reduce((s, k, i) => s + (pick(k) ? shared[i].index!.count * local[i].length : 0), 0);
      const out: Record<string, Float32Array> = { position: new Float32Array(total * 3), normal: new Float32Array(total * 3) }, index = new Uint32Array(corners);
      for (const [name, size] of Object.entries(extra)) out[name] = new Float32Array(total * size);
      let at = 0, corner = 0;
      kinds.forEach((k, i) => { if (pick(k)) local[i].forEach((m, j) => {
        const g = shared[i], pos = g.getAttribute('position').array, nor = g.getAttribute('normal').array, count = pos.length / 3, own = g.index!.array;
        for (let c = 0; c < own.length; c++) index[corner++] = own[c] + at;
        // spelled out: a hundred thousand vectors turned one call at a time took a second of the loading time
        const e = m.elements, m0 = e[0], m1 = e[1], m2 = e[2], m4 = e[4], m5 = e[5], m6 = e[6], m8 = e[8], m9 = e[9], m10 = e[10], m12 = e[12], m13 = e[13], m14 = e[14], P = out.position, N = out.normal;
        for (let v = 0, a = at * 3; v < count * 3; v += 3, a += 3) {
          const x = pos[v], y = pos[v + 1], z = pos[v + 2], u = nor[v], w = nor[v + 1], q = nor[v + 2], i0 = m0 * u + m4 * w + m8 * q, i1 = m1 * u + m5 * w + m9 * q, i2 = m2 * u + m6 * w + m10 * q, s = 1 / (Math.sqrt(i0 * i0 + i1 * i1 + i2 * i2) || 1);
          P[a] = m0 * x + m4 * y + m8 * z + m12; P[a + 1] = m1 * x + m5 * y + m9 * z + m13; P[a + 2] = m2 * x + m6 * y + m10 * z + m14; N[a] = i0 * s; N[a + 1] = i1 * s; N[a + 2] = i2 * s;
        }
        write(out, at, g, count, j); at += count;
      }); });
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(out)) g.setAttribute(name, new THREE.BufferAttribute(a, extra[name] ?? 3));
      g.setIndex(new THREE.BufferAttribute(index, 1));
      return g;
    };
    for (const detail of [0, 1]) {
      const g = new THREE.Group();
      kinds.forEach((k, i) => { if (!local[i].length || (detail && k.merge)) return; const mesh = new THREE.InstancedMesh(k.levels[detail], material, local[i].length); local[i].forEach((m, j) => mesh.setMatrixAt(j, m)); g.add(dress(mesh, k.layer)); if (k.shadowless && !offline.on) mesh.castShadow = false; });
      if (detail) {
        // the material shades a lone mesh like instance 0, so the vertices carry each plant's shade relative to that
        const under = merged(1, (k) => !!k.merge, { tint: 3, wind: 4, uvl: 3, leaf: 2 }, (out, at, g, count, plant) => {
          const f = vary(plant), tint = g.getAttribute('tint').array, o = out.tint;
          for (let v = 0, b = at * 3; v < count * 3; v++, b++) o[b] = (tint[v] * f[v % 3]) / base[v % 3];
          for (const [name, size] of [['wind', 4], ['uvl', 3], ['leaf', 2]] as const) out[name].set(g.getAttribute(name).array as Float32Array, at * size);
        });
        if (under) g.add(dress(new THREE.Mesh(under, material), CAMERA_ONLY));
      }
      l.addLevel(g, detail ? o.near : 0);
    }
    // `far` = sway, palm motion, branch phase and the number of the plant within its kind, from which the shader draws the same random numbers as for instances
    const distant = merged(2, () => true, { tint: 3, far: 4 }, (out, at, g, count, plant) => {
      const f = vary(plant), tint = g.getAttribute('tint').array, wind = g.getAttribute('wind').array, o = out.tint, far = out.far;
      for (let v = 0, b = at * 3; v < count * 3; v++, b++) o[b] = tint[v] * f[v % 3];
      for (let v = 0, b = at * 4; v < count * 4; v += 4, b += 4) { far[b] = wind[v]; far[b + 1] = wind[v + 3]; far[b + 2] = wind[v + 2]; far[b + 3] = plant; }
    });
    l.addLevel(distant ? dress(new THREE.Mesh(distant, far), MIRRORED) : new THREE.Object3D(), o.far);
    parent.add(l); made.push(l);
  }
  return made;
}
