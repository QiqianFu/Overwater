import type * as THREE from 'three/webgpu';
import type { AssetModule, Detail } from '../../assets/kit';
import type { Job } from './jobs';

// Work of the loading time that needs neither the page nor the graphics card. See jobs.ts.
const assets = import.meta.glob<AssetModule>(['/src/assets/*.ts', '!/src/assets/kit.ts']);

const pack = (g: THREE.BufferGeometry) => ({ index: g.index?.array ?? null, attributes: Object.entries(g.attributes).map(([name, a]) => ({ name, size: a.itemSize, normalized: a.normalized, array: a.array as Float32Array })) });

async function asset({ name, staff }: Extract<Job, { kind: 'asset' }>) {
  const model = staff ? import('../../assets/staff_building').then((m) => m.staff(staff)) : assets[`/src/assets/${name}.ts`]();
  const [{ build, pools }, { bakeSurface }] = await Promise.all([model, import('../materials')]);
  let levels = ([2, 1, 0] as Detail[]).map((d) => build(d));
  levels.forEach((g, i) => { for (const a of ['position', 'normal', 'tint', 'mat']) if (!g.getAttribute(a)?.count) throw new Error(`build(${2 - i}) has no ${a} attribute`); });
  for (const g of levels) bakeSurface(g); // now, or it would interrupt the first frame that shows the asset
  // after that: the stains at the water line of a pool wall are worked out from the water that the model has drawn
  if (pools?.length) { const { stripPools } = await import('../pools'); levels = levels.map((g) => stripPools(g, pools)); }
  return levels.map(pack);
}

async function fish(i: number) {
  const [{ SPECIES }, { modelOf, tileOf }] = await Promise.all([import('../../game/fish/species'), import('../../game/fish/models')]);
  return tileOf(SPECIES[i], modelOf(SPECIES[i]));
}

/** Every buffer inside a result, so that it is handed over instead of copied. */
function buffers(v: unknown, out = new Set<ArrayBuffer>()) {
  if (ArrayBuffer.isView(v)) out.add(v.buffer as ArrayBuffer); else if (v && typeof v === 'object') for (const x of Object.values(v)) buffers(x, out);
  return out;
}

let last = Promise.resolve(); // one after another: a result leaves as soon as it is there
addEventListener('message', ({ data: { id, job } }: MessageEvent<{ id: number; job: Job }>) => { last = last.then(() => work(id, job)); });
async function work(id: number, job: Job) {
  const reply = postMessage as (m: unknown, o?: { transfer: Transferable[] }) => void;
  try { const result = job.kind === 'asset' ? await asset(job) : await fish(job.index); reply({ id, result }, { transfer: [...buffers(result)] }); }
  catch (e) { reply({ id, error: String((e as Error).message ?? e) }); }
}
