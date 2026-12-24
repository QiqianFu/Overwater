import * as THREE from 'three/webgpu';
import { SPECIES, type Species } from './species';
import { paintTile, pack, portrait, CELL_H, CELL_W, type Tile } from './species/atlas';
import { ask } from '../../world/loading/jobs';
import { buildSide, buildTop, toGeometry, type Model } from './species/build';

export interface Built { species: Species; model: Model; levels: THREE.BufferGeometry[]; tile: Tile; triangles: number[] }

export const modelOf = (sp: Species) => (sp.shape.kind === 'side' ? buildSide(sp.shape) : buildTop(sp.shape));
export const tileOf = (sp: Species, model: Model): Tile => paintTile(model, sp.paint, CELL_W * sp.tile, CELL_H * sp.tile);

/** The pictures of all species. Painting takes some 50 ms each: background threads do it while the island is built. */
let tiles: Promise<Tile>[] | null = null;
export function paintEarly() { tiles ??= SPECIES.map((_, index) => ask<Tile>({ kind: 'fish', index })); for (const t of tiles) t.catch(() => {}); return tiles; }

/** Builds every species: three detail levels each, and one picture atlas for all. */
export async function buildModels() {
  const made: { sp: Species; model: Model; tile: Tile }[] = [], painted = paintEarly();
  for (const [i, sp] of SPECIES.entries()) { const model = modelOf(sp); made.push({ sp, model, tile: await painted[i].catch(async () => { await new Promise((r) => setTimeout(r)); return tileOf(sp, model); }) }); }
  const { texture, where } = pack(made.map((m) => m.tile));
  const built: Built[] = made.map((m, i) => {
    const levels = m.model.levels.map((l) => toGeometry(l, where[i]));
    return { species: m.sp, model: m.model, levels, tile: m.tile, triangles: m.model.levels.map((l) => l.index.length / 3) };
  });
  return { atlas: texture, built, portrait: (i: number) => portrait(made[i].tile, made[i].model.aspect, SPECIES[i].shape.kind === 'top') };
}
export type Models = Awaited<ReturnType<typeof buildModels>>;
