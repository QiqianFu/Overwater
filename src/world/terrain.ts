import * as THREE from 'three/webgpu';
import { Fn, If, cameraPosition, color, float, mix, normalWorldGeometry, positionWorld, smoothstep, texture, vec2, vec3, cameraViewMatrix, vec4, positionView } from 'three/tsl';
import { day } from './daylight';
import type { Node } from 'three/webgpu';
import { CAMERA_ONLY } from './chunks';
import { bounds, signedDistance } from './geo';
import { CELL, buildCover, buildUse, type Heightfield } from './heightfield';
import type { Layout, P2 } from './layout';
import { DEBRIS, SAND_DETAIL, SAND_RELIEF, debrisTexture, noiseAt, sandDetailTexture, sandReliefTexture } from './noise';
import { depthTint, reefRock, rockQuality, rockShare } from './reef/rock';
import { surfaceDetail, type Tier } from './settings';
import { sea, ss, swashOnSandN } from './water/surf';

const TILE = 64 / CELL;

/** Splits the ground into 64 m tiles: 2 m cells on land and near the shore, up to 16 m in deep water. */
function tiles(f: Heightfield) {
  const tx = (f.nx - 1) / TILE, tz = (f.nz - 1) / TILE, steps = new Int32Array(tx * tz), reefy = new Uint8Array(tx * tz);
  for (let j = 0; j < tz; j++) for (let i = 0; i < tx; i++) {
    let near = Infinity, low = Infinity, high = -Infinity;
    for (let v = 0; v <= TILE; v += 4) for (let u = 0; u <= TILE; u += 4) {
      const k = (j * TILE + v) * f.nx + i * TILE + u;
      near = Math.min(near, -f.shore[k]); low = Math.min(low, f.height[k]); high = Math.max(high, f.height[k]);
    }
    // the outer reef has ledges and gullies a few metres wide: its tiles keep every cell
    // A deep cut in the reef flat needs the same rock and spacing on both sides of a tile seam.
    let outer = low < -7 && high > -3;
    for (let v = 0; v <= TILE && !outer; v += 2) for (let u = 0; u <= TILE; u += 2) { const k = (j * TILE + v) * f.nx + i * TILE + u, o = f.slope.out[k]; if (o > -3 && (o < 64 || f.slope.rock[k] > 0.02)) { outer = true; break; } }
    for (let v = 0; v <= TILE && !outer; v++) for (let u = 0; u <= TILE; u++) if (f.slope.shade[(j * TILE + v) * f.nx + i * TILE + u] > 0) { outer = true; break; } // a cave may reach back under the flat
    reefy[j * tx + i] = outer ? 1 : 0;
    steps[j * tx + i] = near < 16 || outer ? 1 : high < -20 ? 8 : 2;
  }
  const step = (i: number, j: number) => (i < 0 || j < 0 || i >= tx || j >= tz ? 0 : steps[j * tx + i]);
  const out: { g: THREE.BufferGeometry; reef: boolean }[] = [];
  for (let j = 0; j < tz; j++) for (let i = 0; i < tx; i++) {
    const s = step(i, j), n = TILE / s, pos = new Float32Array((n + 1) ** 2 * 3), nor = new Float32Array(pos.length), index: number[] = [];
    const h = (a: number, b: number) => f.height[Math.min(f.nz - 1, Math.max(0, b)) * f.nx + Math.min(f.nx - 1, Math.max(0, a))];
    const ox = i * TILE, oz = j * TILE;
    for (let v = 0; v <= n; v++) for (let u = 0; u <= n; u++) {
      const a = ox + u * s, b = oz + v * s, k = (v * (n + 1) + u) * 3;
      let y = h(a, b);
      // on a border shared with a coarser tile, follow the straight edge of that tile so that no gap opens
      const seam = (coarse: number, along: 'x' | 'z') => {
        const m = (along === 'x' ? u : v) * s, r = m % coarse;
        if (coarse <= s || !r) return;
        y = along === 'x' ? h(a - r, b) * (1 - r / coarse) + h(a - r + coarse, b) * (r / coarse) : h(a, b - r) * (1 - r / coarse) + h(a, b - r + coarse) * (r / coarse);
      };
      if (v === 0) seam(step(i, j - 1), 'x'); if (v === n) seam(step(i, j + 1), 'x');
      if (u === 0) seam(step(i - 1, j), 'z'); if (u === n) seam(step(i + 1, j), 'z');
      pos.set([f.x0 + a * CELL, y, f.z0 + b * CELL], k);
      const nx = (h(a - 1, b) - h(a + 1, b)) / (2 * CELL), nz = (h(a, b - 1) - h(a, b + 1)) / (2 * CELL), L = Math.hypot(nx, 1, nz);
      nor.set([nx / L, 1 / L, nz / L], k);
      if (u < n && v < n) { const p = v * (n + 1) + u, q = p + n + 1; index.push(p, q, p + 1, p + 1, q, q + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(index);
    out.push({ g, reef: !!reefy[j * tx + i] });
  }
  return out;
}

export interface Ground {
  group: THREE.Group;
  dive(under: boolean): void;
  /** Height of the bed in metres (negative under water) and reef cover, at a world x, z. */
  bed(p: Node<'vec2'>): Node<'vec2'>;
  /** Colour of the sea bed at a world x, z. */
  bedColor(p: Node<'vec2'>, reef: Node<'float'>, height: Node<'float'>): Node<'vec3'>;
  /** Darkens and dampens the sand around things that stand in it, such as tree trunks: x, z and radius in metres. */
  shadeAt(spots: { x: number; z: number; r: number }[], strength?: number, reach?: number): void;
  /** For the sea: the height grid, all four channels of its texture (height, reef, metres from the shoreline, berm), and the tiles that lie fully under water. */
  field: Heightfield; bedAll(p: Node<'vec2'>): Node<'vec4'>; sunken: THREE.Mesh[];
}

/** Ground height in metres under a world x, z, for other materials. Set when the ground is built. */
export const groundHeight: { at?: (p: Node<'vec2'>) => Node<'float'> } = {};
type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>;
/** The outer reef under a world x, z, for the material of what grows there: rock, how overgrown, height of the ceiling of a hollow (20 = none), how dark. */
export const reefZone: { at?: (p: Node<'vec2'>) => Node<'vec4'> } = {};

/**
 * Where the ground is cut away for pools that are sunk into it: distance to the nearest outline on a 0.25 m grid, as a
 * texture (0.5 = on the outline, more inside). A distance is linear along a straight edge, so the cut is sharp there.
 */
function holeMap(holes: P2[][]) {
  const S = 0.25, R = 1, b = bounds(holes.flat()), x0 = Math.floor(b.x0 - 2), z0 = Math.floor(b.z0 - 2), w = Math.ceil((b.x1 + 2 - x0) / S), h = Math.ceil((b.z1 + 2 - z0) / S), data = new Uint8Array(w * h);
  for (const o of holes) {
    const q = bounds(o);
    for (let j = Math.max(0, Math.floor((q.z0 - R - z0) / S)); j <= Math.min(h - 1, (q.z1 + R - z0) / S); j++) for (let i = Math.max(0, Math.floor((q.x0 - R - x0) / S)); i <= Math.min(w - 1, (q.x1 + R - x0) / S); i++) {
      const d = signedDistance(o, x0 + (i + 0.5) * S, z0 + (j + 0.5) * S), v = Math.round(Math.max(0, Math.min(1, 0.5 + d / (2 * R))) * 255);
      if (v > data[j * w + i]) data[j * w + i] = v;
    }
  }
  const map = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  return { map, x0, z0, w: w * S, h: h * S };
}

/** `holes`: outlines in the world inside which no ground is drawn, see src/world/pools.ts. */
export function buildGround(l: Layout, f: Heightfield, detail: Tier['surface'] | -1 = surfaceDetail(), holes: P2[][] = []): Ground {
  // height, reef cover, metres from the shoreline (positive on land) and metres from there to the crest of the berm
  const half = new Uint16Array(f.nx * f.nz * 4), H = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < f.nx * f.nz; i++) { half[i * 4] = H(f.height[i]); half[i * 4 + 1] = H(f.reef[i] * (1 - Math.max(0, Math.min(1, (f.slope.out[i] - 1) / 9)))); /* beyond the rim the rock of the outer reef takes over from the painted patches */ half[i * 4 + 2] = H(Math.max(-60, Math.min(120, f.shore[i]))); half[i * 4 + 3] = H(f.berm[i]); }
  const bedMap = new THREE.DataTexture(half, f.nx, f.nz, THREE.RGBAFormat, THREE.HalfFloatType);
  bedMap.minFilter = bedMap.magFilter = THREE.LinearFilter; bedMap.needsUpdate = true;
  const bedAll = (p: V2) => texture(bedMap, p.sub(vec2(f.x0, f.z0)).div(CELL).add(0.5).div(vec2(f.nx, f.nz)));
  const bed = (p: V2) => bedAll(p).rg as unknown as V2;
  groundHeight.at = (p) => bedAll(p).r as unknown as F;

  rockQuality.lite = detail === 0;
  // the outer reef: rock, how overgrown it is, the height of the ceiling where it is hollow, and how dark it is in there
  const zoneHalf = new Uint16Array(f.nx * f.nz * 4), sl = f.slope;
  for (let i = 0; i < f.nx * f.nz; i++) { zoneHalf[i * 4] = H(sl.rock[i]); zoneHalf[i * 4 + 1] = H(sl.rich[i]); zoneHalf[i * 4 + 2] = H(Math.min(20, sl.under[i])); zoneHalf[i * 4 + 3] = H(sl.shade[i]); }
  const zoneMap = new THREE.DataTexture(zoneHalf, f.nx, f.nz, THREE.RGBAFormat, THREE.HalfFloatType);
  zoneMap.minFilter = zoneMap.magFilter = THREE.LinearFilter; zoneMap.needsUpdate = true;
  const zoneAt = (p: V2) => texture(zoneMap, p.sub(vec2(f.x0, f.z0)).div(CELL).add(0.5).div(vec2(f.nx, f.nz)));
  reefZone.at = zoneAt as unknown as (p: Node<'vec2'>) => Node<'vec4'>;

  const c = buildCover(l), coverMap = new THREE.DataTexture(c.data, c.w, c.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  coverMap.minFilter = coverMap.magFilter = THREE.LinearFilter; coverMap.needsUpdate = true;
  const u = buildUse(l, f.pads), useHalf = new Uint16Array(u.data.length);
  for (let i = 0; i < u.data.length; i++) useHalf[i] = H(u.data[i]);
  const useMap = new THREE.DataTexture(useHalf, u.w, u.h, THREE.RGBAFormat, THREE.HalfFloatType);
  useMap.minFilter = useMap.magFilter = THREE.LinearFilter; useMap.needsUpdate = true;
  const shadeAt = (spots: { x: number; z: number; r: number }[], strength = 1, reach = 1.6) => {
    for (const t of spots) {
      const R = t.r + reach;
      for (let j = Math.max(0, Math.floor(t.z - R - c.z0)); j <= Math.min(c.h - 1, t.z + R - c.z0); j++) for (let i = Math.max(0, Math.floor(t.x - R - c.x0)); i <= Math.min(c.w - 1, t.x + R - c.x0); i++) {
        const k = (j * c.w + i) * 4 + 3, d = Math.hypot(c.x0 + i + 0.5 - t.x, c.z0 + j + 0.5 - t.z) - t.r;
        c.data[k] = Math.max(c.data[k], Math.round(200 * strength * Math.max(0, 1 - d / reach) ** 1.5));
      }
    }
    coverMap.needsUpdate = true;
  };

  const bedPlain = (p: Node<'vec2'>, reef: Node<'float'>, height: Node<'float'>) => {
    // every scale is turned by another angle, so that neither the grid of the noise nor its repeats line up
    const turned = (a: number) => vec2(p.x.mul(Math.cos(a)).sub(p.y.mul(Math.sin(a))), p.x.mul(Math.sin(a)).add(p.y.mul(Math.cos(a)))) as unknown as Node<'vec2'>;
    const big = noiseAt(turned(0.6), 1 / 97), small = noiseAt(turned(-0.45), 1 / 37, 0.37), fine = noiseAt(turned(1.1), 1 / 11.3, 0.71);
    const sand = mix(color(0xe9dfc8), color(0xf6efdf), big.g);
    // coral heads of about 1 to 9 m stand closer together where the cover is high; rubble between them darkens the sand
    const field = big.r.mul(0.3).add(small.r.mul(0.38)).add(fine.r.mul(0.32));
    const patch = smoothstep(-0.1, 0.1, field.sub(reef.mul(-0.44).add(0.83)));
    const rubble = smoothstep(0.15, 0.95, reef).mul(fine.g.mul(0.5).add(0.35));
    const coral = mix(color(0x3d4033), color(0x85805c), small.g);
    return mix(mix(sand, color(0x9d9470), rubble), coral, patch.mul(0.78).mul(smoothstep(-0.3, -0.7, height))) as unknown as Node<'vec3'>;
  };
  // seen from the air through the water, the rock of the outer reef is the same as for a diver, but for its relief
  const bedColor = (p: Node<'vec2'>, reef: Node<'float'>, height: Node<'float'>) => {
    const z = zoneAt(p);
    return mix(bedPlain(p, reef, height), reefRock(vec3(p.x, height, p.y), vec3(0, 1, 0), z.g, float(40), false).color, smoothstep(0.3, 0.7, z.r as unknown as F)) as unknown as Node<'vec3'>;
  };

  const p = positionWorld.xz as unknown as V2, y = positionWorld.y as unknown as F, away = positionView.z.negate() as unknown as F;
  const one = (v: unknown) => v as F;
  const near = noiseAt(p, 1 / 3.1), far = noiseAt(p, 1 / 23, 0.2);
  const cover = texture(coverMap, p.sub(vec2(c.x0, c.z0)).div(vec2(c.w, c.h)));
  const bare = detail < 0, flat = vec4(0.5, 0.5, 0.5, 0.5);
  const use = bare ? vec4(0, 12, 0, 0) : texture(useMap, p.sub(vec2(u.x0, u.z0)).div(vec2(u.w, u.h)));
  const b = bedAll(p), shore = one(bare ? float(40) : b.b), crest = one(b.a);
  const relief = bare ? flat : texture(sandReliefTexture(), vec2(p.x.mul(0.966).add(p.y.mul(0.259)), p.y.mul(0.966).sub(p.x.mul(0.259))).div(SAND_RELIEF.size));
  const fineSand = bare ? flat : texture(sandDetailTexture(), p.div(SAND_DETAIL.size));
  const rough = near.r.sub(0.5).mul(1.1).add(far.g.sub(0.5).mul(1.2)); // metres by which natural edges wander
  const metres = (v: Node<'float'>) => v.mul(255).sub(128).div(16);
  const bell = (v: F, width: number) => one(v.div(width).mul(v.div(width)).negate().exp());
  const land = one(smoothstep(-0.12, 0, y));
  const pathIn = metres(one(cover.r));
  const inVeg = one(smoothstep(-1.2, 3.5, metres(one(cover.b)).add(rough.mul(2.2))));
  const sandPath = one(smoothstep(-0.35, 0.35, pathIn.add(rough.mul(0.35))));
  const paved = one(smoothstep(-0.06, 0.06, metres(one(cover.g))));
  const shade = one(cover.a), wall = one(use.g);

  // zones up the beach: washed and glossy, damp and firm up to where the last tide reached, then loose and dry
  // The swash: sand that the sheet of the last waves covered is dark, shines while the film drains, and dries within seconds;
  // each wave strands a line of foam at its highest reach. Sand at and below the mean sea level never dries.
  const swash = bare ? vec4(0, 0, 0, 0) : swashOnSandN(y, p, near.r.sub(0.5).mul(0.05).add(one(fineSand.a).sub(0.5).mul(0.02))) as Node<'vec4'>;
  const soaked = one(swash.x).oneMinus().pow(3).oneMinus(), film = one(swash.y);
  const wet = one(ss(0.07, -0.03, y.add(near.r.mul(0.05))).max(soaked));
  const dampEdge = crest.mul(0.42).add(0.7).add(rough.mul(0.5));
  const dry = one(smoothstep(-0.16, 0.2, shore.sub(dampEdge)).mul(shade.mul(-0.35).add(1)));
  const wrackAt = shore.sub(crest.sub(1.0).add(rough.mul(0.42)));
  // the last high tide left one broken line of debris; an older, fainter one lies higher up from a spring tide
  const gaps = one(smoothstep(0.36, 0.56, far.b)), gaps2 = one(smoothstep(0.5, 0.68, one(relief.a)));
  const wrack = one(bell(wrackAt, 0.4).mul(gaps).add(bell(one(wrackAt.sub(2.6).sub(rough.mul(0.5))), 0.5).mul(gaps2).mul(0.5)).min(1).mul(smoothstep(1.5, 2.5, crest)).mul(dry));
  // feet: around furniture, doors and pier ends, on the paths, and along the firm sand above the water
  const stroll = bell(one(shore.sub(dampEdge).sub(0.9)), 1.3).mul(0.55);
  const trodden = one(smoothstep(0.22, 0.7, one(use.r).max(sandPath.mul(0.85)).max(stroll).add(far.r.sub(0.5).mul(0.45)).add(one(relief.a).sub(0.5).mul(0.3))).mul(paved.oneMinus()).mul(land));
  const ruts = one(sandPath.mul(bell(one(pathIn.sub(0.72)), 0.16)));
  // the gardeners rake the sand in front of guest rooms; lines run along the front of the house
  const rakeLength = one(use.ba.length()), rakeDir = use.ba.div(rakeLength.max(0.001)) as unknown as V2;
  const kept = one(smoothstep(0.6, 0.95, rakeLength).mul(smoothstep(0.1, 0.6, wall)).mul(sandPath.oneMinus()).mul(land));
  const raked = one(kept.mul(trodden.mul(0.75).oneMinus()).mul(smoothstep(0.26, 0.38, far.b.add(one(relief.a).mul(0.4)))).mul(dry));
  const tine = one(p.dot(rakeDir).div(0.036)), pass = one(p.dot(rakeDir).div(0.43).add(near.g.mul(0.5)));
  const tineSeen = one(smoothstep(0.55, 0.18, tine.fwidth()).mul(raked)), passSeen = one(smoothstep(0.5, 0.15, pass.fwidth()).mul(raked));
  const tineWave = tine.mul(6.2832), passWave = pass.mul(6.2832);
  const rippled = one(dry.mul(inVeg.oneMinus()).mul(kept.oneMinus()).mul(trodden.oneMinus()).mul(raked.oneMinus()).mul(sandPath.oneMinus()).mul(smoothstep(0.44, 0.62, far.g.mul(0.6).add(one(relief.a).mul(0.6)))).mul(land));
  const loose = one(dry.mul(0.75).add(0.25).mul(sandPath.mul(-0.6).add(1)).mul(paved.oneMinus()).mul(land));

  let beach = mix(color(0xe3d8c2), color(0xf3ecdd), far.r.mul(0.7).add(near.g.mul(0.3))).mul(near.a.mul(0.12).add(0.74)) as unknown as V3;
  beach = beach.mul(one(relief.b).sub(0.5).mul(0.32).mul(loose).add(1)) as unknown as V3; // dishes collect darker, coarser grains
  const damp = beach.mul(vec3(0.83, 0.77, 0.67)) as unknown as V3;
  // leaf litter and shaded soil under the canopy
  const litter = mix(color(0x8f7c5c), color(0xc9b790), near.r.mul(0.5).add(far.g.mul(0.5))).mul(near.a.mul(0.5).add(0.72));
  // bricks in a running bond, faded out before they become too small to resolve
  const brick = p.mul(vec2(5, 10)), row = brick.y.floor().mod(2).mul(0.5);
  const joint = vec2(brick.x.add(row).fract(), brick.y.fract()).sub(0.5).abs();
  const seam = smoothstep(0.4, 0.47, joint.x.max(joint.y)).mul(smoothstep(26, 8, away));
  const paving = mix(color(0xb9a68c), color(0xd3c3a8), near.g).mul(seam.mul(-0.35).add(1));
  let ground = mix(damp, beach, dry) as unknown as V3;
  ground = ground.mul(trodden.mul(-0.05).add(1)).mul(tineWave.sin().mul(tineSeen).mul(0.035).add(1)).mul(passWave.sin().mul(passSeen).mul(0.02).add(1)) as unknown as V3;
  ground = mix(ground, beach.mul(1.03), smoothstep(0.9, 0.05, wall).mul(smoothstep(-0.3, 0, wall)).mul(0.6)) as unknown as V3; // clean sand blown against walls
  ground = mix(ground, litter, inVeg.mul(0.9).mul(kept.mul(-0.85).add(1))) as unknown as V3;
  ground = mix(ground, beach.mul(vec3(0.93, 0.9, 0.85)), sandPath.mul(0.8)).mul(ruts.mul(-0.11).add(1)) as unknown as V3;
  ground = ground.mul(shade.mul(-0.2).add(1)).mul(wrack.mul(near.a.mul(0.6).add(0.5)).mul(-0.13).add(1)) as unknown as V3;
  let glint: F = float(0) as unknown as F, grainTilt = near.rg.sub(0.5).mul(0.2).mul(smoothstep(70, 10, away)) as unknown as V2;
  if (detail > 0) {
    // what the tide and the trees have dropped: thick along the wrack line, thin elsewhere, leaves under the canopy
    const bits = texture(debrisTexture(), vec2(p.x.mul(0.891).sub(p.y.mul(0.454)), p.y.mul(0.891).add(p.x.mul(0.454))).div(DEBRIS.size));
    const hollow = one(smoothstep(0.5, 0.36, one(relief.b)));
    const share = wrack.mul(0.9)
      .add(dry.mul(inVeg.oneMinus()).mul(hollow.mul(0.07).add(0.008)))
      .add(inVeg.mul(hollow.mul(0.3).add(0.1))).add(shade.mul(0.2))
      .mul(sandPath.mul(-0.85).add(1)).mul(smoothstep(0.5, 0.08, one(use.r)).mul(0.92).add(0.08)).mul(kept.mul(-0.95).add(1))
      .add(dry.oneMinus().mul(0.002)).min(0.9); // the swash zone is washed clean, but for a rare shell
    ground = mix(ground, bits.rgb, smoothstep(share.oneMinus().mul(0.5), share.oneMinus(), one(bits.a)).mul(smoothstep(0.004, 0.03, one(bits.a))).mul(smoothstep(60, 20, away)).mul(land)) as unknown as V3;
    // single grains: a little colour each, and here and there a flat face that flashes in the sun
    const grain = noiseAt(vec2(p.x.mul(0.81).add(p.y.mul(0.59)), p.y.mul(0.81).sub(p.x.mul(0.59))) as unknown as V2, 1 / 0.83, 0.3), close = one(smoothstep(9, 1.5, away).mul(loose));
    ground = ground.mul(one(grain.a).sub(0.5).mul(0.16).mul(close).add(1)) as unknown as V3;
    glint = one(smoothstep(0.84, 0.92, one(grain.a)).mul(close).mul(dry));
    grainTilt = grainTilt.add(grain.rg.sub(0.5).mul(glint.mul(1.5).add(close.mul(0.25)))) as unknown as V2;
  }
  ground = mix(ground, paving, paved) as unknown as V3;
  ground = ground.mul(wet.mul(-0.28).add(1)) as unknown as V3;
  // foam left at the top of each run-up, breaking into bubbles as it soaks in
  ground = mix(ground, vec3(0.9, 0.91, 0.9), ss(0.25, 0.75, one(swash.z).mul(one(near.a).mul(0.7).add(far.r.mul(0.5)))).mul(0.75)) as unknown as V3;
  // under water the waves focus the sunlight into a moving net
  const caustics = Fn(() => (sea.caustics ? sea.caustics(positionWorld, away) : vec3(1)))() as V3;
  /** `rocky`: with the rock of the outer reef, for the tiles and the lids of hollows there; the other tiles pay nothing for it. */
  const cut = holes.length ? holeMap(holes) : null;
  const make = (rocky: boolean, holed = false) => {
  let bedC = bedPlain(p, b.g as unknown as Node<'float'>, y), rockTilt: V3 | null = null, sandy: F = float(0) as unknown as F;
  if (rocky) {
    const zone = zoneAt(p), rk = reefRock(positionWorld, normalWorldGeometry, zone.g, away);
    // rock shows where the reef is rock and on everything steep in it; its pits make the edge of the sand ragged
    const w = one(rockShare(zone.r, normalWorldGeometry.y, rk.shadeTex, rk.wander));
    const dark = one(one(zone.a).mul(one(zone.b).add(0.25).sub(y).mul(2).clamp(0, 1)).mul(-0.8).add(1));
    bedC = mix(bedC, rk.color, w).mul(depthTint(vec3(positionWorld.x, y.add(2.5).min(0), positionWorld.z), away)).mul(dark) as unknown as V3;
    rockTilt = (rk.bump as V3).mul(w) as unknown as V3; sandy = one(w.oneMinus().mul(land.oneMinus()));
  }
  // on a wall the net of light would smear into long streaks: it fades there
  const albedo = mix(bedC.mul(rocky ? mix(vec3(1), caustics, smoothstep(0.3, 0.75, normalWorldGeometry.y)) : caustics), ground, land);

  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  m.colorNode = albedo; const gloss = mix(mix(mix(float(0.8), float(0.95), dry), float(0.32), glint).mul(wet.mul(-0.45).add(1)), float(0.1), film);
  m.roughnessNode = rocky ? mix(float(1), gloss, land) : gloss; // nothing glints on the bed of the outer reef
  // slopes of everything smaller than the height grid; each texture flattens by itself in the distance
  const slope = relief.rg.sub(0.5).mul(2 * SAND_RELIEF.range * 3).mul(loose)
    .add(fineSand.rg.sub(0.5).mul(2 * SAND_DETAIL.range * 3).mul(rippled))
    .add(fineSand.ba.sub(0.5).mul(2 * SAND_DETAIL.range * 1.8).mul(trodden).mul(dry.mul(0.45).add(0.55)).mul(ruts.oneMinus()))
    .add(rakeDir.mul(tineWave.cos().mul(tineSeen).mul(0.45).add(passWave.cos().mul(passSeen).mul(0.12))))
    .add(grainTilt);
  // a film of water fills the relief of the sand and shows its own level surface, which mirrors the sky
  // under water the sand of the outer reef lies in ripples and low mounds
  const bedSlope = rocky ? slope.add(fineSand.rg.sub(0.5).mul(2 * SAND_DETAIL.range * 2.2).add(relief.rg.sub(0.5).mul(2 * SAND_RELIEF.range * 2.5)).mul(sandy).mul(smoothstep(45, 6, away))) : slope;
  // Under water and in low light the regular ripples of the sand stand out as fine stripes through the surface, which no
  // eye sees at night: they flatten there as the light goes. At noon the factor is exactly 1.
  const dim = float(1).sub(smoothstep(0, -0.12, positionWorld.y).mul(float(1).sub(day.daylight)).mul(0.8));
  const flatN = normalWorldGeometry.add(vec3(bedSlope.x, 0, bedSlope.y).mul(film.mul(-0.8).add(1)).mul(dim));
  const n = (rockTilt ? flatN.add(rockTilt) : flatN).normalize();
  m.normalNode = cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize();
  m.emissiveNode = Fn(() => {
    const glow = vec3(0).toVar();
    If(film.greaterThan(0.01), () => {
      const view = cameraPosition.sub(positionWorld).normalize(), bounce = view.negate().reflect(n);
      const skyward = vec3(bounce.x, bounce.y.abs().max(0.03), bounce.z).normalize() as unknown as V3;
      if (sea.sky) glow.assign(sea.sky(skyward).mul(float(1).sub(view.dot(n).clamp(0, 1)).pow(5).mul(0.94).add(0.06)).mul(film).mul(0.8));
    });
    // in the shade of a building the bed is still lit by the water around it
    if (sea.ambient) glow.addAssign(albedo.mul(sea.ambient(positionWorld)));
    return glow;
  })();
  if (holed && cut && !rocky) m.maskNode = texture(cut.map, p.sub(vec2(cut.x0, cut.z0)).div(vec2(cut.w, cut.h))).r.lessThan(0.5) as unknown as typeof m.maskNode;
  // The material of the outer reef already reads as many textures as a shader may. Where one of its tiles holds a pool, the
  // few outlines there are tested edge by edge instead: a point is inside when a line from it crosses the outline an odd number of times.
  if (holed && rocky) m.maskNode = Fn(() => {
    const crossings = float(0).toVar();
    for (const o of rockyHoles) {
      const q = bounds(o);
      If(p.x.greaterThan(q.x0).and(p.x.lessThan(q.x1)).and(p.y.greaterThan(q.z0)).and(p.y.lessThan(q.z1)), () => {
        o.forEach(([ax, az], i) => {
          const [bx, bz] = o[(i + 1) % o.length]; if (Math.abs(bz - az) < 1e-6) return;
          crossings.addAssign(p.y.sub(az).mul(p.y.sub(bz)).lessThan(0).and(p.x.lessThan(p.y.sub(az).mul((bx - ax) / (bz - az)).add(ax))).select(float(1), float(0)));
        });
      });
    }
    return crossings.mod(2).lessThan(0.5);
  })() as unknown as typeof m.maskNode;
  return m;
  };
  let holedReef: THREE.MeshStandardNodeMaterial | null = null; const rockyHoles: P2[][] = [];
  const m = make(false), reefM = make(true), holedM = cut ? make(false, true) : m, spans = holes.map((o) => bounds(o));

  const group = new THREE.Group();
  const sunken: THREE.Mesh[] = [];
  // the rock over caves and under overhangs: the old surface on top, a ceiling below
  for (const lid of f.slope.lids) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(lid.position, 3)); g.setIndex(new THREE.BufferAttribute(lid.index, 1)); g.computeVertexNormals(); g.computeBoundingBox();
    const mesh = new THREE.Mesh(g, reefM); mesh.matrixAutoUpdate = false; mesh.layers.set(CAMERA_ONLY); mesh.name = 'reef lid'; group.add(mesh); sunken.push(mesh);
  }
  // only the tiles that hold a pool pay for looking up where it is
  const all = tiles(f).map(({ g, reef }) => {
    g.computeBoundingBox(); const box = g.boundingBox!;
    const here = holes.filter((_, i) => { const q = spans[i]; return q.x1 > box.min.x - 0.5 && q.x0 < box.max.x + 0.5 && q.z1 > box.min.z - 0.5 && q.z0 < box.max.z + 0.5; });
    if (reef) for (const o of here) if (!rockyHoles.includes(o)) rockyHoles.push(o);
    return { g, reef, holed: here.length > 0 };
  });
  for (const { g, reef, holed } of all) {
    const mesh = new THREE.Mesh(g, holed ? (reef ? (holedReef ??= make(true, true)) : holedM) : reef ? reefM : m); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; group.add(mesh);
    if (g.boundingBox!.max.y < -0.05) { mesh.layers.set(CAMERA_ONLY); sunken.push(mesh); }
  }
  // the sea is opaque from above, so tiles that lie fully under it are drawn only for a diver
  const dive = (under: boolean) => { if (sunken.length && sunken[0].visible !== under) for (const s of sunken) s.visible = under; };
  return { group, dive, bed, bedColor, shadeAt, field: f, bedAll: bedAll as unknown as Ground['bedAll'], sunken };
}
