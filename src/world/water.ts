/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, cameraFar, cameraNear, cameraPosition, cameraViewMatrix, exp, float, mix, perspectiveDepthToViewZ, positionGeometry, positionView, positionWorld,
  property, reflector, refract, screenUV, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { CAMERA_ONLY, MIRRORED } from './chunks';
import { CELL } from './heightfield';
import { day } from './daylight';
import type { LampField } from './lamps';
import type { SkyColor } from './materials';
import type { CollisionWorld } from './physics';
import { noiseAt } from './noise';
import { offline } from './offline';
import type { Tier, TimeOfDay } from './settings';
import type { Ground } from './terrain';
import { causticsN } from './water/caustics';
import { frameColor, frameDepth } from './water/frame';
import { Sea } from './water/index';
import * as M from './water/model';
import { addRing, ringShadeN, ringSlopeN, rings, updateRings } from './water/ripples';
import { causticGain, rimBoreN, rimPhaseN, sea, lagoonHeightN, seaStrength, seaTime, shorePhaseN, shoreWaveN, sineSlopesN, ss, swashFrontN, runupN } from './water/surf';
import { gridNodes, oceanGrid } from './water/grid';
import { blueWater } from './water/blue';
import { swellN } from './water/swellNodes';
import { buildUnderwater } from './water/underwater';

type N = any;
const noise: (p: N, scale: number, offset?: number) => N = noiseAt as N;

/** What each quality tier spends on the sea. */
/** Light of a lamp that the water scatters back, relative to what a white surface would. */
const LAMP_SCATTER = 2.4;
/** A recording has many samples a pixel, so waves need not be flattened as early with distance. */
const REACH = offline.on ? 3 : 1;
const QUALITY = [
  // sectors and cell: the mesh is a disc around the camera whose rings widen with distance. range: metres within which the
  // real sea bed and what stands in the water are seen through the surface; beyond, the bed is computed from the depth map.
  { sectors: 128, cell: 0.5, range: 90, ripples: 1, caustics: 0, shafts: 0, motes: 0 },
  { sectors: 256, cell: 0.3, range: 190, ripples: 3, caustics: 2, shafts: 5, motes: 500 },
  { sectors: 384, cell: 0.22, range: 280, ripples: 3, caustics: 2, shafts: 10, motes: 900 },
  { sectors: 512, cell: 0.1, range: 700, ripples: 3, caustics: 2, shafts: 40, motes: 2600 },
];

/** A disc of rings around the origin. Near the middle the rings are `cell` apart; further out they grow with the radius. */
function disc(sectors: number, cell: number, reach: number) {
  const radii = [0];
  // Once the longest wave is too short to displace the mesh, a single
  // annulus spans the remaining flat distance to the horizon.
  const flat = Math.max(550, sectors * 20 / (2 * Math.PI));
  for (let r = cell; r < Math.min(reach, flat * 1.05); r += Math.max(cell, (r * 2 * Math.PI) / sectors)) radii.push(r);
  radii.push(reach);
  const rings = radii.length - 1, pos = new Float32Array((1 + rings * sectors) * 3), spacing = new Float32Array(1 + rings * sectors), index: number[] = [];
  spacing[0] = cell;
  for (let i = 1; i <= rings; i++) for (let s = 0; s < sectors; s++) {
    const k = 1 + (i - 1) * sectors + s, a = ((s + (i % 2) * 0.5) / sectors) * 2 * Math.PI; // every other ring is turned by half a sector
    pos[k * 3] = Math.cos(a) * radii[i]; pos[k * 3 + 2] = Math.sin(a) * radii[i];
    spacing[k] = Math.max(cell, (radii[i] * 2 * Math.PI) / sectors, radii[i] - radii[i - 1]);
    const next = 1 + (i - 1) * sectors + ((s + 1) % sectors);
    if (i === 1) index.push(0, next, k);
    else {
      const o = i % 2, inner = k - sectors, innerNext = next - sectors, innerPrev = 1 + (i - 2) * sectors + ((s + sectors - 1) % sectors);
      if (o) index.push(inner, next, k, inner, innerNext, next); else index.push(innerPrev, inner, k, inner, next, k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('spacing', new THREE.BufferAttribute(spacing, 1)); g.setIndex(index);
  const up = new Float32Array(pos.length); for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  return g;
}

/**
 * The lagoon. Geometry: a disc that follows the camera and is lifted by the closed-form sea of water/model.ts. Colour: a
 * planar mirror bent by the wave slope, over what is really under the surface (the frame so far, read back and bent by the
 * same slope, dimmed by the real depth), or far away over a bed computed from the depth map; foam where waves break.
 */
export function buildWater(scene: THREE.Scene, ground: Ground, sky: SkyColor, t: TimeOfDay, tier: Tier, ripples = 1, physics?: CollisionWorld, lamps?: LampField) {
  const q = QUALITY[tier.water], f = ground.field, model = new Sea(f, M.bakeSurf(f));
  model.strength = seaStrength.value = ripples > 0 ? 1 : 0;
  const half = new Uint16Array(f.nx * f.nz * 2), H = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < f.nx * f.nz; i++) { half[i * 2] = H(model.surf.sigma[i]); half[i * 2 + 1] = H(model.surf.rim[i]); }
  const fieldMap = new THREE.DataTexture(half, f.nx, f.nz, THREE.RGFormat, THREE.HalfFloatType);
  fieldMap.minFilter = fieldMap.magFilter = THREE.LinearFilter; fieldMap.needsUpdate = true;
  const sunDir: N = day.sun, daylight: N = day.daylight;
  causticGain.value = Math.max(0, Math.min(1, (t.sunIntensity * new THREE.Vector3(...t.sun).normalize().y) / 3.1));
  sea.bed = ground.bedAll; sea.sky = sky;
  sea.field = (p: N) => texture(fieldMap, p.sub(vec2(f.x0, f.z0)).div(CELL).add(0.5).div(vec2(f.nx, f.nz))).rg;
  sea.caustics = (position: N, away: N) => causticsN(position, away, q.caustics);
  sea.ambient = (position: N) => (day.diveWater as N).mul((day.level as N).mul(0.3)).mul(ss(0.02, -0.25, position.y)).mul(position.y.mul(0.04).exp());

  // ---- vertices
  const origin: N = uniform(new THREE.Vector2()), below: N = uniform(0);
  const grid = oceanGrid(tier.water), lattice = gridNodes(origin, grid.n);
  const onGrid: N = positionGeometry.y.greaterThan(0);
  const spacing: N = onGrid.select(lattice.spacing, attribute('spacing', 'float'));
  const at: N = onGrid.select(lattice.at, (positionGeometry as N).xz.add(origin)), e: N = spacing.max(0.3);
  const deep = swellN(at, seaTime, spacing), exposure = sea.field!(at).y.negate().max(0);
  const gradient: N = varying(deep.slope.mul(seaStrength)), capData: N = varying(deep.front), offshore: N = varying(exposure);
  // The expensive swash lookup and both of its finite differences
  // contribute nothing off the reef. Keep the three samples together.
  const local: N = Fn(() => {
    const result: N = vec3(0).toVar();
    If(exposure.lessThan(1), () => {
      const old = lagoonHeightN(at, spacing).toVar();
      result.assign(vec3(old, lagoonHeightN(at.add(vec2(e, 0)), spacing).sub(old).div(e),
        lagoonHeightN(at.add(vec2(0, e)), spacing).sub(old).div(e)));
    });
    return result;
  })();
  const y0: N = mix(local.x, deep.y.mul(seaStrength), exposure);
  const macro: N = varying(local.yz), blendedSlope: N = mix(macro, gradient, offshore);
  const coarse: N = varying(spacing);
  const ocean = {
    position: vec3(at.x, y0, at.y),
    color: blueWater(sky, tier.water, blendedSlope, capData, offshore),
  };

  // ---- fragments
  const w: N = (positionWorld as N).xz, toEye: N = (cameraPosition as N).sub(positionWorld), distance: N = toEye.length(), view: N = toEye.div(distance);
  const bedHere: N = sea.bed!(w), bedY: N = bedHere.x, still: N = bedY.negate().max(0), thick: N = (positionWorld as N).y.sub(bedY).max(0), field: N = sea.field!(w);
  const out: N = ss(M.DEEP[0], M.DEEP[1], still), open: N = ss(0, 0.9, still).mul(out.oneMinus());
  // slopes: of the lifted mesh; of the sines it was too coarse to carry, until they are smaller than a pixel; of ripples
  // metres of sea under one pixel, whatever the lens
  const spread: N = w.fwidth(), pixel: N = spread.x.max(spread.y);
  const left = (length: number) => ss(2.2, 4.5, float(length).div(coarse)).oneMinus().mul(ss(0.5, 0.2, pixel.div(length)));
  const calm: N = ss(900, 30, distance).mul(0.75).add(0.25), gusts: N = w.x.mul(0.013).add(w.y.mul(0.021).add(w.x.mul(0.007)).sin().mul(1.7)).add(seaTime.mul(0.05)).sin().mul(0.3).add(0.8);
  const a: N = noise(w.add(vec2(0.35, 0.2).mul(seaTime)), 1 / 7), b: N = q.ripples > 1 ? noise(vec2(w.x.mul(0.94).sub(w.y.mul(0.34)), w.x.mul(0.34).add(w.y.mul(0.94))).add(vec2(-0.22, 0.31).mul(seaTime)), 1 / 2.9, 0.4) : vec4(0.5);
  const broad: N = a.rg.sub(0.5).mul(0.075).add(b.rg.sub(0.5).mul(0.05));
  let fine: N = broad;
  if (q.ripples > 2) fine = fine.add(noise(vec2(w.x.mul(0.57).add(w.y.mul(0.82)), w.y.mul(0.57).sub(w.x.mul(0.82))).add(vec2(0.13, -0.17).mul(seaTime)), 1 / 0.83, 0.7).ga.sub(0.5).mul(0.05).mul(ss(45, 8, distance)));
  // Far away and from the air, straight crests of the ocean swell would read as ruled stripes. There the mesh no longer carries
  // them, so their place is shifted by tens of metres over hundreds, which bends the crests and breaks their phase, and they
  // flatten with the height of the eye: from above the deep sea is smooth, with fine irregular texture only.
  const loose: N = ss(120, 500, distance), aloft: N = ss(60, 380, cameraPosition.y).mul(0.85).oneMinus();
  const wide: N = w.add(vec2(w.y.mul(0.0113).add(w.x.mul(0.0071).sin().mul(2.1)).sin(), w.x.mul(0.0131).add(1.7).add(w.y.mul(0.0093).sin().mul(1.9)).sin()).mul(loose.mul(26)));
  const patchy: N = w.x.mul(0.0057).add(w.y.mul(0.0083).sin().mul(2.3)).sin().mul(w.y.mul(0.0049).add(0.8).sin()).mul(0.45).add(0.55);
  const nearSlope: N = Fn(() => {
    const residual: N = vec2(0).toVar();
    If(open.greaterThan(0), () => {
      residual.assign(sineSlopesN(M.LAGOON, w, (l) => left(l).mul(open)));
    });
    If(out.greaterThan(0).and(coarse.greaterThan(9.3 / 4.5)), () => {
      residual.addAssign(sineSlopesN(M.OCEAN, wide, (l) => left(l).mul(out)).mul(mix(1, patchy, loose)).mul(aloft));
    });
    return macro.add(residual.mul(seaStrength));
  })();
  const swell: N = mix(nearSlope, gradient.mul(ss(565 * REACH, 135 * REACH, distance)), offshore);
  // rings from whatever has touched the water, see disturb() below
  const touched: N = ringSlopeN(w, (positionWorld as N).y).toVar();
  const slope: N = swell
    .add(fine.mul(calm).mul(gusts).mul(ss(-0.02, 0.3, thick).mul(0.85).add(0.15)).mul(ripples)).add(touched);
  const n: N = vec3(slope.x.negate(), 1, slope.y.negate()).normalize();
  const facing: N = view.dot(n).clamp(0.02, 1);
  // far away one pixel covers many waves that tilt towards the viewer, so the sea mirrors less than a flat sheet
  const waves: N = ss(25, 700, distance).mul(0.36).add(0.03);
  const fresnel: N = float(1).sub(facing).pow(5).mul(0.98).div(waves.pow(1.5).mul(22.7).add(1)).add(0.02);
  const sideways: N = cameraViewMatrix.mul(vec4(slope.x, 0, slope.y, 0));
  // what is seen through the surface is bent by the broad ripples only: the finest would tear edges into single pixels
  const gentle: N = swell.add(broad.mul(calm).mul(0.7 * ripples)).add(touched), bend: N = cameraViewMatrix.mul(vec4(gentle.x, 0, gentle.y, 0));

  // ---- foam: how much, then a pattern that it eats through
  const tau: N = field.x.max(0).sqrt(), base: N = shorePhaseN(w), u: N = base.fract();
  const wave = shoreWaveN(base.add(tau.div(M.PERIOD)), tau, still, float(0));
  const nearShore: N = tau.lessThan(M.TAU_MAX).and(still.greaterThan(0)).select(1, 0);
  // the broken crest, and the foam it leaves behind for a part of a period
  const breaker: N = wave.broken.mul(wave.crest.mul(wave.crest).mul(0.85).add(wave.s.greaterThan(0).select(wave.s.div(-0.11).exp().mul(0.5), 0))).mul(ss(0.012, 0.06, wave.a.add(wave.broken.mul(0.03)))).mul(nearShore);
  const rim: N = field.y, onRim: N = rim.greaterThan(0).and(rim.lessThan(60)).and(still.lessThan(8)).select(1, 0);
  // The foam of the swell that breaks on the rim. Its front does not run along one contour of the distance from the deep
  // water: that distance wanders by a few metres from place to place, so the line is ragged, here ahead and there behind.
  const ragged: N = rim.add(a.r.sub(0.5).mul(6)).add(b.g.sub(0.5).mul(2.5)).add(w.x.mul(0.19).add(w.y.mul(0.13)).sin().mul(w.y.mul(0.11).sub(w.x.mul(0.07)).add(1.3).sin()).mul(2.2));
  const bore = rimBoreN(rimPhaseN(w, ragged), ragged.max(0), float(0));
  // the reef rim breaks in stretches, not as one line around the whole atoll; within a stretch some waves break hard and wide, others barely
  const stretch: N = ss(-0.25, 0.45, w.x.mul(0.021).add(w.y.mul(0.013)).add(seaTime.mul(0.04)).sin().add(w.x.mul(-0.047).add(w.y.mul(0.058)).sin().mul(0.6)));
  const hard: N = w.x.mul(0.083).sub(w.y.mul(0.061)).add(seaTime.mul(0.11)).sin().mul(0.5).add(0.5).mul(bore.set);
  // the tumbling front, widest where the wave breaks hardest; behind it (towards the sea, since it runs in over the flat) the
  // foam it leaves, which thins out over half a period; and a faint veil that stays on the crest of the reef between waves
  const tumble: N = bore.crest.pow(hard.mul(-2.2).add(3.4)).mul(hard.mul(0.5).add(0.5));
  const wake: N = bore.s.greaterThan(0).select(bore.s.div(-0.3).exp().mul(0.62), bore.s.div(0.05).exp().mul(0.3)).mul(hard.mul(0.6).add(0.4));
  const veil: N = ss(1.5, 5, ragged).mul(ss(24, 9, ragged)).mul(0.2);
  const surfLine: N = tumble.max(wake).mul(ss(0.02, 0.1, bore.a)).add(veil.mul(bore.set)).mul(stretch).mul(onRim);
  // on the sand: dense at the moving edge of the sheet, a veil behind it that bursts within a second
  const front: N = swashFrontN(u, runupN(base.floor(), w)), onSand: N = ss(-0.25, -0.05, bedY).mul(front.greaterThan(0.004).select(1, 0));
  const lace: N = ss(0.03, 0.003, thick).mul(ss(M.SWASH_SPAN, M.SWASH_SPAN * 0.3, u).mul(0.45).add(0.4)).add(u.div(-0.1).exp().mul(0.42).mul(ss(0.5, 0.1, still))).mul(onSand);

  // ---- what is under the surface
  const material = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  const light: N = day.light;
  const absorb = vec3(-0.75, -0.125, -0.16), scatter: N = mix(day.shallowWater, day.deepWater, ss(1.5, 17, still));
  const bentUV: N = (screenUV as N).add(vec2(bend.x, bend.y.sub(bend.z.mul(0.5)).negate()).mul(thick.min(1.5)).mul(0.4).div(distance.max(1)));
  const viewZ = (uv: N): N => perspectiveDepthToViewZ(frameDepth(uv), cameraNear, cameraFar), fragZ: N = (positionView as N).z;
  // Low tier only pays for both lighting paths across the first ~13 m
  // of the deep transition. Waves, normals and foam keep the full ramp.
  const blue: N = tier.water === 0 ? ss(0, .16, offshore) : offshore;
  const glow: N = property('vec3', 'seaGlow');
  const result: N = Fn(() => {
    const lit: N = vec3(0).toVar(); glow.assign(vec3(0));
    If(below.greaterThan(0.5), () => {
      // From below: inside Snell's window the sky and what stands above the water, squeezed into a cone of 97 degrees; outside it
      // the surface mirrors the water below.
      const up: N = view.negate(), cosine: N = up.dot(n).abs(), k: N = float(1).sub(float(1.777).mul(float(1).sub(cosine.mul(cosine)))), inside: N = ss(0, 0.14, k);
      const bent: N = refract(up, n.negate(), 1.333), above: N = sea.sky!(vec3(bent.x, bent.y.max(0.03), bent.z).normalize());
      const zS: N = viewZ(bentUV), solid: N = zS.lessThan(fragZ).and(zS.greaterThan(cameraFar.mul(-0.9))).select(1, 0);
      const through: N = mix(above, frameColor(bentUV).rgb, solid).mul(float(1).sub(float(1).sub(cosine).pow(5)));
      glow.assign(mix((day.diveWater as N).mul(0.62).mul(light.r.div(1.48)).mul(slope.length().mul(3).add(0.75)), through, inside));
    }).ElseIf(blue.lessThan(.9999), () => {
      const foamAmount: N = float(0).toVar(), near: N = float(0).toVar(), body: N = vec3(0).toVar();
      // The shore sheet and the bore have disjoint support over most
      // of the frame. Only evaluate them inside their original masks.
      If(nearShore.greaterThan(0).or(bedY.greaterThan(-.25)), () => { foamAmount.assign(breaker.max(lace)); });
      If(onRim.greaterThan(0), () => { foamAmount.assign(foamAmount.max(surfLine)); });
      // lamps over the water: their light is scattered in it as that of the sun is, which makes the sea below them glow
      const lampE: N = lamps ? lamps.irradiance(positionWorld, vec3(0, 1, 0), !tier.lampLoop).toVar() : vec3(0);
      If(distance.lessThan(q.range), () => {
        // the frame so far holds the bed, posts, fish and legs: look at it along the bent line of sight
        const zBent: N = viewZ(bentUV), behind: N = zBent.lessThan(fragZ), uv: N = behind.select(bentUV, screenUV), z: N = behind.select(zBent, viewZ(screenUV));
        const down: N = (cameraPosition as N).y.sub((positionWorld as N).y).abs().mul(z.div(fragZ).sub(1)).max(0); // metres below the surface
        // light went down to that point and comes back up along the refracted ray, which is never flatter than 41 degrees
        const cosT: N = float(1).sub(float(1).sub(view.y.mul(view.y)).div(1.777)).sqrt(), path: N = down.mul(float(1).add(float(1).div(cosT)));
        const seen: N = frameColor(uv).rgb.mul(exp(absorb.mul(path))).mul(exp(down.mul(-0.1)));
        body.assign(seen.add(scatter.mul(light.add(lampE.mul(LAMP_SCATTER))).mul(float(1).sub(exp(down.mul(-0.26)))).mul(0.85)));
        near.assign(z.greaterThan(cameraFar.mul(-0.9)).select(1, 0).mul(ss(q.range, q.range * 0.7, distance)));
        // foam where something stands in the water
        foamAmount.assign(foamAmount.max(ss(0.1, 0.0, z.sub(fragZ).abs().mul(distance.div(fragZ.abs()))).mul(0.6).mul(ss(40, 15, distance)).mul(seaStrength)));
      });
      const fromBed: N = vec3(0).toVar();
      If(near.lessThan(0.999), () => {
        // further out: look up the bed where the bent line of sight meets it
        const slant: N = view.xz.div(view.y.max(0.25)).mul(0.7), depth0: N = still.min(3), spot: N = w.sub(slant.mul(depth0)).sub(slope.mul(depth0).mul(2.5));
        const bed: N = sea.bed!(spot), depth: N = bed.x.negate().max(0), path: N = depth.mul(float(1).add(float(1).div(view.y.max(0.3)).mul(0.6)));
        fromBed.assign(scatter.mul(float(1).sub(exp(depth.mul(-0.26)))).mul(0.85));
        // Beyond this optical depth less than 0.1% of bed light survives.
        If(path.mul(.125).add(depth.mul(.18)).lessThan(7), () => {
          fromBed.addAssign(ground.bedColor(spot, bed.y, bed.x).mul(exp(absorb.mul(path))).mul(exp(depth.mul(-0.18))));
        });
        fromBed.addAssign(scatter.mul(lampE.mul(LAMP_SCATTER)).mul(float(1).sub(exp(depth.mul(-0.26)))).div(light.r.max(0.05)));
      });
      // lace: the ridges of a slow noise are the walls between the holes that open in foam as it thins
      const slow: N = noise(w.add(vec2(0.11, 0.07).mul(seaTime)).add(fine.mul(6)), 1 / 1.9), cells: N = slow.r.sub(0.5).abs().mul(-3.2).add(1).max(0);
      // a few white horses on the swell outside the reef
      // The noise repeats every 7 m and every 1.9 m, which from the air drew the crests as a lattice of identical dots. Two more
      // lookups at turned, unrelated scales take part in the choice, so that no two places agree: one decides between
      // neighbouring crests, a broad one gathers them into streaks tens of metres long. A crest smaller than a pixel fades out.
      const pick: N = noise(vec2(w.x.mul(0.799).sub(w.y.mul(0.602)), w.x.mul(0.602).add(w.y.mul(0.799))).add(vec2(0.21, -0.13).mul(seaTime)), 1 / 11.3, 0.27).r;
      const streak: N = noise(vec2(w.x.mul(0.438).add(w.y.mul(0.899)), w.y.mul(0.438).sub(w.x.mul(0.899))).add(vec2(0.3, 0.2).mul(seaTime)), 1 / 83, 0.61);
      const horses: N = ss(0.555, 0.65, a.r.mul(0.3).add(slow.g.mul(0.22)).add(pick.mul(0.3)).add(streak.r.mul(0.18))).mul(ss(0.42, 0.6, streak.g.mul(0.6).add(pick.mul(0.4))));
      If(out.greaterThan(0), () => { foamAmount.assign(foamAmount.max(out.mul(horses).mul(ss(0.9, 1.05, gusts)).mul(ss(420, 160, distance)).mul(ss(0.9, 0.3, pixel)).mul(0.55).mul(seaStrength))); });
      // the holes in foam repeat every 1.9 m too: off the reef rim, where they are seen from the air, the unrelated lookups take over as they shrink towards a pixel
      const lacy: N = cells.mul(0.6).add(a.a.mul(0.22)).add(b.g.mul(0.18)), pattern: N = mix(lacy, pick.mul(0.55).add(streak.r.mul(0.25)).add(lacy.mul(0.2)), ss(0.05, 0.22, pixel).mul(nearShore.oneMinus()));
      const cover: N = ss(float(1).sub(foamAmount), float(1.3).sub(foamAmount), pattern.add(0.1)).mul(ss(0.0, 0.1, foamAmount)).mul(0.9);
      const clear: N = float(1).sub(fresnel).mul(cover.oneMinus());
      // mirrored light does not enter the water
      const bounce: N = view.negate().reflect(n), toSun: N = bounce.dot(sunDir).clamp(0, 1);
      const glint: N = toSun.pow(420).mul(ss(500, 40, distance)).mul(5).add(toSun.pow(38).mul(0.1).mul(ss(30, 400, distance))).mul(daylight);
      // far out the wave faces that mirror towards the eye are tilted: they show sky from well above the horizon
      // the glitter of the sun is lit like a surface, so that it goes out in the shade of a building
      const image: N = mirrored(bounce), open_: N = ss(0.12, 0.45, image.r.add(image.g).add(image.b).div(3)); // dark in the mirror: something stands between the sea and the sun
      lit.assign(mix(fromBed.mul(clear).mul(near.oneMinus()), vec3(0.74, 0.76, 0.76), cover).add((day.sunColor as N).mul(day.glint).mul(glint).mul(open_).mul(cover.oneMinus()).div(light.r.max(0.2))));
      const lifted: N = sky(vec3(bounce.x, bounce.y.abs().add(0.3), bounce.z).normalize() as N), far: N = ss(180, 700, distance).mul(0.8);
      let reflection: N = mix(image, lifted, far);
      if (tier.water === 0) {
        reflection = image.toVar();
        If(distance.greaterThan(180), () => { reflection.assign(mix(image, lifted, far)); });
      }
      glow.assign(body.mul(clear).mul(near).mul(ringShadeN(touched, 3.2)).add(reflection.mul(fresnel).mul(cover.oneMinus())));
      if (lamps && tier.lampLoop) glow.addAssign(lamps.glitter(positionWorld, bounce).mul(cover.oneMinus()));
      glow.addAssign((day.sheen as N).mul(toSun.pow(26).add(toSun.pow(5).mul(0.06))).mul(open_).mul(cover.oneMinus()));
    });
    // Skip the island's refraction, lighting and bed work on open water.
    If(blue.greaterThan(0).and(below.lessThan(.5)), () => {
      glow.assign(mix(glow, ocean.color, blue));
      lit.mulAssign(blue.oneMinus());
    });
    return lit;
  });
  let mirrored: (bounce: N) => N = (bounce) => sky(vec3(bounce.x, bounce.y.abs().max(0.02), bounce.z).normalize() as N);

  const lagoon = disc(q.sectors, q.cell, 8000);
  const water = new THREE.Mesh<THREE.BufferGeometry, THREE.NodeMaterial>(lagoon, material);
  water.name = 'water'; water.receiveShadow = true; water.frustumCulled = false;
  water.renderOrder = 10; // after everything solid: the frame is complete when the sea reads it, and the visibility query below is exact
  water.layers.set(CAMERA_ONLY);
  // While no pixel of the sea passes the depth test, a plain sea is drawn in its place: it reads neither the frame nor the
  // mirror, so neither is copied or drawn, and it keeps the visibility query going. Its few frames on screen when the sea comes
  // back into view cover a handful of pixels.
  const plain = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  plain.positionNode = ocean.position; plain.colorNode = mix(day.shallowWater, day.deepWater, ss(1.5, 17, still)).mul(0.6);
  let hidden = 4; // Warm the plain shader in the first loading frame, before entering any building.
  water.onBeforeRender = (renderer) => { hidden = !offline.on && (renderer as unknown as THREE.WebGPURenderer).isOccluded(water) ? hidden + 1 : 0; };
  /** `still`: keep the mirror image as it is, for pictures taken from elsewhere. */
  let diving = false;
  const info = { drawn: 0, skipped: 0, still: false, /** The sea is hidden behind land or walls and drawn without mirror and refraction. */ plain: false };
  let aimMirror = (_: THREE.PerspectiveCamera) => {};
  if (tier.reflect > 0) {
    const mirror = reflector({ resolutionScale: tier.reflect, samples: offline.on ? 4 : 0 });
    mirror.target.rotateX(-Math.PI / 2);
    scene.add(mirror.target);
    // a slope of s turns the mirrored ray by 2 s: mostly up and down the screen, as the view is flat over the water
    mirror.uvNode = (mirror.uvNode as N).add(vec2(sideways.x.mul(0.45), sideways.z.mul(0.9)).clamp(-0.09, 0.09));
    mirrored = () => (mirror as N).rgb;
    // The GPU reports whether any pixel of the sea passed the depth test. If none did, keep the old mirror image.
    water.occlusionTest = !offline.on;
    const basis = mirror.reflector as unknown as { updateBefore(f: { renderer: THREE.WebGPURenderer }): unknown };
    const draw = basis.updateBefore.bind(basis);
    basis.updateBefore = (frame) => {
      if (info.still || diving || (!offline.on && frame.renderer.isOccluded(water))) { info.skipped++; return; } // from below the surface shows no mirror image
      info.drawn++;
      return draw(frame);
    };
    aimMirror = (camera) => {
      const v = mirror.reflector.getVirtualCamera(camera) as THREE.PerspectiveCamera;
      v.layers.set(MIRRORED);
      v.zoom = camera.zoom * tier.mirrorLod; // only detail selection reads it: the mirror copies the projection of the camera
      v.userData.treeZoom = tier.mirrorTreeLod && camera.zoom * tier.mirrorTreeLod;
    };
  }
  material.positionNode = ocean.position;
  material.colorNode = result(); material.emissiveNode = glow;
  scene.add(water);

  const extras = buildUnderwater(scene, { shafts: q.shafts, motes: q.motes });
  const start = performance.now(), boxes = ground.sunken.map((m) => m.geometry.boundingBox!);
  let frozen: number | null = null, sampled: number | null = null;
  /** Height of the eye over the surface right above or below it; the near plane is 0.1 m away, so "under" starts a little higher. */
  const over = (camera: THREE.Camera) => camera.position.y - (ground.field.at(camera.position.x, camera.position.z) < 0.3 ? model.height(camera.position.x, camera.position.z) : 0);
  const under = (camera: THREE.Camera) => over(camera) < 0;
  // The isolated race consumes the sample without updating the lagoon.
  const oceanTime = () => {
    const t = frozen ?? sampled ?? (performance.now() - start) / 1000;
    sampled = null; seaTime.value = t; return t;
  };
  const prepare = (camera: THREE.PerspectiveCamera) => {
    model.time = oceanTime();
    updateRings(model.time);
    // in a pool the camera is in other water, even where that lies lower than the sea around it
    const p = camera.position, inPool = !!physics?.basin(p.x, p.y, p.z), isUnder = !inPool && under(camera);
    origin.value.set(p.x, p.z); below.value = isUnder ? 1 : 0; diving = isUnder;
    // the bed is drawn only as far as it is seen through the surface
    const range = (isUnder ? Math.min(140, q.range) : q.range) + 8;
    ground.sunken.forEach((m, i) => {
      const box = boxes[i], dx = Math.max(box.min.x - p.x, 0, p.x - box.max.x), dz = Math.max(box.min.z - p.z, 0, p.z - box.max.z);
      m.visible = dx * dx + dz * dz + (isUnder ? 0 : p.y * p.y) < range * range;
    });
    water.geometry = offline.on || model.exposure(p.x, p.z) > 0 ? grid.g : lagoon;
    water.material = hidden > 3 && !isUnder ? plain : material; info.plain = water.material === plain;
    extras.update(camera, isUnder, inPool ? 9 : over(camera));
    model.listen(p.x, p.z);
    aimMirror(camera);
  };
  return {
    water, prepare, info, under, grid, oceanTime,
    /** Pin the next draw to the time used for this frame's buoyancy samples. */
    sampleTime: () => (sampled ??= frozen ?? (performance.now() - start) / 1000),
    /** The sea for everything that is not a shader: height, slope, the edge of the water on the beach, breaking waves. */
    surface: model,
    /** Stops the clock of the sea at `seconds`, for pictures; null lets it run again. */
    freeze: (seconds: number | null) => { frozen = seconds; },
    /** The rings that are alive, for tests. */
    rings,
    /**
     * Something touches the water at a world x, z: rings spread from there over the sea or the pool it lies in, bend what is
     * mirrored and what is seen below, and die within a few seconds. `strength` 0..1: 0.2 a step in shallow water, 0.5 a
     * swimming stroke, 1 a jump. `radius`: metres across of what went in. `y`: its height, to tell a pool on a deck from the
     * sea below it; without it the highest water at that place is taken. Call it as often as you like: each ring is a few
     * numbers, the twelve strongest are kept.
     */
    disturb: (x: number, z: number, strength: number, radius = 0.25, y?: number) => {
      const now = frozen ?? (performance.now() - start) / 1000, pool = y === undefined ? physics?.basinAt(x, z) : physics?.basin(x, y, z);
      if (pool) addRing(x, z, pool.level, strength, radius, now);
      else { const level = model.height(x, z, now); if (f.at(x, z) < level + 0.02) addRing(x, z, level, strength, radius, now); }
    },
  };
}
