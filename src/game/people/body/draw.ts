// Materials and meshes of the crowd. One buffer holds a row per visible figure: where it stands, its colours, and a matrix
// per bone. The vertex shader looks its row up, so no vertex is ever rewritten on the CPU.
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, If, attribute, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, dot, float, hash, interleavedGradientNoise, int, mix,
  normalGeometry, perspectiveDepthToViewZ, positionGeometry, screenCoordinate, screenUV, smoothstep, storage, uint, uniform, uv, varying, vec3, vec4, viewZToPerspectiveDepth, viewportDepthTexture,
} from 'three/tsl';
import type { Detail } from '../../../assets/kit';
import { CAMERA_ONLY, MIRRORED, cacheUniforms } from '../../../world/chunks';
import { day, now } from '../../../world/daylight';
import type { TimeOfDay } from '../../../world/settings';
import { buildBoth } from './mesh';
import { BONE, BONES, PART } from './rig';

// TSL nodes are typed too loosely to carry through the arithmetic below
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Columns of four numbers in a row: place, colours (a garment's is at `hair` + its INK), then three per bone. */
export const ROW = { place: 0, turn: 1, skin: 2, hair: 3, pattern: 10, flags: 11, pose: 12, seat: 13, bones: 14, width: 14 + BONES * 3 } as const;

export interface Stage {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; time: TimeOfDay;
  /** 1 where the sun reaches a point, 0 in the shade of buildings and trees; none in a bare scene. */
  sunlit?: N;
}

export class Painter {
  readonly data: Float32Array; private rows: THREE.StorageBufferAttribute; private top = 0; readonly group = new THREE.Group();
  /** Meshes by detail (2 = near), each holding both sexes, and their shadows by detail 1, 0. */
  private bodies: Mesh[]; private shades: Mesh[]; private casters: Mesh; private at = new THREE.Vector3(); private blobs: Mesh; private spots: Float32Array;
  readonly info = { drawn: 0, triangles: 0, shadows: 0, blobs: 0 };
  /** Off: no shadows and no spots under the feet, for measuring what they cost. */
  decals = true;
  /**
   * What has been drawn so far, for the shadows to find the floor. One node for both materials, so the frame is copied once.
   * They are drawn after everything solid and before the sea (render order 10), which then sees them through the water.
   */
  private depth: N = viewportDepthTexture(screenUV);

  constructor(readonly stage: Stage, readonly capacity: number) {
    this.data = new Float32Array(ROW.width * capacity * 4);
    // a buffer and not a texture, so that only the rows in use are sent to the GPU
    this.rows = new THREE.StorageBufferAttribute(this.data, 4); this.rows.setUsage(THREE.DynamicDrawUsage);
    const body = this.bodyMaterial(), shade = this.shadeMaterial();
    this.bodies = ([0, 1, 2] as Detail[]).map((d) => new Mesh(buildBoth(d), body, capacity, MIRRORED, 0));
    this.shades = ([0, 1] as Detail[]).map((d) => new Mesh(buildBoth(d), shade, capacity, CAMERA_ONLY, 9));
    this.spots = new Float32Array(capacity * 3 * 8);
    this.blobs = this.blobMesh();
    // With a low sun, by moonlight and in the light of a torch the flat shadows above would be wrong on walls and steps.
    // Then the figures near the eye go into the shadow map of moving things instead (shadows.ts): this mesh is never
    // drawn by a camera, only into that map.
    this.casters = new Mesh(this.shades[1].source, body, capacity, CAMERA_ONLY, 0); this.casters.mesh.castShadow = true; this.group.add(this.casters.mesh);
    for (const m of [...this.bodies, ...this.shades, this.blobs]) this.group.add(m.mesh);
    for (const m of this.bodies) m.mesh.receiveShadow = true;
    // three.js would write every uniform of these materials again for each mesh in each frame
    for (const m of [body, shade, this.blobs.mesh.material as THREE.NodeMaterial]) cacheUniforms(m);
    stage.scene.add(this.group);
  }

  begin() { for (const m of [...this.bodies, ...this.shades, this.blobs, this.casters]) m.count = 0; if (this.self) this.self.count = 0; this.info.triangles = 0; this.top = 0; }
  body(female: boolean, detail: number, slot: number) { const m = this.bodies[detail]; m.add(slot); this.top = Math.max(this.top, slot + 1); this.info.triangles += m.source.userData.triangles[+female]; }
  // Negative slots draw a complete sitter in the reflection only.
  reflected(slot: number) { this.bodies[1].add(-1-slot); this.top = Math.max(this.top, slot+1); }
  /** The player's own body from the neck down and without arms, which are drawn by game/hands. */
  own(slot: number) {
    if (!this.self) { this.self = new Mesh(ownBody(), this.bodies[2].mesh.material as THREE.Material, 1, CAMERA_ONLY, 0); this.self.mesh.receiveShadow = true; this.group.add(this.self.mesh); }
    this.self.add(slot); this.top = Math.max(this.top, slot + 1);
  }
  private self: Mesh | null = null;
  shade(detail: number, slot: number) { if (now.sun.y < 0.7) this.casters.add(slot); else this.shades[detail].add(slot); }
  /** A soft dark spot on the floor: radius in metres, darkness 0..1. */
  blob(x: number, y: number, z: number, radius: number, dark: number) {
    const b = this.blobs; if (b.count >= this.capacity * 3) return;
    const k = b.count++ * 8, d = this.spots; d[k] = x; d[k + 1] = y; d[k + 2] = z; d[k + 3] = radius; d[k + 4] = dark;
  }
  end() {
    const i = this.info; i.drawn = i.shadows = 0;
    for (const m of this.bodies) { m.flush(); i.drawn += m.count; }
    this.self?.flush();
    for (const m of this.shades) { m.flush(); i.shadows += m.count; }
    { // the real shadows: all figures of the list around the eye share the one map
      const c = this.casters, cast = (this.stage.sunlit as { cast?(key: unknown, c: unknown): void } | undefined)?.cast?.bind(this.stage.sunlit);
      c.flush(); c.mesh.visible = false; i.shadows += c.count;
      cast?.('people', c.count && this.decals ? { at: this.at.copy(this.stage.camera.position), meshes: [c.mesh], radius: 11 } : null);
    }
    if (!this.decals) { this.blobs.count = 0; for (const m of this.shades) { m.count = 0; m.flush(); } }
    const b = this.blobs; b.mesh.visible = b.count > 0; b.geometry.instanceCount = b.count; i.blobs = b.count;
    if (b.count) { const a = b.buffer!; a.clearUpdateRanges(); a.addUpdateRange(0, b.count * 8); a.needsUpdate = true; }
    // only the rows up to the last figure that is drawn
    if (this.top) { this.rows.clearUpdateRanges(); this.rows.addUpdateRange(0, this.top * ROW.width * 4); this.rows.needsUpdate = true; }
  }
  /** Draws every mesh once with one figure, so that shaders and buffers exist before anybody comes into view. */
  warm(slot: number) { this.begin(); for (const d of [0, 1, 2]) this.body(false, d, slot); this.own(slot); for (const d of [0, 1]) this.shade(d, slot); this.blob(0, -500, 0, 0.1, 0); this.end(); }

  /** The vertex of the rest pose taken to the world, and what the fragment shader needs. Call once per material. */
  private figure() {
    const rows4: N = storage(this.rows, 'vec4').toReadOnly(), slot = attribute<'float'>('slot', 'float'), first = int(slot.add(.5).abs()).mul(ROW.width), load = (col: N): N => rows4.element(first.add(col));
    const skin = attribute('skin', 'vec4') as N, paint = attribute('paint', 'vec4') as N, cut = attribute('cut', 'vec3') as N, tint = attribute('tint', 'vec3') as N;
    const place = load(int(ROW.place)).toVar('place'), facing = load(int(ROW.turn)).toVar('facing'), flags = load(int(ROW.flags)).toVar('flags');
    const skinTexel = load(int(ROW.skin)).toVar('skinTexel'), hairTexel = load(int(ROW.hair)).toVar('hairTexel');
    const code = paint.w, garment = load(int(code.add(ROW.hair + 0.5))).toVar('garment');
    const covered = code.greaterThan(0.5).and(cut.x.lessThan(garment.w)).toVar('covered');
    // parts that this figure does not wear or hold shrink to a point
    // 0–31 male, 32–63 female, 64+ shared accessories and hands
    const woman = skin.w.greaterThan(31.5), shared = skin.w.greaterThan(63.5), part = skin.w.mod(32);
    const underSkirt = code.equal(2).and(garment.w.equal(0)).and(cut.x.lessThan(0));
    const support = load(int(ROW.seat));
    const mask = uint(support.w.add(.5));
    const accessory = mask.shiftRight(uint(part.sub(PART.torch).max(0).add(.5))).bitAnd(uint(1)).equal(uint(1));
    const shown = underSkirt.not().and(shared.or(woman.equal(flags.z.greaterThan(0.5)))).and(part.greaterThan(23.5).select(accessory,part.lessThan(0.5).or(uint(hairTexel.w.add(0.5)).shiftRight(uint(part.add(0.5))).bitAnd(uint(1)).equal(uint(1)))));
    const tailor = attribute('tailor', 'vec4') as N;
    const skirt = part.equal(PART.skirt), seat = skirt.select(flags.w, float(0));
    const fabric = covered.and(code.lessThan(2.5).or(code.equal(6)));
    const cuff = tailor.w.lessThan(-1).and(garment.w.sub(cut.x).abs().lessThan(0.003));
    const limb = fabric.and(cut.x.greaterThan(-0.5));
    const bone = (i: N) => { const at = int(i.mul(3).add(ROW.bones + 0.5)); return [load(at), load(at.add(1)), load(at.add(2))]; };
    const a = bone(skin.x), b = bone(skin.y), w = mix(skin.z, tailor.w, seat);
    // Creases darken where neighbouring bones turn against one another.
    const bend = float(1).sub(a[0].y.mul(b[0].y).add(a[1].y.mul(b[1].y)).add(a[2].y.mul(b[2].y))).clamp(0, 1);
    const pose = load(int(ROW.pose)).toVar('pose');
    const relaxed = part.equal(PART.openR).select(pose.y, part.equal(PART.openL).select(pose.z, float(0)));
    const facial = skin.x.equal(BONE.head).and(part.equal(0));
    const face = facial.select(pose.x.max(0), float(0));
    const shout = facial.select(pose.x.negate().max(0).mul(cut.x.max(0)), float(0));
    const shape = facial.select(pose.w, float(0));
    const jaw: N = smoothstep(1.45, 1.53, positionGeometry.y).oneMinus().mul(shape);
    const features = vec3((positionGeometry.x as N).mul(jaw).mul(0.085), jaw.mul(-0.004).sub(shout), tailor.w.mul(shape).mul(0.004));
    const ease = limb.and(cuff.not()).select(float(1), seat.add(relaxed).add(face));
    const sole = covered.and(code.equal(3)).and(cut.x.greaterThan(0)).select(float(0.004), float(0));
    const blink = facial.or(skin.x.equal(BONE.irisR)).or(skin.x.equal(BONE.irisL)).select(skinTexel.w, float(0));
    // Past a bent knee the front of the skirt falls toward the shin.
    // On a lounger the same panels continue straight along the legs.
    const hem = skirt.select(support.x, float(0)).mul(smoothstep(0.434, 0.461, positionGeometry.y).oneMinus())
      .mul(smoothstep(-0.08, 0.09, positionGeometry.z));
    const drape = vec3(0, -0.012, -0.092).mul(hem);
    const rest = positionGeometry.add(drape).add(features).add(tailor.xyz.mul(ease)).add(normalGeometry.mul(sole))
      .add(vec3(0, cut.y, cut.z).mul(blink)).toVar('rest');
    const rows: N[] = [0, 1, 2].map((i) => mix(b[i], a[i], w).toVar(`bone${i}`));
    const one = vec4(rest, 1), posed = vec3(dot(rows[0], one), dot(rows[1], one), dot(rows[2], one)).toVar();
    // Compress the underside of the lap against the cushion. Release at
    // the front edge so trouser legs and the hem still turn down freely.
    const contact = support.x.mul(smoothstep(support.z, support.z.add(0.066), posed.z).oneMinus());
    const lift = support.y.sub(posed.y).max(0).mul(contact);
    const model = posed.add(vec3(0, code.equal(2).and(positionGeometry.y.greaterThan(0.49)).or(skirt).select(lift, float(0)), 0));
    const localNormal = normalGeometry.add(vec3(0, limb.select(cut.y, float(0)), 0));
    const normal = vec3(dot(rows[0].xyz, localNormal), dot(rows[1].xyz, localNormal), dot(rows[2].xyz, localNormal));
    const c = facing.x, s = facing.y, spin = (v: N): N => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    const world = place.xyz.add(spin(model).mul(place.w));
    const wrinkle = limb.and(tailor.w.greaterThan(-1)).select(tailor.w.mul(bend.mul(0.85).add(1)), float(0));
    const colour = covered.select(garment.rgb, skinTexel.rgb).mul(paint.z).add(skinTexel.rgb.mul(paint.x)).add(hairTexel.rgb.mul(paint.y)).add(tint).mul(cuff.select(float(0.46), wrinkle.add(1)));
    const printed = covered.and(code.lessThan(1.5).or(code.greaterThan(5.5))).select(float(1), float(0));
    const duty = support.w.greaterThan(0).select(float(1), float(0));
    const lens = part.equal(PART.torch).select(tint.x.sub(1).max(0),float(0));
    return { slot, duty, lens, load, place, facing, flags, shown, world, normal: spin(normal), colour, rest, printed, skinShare: paint.x.add(covered.select(float(0), paint.z)), fabric: fabric.select(float(1), float(0)), hair: part.greaterThan(0).select(paint.y, float(0)) };
  }

  private bodyMaterial() {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), f = this.figure(), main = this.stage.camera;
    // the mirror draws only the figures at the water; every other camera draws them all
    const mirror = uniform(0).onRenderUpdate(({ camera }) => (camera === main || !(camera as THREE.PerspectiveCamera | undefined)?.isPerspectiveCamera ? 0 : 1));
    const seen = f.shown.and(mirror.lessThan(.5).select(f.slot.greaterThanEqual(0), f.flags.x.greaterThan(.5)));
    m.positionNode = seen.select(f.world, f.place.xyz);
    const V = (node: N, name: string): N => varying(node, name);
    const normal = V(f.normal, 'figureNormal'), base = V(f.colour, 'figureColour'), rest = V(f.rest, 'figureRest'), printed = V(f.printed, 'figurePrint');
    const pattern = V(f.load(int(ROW.pattern)), 'figurePattern'), fade = V(f.facing.w, 'figureFade'), skinShare = V(f.skinShare, 'figureSkin');
    const cloth = V(f.fabric, 'fabric'), hair = V(f.hair, 'hairAmount');
    const proximity = V(float(1).sub(smoothstep(1.5, 5.9, cameraPosition.sub(f.place.xyz).length())), 'proximity');
    m.normalNode = cameraViewMatrix.mul(vec4(normal.normalize(), 0)).xyz.normalize();
    m.colorNode = Fn(() => {
      Discard(fade.lessThan(interleavedGradientNoise(screenCoordinate.xy).mul(0.98).add(0.01)));
      const out = base.toVar();
      If(printed.greaterThan(0.5).and(pattern.w.greaterThan(0.5)), () => {
        // flowers: five petals in the cells of a grid through the cloth; stripes: bands across it. Both melt into their mean when small
        const q = rest.div(0.068), cell = q.floor(), seed = cell.x.add(cell.y.mul(57)).add(cell.z.mul(131));
        const centre = q.fract().sub(0.5).add(vec3(hash(seed).sub(0.5), hash(seed.add(3)).sub(0.5), hash(seed.add(5)).sub(0.5)).mul(0.45));
        // blossoms of several sizes in the second colour, leaves in a darker shade of the cloth between them
        const petal = centre.x.add(0.0001).atan(centre.y).mul(5).add(seed).cos().mul(0.19).add(0.93);
        const size = hash(seed.add(11)).mul(0.16).add(0.25).mul(petal), far = centre.length(), leaf = hash(seed.add(13)).greaterThan(0.62), flower = smoothstep(size.sub(0.07), size, far).oneMinus().mul(hash(seed.add(9)).greaterThan(0.22).select(float(1), float(0)));
        const print = leaf.select(base.mul(0.45), mix(pattern.rgb, base.mul(1.3), smoothstep(0.046, 0.078, far).oneMinus()));
        const stripe = smoothstep(0.2, 0.3, rest.y.div(0.06).fract().sub(0.5).abs());
        const fine = smoothstep(0.7, 0.25, q.fwidth().length()), flowers = pattern.w.lessThan(1.5);
        out.assign(mix(out, flowers.select(print, pattern.rgb), mix(flowers.select(float(0.2), float(0.4)), flowers.select(flower, stripe), fine).mul(0.92)));
      });
      // Crossed yarns in rest space. Filter each direction before it gets
      // smaller than a pixel and fade the material into the middle mesh.
      const warp = rest.x.add(rest.z.mul(0.71)).mul(1560), weft = rest.y.add(rest.x.mul(0.068)).add(rest.z.mul(0.11)).mul(1710);
      const thread = (v: N) => v.sin().mul(smoothstep(0.7, 3, v.fwidth()).oneMinus());
      const grain = thread(warp).mul(thread(weft)).mul(0.125).add(thread(weft.mul(0.53)).mul(thread(warp.mul(0.57))).mul(0.052));
      out.mulAssign(grain.mul(cloth).mul(proximity).add(1));
      const strand = rest.x.add(rest.z.mul(0.35)).add(rest.y.mul(33).add(rest.x.mul(27)).sin().mul(0.004));
      const fibre = strand.mul(1440).add(strand.mul(248).sin().mul(2.1)).add(rest.z.mul(394));
      out.mulAssign(thread(fibre).mul(0.22).add(thread(strand.mul(778)).mul(0.11)).mul(hair).mul(proximity).add(1));
      const grainPhase = rest.z.mul(361).sin().mul(2).add(rest.x.mul(297).sin().mul(2.6));
      const freckle = thread(rest.x.mul(1180).add(grainPhase)).mul(thread(rest.y.mul(1314).sub(grainPhase)));
      out.mulAssign(freckle.mul(0.029).mul(skinShare).mul(proximity).add(1));
      return vec4(out, 1);
    })();
    const reflected = day.skyLight.mul(day.daylight.oneMinus()).mul(V(f.duty,'onDuty'));
    m.emissiveNode = reflected.mul(base).mul(.38).add(vec3(1,.81,.48).mul(V(f.lens,'torchLens')));
    m.roughnessNode = float(0.88).sub(skinShare.mul(0.22)).sub(hair.mul(0.21)).clamp(0.46, 0.92); m.metalnessNode = float(0);
    return m;
  }

  /**
   * For whatever darkens the floor: is the surface that is already drawn at this pixel the floor at `level`, and a depth just
   * in front of that surface. The depth is the same for every triangle that covers the pixel, so with "less" as the depth
   * test only the first of them is drawn: a pixel is darkened once however many shadows lie on it. Reading the frame
   * instead of trusting the height also puts shadows on sand that rises above its collision surface, and keeps them off
   * the air beside a jetty.
   */
  private onFloor(level: N) {
    const project = cameraProjectionMatrix as N, ndc = screenUV.mul(2).sub(1);
    const ray = cameraWorldMatrix.mul(vec4(ndc.x.div(project.element(int(0)).x), ndc.y.negate().div(project.element(int(1)).y), -1, 0)).xyz;
    const there = perspectiveDepthToViewZ(this.depth, cameraNear, cameraFar).negate(), height = cameraPosition.y.add(ray.y.mul(there)).sub(level);
    return { off: height.lessThan(-0.16).or(height.greaterThan(0.06)), depth: viewZToPerspectiveDepth(there.mul(0.998).sub(0.006).negate(), cameraNear, cameraFar) };
  }

  /** The shadow of a figure on the floor it stands on: the same mesh, laid flat along the sunlight, darkening what is there. */
  private shadeMaterial() {
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, toneMapped: false, depthWrite: true, depthFunc: THREE.LessDepth, side: THREE.DoubleSide }), f = this.figure(), sun: N = day.sun;
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.ZeroFactor; m.blendDst = THREE.SrcColorFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
    const floor = f.facing.z, down = f.world.y.sub(floor).max(0).div(sun.y.max(0.2));
    m.positionNode = f.shown.and(f.flags.y.greaterThan(0.001)).select(vec3(f.world.x.sub(down.mul(sun.x)), floor.add(0.02), f.world.z.sub(down.mul(sun.z))), f.place.xyz);
    const level: N = (varying(floor, 'shadeFloor') as N).setInterpolation('flat'), strength: N = (varying(f.flags.y, 'shadeStrength') as N).setInterpolation('flat'), on = this.onFloor(level);
    m.depthNode = on.depth;
    // what the sun adds to the light of the sky on a floor: taking it away leaves this share
    const sky: N = day.skyLight, direct: N = (day.sunLight as N).mul(sun.y.max(0)), left: N = sky.div(sky.add(direct));
    m.colorNode = Fn(() => {
      Discard(on.off);
      const lit = this.stage.sunlit ? float(this.stage.sunlit) : float(1);
      return vec4(mix(vec3(1), left, strength.mul(lit)), 1);
    })();
    return m;
  }

  private blobMesh() {
    const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), g = new THREE.InstancedBufferGeometry();
    for (const k of ['position', 'uv']) g.setAttribute(k, quad.getAttribute(k)); g.setIndex(quad.index);
    const buffer = new THREE.InstancedInterleavedBuffer(this.spots, 8); buffer.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('spot', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('dark', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, toneMapped: false, depthWrite: false });
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.ZeroFactor; m.blendDst = THREE.SrcColorFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
    const spot = attribute('spot', 'vec4') as N, dark = attribute('dark', 'vec4') as N;
    m.positionNode = vec3((positionGeometry.x as N).mul(spot.w).add(spot.x), spot.y.add(0.02), (positionGeometry.z as N).mul(spot.w).add(spot.z));
    const strength: N = (varying(dark.x, 'blobDark') as N).setInterpolation('flat'), level: N = (varying(spot.y, 'blobFloor') as N).setInterpolation('flat'), on = this.onFloor(level);
    m.depthNode = on.depth;
    m.colorNode = Fn(() => {
      Discard(on.off);
      const d = uv().sub(0.5).length().mul(2).clamp(0, 1), soft = d.mul(d).oneMinus(); // 1 in the middle, 0 at the rim
      return vec4(mix(vec3(1), vec3(0.42, 0.44, 0.48), soft.mul(soft).mul(strength)), 1);
    })();
    const out = new Mesh(g, m, 0, CAMERA_ONLY, 8); out.buffer = buffer;
    return out;
  }
}

/** The finest model of a man less whatever one never sees of oneself. */
function ownBody() {
  const g = buildBoth(2), skin = g.getAttribute('skin'), old = g.index!, keep: number[] = [], drop = (i: number) => { const b = skin.getZ(i) >= 0.5 ? skin.getX(i) : skin.getY(i); return skin.getW(i) > 0.5 || b === BONE.head || b === BONE.irisR || b === BONE.irisL || (b >= BONE.armR && b <= BONE.handL); };
  for (let i = 0; i < old.count; i += 3) { const a = old.getX(i), b = old.getX(i + 1), c = old.getX(i + 2); if (!drop(a) && !drop(b) && !drop(c)) keep.push(a, b, c); }
  const out = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) out.setAttribute(k, g.getAttribute(k)); out.setIndex(keep); return out;
}

/** One geometry drawn once per figure in its list. */
class Mesh {
  readonly mesh: THREE.Mesh; readonly geometry: THREE.InstancedBufferGeometry;
  private slots: Float32Array | null = null; private attribute: THREE.InstancedBufferAttribute | null = null; buffer: THREE.InstancedInterleavedBuffer | null = null;
  count = 0;
  constructor(readonly source: THREE.BufferGeometry, material: THREE.Material, capacity: number, layer: number, order: number) {
    if (source instanceof THREE.InstancedBufferGeometry) this.geometry = source;
    else {
      const g = (this.geometry = new THREE.InstancedBufferGeometry());
      for (const k of Object.keys(source.attributes)) g.setAttribute(k, source.getAttribute(k));
      g.setIndex(source.index);
      this.slots = new Float32Array(capacity); this.attribute = new THREE.InstancedBufferAttribute(this.slots, 1); this.attribute.setUsage(THREE.DynamicDrawUsage); g.setAttribute('slot', this.attribute);
    }
    this.geometry.instanceCount = 0;
    const m = (this.mesh = new THREE.Mesh(this.geometry, material));
    m.frustumCulled = false; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = false; m.visible = false; m.renderOrder = order; m.layers.set(layer);
  }
  add(slot: number) { if (this.slots && this.count < this.slots.length) this.slots[this.count++] = slot; }
  flush() {
    this.mesh.visible = this.count > 0; this.geometry.instanceCount = this.count;
    if (this.count && this.attribute) { this.attribute.clearUpdateRanges(); this.attribute.addUpdateRange(0, this.count); this.attribute.needsUpdate = true; }
  }
}
