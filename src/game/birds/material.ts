import * as THREE from 'three/webgpu';
import { Discard, Fn, atan, attribute, cameraPosition, cameraViewMatrix, cos, float, floor, mix, normalGeometry, positionGeometry, sin, smoothstep, step, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { day } from '../../world/daylight';
import type { TimeOfDay } from '../../world/settings';
import { speckle } from '../fish/material';

type F = Node<'float'>; type V3 = Node<'vec3'>; type V4 = Node<'vec4'>;
const v4 = (name: string) => attribute<'vec4'>(name, 'vec4') as unknown as V4, v3 = (name: string) => attribute<'vec3'>(name, 'vec3') as unknown as V3;

/**
 * The one material of everything that flies. A model has two places for every vertex, at rest and in flight (see build.ts); an
 * instance says how far it is between them, and the vertex shader beats the wings, bends the neck, turns the head and moves the legs.
 * Instance data, in the order of Flock.add in render.ts:
 *  iPos  x, y, z of the feet, size           iRot  heading, pitch, roll, how far the wings are open
 *  iBeat phase, size of the beat, angle at which the wings are held, visibility
 *  iWalk length of the step, its phase, bend of the neck, turn of the head
 *  iPose forward tilt of the body, crouch, legs stretched back, neck drawn in
 *  iLeg  only while iPose.z is 2 or more, for the heron: turn of tibia and tarsus, right and left; iWalk.x, y are then turn of the
 *        toes and sideways swing, and the fraction of iPose.z says how close the legs lie together
 */
export function birdMaterial(_t?: TimeOfDay) {
  const m = new THREE.MeshLambertNodeMaterial();
  const iPos = v4('iPos'), iRot = v4('iRot'), iBeat = v4('iBeat'), iWalk = v4('iWalk'), iPose = v4('iPose'), iLeg = v4('iLeg'), anim = v4('anim'), skin = v4('skin'), pivot = v4('pivot'), joint = v4('joint'), fly = v3('fly'), flyNormal = v3('flyNormal'), tint = v3('tint'), tintRest = v3('tintRest');
  const side = anim.x, isWing = side.abs(), leg = anim.z.abs().min(1), isLeg = step(0.001, leg), neck = anim.y;
  const turn = (v: V3, yaw: F, pitch: F, roll: F) => {
    const cr = cos(roll), sr = sin(roll), cp = cos(pitch), sp = sin(pitch), cy = cos(yaw), sy = sin(yaw);
    const y1 = v.y.mul(cr).sub(v.z.mul(sr)), z1 = v.y.mul(sr).add(v.z.mul(cr)), x2 = v.x.mul(cp).sub(y1.mul(sp)), y2 = v.x.mul(sp).add(y1.mul(cp));
    return vec3(x2.mul(cy).add(z1.mul(sy)), y2, z1.mul(cy).sub(x2.mul(sy))) as unknown as V3;
  };

  // --- in flight: the arm turns about the shoulder, the hand follows a little later and further
  const out = fly.z.mul(side).sub(joint.z).max(0), arm = out.min(joint.x), hand = out.sub(joint.x).max(0), rise = fly.y.sub(joint.y);
  const a1 = iBeat.z.add(iBeat.y.mul(sin(iBeat.x))), a2 = iBeat.z.add(joint.w).add(iBeat.y.mul(1.3).mul(sin(iBeat.x.sub(0.85)))), lift = cos(iBeat.x).mul(iBeat.y);
  const a = mix(a1, a2, smoothstep(joint.x.mul(0.75), joint.x.mul(1.35), out)), reach = hand.mul(lift.max(0).mul(0.32).oneMinus());
  // on the way down the front edge goes first, on the way up the back edge
  const twist = lift.mul(out.div(joint.x)).mul(0.16);
  const wingY = joint.y.add(arm.mul(sin(a1))).add(reach.mul(sin(a2))).add(rise.mul(cos(a))).add(fly.x.mul(twist)), wingZ = joint.z.add(arm.mul(cos(a1))).add(reach.mul(cos(a2))).sub(rise.mul(sin(a))).mul(side);
  const beaten = mix(fly, vec3(fly.x.sub(hand.mul(lift.max(0)).mul(0.25)), wingY, wingZ), isWing) as unknown as V3;
  const nz = flyNormal.z.mul(side), beatenN = mix(flyNormal, vec3(flyNormal.x.sub(twist.mul(flyNormal.y)), flyNormal.y.mul(cos(a)).add(nz.mul(sin(a))), nz.mul(cos(a)).sub(flyNormal.y.mul(sin(a))).mul(side)), isWing) as unknown as V3;

  // --- at rest: steps, crouching, a bent neck and a turned head
  const phase = iWalk.y.add(step(0, anim.z).mul(Math.PI)), swing = sin(phase).mul(iWalk.x).mul(0.5), raise = cos(phase).max(0).mul(iWalk.x);
  const rest = positionGeometry, bent = leg.mul(leg.oneMinus()).mul(4);
  const legs = vec3(rest.x.add(swing.mul(leg)).sub(bent.mul(raise.mul(0.35).add(iPose.y.max(0).mul(0.8)))), rest.y.add(raise.mul(0.42).mul(leg.mul(leg))).sub(iPose.y.mul(leg.oneMinus())), rest.z) as unknown as V3;
  const look = iWalk.w.mul(smoothstep(0.6, 1, neck)), dx = rest.x.sub(pivot.z), headX = pivot.z.add(dx.mul(cos(look))).add(rest.z.mul(sin(look))), headZ = rest.z.mul(cos(look)).sub(dx.mul(sin(look)));
  const nod = iWalk.z.mul(neck), nx = headX.sub(pivot.x), ny = rest.y.sub(pivot.y), cn = cos(nod), sn = sin(nod);
  const headed = vec3(pivot.x.add(nx.mul(cn)).add(ny.mul(sn)), pivot.y.add(ny.mul(cn)).sub(nx.mul(sn)), headZ);
  const ct = cos(iPose.x), st = sin(iPose.x), tx = headed.x, ty = headed.y.sub(pivot.w);
  const upright = vec3(tx.mul(ct).add(ty.mul(st)), pivot.w.add(ty.mul(ct)).sub(tx.mul(st)).sub(iPose.y), headed.z);
  const resting = mix(upright, legs, isLeg) as unknown as V3;
  const n0 = normalGeometry, n1x = n0.x.mul(cos(look)).add(n0.z.mul(sin(look))), n1z = n0.z.mul(cos(look)).sub(n0.x.mul(sin(look))), full = nod.add(iPose.x.mul(isLeg.oneMinus())), cf = cos(full), sf = sin(full);
  const restN = vec3(n1x.mul(cf).add(n0.y.mul(sf)), n0.y.mul(cf).sub(n1x.mul(sf)), n1z) as unknown as V3;

  // --- between the two, then into the world
  const open = mix(mix(iRot.w, iPose.w, neck), iPose.z, isLeg), bob = iBeat.y.mul(sin(iBeat.x)).mul(joint.x).mul(-0.12).mul(iRot.w);
  // a leg turns about the hip on its way back and bends while it does; mixing its two places would shorten it instead
  const ax = legs.x, ay = legs.y.sub(pivot.w), bx = fly.x, by = fly.y.sub(pivot.w), u = iPose.z, sweep = atan(ax.mul(by).sub(ay.mul(bx)), ax.mul(bx).add(ay.mul(by))).mul(u);
  const drawn = mix(vec2(ax, ay).length(), vec2(bx, by).length(), u).div(vec2(ax, ay).length().max(1e-4)).mul(u.mul(u.oneMinus()).max(0).mul(-0.9).add(1)), cs = cos(sweep), ss = sin(sweep);
  // the heron's legs are chains of bones (legs.ts): each part turns about the joint above it
  const linked = step(1.5, iPose.z), bones = mix(iLeg.zw, iLeg.xy, step(0, anim.z)), spin = (v: Node<'vec2'>, a: F) => vec2(v.x.mul(cos(a)).sub(v.y.mul(sin(a))), v.x.mul(sin(a)).add(v.y.mul(cos(a)))) as unknown as Node<'vec2'>;
  const tibia = bones.x as unknown as F, tarsus = bones.y as unknown as F, toes = tarsus.sub(iWalk.x) as unknown as F, flat = rest.xy, hip = vec2(-0.03, 0.56), ankle = vec2(-0.02, 0.31), sole = vec2(0, 0.012);
  const joint1 = hip.add(vec2(-0.06, 0.015).mul(iRot.w)).sub(vec2(0, iPose.y)), joint2 = joint1.add(spin(ankle.sub(hip) as unknown as Node<'vec2'>, tibia)), joint3 = joint2.add(spin(sole.sub(ankle) as unknown as Node<'vec2'>, tarsus));
  const below = smoothstep(0.44, 0.56, leg), isToe = step(1.5, anim.z.abs());
  const chain = mix(mix(joint1.add(spin(flat.sub(hip) as unknown as Node<'vec2'>, tibia)), joint2.add(spin(flat.sub(ankle) as unknown as Node<'vec2'>, tarsus)), below), joint3.add(spin(flat.sub(sole) as unknown as Node<'vec2'>, toes)), isToe);
  const bone = mix(mix(tibia, tarsus, below), toes, isToe).mul(isLeg).mul(linked), chainZ = rest.z.sub(anim.z.sign().mul(0.017).mul(iPose.z.sub(2)).mul(leg)).add(iWalk.y.mul(leg).mul(0.5)), boneN = vec3(n0.x.mul(cos(bone)).sub(n0.y.mul(sin(bone))), n0.x.mul(sin(bone)).add(n0.y.mul(cos(bone))), n0.z);
  const swung = vec3(ax.mul(cs).sub(ay.mul(ss)).mul(drawn), ax.mul(ss).add(ay.mul(cs)).mul(drawn), mix(legs.z, fly.z, u));
  const other = mix(mix(resting, beaten.sub(vec3(0, iPose.y.mul(linked), 0)), open).sub(vec3(0, pivot.w, 0)), swung, isLeg.mul(smoothstep(0.1, 0.35, leg)));
  const shape = mix(other, vec3(chain.x, chain.y.sub(pivot.w), chainZ), isLeg.mul(linked)) as unknown as V3;
  // hanging legs hang straight down however the body is tilted; stretched back they follow it
  const yaw = iRot.x as unknown as F, pitch = iRot.y.mul(mix(float(1), u.clamp(0, 1), isLeg)) as unknown as F, roll = iRot.z as unknown as F;
  const placed = turn(shape, yaw, pitch, roll).add(vec3(0, pivot.w.add(bob), 0)).mul(iPos.w).add(iPos.xyz);
  m.positionNode = placed;
  const nw = varying(turn(mix(mix(restN, beatenN, open), boneN, isLeg.mul(linked)) as unknown as V3, yaw, pitch, roll), 'birdNormal').normalize() as unknown as V3;
  m.normalNode = cameraViewMatrix.mul(vec4(nw, 0)).xyz.normalize();

  const world = varying(placed, 'birdWorld') as unknown as V3, seen = varying(iBeat.w, 'birdSeen'), near = varying(smoothstep(16, 5, iPos.xyz.sub(cameraPosition).length()), 'birdNear'), kind = varying(skin.z, 'birdKind'), at = varying(skin.xy, 'birdSkin') as unknown as Node<'vec2'>;
  const paint = varying(mix(tintRest, tint, iRot.w), 'birdTint') as unknown as V3;
  // feathers: rows of rounded tips on body and coverts, long vanes with a shaft towards the back edge of the wing, scales on legs
  const spread = varying(iRot.w, 'birdOpen');
  const chance = (p: F, q: F) => p.mul(12.9898).add(q.mul(78.233)).sin().mul(43758.5453).fract();
  const tips = (u: F, v: F, strength: number) => { const row = floor(v), x = u.add(row.mul(0.5)), f = x.fract().sub(0.5), e = v.sub(row).sub(f.mul(f).mul(1.5)).fract(); return smoothstep(0.0, 0.4, e).oneMinus().mul(chance(floor(x), row).mul(0.8).add(0.35)).mul(-strength).add(1); };
  const vanes = (u: F) => { const f = u.fract().sub(0.5).abs(); return smoothstep(0.5, 0.36, f).mul(0.26).add(0.79).mul(smoothstep(0.0, 0.05, f).mul(0.12).add(0.88)); };
  const pattern = Fn(() => {
    const body = tips(at.x as unknown as F, at.y as unknown as F, 0.16), covert = tips(at.x.mul(1.3) as unknown as F, at.y.mul(9) as unknown as F, 0.24);
    // folded, the long feathers lie along the body and the small ones cover the shoulder
    const lying = mix(tips(at.y.mul(9) as unknown as F, at.x.mul(0.8) as unknown as F, 0.24), vanes(at.y.mul(7).add(at.x.mul(0.09)) as unknown as F), smoothstep(5, 9, at.x));
    const plume = mix(lying, mix(covert, vanes(at.x as unknown as F), smoothstep(0.42, 0.5, at.y)), smoothstep(0.35, 0.65, spread)), scale = smoothstep(0.0, 0.25, at.y.fract()).mul(0.14).add(0.88);
    const p = kind.lessThan(0.5).select(float(1), kind.lessThan(1.5).select(body, kind.lessThan(2.5).select(plume, scale)));
    return mix(float(1), p, near);
  });
  const albedo = paint.mul(pattern());
  m.colorNode = Fn(() => { Discard(seen.lessThan(speckle().mul(0.98).add(0.01))); return albedo; })();
  const sun = day.sun, light = day.sunLight.mul(1 / Math.PI), view = cameraPosition.sub(world).normalize(), half = view.add(sun).normalize();
  // light through thin feathers seen from below, and the glint of an eye or a wet bill
  const through = varying(anim.w.mul(iRot.w), 'birdThin'), gloss = varying(skin.w, 'birdGloss');
  m.emissiveNode = paint.mul(light).mul(nw.dot(sun).negate().max(0)).mul(through).mul(0.7).add(light.mul(nw.dot(half).max(0).pow(mix(float(14), float(180), gloss))).mul(gloss.mul(gloss)).mul(0.9));
  return m;
}
