/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Room } from '../../world/rooms';
import { STEP, VOXEL } from '../../world/rooms/grid';
import { sea } from '../../world/water/surf';
import type { World } from '../../world/world';

type N = any;
const { Fn, If, cameraPosition, float, mix, normalView, normalWorld, positionWorld, smoothstep, texture3D, uniform, vec3, vec4 } = TSL as N;

/**
 * Light for what the player carries through the world. Outdoors it is that of the scene: sun, shadows, sky, whatever lamps
 * there are. In a room the light of its probes (world/rooms/light.ts) takes the place of the sky; under water the net of
 * sunlight and the scattered blue are added. Nothing here knows the time of day.
 */
export class RoomLight {
  private inside: N = uniform(0); private toLocal: N = uniform(new THREE.Matrix4()); private min: N = uniform(new THREE.Vector3()); private size: N = uniform(new THREE.Vector3(1, 1, 1)); private map: N[] = []; private way: N[] = []; private room: Room | null = null;
  /** The least light on everything held, 0..1: only the raid sets it (raid/rooms.ts). */
  readonly fill: N = uniform(0);
  private dummy: THREE.Data3DTexture;
  constructor(_world: World) { const t = (this.dummy = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1)); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; }

  /** Changes a standard material so that it takes this light. Call it when colorNode and emissiveNode are set. */
  apply(m: THREE.MeshStandardNodeMaterial) {
    const map: N = texture3D(this.dummy), way: N = texture3D(this.dummy); this.map.push(map); this.way.push(way);
    const probe: N = Fn(() => {
      const out: N = vec4(0).toVar();
      If(this.inside.greaterThan(0.5), () => {
        const n: N = this.toLocal.mul(vec4(normalWorld, 0)).xyz.toVar(), p: N = this.toLocal.mul(vec4(positionWorld, 1)).xyz, q: N = p.add(n.mul(0.06)).sub(this.min).div(VOXEL * STEP).add(0.25).div(this.size).toVar();
        const e: N = q.min(q.oneMinus()).mul(this.size), k: N = smoothstep(0.3, 2, e.x.min(e.y).min(e.z)), a: N = map.sample(q).level(float(0)).toVar(), b: N = way.sample(q).level(float(0)), l: N = a.rgb.dot(vec3(0.3, 0.59, 0.11)).max(1e-4);
        out.assign(vec4(a.rgb.mul(b.xyz.dot(n).div(l).clamp(-0.85, 1.6).add(1)), k));
      });
      return out;
    })().toVar('probeLight');
    const base: N = m.colorNode, colour: N = Fn(() => vec4(base).rgb.mul(sea.caustics ? sea.caustics(positionWorld as N, (positionWorld as N).sub(cameraPosition).length()) : vec3(1)))().toVar('heldColour');
    m.colorNode = colour; m.aoNode = probe.w.oneMinus();
    const glow: N = m.emissiveNode, blue: N = sea.ambient ? colour.mul(sea.ambient(positionWorld as N)) : vec3(0);
    m.emissiveNode = colour.mul(probe.rgb).mul(probe.w).div(Math.PI).add(blue).add(glow ?? vec3(0)).add(colour.mul(this.fill).mul(normalView.y.mul(0.35).add(normalView.z.mul(0.3)).add(0.45).max(0.1))); void mix;
  }

  update(room: Room | null) {
    if (room === this.room) return; this.room = room; this.inside.value = room ? 1 : 0; if (!room) return;
    const v = room.volume, [x, y, z] = v.grid.probes; this.toLocal.value.copy(v.toLocal.value); this.min.value.copy(v.grid.min); this.size.value.set(x, y, z);
    for (const t of this.map) t.value = v.map; for (const t of this.way) t.value = v.way;
  }
}
