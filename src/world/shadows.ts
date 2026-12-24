import * as THREE from 'three/webgpu';
import { Fn, If, float, interleavedGradientNoise, positionLocal, positionWorld, renderGroup, screenCoordinate, shadow, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { day } from './daylight';
import { offline } from './offline';
import type { Tier } from './settings';

/** A light that only owns a shadow camera. */
class ShadowLight extends THREE.Object3D { target = new THREE.Object3D(); shadow!: THREE.DirectionalLightShadow; castShadow = true }
/** The parts of three's ShadowNode used here. Its types do not declare them. */
interface MapNode { shadowMap: THREE.RenderTarget | null; updateShadow(frame: unknown): void; renderShadow(frame: unknown): void }

interface Part { mesh: THREE.Mesh; triangles: number; sphere: THREE.Sphere; still: boolean }
/** One object with its detail levels, from fine to coarse. */
interface Caster { at: THREE.Vector3; levels: { distance: number; parts: Part[] }[]; first: number }

/** One shadow map. It draws the lists of meshes that it is given, not the scene. */
class ShadowMap {
  readonly light = new ShadowLight();
  readonly node: Node<'float'>;
  readonly center = uniform(new THREE.Vector3(1e6, 0, 0)).setGroup(renderGroup);
  /** What the renderer draws into the map when a material first uses it. */
  first: () => { mesh: THREE.Mesh }[] = () => [];
  private draw: (frame: unknown) => void;
  private stage = new THREE.Scene();
  private clear = true;
  /** For the map that shares its texture: draws the other squares, after this one. */
  after: ((renderer: THREE.WebGPURenderer, stage: THREE.Scene, target: THREE.RenderTarget, size: number) => void) | null = null;

  /** `squares` > 1: the texture is that many squares side by side, of which this map is the first; see SpotShadow. */
  constructor(sun: THREE.DirectionalLight, private direction: THREE.Vector3, readonly size: number, public half: number, bias: number, readonly squares = 1) {
    const s = (this.light.shadow = sun.shadow.clone() as THREE.DirectionalLightShadow);
    s.mapSize.set(size * squares, size); s.autoUpdate = false; s.normalBias = bias; s.radius = 1.4;
    const narrow = new THREE.Matrix4().makeScale(1 / squares, 1, 1);
    if (squares > 1) {
      // This map owns its texture from the start: three.js would only create it when the first material that receives
      // shadows is compiled, too late for whoever else reads the other squares in that same material.
      const depth = new THREE.DepthTexture(size * squares, size); depth.name = 'Shadow / moving things and torches'; depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter;
      this.target = new THREE.RenderTarget(size * squares, size, { count: 0 }); this.target.depthTexture = depth; this.own = depth;
    }
    Object.assign(s.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 900 }); s.camera.updateProjectionMatrix();
    s.camera.layers.enableAll();
    this.stage.matrixWorldAutoUpdate = false;
    this.node = shadow(this.light as unknown as THREE.DirectionalLight, s) as unknown as Node<'float'>;
    if (this.target) { const made = { shadowMap: this.target, depthTexture: this.own }; (this.node as unknown as { setupRenderTarget(): unknown }).setupRenderTarget = () => made; }
    const n = this.node as unknown as MapNode;
    this.draw = n.updateShadow.bind(n);
    n.updateShadow = (f) => this.paint((f as { renderer: THREE.WebGPURenderer }).renderer, this.first(), true);
    n.renderShadow = (f) => {
      const { renderer } = f as { renderer: THREE.WebGPURenderer };
      s.updateMatrices(this.light as unknown as THREE.DirectionalLight);
      const target = n.shadowMap;
      if (squares > 1 && target) { s.matrix.premultiply(narrow); target.viewport.set(0, 0, size, size); target.scissor.set(0, 0, size, size); target.scissorTest = true; }
      renderer.autoClear = this.clear;
      renderer.render(this.stage, s.camera);
      if (squares > 1 && target) { this.after?.(renderer, this.stage, target, size); this.stage.children = []; }
    };
  }

  /** Changes the width of the map: for the one that follows moving things. */
  resize(half: number) { if (half === this.half) return; this.half = half; const c = this.light.shadow.camera; Object.assign(c, { left: -half, right: half, top: half, bottom: -half }); c.updateProjectionMatrix(); }

  /** The depth texture, once it exists. */
  get texture() { return this.own ?? (this.node as unknown as MapNode).shadowMap?.depthTexture ?? null; }
  private own: THREE.DepthTexture | null = null; private target: THREE.RenderTarget | null = null;

  /** The map exists once a material that receives shadow has been compiled. */
  get ready() { return !!(this.node as unknown as MapNode).shadowMap; }

  /** Moves the map in steps of whole texels, so that a new map samples the same points and still shadows do not change. */
  aim(p: THREE.Vector3) {
    const texel = (2 * this.half) / this.light.shadow.mapSize.x, m = new THREE.Matrix4().lookAt(this.direction, new THREE.Vector3(), THREE.Object3D.DEFAULT_UP), c = p.clone();
    for (const i of [0, 1]) { const axis = new THREE.Vector3().setFromMatrixColumn(m, i), d = p.dot(axis); c.addScaledVector(axis, Math.round(d / texel) * texel - d); }
    this.center.value.copy(c);
    this.light.target.position.copy(c); this.light.position.copy(c).addScaledVector(this.direction, 450);
    this.light.updateMatrixWorld(); this.light.target.updateMatrixWorld();
  }

  paint(renderer: THREE.WebGPURenderer, parts: { mesh: THREE.Mesh }[], clear: boolean) {
    this.clear = clear;
    this.stage.children = parts.map((p) => p.mesh);
    const visible = parts.map((p) => p.mesh.visible); // the camera may show another detail level
    for (const p of parts) p.mesh.visible = true;
    this.draw({ renderer, scene: this.stage, camera: this.light.shadow.camera });
    parts.forEach((p, i) => { p.mesh.visible = visible[i]; });
    this.stage.children = [];
  }
}

/**
 * A spot light that throws shadows of its own: a torch. Whoever owns it fills in where it is; after each frame `matrix`
 * takes a point of the world to the light's square of the shared depth texture (x, y = place in the texture, z = depth).
 */
export interface SpotShadow { position: THREE.Vector3; direction: THREE.Vector3; /** Half the opening of the cone, radians. */ angle: number; range: number; matrix: THREE.Matrix4 }
/** Spot lights with shadows at a time: each has a square of the texture beside that of the moving things. */
export const SPOTS = 2;

/** Half the width of the map around a moving thing, in metres: enough for a buggy with people in it. */
const MOVER = 2.5;
/** Moving things up to this far apart share the one map that is drawn every frame; it grows to hold them. More maps would not fit: a material may bind sixteen textures. */
const REACH = offline.on ? 60 : 16;
/** Something that moves and casts a shadow: a point near its middle and its meshes (world matrices up to date). */
export interface Cast { at: THREE.Vector3; meshes: THREE.Mesh[]; /** For a crowd around `at`: the map covers this many metres around it. */ radius?: number; /** Above 1 for what must keep its shadow when more things move than there are maps; the default is 1. */ weight?: number }
/** Seconds in which a finished map replaces the old one. */
const FADE = 0.5;

/**
 * Cached shadow maps for one sun: a sharp one around the player, and one over the whole resort, drawn once. When the player
 * walks away from the middle of the sharp map, a second one is drawn a few objects per frame and then faded in.
 */
export class CachedShadow extends THREE.ShadowBaseNode {
  readonly near: ShadowMap[];
  readonly far: ShadowMap;
  /** A map around the moving things nearest to the eye, drawn every frame. The other maps leave those things out. */
  readonly mover: ShadowMap;
  private casts = new Map<unknown, Cast>(); private reach = uniform(MOVER).setGroup(renderGroup); private box = new THREE.Box3(); private middle = new THREE.Vector3(); private parts: { mesh: THREE.Mesh }[] = [];
  private stale = false;
  /** Slices drawn, and finished maps. */
  readonly info = { slices: 0, maps: 0 };
  private casters: Caster[] = [];
  private active = 0;
  /** Share of the pixels that read near[1]. */
  private share = uniform(0).setGroup(renderGroup);
  private queue: Part[][] | null = null;
  private fading = false;
  private at = new THREE.Vector3(1e6, 0, 0); private last = 0;

  private direction: THREE.Vector3;

  private turned = false;

  constructor(light: THREE.DirectionalLight, private tier: Tier, private resort: { center: THREE.Vector3; radius: number }) {
    super(light);
    const direction = (this.direction = light.position.clone().sub(light.target.position).normalize());
    this.near = [0, 1].map(() => new ShadowMap(light, direction, tier.nearShadow, tier.nearRange * 1.12, 0.05));
    this.far = new ShadowMap(light, direction, tier.farShadow, resort.radius, 0.35);
    this.far.aim(resort.center);
    this.mover = new ShadowMap(light, direction, offline.on ? 4096 : tier.nearShadow > 4096 ? 1024 : 512, MOVER, 0.02, 1 + SPOTS);
    this.mover.after = (renderer, stage, target, size) => this.drawSpots(renderer, stage, target, size);
    // things that can move are left out of the map that is never drawn again
    this.far.first = () => this.casters.filter((c) => c.levels[0].parts.every((p) => p.still)).flatMap((c) => c.levels[offline.on ? 0 : Math.min(1, c.levels.length - 1)].parts);
    this.near[0].first = () => this.inside(this.near[0]);
  }

  /** Reads what casts shadow. Plants use their middle detail level and stand still: a cached shadow cannot sway. */
  collect(roots: THREE.Object3D[], plants: THREE.LOD[]) {
    const soft = new Set(plants), triangles = (m: THREE.Mesh) => ((m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3) * ((m as THREE.InstancedMesh).count ?? 1);
    const parts = (o: THREE.Object3D, still: boolean) => { const out: Part[] = []; o.traverse((m) => { if (m instanceof THREE.Mesh && m.castShadow) { const p = { mesh: m, triangles: triangles(m), sphere: new THREE.Sphere(), still }; this.bound(p); out.push(p); } }); return out; };
    const visit = (o: THREE.Object3D, still: boolean) => {
      if (o instanceof THREE.LOD) this.casters.push({ at: new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), first: soft.has(o) && !offline.on ? 1 : 0, levels: o.levels.map((l) => ({ distance: l.distance, parts: parts(l.object, still) })) });
      else if (o instanceof THREE.Mesh && o.castShadow) this.casters.push({ at: new THREE.Vector3(), first: 0, levels: [{ distance: 0, parts: parts(o, still) }] });
      else for (const c of o.children) visit(c, still);
    };
    roots.forEach((r, i) => visit(r, i === 0));
    if (offline.on) return; // there the shadows of the leaves move with them: every map is drawn for every frame
    for (const l of plants) l.traverse((m) => { if (m instanceof THREE.Mesh) { const n = m.material as THREE.NodeMaterial; n.castShadowPositionNode ??= positionLocal; } });
  }

  private bound(p: Part) {
    const m = p.mesh as THREE.InstancedMesh;
    if (m.isInstancedMesh) { if (!m.boundingSphere) m.computeBoundingSphere(); p.sphere.copy(m.boundingSphere!); }
    else { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); p.sphere.copy(m.geometry.boundingSphere!); }
    p.sphere.applyMatrix4(m.matrixWorld);
  }

  /** Everything whose shadow can fall into a map. */
  private inside(map: ShadowMap) {
    const c = map.center.value, camera = map.light.shadow.camera; camera.position.setFromMatrixPosition(map.light.matrixWorld); camera.lookAt(c); camera.updateMatrixWorld();
    const x = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), y = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), out: Part[] = [], d = new THREE.Vector3();
    for (const k of this.casters) {
      const distance = k.at.distanceTo(c); let i = Math.min(k.first, k.levels.length - 1);
      while (i + 1 < k.levels.length && distance >= k.levels[i + 1].distance) i++;
      for (const p of k.levels[i].parts) {
        if (!p.mesh.castShadow) continue;
        if (!p.still) { this.bound(p); k.at.setFromMatrixPosition(p.mesh.matrixWorld); }
        d.subVectors(p.sphere.center, c);
        if (Math.abs(d.dot(x)) < map.half + p.sphere.radius && Math.abs(d.dot(y)) < map.half + p.sphere.radius) out.push(p);
      }
    }
    return out;
  }

  private slices(parts: Part[]) {
    const out: Part[][] = []; let sum = Infinity;
    for (const p of parts) {
      if (sum + p.triangles > this.tier.shadowSlice || out[out.length - 1].length >= 12) { out.push([]); sum = 0; }
      out[out.length - 1].push(p); sum += p.triangles;
    }
    return out;
  }

  /** Draws the whole sharp map at once: after a jump, or in the first frame. */
  private jump(renderer: THREE.WebGPURenderer, p: THREE.Vector3) {
    const m = this.near[this.active]; this.queue = null; this.fading = false; this.share.value = this.active;
    m.aim(p); if (m.ready) m.paint(renderer, this.inside(m), true); // otherwise its first use draws it
  }

  /** The sun has moved (another time of day): every map is aimed and drawn anew in the next frame. */
  turn(direction: THREE.Vector3) { this.direction.copy(direction).normalize(); this.turned = true; }

  /** Call when something has started or stopped casting a still shadow: the sharp map is drawn anew, a few objects per frame. */
  renew() { this.stale = true; }

  /**
   * Every system that moves something registers it under a key of its own, each frame or when it changes, and takes it out
   * with null. All of them share one small map, which grows up to REACH metres to hold them; the nearest come first.
   */
  cast(key: unknown, c: Cast | null) { if (c) this.casts.set(key, c); else this.casts.delete(key); }
  /** The one moving thing of whoever has not yet changed to `cast`. */
  get moving() { return this.casts.get('moving') ?? null; }
  set moving(c: Cast | null) { this.cast('moving', c); }

  private follower(renderer: THREE.WebGPURenderer, eye: THREE.Vector3) {
    const m = this.mover, box = this.box.makeEmpty(), parts = this.parts; parts.length = 0;
    // the most important first; whatever would stretch the map beyond REACH goes without
    const order = this.casts.size > 1 ? [...this.casts.values()].sort((a, b) => a.at.distanceTo(eye) / (a.weight ?? 1) - b.at.distanceTo(eye) / (b.weight ?? 1)) : this.casts.values();
    for (const c of order) {
      if (!box.isEmpty() && Math.max(box.max.x - Math.min(box.min.x, c.at.x), Math.max(box.max.x, c.at.x) - box.min.x, Math.max(box.max.y, c.at.y) - Math.min(box.min.y, c.at.y), Math.max(box.max.z, c.at.z) - Math.min(box.min.z, c.at.z)) > 2 * (REACH - MOVER)) continue;
      box.expandByPoint(c.at); if (c.radius) { box.expandByPoint(this.middle.copy(c.at).addScalar(c.radius)); box.expandByPoint(this.middle.copy(c.at).addScalar(-c.radius)); }
      for (const mesh of c.meshes) parts.push({ mesh });
    }
    if (box.isEmpty()) {
      m.center.value.set(1e6, 0, 0);
      // nothing moves, but a torch still needs its square drawn
      if (this.spots.length && m.ready) m.paint(renderer, parts, true);
      return;
    }
    if (!m.ready) return;
    // wider in steps, so that the texels do not change size while things drift apart
    const span = box.getCenter(this.middle).distanceTo(box.max), half = Math.min(REACH, MOVER * Math.ceil((span + MOVER) / MOVER));
    m.resize(half); this.reach.value = half; m.aim(this.middle); m.paint(renderer, parts, true);
  }

  /** The spot lights that get a shadow in this frame, the most important first; at most SPOTS. Set before follow(). */
  spots: SpotShadow[] = [];
  /** The depth texture that holds their squares, once it exists. */
  get spotTexture() { return this.mover.texture; }
  /** Pixels along one side of a square. */
  get spotSize() { return this.mover.size; }
  private eyes = Array.from({ length: SPOTS }, () => new THREE.PerspectiveCamera(60, 1, 0.12, 30)); private ball = new THREE.Sphere(); private toSquare = new THREE.Matrix4();
  /** Triangles and draws of the last frame's spot shadows. */
  readonly spotInfo = { triangles: 0, draws: 0 };

  private drawSpots(renderer: THREE.WebGPURenderer, stage: THREE.Scene, target: THREE.RenderTarget, size: number) {
    this.spotInfo.triangles = this.spotInfo.draws = 0;
    this.spots.slice(0, SPOTS).forEach((spot, i) => {
      const eye = this.eyes[i]; eye.fov = Math.min(150, THREE.MathUtils.radToDeg(spot.angle * 2) + 8); eye.far = spot.range; eye.position.copy(spot.position);
      eye.up.set(0, 1, 0); if (Math.abs(spot.direction.y) > 0.98) eye.up.set(1, 0, 0);
      eye.lookAt(this.middle.copy(spot.position).add(spot.direction)); eye.updateProjectionMatrix(); eye.updateMatrixWorld(); eye.layers.enableAll();
      // whatever stands within the reach of the light, at the detail that the distance from it calls for, and all that moves
      const ball = this.ball; ball.center.copy(spot.position).addScaledVector(spot.direction, spot.range * 0.5); ball.radius = spot.range * 0.5 / Math.max(0.5, Math.cos(spot.angle)) + 0.5;
      const meshes: THREE.Mesh[] = [];
      for (const k of this.casters) {
        const distance = k.at.distanceTo(spot.position); let level = Math.min(k.first, k.levels.length - 1);
        while (level + 1 < k.levels.length && distance >= k.levels[level + 1].distance) level++;
        for (const p of k.levels[level].parts) { if (!p.mesh.castShadow) continue; if (!p.still) this.bound(p); if (p.sphere.intersectsSphere(ball)) { meshes.push(p.mesh); this.spotInfo.triangles += p.triangles; } }
      }
      for (const c of this.casts.values()) if (c.at.distanceTo(ball.center) < ball.radius + 4) meshes.push(...c.meshes);
      this.spotInfo.draws += meshes.length;
      const seen = meshes.map((m) => m.visible); for (const m of meshes) m.visible = true;
      stage.children = meshes; target.viewport.set(size * (1 + i), 0, size, size); target.scissor.set(size * (1 + i), 0, size, size);
      renderer.autoClear = false; renderer.render(stage, eye);
      meshes.forEach((m, k) => { m.visible = seen[k]; });
      // clip space to this square: x and y from -1..1 to their place in the texture, depth as it is
      const n = 1 + SPOTS;
      spot.matrix.set(0.5 / n, 0, 0, (i + 1.5) / n, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1).multiply(this.toSquare.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
    });
  }

  /** Call once per frame, before the scene is drawn. `whole` redraws everything in this frame, for comparisons. */
  follow(renderer: THREE.WebGPURenderer, eye: THREE.Vector3, whole = false) {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000), p = new THREE.Vector3(eye.x, 0, eye.z), jumped = p.distanceTo(this.at) > 25;
    this.last = now; this.at.copy(p);
    if (this.turned) { this.turned = false; this.far.aim(this.resort.center); if (this.far.ready) this.far.paint(renderer, this.far.first(), true); if (!this.off) this.jump(renderer, p); }
    this.follower(renderer, eye);
    if (offline.on) {
      if (!offline.first && !jumped) return;
      this.jump(renderer, p); if (this.far.ready) this.far.paint(renderer, this.far.first(), true); return;
    }
    // from high up nobody can see the difference, and the sharp map would cover only a small spot
    if (eye.y > 60 && !whole) { if (!this.off) { this.queue = null; this.fading = false; this.share.value = this.active; this.near[this.active].center.value.set(1e6, 0, 0); } return; }
    if (whole || jumped || !this.near[0].ready) { if (whole || jumped) this.jump(renderer, p); return; }
    const other = 1 - this.active;
    if (this.fading) {
      const s = this.share.value + (other ? dt : -dt) / FADE; this.share.value = Math.min(1, Math.max(0, s));
      if (this.share.value === other) { this.fading = false; this.active = other; }
      return;
    }
    const map = this.near[other];
    if (!this.queue) {
      if ((!this.stale && p.distanceTo(this.near[this.active].center.value) < this.tier.nearRange * 0.25) || !map.ready) return;
      this.stale = false; map.aim(p); this.queue = this.slices(this.inside(map)); this.info.maps++;
      map.paint(renderer, this.queue.shift() ?? [], true);
    } else map.paint(renderer, this.queue.shift()!, false);
    this.info.slices++;
    if (!this.queue.length) { this.queue = null; this.fading = true; }
  }

  /** Is a new map being drawn or faded in? */
  get busy() { return !!this.queue || this.fading; }
  private get off() { return this.near[this.active].center.value.x > 1e5; }
  /** Number of frames that the next sharp map at a point would take, and what it holds. */
  plan(p: THREE.Vector3) { const m = this.near[1 - this.active]; m.aim(p); const s = this.inside(m); return { slices: this.slices(s).length, draws: s.length, triangles: s.reduce((n, q) => n + q.triangles, 0) }; }

  setup() {
    return Fn((builder: THREE.NodeBuilder) => {
      this.setupShadowPosition(builder);
      const result = float(1).toVar('sunShadow'), noise = interleavedGradientNoise(screenCoordinate.xy), [a, b] = this.near;
      const second = noise.lessThan(this.share).toVar('secondShadow');
      // the border between the sharp and the wide map is dithered over a few metres
      const edge = positionWorld.xz.sub(second.select(b.center.xz, a.center.xz)).length().add(interleavedGradientNoise(screenCoordinate.xy.add(17)).mul(8));
      If(edge.lessThan(this.tier.nearRange), () => { If(second, () => { result.assign(b.node); }).Else(() => { result.assign(a.node); }); }).Else(() => { result.assign(this.far.node); });
      // measured across the sunlight, so that the test holds for low suns with long shadows too
      const sun = day.sun;
      const d = positionWorld.sub(this.mover.center);
      If(d.sub(sun.mul(d.dot(sun))).length().lessThan(this.reach.mul(0.96)), () => { result.mulAssign(this.mover.node); });
      return result;
    })() as unknown as ReturnType<THREE.ShadowBaseNode['setup']>;
  }
}
