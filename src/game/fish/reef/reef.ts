import { offline, pathDistance2 } from '../../../world/offline';
import * as THREE from 'three/webgpu';
import { CAMERA_ONLY } from '../../../world/chunks';
import { rng } from '../../../spike/geometry';
import type { Habitat } from '../habitat';
import { GRAZED, KINDS, PALETTE, VARIANTS, forms, type Kind, type Proto } from './forms';
import { plantOuter, stone } from './outer';
import { relief, rockiness } from '../../../world/reef/slope';

export const SIZE = 20;
const GRID = 0.5, CELLS = SIZE / GRID, STEP = 1.6, ROWS = Math.round(SIZE / STEP), SKIN = 0.4;

/** `m`: on the outer reef a thing grows out of the rock in any direction; the columns are where its x, y and z point, with its size. `top` = height above the bed there. */
export interface Item { kind: number; variant: number; x: number; y: number; z: number; scale: number; tall: number; turn: number; body: THREE.Color; tip: THREE.Color; m?: Float32Array; top?: number; rich?: number; skin?: number }
interface Chunk { cx: number; cz: number; items: Item[]; top: Float32Array | null; meshes: (THREE.Group | null)[]; building?: Job; shown: number; want: number; box: THREE.Box3; /** The relief of the rock, for near views: undefined until it is asked for, null where there is no rock. */ skin?: THREE.Mesh | null }
/** Four squares that are all far away are drawn as one mesh. */
interface Block { mesh: THREE.Group | null; shown: boolean; x: number; z: number; job?: Job }
/** A mesh in the making: it is built in parts of some thousand triangles, one per frame, so that no frame waits for a whole square. */
interface Job { level: number; shapes: Proto[]; group: THREE.Group; items: Item[]; at: number }
const PART = 11000;
export interface ReefOptions { /** Distance at which the reef life is gone (0 = nothing is drawn), and the distances of the two finer levels. */ far: number; mid: number; near: number; /** Share of the life of the outer reef that is planted; 1 if left out. */ share?: number }

const kindIndex = (k: Kind) => KINDS.indexOf(k), grazed = KINDS.map((k) => GRAZED.has(k));
const key = (cx: number, cz: number) => (cx + 2048) * 4096 + cz + 2048;

/**
 * Coral heads, anemones, clams, starfish and sea cucumbers on the patches that the ground material paints as coral. The
 * sea bed is divided into 20 m squares; a square is planted when somebody comes near, drawn as one mesh per detail level,
 * and forgotten again far away. Planting is a pure function of the place, so a square always grows back the same.
 */
export class Reef {
  readonly group = new THREE.Group();
  readonly info = { chunks: 0, meshes: 0, drawn: 0, triangles: 0, built: 0, buildMs: 0, slowestMs: 0 };
  private chunks = new Map<number, Chunk>(); private blocks = new Map<number, Block>(); private four: (Chunk | undefined)[] = [];
  private anemones = new Map<number, { x: number; z: number }[]>();
  /** Spots off the decks of the water villas where a few small coral heads stand. */
  private gardens = new Map<number, { x: number; z: number }[]>();
  private detailScale = 1;
  private last = new THREE.Vector3(1e9, 0, 0); private middle = new THREE.Vector3(); private pending = false;
  /** Is anything still to be planted or built? */
  get busy() { return this.pending; }
  private protos: Proto[][][] | null = null;

  constructor(private habitat: Habitat, private material: THREE.Material, readonly options: ReefOptions, anemones: { x: number; z: number }[], private skinMaterial?: THREE.Material, gardens: { x: number; z: number }[] = []) {
    for (const a of gardens) { const k = key(Math.floor(a.x / SIZE), Math.floor(a.z / SIZE)), list = this.gardens.get(k); if (list) list.push(a); else this.gardens.set(k, [a]); }
    for (const a of anemones) { const k = key(Math.floor(a.x / SIZE), Math.floor(a.z / SIZE)), list = this.anemones.get(k); if (list) list.push(a); else this.anemones.set(k, [a]); }
    this.group.matrixAutoUpdate = false;
  }

  private chunk(cx: number, cz: number) {
    const k = key(cx, cz); let c = this.chunks.get(k);
    if (!c) { c = this.plant(cx, cz); this.chunks.set(k, c); }
    return c;
  }

  private plant(cx: number, cz: number): Chunk {
    const h = this.habitat, r = rng((cx * 73856093) ^ (cz * 19349663) ^ 0x5bd1), items: Item[] = [], x0 = cx * SIZE, z0 = cz * SIZE, protos = (this.protos ??= forms());
    const c: Chunk = { cx, cz, items, top: null, meshes: [null, null, null], shown: -1, want: -1, box: new THREE.Box3(new THREE.Vector3(x0, -40, z0), new THREE.Vector3(x0 + SIZE, 0, z0 + SIZE)) };
    if (!h.inside(x0, z0, 4) || !h.inside(x0 + SIZE, z0 + SIZE, 4)) return c;
    const homes = this.anemones.get(key(cx, cz)) ?? [];
    const add = (kind: Kind, x: number, z: number, size: number, room: number, lift = 0) => {
      const ki = kindIndex(kind), variant = Math.floor(r() * VARIANTS), p = protos[ki][variant][0], pal = PALETTE[kind][Math.floor(r() * PALETTE[kind].length)];
      // what would reach the surface grows wide instead of tall, as coral on a reef flat does
      let scale = size / (2 * p.radius), tall = p.drape ? 1 : 0.85 + 0.3 * r(); const height = p.height * scale * tall;
      if (height > room) { tall *= Math.max(0.55, room / height); if (p.height * scale * tall > room) scale = room / (p.height * tall); }
      const vary = 0.82 + 0.36 * r();
      items.push({ kind: ki, variant, x, y: h.ground(x, z) + lift - 0.03 * scale, z, scale, tall, turn: r() * Math.PI * 2, body: new THREE.Color(pal[0]).convertLinearToSRGB().multiplyScalar(vary), tip: new THREE.Color(pal[1]).convertLinearToSRGB() });
    };
    for (const a of homes) add('anemone', a.x, a.z, 0.5 + 0.2 * r(), 0.5);
    // off the water villas: a few small gardens, each a block of rock on the sand with corals of several kinds on and around it
    for (const g of this.gardens.get(key(cx, cz)) ?? []) {
      const rg = rng(Math.round(g.x * 31 + g.z * 17) ^ 0x51ed), ground = h.ground(g.x, g.z), wide = 1.3 + 0.7 * rg(), high = stone(protos, items, g.x, ground, g.z, wide, rg), kinds: Kind[] = ['massive', 'branching', 'finger', 'brain', 'table'];
      // a second, smaller block beside it
      if (rg() < 0.7) { const a = rg() * 6.283; stone(protos, items, g.x + Math.cos(a) * wide * 0.7, ground, g.z + Math.sin(a) * wide * 0.7, wide * (0.4 + 0.25 * rg()), rg); }
      const first = Math.floor(rg() * kinds.length), n = 3 + Math.floor(rg() * 3);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 6.283 + rg(), d = k ? wide * (0.2 + 0.42 * rg()) : 0.1, x = g.x + Math.cos(a) * d, z = g.z + Math.sin(a) * d, depth = -h.ground(x, z), t = d / (wide * 0.5), lift = t < 1 ? high * Math.sqrt(1 - t * t) * 0.9 : 0;
        if (depth < 0.8) continue;
        // the kinds take turns, so that every garden has several
        add(kinds[(first + k) % kinds.length], x, z, (k ? 0.35 : 0.55) + 0.4 * rg(), depth - lift - 0.4, lift);
      }
    }
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < ROWS; i++) {
      const x = x0 + ((i + 0.15 + 0.7 * r()) * SIZE) / ROWS, z = z0 + ((j + 0.15 + 0.7 * r()) * SIZE) / ROWS, pick = r(), size = r(), chance = r();
      const depth = -h.ground(x, z); if (depth < 0.75 || h.beyond(x, z) > 1.5) continue;
      // nor does it reach into a cave that runs back under the flat
      if (h.beyond(x, z) > -22 && (h.dark(x, z) > 0 || h.dark(x + 2.5, z) > 0 || h.dark(x - 2.5, z) > 0 || h.dark(x, z + 2.5) > 0 || h.dark(x, z - 2.5) > 0)) continue;
      if (h.lane(x, z) || homes.some((a) => Math.hypot(a.x - x, a.z - z) < 0.6)) continue;
      const p = h.patch(x, z), room = depth - 0.32;
      if (p > -0.025) {
        // the patch itself: rubble all over it, coral heads thicker towards its middle
        add('rubble', x, z, 2.1 + 1.5 * size, room);
        // on the outer slope the heads are bigger and fewer
        if (chance > (0.24 + p * 5) * (depth > 3 ? 0.55 : 1)) continue; // the shallows are thinly grown: most of a patch is rubble
        if (pick < 0.016 && depth > 1) { add('clam', x, z, 0.35 + 0.5 * size, room); continue; }
        // big heads in the middle of a patch, small ones at its rim
        const grow = Math.min(1, p * 6), deep = Math.min(1, depth / 4);
        if (pick < 0.3) add('massive', x, z, 0.5 + (1.1 + 1.6 * deep) * grow * size, room);
        else if (pick < 0.4) add('brain', x, z, 0.4 + 0.9 * grow * size, room);
        else if (pick < 0.66) add('branching', x, z, 0.5 + 0.9 * size * (0.5 + 0.5 * grow), room);
        else if (pick < 0.82) add('table', x, z, 0.7 + (1 + deep) * size * grow, room);
        else add('finger', x, z, 0.35 + 0.5 * size, room);
      } else if (depth < 6) {
        const edge = p > -0.04;
        if (pick < (edge ? 0.02 : 0.0025)) add('starfish', x, z, 0.22 + 0.12 * size, room);
        else if (pick > 1 - (edge ? 0.012 : 0.005)) add('cucumber', x, z, 0.3 + 0.2 * size, room);
        else if (edge && pick > 0.5 && pick < 0.53) add('finger', x, z, 0.25 + 0.25 * size, room);
      }
    }
    plantOuter(h, protos, items, x0, z0, SIZE, r, this.options.share ?? 1);
    if (items.length) {
      const top = (c.top = new Float32Array(CELLS * CELLS)); let low = Infinity, high = -Infinity;
      for (const it of items) {
        const p = protos[it.kind][it.variant][0], R = p.radius * it.scale, H = it.top ?? p.height * it.scale * it.tall; low = Math.min(low, it.y - (it.m ? R + p.height * it.scale : 0)); high = Math.max(high, it.y + (it.m ? R + p.height * it.scale : H));
        if (H < 0.12) continue;
        for (let j = Math.max(0, Math.floor((it.z - R - z0) / GRID)); j <= Math.min(CELLS - 1, (it.z + R - z0) / GRID); j++) for (let i = Math.max(0, Math.floor((it.x - R - x0) / GRID)); i <= Math.min(CELLS - 1, (it.x + R - x0) / GRID); i++) {
          const d = Math.hypot(x0 + (i + 0.5) * GRID - it.x, z0 + (j + 0.5) * GRID - it.z) / (R + 0.25);
          if (d < 1) top[j * CELLS + i] = Math.max(top[j * CELLS + i], H * (1 - 0.5 * d * d));
        }
      }
      c.box.min.y = low - 0.2; c.box.max.y = high + 0.1;
    }
    return c;
  }

  /** Height of what grows at a spot above the bed; 0 on bare ground. */
  topAt(x: number, z: number) {
    const cx = Math.floor(x / SIZE), cz = Math.floor(z / SIZE), c = this.chunk(cx, cz);
    return c.top ? c.top[Math.min(CELLS - 1, Math.floor((z - cz * SIZE) / GRID)) * CELLS + Math.min(CELLS - 1, Math.floor((x - cx * SIZE) / GRID))] : 0;
  }

  /** A coral head within `radius` of a point, for fish that feed on the reef: its top, or null. */
  pick(x: number, z: number, radius: number, random: () => number) {
    for (let n = 0; n < 4; n++) {
      const a = random() * Math.PI * 2, d = Math.sqrt(random()) * radius, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, c = this.chunk(Math.floor(px / SIZE), Math.floor(pz / SIZE));
      if (!c.items.length) continue;
      const it = c.items[Math.floor(random() * c.items.length)]; if (!grazed[it.kind]) { n -= 0.5; continue; }
      const p = this.protos![it.kind][it.variant][0];
      return { x: it.x, y: it.y + (it.top ?? p.height * it.scale * it.tall), z: it.z, r: p.radius * it.scale };
    }
    return null;
  }

  /**
   * The relief of the rock in a square: a sheet over the ground, 0.4 m between its points, that stands out by `relief`. The
   * material lets it sink back into the ground with distance, so it comes and goes without a jump.
   */
  private skin(c: Chunk) {
    const t0 = performance.now(), h = this.habitat, N = Math.round(SIZE / SKIN), n1 = N + 1, x0 = c.cx * SIZE, z0 = c.cz * SIZE;
    const pos = new Float32Array(n1 * n1 * 3), off = new Float32Array(n1 * n1 * 3), lifted = new Float32Array(n1 * n1 * 3), rocky = new Uint8Array(n1 * n1); let any = false, low = Infinity, high = -Infinity;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = x0 + i * SKIN, z = z0 + j * SKIN, k = j * n1 + i;
      if (h.beyond(x, z) <= 0.5 && h.dark(x, z) <= 0) continue; // a cave may run back under the flat
      const y = h.surface(x, z), e = 0.5, dx = (h.surface(x + e, z) - h.surface(x - e, z)) / (2 * e), dz = (h.surface(x, z + e) - h.surface(x, z - e)) / (2 * e), L = Math.hypot(dx, 1, dz), ny = 1 / L;
      const w = rockiness(h.rock(x, z), ny), tp = Math.max(0, Math.min(1, (w - 0.3) / 0.3)), d = (0.04 + relief(x, y, z, ny)) * tp * tp * (3 - 2 * tp);
      pos[k * 3] = x - x0; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z - z0; off[k * 3] = (-dx / L) * d; off[k * 3 + 1] = ny * d; off[k * 3 + 2] = (-dz / L) * d;
      lifted[k * 3] = x + off[k * 3]; lifted[k * 3 + 1] = y + off[k * 3 + 1]; lifted[k * 3 + 2] = z + off[k * 3 + 2];
      if (w > 0.36) { rocky[k] = 1; any = true; low = Math.min(low, y); high = Math.max(high, y); }
    }
    if (!any) return null;
    // normals of the lifted sheet
    const nor = new Float32Array(n1 * n1 * 3), index: number[] = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const k = j * n1 + i, a = (j * n1 + Math.max(0, i - 1)) * 3, b = (j * n1 + Math.min(N, i + 1)) * 3, cc = (Math.max(0, j - 1) * n1 + i) * 3, d = (Math.min(N, j + 1) * n1 + i) * 3;
      const ux = lifted[b] - lifted[a], uy = lifted[b + 1] - lifted[a + 1], uz = lifted[b + 2] - lifted[a + 2], vx = lifted[d] - lifted[cc], vy = lifted[d + 1] - lifted[cc + 1], vz = lifted[d + 2] - lifted[cc + 2];
      let x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux; const L = Math.hypot(x, y, z);
      if (!(L > 1e-6) || !rocky[k]) { x = 0; y = 1; z = 0; } else { x /= L; y /= L; z /= L; }
      nor[k * 3] = x; nor[k * 3 + 1] = y; nor[k * 3 + 2] = z;
      if (i < N && j < N && (rocky[k] || rocky[k + 1] || rocky[k + n1] || rocky[k + n1 + 1]) && (h.beyond(x0 + (i + 0.5) * SKIN, z0 + (j + 0.5) * SKIN) > 1.2 || h.dark(x0 + (i + 0.5) * SKIN, z0 + (j + 0.5) * SKIN) > 0)) index.push(k, k + n1, k + 1, k + 1, k + n1, k + n1 + 1);
    }
    if (!index.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('lift', new THREE.BufferAttribute(off, 3)); g.setIndex(index);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1, low - 1, -1), new THREE.Vector3(SIZE + 1, high + 1, SIZE + 1)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(g, this.skinMaterial);
    mesh.position.set(x0, 0, z0); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.updateMatrixWorld(true); mesh.castShadow = false; mesh.receiveShadow = false; mesh.layers.set(CAMERA_ONLY); mesh.visible = false; mesh.userData.triangles = index.length / 3;
    this.group.add(mesh);
    const ms = performance.now() - t0; this.info.built++; this.info.buildMs += ms; this.info.slowestMs = Math.max(this.info.slowestMs, ms); this.info.meshes++;
    return mesh;
  }

  private job(all: Item[], level: number): Job {
    const protos = this.protos!, group = new THREE.Group(); group.matrixAutoUpdate = false; group.visible = false; group.userData.triangles = 0;
    // the coarsest level leaves out what is too small to see from there
    const items = level < 2 ? all : all.filter((it) => it.scale * protos[it.kind][it.variant][0].radius > 0.22);
    // A single 20 m square can span the crest and most of the drop-off.
    // Keep just the colonies within swimming reach at full resolution.
    const shapes = items.map(it => {
      const variants = protos[it.kind][it.variant];
      if (level) return variants[level];
      const big = variants[0], diameter = 2 * it.scale * big.radius;
      const d2 = offline.on ? pathDistance2(it.x, it.y, it.z, this.last) : (it.x - this.last.x) ** 2 + (it.y - this.last.y) ** 2 + (it.z - this.last.z) ** 2;
      if (d2 > ((offline.on ? offline.reef.fine : 5.35 * this.detailScale) + diameter * 0.85) ** 2) return variants[1];
      return diameter < 1 ? big.small ?? big : big;
    });
    if (!level) {
      group.userData.eye = this.last.clone();
      group.userData.scale = this.detailScale;
      group.userData.shapes = shapes;
    }
    return { level, group, at: 0, items, shapes };
  }
  /** Builds the next part of a job; true when the whole mesh is there and in the scene. */
  private part(job: Job, ox: number, oz: number, size: number, low: number, high: number) {
    let tris = 0, end = job.at;
    while (end < job.items.length && tris < PART) tris += job.shapes[end++].idx.length / 3;
    if (end > job.at) { const mesh = this.merge(job, end, ox, oz, size, low, high); job.group.add(mesh); job.group.userData.triangles += mesh.userData.triangles; job.at = end; }
    if (job.at < job.items.length) return false;
    this.group.add(job.group); return true;
  }
  private scrap(g: THREE.Group) { for (const m of g.children) { (m as THREE.Mesh).geometry.dispose(); this.info.meshes--; } this.group.remove(g); }
  private build(c: Chunk, level: number) {
    if (c.building && c.building.level !== level) { this.scrap(c.building.group); c.building = undefined; }
    const old = c.meshes[level], job = (c.building ??= this.job(c.items, level));
    if (!level && old && !job.at && job.shapes.every((p, i) => p === old.userData.shapes[i])) {
      old.userData.eye.copy(this.last);
      old.userData.scale = this.detailScale;
      c.building = undefined;
      return;
    }
    if (this.part(job, c.cx * SIZE, c.cz * SIZE, SIZE, c.box.min.y, c.box.max.y)) {
      if (old) this.scrap(old);
      c.meshes[level] = job.group;
      job.group.visible = c.shown === level;
      c.building = undefined;
    }
  }

  /** One mesh of all the given things at a detail level; its origin is the corner (ox, oz) of a square of `size` metres. */
  private merge(job: Job, end: number, ox: number, oz: number, size: number, low: number, high: number) {
    const t0 = performance.now(), { items, shapes } = job; let nv = 0, ni = 0;
    for (let j = job.at; j < end; j++) { const p = shapes[j]; nv += p.shade.length; ni += p.idx.length; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), tint = new Uint8Array(nv * 4), aux = new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, k = 0;
    for (let j = job.at; j < end; j++) {
      const it = items[j], p = shapes[j], n = p.shade.length, cs = Math.cos(it.turn), sn = Math.sin(it.turn), s = it.scale, sy = s * it.tall;
      const m = it.m, rock = p.rock ? 255 : 0, rich = Math.round(255 * (p.rock ? it.rich ?? 0.5 : it.skin ?? p.skin ?? 0)), lit = Math.round(255 * (p.lit ?? 0));
      for (let i = 0; i < n; i++) {
        const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2], q = (v + i) * 3, nx = p.nor[i * 3], ny = p.nor[i * 3 + 1] / it.tall, nz = p.nor[i * 3 + 2], L = m ? 1 : Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        if (m) {
          // the columns of m are orthogonal, so the same matrix turns the normal
          pos[q] = it.x + m[0] * x + m[3] * y + m[6] * z - ox; pos[q + 1] = it.y + m[1] * x + m[4] * y + m[7] * z; pos[q + 2] = it.z + m[2] * x + m[5] * y + m[8] * z - oz;
          const ax = (m[0] * nx + m[3] * ny + m[6] * nz) / s, ay = (m[1] * nx + m[4] * ny + m[7] * nz) / s, az = (m[2] * nx + m[5] * ny + m[8] * nz) / s, A = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
          nor[q] = ax / A; nor[q + 1] = ay / A; nor[q + 2] = az / A;
        } else {
          const wx = it.x + (x * cs + z * sn) * s, wz = it.z + (z * cs - x * sn) * s;
          pos[q] = wx - ox; pos[q + 1] = (p.drape ? this.habitat.ground(wx, wz) : it.y) + y * sy; pos[q + 2] = wz - oz;
          nor[q] = (nx * cs + nz * sn) / L; nor[q + 1] = ny / L; nor[q + 2] = (nz * cs - nx * sn) / L;
        }
        const sh = p.shade[i], t = p.tip[i], w = (v + i) * 4; aux[w] = rock; aux[w + 1] = rich; aux[w + 2] = lit; aux[w + 3] = m ? 255 : 0;
        tint[w] = Math.min(255, (it.body.r * sh * (1 - t) + it.tip.r * t) * 255); tint[w + 1] = Math.min(255, (it.body.g * sh * (1 - t) + it.tip.g * t) * 255); tint[w + 2] = Math.min(255, (it.body.b * sh * (1 - t) + it.tip.b * t) * 255);
        tint[w + 3] = Math.min(255, p.sway[i] * s * 255);
      }
      for (let i = 0; i < p.idx.length; i++) idx[k + i] = p.idx[i] + v;
      v += n; k += p.idx.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-2, low, -2), new THREE.Vector3(size + 2, high, size + 2)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(g, this.material);
    mesh.position.set(ox, 0, oz); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.updateMatrixWorld(true); mesh.castShadow = false; mesh.receiveShadow = false; mesh.layers.set(CAMERA_ONLY);
    mesh.userData.triangles = ni / 3;
    const ms = performance.now() - t0; this.info.built++; this.info.buildMs += ms; this.info.slowestMs = Math.max(this.info.slowestMs, ms); this.info.meshes++;
    return mesh;
  }

  private drop(k: number, c: Chunk) {
    for (const m of c.meshes) if (m) this.scrap(m);
    if (c.building) this.scrap(c.building.group);
    if (c.skin) { this.group.remove(c.skin); c.skin.geometry.dispose(); this.info.meshes--; }
    const bk = key(c.cx >> 1, c.cz >> 1), b = this.blocks.get(bk);
    if (b) { if (b.mesh) this.scrap(b.mesh); if (b.job) this.scrap(b.job.group); this.blocks.delete(bk); }
    this.chunks.delete(k);
  }

  /** Call every frame. `scale` multiplies the detail distances (quality tier times the magnification of the lens). */
  update(at: THREE.Vector3, scale: number, budget = 1) {
    let eye = at, reach = this.options.far;
    if (offline.on && offline.path.length) { // one place for the whole shot, and a circle that holds its whole way
      const p = offline.path, c = this.middle; c.set(0, 0, 0); for (const q of p) { c.x += q.x / p.length; c.z += q.z / p.length; } eye = c; // at the level of the sea: seen from high above, squares would be dropped and built again for ever
      for (const q of p) reach = Math.max(reach, this.options.far + Math.hypot(q.x - c.x, q.z - c.z));
    }
    const away = (b: THREE.Box3) => { if (!offline.on || !offline.path.length) return b.distanceToPoint(eye); let d = Infinity; for (const q of offline.path) d = Math.min(d, b.distanceToPoint(q as THREE.Vector3)); return d; };
    const o = this.options, far = reach, h = this.habitat;
    if (!this.pending && eye.distanceToSquared(this.last) < 1 && this.detailScale === scale) return;
    this.detailScale = scale;
    this.last.copy(eye); this.pending = false;
    // nothing grows on land: far from the sea there is nothing to do
    if (far <= 0 || h.offshore(eye.x, eye.z) < -far - SIZE || (eye.y > 400 && !offline.on)) { for (const c of this.chunks.values()) { if (c.skin) c.skin.visible = false; if (c.shown >= 0) { c.meshes[c.shown]!.visible = false; c.shown = -1; } } for (const b of this.blocks.values()) if (b.shown) b.mesh!.visible = b.shown = false; this.info.drawn = 0; return; }
    // whole blocks of 2 x 2 squares, so that every square has its three neighbours at hand
    const cx0 = Math.floor((eye.x - far) / SIZE) & ~1, cx1 = Math.floor((eye.x + far) / SIZE) | 1, cz0 = Math.floor((eye.z - far) / SIZE) & ~1, cz1 = Math.floor((eye.z + far) / SIZE) | 1;
    let drawn = 0, triangles = 0, planted = 0, skinD = Infinity, wantSkin = null as Chunk | null, wantChunk: Chunk | null = null, wantLevel = 0, wantBlock = -1, wantD = Infinity, blockD = Infinity, bx = 0, bz = 0;
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      let c = this.chunks.get(key(cx, cz));
      if (!c) { if (planted >= (offline.on ? 400 : 2)) { this.pending = true; continue; } planted++; c = this.chunk(cx, cz); }
      if (!c.items.length) { c.want = -2; continue; }
      const d = away(c.box); c.want = d > o.far ? -1 : d < o.near * scale ? 0 : d < o.mid * scale ? 1 : 2;
    }
    for (let z = cz0; z <= cz1; z += 2) for (let x = cx0; x <= cx1; x += 2) {
      const four = this.four; let known = true, far2 = false, near = false, ready = true, d = Infinity;
      for (let i = 0; i < 4; i++) { const c = (four[i] = this.chunks.get(key(x + (i & 1), z + (i >> 1)))); if (!c) { known = false; continue; } if (c.want === 2) far2 = true; if (c.want === 0 || c.want === 1) near = true; if (c.want >= 0) { d = Math.min(d, c.box.distanceToPoint(eye)); if (!c.meshes[c.want]) ready = false; } }
      const bk = key(x >> 1, z >> 1), b = this.blocks.get(bk);
      // all four far away: one mesh for the block. One of them near: each by itself, once all of those meshes exist
      const pure = known && far2 && !near, asBlock = !!b?.mesh && (pure || (known && near && !ready));
      if (pure && !b?.mesh && d < blockD) { blockD = d; wantBlock = bk; bx = x; bz = z; }
      if (b?.mesh && b.shown !== asBlock) { b.mesh.visible = b.shown = asBlock; }
      if (asBlock) { drawn++; triangles += b!.mesh!.userData.triangles; }
      for (let i = 0; i < 4; i++) {
        const c = four[i]; if (!c || c.want === -2) continue;
        // a block that is not built yet: keep what the square shows already
        let show = asBlock ? -1 : pure ? (c.meshes[2] ? 2 : c.meshes[1] ? 1 : c.meshes[0] ? 0 : -1) : c.want;
        // Refresh the near selection after a swim. Keep drawing the old
        // mesh until every part of its replacement is ready.
        if (c.want === 0 && c.meshes[0] && (c.building || c.meshes[0].userData.scale !== scale || c.meshes[0].userData.eye.distanceToSquared(eye) > 4)) {
          const priority = c.box.distanceToPoint(eye) + (c.building ? 0 : 1);
          if (priority < wantD) { wantD = priority; wantChunk = c; wantLevel = 0; }
        }
        if (!pure && c.want >= 0 && !c.meshes[c.want]) {
          if (d < wantD) { wantD = d; wantChunk = c; wantLevel = c.want; }
          // until the wanted level exists, show the nearest one that does
          if (!asBlock) show = [c.want + 1, c.want - 1, c.want + 2, c.want - 2].find((l) => l >= 0 && l < 3 && c.meshes[l]) ?? -1;
        }
        if (show !== c.shown) { if (c.shown >= 0 && c.meshes[c.shown]) c.meshes[c.shown]!.visible = false; if (show >= 0) c.meshes[show]!.visible = true; c.shown = show; }
        if (show >= 0) { drawn++; triangles += c.meshes[show]!.userData.triangles; }
        // the relief of the rock goes with the two near levels
        const close = c.want === 0 || c.want === 1;
        if (close && c.skin === undefined && this.skinMaterial && d < skinD) { skinD = d; wantSkin = c; }
        if (c.skin) { c.skin.visible = close; if (close) { drawn++; triangles += c.skin.userData.triangles; } }
      }
    }
    for (let n = 0; n < budget; n++) {
      if (wantSkin) { wantSkin.skin = this.skin(wantSkin); wantSkin = null; this.pending = true; }
      else if (wantChunk) { this.build(wantChunk, wantLevel); wantChunk = null; this.pending = true; }
      else if (wantBlock >= 0) {
        let b = this.blocks.get(wantBlock), low = Infinity, high = -Infinity;
        for (let i = 0; i < 4; i++) { const c = this.chunks.get(key(bx + (i & 1), bz + (i >> 1))); if (c?.items.length) { low = Math.min(low, c.box.min.y); high = Math.max(high, c.box.max.y); } }
        if (!b?.job) {
          const items: Item[] = [];
          for (let i = 0; i < 4; i++) { const c = this.chunks.get(key(bx + (i & 1), bz + (i >> 1))); if (c?.items.length) for (const it of c.items) items.push(it); }
          this.blocks.set(wantBlock, (b = { mesh: null, shown: false, x: bx * SIZE, z: bz * SIZE, job: this.job(items, 2) }));
        }
        if (this.part(b.job!, bx * SIZE, bz * SIZE, SIZE * 2, low, high)) { b.mesh = b.job!.group; b.job = undefined; }
        wantBlock = -1; this.pending = true;
      }
    }
    // what the loops above did not reach, because the range has shrunk (walking inland) or the eye was moved far: out of sight
    for (const c of this.chunks.values()) if ((c.shown >= 0 || c.skin?.visible) && c.box.distanceToPoint(eye) > far + 1) { if (c.skin) c.skin.visible = false; if (c.shown >= 0) { c.meshes[c.shown]!.visible = false; c.shown = -1; } }
    for (const b of this.blocks.values()) if (b.shown && b.mesh && Math.max(Math.abs(b.x + SIZE - eye.x), Math.abs(b.z + SIZE - eye.z)) > far + SIZE + 1) b.mesh.visible = b.shown = false;
    if (this.chunks.size > 400) for (const [k, c] of this.chunks) if (c.box.distanceToPoint(eye) > far + 3 * SIZE) this.drop(k, c);
    this.info.chunks = this.chunks.size; this.info.drawn = drawn; this.info.triangles = triangles;
  }
}
