import * as THREE from 'three/webgpu';
import { lineDistance, rectDistance, segmentDistance, smooth } from '../../world/geo';
import { CELL } from '../../world/heightfield';
import type { Layout } from '../../world/layout';
import { noiseTexture } from '../../world/noise';
import { onTriangles } from '../../world/reef/slope';
import type { World } from '../../world/world';

const TILE = 32, FINE = 0.25, N = TILE / FINE;

/**
 * What the sea is like at a point: depth, coral, shade of piles and decks, lanes that stay free for swimmers and boats, and
 * whether something solid stands in the water there. Fish, coral and bait all ask here.
 */
export class Habitat {
  /** 0..1: under or beside a jetty, a villa or a boat. On the grid of the height field. */
  private shadeMap: Float32Array;
  /** 0..1: within some ten metres of such a structure, where cruising fish pass. */
  private nearMap: Float32Array;
  /** 1 where nothing may grow tall: in front of sea stairs, around boats and on their way out, off the beaches. */
  private laneMap: Uint8Array;
  private solid = new Map<number, Uint8Array>();
  private probe = new THREE.Vector3();
  private noise = noiseTexture.image.data as Uint8Array;
  /** Checks against the collision meshes made so far, for the performance report. */
  probes = 0;

  constructor(private world: World, layout: Layout) {
    const f = world.field, shade = (this.shadeMap = new Float32Array(f.nx * f.nz)), near = (this.nearMap = new Float32Array(f.nx * f.nz)), lane = (this.laneMap = new Uint8Array(f.nx * f.nz));
    const each = (x0: number, x1: number, z0: number, z1: number, fn: (k: number, x: number, z: number) => void) => {
      for (let j = Math.max(0, Math.floor((z0 - f.z0) / CELL)); j <= Math.min(f.nz - 1, Math.ceil((z1 - f.z0) / CELL)); j++)
        for (let i = Math.max(0, Math.floor((x0 - f.x0) / CELL)); i <= Math.min(f.nx - 1, Math.ceil((x1 - f.x0) / CELL)); i++) fn(j * f.nx + i, f.x0 + i * CELL, f.z0 + j * CELL);
    };
    const centre = new THREE.Vector2(); let n = 0;
    for (const [x, z] of layout.shoreline) { centre.x += x; centre.y += z; n++; } centre.divideScalar(n || 1);
    for (const p of world.placed) {
      if (!p.asset.meta.overwater) continue;
      const r = p.rect, R = Math.hypot(r.w, r.d) / 2 + 13, boat = /dhoni|speedboat/.test(p.item.asset);
      each(r.x - R, r.x + R, r.z - R, r.z + R, (k, x, z) => { const d = rectDistance(r, x, z); shade[k] = Math.max(shade[k], smooth(3, 0, d)); near[k] = Math.max(near[k], smooth(12, 2, d)); });
      if (/water_villa|sunset_suite/.test(p.item.asset)) {
        // the sea stairs come down at the front of the deck: keep the water before them open
        const s = Math.sin(r.angle), c = Math.cos(r.angle), front = { ...r, x: r.x + s * (r.d / 2 + 6), z: r.z + c * (r.d / 2 + 6), w: Math.min(r.w, 11), d: 16 };
        each(front.x - 14, front.x + 14, front.z - 14, front.z + 14, (k, x, z) => { if (rectDistance(front, x, z) < 0) lane[k] = 1; });
      }
      if (boat) {
        // room to turn, and a straight way out to the open sea
        let best = Infinity, ex = r.x, ez = r.z;
        for (const [x, z] of layout.reefEdge) { const d = Math.hypot(x - r.x, z - r.z) * (1.4 - 0.4 * Math.sign((x - r.x) * (r.x - centre.x) + (z - r.z) * (r.z - centre.y))); if (d < best) { best = d; ex = x; ez = z; } }
        each(Math.min(r.x, ex) - 16, Math.max(r.x, ex) + 16, Math.min(r.z, ez) - 16, Math.max(r.z, ez) + 16, (k, x, z) => { if (Math.hypot(x - r.x, z - r.z) < 15 || segmentDistance(r.x, r.z, ex, ez, x, z) < 6) lane[k] = 1; });
      }
    }
    for (const p of layout.piers) {
      const xs = p.points.map((q) => q[0]), zs = p.points.map((q) => q[1]), m = p.width / 2 + 13;
      each(Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...zs) - m, Math.max(...zs) + m, (k, x, z) => { const d = lineDistance(p.points, x, z) - p.width / 2; shade[k] = Math.max(shade[k], smooth(2.5, -0.5, d)); near[k] = Math.max(near[k], smooth(12, 2, d)); });
    }
    for (let k = 0; k < f.nx * f.nz; k++) if (f.shore[k] > -14) lane[k] = 1;
  }

  private grid(v: ArrayLike<number>, x: number, z: number) {
    const f = this.world.field, a = Math.max(0, Math.min(f.nx - 1.001, (x - f.x0) / CELL)), c = Math.max(0, Math.min(f.nz - 1.001, (z - f.z0) / CELL)), i = Math.floor(a), j = Math.floor(c), k = j * f.nx + i;
    return (v[k] + (v[k + 1] - v[k]) * (a - i)) * (1 - c + j) + (v[k + f.nx] + (v[k + f.nx + 1] - v[k + f.nx]) * (a - i)) * (c - j);
  }
  get extent() { const f = this.world.field; return { x0: f.x0, z0: f.z0, x1: f.x0 + (f.nx - 1) * CELL, z1: f.z0 + (f.nz - 1) * CELL }; }
  /** Height of the bed; negative under water. */
  ground(x: number, z: number) { return this.world.field.at(x, z); }
  inside(x: number, z: number, margin = 0) { const f = this.world.field; return x > f.x0 + margin && z > f.z0 + margin && x < f.x0 + (f.nx - 1) * CELL - margin && z < f.z0 + (f.nz - 1) * CELL - margin; }
  cover(x: number, z: number) { return this.grid(this.world.field.reef, x, z); }
  shade(x: number, z: number) { return this.grid(this.shadeMap, x, z); }
  beside(x: number, z: number) { return this.grid(this.nearMap, x, z); }
  lane(x: number, z: number) { return this.grid(this.laneMap, x, z) > 0.35; }
  /** Height of the bed as it is drawn, on the triangles of the ground mesh; `ground` blends across each cell, which on a wall is up to half a metre off. */
  surface(x: number, z: number) { const f = this.world.field; return onTriangles(f.height, this.cells, x, z); }
  private get cells() { const f = this.world.field; return (this.cellGrid ??= { x0: f.x0, z0: f.z0, nx: f.nx, nz: f.nz, cell: CELL }); }
  private cellGrid?: { x0: number; z0: number; nx: number; nz: number; cell: number };
  /** The outer reef (src/world/reef/slope.ts): metres beyond the rim of the flat, rock 0..1, how overgrown 0..1, and how far inside a hollow. */
  beyond(x: number, z: number) { return this.grid(this.world.field.slope.out, x, z); }
  rock(x: number, z: number) { return this.grid(this.world.field.slope.rock, x, z); }
  rich(x: number, z: number) { return this.grid(this.world.field.slope.rich, x, z); }
  dark(x: number, z: number) { return this.grid(this.world.field.slope.shade, x, z); }
  get spots() { return this.world.field.slope.spots; }
  /** Rock over the water at a spot, as under an overhang or in a cave: the height of the ceiling and of the top of that rock; null under open water. */
  roof(x: number, z: number) {
    const f = this.world.field, s = f.slope, i = Math.round((x - f.x0) / CELL), j = Math.round((z - f.z0) / CELL); if (i < 0 || j < 0 || i >= f.nx || j >= f.nz) return null;
    const k = j * f.nx + i; if (s.under[k] === Infinity) return null;
    this.lid.under = s.under[k]; this.lid.top = s.top[k]; return this.lid;
  }
  private lid = { under: 0, top: 0 };
  /** Metres to the beach, positive in the sea. */
  offshore(x: number, z: number) { return -this.world.field.shoreAt(x, z); }

  private tex(u: number, v: number, channel: number) {
    const x = u * 256 - 0.5, y = v * 256 - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, d = this.noise;
    const at = (p: number, q: number) => d[((((q % 256) + 256) % 256) * 256 + (((p % 256) + 256) % 256)) * 4 + channel];
    return ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b) / 255;
  }
  /**
   * The coral patches as the ground material draws them (bedColor in src/world/terrain.ts): above 0 the bed is painted as
   * coral, and the value grows towards the middle of a patch.
   */
  patch(x: number, z: number) {
    const t = (a: number, scale: number, offset: number) => this.tex((x * Math.cos(a) - z * Math.sin(a)) * scale + offset, (x * Math.sin(a) + z * Math.cos(a)) * scale + offset, 0);
    return t(0.6, 1 / 97, 0) * 0.3 + t(-0.45, 1 / 37, 0.37) * 0.38 + t(1.1, 1 / 11.3, 0.71) * 0.32 - (0.83 - 0.44 * this.cover(x, z));
  }

  /** Does a pile, a wall, a hull or a stair stand in the water at this spot? Found once per quarter metre and remembered. */
  blocked(x: number, z: number) {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), key = (tx + 512) * 4096 + tz + 512;
    let tile = this.solid.get(key); if (!tile) this.solid.set(key, (tile = new Uint8Array(N * N)));
    const i = Math.floor((x - tx * TILE) / FINE), j = Math.floor((z - tz * TILE) / FINE), k = j * N + i;
    if (tile[k]) return tile[k] === 2;
    // the rock over a hollow is no pile: fish swim below it, and `roof` tells them how high
    if (this.roof(x, z)) { tile[k] = 1; return false; }
    const cx = tx * TILE + (i + 0.5) * FINE, cz = tz * TILE + (j + 0.5) * FINE, g = this.ground(cx, cz), depth = Math.max(0.3, -g - 0.05), r = Math.min(0.2, depth / 2 - 0.01);
    this.probes++;
    const moved = this.world.physics.push(this.probe.set(cx, g, cz), 0.05, 0.05 + depth, r, false);
    tile[k] = moved > 0.02 ? 2 : 1;
    return tile[k] === 2;
  }
}
