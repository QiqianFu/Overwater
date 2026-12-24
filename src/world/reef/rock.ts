/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import { cameraPosition, color, float, mix, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { rng } from '../../spike/geometry';
import { makeNoise, noiseTexture } from '../noise';

type N = any;
/** Metres that one repeat of the rock texture covers. */
export const ROCK_SIZE = 2.3;

let map: THREE.DataTexture | undefined;
/**
 * Surface of reef rock, tiling: colonies of encrusting animals with crevices between them, polyps and pores.
 * r = shade (dark in crevices and pits), g = a number per colony, b, a = slopes of the relief (128 = level).
 */
export function rockTexture() {
  if (map) return map;
  const n = 256, data = new Uint8Array(n * n * 4), h = new Float32Array(n * n), r = rng(4711);
  // feature points of two cell patterns: colonies of 20 to 40 cm and polyps of some 4 cm
  const cells = (count: number) => { const pts: number[][] = []; for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) pts.push([(i + 0.1 + 0.8 * r()) / count, (j + 0.1 + 0.8 * r()) / count, r()]); return { count, pts }; };
  const big = cells(7), small = cells(34);
  const near = (c: { count: number; pts: number[][] }, u: number, v: number) => {
    const ci = Math.floor(u * c.count), cj = Math.floor(v * c.count); let f1 = 9, f2 = 9, id = 0, id2 = 0;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const p = c.pts[(((j % c.count) + c.count) % c.count) * c.count + (((i % c.count) + c.count) % c.count)];
      let dx = Math.abs(p[0] - u), dy = Math.abs(p[1] - v); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
      const d = Math.hypot(dx, dy) * c.count; if (d < f1) { f2 = f1; id2 = id; f1 = d; id = p[2]; } else if (d < f2) { f2 = d; id2 = p[2]; }
    }
    return [f1, f2, id, id2];
  };
  const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // tiling noise of a few sizes, each about -1..1
  const octave = (period: number, seed: number) => { const f = makeNoise(seed, period); return (u: number, v: number) => (f(u * period, v * period) - 0.5) * 2; };
  const w1 = octave(4, 91), w2 = octave(9, 92), w3 = octave(17, 93), w4 = octave(7, 94), w5 = octave(13, 95), w6 = octave(41, 96), w7 = octave(83, 97);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    // the edges of colonies wander
    const u = i / n, v = j / n, k = j * n + i, wu = u + 0.045 * w1(u, v) + 0.03 * w2(u, v) + 0.012 * w3(v, u), wv = v + 0.045 * w4(v, u) + 0.03 * w5(u, v) + 0.012 * w3(u, v);
    const [f1, f2, id, id2] = near(big, wu, wv), [s1] = near(small, u, v), edge = f2 - f1;
    // only some cells are colonies with an edge of their own; the rest runs together as overgrown rock
    // only a few cells are colonies with an edge of their own: a low cushion with a pale growing rim. The rest is pitted, lumpy limestone.
    const cushion = sm(0.5, 0.56, id), rim = cushion * Math.max(0, 1 - edge / 0.1), seam = Math.max(0, 1 - edge / 0.05) * Math.max(cushion, sm(0.5, 0.56, id2));
    const kind = id < 0.8 ? 1 : -1, polyp = Math.max(0, 1 - s1 * 1.45) ** 1.5 * cushion, lumps = 0.5 * w1(u, v) + 0.3 * w4(u, v) + 0.2 * w5(u, v), fine = 0.6 * w6(u, v) + 0.4 * w7(u, v), pit = sm(0.3, 0.7, w3(u, v) * 0.6 + w6(u, v) * 0.5) * (1 - cushion);
    h[k] = 0.008 * cushion * (1 - rim * 0.6) + 0.004 * kind * polyp + 0.022 * lumps + 0.005 * fine - 0.004 * seam - 0.014 * pit;
    data[k * 4] = Math.max(0, Math.min(255, Math.round(255 * (0.76 + 0.07 * rim - 0.13 * seam ** 2 + (kind > 0 ? 0.12 : -0.2) * polyp + 0.12 * lumps + 0.1 * fine - 0.32 * pit))));
    data[k * 4 + 1] = Math.round(id * 255);
  }
  const s = n / ROCK_SIZE / 2 / 0.6, w = (q: number) => (q + n) % n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j * n + i) * 4;
    data[k + 2] = Math.max(0, Math.min(255, Math.round(128 + (h[j * n + w(i - 1)] - h[j * n + w(i + 1)]) * s * 127)));
    data[k + 3] = Math.max(0, Math.min(255, Math.round(128 + (h[w(j - 1) * n + i] - h[w(j + 1) * n + i]) * s * 127)));
  }
  map = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 4; map.needsUpdate = true;
  return map;
}

/**
 * Two cloudy fields in space (r, g of the result), features of about `size` / 9 metres: the noise texture read on two level
 * sheets, one above and one below the point, and blended between them. A pattern made from it lies on a wall as it lies on
 * a floor; a lookup by x and z alone, or one that leans, smears down every slope.
 */
function clouds(p: N, size: number, shift = 0): N {
  const h: N = p.y.div(size / 9), i: N = h.floor(), f: N = h.sub(i), uv: N = p.xz.div(size).add(shift);
  return mix(texture(noiseTexture, uv.add(i.mul(vec2(0.618, 0.367)))), texture(noiseTexture, uv.add(i.add(1).mul(vec2(0.618, 0.367)))), f.mul(f).mul(f.mul(-2).add(3)));
}

/** On the low tier the rock does with fewer lookups: no finest relief, and one size of cloud less. Set when the ground is built. */
export const rockQuality = { lite: false };

/** Colours of reef rock, sRGB: grey-brown limestone, darker turf in its hollows, thin pink and mauve crusts, and a few sponges. */
const C = { rock: [0x7c7265, 0xa0968a], turf: 0x5d5c48, crust: [0x8c6a78, 0xa68a96], coral: [0x8a7d55, 0x7a7c62, 0x94846a], sponge: [0xb8622c, 0xb89a34, 0x8a4a40], sand: 0xd9cfb8 };

/**
 * Reef rock at a point: its colour and the tilt of its small relief. `p` = world position, `n` = unit normal of the
 * geometry, `rich` = 0..1 how overgrown, `away` = metres from the eye. Three fetches of the rock texture, one along each
 * axis, so that nothing stretches on a wall; `detail` = false takes one fetch from above, for the sea seen from the air.
 * The rock is grey-brown and its colours change little and in small patches with soft edges: what shows its form is the
 * shade of its pits and seams. Returns colour and a vector to add to the normal.
 */
export function reefRock(p: N, n: N, rich: N, away: N, detail = true): { color: N; bump: N; shadeTex: N; wander: N } {
  const t = rockTexture(), an: N = n.abs(), k = 1 / ROCK_SIZE;
  let s: N, bump: N, fine: N = float(0.76);
  if (detail) {
    const wx: N = an.x.pow(4), wy: N = an.y.pow(4), wz: N = an.z.pow(4), sum: N = wx.add(wy).add(wz).max(1e-4);
    // on the low tier the two upright sheets share one lookup: the one the surface faces more
    const sideX: N = an.x.greaterThan(an.z), side: N = rockQuality.lite ? texture(t, sideX.select(p.zy, p.xy).mul(k).add(sideX.select(0, 0.71))) : null;
    const sx: N = side ?? texture(t, p.zy.mul(k)), sy: N = texture(t, p.xz.mul(k).add(0.37)), sz: N = side ?? texture(t, p.xy.mul(k).add(0.71));
    s = sx.mul(wx).add(sy.mul(wy)).add(sz.mul(wz)).div(sum);
    // each projection tilts the normal within its own plane
    const gx: N = sx.ba.sub(0.502).mul(wx), gy: N = sy.ba.sub(0.502).mul(wy), gz: N = sz.ba.sub(0.502).mul(wz);
    bump = vec3(gy.x.add(gz.x), gx.y.add(gz.y), gx.x.add(gy.y)).div(sum).mul(2.1).mul(smoothstep(30, 3, away));
    // a hand's breadth away: the same relief six times finer, along the axis the surface faces most
    if (!rockQuality.lite) {
    const top: N = an.y.greaterThan(an.x.max(an.z)), uv: N = top.select(p.xz, an.x.greaterThan(an.z).select(p.zy, p.xy)), d: N = texture(t, uv.mul(k * 6.3).add(0.19)), near: N = smoothstep(5, 0.8, away);
    fine = mix(float(0.76), d.r, near); const g2: N = d.ba.sub(0.502).mul(near).mul(1.3);
    bump = bump.add(top.select(vec3(g2.x, 0, g2.y), an.x.greaterThan(an.z).select(vec3(0, g2.y, g2.x), vec3(g2.x, g2.y, 0))));
    }
  } else { s = texture(t, p.xz.mul(k).add(0.37)); bump = vec3(0); }
  // cloudy fields in space, three sizes: ten metres, two metres, a forearm
  const lite = rockQuality.lite || !detail, B: N = lite ? texture(noiseTexture, p.xz.div(90)) : clouds(p, 90), M: N = clouds(p, 19, 0.31), F: N = lite ? M.gr : clouds(p, 4.3, 0.57);
  const up: N = n.y.max(0), steep: N = float(1).sub(an.y);
  // limestone, a little lighter or darker from place to place; turf algae darken what lies low
  let c: N = mix(color(C.rock[0]), color(C.rock[1]), B.r.mul(0.5).add(M.g.mul(0.5)));
  c = mix(c, color(C.turf), smoothstep(0.45, 0.8, M.r.mul(0.6).add(B.g.mul(0.4)).add(float(0.8).sub(s.r).mul(0.5))).mul(0.4));
  // thin crusts of coralline algae: small, soft-edged, never a full coat
  const crust: N = smoothstep(0.55, 0.75, F.r.mul(0.7).add(M.g.mul(0.3)).add(steep.mul(0.05))).mul(rich.mul(0.35).add(0.28)).mul(lite ? 0.45 : 1); // without the small clouds the patches are large: keep them faint
  c = mix(c, mix(color(C.crust[0]), color(C.crust[1]), F.g), crust);
  // encrusting coral where there is light, the colonies that the texture raises: close to the rock in colour
  const colony: N = smoothstep(0.52, 0.6, s.g), grown: N = colony.mul(smoothstep(-0.15, 0.5, n.y)).mul(smoothstep(float(0.72).sub(rich.mul(0.4)), float(0.84).sub(rich.mul(0.4)), F.g.mul(0.6).add(B.g.mul(0.4)))).mul(0.5);
  c = mix(c, mix(mix(color(C.coral[0]), color(C.coral[1]), smoothstep(0.4, 0.6, B.r)), color(C.coral[2]), smoothstep(0.5, 0.7, M.r)), grown);
  // sponges: a few small soft spots in the shade of walls and overhangs
  const shady: N = smoothstep(0.3, -0.3, n.y).max(steep.mul(0.4)), sponge: N = smoothstep(0.74, 0.86, F.g.mul(0.75).add(M.r.mul(0.25)).add(shady.mul(0.1))).mul(shady.mul(0.6).add(0.12));
  c = mix(c, mix(mix(color(C.sponge[0]), color(C.sponge[1]), smoothstep(0.45, 0.55, B.r)), color(C.sponge[2]), smoothstep(0.55, 0.65, M.g)), sponge.mul(0.8));
  // sand settles on what faces up
  const dust: N = smoothstep(0.86, 0.985, up.add(s.r.sub(0.6).mul(-0.1))).mul(smoothstep(0.75, 0.2, rich.add(M.r.mul(0.5)))).mul(grown.oneMinus());
  c = mix(c, color(C.sand), dust.mul(0.6));
  // form: dark seams and pits, at both sizes; undersides are dimmer
  return { color: c.mul(s.r.mul(1.25).sub(0.12)).mul(fine.mul(0.9).add(0.32)).mul(n.y.negate().max(0).mul(-0.35).add(1)), bump, shadeTex: s.r, wander: M.r.sub(0.5).mul(0.9).add(F.g.sub(0.5).mul(0.35)) };
}

/**
 * What water does to colour on the way down: red goes first. Close to the eye the colours come back, as they do in the
 * light of a diver's lamp. Only for a diver: from above the sea itself takes the colour away.
 */
export function depthTint(p: N, away: N): N {
  const depth: N = p.y.negate().max(0), submerged: N = smoothstep(0.2, -0.4, cameraPosition.y);
  const lost: N = vec3(-0.05, -0.013, -0.006).mul(depth).exp().mul(depth.mul(-0.012).exp());
  return mix(vec3(1), mix(lost, lost.mul(0.45).add(0.55), smoothstep(5.5, 1.2, away)), submerged);
}

/**
 * How much of the bed is rock (1) and how much sand (0), as a node: where the reef is rock, and on everything steep.
 * `rock` = the mask of the reef, `ny` = upward part of the normal, `pits` = the shade of the rock texture, which makes the
 * edge of the sand ragged. The same rule in plain numbers: `rockiness` in slope.ts.
 */
export function rockShare(rock: N, ny: N, pits: N, wander: N = float(0)): N {
  const steep: N = ny.oneMinus();
  // the edge of the sand wanders (`wander` from reefRock), except on steep rock, where no sand lies
  return smoothstep(0.34, 0.62, rock.mul(steep.mul(3).add(1)).max(smoothstep(0.16, 0.36, steep)).add(pits.sub(0.6).mul(0.4)).add(wander.mul(smoothstep(0.42, 0.2, steep))));
}
