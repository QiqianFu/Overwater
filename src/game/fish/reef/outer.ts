import * as THREE from 'three/webgpu';
import type { Habitat } from '../habitat';
import { KINDS, PALETTE, VARIANTS, type Kind, type Proto } from './forms';
import type { Item } from './reef';
import { relief, rockiness } from '../../../world/reef/slope';

const STEP = 1.05;
const hash = (i: number, j: number, seed: number) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

/** How a kind sits on the rock: how much it follows the surface instead of growing upright, how deep its foot is sunk, and its sizes. */
const HABIT: Partial<Record<Kind, { follow: number; sink: number; size: [number, number]; bracket?: boolean; fan?: boolean; flat?: number; skin?: number }>> = {
  boulder: { follow: 0.8, sink: 0.04, size: [0.35, 2.4] }, brain: { follow: 0.9, sink: 0.05, size: [0.35, 1.2], skin: 0.5 }, branching: { follow: 0.45, sink: 0.05, size: [0.5, 1.5] }, finger: { follow: 0.6, sink: 0.05, size: [0.3, 0.8] },
  tabletop: { follow: 0.4, sink: 0.07, size: [0.7, 2.6], flat: 0.78 }, plates: { follow: 0.15, sink: 0.1, size: [0.7, 1.9], bracket: true }, fan: { follow: 0.7, sink: 0.03, size: [0.5, 2.1], fan: true },
  soft: { follow: 0.92, sink: 0.04, size: [0.3, 0.95] }, whip: { follow: 0.55, sink: 0.02, size: [0.7, 2] }, barrel: { follow: 0.2, sink: 0.03, size: [0.45, 1.4], flat: 0.72 }, tubes: { follow: 0.6, sink: 0.03, size: [0.3, 0.85] },
  knob: { follow: 1, sink: 0.1, size: [0.5, 2.6] }, shelf: { follow: 0.12, sink: 0.16, size: [1.1, 3.4], bracket: true }, clam: { follow: 0.9, sink: 0.05, size: [0.35, 0.85] }, anemone: { follow: 0.9, sink: 0.02, size: [0.45, 0.7] },
  starfish: { follow: 1, sink: -0.01, size: [0.2, 0.34] }, cucumber: { follow: 1, sink: 0, size: [0.3, 0.5] },
};
/** What grows where, as weights: the crest, the upper wall, the deep wall, and in the shade of a hollow. */
const ZONES: Record<'crest' | 'upper' | 'deep' | 'shade', Partial<Record<Kind, number>>> = {
  crest: { tabletop: 2.4, branching: 3, boulder: 1.5, brain: 0.8, finger: 1.5, plates: 0.9, clam: 0.1, soft: 0.08 },
  upper: { plates: 3, boulder: 1.2, branching: 1.3, finger: 0.7, fan: 0.7, soft: 0.9, tubes: 0.6, whip: 0.25, tabletop: 1.3, brain: 0.4, clam: 0.05 },
  deep: { fan: 2.3, soft: 2, whip: 1.2, tubes: 1.1, barrel: 1, plates: 0.9, boulder: 0.5 },
  shade: { soft: 3, tubes: 1.6, fan: 1.2, whip: 0.6 },
};
const index = (k: Kind) => KINDS.indexOf(k);

/**
 * Plants a square of the outer reef: on the rock of the crest, the wall and the coral heads, each thing growing out of the
 * surface the way its kind does. Dense where the place is overgrown, stands of one kind next to bare stretches, a few giants.
 * Blocks and shelves of rock break the outline of the wall.
 */
export function plantOuter(h: Habitat, protos: Proto[][][], items: Item[], x0: number, z0: number, size: number, r: () => number, share = 1) {
  const rows = Math.round(size / STEP), up = new THREE.Vector3(), n = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), flat = new THREE.Vector3();
  const put = (kind: Kind, x: number, y: number, z: number, nx: number, ny: number, nz: number, big: number, rich: number, room: number, hang = false, lifted = 1) => {
    const hb = HABIT[kind]!, ki = index(kind), variant = Math.floor(r() * VARIANTS), p = protos[ki][variant][0], pal = PALETTE[kind][Math.floor(r() ** 1.8 * PALETTE[kind].length)]; // the palettes run from dull to bright, and bright is rare
    let s = (hb.size[0] + (hb.size[1] - hb.size[0]) * big) / (2 * p.radius), tall = 0.85 + 0.3 * r();
    n.set(nx, ny, nz); flat.set(nx, 0, nz); const steep = flat.length();
    if (hb.bracket) {
      // a bracket: level, its back in the wall, its front out over the water
      if (steep < 0.12) { const a = r() * 6.283; flat.set(Math.cos(a), 0, Math.sin(a)); } else flat.divideScalar(steep);
      Y.set(0, 1, 0).addScaledVector(n, hb.follow).normalize(); Z.copy(flat).addScaledVector(Y, -flat.dot(Y)).normalize(); X.crossVectors(Y, Z);
    } else {
      Y.set(0, hang ? -1 : 1, 0).multiplyScalar(1 - hb.follow).addScaledVector(n, hb.follow).normalize();
      if (hb.fan && steep > 0.15) {
        // a fan stands across the current, which runs along the wall
        Z.set(-nz, 0, nx).normalize(); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y); const a = (r() - 0.5) * 0.7, c = Math.cos(a), sn = Math.sin(a);
        up.copy(X); X.multiplyScalar(c).addScaledVector(Z, sn); Z.multiplyScalar(c).addScaledVector(up, -sn);
      } else { const a = r() * 6.283; up.set(Math.cos(a), 0.3, Math.sin(a)); X.crossVectors(Y, up).normalize(); Z.crossVectors(X, Y); }
    }
    // what would reach the surface stays low
    const height = p.height * s * tall * Math.abs(Y.y); if (!hang && height > room) { tall *= Math.max(0.55, room / height); if (p.height * s * tall * Math.abs(Y.y) > room) s *= room / (p.height * s * tall * Math.abs(Y.y)); }
    if (!hang) { const d = (0.04 + relief(x, y, z, ny)) * Math.min(1, lifted); x += nx * d; y += ny * d; z += nz * d; }
    const m = new Float32Array([X.x * s, X.y * s, X.z * s, Y.x * s * tall, Y.y * s * tall, Y.z * s * tall, Z.x * s, Z.y * s, Z.z * s]), vary = 0.8 + 0.4 * r(), sink = hb.sink * s;
    items.push({ kind: ki, variant, x: x - (hb.bracket ? Z.x : Y.x) * sink, y: y - (hb.bracket ? Z.y + 0.25 : Y.y) * sink, z: z - (hb.bracket ? Z.z : Y.z) * sink, scale: s, tall, turn: 0, m, rich, skin: hb.skin ?? p.skin ?? 0,
      top: hang ? 0 : Math.max(0, p.height * s * tall * Y.y + p.radius * s * 0.6 * Math.hypot(Y.x, Y.z)), body: new THREE.Color(pal[0]).convertLinearToSRGB().multiplyScalar(vary), tip: new THREE.Color(pal[1]).convertLinearToSRGB() });
  };
  const choose = (table: Partial<Record<Kind, number>>, ny: number, favourite: number, pick: number): Kind | null => {
    let total = 0; const list: [Kind, number][] = [];
    (Object.keys(table) as Kind[]).forEach((k, i) => {
      const hb = HABIT[k]!; if (hb.flat && ny < hb.flat) return; if (k === 'plates' && ny > 0.93) return;
      // a stand: around here one kind does much better than the others
      const w = table[k]! * (Math.floor(favourite * 8) === i % 8 ? 7 : 1); list.push([k, w]); total += w;
    });
    let t = pick * total; for (const [k, w] of list) { if ((t -= w) <= 0) return k; }
    return null;
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < rows; i++) {
    const x = x0 + ((i + 0.1 + 0.8 * r()) * size) / rows, z = z0 + ((j + 0.1 + 0.8 * r()) * size) / rows, grow = r(), pick = r(), big = r(), stone = r(), more = r();
    if (h.beyond(x, z) <= 1.5) continue;
    const y = h.surface(x, z), depth = -y, e = 0.7, dx = (h.surface(x + e, z) - h.surface(x - e, z)) / (2 * e), dz = (h.surface(x, z + e) - h.surface(x, z - e)) / (2 * e), L = Math.hypot(dx, 1, dz), nx = -dx / L, ny = 1 / L, nz = -dz / L;
    const rock = rockiness(h.rock(x, z), ny), rich = h.rich(x, z), dark = h.dark(x, z), roof = h.roof(x, z), room = depth - 0.35;
    if (roof && roof.under - y > 1.6 && more < 0.55) {
      // from the ceiling of a cave or an overhang hang soft corals and sponges
      const k = choose(ZONES.shade, 1, hash(Math.floor(x / 3.5), Math.floor(z / 3.5), 3), pick); if (k) put(k, x, roof.under + 0.3, z, nx * 0.3, -1, nz * 0.3, big * big * 0.7, rich, 9, true);
    }
    if (roof) {
      // the lip of a cave or an arch: blocks of rock hang over the opening and break its edge
      for (const [ex, ez] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const qx = x + ex * 1.2, qz = z + ez * 1.2, under = roof.under, top = roof.top; if (h.roof(qx, qz) || h.surface(qx, qz) > under - 0.8 || r() > 0.75) continue;
        put('knob', x - ex * 0.2, under + 0.35, z - ez * 0.2, ex * 0.5, -0.85, ez * 0.5, 0.1 + 0.25 * r(), rich, 9, true); void top;
      }
    }
    if (rock < 0.5) {
      // sand: now and then something that crawls
      if (depth < 26 && pick < 0.004) put(pick < 0.002 ? 'starfish' : 'cucumber', x, y, z, nx, ny, nz, big, rich, room, false, 0);
      continue;
    }
    if (h.lane(x, z)) continue;
    const tp = Math.min(1, (rock - 0.3) / 0.3), taper = tp * tp * (3 - 2 * tp);
    // rock that stands out of the wall: lumps anywhere, shelves where it is steep
    // around the mouth of a cave or an arch stand blocks that break its outline
    if (dark > 0.04 && dark < 0.6 && stone > 0.55) put('knob', x, y, z, nx, ny, nz, 0.25 + 0.5 * big, rich, room, false, taper);
    if (stone < (0.06 + 0.2 * (1 - ny)) * (depth > 13 ? 1.8 : 1) && depth > 2.2) put(ny < 0.66 && stone < 0.1 ? 'shelf' : 'knob', x, y, z, nx, ny, nz, big ** 2.2, rich, room, false, taper);
    const zone = dark > 0.35 ? ZONES.shade : depth < 4.6 && ny > 0.55 ? ZONES.crest : depth < 9.5 ? ZONES.upper : ZONES.deep;
    // on a wall the same square of the map holds more rock
    const tries = ny < 0.5 ? 3 : 2, cover = (0.03 + 0.92 * rich ** 1.65) * (depth < 4.6 ? 0.92 : depth < 13 ? 0.85 : 0.6) /* bare stretches barer, the rich places as they were */ * (dark > 0.35 ? 0.7 : 1) * share;
    for (let t = 0; t < tries; t++) {
      if ((t ? r() : grow) > cover) continue;
      // further candidates lie up and down the fall line from the first
      const off = t ? (r() - 0.5) * 1.6 : 0, side = t && ny > 0.75 ? (r() - 0.5) * 1.2 : 0, px = x + (nx / (Math.hypot(nx, nz) || 1)) * off + side, pz = z + (nz / (Math.hypot(nx, nz) || 1)) * off - side * 0.6, py = t ? h.surface(px, pz) : y;
      const k = choose(zone, ny, hash(Math.floor(px / 3.5), Math.floor(pz / 3.5), 3), t ? r() : pick); if (!k) continue;
      // most things are small, a few are giants; the deeper, the larger the fans
      const sz = (t ? r() : big) ** (t ? 3.4 : 2.4) * (k === 'fan' ? Math.min(1, 0.2 + depth / 20) : 1);
      put(k, px, py, pz, nx, ny, nz, sz, rich, -py - 0.35, false, taper);
    }
  }
}

/** A block of reef rock that stands upright on the bed at a point, `size` metres across; returns its height. */
export function stone(protos: Proto[][][], items: Item[], x: number, y: number, z: number, size: number, r: () => number) {
  const ki = index('knob'), variant = Math.floor(r() * VARIANTS), p = protos[ki][variant][0], s = size / (2 * p.radius), a = r() * 6.283, c = Math.cos(a) * s, sn = Math.sin(a) * s, shade = 0.85 + 0.15 * r();
  const tall = 0.5 + 0.15 * r();
  items.push({ kind: ki, variant, x, y: y - 0.08 * s, z, scale: s, tall, turn: 0, m: new Float32Array([c, 0, -sn, 0, s * tall, 0, sn, 0, c]), rich: 0.6, top: p.height * s * tall, body: new THREE.Color(shade, shade, shade), tip: new THREE.Color(shade, shade, shade) });
  return p.height * s * tall - 0.08 * s;
}
