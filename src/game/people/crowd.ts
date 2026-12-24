import { offline } from '../../world/offline';
import * as THREE from 'three/webgpu';
import type { Game } from '../game';
import { Painter, ROW, type Stage } from './body/draw';
import { appearance, type Appearance } from './body/looks';
import { animate, fallYaw, newBody, skin, type Body } from './body/motion';
import { BONE, LENS, PART, REST, bit } from './body/rig';
import type { Crowd, Figure, Look } from './types';

export { DRIVER_SEAT } from './body/rig';

/** Distances and numbers for one quality tier, from `Tier.lod` (0.5 low, 1 medium, 1.6 high). */
export function limits(lod: number) {
  if (offline.on) return { most: 160, near: 1e4, mid: 1e4, far: 1e4, gone: 1.2e4, shadow: 160, spots: 160 };
  return {
    /** Figures drawn at once; the nearest win. */ most: Math.round(72 * lod ** 1.15),
    /** Up to here the finest model, the middle one, the coarse one; then it thins out and is gone. */ near: Math.min(6, 7 * lod), mid: 22 * lod, far: 95 * lod, gone: 118 * lod,
    /** Shadows of the whole figure, and soft spots under the feet. */ shadow: 24 * lod, spots: 55 * lod,
  };
}

export interface CrowdOptions extends Stage {
  lod: number; /** Size of the mirror's detail distances relative to the camera's; 0 without mirror. */ mirror: number;
  /** Whether the sea mirror was drawn lately, and whether a place is close enough to the water to show in it. */
  mirroring?: () => boolean; atWater?: (x: number, z: number) => boolean;
  /** Height of the floor under a point. */
  floor?: (x: number, z: number, from: number) => number;
}

interface Actor { figure: Figure; look: Appearance; body: Body; slot: number; x: number; y: number; z: number; angle: number; waited: number; distance: number; main: boolean; mirror: boolean; fresh: boolean; lamp?: Float32Array; uniform: boolean }

const DUTY = new Set(['patrol','alert','chase','cuff','hit','fall']);
const SEATED = new Set(['sit', 'eat', 'drive']), FLAT = new Set(['lie', 'read']), STRAW = bit(PART.straw);

/** The crowd on any stage: the game's, or a bare scene for looking at figures. */
export class People implements Crowd {
  readonly painter: Painter; readonly limits: ReturnType<typeof limits>;
  /** For pictures: one detail level for everybody, and no skipping of frames. */
  force: { detail?: number; every?: boolean } = {};
  /** Milliseconds of the last update, and what it drew. */
  readonly cost = { ms: 0, posed: 0 };
  private actors = new Map<Figure, Actor>(); private free: number[] = []; private frame = 0; private seen: Actor[] = [];
  private frustum = new THREE.Frustum(); private matrix = new THREE.Matrix4(); private sphere = new THREE.Sphere(); private gaze: [number, number, number] = [0, 0, 0]; private shift: [number, number, number, number] = [0, 0, 0, 0];

  constructor(private o: CrowdOptions) {
    this.limits = limits(o.lod);
    this.painter = new Painter(o, this.limits.most + 1);
    for (let i = this.limits.most - 1; i >= 0; i--) this.free.push(i);
    // the last row belongs to nobody: it warms the shaders up
    const warm = this.limits.most, d = this.painter.data, k = warm * ROW.width * 4; d[k + 1] = -500; d[k + 3] = 1; d[k + 4] = 1; d[k + 7] = 0;
    this.painter.warm(warm);
  }

  add(look: Look): Figure {
    const f: Figure = { look, position: new THREE.Vector3(), angle: 0, action: 'stand', speed: 0, gaze: null }, a = appearance(look);
    this.actors.set(f, { figure: f, look: a, body: newBody(a), slot: -1, x: 0, y: 0, z: 0, angle: 0, waited: 0, distance: 0, main: false, mirror: false, fresh: true, uniform: false });
    return f;
  }
  remove(f: Figure) { const a = this.actors.get(f); if (a && a.slot >= 0) this.free.push(a.slot); this.actors.delete(f); }
  get size() { return this.actors.size; }
  /** After a change to `inspect(f).look`: writes it to the figure's row again. */
  refresh(f: Figure) { const a = this.actors.get(f); if (a && a.slot >= 0) this.dress(a); }
  /** What a figure looks like and how it stands, for tests. */
  inspect(f: Figure) { const a = this.actors.get(f); return a && { look: a.look, body: a.body, slot: a.slot, distance: a.distance }; }

  private scratch = new Float32Array(ROW.width*4);
  private ground(f: Figure,b: Body) {
    const floor = this.o.floor;
    if (!floor) return;
    const angle = fallYaw(b)+f.angle, p = f.position, m = b.look.scale;
    const height = (z: number) => floor(p.x+m*z*Math.sin(angle),p.z+m*z*Math.cos(angle),p.y+.32);
    const a = height(-.93), c = height(.42);
    b.slope = Math.max(-.21,Math.min(.21,(a-c)/(1.35*m)));
  }

  /** The same hand matrix used by the shader, applied to a point at the lens and its axis. */
  private lens(a: Actor) {
    const f = a.figure, t = f.torch!, m = a.lamp!, s = Math.sin(f.angle), c = Math.cos(f.angle);
    const x = m[0], y = m[1], z = m[2];
    t.position.set(c*x+s*z,y,c*z-s*x).multiplyScalar(a.look.scale).add(f.position);
    t.direction.set(c*m[3]+s*m[5],m[4],c*m[5]-s*m[3]).normalize();
  }

  update(dt: number) {
    const t0 = performance.now(), { camera } = this.o, L = this.limits, eye = camera.position, zoom = camera.zoom || 1, P = this.painter, seen = this.seen;
    this.frame++; seen.length = 0; this.cost.posed = 0;
    if (!this.actors.size) { if (P.info.drawn || P.info.blobs) { P.begin(); P.end(); } this.cost.ms = 0; return; }
    camera.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()));
    const mirroring = this.o.mirror > 0 && (this.o.mirroring?.() ?? true), gone = L.gone / 1;
    for (const a of this.actors.values()) {
      const p = a.figure.position, d = Math.hypot(p.x - eye.x, p.y + 1 - eye.y, p.z - eye.z) / zoom;
      a.distance = d; a.waited += dt; a.main = a.mirror = false;
      if (d > (a.body.saddle ? 190 : gone)) { this.release(a); continue; }
      // the camera turns after this is called, so the test is generous
      this.sphere.center.set(p.x, p.y + (FLAT.has(a.figure.action) ? 0.3 : SEATED.has(a.figure.action) ? 0.45 : 0.9), p.z); this.sphere.radius = 2.4 + d * 0.06;
      a.main = this.frustum.intersectsSphere(this.sphere);
      if (mirroring && (!a.figure.self || a.figure.action === 'lie' || a.figure.action === 'sit' && a.figure.self.shadow) && d < L.gone * this.o.mirror && (this.o.atWater?.(p.x, p.z) ?? true)) { this.sphere.center.y = -this.sphere.center.y; a.mirror = this.frustum.intersectsSphere(this.sphere); }
      if (a.main || a.mirror) seen.push(a); else this.release(a);
    }
    if (seen.length > L.most) { seen.sort((a, b) => a.distance - b.distance); for (let i = L.most; i < seen.length; i++) this.release(seen[i]); seen.length = L.most; }
    P.begin();
    const data = P.data, W = ROW.width * 4;
    for (const a of seen) {
      const f = a.figure, p = f.position, b = a.body, d = a.distance, look = a.look;
      if (a.slot < 0) { a.slot = this.free.pop()!; this.dress(a); a.uniform = false; a.fresh = true; }
      const k = a.slot * W;
      const detail = this.force.detail ?? (d * zoom < L.near ? 2 : d < L.mid ? 1 : 0);
      // only the nearest are posed in every frame, the others every second to sixth; they still move every frame
      const every = offline.on || b.saddle || this.force.every || a.fresh || f.action !== b.action ? 1 : detail === 2 || d < L.near * 1.7 ? 1 : detail === 1 ? 2 : d < L.far * 0.5 ? 3 : 6;
      const atRest = f.action==='fall' && b.action==='fall' && b.since>=1.2;
      if (a.fresh || (f.torch && !a.lamp) || (!atRest && (this.frame + a.slot) % every === 0)) this.pose(a,data,k,detail);
      if (f.torch) {
        this.lens(a);
        data[k+ROW.hair*4+3] = (look.parts | b.held | bit(PART.fistR)) & ~bit(PART.openR);
      }
      const c = Math.cos(f.angle), s = Math.sin(f.angle), floor = p.y + (SEATED.has(f.action) ? b.floor : 0);
      data[k] = p.x; data[k + 1] = p.y; data[k + 2] = p.z; data[k + 3] = look.scale;
      data[k + 4] = c; data[k + 5] = s; data[k + 6] = floor; data[k + 7] = b.saddle ? Math.min(1, (190 - d) / 25) : d > L.far ? 1 - (d - L.far) / (L.gone - L.far) : 1;
      const shade = a.main && d < L.shadow && (f.self?.shadow ?? true) ? Math.min(1, (L.shadow - d) / (L.shadow * 0.25)) : 0;
      data[k + ROW.flags * 4] = a.mirror ? 1 : 0; data[k + ROW.flags * 4 + 1] = shade; data[k + ROW.flags * 4 + 2] = look.female ? 1 : 0;
      data[k + ROW.flags * 4 + 3] = b.lap;
      const seat = k + ROW.seat * 4;
      data[seat] = f.action === 'sit' || f.action === 'eat' ? b.blend : 0;
      data[seat + 1] = b.rise / look.scale;
      data[seat + 2] = b.rail ? 0.242 / look.scale : 0.246 + b.forward / look.scale;
      const duty = !!f.torch || DUTY.has(f.action) && !f.casual;
      data[seat+3] = Number(!!f.torch) + 2*Number(f.action==='alert' && !!(b.held&bit(PART.fistL))) + 4*Number(duty) + 8*Number(!!f.look.outfit?.watch);
      if (duty!==a.uniform) {
        a.uniform = duty;
        if (duty) {
          data.set([.91,.9,.81,look.sleeve],k+(ROW.hair+1)*4);
          data.set([.026,.062,.092,2],k+(ROW.hair+2)*4);
          data[k+(ROW.hair+3)*4+3] = 1;
        } else {
          this.dress(a);
          data[k+ROW.hair*4+3] = look.parts | b.held;
        }
      }
      if (!f.self || f.self.whole) P.body(look.female, detail, a.slot); else if (f.self.shown) P.own(a.slot);
      if (a.mirror && f.self && !f.self.whole) P.reflected(a.slot);
      if (shade > 0) P.shade(d < L.near * 1.3 && detail > 0 ? 1 : 0, a.slot);
      if (!b.saddle && a.main && d < L.spots) {
        // contact: a soft spot under each foot, fainter as the foot lifts; under somebody lying, along the body
        const fade = Math.min(1, (L.spots - d) / (L.spots * 0.25)), sc = look.scale;
        if (f.action==='fall' && b.since>.58) {
          const turn = f.angle+fallYaw(b);
          for (const z of [-.74,-.29,.19]) P.blob(p.x+sc*z*Math.sin(turn),p.y,p.z+sc*z*Math.cos(turn),.36,.5*fade);
        } else if (FLAT.has(f.action)) for (const z of [-0.45, 0.05, 0.55]) P.blob(p.x + s * z, p.y, p.z + c * z, 0.36, 0.5 * fade);
        else for (let i = 0; i < 6; i += 3) {
          const x = b.soles[i] * sc, y = b.soles[i + 1] * sc, z = b.soles[i + 2] * sc, lift = y - (floor - p.y);
          if (lift < 0.2) P.blob(p.x + x * c + z * s, floor, p.z + z * c - x * s, 0.17 + lift * 0.4, 0.62 * fade * (1 - lift / 0.2));
        }
        if (f.action!=='fall' && !FLAT.has(f.action) && !SEATED.has(f.action)) P.blob(p.x + b.p[0] * sc * c + b.p[2] * sc * s, floor, p.z + b.p[2] * sc * c - b.p[0] * sc * s, 0.42, 0.3 * fade);
      }
    }
    P.end();
    this.cost.ms = performance.now() - t0;
  }

  private pose(a: Actor,data: Float32Array,k: number,detail: number) {
    const {figure:f,look,body:b} = a, p = f.position;
    const changed = f.action !== b.action; let shift: typeof this.shift | null = null, gaze: typeof this.gaze | null = null;
    const c = Math.cos(f.angle), s = Math.sin(f.angle), u = 1 / look.scale;
    if (changed) {
      if (SEATED.has(f.action)) this.seat(f, b);
      if (f.action==='fall') this.ground(f,b);
      const dx = a.x - p.x, dy = a.y - p.y, dz = a.z - p.z;
      if (!a.fresh && !(f.self && (b.action === 'sit' || b.action === 'lie')) && Math.hypot(dx, dy, dz) < 2.5) { shift = this.shift; shift[0] = (dx * c - dz * s) * u; shift[1] = dy * u; shift[2] = (dx * s + dz * c) * u; shift[3] = a.angle - f.angle; }
    }
    if (f.gaze) { const dx = f.gaze.x - p.x, dz = f.gaze.z - p.z; gaze = this.gaze; gaze[0] = (dx * c - dz * s) * u; gaze[1] = (f.gaze.y - p.y) * u; gaze[2] = (dx * s + dz * c) * u; }
    let turned = f.angle - a.angle; turned -= Math.round(turned / (2 * Math.PI)) * 2 * Math.PI;
    b.lead = f.self?.phase ?? null;
    animate(b, f.action, a.fresh ? 0 : Math.min(a.waited, 0.25), f.speed, a.fresh ? 0 : Math.hypot(p.x - a.x, p.z - a.z), turned, gaze, shift);
    skin(b, data, k + ROW.bones * 4);
    if (f.torch) {
      const lamp = a.lamp ??= new Float32Array(6), start = k + ROW.bones*4+BONE.handR*12;
      const o = REST[0].origin, i = BONE.handR*3;
      for(let j=0;j<3;j++) {
        const r = start+j*4;
        lamp[j] = data[r]*(o[i]+.02)+data[r+1]*(o[i+1]-.057)+data[r+2]*(o[i+2]+.041+LENS*.001)+data[r+3];
        lamp[j+3] = data[r+2];
      }
    }
    a.x = p.x; a.y = p.y; a.z = p.z; a.angle = f.angle; a.waited = 0; a.fresh = false;
    if (data===this.scratch) return;
    const pose = k + ROW.pose * 4, idle = f.action === 'stand' || f.action === 'walk';
    data[pose] = Math.min(1, 0.72 * look.habit[3] + 0.13 * Math.sin(b.clock * 1.3) + (f.action === 'talk' || f.action === 'wave' ? 0.34 : 0.06));
    data[pose + 1] = idle ? 0.9 : f.action === 'talk' ? 0.43 : 0;
    data[pose + 2] = idle || f.action === 'wave' ? 0.94 : f.action === 'talk' ? 0.5 : 0;
    if (f.action==='fall' || f.action==='hit') data[pose] = 0;
    if (f.action==='alert') data[pose] = -(Math.sin(Math.PI*Math.min(1,b.since/.54))**2);
    this.cost.posed++;
    data[k + ROW.skin * 4 + 3] = detail === 2 || f.action==='fall' ? b.blink : 0; data[k + ROW.hair * 4 + 3] = (FLAT.has(f.action) ? look.parts & ~STRAW : look.parts) | b.held; // a brim does not fit between a head and a lounger
  }

  private release(a: Actor) {
    if (a.slot >= 0) { this.free.push(a.slot); a.slot = -1; }
    const f = a.figure, b = a.body;
    // A fall must finish offscreen too. Never replay it when the camera turns.
    const resting = f.action==='fall' && b.action==='fall' && b.since>=1.2;
    if (!f.torch && (f.action!=='fall' || resting)) return;
    // Distant skeletons keep their reduced cadence, but the world transform
    // of the lens is current even when no slot was allocated for this actor.
    if (a.fresh || f.action!==b.action || (f.torch && !a.lamp) || (!resting && (a.distance<14 || a.waited>=.09)))
      this.pose(a,this.scratch,0,0);
    if (f.torch) this.lens(a);
  }

  /**
   * Fits a sitter to the seat: how far below it the floor is where the feet go, and how far forward of the middle to sit.
   * On a deep sofa the knees would otherwise end inside the cushion, so the edge is looked for; under a bar stool the floor
   * is too far down, so probe under the seat for the narrower foot rail.
   */
  private seat(f: Figure, b: Body) {
    b.forward = b.rise = b.rail = 0; b.floor = -0.45; if (f.action === 'drive') { b.floor = -0.43; return; }
    const p = f.position, sx = Math.sin(f.angle), cz = Math.cos(f.angle); if (!this.o.floor) return;
    // the cushion may be thicker than the place says
    const top = this.o.floor(p.x, p.z, p.y + 0.3) - p.y; b.rise = top > 0.01 && top < 0.3 ? top : 0;
    // Leave room for the shin, including for shorter guests. Probe only on
    // entering a seat, independently of the distance from the camera.
    const floorAt = (d: number, h: number) => this.o.floor!(p.x + sx * d, p.z + cz * d, p.y + h) - p.y;
    const clearance = 0.246 * b.look.scale;
    for (let d = clearance; d < 0.92; d += 0.035) {
      const floor = floorAt(d, b.rise + 0.055);
      if (floor > b.rise - 0.27) continue;
      b.forward = d - clearance;
      b.floor = floor;
      if (floor < -0.62) {
        // Under the seat pan, measure a horizontal rung separately from the
        // ground. Some stools have a solid plinth, others have no front rung.
        for (let z = 0.27; z >= 0.11; z -= 0.012) {
          const rail = floorAt(z, -0.27);
          if (rail > -0.59 && rail < -0.32) {
            b.floor = rail; b.rail = z - 0.012;
            // The brass lip on a solid pedestal is only deep enough for the heel.
            if (z > 0.206) b.rail = z + 0.055;
            break;
          }
        }
        b.forward = 0.137;
        if (!b.rail) { b.floor = -0.49; b.rail = 0.35; b.forward = 0.055; }
      }
      return;
    }
  }

  /** Writes what never changes about a figure into its row. */
  private dress(a: Actor) {
    const d = this.painter.data, k = a.slot * ROW.width * 4, l = a.look, c = l.colours;
    d[k + ROW.pose * 4 + 3] = 2 * l.habit[6] - 1;
    const alpha = [0, l.parts | bit(PART.openR) | bit(PART.openL), l.sleeve, l.leg, l.shoe, 1, 1, 1, l.pattern];
    for (let i = 0; i < 9; i++) { const o = k + (ROW.skin + i) * 4; d[o] = c[i * 3]; d[o + 1] = c[i * 3 + 1]; d[o + 2] = c[i * 3 + 2]; d[o + 3] = alpha[i]; }
  }
}

/** The crowd of the game. Signature and `types.ts` are the border to whoever decides who is where: see docs/architecture.md. */
export function createCrowd(game: Game): Crowd {
  const { scene, camera, world } = game.ctx, water = world.water.info;
  let drawn = water.drawn, quiet = 99;
  return new People({
    scene, camera, time: world.time, lod: world.tier.lod, mirror: world.tier.reflect > 0 ? world.tier.mirrorLod : 0, sunlit: world.light.shadows,
    // the mirror is not drawn while no sea is in view
    mirroring: () => { quiet = water.drawn !== drawn ? 0 : quiet + 1; drawn = water.drawn; return quiet < 20; },
    atWater: (x, z) => world.field.at(x, z) < 0.9,
    floor: (x, z, from) => world.physics.floor(x, z, from),
  });
}
