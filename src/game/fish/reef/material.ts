/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import { Discard, Fn, If, attribute, modelWorldMatrix, varying, cameraPosition, cameraViewMatrix, cos, float, mix, vec4, normalWorldGeometry, positionLocal, positionWorld, sin, smoothstep, texture, time, uniform, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { noiseAt } from '../../../world/noise';
import { depthTint, reefRock, rockShare, rockTexture } from '../../../world/reef/rock';
import { reefZone } from '../../../world/terrain';
import { sea } from '../../../world/water/surf';
import { dapple, speckle } from '../material';

type N = any;
/**
 * Material of the reef life: colour per vertex with the sway of soft parts in its alpha. `aux`: x = 1 for reef rock, which
 * gets the surface of the rock around it; y = how overgrown the place is.
 */
export function reefMaterial(far: { value: number }) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  const tint = attribute<'vec4'>('tint', 'vec4'), aux: N = attribute<'vec4'>('aux', 'vec4'), limit = uniform(far.value).onFrameUpdate(() => far.value), w: N = positionWorld;
  // soft parts follow the surge: a slow sweep to and fro that runs along the reef, and a quicker flutter on top
  const a = time.mul(1.25).add(w.x.mul(0.9)).add(w.z.mul(0.6)), b = time.mul(2.9).add(w.x.mul(5)).sub(w.z.mul(4));
  // on the outer reef the surge is stronger (aux.w), and fans and soft corals lean far with it
  const surge: N = (vec3 as N)(sin(a).mul(0.06).add(sin(b).mul(0.015)), sin(a.mul(0.7)).mul(0.012).mul(aux.w), cos(a.mul(0.83)).mul(0.05).add(cos(b).mul(0.015)));
  // On static scrolls the fourth colour byte measures radial growth.
  const scroll: N = aux.x.lessThan(0.5).and(aux.y.sub(0.7).abs().lessThan(0.025));
  const rest: N = varying(positionLocal.add(modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz));
  m.positionNode = positionLocal.add(surge.mul(scroll.select(0, tint.a)).mul(aux.w.mul(1.3).add(1)));
  // both sides are lit by their own normal: a back face is the inside of a sponge or the underside of a plate, which carry
  // their shade in their colour. Thin things such as fans take light from all around.
  const n: N = normalWorldGeometry, near: N = smoothstep(7, 1, w.sub(cameraPosition).length());
  const relief: N = vec3(0).toVar();
  m.normalNode = cameraViewMatrix.mul(vec4(mix(n.add(relief), vec3(0, 1, 0), aux.z).normalize(), 0)).xyz;
  const distance: N = w.sub(cameraPosition).length();
  m.colorNode = Fn(() => {
    Discard(smoothstep(limit, limit.sub(8), distance).lessThan(speckle().mul(0.98).add(0.01)));
    const c: N = vec3(0).toVar();
    If(aux.x.greaterThan(0.5), () => {
      const rock = reefRock(w, n, aux.y, distance);
      relief.assign(rock.bump);
      c.assign(rock.color.mul(tint.rgb));
    }).Else(() => {
      // Coarse fans retain open water between the branchlets using an
      // opaque cutout on the same arched outline. No blended surfaces.
      If(aux.z.sub(0.81).abs().lessThan(0.01), () => {
        const d: N = rest.mul(57).add(sin(rest.zxy.mul(18)).mul(1.3)).add(cos(rest.yzx.mul(19)));
        const net: N = sin(d.x.add(d.z).add(sin(d.y.mul(0.58)))).mul(cos(d.y.add(d.z.mul(0.55))));
        Discard(net.abs().greaterThan(0.245).and(tint.a.greaterThan(0.065)));
      });
      const base: N = tint.rgb.pow(float(2.2)).toVar();
      // Warm transmitted light at the thin edges of a carnation stalk.
      If(aux.z.sub(0.52).abs().lessThan(0.01), () => {
        const wrap: N = n.dot(cameraPosition.sub(w).normalize()).abs().oneMinus().pow(2);
        base.addAssign(tint.rgb.mul(vec3(0.24, 0.16, 0.12)).mul(wrap.mul(near)));
      });
      If(distance.lessThan(9), () => {
        // Three orthogonal projections keep pores round even under a lip.
        const p: N = rest, weights: N = n.abs().pow(6), norm: N = weights.dot(vec3(1)).max(0.001);
        const sample = (uv: N) => texture(rockTexture(), uv.mul(2.8));
        const x: N = sample(p.zy), y: N = sample(p.xz), z: N = sample(p.xy);
        const cups: N = x.mul(weights.x).add(y.mul(weights.y)).add(z.mul(weights.z)).div(norm);
        const grain: N = noiseAt(p.zy, 0.84).mul(weights.x).add(noiseAt(p.xz, 0.84).mul(weights.y)).add(noiseAt(p.xy, 0.84).mul(weights.z)).div(norm);
        const fleck: N = grain.g.sub(0.5), mottling: N = grain.r.sub(0.5);
        const height: N = cups.r.sub(0.75).mul(1.42).add(fleck.mul(0.39)).toVar();
        If(aux.y.sub(0.3).abs().lessThan(0.025), () => {
          // Stagger the corallite centres, with raised walls and a recessed mouth.
          const cells: N = p.mul(169).add(grain.rgb.mul(1.46)).add(sin(p.yzx.mul(62)).mul(0.73));
          const cup = (uv: N) => {
            const d: N = uv.add(uv.y.floor().mul(0.5));
            const rr: N = d.x.fract().sub(0.5).pow(2).add(uv.y.fract().sub(0.5).pow(2));
            return smoothstep(0.01, 0.09, rr).sub(smoothstep(0.105, 0.24, rr).mul(0.45));
          };
          const ring: N = vec3(cup(cells.zy), cup(cells.xz), cup(cells.xy)).dot(weights).div(norm);
          height.addAssign(ring.sub(0.63).mul(0.42).mul(smoothstep(3.6, 0.8, distance)));
        });
        If(aux.y.sub(0.5).abs().lessThan(0.025), () => {
          // A warped triply periodic field cut by the actual colony surface.
          // Zero crossings form the mouths, bounded by two raised septa.
          const u: N = p.mul(94).add(sin(p.zxy.mul(28)).mul(1.15)).add(cos(p.yzx.mul(44)).mul(0.53));
          const valley: N = (sin(u) as N).dot(cos(u.yzx)).abs();
          const ridge: N = smoothstep(0.04, 0.54, valley).sub(smoothstep(0.64, 1.46, valley).mul(0.55));
          const septa: N = (cos(p.mul(387)) as N).dot(sin(p.zxy.mul(357)));
          height.addAssign(ridge.sub(0.57).mul(1.03).add(septa.mul(ridge).mul(0.125).mul(smoothstep(3, 0.9, distance))));
        });
        If(scroll, () => {
          const phase: N = tint.a.mul(310).add(mottling.mul(2.9));
          height.addAssign(sin(phase).mul(0.135).mul(smoothstep(4.5, 1, distance)));
        });
        If(aux.y.sub(0.85).abs().lessThan(0.025), () => {
          height.addAssign(cups.r.sub(0.75).mul(1.1).sub(smoothstep(0.2, 0.4, fleck).mul(0.39)));
        });
        // A thin pale line borders old skeleton, with darker algal centres.
        If(aux.y.greaterThan(0.24).and(aux.y.lessThan(0.56)), () => {
          const scar: N = grain.r.add(fleck.mul(0.21)).add(height.mul(0.095));
          base.assign(mix(base, vec3(0.53, 0.45, 0.29), smoothstep(0.79, 0.88, scar).mul(near)));
          base.assign(mix(base, vec3(0.125, 0.105, 0.068), smoothstep(0.84, 0.91, scar).mul(near)));
        });
        const detail: N = height.mul(near).mul(aux.y.greaterThan(0.95).select(0.68, 1));
        // Convert the height differences across a pixel to a slope along the surface.
        const dx: N = w.dFdx(), dy: N = w.dFdy(), a: N = dy.cross(n), b: N = n.cross(dx), det: N = dx.dot(a);
        relief.assign(a.mul(detail.dFdx()).add(b.mul(detail.dFdy())).mul(det.sign().mul(-0.0036).div(det.abs().max(1e-8))).clamp(-0.48, 0.48));
        base.mulAssign(detail.add(mottling.mul(near).mul(0.45)).add(1).max(0.21));
      });
      c.assign(base);
    });
    const light: N = dapple(w.xz as unknown as Node<'vec2'>).sub(1).mul(normalWorldGeometry.y.max(0)).mul(smoothstep(0.1, -0.4, w.y)).mul(w.y.mul(0.16).exp()).add(1);
    // deep water takes the red; in a cave it is dark
    let shade: N = depthTint(vec3(w.x, w.y.add(2.5).min(0), w.z), distance);
    if (reefZone.at) { const zone: N = reefZone.at(w.xz); shade = shade.mul(zone.a.mul(zone.b.add(0.6).sub(w.y).mul(1.5).clamp(0, 1)).mul(-0.75).add(1)); }
    return c.mul(light).mul(shade);
  })();
  return m;
}

/**
 * Material of the relief of the rock (Reef.skin): the rock of the ground material, on a sheet that stands out from the
 * ground by its `lift` near the eye and lies down on it at `far.value` metres.
 */
export function skinMaterial(far: { value: number }) {
  const m = new THREE.MeshLambertNodeMaterial();
  const lift: N = attribute<'vec3'>('lift', 'vec3'), limit: N = uniform(far.value).onFrameUpdate(() => far.value), base: N = positionLocal.add(modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz);
  const up: N = varying(smoothstep(0.4, 0.85, base.sub(cameraPosition).length().div(limit)).oneMinus());
  m.positionNode = positionLocal.add(lift.mul(up));
  const w: N = positionWorld, distance: N = w.sub(cameraPosition).length(), flat: N = varying(lift.add(vec3(0, 1e-4, 0)).normalize()), n: N = mix(flat, normalWorldGeometry, up).normalize();
  const zone: N = reefZone.at ? reefZone.at(w.xz) : vec4(1, 0.5, 20, 0), rk = reefRock(w, n, zone.g, distance);
  m.normalNode = cameraViewMatrix.mul(vec4(n.add(rk.bump).normalize(), 0)).xyz;
  const caustics: N = Fn(() => (sea.caustics ? sea.caustics(w, distance) : vec3(1)))();
  const dark: N = zone.a.mul(zone.b.add(0.25).sub(w.y).mul(2).clamp(0, 1)).mul(-0.8).add(1);
  // where the ground below shows sand the sheet is left out, with the same ragged edge
  m.colorNode = Fn(() => { Discard(rockShare(zone.r, flat.y, rk.shadeTex, rk.wander).lessThan(0.5)); return rk.color.mul(depthTint(vec3(w.x, w.y.add(2.5).min(0), w.z), distance)).mul(dark).mul(mix(vec3(1), caustics, smoothstep(0.3, 0.75, flat.y))); })();
  m.emissiveNode = Fn(() => (sea.ambient ? (m.colorNode as N).mul(sea.ambient(w)) : vec3(0)))();
  return m;
}
