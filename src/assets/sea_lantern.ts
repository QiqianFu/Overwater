import { Kit, type AssetMeta, type Detail, type V3 } from './kit';
import { hallZ, hallTables, deckTables, tableTop, clothTop, counter } from './details/dinner_shared/layout';
import { rng } from '../spike/geometry';
import { board, letters, gold } from './signs/board';
import { NAMES } from '../world/names';

export const meta: AssetMeta = { footprint: [27, 26.6], height: 10.1, overwater: true };
// All decks, entrance landing and dining floor y = 1.70. Hall centre z = -3.25.

const trim = 0x502e25, teak = 0x935f44, deck = 0x9e775e, bronze = 0x342e2c;
const shingle = 0x79716e, pile = 0x694a39, glass = 0x234249;
const octant = Math.PI / 4, slope = Math.tan(octant / 2);
const mix = (a: V3, b: V3, t: number): V3 =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function build(detail: Detail) {
  const k = new Kit(), near = detail === 2, random = rng(611);
  const tone = (base: number, spread = 8) => base + Math.round((random() * 2 - 1) * spread) * 0x010101;

  // The two ends of a distant upright are hidden in the deck, sea or lintel.
  function upright(base: V3, width: number, height: number, angle: number, color: number) {
    const [x, y, z] = base;
    if (detail) {
      k.box([width, height, width], [x, y + height / 2, z], 'wood', color, angle);
      return;
    }
    const p = (i: number, h: number): V3 => {
      const t = angle + i * Math.PI * 2 / 3;
      return [x + width * 0.7 * Math.sin(t), y + h, z + width * 0.7 * Math.cos(t)];
    };
    for (let i = 0; i < 3; i++) k.face([p(i, 0), p(i + 1, 0), p(i + 1, height), p(i, height)], 'wood', color);
  }

  // Each facade has its own tangent (x) and outward normal (z).
  for (let i = 0; i < 8; i++) {
    const a = i * octant, c = Math.cos(a), s = Math.sin(a);
    const point = (x: number, y: number, z: number): V3 => [c * x + s * z, y, c * z - s * x];
    const left = (r: number, y: number) => point(-r * slope, y, r);
    const right = (r: number, y: number) => point(r * slope, y, r);
    const dining = i === 0 || i === 1 || i === 7, entry = i === 4;

    // Shakes are laid in short, staggered courses right up to the hip caps.
    const apex: V3 = [0, 10.09, 0], l = left(8.34, 4.98), r = right(8.34, 4.98);
    const rows = near ? 21 : 1;
    for (let j = 0; j < rows; j++) {
      const p = mix(l, apex, j / rows), q = mix(r, apex, j / rows);
      const u = mix(l, apex, (j + 1) / rows), v = mix(r, apex, (j + 1) / rows);
      const n = near ? Math.max(1, Math.round(9 * (1 - j / rows))) : 1;
      const color = tone(shingle, near ? 7 : 3);
      let last = 0;
      for (let b = 1; b <= n; b++) {
        const t = b === n ? 1 : (b + random() * 0.5 - 0.25) / n;
        const tile = [mix(p, q, last), mix(p, q, t), mix(u, v, t)];
        if (j < rows - 1) tile.push(mix(u, v, last));
        k.face(tile, 'wood', near ? tone(color, 11) : color);
        last = t;
      }
    }
    const under = left(8.34, 4.73), end = right(8.34, 4.73);
    k.face([under, end, r, l], 'wood', trim);
    const peak: V3 = [0, 9.84, 0];
    k.face([end, under, peak], 'wood', tone(0x995e3e));
    if (detail) {
      k.beam(l, mix(l, apex, 0.994), 0.137, 0.082, 'wood', 0x71665e);
      k.beam(point(-3.44, 4.92, 8.35), point(3.44, 4.92, 8.35), 0.063, 0.066, 'wood', 0x936047);
      k.beam(under, mix(under, peak, 0.987), 0.19, 0.27, 'wood', trim);
    }
    if (near) {
      for (let j = -2; j <= 2; j++) {
        const foot = point(j * 1.15, 4.71, 8.34);
        k.beam(foot, mix(foot, peak, 0.87), 0.092, 0.16, 'wood', tone(0x693826));
      }
      for (const d of [3.15, 5.4, 7.34]) {
        const y = 9.84 - d * 5.11 / 8.34 - 0.085;
        k.beam(point(-d * slope + 0.048, y, d), point(d * slope - 0.048, y, d), 0.15, 0.16, 'wood', trim);
      }
    }

    // The narrow walk around the glazed hall has a pale tiled edge.
    k.face([left(9, 1.4), right(9, 1.4), right(9, 1.7), left(9, 1.7)], 'stone', 0xd5bf9e);
    k.face([right(9, 1.4), left(9, 1.4), [0, 1.4, 0]], 'wood', trim);
    if (!near) {
      k.face([left(9, 1.7), right(9, 1.7), right(7.25, 1.7), left(7.25, 1.7)], 'stone', 0xe2ceac);
      k.face([left(7.25, 1.7), right(7.25, 1.7), [0, 1.7, 0]], 'wood', 0xad7653);
    } else {
      for (let m = 0; m < 3; m++) {
        const outer = 9 - m * (1.75 / 3), inner = outer - (1.75 / 3);
        for (let j = 0; j < 10; j++) {
          const x = slope * (j / 5 - 1), y = x + slope / 5;
          k.face([point(outer * x, 1.7, outer), point(outer * y, 1.7, outer), point(inner * y, 1.7, inner),
            point(inner * x, 1.7, inner)], 'stone', tone(0xe3cfae, 5));
        }
      }
    }
    if (detail || i % 2 === 0) {
      const [x, , z] = left(8.26, -3);
      if (near) {
        upright([x, -3, z], 0.32, 4.44, a, pile);
        upright(point(0, -3, 8.54), 0.29, 4.43, a, pile);
        k.beam(point(-3.348, 1.29, 8.27), point(3.348, 1.29, 8.27), 0.282, 0.26, 'wood', trim);
        for (const sign of [-1, 1])
          k.beam(point(sign * 3.38, -0.47, 8.27), point(0, 1.29, 8.54), 0.135, 0.15, 'wood', pile);
      } else upright([x, -3, z], 0.34, 4.44, a, pile);
    }

    const half = 7.34 * slope;
    if (!detail) {
      for (const [lo, hi] of entry || dining ? [[-half, -1], [1, half]] : [[-half, half]]) {
        k.face([point(lo, 1.7, 7.34), point(hi, 1.7, 7.34), point(hi, 5.39, 7.34), point(lo, 5.39, 7.34)], 'glass', 0x374544);
      }
      const w = 8.91 * slope, gap = entry ? 1.27 : dining ? 0.915 : 0;
      for (const [l, r] of (gap ? [[-w, -gap], [gap, w]] : [[-w, w]])) {
        k.face([point(l, 2.58, 8.91), point(r, 2.58, 8.91), point(r, 2.76, 8.91), point(l, 2.76, 8.91)], 'wood', trim);
        k.face([point(r, 2.58, 8.84), point(l, 2.58, 8.84), point(l, 2.76, 8.84), point(r, 2.76, 8.84)], 'wood', trim);
      }
      k.face([point(-w, 1.7, 8.91), point(-w + 0.14, 1.7, 8.91), point(-w + 0.14, 2.58, 8.91), point(-w, 2.58, 8.91)], 'wood', trim);
      continue;
    }
    // Glass is opaque in the shared shader. Represent the clear panes by their
    // reflective edges, bottom panels and transoms, keeping the view through.
    const opening = entry || dining;
    const bay = half / 3;
    k.box([0.24, 3.69, 0.24], left(7.34, 3.54), 'wood', teak, a - octant / 2);
    k.box([half * 2 - 0.119, 0.16, 0.22], point(0, 5.26, 7.34), 'wood', trim, a);
    k.box([half * 2 - 0.14, 0.14, 0.193], point(0, 4.25, 7.35), 'wood', trim, a);
    for (let j = -2; j <= 2; j++) {
      if (opening && !j) continue;
      k.box([0.112, 3.52, 0.148], point(j * bay, 3.46, 7.35), 'wood', sidingColor(j), a);
    }
    // Spans between the jambs. The thresholds are completely flush.
    for (const [l, r] of opening ? [[-half, -bay], [bay, half]] : [[-half, half]]) {
      k.box([r - l - 0.087, 0.129, 0.179], point((l + r) / 2, 1.77, 7.34), 'wood', trim, a);
      k.box([r - l - 0.064, 0.53, 0.042], point((l + r) / 2, 2.093, 7.34), 'glass', glass, a);
      if (near) k.box([r - l - 0.074, 0.08, 0.11], point((l + r) / 2, 2.36, 7.34), 'wood', teak, a);
    }
    k.box([half * 2 - 0.15, 0.9, 0.048], point(0, 4.75, 7.34), 'glass', 0x395457, a);
    if (near) {
      k.box([half * 2 - 0.133, 0.077, 0.118], point(0, 4.777, 7.342), 'wood', teak, a);
      for (let j = -3; j < 3; j++) {
        if (opening && (j === -1 || j === 0)) continue;
        const x = j * bay + 0.05;
        k.box([0.067, 1.751, 0.023], point(x + 0.031, 3.265, 7.34), 'glass', 0x749396, a);
      }
    }
    if (opening) for (const sign of [-1, 1]) {
      const x = sign * bay;
      k.box([0.047, 2.32, 0.91], point(x, 2.977, 7.872), 'glass', 0x355860, a);
      for (const y of [1.8, 4.117])
        k.box([0.096, 0.114, 0.985], point(x, y, 7.882), 'wood', trim, a);
      k.box([0.101, 2.424, 0.098], point(x, 2.957, 8.33), 'wood', teak, a);
      if (near) {
        k.box([0.036, 0.498, 0.038], point(x - sign * 0.109, 2.79, 8.224), 'metal', 0xe4ac67, a);
        for (const y of [2.57, 3.01])
          k.box([0.11, 0.03, 0.032], point(x - sign * 0.06, y, 8.224), 'metal', 0xba8754, a);
      }
    }

    // Leave openings in the rail at each of the four walkways.
    const w = 8.91 * slope, gap = entry ? 1.27 : dining ? 0.915 : 0;
    const spans = gap ? [[-w, -gap], [gap, w]] : [[-w, w]];
    k.box([0.115, 1.043, 0.115], left(8.91, 2.214), 'wood', trim, a - octant / 2);
    for (const [l, r] of spans) {
      const n = near ? Math.ceil((r - l) / 1.49) : 1;
      for (let j = 0; j <= n; j++) {
        if ((j === 0 && l === -w) || (j === n && r === w)) continue;
        k.box([0.1, 1.032, 0.1], point(l + (r - l) * j / n, 2.205, 8.91), 'wood', sidingColor(j), a);
      }
      for (const y of (near ? [1.916, 2.115, 2.314, 2.513, 2.718] : [2.12, 2.718])) {
        const cap = y > 2.7;
        k.box([r - l - 0.068, cap?0.084: 0.049, cap?0.142: 0.068], point((l + r) / 2, y, 8.91), 'wood', cap?trim: teak, a);
      }
    }
  }
  function sidingColor(i: number) { return i % 2 === 0 ? 0x794630 : 0x623626; }

  // Bridge planking runs across the path, with fine dark caulking at each joint.
  function boards(a: number, w: number, start: number, end: number) {
    const pos = (x: number, y: number, z: number): V3 =>
      [Math.cos(a) * x + Math.sin(a) * z, y, Math.cos(a) * z - Math.sin(a) * x];
    const n = near ? Math.round((end - start) / 0.157) : 1;
    if (!detail && start === 9) {
      // At distance the bridge ends disappear into the landings.
      const r = w / 2;
      k.face([pos(-r, 1.7, end), pos(r, 1.7, end), pos(r, 1.7, start), pos(-r, 1.7, start)], 'wood', deck);
      for (const x of [-r, r]) {
        const edge = [pos(x, 1.39, end), pos(x, 1.39, start), pos(x, 1.7, start), pos(x, 1.7, end)];
        k.face(x > 0 ? edge : edge.reverse(), 'wood', trim);
      }
      return;
    }
    if (!near) {
      k.box([w, 0.31, end - start], pos(0, 1.545, (start + end) / 2), 'wood', deck, a);
      return;
    }
    k.box([w, 0.28, end - start], pos(0, 1.53, (start + end) / 2), 'wood', trim, a);
    const d = (end - start) / n;
    for (let j = 0; j < n; j++) {
      const z = start + j * d, t = z + d - 0.006, r = w / 2;
      k.face([pos(-r, 1.7, t), pos(r, 1.7, t), pos(r, 1.7, z), pos(-r, 1.7, z)], 'wood', tone(deck, 11));
      k.face([pos(-r, 1.7, z + d), pos(r, 1.7, z + d), pos(r, 1.7, t), pos(-r, 1.7, t)], 'wood', trim);
    }
  }

  for (const i of [-1, 0, 1, 4]) {
    const a = i * octant, c = Math.cos(a), s = Math.sin(a), entry = i === 4;
    const pos = (x: number, y: number, z: number): V3 => [c * x + s * z, y, c * z - s * x];
    const edge = entry ? 10.05 : 11.55, w = entry ? 1.32 : 0.96;
    boards(a, 2 * w, 9, edge);
    if (detail) for (const sign of [-1, 1]) {
      const x = sign * (w - 0.048);
      k.box([0.109, 0.082, edge - 8.91], pos(x, 2.713, (edge + 8.91) / 2), 'wood', trim, a);
      k.box([0.095, 1.04, 0.095], pos(x, 2.2, edge - 0.066), 'wood', teak, a);
      if (near) {
        k.box([0.072, 0.075, edge - 8.935], pos(x, 2.059, (edge + 8.935) / 2), 'wood', teak, a);
        k.box([0.067, 1, 0.067], pos(x, 2.184, (edge + 9) / 2), 'wood', teak, a);
        k.box([0.164, 0.165, 0.164], pos(x, 2.816, edge - 0.066), 'lamp', 0xffcd80, a);
        for (const y of [2.785, 2.85, 2.916]) k.box([0.195, 0.025, 0.195], pos(x, y, edge - 0.066), 'metal', bronze, a);
      }
    }
    if (entry) {
      // a gate over the bridge that carries the name; people walk through below it
      const face = { at: pos(0, 4.42, 9.62), yaw: a };
      if (near) {
        for (const s of [-1, 1]) k.box([0.13, 3.28, 0.13], pos(s * 1.42, 3.3, 9.56), 'wood', trim, a);
        k.box([3.3, 0.13, 0.17], pos(0, 4.98, 9.56), 'wood', trim, a);
      }
      board(k, detail, face, { w: 2.66, h: 0.6, color: 0x35211a, rim: 0xba8754, lamp: true });
      if (near) letters(k, NAMES.overwater.en, face, { cap: 0.27, color: gold, mat: 'sign', depth: 0.009, v: -0.01 });
      continue;
    }
    boards(a, 5, 11.55, 16.55);
    // Local coordinates on the square private deck, with the access gap facing in.
    const local = (x: number, y: number, z: number) => pos(x, y, z + 14.05);
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      if (detail || dx === dz) {
        const x = dx * 2.13, z = dz * 2.13;
        upright(local(x, -3, z), 0.214, 4.44, a, pile);
        if (near) {
          k.beam(local(x, -0.62, z), local(-x, 1.29, z + 0.124 * dx), 0.12, 0.134, 'wood', pile);
          k.beam(local(x + dz * 0.084, -0.53, z), local(x + dz * 0.084, 1.29, -z), 0.125, 0.14, 'wood', pile);
          k.box([0.253, 0.261, 0.253], local(x, 0.065, z), 'wood', 0x504332, a);
          if (dz > 0) k.box([0.242, 0.296, 4.75], local(x, 1.258, 0), 'wood', trim, a);
        }
      }
      upright(local(dx * 2.418, 1.64, dz * 2.418), 0.114, 2.66, a, trim);
    }
    for (let side = 0; side < 4; side++) {
      const angle = side * octant * 2;
      const at = (x: number, y: number, z = 2.419) =>
        local(x * Math.cos(angle) + z * Math.sin(angle), y, z * Math.cos(angle) - x * Math.sin(angle));
      const rot = a + angle;
      if (detail) k.box([side % 2 ? 4.699 : 4.99, 0.162, 0.136], at(0, 4.344), 'wood', 0x684337, rot);
      else {
        const beam = (x: number) => [at(x, 4.424, 2.498), at(x, 4.424, 2.34), at(x, 4.246)];
        const half = side % 2 ? 2.339 : 2.491;
        const lo = beam(-half), hi = beam(half);
        for (let j = 0; j < 3; j++) {
          const n = (j + 1) % 3;
          k.face([lo[j], hi[j], hi[n], lo[n]], 'wood', 0x684337);
        }
      }
      for (const [l, r] of side === 2 ? [[-2.39, -0.98], [0.98, 2.39]] : [[-2.39, 2.39]]) {
        const mid = (l + r) / 2;
        if (!detail) {
          k.face([at(l, 1.41), at(r, 1.41), at(r, 2.64), at(l, 2.64)], 'wood', teak);
          k.face([at(r, 1.7, 2.36), at(l, 1.7, 2.36), at(l, 2.64, 2.36), at(r, 2.64, 2.36)], 'wood', sidingColor(0));
          continue;
        }
        if (near) {
          for (let j = 0; j < 9; j++)
            k.box([r - l, 0.129, 0.084], at(mid, 1.479 + j * 0.136, 2.474), 'wood', tone(0x885338), rot);
          for (let j = 0; j < 3; j++) k.box([0.07, 0.919, 0.07], at(mid + (j - 1) * (r - l) * 0.472, 2.147, 2.41), 'wood', trim, rot);
        } else k.box([r - l, 1.22, 0.079], at(mid, 2.02, 2.474), 'wood', 0x885338, rot);
        k.box([r - l + (side % 2 ? -0.067 : 0.075), 0.075, 0.177], at(mid, 2.648, 2.448), 'wood', 0x674735, rot);
      }

      // Brass-and-black lanterns with alternating amber and ruby panels.
      if (detail && side !== 2) for (const j of (near ? [-1, 0, 1] : [0])) {
        const x = j * 1.38, y = 3.66 + 0.055 * random();
        k.box([0.015, 4.31 - y, 0.015], at(x, (y + 4.31) / 2), 'metal', bronze, rot);
        const [px, , pz] = at(x, y);
        const ring = (r: number, dy: number, j: number): V3 =>
          [px + r * Math.sin(j * Math.PI / 2), y + dy, pz + r * Math.cos(j * Math.PI / 2)];
        for (let v = 0; v < 4; v++) {
          const panel = (lo: number, hi: number, r: number, t: number) =>
            [ring(r, lo, v), ring(r, lo, v+1), ring(t, hi, v+1), ring(t, hi, v)];
          k.face(panel(-0.16, 0.016, 0.094, 0.12), 'lamp', j ? 0xffb451 : 0xff6941);
          if (near) {
            k.face([ring(0.095, -0.161, v), ring(0.095, -0.161, v + 0.092),
              ring(0.121, 0.017, v + 0.092), ring(0.121, 0.017, v)], 'metal', bronze);
          }
          k.face(panel(0.016, 0.125, 0.14, 0.028), 'metal', bronze);
          k.face([ring(0.095, -0.16, v+1), ring(0.095, -0.16, v), at(x, y - 0.21)], 'metal', bronze);
        }
      }
    }
  }

  function pendant(x: number, y: number, z: number, amber: number) {
    const n = near ? 6 : 4, radius = near ? 0.108 : 0.205;
    const bead = (v: number): V3 =>
      [x + radius * Math.sin(v * 2 * Math.PI / n), y - radius, z + radius * Math.cos(v * 2 * Math.PI / n)];
    for (let v = 0; v < n; v++) {
      k.face([bead(v), bead(v+1), [x, y, z]], 'lamp', amber);
      k.face([bead(v+1), bead(v), [x, y - radius * 2.88, z]], 'lamp', amber);
    }
  }

  // Retain the warm silhouette of the chandelier through the doors at mid range.
  if (detail === 1) {
    for (const [radius, height, n] of [[1.42, 5.48, 7], [0.61, 4.76, 3]]) {
      for (let i = 0; i < n; i++) {
        const a = i * 2 * Math.PI / n + radius;
        const x = radius * Math.cos(a), z = radius * Math.sin(a);
        pendant(x, height, z, 0xffc56c);
        k.beam([x, height - 0.04, z], [0.091 * Math.cos(a), 9.8, 0.091 * Math.sin(a)], 0.029, 0.029, 'metal', bronze);
      }
    }
  }

  if (near) {
    // Clip individual teak planks against the four diagonal walls.
    const h = 7.25, flat = h * slope;
    const side = (z: number) => h - Math.max(0, Math.abs(z) - flat);
    for (const [lo, hi] of [[-h, -flat], [-flat, flat], [flat, h]]) {
      const n = Math.round((hi - lo) / 0.176);
      const p = (i: number) => lo + (hi - lo) * i / n;
      for (let i = 0; i < n; i++) {
        const z = p(i), t = p(i + 1), u = t - 0.005;
        for (const [a, b, color] of [[z, u, tone(0xad7653, 10)], [u, t, trim]]) {
          k.face([[-side(b), 1.7, b], [side(b), 1.7, b], [side(a), 1.7, a], [-side(a), 1.7, a]], 'wood', color);
        }
      }
    }

    // Tapered brass hoops hung from the ridge, with a cascade of amber drops.
    const gilt = 0xc58944;
    k.cylinder(0.18, 0.134, 0.24, [0, 9.56, 0], 'metal', gilt, 12);
    for (const [radius, high, count] of [[1.56, 5.74, 28], [1.09, 5.28, 20], [0.63, 4.86, 12], [0.26, 4.51, 6]]) {
      const ring = (j: number, y: number, r = radius): V3 =>
        [r * Math.sin(j * 2 * Math.PI / count), y, r * Math.cos(j * 2 * Math.PI / count)];
      for (let j = 0; j < count; j++) {
        if (j % (count / 2) === 0 || (count > 6 && j % (count / 4) === 0))
          k.beam(ring(j, high), ring(j + 0.28, 9.72, 0.12), 0.024, 0.024, 'metal', bronze);
        const panel = [ring(j, high), ring(j + 1, high), ring(j + 1, high + 0.088), ring(j, high + 0.088)];
        k.face(panel, 'metal', gilt);
        k.face([ring(j+1, high, radius - 0.02), ring(j, high, radius - 0.02),
          ring(j, high + 0.088, radius - 0.02), ring(j+1, high + 0.088, radius - 0.02)], 'metal', bronze);
        k.face([ring(j+1, high), ring(j, high), ring(j, high, radius - 0.02),
          ring(j+1, high, radius - 0.02)], 'metal', gilt);
        const y = high - 0.22 - (j % 2) * 0.16;
        k.beam(ring(j, high + 0.04), ring(j, y), 0.014, 0.014, 'metal', gilt);
        const [x, , z] = ring(j, y);
        pendant(x, y, z, j % 3 ? 0xffd285 : 0xffac52);
      }
    }

    // Service credenza, recessed toe kick and brass inlaid cabinet fronts.
    const { x, z, length, width, top } = counter;
    k.box([0.68, 0.15, length - 0.29], [x, 1.775, z], 'wood', trim);
    k.box([0.8, 0.78, length - 0.12], [x, 2.22, z], 'wood', trim);
    k.box([width, 0.095, length], [x, top - 0.0475, z], 'stone', 0x524445);
    k.box([0.873, 0.045, length - 0.075], [x, top - 0.114, z], 'metal', gilt);
    for (let j = -3; j <= 3; j++) {
      const at = z + j * 0.6;
      k.box([0.035, 0.674, 0.572], [x + 0.413, 2.222, at], 'wood', tone(teak));
      k.box([0.045, 0.037, 0.16], [x + 0.445, 2.443, at], 'metal', gilt);
    }

    // Slatted screens behind service and between the eastern pairs of tables.
    for (const [sx, sz, len] of [[-7.02, 0, 4.2], [3.58, -2.25, 1.92], [3.58, 1.04, 1.78]]) {
      for (const sign of [-1, 1])
        k.box([0.13, 1.91, 0.12], [sx, 2.655, sz + sign * len / 2], 'wood', trim);
      for (const y of [1.917, 3.212, 3.555])
        k.box([0.108, 0.087, len], [sx, y, sz], 'wood', trim);
      const n = Math.ceil(len / 0.154);
      for (let j = 1; j < n; j++) {
        const dz = sz - len / 2 + len * j / n;
        k.box([0.089, 1.64, 0.046], [sx, 2.73, dz], 'wood', tone(teak), 0.51);
        if (j % 2) k.box([0.082, 0.14, 0.083], [sx, 3.38, dz], 'metal', gilt);
      }
    }

    for (const [px, pz] of [[-1.44, -6.91], [1.44, -6.91], [-3.36, 6.34], [3.36, 6.34],
      [-5.92, 2.92], [5.92, 3.34], [4.96, -4.57], [-4.96, -4.57]]) {
      k.cylinder(0.207, 0.308, 0.56, [px, 1.7, pz], 'paint', 0x73392c, 10);
      k.cylinder(0.32, 0.321, 0.052, [px, 2.26, pz], 'metal', gilt, 10);
      k.cylinder(0.289, 0.293, 0.019, [px, 2.312, pz], 'stone', 0x422a23, 10);
      for (let j = 0; j < 17; j++) {
        const a = 2.4 * j + random() * 0.35, d = 0.23 + 0.37 * random();
        const v = (r: number, w: number, y: number): V3 =>
          [px + Math.cos(a) * r - Math.sin(a) * w, y, pz + Math.sin(a) * r + Math.cos(a) * w];
        const y = 3.6 - 1.18 * d + random() * 0.29;
        const base = v(0.07, 0, 2.325), spine = v(d * 0.59, 0, y);
        const tip = v(d, 0, y + 0.51 - 1.26 * d);
        for (const sign of [-1, 1]) {
          const edge = v(d * 0.57, sign * 0.083, y - 0.11);
          const tint = tone(sign > 0 ? 0x679343 : 0x396c39, 15);
          for (const tri of [[base, edge, spine], [tip, spine, edge]]) {
            if (sign < 0) tri.reverse();
            k.face(tri, 'foliage', tint);
            k.face(tri.reverse().map(([x,y,z]): V3 => [x,y - 0.003,z]), 'foliage', 0x345931);
          }
        }
      }
    }

    for (const [tx, tz, a] of [...hallTables, ...deckTables]) {
      const outside = tz > 7;
      const at = (x: number, y: number, z: number): V3 =>
        [tx + Math.cos(a) * x + Math.sin(a) * z, y, tz + Math.cos(a) * z - Math.sin(a) * x];
      const frame = outside ? 0x392e2b : 0x653524;
      k.box([0.9, 0.084, 1.41], at(0, tableTop - 0.042, 0), 'wood', frame, a);
      k.box([0.15, 0.67, 0.15], at(0, 2.071, 0), 'metal', bronze, a);
      k.box([0.6, 0.042, 0.66], at(0, 1.721, 0), 'metal', bronze, a);
      // Ivory runner with woven gold borders and pleated ends over the short sides.
      k.box([0.56, clothTop - tableTop, 1.424], at(0, (tableTop + clothTop) / 2, 0), 'fabric', 0xedd9b8, a);
      for (const sign of [-1, 1]) {
        const hem = (j: number, low: boolean) => at(-0.28 + j * 0.056,
          low ? 2.236 + (j % 2) * 0.011 : clothTop, sign * (0.712 + (low ? 0.014 + (j % 2) * 0.032 : 0)));
        for (let j = 0; j < 10; j++) {
          const panel = [hem(j,true), hem(j+1,true), hem(j+1,false), hem(j,false)];
          k.face(sign === 1 ? panel : panel.reverse(), 'fabric', j === 0 || j === 9 ? 0xd19446 : 0xedd9b8);
        }
        const z = sign * 1.023;
        k.box([0.528, 0.092, 0.49], at(0, 2.131, z), 'fabric', outside ? 0x50413a : 0xb65636, a);
        k.beam(at(0, 2.166, sign * 1.237), at(0, 2.738, sign * 1.31), 0.479, 0.079, 'fabric', outside ? 0x403534 : 0xe4bd89);
        for (const u of [-1, 1]) {
          k.beam(at(u * 0.245, 1.703, sign * 1.177), at(u * 0.245, 2.76, sign * 1.311), 0.044, 0.051, 'wood', frame);
          k.box([0.045, 0.64, 0.045], at(u * 0.237, 2.02, sign * 0.821), 'wood', frame, a);
          k.box([0.054, 0.046, 0.49], at(u * 0.237, 2.358, z), 'wood', frame, a);
        }
      }
    }
  }
  return k.merge(0, 0, hallZ);
}
