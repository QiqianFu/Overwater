/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CAMERA_ONLY } from './chunks';
import { kelvin } from './daylight';
import { SPOTS, type CachedShadow, type SpotShadow } from './shadows';
import type { Tier } from './settings';

type N = any;
const { Fn, If, Loop, cameraPosition, cameraViewMatrix, float, int, interleavedGradientNoise, normalWorld, positionGeometry, positionWorld, renderGroup, screenCoordinate, smoothstep, storage, texture, uniform, uv, vec2, vec3, vec4 } = TSL as N;

/** Torches that light surfaces at a time; the rest only show their beam and the point of their lens. */
export const LIT = 6;
/** Beyond FAR metres from the eye a torch lights nothing; it fades out over the last FADE metres. */
const FAR = 90, FADE = 20;
/**
 * Light of a torch of power 1 at one metre, in the units of the sun (3.6), if it fell off with the square of the distance all
 * the way. NEAR (metres squared) flattens that close to the torch: a wall at 2 m gets 13, less than four suns and not forty,
 * at 6 m 2.6, at 12 m 0.7.
 */
const STRENGTH = 105, NEAR = 4;
/** vec4s per torch in the buffer: place + range, direction + cosine of the cone, colour + sharpness of the edge, shadow, 4 rows of its shadow matrix. */
const STRIDE = 8;

/**
 * A hand torch, or any lamp that somebody carries: a cone of light that can move every frame. Write `position` and
 * `direction` (any length) whenever it moves; nothing else has to be called.
 */
export interface Torch {
  readonly position: THREE.Vector3; readonly direction: THREE.Vector3;
  on: boolean;
  /** 1 = an ordinary torch: a wall five metres away is lit about as brightly as by a path lamp at two. */
  power: number;
  /** Half the opening of the cone in radians, and the share of it that is the soft edge. */
  angle: number; edge: number;
  /** Metres that the light reaches. */
  range: number;
  color: THREE.Color;
  /** Asks for a shadow of its own. The nearest SPOTS torches that ask get one (one on the low tier). */
  shadow: boolean;
  /** Shows the cone in the air and the bright lens. The torch in the player's own hand leaves it out: he looks along the beam. */
  beam: boolean;
  /** Takes the torch away for good. */
  dispose(): void;
}
interface Held extends Torch { shade: number; spot: SpotShadow; cone: THREE.Mesh; lens: THREE.Sprite; weight: number; away: number }

/**
 * All torches as one light. The six nearest that are on light surfaces with the full material (diffuse and gloss), from a
 * buffer that is rewritten each frame: switching one on or off compiles nothing. The nearest two of them throw shadows,
 * each into a square of the depth texture that the moving things already use (shadows.ts), so no material binds another
 * texture. A torch further away is a cone of light and a bright point, which is all one sees of it at that distance.
 */
export class Torches {
  readonly light: THREE.Light; readonly group = new THREE.Group();
  readonly list: Held[] = [];
  /** `shadowed` and `plain` count the materials built with and without the torches' shadows. */
  readonly info = { lit: 0, shadows: 0, cones: 0, shadowed: 0, plain: 0 };
  readonly data = new Float32Array(LIT * STRIDE * 4); private buffer = new THREE.StorageBufferAttribute(this.data, 4);
  private count = uniform(0, 'int').setGroup(renderGroup);
  private coneGeometry: THREE.BufferGeometry; private coneMaterial: THREE.Material; private lensMaterial: THREE.SpriteNodeMaterial;
  private last = 0; private most: number;

  constructor(private shadows: CachedShadow, tier: Tier) {
    this.buffer.setUsage(THREE.DynamicDrawUsage); this.most = tier.lampLoop ? SPOTS : 1;
    this.light = new TorchLight(this);
    // a cone of unit length and unit radius at its far end, open, with the tip at the origin, along -z
    this.coneGeometry = new THREE.ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); m.fog = false;
    // Seen from the side a sheet of the cone is bright where the eye looks along it and fades towards its far end. This is
    // no scattering, only its look: dust in the air shows a beam mostly near the lamp and at its rim.
    const along: N = positionGeometry.z, view: N = positionWorld.sub(cameraPosition).normalize(), rim: N = normalWorld.dot(view).abs();
    // thickest where the eye looks through the middle of the beam, nothing at its outline: a shaft of lit air, not a shell
    m.colorNode = vec4(vec3(1, 0.96, 0.88).mul(along.oneMinus().pow(3)).mul(rim.pow(2.5)).mul(smoothstep(0, 0.03, along)).mul(0.11), 1);
    this.coneMaterial = m;
    this.lensMaterial = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); this.lensMaterial.fog = false;
    const r: N = uv().sub(0.5).length().mul(2), soft: N = r.oneMinus().max(0);
    this.lensMaterial.colorNode = vec4(vec3(1, 0.96, 0.88).mul(soft.pow(3).mul(2.2).add(soft.pow(12).mul(6))), 1);
  }

  /** A new torch, switched off, with the values of an ordinary one. */
  make(): Torch {
    const cone = new THREE.Mesh(this.coneGeometry, this.coneMaterial), lens = new THREE.Sprite(this.lensMaterial);
    for (const o of [cone, lens]) { o.visible = false; o.frustumCulled = false; o.renderOrder = 12; o.layers.set(CAMERA_ONLY); o.matrixAutoUpdate = true; this.group.add(o); }
    const t: Held = {
      position: new THREE.Vector3(), direction: new THREE.Vector3(0, 0, -1), on: false, power: 1, angle: 0.36, edge: 0.45, range: 30, color: kelvin(5600), shadow: true, beam: true,
      shade: 0, weight: 0, away: 0, cone, lens, spot: { position: new THREE.Vector3(), direction: new THREE.Vector3(0, 0, -1), angle: 0.4, range: 30, matrix: new THREE.Matrix4() },
      dispose: () => { const i = this.list.indexOf(t); if (i >= 0) this.list.splice(i, 1); this.group.remove(cone, lens); },
    };
    this.list.push(t); return t;
  }

  /** Once per frame, before the shadows are drawn: chooses who lights and who throws a shadow, and writes the buffer. */
  update(eye: THREE.Vector3) {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const d = this.data, on: Held[] = [];
    for (const t of this.list) {
      t.away = t.position.distanceTo(eye); const lit = t.on && t.power > 0;
      // the beam and the lens, at any distance
      const show = lit && t.beam && t.away < 400; t.cone.visible = t.lens.visible = show;
      if (show) {
        const dir = t.spot.direction.copy(t.direction).normalize(), length = Math.min(t.range, 8), wide = Math.tan(t.angle * 0.8) * length;
        t.cone.position.copy(t.position); t.cone.lookAt(t.position.x + dir.x, t.position.y + dir.y, t.position.z + dir.z); t.cone.scale.set(wide, wide, length);
        // the lens dazzles whoever it points at
        const facing = Math.max(0, -(dir.x * (t.position.x - eye.x) + dir.y * (t.position.y - eye.y) + dir.z * (t.position.z - eye.z)) / Math.max(0.01, t.away)), size = (0.08 + 0.7 * facing ** 6) * Math.min(1.5, Math.sqrt(t.power)) * Math.max(1, t.away * 0.02);
        t.lens.position.copy(t.position).addScaledVector(dir, 0.03); t.lens.scale.setScalar(size);
      }
      t.weight = lit && t.away < FAR ? 1 / (1 + t.away) : 0; if (t.weight > 0) on.push(t);
    }
    on.sort((a, b) => b.weight - a.weight); on.length = Math.min(on.length, LIT);
    // shadows go to the nearest that ask; one that loses its place fades out first if another does not need it at once
    const wants = on.filter((t) => t.shadow && t.away < 45).slice(0, this.most), spots: SpotShadow[] = [];
    for (const t of this.list) { const goal = wants.includes(t) ? 1 : 0; t.shade = goal > t.shade ? Math.min(1, t.shade + dt / 0.25) : Math.max(0, t.shade - dt / 0.25); }
    const shaded = on.filter((t) => t.shade > 0).sort((a, b) => Number(wants.includes(b)) - Number(wants.includes(a)) || b.shade - a.shade).slice(0, this.most);
    d.fill(0);
    on.forEach((t, i) => {
      const k = i * STRIDE * 4, dir = t.spot.direction.copy(t.direction).normalize(), outer = Math.cos(t.angle), inner = Math.cos(t.angle * (1 - t.edge)), fade = Math.min(1, (FAR - t.away) / FADE), slot = shaded.indexOf(t);
            const strength = STRENGTH * t.power * fade;
      d.set([t.position.x, t.position.y, t.position.z, t.range, dir.x, dir.y, dir.z, outer, t.color.r * strength, t.color.g * strength, t.color.b * strength, 1 / Math.max(1e-4, inner - outer), slot + 1, slot >= 0 ? t.shade : 0, 0, 0], k);
      if (slot >= 0) { t.spot.position.copy(t.position); t.spot.angle = t.angle; t.spot.range = Math.min(t.range, 34); spots[slot] = t.spot; }
    });
    this.shadows.spots = spots.filter(Boolean); this.lit = on; this.shaded = shaded;
    this.count.value = on.length; this.buffer.needsUpdate = true;
    this.info.lit = on.length; this.info.shadows = this.shadows.spots.length; this.info.cones = this.list.filter((t) => t.cone.visible).length;
  }
  private lit: Held[] = []; private shaded: Held[] = [];

  /** After the shadows of this frame are drawn: their matrices go into the buffer, so that light and shadow are of the same moment. */
  finish() {
    const d = this.data;
    for (const t of this.shaded) { const i = this.lit.indexOf(t); if (i >= 0) { const e = t.spot.matrix.elements, k = (i * STRIDE + 4) * 4; for (let r = 0; r < 4; r++) d.set([e[r], e[r + 4], e[r + 8], e[r + 12]], k + r * 4); } }
    if (this.shaded.length) this.buffer.needsUpdate = true;
  }

  /** For looking at the shared depth texture while developing: a card of 9 x 3 m that shows it, near white = far. */
  debugCard() {
    const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false }); m.fog = false; m.toneMapped = false;
    const d: N = (TSL as N).textureLoad(this.shadows.spotTexture, (TSL as N).ivec2(uv().x.mul(this.shadows.spotSize * (1 + SPOTS)), uv().y.oneMinus().mul(this.shadows.spotSize))).r;
    m.colorNode = vec4(vec3(d.sub(0.9).mul(10).clamp(0, 1).pow(8)), 1);
    const q = new THREE.Mesh(new THREE.PlaneGeometry(9, 3), m); q.frustumCulled = false; q.renderOrder = 50; return q;
  }

  /** What the light node adds to a material. */
  setup(builder: N, node: N) {
    const lights: N = (this.node ??= storage(this.buffer, 'vec4', LIT * STRIDE).toReadOnly()), depth = this.shadows.spotTexture && builder.object?.receiveShadow !== false ? this.shadows.spotTexture : null;
    if (depth) this.info.shadowed++; else this.info.plain++;
    const reflected = builder.context.reflectedLight;
    reflected.directDiffuse.toStack(); reflected.directSpecular.toStack();
    Fn(() => {
      Loop({ start: int(0), end: this.count, name: 'torch' }, ({ torch }: N) => {
        const k: N = torch.mul(STRIDE).toVar(), a: N = lights.element(k).toVar(), to: N = a.xyz.sub(positionWorld).toVar(), d2: N = to.dot(to).toVar(), r2: N = a.w.mul(a.w);
        If(d2.lessThan(r2), () => {
          const b: N = lights.element(k.add(1)).toVar(), c: N = lights.element(k.add(2)).toVar(), L: N = to.div(d2.sqrt().max(1e-4)).toVar();
          const cone: N = smoothstep(0, 1, L.negate().dot(b.xyz).sub(b.w).mul(c.w)).toVar();
          If(cone.greaterThan(0), () => {
            const q: N = d2.div(r2), window: N = q.mul(q).oneMinus(), lit: N = float(1).toVar();
            if (depth) {
              const s: N = lights.element(k.add(3)).toVar();
              If(s.x.greaterThan(0.5), () => {
                // away from the surface along its normal, more where the light grazes it, so that a floor does not shade itself
                const off: N = normalWorld.mul(d2.sqrt().mul(0.006).add(0.012)), p: N = vec4(positionWorld.add(off), 1);
                const row = (i: number): N => lights.element(k.add(4 + i)).dot(p), w: N = row(3).max(1e-5), at: N = vec3(row(0), row(1), row(2)).div(w).toVar();
                // four looks around the point, turned from pixel to pixel
                const turn: N = interleavedGradientNoise(screenCoordinate.xy).mul(6.2832), size = this.shadows.spotSize, step: N = vec2(turn.cos(), turn.sin()).mul(1.3 / size), n = 1 + SPOTS;
                const lo: N = s.x.div(n).add(0.5 / size / n), hi: N = s.x.add(1).div(n).sub(0.5 / size / n);
                const look = (o: N): N => texture(depth, vec2(at.x.add(o.x.div(n)).clamp(lo, hi), at.y.add(o.y).oneMinus())).compare(at.z.sub(0.0004));
                const seen: N = look(step).add(look(step.negate())).add(look(vec2(step.y.negate(), step.x))).add(look(vec2(step.y, step.x.negate()))).mul(0.25);
                lit.assign(seen.sub(1).mul(s.y).add(1));
              });
            }
            builder.lightsNode.setupDirectLight(builder, node, { lightDirection: L.transformDirection(cameraViewMatrix), lightColor: c.rgb.mul(cone.mul(window).mul(window).mul(lit).div(d2.add(NEAR))) });
          });
        });
      });
    }, 'void')();
  }
  private node: N = null;
}

class TorchLight extends THREE.Light {
  constructor(readonly torches: Torches) { super(); (this as { type: string }).type = 'TorchLight'; }
}
class TorchLightNode extends THREE.LightingNode {
  static get type() { return 'TorchLightNode'; }
  readonly isAnalyticLightNode = true;
  constructor(readonly light: TorchLight) { super(); }
  setup(builder: N) { this.light.torches.setup(builder, this); return undefined as N; }
}
(TorchLight as unknown as { registerNode(n: unknown): void }).registerNode(TorchLightNode);
